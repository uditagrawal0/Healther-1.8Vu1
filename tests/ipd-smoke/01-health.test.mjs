import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq } from '../_helper.mjs';

let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.stop(); });

test('IPD: /api/v1/health responds 200', async () => {
  const r = await jsonReq(srv.url('/api/v1/health'));
  assert.equal(r.status, 200);
});

test('IPD: /api/v1/ipd/health responds 200 (namespace alias)', async () => {
  const r = await jsonReq(srv.url('/api/v1/ipd/health'));
  assert.equal(r.status, 200);
});

test('IPD: FHIR metadata responds', async () => {
  const r = await jsonReq(srv.url('/fhir/R4/metadata'));
  assert.equal(r.status, 200);
  assert.equal(r.body.resourceType, 'CapabilityStatement');
});

test('IPD: patient context endpoint serves Ramesh', async () => {
  const r = await jsonReq(srv.url('/healther/v1/patient/ramesh-kumar-sharma/context'));
  assert.equal(r.status, 200);
  assert.ok(r.body.patientId === 'ramesh-kumar-sharma');
});
