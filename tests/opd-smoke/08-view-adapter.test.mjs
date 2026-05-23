import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

// The view adapter is the one place that returns display-ready shapes to the
// design-system JSX. The contract here is what the mockups consume.

test('GET /view/queue/today returns ok + rows[]', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/queue/today'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.rows));
});

test('GET /view/reception/today returns ok + rows[]', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/reception/today'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.rows));
});

test('GET /view/encounter/:id 404 for unknown id', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/encounter/no-such-id'));
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'not-found');
});

test('Bootstrap JS: /view/bootstrap.js?route=queue serves window.__OPD_DATA__', async () => {
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=queue'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /^window\.__OPD_DATA__\s*=/);
  // Parse the right-hand side to verify it's valid JSON-ish.
  const json = t.replace(/^window\.__OPD_DATA__\s*=\s*/, '').replace(/;\s*$/, '');
  const data = JSON.parse(json);
  assert.equal(data.meta.route, 'queue');
  assert.ok(Array.isArray(data.queue.rows));
});

test('Bootstrap JS: encounter route returns built view when encounter exists', async () => {
  // Seed an encounter first.
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(seed.status, 200);
  const id = seed.body.encounterId;
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=encounter&id=' + encodeURIComponent(id)));
  assert.equal(r.status, 200);
  const t = await r.text();
  const data = JSON.parse(t.replace(/^window\.__OPD_DATA__\s*=\s*/, '').replace(/;\s*$/, ''));
  assert.equal(data.meta.route, 'encounter');
  assert.equal(data.meta.encounterId, id);
  assert.ok(data.encounter, 'encounter view object present');
  assert.ok(data.encounter.encounter, 'encounter sub-object present');
  assert.ok(data.encounter.patient, 'patient sub-object present');
  assert.ok(data.encounter.intake, 'intake sub-object present');
  // Intake shape: no raw JSON in display fields.
  const intake = data.encounter.intake;
  assert.ok(Array.isArray(intake.allergies.items), 'allergies.items is array');
  assert.ok(Array.isArray(intake.current_medications.items), 'current_medications.items is array');
  for (const m of intake.current_medications.items) {
    assert.equal(typeof m.name, 'string', 'medication name is string');
    assert.equal(typeof m.dose, 'string', 'medication dose is string');
  }
});

test('Mockup HTML at /healther/opd/intake injects bootstrap + bridge scripts', async () => {
  const r = await fetch(srv.url('/healther/opd/intake?token=demo'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /\/api\/v1\/opd\/view\/bootstrap\.js\?route=intake/);
  assert.match(t, /\/frontend\/shared\/opd-mockup-bridge\.js/);
});

test('Mockup HTML at /healther/opd/doctor/consult/:id injects route=encounter', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/consult/abc-123'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /route=encounter/);
  assert.match(t, /id=abc-123/);
});

test('Mockup HTML at /healther/opd/doctor/consult-tablet/:id loads ui_kits index', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/consult-tablet/xyz'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /phases\.jsx/);
  assert.match(t, /\/api\/v1\/opd\/view\/bootstrap\.js\?route=encounter/);
});

test('Adapter never returns nested {items:[]} or raw objects in display fields', async () => {
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ready' }),
  });
  assert.equal(seed.status, 200);
  const id = seed.body.encounterId;
  const r = await jsonReq(srv.url('/api/v1/opd/view/encounter/' + encodeURIComponent(id)));
  assert.equal(r.status, 200);
  const enc = r.body;
  // Every value in the chips array should be a string OR { text, muted }
  for (const chip of enc.chips || []) {
    if (typeof chip === 'string') continue;
    assert.equal(typeof chip.text, 'string', 'chip object must have .text string');
  }
  // current_medications items must be objects with primitive fields, NOT
  // raw `{items:[],confidence:1,status:'present'}` shapes.
  for (const m of enc.intake.current_medications.items) {
    assert.equal(typeof m.name, 'string');
    assert.equal(typeof m.dose, 'string');
    assert.equal(typeof m.frequency, 'string');
    assert.equal(typeof m.duration, 'string');
    assert.equal(m.items, undefined, 'must not have nested .items');
    assert.equal(m.status, undefined, 'must not have nested .status');
  }
  for (const a of enc.intake.allergies.items) {
    assert.equal(typeof a.name, 'string');
    assert.equal(a.items, undefined);
  }
  // Past conditions must be { condition, since, status } objects.
  for (const c of enc.intake.past_conditions.items) {
    assert.equal(typeof c.condition, 'string');
  }
  // Family history must be { relation, condition }.
  for (const f of enc.intake.family_history.items) {
    assert.equal(typeof f.relation, 'string');
    assert.equal(typeof f.condition, 'string');
  }
});

test('Adapter renders correct missing[] list when intake is empty', async () => {
  // Fresh appointment with no submitted intake → all 7 sections missing.
  const appt = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(appt.status, 200);
  const r = await jsonReq(srv.url('/api/v1/opd/view/encounter/' + encodeURIComponent(appt.body.encounterId)));
  assert.equal(r.status, 200);
  const m = r.body.intake.missing;
  assert.ok(Array.isArray(m));
  assert.ok(m.length >= 6, `expected most sections missing, got ${m.length}: ${m.join(', ')}`);
  assert.ok(m.includes('Chief complaint'));
});
