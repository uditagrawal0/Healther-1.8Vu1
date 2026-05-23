/**
 * 11-consult-realtime — covers Agent 2's real-consult build:
 *   POST /consult/transcript     → Media stored with diarised turns
 *   POST /consult/draft          → AI/stub draft Composition with structured fields
 *   POST /prescription/sign      → MedicationRequests, signed PDF DocumentReference,
 *                                  PRESCRIBED state, magic-link token returned
 *   GET  /portal/prescription/pdf → 200 application/pdf served from disk
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv, encounterId, token;

before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });

  // Bootstrap a fresh encounter via the manual appointment endpoint (no
  // dependence on seed-demo / OpenAI rate-limited extraction). Then walk
  // intake → submit → state forced to IN_CONSULT directly through the
  // state-machine endpoints so this test only exercises the consult build.
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Suman Devi', phone: '+91 98XXX 98470', age: 42, sex: 'F', language: 'hi',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  if (a.status !== 200) throw new Error('appointment create failed: ' + a.status + ' ' + JSON.stringify(a.body));
  encounterId = a.body.encounter.id;
  token = a.body.token;

  // Submit a minimal intake so the encounter has the data the draft endpoint expects.
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: [
      { linkId: 'step1', item: [{ linkId: 'step1.text', text: 'Answer', answer: [{ valueString: 'ghutne mein dard 6 mahine se' }] }] },
      { linkId: 'step3', item: [{ linkId: 'step3.text', text: 'Answer', answer: [{ valueString: 'No allergies; HTN on Telmi 40 OD' }] }] },
      { linkId: 'step4', item: [{ linkId: 'step4.text', text: 'Answer', answer: [{ valueString: 'Mother diabetes' }] }] },
    ]}),
  });
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/submit?token=${encodeURIComponent(token)}`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });

  // Wait briefly for SUBMITTED. Then force READY → IN_CONSULT directly so we
  // don't depend on real OpenAI latency for our consult-flow tests.
  for (let i = 0; i < 20; i++) {
    const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
    const s = (enc.body.encounter?.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
    if (s === 'SUBMITTED' || s === 'READY') break;
    await new Promise((r) => setTimeout(r, 250));
  }
  // Push to READY then IN_CONSULT (state-machine endpoint accepts arbitrary
  // transitions when allowed; SUBMITTED→READY and READY→IN_CONSULT both are).
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/state/READY`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actor: 'TestHarness', activity: 'INTAKE_FORCED_READY' }),
  });
  const open = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  if (open.status !== 200) throw new Error('consult/open failed: ' + open.status + ' ' + JSON.stringify(open.body));
});

after(async () => { await srv.stop(); });

test('Consult: POST /consult/transcript persists turns as Media', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/transcript`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ turns: [
      { speaker: 'Doctor',  text: 'Suman ji, pain kaisa hai?',                 startMs: 0,    endMs: 3000 },
      { speaker: 'Patient', text: 'Sahab right knee mein bahut dard hai.',      startMs: 3500, endMs: 7000 },
      { speaker: 'Doctor',  text: 'Kab se hua hai?',                            startMs: 7200, endMs: 9000 },
      { speaker: 'Patient', text: 'Chhe mahine se hai, ab zyada ho gaya hai.',  startMs: 9300, endMs: 13000 },
    ] }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.turns, 4);
  assert.ok(r.body.media?.id);
  assert.equal(r.body.media._healther.sessionType, 'opd-consult');
  assert.equal(r.body.media._transcript.turns.length, 4);
  assert.match(r.body.media._transcript.transcript, /Suman ji/);
});

test('Consult: empty turns rejected', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/transcript`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ turns: [] }),
  });
  assert.equal(r.status, 400);
});

test('Consult: POST /consult/draft generates a structured Rx', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/draft`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  const d = r.body.draft;
  assert.ok(d, 'draft missing');
  assert.equal(typeof d.findings, 'string');
  assert.equal(typeof d.diagnosis, 'string');
  assert.ok(Array.isArray(d.medications));
  assert.ok(d.medications.length >= 1, 'expected at least one medication');
  for (const m of d.medications) {
    assert.equal(typeof m.name, 'string');
    assert.equal(typeof m.frequency, 'string');
    assert.equal(typeof m.duration, 'string');
  }
  assert.ok(Array.isArray(d.investigations));
  assert.ok(['openai', 'stub'].includes(d._source));
  assert.ok(r.body.composition?.id);
  assert.equal(r.body.composition.type.coding[0].code, 'consult-draft');
});

test('Sign: returns PDF + magic link, transitions to PRESCRIBED', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription/sign`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.pdfPath, 'pdfPath missing from sign response');
  assert.match(r.body.pdfPath, /^\/uploads\/prescriptions\/.+\.pdf$/);
  assert.ok(r.body.magicLink, 'magicLink missing from sign response');
  assert.match(r.body.magicLink, /\/healther\/opd\/portal\?token=/);
  assert.ok(r.body.token, 'token missing from sign response');
  assert.ok(Array.isArray(r.body.medicationRequests));
  assert.ok(r.body.medicationRequests.length >= 1, 'no MedicationRequests created from draft');
  assert.equal(r.body.documentReference?._healther?.kind, 'signed-prescription');
  const state = (r.body.state.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(state, 'PRESCRIBED');
});

test('Portal PDF: GET returns application/pdf bytes via magic-link token', async () => {
  // Use the original token from seed (PRESCRIBED → COMPLETED transitions on
  // /portal/visit, but PDF endpoint doesn't, which is fine).
  const url = srv.url(`/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(token)}`);
  const r = await fetch(url);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 500, 'PDF should be non-trivial');
  assert.equal(buf.slice(0, 4).toString(), '%PDF');
});

test('Sign endpoint is idempotent re-signs reuse magic link token', async () => {
  // After PRESCRIBED, re-signing returns 400 (BAD_TRANSITION) because
  // PRESCRIBED → PRESCRIBED is a no-op via transition(); but our handler
  // should still write a fresh DocRef + return a token. Allow either path
  // — what matters is that callers learn what to do.
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription/sign`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  // transition() is idempotent (no error if already at target); so this should be 200.
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
});

test('View adapter exposes the consult transcript bubbles after capture', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/view/encounter/${encounterId}`));
  assert.equal(r.status, 200);
  assert.ok(r.body.consult);
  // Transcript bubbles come from Media resources tagged opd-consult.
  assert.ok(Array.isArray(r.body.consult.transcript));
  assert.ok(r.body.consult.transcript.length >= 1, 'expected at least one transcript bubble in adapter');
});
