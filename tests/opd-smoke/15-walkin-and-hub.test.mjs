// Worker 2 (Wave 2) — Hub success card + Doctor queue Walk-in patient.
//
// These flows are largely in-browser (modal dialog, sessionStorage,
// navigation), so this file only exercises the API-side contract that the
// two new UI flows depend on:
//
//   1. POST /api/v1/opd/appointments works with the exact payload shape
//      the hub form and walk-in modal send (including walk-in's
//      "now + 5 min" appointment_iso), and returns an encounter id we can
//      navigate to via /healther/opd/doctor/consult/<id>.
//   2. The Doctor Queue page is served and references queue.jsx so the
//      walk-in dialog component (added to queue.jsx) is actually loaded.
//   3. The hub page (frontend/opd/hub.html) is served and contains the
//      new "Open as doctor →" button wiring + Recent creations hooks.
//
// Smoke baseline before this file: 111 tests, 96 pass, 15 pre-existing
// failures. This file adds tests; none of them should regress the rest.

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

test('Hub form payload → /appointments returns encounter the doctor can open', async () => {
  // Mirrors exactly what frontend/opd/hub.html POSTs after the form is
  // submitted (after we pre-fill datetime-local with now + 30min, etc).
  const r = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test Walkin',
      age: '30',
      sex: 'M',
      phone: '+91 90000 00001',
      appointment_iso: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      doctor_id: 'sharma',
      doctor_name: 'Dr. Arvind Sharma',
      department: 'General Medicine',
    }),
  });
  assert.equal(r.status, 200, 'POST /appointments must succeed for hub payload');
  assert.ok(r.body.encounter && r.body.encounter.id, 'response has encounter.id');
  assert.ok(r.body.patient && r.body.patient.name && r.body.patient.name[0], 'response has patient.name');
  // The "Open as doctor →" button is just a link to this URL. We don't
  // assert the consult page renders the patient name here — the consult
  // pipeline has its own dedicated test files. What this test guarantees
  // is that the hub knows a valid encounter id immediately after create.
  const consultRoute = '/healther/opd/doctor/consult/' + encodeURIComponent(r.body.encounter.id);
  const page = await fetch(srv.url(consultRoute));
  assert.equal(page.status, 200, 'consult page renders for the new encounter');
});

test('Walk-in payload (now + 5min, only name) → /appointments still succeeds', async () => {
  // Mirrors what queue.jsx's WalkInDialog POSTs when the doctor fills in
  // only the patient name and submits.
  const appointmentIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const r = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Quick Walkin',
      appointment_iso: appointmentIso,
      doctor_id: 'sharma',
      doctor_name: 'Dr. Arvind Sharma',
      department: 'General Medicine',
    }),
  });
  assert.equal(r.status, 200, 'walk-in payload must succeed even without age/sex/phone');
  assert.ok(r.body.encounter && r.body.encounter.id, 'walk-in returns encounter id');
  // The dialog navigates to this URL immediately on success.
  const navHref = '/healther/opd/doctor/consult/' + encodeURIComponent(r.body.encounter.id);
  assert.match(navHref, /^\/healther\/opd\/doctor\/consult\/[^/]+$/);
});

test('Doctor queue page is served and bootstraps queue.jsx (walk-in dialog lives there)', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/queue'));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<!doctype html/i);
  // queue.jsx is the file we modified to add WalkInDialog; the bootstrap
  // injected by the Doctor OPD Queue.html mockup must fetch it by name.
  assert.match(html, /queue\.jsx/, 'queue.html bootstrap references queue.jsx');
});

test('queue.jsx source contains the Walk-in dialog wiring (sanity check)', async () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'frontend', 'opd-design-system', 'queue.jsx'),
    'utf-8'
  );
  assert.match(src, /opd:walkin-open/, 'walk-in dispatch event present');
  assert.match(src, /WalkInDialog/, 'WalkInDialog component present');
  assert.match(src, /\/api\/v1\/opd\/appointments/, 'walk-in submit POSTs to /appointments');
  assert.match(src, /\/healther\/opd\/doctor\/consult\//, 'walk-in navigates to consult on success');
});

test('hub.html has the three success-card buttons + Recent creations + datetime prefill', async () => {
  const r = await fetch(srv.url('/healther/opd/'));
  assert.equal(r.status, 200);
  const html = await r.text();
  // Three navigation actions on the success card.
  assert.match(html, /data-action="open-patient"/, '"Open as patient" button present');
  assert.match(html, /data-action="open-doctor"/, '"Open as doctor" button present');
  assert.match(html, /data-action="open-reception"/, '"Open reception queue" button present');
  // Recent creations host element + sessionStorage wiring.
  assert.match(html, /id="recent-creations"/, 'recent-creations host present');
  assert.match(html, /healther\.opd\.hub\.recent/, 'sessionStorage key wired');
  // Pre-fill helpers (setNow rounds to nearest 5 min, prefillPhone adds +91).
  assert.match(html, /function setNow/, 'setNow helper present');
  assert.match(html, /function prefillPhone/, 'prefillPhone helper present');
  assert.match(html, /Math\.round\(m \/ 5\) \* 5/, 'datetime-local rounded to 5 min');
});
