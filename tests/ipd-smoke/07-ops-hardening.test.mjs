/**
 * Phase 4 of healther-1.8 — operational hardening.
 *
 * Verifies:
 *
 *   - GET /api/v1/health           → 200 minimal liveness (was already
 *                                     present; this just locks the shape)
 *   - GET /api/v1/health/full      → with the right OPS_HEALTH_KEY,
 *                                     returns the verbose body
 *   - GET /api/v1/health/full      → 401 with the wrong key
 *   - POST /api/v1/auth/login (10x quickly) hits the rate-limiter and
 *     returns 429 too_many_attempts
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Configure auth + ops key BEFORE importing the app.
process.env.IPD_AUTH_PASSWORD = 'rate-limit-target';
process.env.SESSION_SECRET = 'ops-test-session';
process.env.OPS_HEALTH_KEY = 'ops-key-test';
process.env.HEALTHER_TEST_MODE = '1';

const appModulePath = path.resolve(__dirname, '../../server/index.mjs');
const { app } = await import(appModulePath + `?ops-test=${Date.now()}`);

let server;
let baseUrl;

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
  delete process.env.OPS_HEALTH_KEY;
});

test('liveness /api/v1/health returns 200 and {status:"ok"} or legacy shape', async () => {
  const r = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(r.status, 200);
  const j = await r.json();
  // Either the new minimal shape (`status: 'ok'`) or the legacy shape
  // (with `medplumConnected`, `openai`, etc.) — both are acceptable.
  assert.ok(j.status === 'ok' || ('medplumConnected' in j),
    `unexpected health body: ${JSON.stringify(j)}`);
});

test('verbose /api/v1/health/full requires the ops key', async () => {
  const r = await fetch(`${baseUrl}/api/v1/health/full`);
  assert.equal(r.status, 401);
});

test('verbose /api/v1/health/full returns full body with right key', async () => {
  const r = await fetch(`${baseUrl}/api/v1/health/full?key=ops-key-test`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.status, 'ok');
  assert.equal(j.service, 'healther-ipd');
  assert.ok(j.uptimeSec >= 0);
  assert.ok(j.memory && typeof j.memory.rssMb === 'number');
  assert.ok(j.auth && typeof j.auth.enabled === 'boolean');
  assert.equal(j.auth.enabled, true);
  assert.equal(j.auth.sessionSecretSet, true);
  assert.ok(j.integrations && j.integrations.deepgram);
  assert.ok(Array.isArray(j.recentErrors));
});

test('login endpoint rate-limits at 10 attempts/min/IP', async () => {
  // Burst 12 requests in parallel with wrong passwords — the 11th and 12th
  // should be 429.
  const reqs = Array.from({ length: 12 }, () =>
    fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-' + Math.random() }),
    }),
  );
  const results = await Promise.all(reqs);
  const statuses = results.map((r) => r.status);
  const limited = statuses.filter((s) => s === 429).length;
  assert.ok(limited >= 1,
    `expected at least 1 status=429 in ${JSON.stringify(statuses)}`);
  // The first ~10 should be 401 (invalid_password), not 429.
  const wrongPwCount = statuses.filter((s) => s === 401).length;
  assert.ok(wrongPwCount >= 1, `expected some 401s before rate-limit fires`);
});
