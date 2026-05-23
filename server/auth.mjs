/**
 * Pilot-grade auth wall for Healther IPD.
 *
 * Design:
 * - One shared password per pilot tablet, set via the `IPD_AUTH_PASSWORD` env
 *   var (plaintext) or `IPD_AUTH_PASSWORD_HASH` (bcrypt). The env var is the
 *   day-1 floor — phase 1.9 replaces this with per-`Practitioner` accounts.
 * - Successful login mints an Express session cookie (`healther.sid`) with a
 *   12 h max-age — one shift, so clinicians don't re-auth mid-round.
 * - Every IPD route is gated; OPD, login, logout, health, and the static
 *   assets the login page itself needs are explicitly exempt.
 * - The middleware is dual-mode: HTML requests get a 302 to /login.html,
 *   API/JSON requests get a 401 with `{ error: 'unauthenticated' }`.
 *
 * Hardening notes (tracked in IPD_PILOT_READINESS.md):
 *   - In dev, `cookie.secure = false` so the session works on http://localhost.
 *     In production (NODE_ENV=production), `secure = true` is enforced — the
 *     cookie won't be set unless the app is served over HTTPS.
 *   - Cookie is httpOnly + sameSite=lax so a stray third-party page can't steal
 *     it via XSS or fetch.
 *   - The session-store is the default in-process MemoryStore. Fine for a
 *     single-process pilot; swap for connect-redis when we scale.
 */

import session from 'express-session';
import bcrypt from 'bcryptjs';

const ONE_HOUR_MS = 60 * 60 * 1000;
const TWELVE_HOURS_MS = 12 * ONE_HOUR_MS;

/**
 * Routes that must NEVER be auth-gated. Anything not matching these falls
 * under the auth wall when `IPD_AUTH_PASSWORD` is set.
 *
 * - `/login.html` and `/api/v1/auth/*`: the auth flow itself
 * - `/api/v1/health`: external uptime monitors hit this
 * - `/healther/opd/*`, `/api/v1/opd/*`, `/api/v1/shared/*`: OPD has its own
 *   world and is out of scope for this pilot's wall
 * - `/uploads/opd/*`, `/uploads/prescriptions/*`: OPD asset paths
 * - `/colors_and_type.css`, `/healther-config.js`: needed by the login page
 * - `/frontend/opd-design-system/*`: shared with OPD shell, no patient data
 * - `/favicon.ico`: tiny but nice to have unblocked
 */
const PUBLIC_PATH_PATTERNS = [
  /^\/login\.html$/,
  /^\/api\/v1\/auth(\/|$)/,
  /^\/api\/v1\/health(\/.*)?$/,
  /^\/api\/v1\/oncall$/,
  /^\/healther\/opd(\/|$)/,
  /^\/api\/v1\/opd(\/|$)/,
  /^\/api\/v1\/shared(\/|$)/,
  /^\/uploads\/opd(\/|$)/,
  /^\/uploads\/prescriptions(\/|$)/,
  /^\/colors_and_type\.css$/,
  /^\/healther-config\.js$/,
  /^\/frontend\/opd-design-system(\/|$)/,
  /^\/favicon\.ico$/,
];

function isPublicPath(reqPath) {
  return PUBLIC_PATH_PATTERNS.some((re) => re.test(reqPath));
}

function wantsHtml(req) {
  const accept = String(req.headers.accept || '');
  return accept.includes('text/html') || /\.html?$/i.test(req.path);
}

/**
 * Resolve the configured password hash. Two ways to set it:
 *
 *   IPD_AUTH_PASSWORD_HASH=$2b$10$...   (preferred: bcrypt hash)
 *   IPD_AUTH_PASSWORD=plaintext         (fallback: hashed in-process at boot)
 *
 * If neither is set, the auth wall is DISABLED and the server logs a loud
 * warning at startup. This keeps local dev fast while making the production
 * path explicit.
 */
function resolveExpectedHash() {
  const explicit = process.env.IPD_AUTH_PASSWORD_HASH;
  if (explicit && explicit.trim()) return explicit.trim();
  const plain = process.env.IPD_AUTH_PASSWORD;
  if (plain && plain.trim()) {
    return bcrypt.hashSync(plain.trim(), 10);
  }
  return null;
}

/**
 * Constant-time-ish password comparison — bcrypt.compare already does the
 * timing-safe work, but we wrap it so timing is the same for "no hash set"
 * vs "wrong password".
 */
async function checkPassword(submitted, expectedHash) {
  if (!expectedHash) return false;
  const s = String(submitted ?? '');
  if (!s) {
    // Still spend ~bcrypt-time so an attacker can't tell empty-vs-wrong via timing.
    await bcrypt.compare('placeholder', expectedHash);
    return false;
  }
  try {
    return await bcrypt.compare(s, expectedHash);
  } catch {
    return false;
  }
}

/**
 * Build an Express middleware stack: cookie-parser → session → auth-gate
 * → login/logout routes. Wire it onto the app BEFORE every other router so
 * the gate runs on every request.
 *
 * Returns `{ apply, enabled }`. If auth is disabled (no env vars), `apply`
 * is a no-op and `enabled` is false; we still mount the login routes so the
 * page exists and dev tooling can hit it without 404s.
 */
export function createAuthLayer() {
  const expectedHash = resolveExpectedHash();
  const enabled = !!expectedHash;
  const isProd = process.env.NODE_ENV === 'production';
  const sessionSecret =
    process.env.SESSION_SECRET ||
    (isProd
      ? (() => {
          throw new Error(
            'SESSION_SECRET must be set in production (32+ random bytes).',
          );
        })()
      : 'dev-only-session-secret-do-not-use-in-prod');

  const sessionMw = session({
    name: 'healther.sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true, // refresh expiry on each authed request
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: TWELVE_HOURS_MS,
    },
  });

  function gate(req, res, next) {
    if (!enabled) return next();
    if (isPublicPath(req.path)) return next();
    if (req.session && req.session.authed) return next();
    if (wantsHtml(req)) {
      const next_ = encodeURIComponent(req.originalUrl || '/');
      return res.redirect(`/login.html?next=${next_}`);
    }
    return res.status(401).json({ error: 'unauthenticated' });
  }

  async function postLogin(req, res) {
    if (!enabled) {
      return res.json({ ok: true, enabled: false });
    }
    const password = (req.body || {}).password;
    const ok = await checkPassword(password, expectedHash);
    if (!ok) {
      // Tiny delay to slow brute-force on a leaked URL.
      await new Promise((r) => setTimeout(r, 250));
      return res.status(401).json({ error: 'invalid_password' });
    }
    req.session.authed = true;
    req.session.loginAt = new Date().toISOString();
    return res.json({ ok: true, enabled: true });
  }

  function postLogout(req, res) {
    if (req.session) {
      req.session.destroy(() => {
        res.clearCookie('healther.sid');
        res.json({ ok: true });
      });
    } else {
      res.json({ ok: true });
    }
  }

  function getStatus(req, res) {
    res.json({
      enabled,
      authed: !!(req.session && req.session.authed),
      loginAt: req.session?.loginAt || null,
    });
  }

  /**
   * Apply the middleware stack onto an Express app. Mount BEFORE any other
   * router so the gate runs first.
   */
  function apply(app) {
    app.use(sessionMw);
    app.post('/api/v1/auth/login', (req, res, next) => {
      postLogin(req, res).catch(next);
    });
    app.post('/api/v1/auth/logout', postLogout);
    app.get('/api/v1/auth/status', getStatus);
    app.use(gate);
  }

  return {
    apply,
    enabled,
    isPublicPath, // exported for tests
  };
}
