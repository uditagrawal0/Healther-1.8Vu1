/**
 * Phase 2 of healther-1.8 — consent capture & gating.
 *
 * Verifies the contract that the bedside flow depends on:
 *
 *   1. POST /beds/:bedId/admit WITHOUT consent → 400 consent_required
 *   2. POST /beds/:bedId/admit WITH consent     → 200 + record persisted
 *   3. GET  /patient/:id/consent                → returns the active record
 *   4. POST /record/sign-composition WITHOUT consent → 403 consent_required
 *   5. POST /record/sign-composition WITH consent    → not blocked by gate
 *   6. POST /patient/:id/consent/revoke         → 200, then sign-composition
 *      is blocked again with reason=consent_revoked
 *   7. GET  /patient/:id/consent-pdf            → application/pdf, > 1KB
 *
 * Auth is OFF for this suite (no IPD_AUTH_PASSWORD), so we test the consent
 * layer in isolation — auth is covered by 04-auth-wall.
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { startTestServer } from '../_helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const CONSENT_DIR = path.join(ROOT, 'prototypes', 'data', 'consent');
const BED_DIR = path.join(ROOT, 'prototypes', 'data', 'session', 'beds');

let srv;
const BED_ID = 'TEST-CONS-A1';

function jsonReq(url, opts = {}) {
  return fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

before(async () => {
  // Wipe any prior bed/consent state for this test bed so re-runs are deterministic.
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
  fs.mkdirSync(CONSENT_DIR, { recursive: true });
  // Wipe consent files we'll create below.
  for (const f of fs.readdirSync(CONSENT_DIR)) {
    if (f.startsWith('test-consent-')) fs.rmSync(path.join(CONSENT_DIR, f), { force: true });
  }
  srv = await startTestServer();
});

after(async () => {
  await srv.stop();
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
});

let createdPatientId = null;

test('admit without consent is rejected with consent_required', async () => {
  const r = await jsonReq(srv.url(`/api/v1/beds/${BED_ID}/admit`), {
    method: 'POST',
    body: {
      displayName: 'Test Consent Patient',
      mrn: 'TEST-CONSENT-001',
      patientId: 'test-consent-no-consent',
      // no `consent` key
    },
  });
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.equal(j.error, 'consent_required');
  assert.equal(j.reason, 'no_consent_on_admit');
});

test('admit with consent succeeds and persists a record', async () => {
  const r = await jsonReq(srv.url(`/api/v1/beds/${BED_ID}/admit`), {
    method: 'POST',
    body: {
      displayName: 'Test Consent Patient',
      mrn: 'TEST-CONSENT-001',
      patientId: 'test-consent-001',
      consent: {
        granted: true,
        grantedBy: 'patient',
        language: 'mixed',
        witnessedBy: 'Dr Test',
        consentVersion: 'pilot-1.8-draft',
      },
    },
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.bed && j.bed.patientId, `expected bed.patientId, got ${JSON.stringify(j)}`);
  assert.ok(j.consent, 'consent block should be present');
  assert.equal(j.consent.status, 'active');
  assert.equal(j.consent.granted, true);
  createdPatientId = j.bed.patientId;
});

test('GET /patient/:id/consent returns the active record', async () => {
  assert.ok(createdPatientId, 'previous test must have set patientId');
  const r = await fetch(srv.url(`/api/v1/patient/${createdPatientId}/consent`));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(j.decision.ok, true);
  assert.equal(j.record.status, 'active');
  assert.equal(j.record.witnessedBy, 'Dr Test');
});

test('sign-composition without consent (different patient) is 403', async () => {
  const r = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: 'test-consent-no-record',
      compositionId: 'fake-composition-id',
      title: 'Test',
      text: 'Test note',
    },
  });
  assert.equal(r.status, 403);
  const j = await r.json();
  assert.equal(j.error, 'consent_required');
  assert.equal(j.reason, 'no_consent_on_file');
});

test('sign-composition for consented patient passes the consent gate', async () => {
  // The endpoint may still 400/500 because we don't have a real
  // composition draft; we only assert the gate didn't block (status != 403
  // with reason=consent_required).
  const r = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      compositionId: `local-${Date.now()}`,
      title: 'Test',
      text: 'Test note',
    },
  });
  assert.notEqual(r.status, 403,
    `sign-composition should not 403 once consent is captured, got ${r.status}`);
});

test('consent revoke flips the gate back closed', async () => {
  const r = await jsonReq(srv.url(`/api/v1/patient/${createdPatientId}/consent/revoke`), {
    method: 'POST',
    body: { reason: 'patient changed mind' },
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.record.status, 'revoked');

  const guard = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      compositionId: `local-${Date.now()}`,
      title: 'After revoke',
      text: 'Should be blocked.',
    },
  });
  assert.equal(guard.status, 403);
  const gj = await guard.json();
  assert.equal(gj.reason, 'consent_revoked');
});

test('consent PDF endpoint returns a PDF body', async () => {
  // Re-grant so the PDF reflects an active consent.
  await jsonReq(srv.url(`/api/v1/patient/${createdPatientId}/consent`), {
    method: 'POST',
    body: { granted: true, grantedBy: 'patient', language: 'en' },
  });
  const r = await fetch(srv.url(`/api/v1/patient/${createdPatientId}/consent-pdf`));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 1024, `expected PDF > 1KB, got ${buf.length} bytes`);
  // PDFs always start with "%PDF-".
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});
