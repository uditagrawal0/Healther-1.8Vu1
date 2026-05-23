# Healther IPD — Deployment Card

Single-page reference for the Railway pilot deployment. Keep this open during the demo.

---

## Live URL

**https://healther-ipd-production.up.railway.app**

Login screen: `/login.html`
Bedside tablet: `/prototypes/02-bedside-tablet/`
Nurse dashboard: `/Nurse%20Dashboard.html`
Admit: `/Admit%20Patient.html`

## Credentials

| Variable               | Value           | Notes                                    |
| ---------------------- | --------------- | ---------------------------------------- |
| Login password         | `pilot-2026`    | Set via `IPD_AUTH_PASSWORD` env var      |
| Ops health key         | _(see Railway)_ | `OPS_HEALTH_KEY`, gates `/health/full`   |
| Session secret         | _(see Railway)_ | `SESSION_SECRET`, regenerate on rotation |

To view all env vars:

```bash
railway variables --service healther-ipd
```

To rotate the password:

```bash
railway variables --service healther-ipd --set "IPD_AUTH_PASSWORD=<new-password>"
```

A redeploy kicks off automatically on var change.

## Health checks

```bash
# Minimal liveness (public)
curl https://healther-ipd-production.up.railway.app/api/v1/health

# Verbose, includes Medplum / OpenAI / Deepgram status (key-gated)
curl -H "x-ops-health-key: <OPS_HEALTH_KEY>" \
  https://healther-ipd-production.up.railway.app/api/v1/health/full
```

Expect `medplumConnected: true`, `openai: true`, `deepgram: true` after a successful deploy.

## Auto-deploy from GitHub

Railway dashboard → **service `healther-ipd`** → **Settings** tab → **Source** card → **Connect Repo**:

1. Repo: `agrawalbhaskar30-afk/Healther-1`
2. Branch: `healther-1.8`
3. Root directory: `/`
4. Save.

Every `git push origin healther-1.8` after that triggers a new deploy. Build logs show up under the service's Deployments tab.

> Note: project Settings (the page you land on at the project URL) is _not_ the same as service Settings. Click into the `healther-ipd` service tile from the project canvas first, _then_ Settings appears in the left rail.

## Manual deploy fallback

If GitHub auto-deploy isn't wired or you need to push uncommitted code:

```bash
railway up --service healther-ipd
```

This zips the working directory and uploads. Takes ~60s.

## Demo data persistence

Session data lives under `prototypes/data/session/` which is **ephemeral** on Railway (wipes per redeploy). Two persistence layers:

1. **Bed grid + demo patients** — `prototypes/data/ward-mock.json`, committed, always present.
2. **Bedless demo patients with rich timelines** — `prototypes/data/seed/session/`, committed. On boot, `server/seed-hydrator.mjs` copies any seed file that doesn't already exist in the runtime `session/` dir. Idempotent — never clobbers live admits.

To bake a new patient into seed:

```bash
cp prototypes/data/session/<patientId>.json prototypes/data/seed/session/
cp prototypes/data/session/practitioners.<patientId>.json prototypes/data/seed/session/
git add prototypes/data/seed/session/
git commit -m "seed: <patientId>"
git push
```

## Tail logs

```bash
railway logs --service healther-ipd
```

Structured JSON via Pino in production, redacted for PHI / cookies / secrets.

## Rollback

```bash
railway service redeploy --service healther-ipd
```

Or pick a previous deployment from the Deployments tab and redeploy it.

## Project IDs

| Field          | Value                                  |
| -------------- | -------------------------------------- |
| Project        | `healther-ipd-pilot`                   |
| Project ID     | `f82ef211-f73d-4fab-9eb1-942f76c0d398` |
| Service        | `healther-ipd`                         |
| Service ID     | `efbe897a-6d36-4622-87c2-446c0856ee83` |
| Environment    | `production`                           |
| Region         | US-West                                |

## Tested live as of {{deploy date}}

- Auth wall blocks unauthenticated routes (HTML → redirect, API → 401)
- Login → session cookie → all IPD pages reachable
- 13 demo patients render in ward grid (Ramesh hero on bed 12)
- Admit flow with consent → bedside round → sign with allergy gate → discharge PDF
- All 64 IPD smoke tests pass against `npm run smoke:ipd`
