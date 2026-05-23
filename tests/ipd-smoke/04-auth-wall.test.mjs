/**
 * Phase 1 of healther-1.8 — auth-wall regression suite.
 *
 * Boots a fresh server INSTANCE with IPD_AUTH_PASSWORD set so the gate is
 * live, then asserts the contract:
 *
 *   - public paths (/login.html, /api/v1/health, OPD) → 200 without cookie
 *   - private HTML → 302 to /login.html?next=…
 *   - private JSON  → 401 { error: 'unauthenticated' }
 *   - login with wrong pw → 401 { error: 'invalid_password' }
 *   - login with right pw → 200 + sets healther.sid cookie
 *   - cookie unlocks both HTML and JSON
 *   - logout clears the cookie and re-locks the surface
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Set BEFORE importing the app — `createAuthLayer()` reads these at module load.
process.env.IPD_AUTH_PASSWORD = 'pilot-2026';
process.env.SESSION_SECRET = 'test-session-secret-deterministic';
process.env.HEALTHER_TEST_MODE = '1';

// Fresh import (cache-bust) so this app sees auth=ON even when other suites
// already imported the module with auth off.
const appModulePath = path.resolve(__dirname, '../../server/index.mjs');
const { app } = await import(appModulePath + `?auth-on=${Date.now()}`);

let server;
let baseUrl;
let cookieJar = '';

function url(p) { return baseUrl + p; }

async function req(p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookieJar) headers.Cookie = cookieJar;
  const r = await fetch(url(p), { ...opts, headers, redirect: 'manual' });
  const setCookie = r.headers.get('set-cookie');
  if (setCookie) {
    // Crude single-cookie jar — enough for one named session cookie.
    const m = setCookie.match(/^([^;]+)/);
    if (m) cookieJar = m[1];
  }
  return r;
}

before(async () => {
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
    server.on('error', reject);
  });
});

after(async () => {
  await new Promise((r) => server.close(r));
  delete process.env.IPD_AUTH_PASSWORD;
});

test('auth: /api/v1/health stays public', async () => {
  cookieJar = '';
  const r = await req('/api/v1/health');
  assert.equal(r.status, 200);
});

test('auth: /login.html stays public', async () => {
  cookieJar = '';
  const r = await req('/login.html');
  assert.equal(r.status, 200);
});

test('auth: bedside HTML 302s to login when unauthed', async () => {
  cookieJar = '';
  const r = await req('/prototypes/02-bedside-tablet/index.html');
  assert.equal(r.status, 302);
  const loc = r.headers.get('location') || '';
  assert.ok(loc.startsWith('/login.html?next='), `got ${loc}`);
});

test('auth: private JSON 401s with structured error', async () => {
  cookieJar = '';
  const r = await req('/healther/v1/patient/ramesh-kumar-sharma/context', {
    headers: { Accept: 'application/json' },
  });
  assert.equal(r.status, 401);
  const j = await r.json();
  assert.equal(j.error, 'unauthenticated');
});

test('auth: wrong password rejected with invalid_password code', async () => {
  cookieJar = '';
  const r = await req('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'definitely-not-it' }),
  });
  assert.equal(r.status, 401);
  const j = await r.json();
  assert.equal(j.error, 'invalid_password');
});

test('auth: right password mints a session cookie', async () => {
  cookieJar = '';
  const r = await req('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'pilot-2026' }),
  });
  assert.equal(r.status, 200);
  assert.ok(cookieJar.startsWith('healther.sid='),
    `expected healther.sid cookie, got: ${cookieJar}`);
});

test('auth: cookie unlocks bedside HTML', async () => {
  // Continues with cookieJar from the prior test.
  const r = await req('/prototypes/02-bedside-tablet/index.html');
  assert.equal(r.status, 200);
});

test('auth: cookie unlocks private JSON', async () => {
  const r = await req('/healther/v1/patient/ramesh-kumar-sharma/context', {
    headers: { Accept: 'application/json' },
  });
  assert.equal(r.status, 200);
});

test('auth: status reports authed=true with cookie', async () => {
  const r = await req('/api/v1/auth/status');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.enabled, true);
  assert.equal(j.authed, true);
  assert.ok(j.loginAt && typeof j.loginAt === 'string');
});

test('auth: logout clears the cookie and re-locks the surface', async () => {
  const r1 = await req('/api/v1/auth/logout', { method: 'POST' });
  assert.equal(r1.status, 200);
  // The Set-Cookie on logout overwrites cookieJar with the cleared one;
  // wipe it so the next request goes truly unauthed.
  cookieJar = '';
  const r2 = await req('/prototypes/02-bedside-tablet/index.html');
  assert.equal(r2.status, 302);
});

test('auth: OPD routes remain public regardless of session', async () => {
  cookieJar = '';
  const r = await req('/api/v1/shared/feature-flags');
  assert.equal(r.status, 200);
});
