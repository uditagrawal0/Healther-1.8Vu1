import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

async function createEnc() {
  return jsonReq(srv.url('/api/v1/opd/encounters'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patient: { id: 'suman-devi', displayName: 'Suman Devi', age: 42, sex: 'F' },
      appointment: { start: new Date().toISOString(), doctorId: 'sharma', doctorDisplay: 'Dr. Sharma', department: 'General Medicine' },
    }),
  });
}

test('OPD: feature flag enables /opd/_health', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/_health'));
  assert.equal(r.status, 200);
  assert.equal(r.body.surface, 'opd');
});

test('OPD: create encounter in DRAFT', async () => {
  const r = await createEnc();
  assert.equal(r.status, 200);
  assert.equal(r.body.state, 'DRAFT');
  assert.equal(r.body.encounter.class.code, 'AMB');
  assert.ok(r.body.encounter.extension.some((e) => e.url.endsWith('opd-state')));
});

test('OPD: full happy path transitions', async () => {
  const r = await createEnc();
  const id = r.body.encounter.id;
  for (const target of ['IN_PROGRESS', 'SUBMITTED', 'READY', 'IN_CONSULT', 'PRESCRIBED', 'COMPLETED']) {
    const t = await jsonReq(srv.url(`/api/v1/opd/encounters/${id}/state/${target}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actor: 'Test' }),
    });
    assert.equal(t.status, 200, `transition to ${target} should 200 (got ${t.status} ${JSON.stringify(t.body)})`);
    assert.equal(t.body.state, target);
  }
  // History has one provenance per transition + initial create.
  const h = await jsonReq(srv.url(`/api/v1/opd/encounters/${id}/history`));
  assert.ok(h.body.provenance.length >= 7, `expected ≥7 provenance, got ${h.body.provenance.length}`);
});

test('OPD: disallowed transition is rejected with 400', async () => {
  const r = await createEnc();
  const id = r.body.encounter.id;
  // DRAFT → PRESCRIBED is illegal
  const t = await jsonReq(srv.url(`/api/v1/opd/encounters/${id}/state/PRESCRIBED`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actor: 'Test' }),
  });
  assert.equal(t.status, 400);
});

test('OPD: idempotent transition (same target twice → one extra provenance)', async () => {
  const r = await createEnc();
  const id = r.body.encounter.id;
  await jsonReq(srv.url(`/api/v1/opd/encounters/${id}/state/IN_PROGRESS`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actor: 'X' }) });
  const t = await jsonReq(srv.url(`/api/v1/opd/encounters/${id}/state/IN_PROGRESS`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actor: 'X' }) });
  assert.equal(t.status, 200);
  assert.equal(t.body.transitioned, false);
});

test('OPD: GET unknown encounter is 404', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/encounters/does-not-exist'));
  assert.equal(r.status, 404);
});
