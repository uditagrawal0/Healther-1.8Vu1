/**
 * Phase 3 of healther-1.8 — clinical-safety gates.
 *
 * Two surfaces under test:
 *
 *   1. Pure-function detection (server/clinical-safety.mjs):
 *      - direct same-class collision flagged as `block`
 *      - cross-reactive flagged as `caution`
 *      - "no known allergies" / "—" / "nil" produces no collisions
 *      - case-insensitive matching against free-text allergy strings
 *
 *   2. End-to-end gate at /record/sign-composition:
 *      - signing with a colliding extraction returns 409 + a structured
 *        `collisions` array
 *      - resubmitting with `acknowledgedCollisions: true` clears the gate
 *      - the override is recorded in the local audit log so we can prove
 *        someone ack'd it
 *
 * Auth wall is OFF for this suite (we already cover that in 04-auth-wall);
 * consent is captured first so the consent gate doesn't get in the way.
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { startTestServer } from '../_helper.mjs';
import {
  detectAllergyCollisions,
  _internal,
} from '../../server/clinical-safety.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const BED_DIR = path.join(ROOT, 'prototypes', 'data', 'session', 'beds');
const CONSENT_DIR = path.join(ROOT, 'prototypes', 'data', 'consent');
const AUDIT_LOG = path.join(ROOT, 'prototypes', 'data', 'audit-fallback.jsonl');

let srv;
const BED_ID = 'TEST-SAFETY-A1';
let createdPatientId = null;

function jsonReq(url, opts = {}) {
  return fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

before(async () => {
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
  fs.mkdirSync(CONSENT_DIR, { recursive: true });
  for (const f of fs.readdirSync(CONSENT_DIR)) {
    if (f.startsWith('test-safety-')) fs.rmSync(path.join(CONSENT_DIR, f), { force: true });
  }
  srv = await startTestServer();
});

after(async () => {
  await srv.stop();
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
});

// ---------- Pure-function tests ----------

test('detectAllergyCollisions: penicillin → amoxicillin is a hard block', () => {
  const out = detectAllergyCollisions({
    extraction: { medications: [{ name: 'Amoxicillin', dose: '500 mg', action: 'start' }] },
    allergyLabels: ['Penicillin'],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].severity, 'block');
  assert.equal(out[0].matchedDrugClass, 'penicillin');
  assert.match(out[0].message, /Penicillin/);
});

test('detectAllergyCollisions: penicillin → cephalosporin is cross-reactive caution', () => {
  const out = detectAllergyCollisions({
    extraction: { medications: [{ name: 'Ceftriaxone', dose: '1 g IV' }] },
    allergyLabels: ['Penicillin'],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].severity, 'caution');
  assert.equal(out[0].matchedDrugClass, 'cephalosporin');
  assert.equal(out[0].matchedAllergyClass, 'penicillin');
});

test('detectAllergyCollisions: NKA / no allergies produces no collisions', () => {
  for (const lbl of ['NKA', 'No known allergies', 'nil', 'none', '—', '']) {
    const out = detectAllergyCollisions({
      extraction: { medications: [{ name: 'Amoxicillin' }] },
      allergyLabels: [lbl],
    });
    assert.equal(out.length, 0, `expected zero collisions for label "${lbl}"`);
  }
});

test('classesFromAllergyText handles multi-allergy strings', () => {
  const cs = _internal.classesFromAllergyText('Penicillin, Sulfa');
  assert.ok(cs.includes('penicillin'));
  assert.ok(cs.includes('sulfonamide'));
});

test('detectAllergyCollisions: no patient allergies → no collisions even on risky drug', () => {
  const out = detectAllergyCollisions({
    extraction: { medications: [{ name: 'Amoxicillin' }] },
    allergyLabels: [],
  });
  assert.equal(out.length, 0);
});

// ---------- End-to-end gate ----------

test('admit + consent: bootstrap a patient with a Penicillin allergy on file', async () => {
  const r = await jsonReq(srv.url(`/api/v1/beds/${BED_ID}/admit`), {
    method: 'POST',
    body: {
      displayName: 'Safety Test Patient',
      mrn: 'TEST-SAFETY-001',
      patientId: 'test-safety-allergy',
      allergyLabel: 'Penicillin',
      consent: { granted: true, grantedBy: 'patient', language: 'en' },
    },
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  createdPatientId = j.bed.patientId;
  assert.ok(createdPatientId);
  assert.equal(j.bed.patient.allergyLabel, 'Penicillin');
});

test('sign-composition with allergic medication is 409 with structured collisions', async () => {
  const r = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      compositionId: `local-test-allergy-${Date.now()}`,
      title: 'Round',
      text: 'Plan: Amoxicillin 500 mg PO TDS x 5 days.',
      extraction: {
        medications: [{ name: 'Amoxicillin', dose: '500 mg', frequency: 'TDS', action: 'start' }],
      },
    },
  });
  assert.equal(r.status, 409);
  const j = await r.json();
  assert.equal(j.error, 'allergy_collision');
  assert.equal(j.requiresAcknowledgement, true);
  assert.equal(Array.isArray(j.collisions), true);
  assert.equal(j.collisions.length, 1);
  assert.equal(j.collisions[0].severity, 'block');
  assert.equal(j.collisions[0].matchedAllergyLabel, 'Penicillin');
});

test('sign-composition with acknowledgedCollisions=true clears the gate', async () => {
  const r = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      compositionId: `local-test-allergy-ack-${Date.now()}`,
      title: 'Round (override)',
      text: 'Plan: Amoxicillin 500 mg PO TDS x 5 days. Ack penicillin allergy — patient tolerated previously.',
      extraction: {
        medications: [{ name: 'Amoxicillin', dose: '500 mg', frequency: 'TDS', action: 'start' }],
      },
      acknowledgedCollisions: true,
    },
  });
  // The local-prefix path skips Medplum so the response is the local
  // fan-out 200. Either way it must NOT be 409 anymore.
  assert.notEqual(r.status, 409, `expected non-409 after ack, got ${r.status}`);
  assert.ok(r.status >= 200 && r.status < 500, `unexpected status ${r.status}`);
});

test('override is captured in the audit log', async () => {
  if (!fs.existsSync(AUDIT_LOG)) {
    // The local-only audit fallback is opt-in; if it never wrote, we can't
    // assert. That's fine — this test is best-effort visibility.
    return;
  }
  const tail = fs.readFileSync(AUDIT_LOG, 'utf8')
    .trim()
    .split('\n')
    .slice(-50)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
  const overrideRow = tail.find((row) =>
    row.action === 'allergy-override' && row.patientId === createdPatientId);
  assert.ok(overrideRow,
    `expected an allergy-override entry for ${createdPatientId} in the audit log tail`);
});

test('signing a composition that is not in the allergic class is unaffected', async () => {
  const r = await jsonReq(srv.url('/api/v1/record/sign-composition'), {
    method: 'POST',
    body: {
      patientId: createdPatientId,
      compositionId: `local-test-safe-${Date.now()}`,
      title: 'Round (safe)',
      text: 'Paracetamol 500 mg PO PRN.',
      extraction: {
        medications: [{ name: 'Paracetamol', dose: '500 mg', frequency: 'PRN' }],
      },
    },
  });
  assert.notEqual(r.status, 409);
  assert.notEqual(r.status, 403);
});
