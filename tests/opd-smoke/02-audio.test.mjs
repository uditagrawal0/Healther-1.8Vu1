import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

const sid = () => 'sess-' + randomUUID();

async function uploadChunk(sessionId, index, payload = `chunk-${index}-data`) {
  const fd = new FormData();
  fd.set('sessionId', sessionId);
  fd.set('index', String(index));
  fd.set('sessionType', 'opd-intake');
  fd.set('blob', new Blob([payload], { type: 'audio/webm' }), `c-${index}.webm`);
  const r = await fetch(srv.url('/api/v1/shared/audio/chunk'), { method: 'POST', body: fd });
  return { status: r.status, body: await r.json() };
}

test('Audio: idempotent chunk upload', async () => {
  const s = sid();
  const a = await uploadChunk(s, 0);
  assert.equal(a.status, 200);
  const dup = await uploadChunk(s, 0);
  assert.equal(dup.status, 200);
  const status = await jsonReq(srv.url(`/api/v1/shared/audio/session/${s}/status`));
  assert.equal(status.status, 200);
  assert.equal(status.body.chunksReceived, 1);
});

test('Audio: session end with missing chunks → 409', async () => {
  const s = sid();
  await uploadChunk(s, 0);
  await uploadChunk(s, 2); // skip 1
  const r = await jsonReq(srv.url('/api/v1/shared/audio/session/end'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: s, totalChunks: 3 }),
  });
  assert.equal(r.status, 409);
  assert.deepEqual(r.body.missingChunks, [1]);
});

test('Audio: complete session reassembles', async () => {
  const s = sid();
  const enc = await jsonReq(srv.url('/api/v1/opd/encounters'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patient: { id: 'suman-devi-audio', displayName: 'Suman Devi' } }),
  });
  const encounterId = enc.body.encounter.id;
  await uploadChunk(s, 0, 'aaa');
  await uploadChunk(s, 1, 'bbb');
  await uploadChunk(s, 2, 'ccc');
  const r = await jsonReq(srv.url('/api/v1/shared/audio/session/end'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: s, totalChunks: 3, encounterId, sessionType: 'opd-intake' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.received, true);
  assert.equal(r.body.totalChunks, 3);
  if (r.body.media) assert.equal(r.body.media.resourceType, 'Media');
});
