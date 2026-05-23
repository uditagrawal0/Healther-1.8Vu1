/**
 * Worker 3 (Wave 2) — reception queue row actions.
 *
 * Wires up:
 *  - "Resend link"           → POST /api/v1/opd/encounters/:id/resend-link
 *  - "Hand tablet"           → /healther/opd/reception/tablet-intake/:id
 *  - "Open in new tab"       → uses the bridge's reception.linkUrl
 *  - "Walk-in patient"       → POST /api/v1/opd/appointments (now+5min)
 *  - "Notify reception/doctor" → POST /api/v1/opd/encounters/:id/flag
 *
 * The HTML-side wiring is covered by:
 *   1. the click router in frontend/shared/opd-mockup-bridge.js (data-action
 *      attributes + label-regex matchers)
 *   2. the data-action attributes on the JSX-rendered buttons
 *
 * These tests verify the server-side endpoints the click router calls + the
 * HTML actually carries the data-action attributes the router routes on.
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

let srv;
let encounterId;
let secondEncounterId;

before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });

  // Seed an appointment so the reception view + flag/resend tests have a
  // real encounter to operate on.
  const r = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Walk-in Test', phone: '+91 90000 00001', age: 40, sex: 'M', language: 'en',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  assert.equal(r.status, 200);
  encounterId = r.body.encounter.id;
});

after(async () => { await srv.stop(); });

// ── Server endpoints ─────────────────────────────────────────────────────

test('Reception · Resend link returns a fresh magic link for the encounter', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/resend-link`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(r.status, 200);
  assert.ok(typeof r.body.token === 'string' && r.body.token.length > 20, 'token returned');
  assert.match(r.body.link, /\/healther\/opd\/intake\?token=/);
  assert.equal(r.body.communication?.resourceType, 'Communication');
});

test('Reception · Resend link 404s for unknown encounter', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/encounters/opd-does-not-exist/resend-link'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(r.status, 404);
});

test('Reception · POST /encounters/:id/flag flips _healther.priority=true', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/flag`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'priority', value: true }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.encounterId, encounterId);
  assert.equal(r.body.healther?.priority, true);
});

test('Reception · /flag rejects missing key with 400', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/flag`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: true }),
  });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /key/);
});

test('Reception · /flag 404s for unknown encounter', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/encounters/opd-not-real/flag'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'priority', value: true }),
  });
  assert.equal(r.status, 404);
});

test('Reception view picks up the priority flag + linkUrl for the row', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/reception/today'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  const row = r.body.rows.find((x) => x.encounterId === encounterId);
  assert.ok(row, 'seeded encounter shows in reception view');
  assert.equal(row.priority, true, 'priority flag visible in reception view');
  // linkUrl + linkLastSentAt come from the most recent intake_invitation
  // Communication, which the resend test above just created.
  assert.ok(typeof row.linkUrl === 'string' && row.linkUrl.includes('/healther/opd/intake?token='),
    'reception row carries linkUrl for the "Open in new tab" action');
  assert.ok(row.linkLastSentAt, 'reception row carries linkLastSentAt timestamp');
});

// ── Walk-in flow: POST /appointments creates a brand-new row ────────────

test('Walk-in patient · POST /appointments creates a row for "now + 5min"', async () => {
  const iso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const r = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Reception Walk-In', phone: '+91 90000 00002', age: 28, sex: 'F', language: 'hi',
      appointment_iso: iso,
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  assert.equal(r.status, 200);
  assert.ok(r.body.encounter?.id, 'walk-in returned encounter id');
  secondEncounterId = r.body.encounter.id;
  // The new row should appear in the reception view immediately.
  const rv = await jsonReq(srv.url('/api/v1/opd/view/reception/today'));
  assert.equal(rv.status, 200);
  const found = rv.body.rows.find((x) => x.encounterId === secondEncounterId);
  assert.ok(found, 'walk-in row visible in reception view');
});

// ── HTML / bridge wiring ─────────────────────────────────────────────────

test('Reception OPD Queue.html renders + carries data-action wiring', async () => {
  const r = await fetch(srv.url('/healther/opd/reception/queue'));
  assert.equal(r.status, 200);
  const html = await r.text();
  // The 5 row-action / toolbar wirings the bridge router routes on:
  for (const action of [
    'reception:resend',
    'reception:tablet',
    'reception:open-link',
    'reception:walkin',
    'reception:priority',
  ]) {
    assert.ok(html.includes(`data-action="${action}"`),
      `Reception queue HTML must carry data-action="${action}"`);
  }
});

test('opd-mockup-bridge.js click router knows the reception action labels', async () => {
  // Read the bridge directly so this test catches accidental removal of
  // any of the routed action keywords.
  const bridge = fs.readFileSync(path.join(ROOT, 'frontend', 'shared', 'opd-mockup-bridge.js'), 'utf8');
  for (const key of [
    'reception:resend',
    'reception:tablet',
    'reception:open-link',
    'reception:walkin',
    'reception:priority',
  ]) {
    assert.ok(bridge.includes(`'${key}'`), `bridge must reference action key ${key}`);
  }
  // The resend handler must hit the canonical endpoint, not the
  // pre-existing wrong path under /reception/encounters/...
  assert.ok(bridge.includes('/api/v1/opd/encounters/${eid}/resend-link'),
    'bridge calls canonical resend endpoint');
  assert.ok(bridge.includes('/api/v1/opd/encounters/${eid}/flag'),
    'bridge calls /flag endpoint');
  assert.ok(bridge.includes('openWalkInForm'),
    'bridge exposes the openWalkInForm helper');
});

test('Reception queue mockup loads OPDBridge + bootstrap injection', async () => {
  // This is the same self-bootstrap pattern every other OPD mockup uses.
  // We don't strictly need a token-rooted bootstrap for the reception queue
  // (it lists today's encounters), but the page must include the bridge.
  const r = await fetch(srv.url('/healther/opd/reception/queue'));
  const html = await r.text();
  assert.ok(html.includes('opd-mockup-bridge.js'), 'mockup includes the bridge');
});
