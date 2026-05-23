import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq } from '../_helper.mjs';

let srv;
before(async () => { srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: false } }); });
after(async () => { await srv.stop(); });

test('OPD routes 404 when FEATURE_OPD_ENABLED is off', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/_health'));
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'feature-disabled');
});

test('Shared feature-flags endpoint is reachable regardless of OPD flag', async () => {
  const r = await jsonReq(srv.url('/api/v1/shared/feature-flags'));
  assert.equal(r.status, 200);
  assert.equal(typeof r.body, 'object');
  assert.equal(r.body.FEATURE_OPD_ENABLED, false);
});
