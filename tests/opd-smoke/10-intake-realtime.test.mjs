/**
 * Agent 1 — Patient intake STT (real).
 *
 * Verifies the new endpoints added to server/opd/intake.mjs:
 *   - POST /encounters/:id/intake/step/:n   (per-utterance autosave)
 *   - POST /encounters/:id/intake/extract   (final AI extraction wrapper)
 *
 * The autosave accumulates per-step text; extraction drives the encounter
 * through DRAFT → IN_PROGRESS → SUBMITTED → READY.
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv, token, encounterId;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test STT Patient', phone: '+91 99XX99', age: 40, sex: 'M', language: 'en',
      appointment_iso: '2026-05-15T15:00:00Z',
      doctor_id: 'sharma', doctor_name: 'Dr. A', department: 'GM',
    }),
  });
  token = a.body.token;
  encounterId = a.body.encounter.id;
});
after(async () => { await srv.stop(); });

function url(suffix) {
  return srv.url(`/api/v1/opd/encounters/${encounterId}${suffix}?token=${encodeURIComponent(token)}`);
}

test('Intake step autosave: requires token (401 without)', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/step/2`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'hello', lang: 'en', durationMs: 1000 }),
  });
  assert.equal(r.status, 401);
});

test('Intake step autosave: persists final transcript chunk, flips to IN_PROGRESS', async () => {
  const r = await jsonReq(url('/intake/step/2'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'knee pain since 6 months', lang: 'en', durationMs: 5000 }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.step, 2);
  assert.match(r.body.text, /knee pain since 6 months/);

  // State should be IN_PROGRESS now.
  const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
  const state = (enc.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(state, 'IN_PROGRESS');
});

test('Intake step autosave: accumulates (append, not replace) for subsequent chunks', async () => {
  const r = await jsonReq(url('/intake/step/2'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'worse when climbing stairs', lang: 'en', durationMs: 2500 }),
  });
  assert.equal(r.status, 200);
  // Both phrases should be present.
  assert.match(r.body.text, /knee pain since 6 months/);
  assert.match(r.body.text, /worse when climbing stairs/);
});

test('Intake step autosave: replace=true overwrites accumulated text', async () => {
  const r = await jsonReq(url('/intake/step/3'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'no allergies', lang: 'en', durationMs: 0, replace: true }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'no allergies');
});

test('Intake step autosave: rejects out-of-range step', async () => {
  const r = await jsonReq(url('/intake/step/9'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'x', lang: 'en' }),
  });
  assert.equal(r.status, 400);
});

test('Intake live extraction: returns heard facts without placeholder fields', async () => {
  const r = await jsonReq(url('/intake/live-extract'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 1, lang: 'en', transcript: 'My name is Bhaskar Agrawal and I am 37 years old' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.facts));
  assert.ok(r.body.facts.some((f) => /name/i.test(f.label) && /Bhaskar/i.test(f.value)));
  assert.ok(!r.body.facts.some((f) => /phone/i.test(f.label)), 'should not output missing phone placeholder');
});

test('Intake live extraction: succeeds on unknown encounter id when token is valid', async () => {
  // Mirrors IPD /api/v1/ai/extract: encounter context is optional, signature is required.
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/missing-enc/intake/live-extract?token=${encodeURIComponent(token)}`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 2, lang: 'en', transcript: 'I have knee pain since six months' }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(Array.isArray(r.body.facts));
});

test('Intake live extraction: rejects missing token (401)', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/live-extract`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 1, lang: 'en', transcript: 'hello' }),
  });
  assert.equal(r.status, 401);
});

test('Intake extract: requires token (401 without)', async () => {
  const r = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/extract`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(r.status, 401);
});

test('Intake extract: transitions through SUBMITTED → READY and returns Composition', async () => {
  const realisticSteps = [
    [1, 'My name is Test Patient, age 40, Jaipur. Main problem right knee pain.'],
    [2, 'Pain started six months ago, worse on stairs, morning stiffness, about 7 out of 10.'],
    [3, 'I have BP, no surgery. My mother had diabetes.'],
    [4, 'I take Telma 40 every morning. No known allergies.'],
    [5, 'I do not smoke, no alcohol, sleep six hours, desk work.'],
  ];
  for (const [step, text] of realisticSteps) {
    const save = await jsonReq(url(`/intake/step/${step}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang: 'en', durationMs: 3000, replace: true }),
    });
    assert.equal(save.status, 200);
  }
  const r = await jsonReq(url('/intake/extract'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.composition, 'composition returned');
  assert.equal(r.body.composition.resourceType, 'Composition');
  assert.equal(r.body.composition._healther?.kind, 'intake-summary');
  assert.equal(r.body.composition._healther?.agenticLive?.mode, 'agentic_live');
  assert.equal(r.body.composition._healther?.agenticLive?.tier, 'tier2');
  assert.ok(r.body.composition._healther?.agenticLive?.verifier, 'agentic verifier metadata stored');
  const payload = Object.fromEntries((r.body.composition.section || []).map((s) => [s.code?.coding?.[0]?.code, s._payload]));
  assert.match(payload.chief_complaint?.text || '', /knee pain/i);
  assert.ok(payload.family_history?.items?.some((x) => /mother/i.test(x.relation) && /diabetes/i.test(x.condition)));
  assert.equal(payload.allergies?.status, 'absent');
  assert.equal(r.body.state, 'READY');
});

test('Intake extract: idempotent re-run does not crash (READY → READY is no-op)', async () => {
  const r = await jsonReq(url('/intake/extract'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.state, 'READY');
});
