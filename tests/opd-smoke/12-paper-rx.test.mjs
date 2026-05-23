/**
 * Agent 3 — Photo paper Rx upload contract.
 *
 * Boots the real server, seeds Suman to READY, then exercises the
 * /paper-rx/upload endpoint with a tiny 1×1 png and `_testDraft` so we never
 * make a real OpenAI call (and the test runs offline).
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

// 1×1 transparent PNG, base64-decoded into bytes.
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG = Buffer.from(TINY_PNG_B64, 'base64');

const TEST_DRAFT = {
  diagnosis: 'Right knee OA, early',
  findings: 'Tenderness ++, ROM mildly restricted',
  icd10: 'M17.1',
  medications: [
    { name: 'Diclofenac', dose: '50mg', frequency: '1-0-1', duration: '5d', reason: 'Pain' },
    { name: 'Pantoprazole', dose: '40mg', frequency: '1-0-0', duration: '5d', reason: 'Gastric protection' },
  ],
  investigations: ['X-ray Rt knee', 'CBC', 'ESR'],
  followup: '5 days',
  instructions: 'Rest, ice 15 min × 3/day',
};

let srv, encounterId;

before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'fresh-link' }),
  });
  encounterId = seed.body.encounterId;
});
after(async () => { await srv.stop(); });

async function uploadPhoto({ withDraft = true } = {}) {
  const fd = new FormData();
  fd.set('photo', new Blob([TINY_PNG], { type: 'image/png' }), 'pixel.png');
  if (withDraft) fd.set('_testDraft', JSON.stringify(TEST_DRAFT));
  const r = await fetch(srv.url(`/api/v1/opd/encounters/${encounterId}/paper-rx/upload`), {
    method: 'POST', body: fd,
  });
  return { status: r.status, body: await r.json() };
}

test('Paper Rx: upload returns ok + photoId + extracted draft (test-draft path)', async () => {
  const r = await uploadPhoto();
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.photoId, 'photoId present');
  assert.ok(r.body.draftId, 'draftId present');
  assert.equal(r.body.source, 'test-draft', 'OCR is short-circuited by _testDraft');
  assert.equal(r.body.extracted.diagnosis, 'Right knee OA, early');
  assert.equal(r.body.extracted.medications.length, 2);
  assert.equal(r.body.extracted.medications[0].frequency, '1-0-1');
  assert.ok(['low', 'mid', 'high'].includes(r.body.confidence));
});

test('Paper Rx: photo persisted as Media with _healther.kind=paper-rx-photo', async () => {
  const r = await uploadPhoto();
  const photoId = r.body.photoId;
  // Read it back via the GET helper.
  const g = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/paper-rx`));
  assert.equal(g.status, 200);
  assert.ok(g.body.photo, 'GET returns latest photo');
  assert.equal(g.body.photo.id, photoId, 'GET returns the just-uploaded photo');
  assert.ok(g.body.photo.url && g.body.photo.url.startsWith('/uploads/opd/'));
  assert.ok(g.body.draft, 'GET returns latest draft');
  assert.equal(g.body.draft.extracted.diagnosis, 'Right knee OA, early');
});

test('Paper Rx: missing photo → 400', async () => {
  const fd = new FormData();
  fd.set('_testDraft', JSON.stringify(TEST_DRAFT));
  const r = await fetch(srv.url(`/api/v1/opd/encounters/${encounterId}/paper-rx/upload`), {
    method: 'POST', body: fd,
  });
  assert.equal(r.status, 400);
});

test('Paper Rx: unknown encounter → 404', async () => {
  const fd = new FormData();
  fd.set('photo', new Blob([TINY_PNG], { type: 'image/png' }), 'pixel.png');
  fd.set('_testDraft', JSON.stringify(TEST_DRAFT));
  const r = await fetch(srv.url('/api/v1/opd/encounters/opd-does-not-exist/paper-rx/upload'), {
    method: 'POST', body: fd,
  });
  assert.equal(r.status, 404);
});

test('Paper Rx: extracted draft can be re-used to sign via existing endpoint', async () => {
  // Upload first to get the extracted draft into the system.
  const up = await uploadPhoto();
  const draft = up.body.extracted;
  // The existing /prescription/sign endpoint uses {name,strength,frequency,duration}
  // shape. Map the paper-rx schema (name,dose,frequency,duration) → that shape.
  const mappedDraft = {
    findings_diagnosis: draft.diagnosis,
    medications: draft.medications.map((m) => ({
      name: m.name, strength: m.dose, frequency: m.frequency,
      duration: m.duration, indication: m.reason,
    })),
    investigations: (draft.investigations || []).map((name) => ({ name })),
    followup: draft.followup,
    patient_instructions: draft.instructions,
    source: 'paper',
  };

  // The fresh-link encounter is in DRAFT — push it to IN_CONSULT before sign.
  // (We don't go through the full intake; sign() only requires an encounter
  // in IN_CONSULT.) Use the state-machine endpoint.
  // DRAFT → IN_PROGRESS → SUBMITTED → READY → IN_CONSULT
  for (const target of ['IN_PROGRESS', 'SUBMITTED', 'READY', 'IN_CONSULT']) {
    const t = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/state/${target}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: 'TestRig', activity: `WALK_TO_${target}` }),
    });
    assert.equal(t.status, 200, `walk to ${target} should succeed (got ${t.status} ${JSON.stringify(t.body)})`);
  }

  const signed = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription/sign`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft: mappedDraft, doctor: 'Dr. Sharma' }),
  });
  assert.equal(signed.status, 200);
  assert.equal(signed.body.medicationRequests.length, 2, 'both meds become MedicationRequests');
  // Provenance should reference the paper-rx photo (Media) we uploaded.
  const photoRef = `Media/${up.body.photoId}`;
  const evidence = signed.body.evidence || [];
  assert.ok(evidence.some((e) => e.reference === photoRef), 'paper-rx photo is in the provenance evidence chain');
});
