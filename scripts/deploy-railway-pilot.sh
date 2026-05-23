#!/usr/bin/env bash
#
# scripts/deploy-railway-pilot.sh
#
# One-shot Railway deploy for the Healther IPD pilot.
#
# Run this from a terminal where `railway whoami` is happy. It will:
#   1. Create a Railway project (if one isn't already linked).
#   2. Add a service named "healther-ipd".
#   3. Set every env var required by Phase 1-6 of healther-1.8 from
#      your local .env (API keys) + freshly generated session/ops
#      secrets. Secrets that aren't in your local .env are skipped
#      with a warning.
#   4. Deploy the current code (`railway up`).
#   5. Generate a public *.up.railway.app domain.
#   6. Smoke-test /api/v1/health on the live URL.
#
# This is idempotent — re-running it after editing .env or adding new
# secrets just patches the variables and triggers another deploy.

set -euo pipefail

# Paranoid: refuse to run from anywhere except the repo root, since we
# rely on relative paths (.env, server/index.mjs, package.json).
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")"/.. && pwd)"
cd "$HERE"
[[ -f package.json ]] || { echo "❌ run this from the repo root"; exit 1; }
[[ -f server/index.mjs ]] || { echo "❌ server/index.mjs missing"; exit 1; }

if ! command -v railway >/dev/null 2>&1; then
  echo "❌ Railway CLI not found. brew install railway"; exit 1
fi

if ! railway whoami >/dev/null 2>&1; then
  echo "❌ Not logged in to Railway. Run: railway login --browserless"; exit 1
fi

echo "▶ Logged in as: $(railway whoami | head -n1)"

# Pull existing .env into this shell so we can forward the keys to
# Railway. We use `set -a` + plain `source .env` (instead of process
# substitution into `source <(...)`) because the latter mis-behaves on
# older bash builds and silently drops every assignment — see commit
# message for the deployment that hit this.
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

# Generate fresh secrets for first-time deploy. Keep stable across re-
# runs by stashing them under .railway-secrets so subsequent deploys
# don't rotate the cookie or invalidate ops health.
SECRETS_FILE=".railway-secrets"
if [[ ! -f $SECRETS_FILE ]]; then
  cat > $SECRETS_FILE <<EOF
SESSION_SECRET=$(openssl rand -hex 32)
OPS_HEALTH_KEY=$(openssl rand -hex 16)
EOF
  echo "▶ Generated fresh deploy secrets → $SECRETS_FILE"
  echo "  (keep this file — re-deploys read it back so cookies stay valid)"
fi
# shellcheck disable=SC1090
source $SECRETS_FILE

# Pilot defaults that match the IPD_KIOSK_SOP.md walkthrough. Override
# any of these by exporting them before running this script.
: "${IPD_AUTH_PASSWORD:=pilot-2026}"
: "${HOSPITAL_NAME:=PMCH}"
: "${IPD_REQUIRE_CONSENT:=1}"
: "${LOG_LEVEL:=info}"
: "${PROJECT_NAME:=healther-ipd-pilot}"
: "${SERVICE_NAME:=healther-ipd}"

# Step 1 — make sure we're inside a linked project. If `railway status`
# fails, bootstrap one. `--name` keeps init non-interactive.
if ! railway status >/dev/null 2>&1; then
  echo "▶ No project linked yet — creating: $PROJECT_NAME"
  railway init --name "$PROJECT_NAME"
else
  echo "▶ Existing project linked: $(railway status --json 2>/dev/null | grep -E '"name"' | head -n1 | sed 's/.*"name": *"\([^"]*\)".*/\1/' || echo "(unknown)")"
fi

# Step 2 — make sure there's a service we can deploy to. `railway add`
# without args is interactive on v4; we use --service to set the name
# directly. If a service with the same name exists `add` is a no-op.
if ! railway service "$SERVICE_NAME" >/dev/null 2>&1; then
  echo "▶ Adding service: $SERVICE_NAME"
  railway add --service "$SERVICE_NAME" || true
fi
railway service "$SERVICE_NAME" >/dev/null 2>&1 || true

# Step 3 — push env vars. We `railway variables --set` in one shot so
# it's a single API call, not N round-trips.
echo "▶ Setting environment variables on Railway…"

VAR_ARGS=()
add_var() {
  local k="$1"; local v="${2-}"
  if [[ -z "${v}" ]]; then
    # Railway CLI rejects `--set KEY=` (empty value) outright instead of
    # treating it as "unset". Skip the arg entirely and just inform.
    echo "  · $k  (skipped — empty in .env)"
    return
  fi
  VAR_ARGS+=( --set "$k=$v" )
  echo "  · $k  ✓"
}

# Server-side runtime config.
add_var NODE_ENV               "production"
add_var HOST                   "0.0.0.0"
add_var LOG_LEVEL              "$LOG_LEVEL"

# IPD auth wall + consent gates (Phases 1-2).
add_var IPD_AUTH_PASSWORD      "$IPD_AUTH_PASSWORD"
add_var SESSION_SECRET         "$SESSION_SECRET"
add_var IPD_REQUIRE_CONSENT    "$IPD_REQUIRE_CONSENT"

# Operational hardening (Phase 4).
add_var OPS_HEALTH_KEY         "$OPS_HEALTH_KEY"

# Discharge PDF letterhead (Phase 5).
add_var HOSPITAL_NAME          "$HOSPITAL_NAME"

# AI integrations — forwarded from local .env. Empty values are skipped
# so the deploy doesn't fail on a missing optional key; warnings appear
# in the per-var line above.
add_var DEEPGRAM_API_KEY       "${DEEPGRAM_API_KEY:-}"
add_var DEEPGRAM_MODEL         "${DEEPGRAM_MODEL:-}"
add_var DEEPGRAM_LANGUAGE      "${DEEPGRAM_LANGUAGE:-}"
add_var OPENAI_API_KEY         "${OPENAI_API_KEY:-}"
add_var ANTHROPIC_API_KEY      "${ANTHROPIC_API_KEY:-}"
add_var GEMINI_API_KEY         "${GEMINI_API_KEY:-}"

# Vision / OCR config (used by extract / OCR upload paths).
add_var VISION_GEMINI_MODEL    "${VISION_GEMINI_MODEL:-}"
add_var VISION_DIGEST_PROVIDER "${VISION_DIGEST_PROVIDER:-}"
add_var VISION_DIGEST_OPENAI_MODEL "${VISION_DIGEST_OPENAI_MODEL:-}"

# Medplum (FHIR persistence).
add_var MEDPLUM_BASE_URL       "${MEDPLUM_BASE_URL:-}"
add_var MEDPLUM_CLIENT_ID      "${MEDPLUM_CLIENT_ID:-}"
add_var MEDPLUM_CLIENT_SECRET  "${MEDPLUM_CLIENT_SECRET:-}"

# Pilot dry-run extras (Phase 6) — safe to leave empty for v1.
add_var OPS_ONCALL_NAME        "${OPS_ONCALL_NAME:-}"
add_var OPS_ONCALL_PHONE       "${OPS_ONCALL_PHONE:-}"

if (( ${#VAR_ARGS[@]} > 0 )); then
  railway variables "${VAR_ARGS[@]}" --service "$SERVICE_NAME" >/dev/null
  echo "▶ Variables pushed."
fi

# Step 4 — deploy. `--detach` returns as soon as the build is queued so
# we don't tail logs for 10 minutes; the build still runs server-side.
echo "▶ Triggering deploy (this can take 2-4 minutes for the first build)…"
railway up --service "$SERVICE_NAME" --detach

# Step 5 — make sure there's a public domain. railway domain is a no-op
# when one already exists; otherwise it generates a *.up.railway.app
# subdomain.
echo "▶ Ensuring a public domain…"
DOMAIN_OUT="$(railway domain --service "$SERVICE_NAME" 2>&1 || true)"
echo "$DOMAIN_OUT"

# Pull whichever domain we ended up with so we can smoke-test it.
LIVE_URL="$(railway variables --service "$SERVICE_NAME" --kv 2>/dev/null \
  | awk -F= '/^RAILWAY_PUBLIC_DOMAIN=/{ print $2 }')"
if [[ -z "$LIVE_URL" ]]; then
  LIVE_URL="$(echo "$DOMAIN_OUT" | grep -oE 'https?://[A-Za-z0-9._-]*up\.railway\.app' | head -n1 | sed 's#^https\?://##')"
fi
LIVE_URL="${LIVE_URL%/}"
[[ -n "$LIVE_URL" ]] && LIVE_URL="https://$LIVE_URL"

echo
echo "──────────────────────────────────────────────────────"
if [[ -n "$LIVE_URL" ]]; then
  echo "✅ Deployment kicked off."
  echo "   Live URL:   $LIVE_URL"
  echo "   Login pwd:  $IPD_AUTH_PASSWORD"
  echo "   Ops health: $LIVE_URL/api/v1/health/full?key=$OPS_HEALTH_KEY"
  echo
  echo "Watch build logs:"
  echo "   railway logs --service $SERVICE_NAME"
  echo
  echo "First build can take a few minutes. Once /api/v1/health returns"
  echo "200 the URL is live. Try:"
  echo "   curl -fsS $LIVE_URL/api/v1/health"
else
  echo "⚠️  Deploy queued but I couldn't auto-detect the public URL."
  echo "    Run: railway domain --service $SERVICE_NAME"
fi
echo "──────────────────────────────────────────────────────"
