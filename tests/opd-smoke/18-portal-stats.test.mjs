/**
 * Worker 5 (Wave 2) — Portal empty state + Hub live stats.
 *
 * Covers:
 *   - GET /api/v1/opd/view/stats schema (today / allTime / lastSeededAt)
 *   - Stats counts move when an encounter is seeded
 *   - Patient portal returns consult.signed:false for a fresh seed
 *     (so summary.jsx renders the "in progress" empty state)
 *   - summary.jsx contains the empty-state copy
 *   - hub.html wires the live stats fetch
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

test('GET /api/v1/opd/view/stats returns ok shape with empty counts on fresh server', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/stats'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.today && typeof r.body.today === 'object', 'today block present');
  for (const k of ['encounters', 'ready', 'inConsult', 'prescribed', 'paperRx']) {
    assert.equal(typeof r.body.today[k], 'number', `today.${k} is number`);
  }
  assert.ok(r.body.allTime && typeof r.body.allTime === 'object', 'allTime block present');
  for (const k of ['patients', 'encounters', 'signedRx']) {
    assert.equal(typeof r.body.allTime[k], 'number', `allTime.${k} is number`);
  }
  assert.ok('lastSeededAt' in r.body, 'lastSeededAt key present');
  assert.equal(typeof r.body.generatedAt, 'string');
});

test('Seeding a fresh-link demo bumps today.encounters and sets lastSeededAt', async () => {
  const before = await jsonReq(srv.url('/api/v1/opd/view/stats'));
  const beforeCount = before.body.today.encounters;

  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(seed.status, 200);
  assert.ok(seed.body.encounterId);
  assert.ok(seed.body.token);

  const after = await jsonReq(srv.url('/api/v1/opd/view/stats'));
  assert.equal(after.status, 200);
  assert.ok(
    after.body.today.encounters >= beforeCount + 1,
    `today.encounters should grow (was ${beforeCount}, now ${after.body.today.encounters})`,
  );
  assert.equal(typeof after.body.lastSeededAt, 'string', 'lastSeededAt set after seed-demo');
  assert.ok(after.body.allTime.patients >= 1, 'patients counted after first seed');
});

test('Portal view for a freshly-seeded encounter has consult.signed === false', async () => {
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(seed.status, 200);
  const token = seed.body.token;

  const portal = await jsonReq(srv.url('/api/v1/opd/view/portal?token=' + encodeURIComponent(token)));
  assert.equal(portal.status, 200);
  assert.equal(portal.body.ok, true);
  assert.ok(portal.body.consult, 'consult block present');
  assert.equal(portal.body.consult.signed, false, 'fresh encounter must be unsigned');
  assert.ok(portal.body.patient && portal.body.patient.displayName, 'patient block present');
});

test('Portal HTML page (/healther/opd/portal) loads 200 and references summary.jsx', async () => {
  const seed = await jsonReq(srv.url('/api/v1/opd/_seed-demo'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'fresh-link' }),
  });
  assert.equal(seed.status, 200);
  const token = seed.body.token;
  const r = await fetch(srv.url('/healther/opd/portal?token=' + encodeURIComponent(token)));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.includes('summary.jsx'), 'portal page must load summary.jsx');
  assert.ok(text.includes('view/bootstrap.js?route=portal'), 'portal page must inject bootstrap with route=portal');
});

test('summary.jsx contains the pre-signed empty-state copy', async () => {
  const p = path.join(ROOT, 'frontend', 'opd-design-system', 'summary.jsx');
  const src = fs.readFileSync(p, 'utf-8');
  // Hindi headline + English supportive copy from Worker 5 spec.
  assert.ok(src.includes('हमने आपकी समस्या नोट कर ली है'), 'Hindi headline present');
  assert.ok(/Your visit is in progress/i.test(src), 'English "in progress" present');
  assert.ok(/wait for the SMS notification/i.test(src), 'wait-for-SMS line present');
  assert.ok(/Visit recorded/i.test(src), 'visit-recorded footer card present');
  assert.ok(/portal\.consult\.signed/.test(src), 'gates on portal.consult.signed');
});

test('hub.html wires the /view/stats fetch + 10s refresh + Refresh now button', async () => {
  const p = path.join(ROOT, 'frontend', 'opd', 'hub.html');
  const src = fs.readFileSync(p, 'utf-8');
  assert.ok(src.includes('/api/v1/opd/view/stats'), 'hub fetches /view/stats');
  assert.ok(/setInterval\(\s*fetchStats\s*,\s*10000\s*\)/.test(src), 'hub refreshes every 10s');
  assert.ok(/Refresh now/i.test(src), 'Refresh now button text');
  assert.ok(/Last updated/i.test(src), 'Last updated label');
  assert.ok(src.includes('id="stat-encounters"'), 'stat tile for today encounters');
  assert.ok(src.includes('id="stat-ready"'), 'stat tile for ready');
  assert.ok(src.includes('id="stat-inConsult"'), 'stat tile for in-consult');
  assert.ok(src.includes('id="stat-prescribed"'), 'stat tile for prescribed');
});

test('Hub HTML loads 200 and renders new stats-grid markup', async () => {
  const r = await fetch(srv.url('/healther/opd/'));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.includes('id="stats-grid"'), 'stats grid rendered');
  assert.ok(text.includes('Refresh now'), 'Refresh button rendered');
});
