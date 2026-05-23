import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

// End-to-end flow that mirrors what the browser sees: seed a fresh-link demo,
// then check that every canonical mockup route returns 200 with the right
// bootstrap script injected for the seeded encounter.

test('Seed → walk every canonical screen via the seeded encounter', async () => {
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(seed.status, 200);
  const id = seed.body.encounterId;
  const token = seed.body.token;

  const routes = [
    { url: '/healther/opd/intake?token=' + encodeURIComponent(token),         expect: 'intake' },
    { url: '/healther/opd/intake/step/1?token=' + encodeURIComponent(token),  expect: 'intake' },
    { url: '/healther/opd/intake/review?token=' + encodeURIComponent(token),  expect: 'intake' },
    { url: '/healther/opd/portal?token=' + encodeURIComponent(token),         expect: 'portal' },
    { url: '/healther/opd/doctor/queue',                                       expect: 'queue' },
    { url: '/healther/opd/doctor/consult/' + id,                               expect: 'encounter' },
    { url: '/healther/opd/doctor/consult-tablet/' + id,                        expect: 'encounter' },
    { url: '/healther/opd/doctor/consult/' + id + '/prescription',             expect: 'encounter' },
    { url: '/healther/opd/doctor/consult/' + id + '/paper',                    expect: 'encounter' },
    { url: '/healther/opd/reception/queue',                                    expect: 'reception' },
    { url: '/healther/opd/reception/tablet-intake/' + id,                      expect: 'encounter' },
  ];

  for (const { url, expect } of routes) {
    const r = await fetch(srv.url(url));
    assert.equal(r.status, 200, `${url} returned ${r.status}`);
    const t = await r.text();
    assert.match(t, /<!doctype html/i);
    assert.match(t, /\/api\/v1\/opd\/view\/bootstrap\.js/);
    assert.match(t, new RegExp(`route=${expect}`));
    assert.match(t, /\/frontend\/shared\/opd-mockup-bridge\.js/);
    assert.ok(!/medclump/i.test(t), `${url} has MedClump leak`);
  }
});

test('Bootstrap payload for seeded encounter contains shaped intake data', async () => {
  // The `ready` mode runs OpenAI extraction which is occasionally flaky;
  // retry up to 3 times before giving up.
  let seed; let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ready' }),
    });
    if (seed.status === 200) { lastErr = null; break; }
    lastErr = `Attempt ${attempt + 1}: ${seed.status} ${JSON.stringify(seed.body)}`;
    await new Promise((r) => setTimeout(r, 800));
  }
  if (lastErr) throw new Error('seed-demo failed after retries: ' + lastErr);
  const id = seed.body.encounterId;
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=encounter&id=' + encodeURIComponent(id)));
  const t = await r.text();
  const data = JSON.parse(t.replace(/^window\.__OPD_DATA__\s*=\s*/, '').replace(/;\s*$/, ''));
  const enc = data.encounter;
  assert.ok(enc, 'encounter present');
  assert.ok(enc.patient.displayName, 'patient displayName');
  assert.ok(enc.encounter.state, 'state present');
  // No raw JSON objects inside intake sections (the original bug we're guarding against).
  for (const m of enc.intake.current_medications.items) {
    assert.equal(typeof m.name, 'string', `medication name is string, got ${JSON.stringify(m)}`);
    assert.ok(!/\{"items":/.test(JSON.stringify(m)), 'no nested {items:} inside a medication row');
  }
  for (const a of enc.intake.allergies.items) {
    assert.equal(typeof a.name, 'string', 'allergy name is string');
  }
  assert.ok(['absent','present','unknown'].includes(enc.intake.allergies.status), 'allergies.status is one of three');
});

test('Doctor queue view rows contain seeded patient', async () => {
  resetOpdData();
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
  });
  const id = seed.body.encounterId;
  const r = await jsonReq(srv.url('/api/v1/opd/view/queue/today'));
  assert.equal(r.status, 200);
  const row = r.body.rows.find((x) => x.encounterId === id);
  assert.ok(row, 'seeded encounter visible in queue view');
  // Per JSX contract:
  assert.equal(typeof row.name, 'string');
  assert.ok(['DRAFT','IN_PROGRESS','READY','IN_CONSULT','COMPLETED'].includes(row.state));
  assert.ok(['ready','in_progress','not_started'].includes(row.intake));
  assert.ok(Array.isArray(row.preview));
});
