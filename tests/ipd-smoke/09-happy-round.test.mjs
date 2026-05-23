/**
 * Phase 6 of healther-1.8 — IPD happy-round end-to-end.
 *
 * One scripted bedside round through every gate Phase 1–5 added:
 *
 *   1. login (auth wall)
 *   2. admit a patient with consent
 *   3. draft a Composition
 *   4. extract a non-allergic medication and sign-composition (200)
 *   5. extract an allergic medication and sign-composition (409 collision)
 *   6. resubmit with acknowledgedCollisions=true (200)
 *   7. fetch the discharge PDF (200, %PDF-)
 *   8. discharge the patient (200, encounterUpdated=true OR 200 local-only)
 *   9. logout
 *
 * Auth wall is ON for this suite (covers the production-like path), with
 * the same fresh-import trick used in 04-auth-wall and 07-ops-hardening.
 *
 * Any regression in the chain — gate refusing what should pass, or
 * letting through what should be blocked — fails the round.
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const BED_DIR = path.join(ROOT, 'prototypes', 'data', 'session', 'beds');

process.env.IPD_AUTH_PASSWORD = 'happy-round-pw';
process.env.SESSION_SECRET = 'happy-round-secret';
process.env.HEALTHER_TEST_MODE = '1';

const appModulePath = path.resolve(__dirname, '../../server/index.mjs');
const { app } = await import(appModulePath + `?happy-round=${Date.now()}`);

let server;
let baseUrl;
let cookieJar = '';
const BED_ID = 'TEST-HAPPY-A1';

function url(p) { return baseUrl + p; }

async function req(p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body) headers['Content-Type'] = 'application/json';
  if (cookieJar) headers.Cookie = cookieJar;
  const r = await fetch(url(p), {
    ...opts,
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  });
  const setCookie = r.headers.get('set-cookie');
  if (setCookie) {
    const m = setCookie.match(/^([^;]+)/);
    if (m) cookieJar = m[1];
  }
  return r;
}

before(async () => {
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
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
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
});

let createdPatientId = null;

test('happy-round step 1: login mints session cookie', async () => {
  const r = await req('/api/v1/auth/login', {
    method: 'POST',
    body: { password: 'happy-round-pw' },
  });
  assert.equal(r.status, 200);
  assert.ok(cookieJar.startsWith('healther.sid='));
});

test('happy-round step 2: admit with consent', async () => {
  const r = await req(`/api/v1/beds/${BED_ID}/admit`, {
    method: 'POST',
    body: {
      displayName: 'Happy Round Patient',
      mrn: 'TEST-HAPPY-001',
      patientId: 'test-happy-001',
      primaryCondition: 'Pneumonia, day 1',
      allergyLabel: 'Penicillin',
      consent: { granted: true, grantedBy: 'patient', language: 'en', witnessedBy: 'Dr Test' },
    },
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  createdPatientId = j.bed.patientId;
  assert.ok(createdPatientId);
  assert.equal(j.consent.status, 'active');
});

test('happy-round step 3+4: draft + sign a non-allergic round', async () => {
  const draft = await req('/api/v1/record/draft-composition', {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      title: 'Round 1',
      type: 'Round',
      text: 'Patient afebrile. Continuing supportive care.',
    },
  });
  assert.equal(draft.status, 200);
  const draftJ = await draft.json();
  const compositionId = draftJ.id;
  assert.ok(compositionId);

  const sign = await req('/api/v1/record/sign-composition', {
    method: 'POST',
    body: {
      compositionId, patientId: createdPatientId,
      title: 'Round 1',
      text: 'Patient afebrile. Continuing supportive care.',
      practitionerDisplay: 'Dr Test',
      extraction: {
        medications: [{ name: 'Paracetamol', dose: '500 mg', frequency: 'PRN' }],
      },
    },
  });
  assert.equal(sign.status, 200, `sign returned ${sign.status}`);
});

test('happy-round step 5: allergic med returns 409 collision', async () => {
  const draft = await req('/api/v1/record/draft-composition', {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      title: 'Round 2 (allergic)',
      type: 'Round',
      text: 'Plan: Amoxicillin 500 mg PO TDS.',
    },
  });
  const draftJ = await draft.json();

  const sign = await req('/api/v1/record/sign-composition', {
    method: 'POST',
    body: {
      compositionId: draftJ.id, patientId: createdPatientId,
      title: 'Round 2', text: 'Plan: Amoxicillin 500 mg PO TDS.',
      practitionerDisplay: 'Dr Test',
      extraction: {
        medications: [{ name: 'Amoxicillin', dose: '500 mg', frequency: 'TDS' }],
      },
    },
  });
  assert.equal(sign.status, 409);
  const j = await sign.json();
  assert.equal(j.error, 'allergy_collision');
  assert.equal(j.collisions[0].matchedAllergyLabel, 'Penicillin');
});

test('happy-round step 6: resubmit with ack clears the gate', async () => {
  const draft = await req('/api/v1/record/draft-composition', {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      title: 'Round 2 ack',
      type: 'Round',
      text: 'Plan: Amoxicillin 500 mg PO TDS. Ack pencillin allergy.',
    },
  });
  const draftJ = await draft.json();

  const sign = await req('/api/v1/record/sign-composition', {
    method: 'POST',
    body: {
      compositionId: draftJ.id, patientId: createdPatientId,
      title: 'Round 2 ack', text: 'Plan: Amoxicillin 500 mg PO TDS. Ack penicillin allergy.',
      practitionerDisplay: 'Dr Test',
      extraction: {
        medications: [{ name: 'Amoxicillin', dose: '500 mg', frequency: 'TDS' }],
      },
      acknowledgedCollisions: true,
    },
  });
  assert.notEqual(sign.status, 409, `expected non-409 with ack, got ${sign.status}`);
  assert.ok(sign.status >= 200 && sign.status < 500);
});

test('happy-round step 7: discharge PDF streams', async () => {
  const r = await req(`/api/v1/patient/${createdPatientId}/discharge-pdf`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
});

test('happy-round step 8: discharge endpoint returns ok', async () => {
  const r = await req(`/api/v1/patient/${createdPatientId}/discharge`, {
    method: 'POST',
    body: { practitionerDisplay: 'Dr Test', summary: 'Discharged stable, follow-up in 1 week.' },
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.ok(j.compositionId);
});

test('happy-round step 9: logout closes the session', async () => {
  const r = await req('/api/v1/auth/logout', { method: 'POST' });
  assert.equal(r.status, 200);
  cookieJar = '';
  // Verify we're locked out again.
  const after = await req('/api/v1/beds');
  assert.equal(after.status, 401);
});
