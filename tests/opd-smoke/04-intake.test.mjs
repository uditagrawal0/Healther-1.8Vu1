import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv, token, encounterId;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  // Bootstrap Suman.
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Suman Devi', phone: '+91 98XXX 98470', age: 42, sex: 'F', language: 'hi',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  token = a.body.token;
  encounterId = a.body.encounter.id;
});
after(async () => { await srv.stop(); });

test('Intake: token resolves to encounter', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/_resolve-token?token=' + encodeURIComponent(token)));
  assert.equal(r.status, 200);
  assert.equal(r.body.encounterId, encounterId);
});

test('Intake: GET intake requires token; valid token returns 5-step QR', async () => {
  const bad = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake`));
  assert.equal(bad.status, 401);
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`));
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.intake.item));
  assert.equal(r.body.intake.item.length, 5);
  assert.deepEqual(r.body.intake.item.map((it) => it.text), [
    'You and your main problem',
    'Problem details',
    'Past and family history',
    'Medicines and allergies',
    'Lifestyle and anything else',
  ]);
});

test('Intake: PATCH auto-saves and flips state to IN_PROGRESS', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: [
      { linkId: 'step1', item: [{ linkId: 'step1.text', text: 'Answer', answer: [{ valueString: 'ghutne mein dard 6 mahine se' }] }] },
    ]}),
  });
  assert.equal(r.status, 200);
  const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
  const state = (enc.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(state, 'IN_PROGRESS');
});

test('Intake: submit transitions through SUBMITTED → READY (stub extraction)', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/submit?token=${encodeURIComponent(token)}`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: [
      { linkId: 'step3', item: [{ linkId: 'step3.text', text: 'Answer', answer: [{ valueString: 'No allergies; HTN' }] }] },
    ]}),
  });
  assert.equal(r.status, 200);
  // Wait briefly for async extraction.
  await new Promise((res) => setTimeout(res, 800));
  const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
  const state = (enc.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.ok(['SUBMITTED', 'READY'].includes(state), `state should be SUBMITTED or READY, got ${state}`);
});
