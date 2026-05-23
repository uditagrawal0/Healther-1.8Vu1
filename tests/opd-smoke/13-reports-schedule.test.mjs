import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  // Seed two appointments today so reports + schedule have something to show.
  for (let n = 1; n <= 2; n++) {
    await jsonReq(srv.url('/api/v1/opd/appointments'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Test Pt ${n}`,
        phone: `+91 90XXX 9000${n}`,
        age: 30 + n,
        sex: n % 2 === 0 ? 'F' : 'M',
        language: 'en',
        appointment_iso: new Date(Date.now() + n * 60 * 60 * 1000).toISOString(),
        doctor_id: 'sharma',
        doctor_name: 'Dr. A',
        department: 'GM',
      }),
    });
  }
});
after(async () => { await srv.stop(); });

test('Reports page /healther/opd/doctor/reports renders 200 + bootstrap', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/reports'));
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  const text = await r.text();
  assert.ok(text.toLowerCase().includes('<!doctype html'));
  assert.ok(text.includes('reports.jsx'), 'mockup should reference reports.jsx');
  assert.ok(text.includes('view/bootstrap.js?route=reports'), 'bootstrap script for route=reports must be injected');
  assert.ok(!/medclump/i.test(text), 'no MedClump branding leak');
});

test('Schedule page /healther/opd/doctor/schedule renders 200 + bootstrap', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/schedule'));
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  const text = await r.text();
  assert.ok(text.toLowerCase().includes('<!doctype html'));
  assert.ok(text.includes('schedule.jsx'), 'mockup should reference schedule.jsx');
  assert.ok(text.includes('view/bootstrap.js?route=schedule'), 'bootstrap script for route=schedule must be injected');
  assert.ok(!/medclump/i.test(text), 'no MedClump branding leak');
});

test('GET /api/v1/opd/view/reports returns ok shape (rows + groups + counts)', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/reports'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.rows), 'rows is array');
  assert.ok(Array.isArray(r.body.groups), 'groups is array');
  assert.ok(r.body.counts && typeof r.body.counts.total === 'number', 'counts.total present');
});

test('GET /api/v1/opd/view/schedule returns days[] with seeded appointments', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/schedule'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(typeof r.body.today, 'string');
  assert.ok(Array.isArray(r.body.days), 'days is array');
  assert.ok(r.body.days.length >= 7, 'at least 7 days returned by default');
  assert.equal(r.body.days[0].label, 'Today');
  // The two seeded appointments should land on Today (most of the time)
  // — but at very late hours (close to midnight UTC) one of the +1h/+2h
  // appointments may cross into Tomorrow. Tolerate either by asserting on
  // the total across the 7-day window.
  assert.ok(r.body.totalAppointments >= 2, `expected ≥ 2 total appts, got ${r.body.totalAppointments}`);
  const allRows = r.body.days.flatMap((d) => d.rows);
  for (const row of allRows) {
    assert.equal(typeof row.time, 'string');
    assert.equal(typeof row.patientName, 'string');
    assert.equal(typeof row.state, 'string');
  }
});

test('Reports view does not break when no data exists yet', async () => {
  // Use a separate server with cleared data.
  resetOpdData();
  const fresh = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  try {
    const r = await jsonReq(fresh.url('/api/v1/opd/view/reports'));
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.deepEqual(r.body.rows, []);
    assert.deepEqual(r.body.groups, []);
    assert.equal(r.body.counts.total, 0);
  } finally {
    await fresh.stop();
  }
});

test('Bootstrap inline JS for reports route includes window.__OPD_DATA__.reports', async () => {
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=reports'));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.startsWith('window.__OPD_DATA__'));
  assert.ok(text.includes('"reports"'));
});

test('Bootstrap inline JS for schedule route includes window.__OPD_DATA__.schedule', async () => {
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=schedule'));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.startsWith('window.__OPD_DATA__'));
  assert.ok(text.includes('"schedule"'));
});
