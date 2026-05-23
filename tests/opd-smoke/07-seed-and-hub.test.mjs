import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

test('Hub: /healther/opd/ renders branded landing', async () => {
  const r = await fetch(srv.url('/healther/opd/'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(t.includes('Healther OPD'));
  assert.ok(t.includes('Run quick demo'));
  assert.ok(t.includes('Create new patient'));
});

test('Seed demo: mode=fresh-link issues appointment + token', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(r.status, 200);
  assert.ok(r.body.encounterId);
  assert.ok(r.body.token);
  assert.equal(r.body.state, 'DRAFT');
  assert.match(r.body.link, /\/healther\/opd\/intake\?token=/);
});

test('Voice extract: gracefully handles missing audio', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/_voice-extract'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'no-such-session', schema: 'self-intro', lang: 'en' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.fields.transcribed, false);
});

test('Shared healther-ui.js is reachable', async () => {
  const r = await fetch(srv.url('/frontend/shared/healther-ui.js'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(t.includes('HealtherUI'));
  assert.ok(t.includes('voiceForm'));
});

test('Screen 1 (intake landing) is the mockup, not a hand-built page', async () => {
  const r = await fetch(srv.url('/healther/opd/intake?token=demo'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(/<!doctype html/i.test(t));
  assert.ok(!/medclump/i.test(t), 'no MedClump branding');
  // The mockup is React+Babel; should reference Babel-standalone.
  assert.ok(t.includes('babel'), 'mockup loads Babel standalone');
});

test('Screen 6 (consult) is the design-system mockup', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/consult/abc'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(t.includes('consult-shell.jsx'), 'loads consult-shell.jsx');
  assert.ok(t.includes('consult-live.jsx'), 'loads consult-live.jsx');
  assert.ok(t.includes('consult-draft.jsx'), 'loads consult-draft.jsx');
});

test('Screen 6′ (consult tablet) is the 4-phase ui_kits mockup', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/consult-tablet/abc'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(t.includes('phases.jsx'), 'loads phases.jsx');
});

test('Hub seeds demo to READY end-to-end (real OpenAI call when key present)', async () => {
  // This is a slow test: walks through everything. Allow up to 45s.
  const r = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ready' }),
  });
  assert.equal(r.status, 200);
  assert.ok(['READY','SUBMITTED'].includes(r.body.state), `expected READY or SUBMITTED, got ${r.body.state}`);
  // Verify the encounter is visible on doctor's queue.
  const today = await jsonReq(srv.url('/api/v1/opd/appointments/today'));
  const row = today.body.rows.find((x) => x.encounterId === r.body.encounterId);
  assert.ok(row, 'seeded encounter visible on doctor queue');
});
