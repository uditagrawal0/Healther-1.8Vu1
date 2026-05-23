/**
 * Worker 4 — Tablet 4-phase consult, wired to real backend.
 *
 * The tablet app at /healther/opd/doctor/consult-tablet/:id renders four
 * phases: review → record → draft → signed. The phases are now driven by
 * real /consult/open, /consult/transcript, /consult/draft, /prescription/sign
 * endpoints.
 *
 * These smoke tests exercise:
 *   1. The tablet HTML route serves with the phases.jsx + components.jsx
 *      JSX bundles + the bridge / opd-voice scripts the wiring depends on.
 *   2. phases.jsx exports the live wired components (PhaseRecordLive,
 *      PhaseDraftLive, etc.) and the encounter-id helper.
 *   3. The full backend chain a real doctor would walk through: open → POST
 *      transcript → POST draft → POST sign — produces PRESCRIBED state and
 *      creates real MedicationRequests, like the JSX is wired to do.
 *   4. Skipping the recording phase still allows /consult/draft to succeed
 *      (the phase 2 "Skip" path).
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
let savedOpenAIKey;
before(async () => {
  resetOpdData();
  // The /consult/draft endpoint uses OpenAI when OPENAI_API_KEY is set, with
  // a deterministic stub fallback otherwise. We force the stub path so this
  // smoke runs offline / under flaky network and stays predictable.
  savedOpenAIKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => {
  await srv.stop();
  if (savedOpenAIKey != null) process.env.OPENAI_API_KEY = savedOpenAIKey;
});

async function seedReadyEncounter(name = 'Suman Devi', phone = '+91 98XXX 98470') {
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name, phone, age: 42, sex: 'F',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
    }),
  });
  if (a.status !== 200) throw new Error('appointment create failed: ' + a.status + ' ' + JSON.stringify(a.body));
  const token = a.body.token;
  const encounterId = a.body.encounter.id;
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: [
      { linkId: 'step1', item: [{ linkId: 'step1.text', answer: [{ valueString: 'ghutne mein dard 6 mahine se' }] }] },
      { linkId: 'step3', item: [{ linkId: 'step3.text', answer: [{ valueString: 'No allergies; HTN on Telma 40 OD' }] }] },
      { linkId: 'step4', item: [{ linkId: 'step4.text', answer: [{ valueString: 'Mother diabetes' }] }] },
    ]}),
  });
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/intake/submit?token=${encodeURIComponent(token)}`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  // Force READY via the state-machine endpoint so we don't depend on real
  // OpenAI extraction latency. Mirrors what 11-consult-realtime does.
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/state/READY`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actor: 'TestHarness', activity: 'INTAKE_FORCED_READY' }),
  });
  return { encounterId, token };
}

test('Tablet phases page renders at /healther/opd/doctor/consult-tablet/:id', async () => {
  const { encounterId } = await seedReadyEncounter('Tablet Phase Patient', '+91 90000 00017');
  const r = await fetch(srv.url(`/healther/opd/doctor/consult-tablet/${encounterId}`));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(/<!doctype html/i.test(html), 'HTML doctype present');
  // The bootstrap shim + bridge + voice scripts must be injected so the
  // wired phases can call OPDBridge.pick + OPDVoice.create.
  assert.ok(html.includes('/api/v1/opd/view/bootstrap.js'), 'bootstrap shim injected');
  assert.ok(html.includes('/frontend/shared/opd-mockup-bridge.js'), 'bridge script injected');
  assert.ok(html.includes('/frontend/shared/opd-voice.js'), 'opd-voice script injected');
  assert.ok(html.includes('phases.jsx'), 'phases.jsx referenced');
  assert.ok(html.includes('components.jsx'), 'components.jsx referenced');
  // The boot script must wire all 4 phases through the gating orchestrator.
  assert.ok(html.includes('PHASES'), 'boot script declares phase list');
  assert.ok(html.includes('PhaseRecordLive'), 'live record phase referenced');
  assert.ok(html.includes('PhaseDraftLive'), 'live draft phase referenced');
});

test('phases.jsx exposes live wired components + helpers', async () => {
  const r = await fetch(srv.url('/frontend/opd-design-system/ui_kits/doctor_consult/phases.jsx'));
  assert.equal(r.status, 200);
  const src = await r.text();
  for (const sym of [
    'PhaseReviewLive', 'PhaseRecordLive', 'PhaseDraftLive', 'PhaseSignedLive',
    'PhaseFooter', 'tabletEncounterId', 'ensureConsultOpen',
  ]) {
    assert.ok(src.includes(sym), `phases.jsx must export ${sym}`);
  }
  // Must wire to the same /consult/transcript and /consult/draft URLs the
  // 3-column page wires (no server route changes allowed for Worker 4).
  assert.ok(src.includes('/consult/transcript'), 'POSTs to /consult/transcript');
  assert.ok(src.includes('/consult/draft'), 'POSTs to /consult/draft');
  assert.ok(src.includes('/prescription/sign'), 'POSTs to /prescription/sign');
  // Must use OPDVoice for Phase 2 streaming.
  assert.ok(src.includes('OPDVoice'), 'wires Deepgram via OPDVoice');
});

test('Phase 1 → 4 backend chain: open → transcript → draft → sign produces PRESCRIBED', async () => {
  const { encounterId } = await seedReadyEncounter('Phase Chain Patient', '+91 90000 00018');

  // Phase 1: open consult (READY → IN_CONSULT). The phases.jsx orchestrator
  // does this on mount via ensureConsultOpen().
  const open = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  assert.equal(open.status, 200);
  assert.equal(open.body.state, 'IN_CONSULT');

  // Phase 2: post transcript turns (what PhaseRecordLive.stop() does).
  const t = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/transcript`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      turns: [
        { speaker: 'Doctor', text: 'Aapko ghutne mein dard kab se hai?', startMs: 0, endMs: 4000 },
        { speaker: 'Patient', text: 'Doctor sahab, 6 mahine se. Subah uthkar bahut akadan hoti hai.', startMs: 4000, endMs: 12000 },
        { speaker: 'Doctor', text: 'Koi sujan? Bukhaar?', startMs: 12000, endMs: 15000 },
        { speaker: 'Patient', text: 'Nahi, kuch nahi.', startMs: 15000, endMs: 17000 },
      ],
      lang: 'multi', source: 'opd-tablet-phases',
    }),
  });
  assert.equal(t.status, 200);
  assert.ok(t.body.media, 'transcript stored as Media resource');
  assert.equal(t.body.turns, 4);

  // Phase 3: generate draft (what PhaseDraftLive.generate() does).
  const d = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/draft`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(d.status, 200);
  assert.ok(d.body.draft, 'draft returned');
  assert.ok(typeof d.body.draft.diagnosis === 'string', 'diagnosis present');
  assert.ok(Array.isArray(d.body.draft.medications), 'medications present');

  // Phase 4: sign with the (possibly edited) draft.
  const draftBody = {
    findings: d.body.draft.findings,
    diagnosis: d.body.draft.diagnosis,
    icd10: d.body.draft.icd10,
    medications: (d.body.draft.medications || []).map((m) => ({
      name: m.name,
      strength: m.dose || m.strength || '',
      frequency: m.frequency || '',
      duration: m.duration || '',
      indication: m.reason || m.indication || '',
      instructions: m.frequency || '',
    })),
    investigations: (d.body.draft.investigations || []).map((iv) => ({ name: iv.name, reason: iv.reason })),
    followup: d.body.draft.followup,
    patient_instructions: d.body.draft.instructions,
  };
  // The encounter file is written async — give it a moment and verify it
  // persisted before signing (mirrors the JSX flow which only signs after
  // the draft Generate request settles).
  const check = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
  assert.equal(check.status, 200, 'encounter still readable before sign');

  const s = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/prescription/sign`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft: draftBody, doctor: 'Dr. Arvind Sharma' }),
  });
  assert.equal(s.status, 200, 'sign body: ' + JSON.stringify(s.body));
  assert.ok(Array.isArray(s.body.medicationRequests), 'medicationRequests returned');
  assert.ok(s.body.medicationRequests.length >= 1, 'at least one MedicationRequest');
  const finalState = (s.body.state.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(finalState, 'PRESCRIBED');
});

test('Phase 2 skip path: /consult/draft still works without a transcript', async () => {
  const { encounterId } = await seedReadyEncounter('Phase Skip Patient', '+91 90000 00019');
  await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  // No /consult/transcript posted — the doctor used "Skip this phase".
  const d = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/draft`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(d.status, 200, 'draft still succeeds without transcript');
  assert.ok(d.body.draft, 'draft returned');
});

test('ensureConsultOpen is idempotent: re-opening an IN_CONSULT encounter is a no-op for the phase flow', async () => {
  const { encounterId } = await seedReadyEncounter('Phase Idem Patient', '+91 90000 00020');
  const first = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  assert.equal(first.status, 200);
  // Second call when already IN_CONSULT — server returns 400 BAD_TRANSITION,
  // but the orchestrator treats this as benign ("already opened").
  const second = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}/consult/open`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctor: 'Dr. Arvind Sharma' }),
  });
  assert.ok(second.status === 200 || second.status === 400, 'second open is 200 or 400');
  // Final state remains IN_CONSULT either way.
  const enc = await jsonReq(srv.url(`/api/v1/opd/encounters/${encounterId}`));
  const s = (enc.body.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  assert.equal(s, 'IN_CONSULT');
});

test('Tablet bootstrap payload has the encounter shape phases.jsx reads from', async () => {
  const { encounterId } = await seedReadyEncounter('Phase Bridge Patient', '+91 90000 00021');
  const qs = new URLSearchParams({ route: 'encounter', id: encounterId, lang: 'en' }).toString();
  const r = await fetch(srv.url(`/api/v1/opd/view/bootstrap.js?${qs}`));
  assert.equal(r.status, 200);
  const js = await r.text();
  // The bootstrap shim sets window.__OPD_DATA__ — extract the JSON payload.
  const m = js.match(/window\.__OPD_DATA__\s*=\s*(\{[\s\S]*\});\s*$/);
  assert.ok(m, 'bootstrap returns __OPD_DATA__ assignment');
  const data = JSON.parse(m[1]);
  assert.ok(data.encounter, 'encounter root present');
  assert.ok(data.encounter.encounter, 'encounter.encounter (state) present');
  assert.equal(data.encounter.encounter.id, encounterId);
  assert.ok(data.encounter.patient, 'encounter.patient present');
  assert.ok(data.encounter.intake, 'encounter.intake present');
  // Phase 1 reads chief_complaint + missing list off this shape.
  assert.ok(data.encounter.intake.chief_complaint || Array.isArray(data.encounter.intake.missing),
    'intake has chief_complaint or missing list');
});

test('phases.jsx file in repo carries the live + footer wiring (sanity)', async () => {
  // Belt-and-braces: the JSX is served same-origin via static; this also
  // doubles as a defence against accidental rollback of the wiring.
  const p = path.join(ROOT, 'frontend', 'opd-design-system', 'ui_kits', 'doctor_consult', 'phases.jsx');
  const src = fs.readFileSync(p, 'utf-8');
  assert.ok(src.includes('PhaseRecordLive'), 'PhaseRecordLive defined');
  assert.ok(src.includes('PhaseDraftLive'), 'PhaseDraftLive defined');
  assert.ok(src.includes('PhaseSignedLive'), 'PhaseSignedLive defined');
  assert.ok(src.includes('PhaseFooter'), 'PhaseFooter defined');
  assert.ok(/onSkip|skip/i.test(src), 'phase 2 supports skip');
});
