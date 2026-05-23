import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  // Seed two appointments so the patients view + settings counts have data.
  for (let n = 1; n <= 2; n++) {
    await jsonReq(srv.url('/api/v1/opd/appointments'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: n === 1 ? 'Aanya Test' : 'Zara Test',
        phone: `+91 90XXX 8000${n}`,
        age: 30 + n,
        sex: n % 2 === 0 ? 'F' : 'M',
        language: 'en',
        appointment_iso: new Date(Date.now() + n * 30 * 60 * 1000).toISOString(),
        doctor_id: 'sharma',
        doctor_name: 'Dr. A',
        department: 'GM',
      }),
    });
  }
});
after(async () => { await srv.stop(); });

test('Patients page /healther/opd/doctor/patients renders 200 + bootstrap', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/patients'));
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  const text = await r.text();
  assert.ok(text.toLowerCase().includes('<!doctype html'));
  assert.ok(text.includes('patients.jsx'), 'mockup should reference patients.jsx');
  assert.ok(text.includes('view/bootstrap.js?route=patients'), 'bootstrap script for route=patients must be injected');
});

test('Settings page /healther/opd/doctor/settings renders 200 + bootstrap', async () => {
  const r = await fetch(srv.url('/healther/opd/doctor/settings'));
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  const text = await r.text();
  assert.ok(text.toLowerCase().includes('<!doctype html'));
  assert.ok(text.includes('settings.jsx'), 'mockup should reference settings.jsx');
  assert.ok(text.includes('view/bootstrap.js?route=settings'), 'bootstrap script for route=settings must be injected');
});

test('GET /api/v1/opd/view/patients returns ok shape with rows + counts', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/patients'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.rows), 'rows is array');
  assert.ok(r.body.counts && typeof r.body.counts.total === 'number', 'counts.total present');
  assert.ok(r.body.rows.length >= 2, `expected at least 2 patients, got ${r.body.rows.length}`);
  // Alphabetical: Aanya before Zara
  const names = r.body.rows.map((p) => p.displayName);
  const aIdx = names.indexOf('Aanya Test');
  const zIdx = names.indexOf('Zara Test');
  assert.ok(aIdx >= 0 && zIdx > aIdx, `Aanya (${aIdx}) should come before Zara (${zIdx}) alphabetically`);
  // Each row has a consultHref pointing at the most-recent encounter.
  const aanya = r.body.rows[aIdx];
  assert.equal(typeof aanya.consultHref, 'string');
  assert.ok(aanya.consultHref.startsWith('/healther/opd/doctor/consult/'), 'consultHref points at consult page');
  assert.equal(typeof aanya.encounterCount, 'number');
  assert.ok(aanya.encounterCount >= 1);
  assert.ok(aanya.mrn, 'mrn present');
  assert.ok(aanya.initials, 'initials present');
});

test('GET /api/v1/opd/view/settings returns doctor + flags + counts + endpoints', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/settings'));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.doctor && typeof r.body.doctor.name === 'string', 'doctor.name present');
  assert.ok(r.body.flags && typeof r.body.flags === 'object', 'flags object present');
  // Every reported flag must be a FEATURE_OPD_* key.
  for (const k of Object.keys(r.body.flags)) {
    assert.ok(k.startsWith('FEATURE_OPD_'), `flag key ${k} should start with FEATURE_OPD_`);
  }
  assert.ok(r.body.counts && typeof r.body.counts.encounters === 'number', 'counts.encounters present');
  assert.equal(typeof r.body.endpoints?.exportJson, 'string');
  assert.equal(typeof r.body.endpoints?.resetDemo, 'string');
  assert.ok(Array.isArray(r.body.languages));
  assert.ok(r.body.languages.find((l) => l.code === 'en'));
  assert.ok(r.body.languages.find((l) => l.code === 'hi'));
});

test('GET /api/v1/opd/_export.json returns full data dump', async () => {
  const r = await fetch(srv.url('/api/v1/opd/_export.json'));
  assert.equal(r.status, 200);
  const ct = r.headers.get('content-type') || '';
  assert.ok(ct.includes('application/json'), `expected application/json, got ${ct}`);
  const j = await r.json();
  assert.ok(Array.isArray(j.encounters));
  assert.ok(Array.isArray(j.patients));
  assert.ok(Array.isArray(j.appointments));
  assert.ok(j.resources && typeof j.resources === 'object');
  assert.ok(j.counts && typeof j.counts.encounters === 'number');
});

test('Bootstrap inline JS for patients route includes window.__OPD_DATA__.patients', async () => {
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=patients'));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.startsWith('window.__OPD_DATA__'));
  assert.ok(text.includes('"patients"'));
});

test('Bootstrap inline JS for settings route includes window.__OPD_DATA__.settings', async () => {
  const r = await fetch(srv.url('/api/v1/opd/view/bootstrap.js?route=settings'));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.startsWith('window.__OPD_DATA__'));
  assert.ok(text.includes('"settings"'));
});

test('Patients view stays empty + ok when no data exists', async () => {
  resetOpdData();
  const fresh = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  try {
    const r = await jsonReq(fresh.url('/api/v1/opd/view/patients'));
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.deepEqual(r.body.rows, []);
    assert.equal(r.body.counts.total, 0);
  } finally {
    await fresh.stop();
  }
});
