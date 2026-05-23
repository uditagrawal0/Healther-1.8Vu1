import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../_helper.mjs';

let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.stop(); });

const PAGES = [
  'index.html',
  'Live Capture.html',
  'AI Event Summary Review.html',
  'Patient Glance.html',
  'Patient Timeline.html',
  'Patient Context.html',
  'Patient List.html',
  'Daily Summary Handoff.html',
  'Upload and Capture.html',
  'Bedside Lock Screen.html',
  'Trends.html',
  'admin-panel.html',
  'nurse-dashboard.html',
  'Pending Approvals.html',
  'Quick Approve.html',
];

for (const file of PAGES) {
  test(`IPD page renders: ${file}`, async () => {
    const r = await fetch(srv.url('/' + encodeURI(file)));
    assert.equal(r.status, 200, `${file} should be 200`);
    const text = await r.text();
    assert.ok(text.toLowerCase().includes('<!doctype html'), `${file} should be HTML`);
    // Sanity: shouldn't contain MedClump anywhere (we renamed only OPD;
    // IPD pages never had it but just in case).
    assert.ok(!/medclump/i.test(text), `${file} should not mention MedClump`);
  });
}
