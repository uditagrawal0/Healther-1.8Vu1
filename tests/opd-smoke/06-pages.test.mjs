import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

// Canonical screen → mockup routes, per docs/opd/OPD_WORKFLOW.md and the
// .cursor/rules/opd-ui-mockups-are-source-of-truth.mdc rule. Each must serve
// the matching design-system mockup file with no MedClump branding leak.
const SCREENS = [
  ['Screen 1 — Intake Landing',         '/healther/opd/intake?token=demo'],
  ['Screen 2 — Intake Form Step 1',     '/healther/opd/intake/step/1?token=demo'],
  ['Screen 3 — Intake Review',          '/healther/opd/intake/review?token=demo'],
  ['Screen 4 — Patient Portal',         '/healther/opd/portal?token=demo'],
  ['Screen 5 — Doctor Queue',           '/healther/opd/doctor/queue'],
  ['Screen 6 — Consult View',           '/healther/opd/doctor/consult/abc'],
  ['Screen 6′ — Consult Tablet',        '/healther/opd/doctor/consult-tablet/abc'],
  ['Screen 7 — Prescription Writer',    '/healther/opd/doctor/consult/abc/prescription'],
  ['Screen 8 — Photo Prescription',     '/healther/opd/doctor/consult/abc/paper'],
  ['Screen 9 — Reception Queue',        '/healther/opd/reception/queue'],
  ['Screen 10 — Tablet-at-Reception',   '/healther/opd/reception/tablet-intake/abc'],
];

for (const [label, route] of SCREENS) {
  test(`${label} renders at ${route}`, async () => {
    const r = await fetch(srv.url(route));
    assert.equal(r.status, 200, `${route} returned ${r.status}`);
    const text = await r.text();
    assert.ok(text.toLowerCase().includes('<!doctype html'), `${route} is HTML`);
    assert.ok(!/medclump/i.test(text), `${route} must not leak MedClump branding`);
  });
}

test('Design system CSS is reachable', async () => {
  const r = await fetch(srv.url('/frontend/opd-design-system/colors_and_type.css'));
  assert.equal(r.status, 200);
  assert.ok((await r.text()).includes('--primary-600'));
});

test('Shared audio-capture.js is reachable', async () => {
  const r = await fetch(srv.url('/frontend/shared/audio-capture.js'));
  assert.equal(r.status, 200);
  assert.ok((await r.text()).includes('AudioCaptureSession'));
});

test('Service worker is reachable', async () => {
  const r = await fetch(srv.url('/frontend/shared/audio-upload-sw.js'));
  assert.equal(r.status, 200);
});

test('OPD hub /healther/opd/ renders', async () => {
  const r = await fetch(srv.url('/healther/opd/'));
  assert.equal(r.status, 200);
  assert.ok((await r.text()).toLowerCase().includes('healther opd'));
});

test('Diagnostic page /healther/opd/health renders', async () => {
  const r = await fetch(srv.url('/healther/opd/health'));
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.ok(t.includes('Healther OPD · Diagnostic'));
  assert.ok(t.includes('Screen reachability'));
  assert.ok(t.includes('API health'));
});

test('Diagnostic snapshot /api/v1/opd/_health/snapshot returns checks', async () => {
  const r = await fetch(srv.url('/api/v1/opd/_health/snapshot'));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.ok(Array.isArray(j.screens), 'screens array present');
  assert.ok(Array.isArray(j.apis), 'apis array present');
  assert.ok(j.flags && typeof j.flags === 'object', 'flags snapshot present');
  assert.ok(j.env && 'HAS_DEEPGRAM_KEY' in j.env, 'env summary present');
  // Each screen check should report status + ok flag.
  for (const s of j.screens) {
    assert.equal(typeof s.id, 'string');
    assert.equal(typeof s.status, 'number');
    assert.equal(typeof s.ok, 'boolean');
  }
});
