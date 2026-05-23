import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

test('Appt: manual create returns patient + appointment + encounter + link', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Suman Devi', phone: '+91 98XXX 98470', age: 42, sex: 'F', language: 'hi',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
      mrn: 'UH-2026-04-2103',
    }),
  });
  assert.equal(r.status, 200);
  assert.ok(r.body.patient?.id);
  assert.ok(r.body.appointment?.id);
  assert.ok(r.body.encounter?.id);
  assert.match(r.body.link, /\/healther\/opd\/intake\?token=/);
  assert.equal(r.body.communication.resourceType, 'Communication');
});

test('Appt: today endpoint returns the seeded row', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/appointments/today'));
  assert.equal(r.status, 200);
  assert.ok(r.body.rows.length >= 1);
  const row = r.body.rows.find((x) => x.patient?.name === 'Suman Devi');
  assert.ok(row, 'Suman row present');
  assert.equal(row.state, 'DRAFT');
});

test('Magic link: invalid token is 401', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/encounters/whatever/intake?token=bad'));
  assert.equal(r.status, 401);
});

test('Reception demo console returns links', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/demo/links'));
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.rows));
});

test('Resend link returns a fresh token', async () => {
  const today = await jsonReq(srv.url('/api/v1/opd/appointments/today'));
  const row = today.body.rows.find((x) => x.patient?.name === 'Suman Devi');
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${row.encounterId}/resend-link`), { method: 'POST' });
  assert.equal(r.status, 200);
  assert.ok(r.body.link.length > 30);
});
