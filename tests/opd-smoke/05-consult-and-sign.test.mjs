import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv, token, encounterId;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Suman Devi', phone: '+91 98XXX 98470', age: 42, sex: 'F',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  token = a.body.token;
  encounterId = a.body.encounter.id;
  // Patient walks intake.
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: [
      { linkId: 'step1', item: [{ linkId: 'step1.text', answer: [{ valueString: 'ghutne mein dard 6 mahine se' }] }] },
      { linkId: 'step3', item: [{ linkId: 'step3.text', answer: [{ valueString: 'No allergies; HTN on Telma 40 OD' }] }] },
      { linkId: 'step4', item: [{ linkId: 'step4.text', answer: [{ valueString: 'Mother diabetes; father HTN' }] }] },
    ]}),
  });
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/submit?token=${encodeURIComponent(token)}`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  // Poll for READY (extraction may use real OpenAI; up to 30s).
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
    const s = (enc.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
    if (s === 'READY') break;
    await new Promise((r) => setTimeout(r, 500));
  }
});
after(async () => { await srv.stop(); });

test('Consult: open transitions to IN_CONSULT', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doctor: 'Dr. Sharma' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.state, 'IN_CONSULT');
});

test('Consult: GET returns intake + extraction', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult`));
  assert.equal(r.status, 200);
  assert.ok(r.body.intake);
  assert.ok(r.body.extraction, 'AI-extracted composition exists');
  assert.ok(r.body.extraction.section.length >= 7);
});

test('Consult: doctor verifies a section → confirm chip persisted', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/verify`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sectionCode: 'chief_complaint', action: 'confirm', doctor: 'Dr. Sharma' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.section._verification.action, 'confirm');
});

test('Prescription: draft + sign → 2 MedicationRequests + state PRESCRIBED', async () => {
  const draft = {
    findings_diagnosis: 'Osteoarthritis of knee · Hypertension',
    medications: [
      { name: 'Paracetamol', strength: '650 mg', frequency: 'TDS', duration: '5 days', instructions: 'After meals', indication: 'Pain' },
      { name: 'Glucosamine', strength: '500 mg', frequency: 'OD', duration: '30 days', instructions: 'With water', indication: 'Joint' },
    ],
    investigations: [{ name: 'X-ray both knees AP/lateral' }, { name: 'FBS' }],
    followup: '2 weeks',
    patient_instructions: 'Rest, ice 15 min ×3/day',
  };
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft }),
  });
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription/sign`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft, doctor: 'Dr. Sharma' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.medicationRequests.length, 2);
  const state = (r.body.state.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(state, 'PRESCRIBED');
  assert.ok(r.body.evidence.length >= 1, 'evidence chain has at least the intake reference');
});

test('Provenance chain has signed event', async () => {
  const h = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/history`));
  const signed = h.body.provenance.find((p) => p.activity?.coding?.[0]?.code === 'PRESCRIPTION_SIGNED');
  assert.ok(signed, 'PRESCRIPTION_SIGNED provenance exists');
  assert.ok(signed.entity?.length >= 1, 'signed provenance carries evidence');
});

test('Portal: GET visit summary returns medications + transitions to COMPLETED', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/portal/visit?token=${encodeURIComponent(token)}`));
  assert.equal(r.status, 200);
  assert.equal(r.body.medications.length, 2);
  const state = (r.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(state, 'COMPLETED');
});

test('Portal: prescription PDF renders bytes', async () => {
  const r = await fetch(srv.url(`/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(token)}`));
  assert.equal(r.status, 200);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 500, 'PDF should be non-trivial');
  assert.ok(buf.slice(0, 4).toString() === '%PDF', 'starts with %PDF magic');
});
