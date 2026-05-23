/**
 * Doctor consult endpoints — open consult, verify intake items, save draft notes,
 * persist live-capture transcript turns, and run AI draft Rx generation from
 * intake summary + consult transcript.
 */

import OpenAI from 'openai';
import {
  transition, STATES, getEncounter, storeResource,
  listResourcesByEncounter, fetchEncounter, fetchResourcesByEncounter,
  writeProvenance, writeAuditEvent,
} from './state-machine.mjs';

export function mountConsultRoutes(router) {
  router.post('/encounters/:id/consult/open', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const state = (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
      const target = STATES.IN_CONSULT;
      // EXPIRED → IN_CONSULT for walk-ins; READY → IN_CONSULT normal path.
      const result = await transition(req.params.id, target, { actor: req.body?.doctor || 'Doctor', activity: 'CONSULT_OPENED' });
      res.json({ state: target, encounter: result.encounter });
    } catch (e) {
      if (e.code === 'BAD_TRANSITION') return res.status(400).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/encounters/:id/consult', async (req, res) => {
    try {
      // Medplum-first via the store, fall back to disk so the doctor's view
      // works fully offline. Each list goes through the store so anything
      // written on another device shows up here without a server restart.
      const enc = (await fetchEncounter(req.params.id)) || getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const qrs = await fetchResourcesByEncounter('QuestionnaireResponse', req.params.id);
      const comps = await fetchResourcesByEncounter('Composition', req.params.id);
      const consultMedia = await fetchResourcesByEncounter('Media', req.params.id);
      const intake = (qrs || []).slice(-1)[0] || null;
      const extraction = (comps || []).filter((c) => c.type?.coding?.[0]?.code === 'intake-summary').slice(-1)[0] || null;
      const draft = (comps || []).filter((c) => c.type?.coding?.[0]?.code === 'consult-draft').slice(-1)[0] || null;
      res.json({ encounter: enc, intake, extraction, draft, media: consultMedia });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.patch('/encounters/:id/consult', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const existing = listResourcesByEncounter('Composition', req.params.id).filter((c) => c.type?.coding?.[0]?.code === 'consult-draft').slice(-1)[0];
      const next = {
        ...(existing || {}),
        resourceType: 'Composition',
        status: 'preliminary',
        type: { coding: [{ code: 'consult-draft' }] },
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        date: new Date().toISOString(),
        title: 'Consult draft',
        section: req.body?.section || existing?.section || [],
        _draft: req.body?.draft || existing?._draft || {},
      };
      const stored = await storeResource('Composition', next);
      res.json({ draft: stored });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /**
   * Persist a consult transcript (live-capture). Body:
   *   { turns: [{ speaker, text, startMs, endMs, confidence? }], lang? }
   *
   * Stored as a Media resource on the encounter with `_transcript` carrying
   * the full diarised transcript and `_healther.sessionType = 'opd-consult'`
   * so the view-adapter can surface it as transcript bubbles.
   */
  router.post('/encounters/:id/consult/transcript', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const turns = Array.isArray(req.body?.turns) ? req.body.turns : [];
      if (!turns.length) return res.status(400).json({ error: 'turns required' });
      const cleanedTurns = turns.map((t) => ({
        speaker: String(t.speaker || 'Unknown'),
        text: String(t.text || '').trim(),
        startMs: Number.isFinite(Number(t.startMs)) ? Number(t.startMs) : null,
        endMs: Number.isFinite(Number(t.endMs)) ? Number(t.endMs) : null,
        confidence: typeof t.confidence === 'number' ? t.confidence : null,
      })).filter((t) => t.text);

      const fullText = cleanedTurns.map((t) => `${t.speaker}: ${t.text}`).join('\n');
      const durationMs = cleanedTurns.reduce((m, t) => Math.max(m, t.endMs || 0), 0);

      const media = await storeResource('Media', {
        resourceType: 'Media',
        status: 'completed',
        type: { coding: [{ code: 'consult-transcript' }] },
        subject: enc.subject,
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        content: {
          contentType: 'application/json',
          title: 'Live consult transcript',
        },
        _transcript: {
          transcript: fullText,
          turns: cleanedTurns,
          durationMs,
          lang: req.body?.lang || 'multi',
          source: req.body?.source || 'opd-voice',
          recordedAt: new Date().toISOString(),
        },
        _healther: {
          sessionType: 'opd-consult',
          recordedAt: new Date().toISOString(),
          turns: cleanedTurns.length,
          source: req.body?.source || 'opd-voice',
        },
      });
      res.json({ ok: true, media, turns: cleanedTurns.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /**
   * Generate an AI draft prescription from the intake summary + the most
   * recent consult transcript Media. Body may carry `{ extraContext }` with
   * additional doctor notes to include in the prompt.
   *
   * Stores the draft as a Composition (`type.coding.code = 'consult-draft'`,
   * also tagged `_healther.kind = 'prescription'` so the view-adapter picks
   * it up) and returns the structured draft for the Rx panel.
   */
  router.post('/encounters/:id/consult/draft', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });

      const intakeComp = listResourcesByEncounter('Composition', req.params.id)
        .filter((c) => c.type?.coding?.[0]?.code === 'intake-summary').slice(-1)[0];
      const transcriptMedia = listResourcesByEncounter('Media', req.params.id)
        .filter((m) => m._healther?.sessionType === 'opd-consult'
          || m.type?.coding?.[0]?.code === 'consult-transcript')
        .slice(-1)[0];

      const transcriptText = transcriptMedia?._transcript?.transcript
        || (transcriptMedia?._transcript?.turns || [])
          .map((t) => `${t.speaker}: ${t.text}`).join('\n')
        || '';
      const intakeSummary = summarizeIntakeForDraft(intakeComp);

      let draft = null;
      try {
        draft = await openAIDraftRx({
          intakeSummary,
          transcriptText,
          patient: enc._healther?.patientSnapshot || {},
          extraContext: req.body?.extraContext || '',
        });
        await writeAuditEvent({
          encounterId: req.params.id, type: 'consult-draft-llm',
          agent: 'GPT-4o-mini', outcome: '0', outcomeDesc: 'ok',
        });
      } catch (e) {
        await writeAuditEvent({
          encounterId: req.params.id, type: 'consult-draft-llm',
          agent: 'GPT-4o-mini', outcome: '4', outcomeDesc: e.message,
        });
      }
      if (!draft) {
        draft = stubDraftRx({ intakeSummary, transcriptText, patient: enc._healther?.patientSnapshot || {} });
        await writeAuditEvent({
          encounterId: req.params.id, type: 'consult-draft-stub',
          agent: 'Healther-Stub', outcome: '0', outcomeDesc: 'fallback heuristic',
        });
      }

      const composition = {
        resourceType: 'Composition',
        status: 'preliminary',
        type: { coding: [{ code: 'consult-draft' }] },
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        date: new Date().toISOString(),
        title: 'AI-drafted prescription',
        _draft: draft,
        _healther: {
          kind: 'prescription',
          source: draft._source || 'unknown',
          transcriptMediaId: transcriptMedia?.id || null,
          intakeCompositionId: intakeComp?.id || null,
        },
      };
      const stored = await storeResource('Composition', composition);
      res.json({ ok: true, draft, composition: stored });
    } catch (e) {
      res.status(500).json({ error: e.message, stack: e.stack });
    }
  });

  router.post('/encounters/:id/intake/verify', async (req, res) => {
    // Doctor confirms / corrects / dismisses an extracted intake section.
    const { sectionCode, action, correction, doctor } = req.body || {};
    if (!sectionCode || !['confirm', 'correct', 'dismiss'].includes(action)) {
      return res.status(400).json({ error: 'sectionCode + action(confirm|correct|dismiss) required' });
    }
    const comp = listResourcesByEncounter('Composition', req.params.id)
      .filter((c) => c.type?.coding?.[0]?.code === 'intake-summary').slice(-1)[0];
    if (!comp) return res.status(404).json({ error: 'no intake-summary' });
    const section = (comp.section || []).find((s) => s.code?.coding?.[0]?.code === sectionCode);
    if (!section) return res.status(404).json({ error: 'sectionCode not found' });
    section._verification = { action, correction: correction || null, by: doctor || 'Doctor', at: new Date().toISOString() };
    const stored = await storeResource('Composition', comp);
    await writeProvenance({
      encounterId: req.params.id,
      fromState: null, toState: null,
      actor: doctor || 'Doctor',
      activity: `INTAKE_${action.toUpperCase()}`,
      entity: { reference: `Composition/${stored.id}` },
    });
    res.json({ section, composition: stored });
  });
}

// ── Helpers for AI draft Rx generation ────────────────────────────────────

function summarizeIntakeForDraft(intakeComp) {
  if (!intakeComp?.section) return '(no intake summary available)';
  const lines = [];
  for (const s of intakeComp.section) {
    const code = s.code?.coding?.[0]?.code || s.title || 'section';
    const p = s._payload || {};
    if (p.status === 'not_provided') continue;
    const v = (() => {
      if (p.text) return p.text;
      if (Array.isArray(p.items)) {
        return p.items.map((it) => (typeof it === 'string' ? it : (it.name || it.condition || it.relation
          ? `${it.relation || ''}${it.relation ? ': ' : ''}${it.name || it.condition || ''} ${it.dose || ''} ${it.frequency || ''}`.trim()
          : JSON.stringify(it)))).join('; ');
      }
      const ls = [];
      for (const k of ['smoking', 'alcohol', 'exercise', 'diet']) if (p[k]) ls.push(`${k}: ${p[k]}`);
      if (ls.length) return ls.join('; ');
      return null;
    })();
    if (v) lines.push(`- ${code}: ${v}`);
  }
  return lines.join('\n') || '(intake submitted, no extractable structured fields)';
}

const DRAFT_PROMPT = `You are a senior Indian general physician drafting a prescription for an OPD consult.

Combine the patient's intake summary with the doctor-patient consult transcript and produce a strict JSON draft prescription. Be conservative, prefer first-line OPD-appropriate medications, use Indian clinical conventions (BD/TDS/OD/SOS), and ALWAYS include PPI cover for any NSAID.

Return ONLY this JSON object (no prose):
{
  "findings": string,
  "diagnosis": string,
  "icd10": string|null,
  "medications": [
    { "name": string, "dose": string, "frequency": string, "duration": string, "reason": string }
  ],
  "investigations": [
    { "name": string, "reason": string|null }
  ],
  "followup": string,
  "instructions": string
}

Use English for medical terms; you may keep Hindi/Hinglish patient-facing instructions verbatim where helpful.`;

async function openAIDraftRx({ intakeSummary, transcriptText, patient, extraContext }) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const client = new OpenAI({ apiKey: key });
  const userMsg = `PATIENT
${patient?.displayName || 'Unknown'} · ${patient?.age || '—'} ${patient?.sex || ''}

INTAKE SUMMARY
${intakeSummary || '(none)'}

CONSULT TRANSCRIPT
${transcriptText || '(no transcript captured)'}

${extraContext ? 'DOCTOR NOTES\n' + extraContext + '\n' : ''}
Draft the prescription now.`;
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: DRAFT_PROMPT },
      { role: 'user', content: userMsg },
    ],
    temperature: 0.2,
  });
  const raw = completion.choices?.[0]?.message?.content || '{}';
  let draft;
  try { draft = JSON.parse(raw); } catch { return null; }
  draft._source = 'openai';
  return normalizeDraft(draft);
}

function stubDraftRx({ intakeSummary, transcriptText }) {
  // Heuristic offline draft so the demo flow always completes.
  const text = `${intakeSummary || ''}\n${transcriptText || ''}`.toLowerCase();
  const isKnee = /knee|ghutne|joint|arthriti/i.test(text);
  const isFever = /fever|bukhar|pyrexia|temperature/i.test(text);
  const findings = isKnee
    ? 'Right knee mild swelling, tenderness over medial joint line, ROM mildly restricted, crepitus on flexion.'
    : (isFever ? 'Febrile, hydrated, throat congested, no respiratory distress.' : 'Examined; vitals stable, no acute distress.');
  const diagnosis = isKnee
    ? 'Right knee osteoarthritis · early (grade I–II)'
    : (isFever ? 'Acute febrile illness · likely viral' : 'Provisional clinical assessment');
  const icd10 = isKnee ? 'M17.11' : (isFever ? 'R50.9' : null);
  const medications = isKnee ? [
    { name: 'Tab. Diclofenac', dose: '50 mg', frequency: '1-0-1 (BD)', duration: '5 days', reason: 'Pain & inflammation' },
    { name: 'Tab. Pantoprazole', dose: '40 mg', frequency: '1-0-0 (OD)', duration: '5 days', reason: 'Gastric protection (PPI cover)' },
    { name: 'Tab. Calcium + Vit D3', dose: '500 mg / 250 IU', frequency: '1-0-0 (OD)', duration: '30 days', reason: 'Bone health' },
  ] : (isFever ? [
    { name: 'Tab. Paracetamol', dose: '650 mg', frequency: 'TDS · SOS for fever', duration: '3 days', reason: 'Antipyretic / analgesic' },
    { name: 'ORS sachets', dose: '1 sachet in 1 L water', frequency: 'sip frequently', duration: '3 days', reason: 'Hydration' },
  ] : [
    { name: 'Tab. Paracetamol', dose: '500 mg', frequency: 'SOS', duration: '3 days', reason: 'Symptomatic relief' },
  ]);
  const investigations = isKnee ? [
    { name: 'X-ray right knee · AP / Lateral standing', reason: 'Assess joint space, osteophytes' },
    { name: 'CBC, ESR, CRP', reason: 'Rule out inflammatory arthropathy' },
    { name: 'Vitamin D, HbA1c', reason: 'Deficiency screen · family h/o T2DM' },
    { name: 'RFT (urea, creatinine)', reason: 'Baseline before NSAID course' },
  ] : (isFever ? [
    { name: 'CBC with platelets', reason: 'Screen for dengue / bacterial' },
    { name: 'Dengue NS1 + IgM', reason: 'Endemic season screen' },
  ] : []);
  return normalizeDraft({
    findings, diagnosis, icd10, medications, investigations,
    followup: '5 days · with reports',
    instructions: isKnee
      ? 'Cold compress 15 min after activity. Avoid prolonged squatting and cross-legged sitting. Walk 20–30 min daily on flat ground. Quadriceps exercises will be sent on WhatsApp.'
      : (isFever ? 'Plenty of oral fluids. Sponging if temp > 102°F. Return immediately for breathlessness, persistent vomiting, bleeding, drowsiness.' : 'Rest, adequate fluids, return if symptoms worsen.'),
    _source: 'stub',
  });
}

function normalizeDraft(d) {
  return {
    findings: String(d.findings || d.findings_diagnosis || ''),
    diagnosis: String(d.diagnosis || d.provisional_diagnosis || ''),
    icd10: d.icd10 || null,
    medications: Array.isArray(d.medications) ? d.medications.map((m) => ({
      name: String(m.name || ''),
      dose: String(m.dose || m.strength || ''),
      frequency: String(m.frequency || m.freq || ''),
      duration: String(m.duration || ''),
      reason: String(m.reason || m.indication || ''),
    })).filter((m) => m.name) : [],
    investigations: Array.isArray(d.investigations) ? d.investigations.map((iv) => (
      typeof iv === 'string'
        ? { name: iv, reason: null }
        : { name: String(iv.name || ''), reason: iv.reason || iv.why || null }
    )).filter((iv) => iv.name) : [],
    followup: String(d.followup || ''),
    instructions: String(d.instructions || d.patient_instructions || ''),
    _source: d._source || 'unknown',
  };
}
