/**
 * Convert a submitted QuestionnaireResponse → AI-draft Composition with the 7
 * intake sections (chief_complaint, history_present_illness, allergies,
 * past_conditions, current_medications, family_history, lifestyle).
 *
 * Uses OpenAI when OPENAI_API_KEY is set; otherwise falls back to a
 * heuristic stub so the demo still runs offline.
 */

import OpenAI from 'openai';
import {
  storeResource, listResourcesByEncounter, transition, STATES,
  writeAuditEvent, getEncounter,
} from './state-machine.mjs';
import { mirrorResourceToMedplum, deriveIntakeResources } from './medplum-sync.mjs';
import { getMedplum } from '../medplum.mjs';
import { extractAllCards, CARDS, routeIntakeTranscript } from './intake-prompts.mjs';
import { runAgentHarnessLab } from './agent-harness/index.mjs';
import { getIntakeStep, INTAKE_SCRIPT_VERSION } from './agent-harness/intake-script.mjs';

const SECTION_KEYS = [
  'personal_information',
  'chief_complaint',
  'history_present_illness',
  'allergies',
  'past_conditions',
  'current_medications',
  'family_history',
  'lifestyle',
  'additional_information',
];

const LIVE_INTAKE_SCHEMA = {
  name: 'opd_live_intake',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      facts: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string' },
            value: { type: 'string' },
            category: { type: 'string' },
            confidence: { type: 'number' },
          },
          required: ['label', 'value', 'category', 'confidence'],
        },
      },
    },
    required: ['facts'],
  },
};

const LIVE_STEP_CONTEXT = {
  1: 'Personal information and chief complaint: patient name, age, sex or gender, phone/contact, address/locality, and main problem or reason for OPD visit.',
  2: 'Problem details: onset, location, character, severity, duration, modifying factors, associated symptoms.',
  3: 'Past and family history: prior diagnoses, surgeries, hospital visits, chronic conditions, and family illnesses.',
  4: 'Medicines and allergies: current medicines, dose/timing if known, allergies and reactions.',
  5: 'Lifestyle and context: smoking, alcohol, exercise, sleep, diet, work/activity, other concerns.',
  all: 'All OPD intake sections: personal information, chief complaint, present illness details, allergies, old illnesses, medicines, family history, lifestyle, and anything else for the doctor.',
};

// Concatenates every patient-spoken sentence across all steps into one
// transcript, in step order, separated by newlines. This is what the
// router prompt classifies. Skips facts-only items (those carry
// already-extracted structured facts, not raw speech).
function qrToTranscript(qr) {
  const parts = [];
  for (const it of qr?.item || []) {
    for (const sub of (it.item || [])) {
      if (sub.linkId && sub.linkId.endsWith('.facts')) continue;
      for (const a of (sub.answer || [])) {
        const v = a.valueString;
        if (typeof v === 'string' && v.trim()) parts.push(v.trim());
      }
    }
  }
  return parts.join('\n');
}

// Best-effort language hint: pick the lang on the first step item.
function qrLang(qr) {
  for (const it of qr?.item || []) {
    const l = it._healther?.lang;
    if (l === 'en' || l === 'hi') return l;
  }
  return 'en';
}

// True when every card in the section map is either missing or marked
// not_provided. We use this to decide whether to fall back to the legacy
// single-pass extractor for the same QR.
function allSectionsEmpty(sections) {
  if (!sections || typeof sections !== 'object') return true;
  return Object.values(sections).every((s) => !s || s.status === 'not_provided' || (!s.text && !s.items?.length && !s.name && !s.smoking));
}

function gatherText(qr) {
  const lines = [];
  for (const it of qr.item || []) {
    const inside = (it.item || []).map((x) => {
      const ans = (x.answer || []).map((a) => a.valueString || a.valueInteger || a.valueBoolean).filter(Boolean).join(', ');
      return `- ${x.text || x.linkId}: ${ans}`;
    }).join('\n');
    lines.push(`## ${it.text}\n${inside || '(not provided)'}`);
  }
  return lines.join('\n\n');
}

function collectLiveFacts(qr) {
  const out = [];
  for (const it of qr?.item || []) {
    for (const sub of (it.item || [])) {
      if (sub.linkId && sub.linkId.endsWith('.facts') && Array.isArray(sub._facts)) {
        for (const f of sub._facts) if (f?.label && f?.value) out.push(f);
      }
    }
  }
  return out;
}

function qrStepAnswer(qr, n) {
  const step = qr?.item?.find((it) => it.linkId === `step${n}`);
  if (!step) return '';
  const sub = (step.item || []).find((it) => it.linkId === `step${n}.text`) || step.item?.[0];
  return (sub?.answer || []).map((a) => a.valueString || '').filter(Boolean).join(' ').trim();
}

function qrToIntakeSteps(qr) {
  const out = [];
  for (let n = 1; n <= 5; n += 1) {
    const script = getIntakeStep(n);
    const answer = qrStepAnswer(qr, n);
    out.push({
      id: n,
      step: n,
      title: script?.title || `Step ${n}`,
      question: script?.prompt || '',
      answer,
    });
  }
  return out;
}

function normalizeHarnessSections(sections = {}) {
  const out = {};
  for (const key of SECTION_KEYS) {
    out[key] = sections[key] || { status: 'not_provided', confidence: 0 };
  }
  return out;
}

function applyLiveFactsToSections(out, qr) {
  const facts = collectLiveFacts(qr);
  if (!facts.length) return out;
  const personal = out.personal_information || (out.personal_information = { status: 'not_provided', confidence: 0 });
  const lifestyle = out.lifestyle || (out.lifestyle = { status: 'not_provided', confidence: 0 });
  const additional = out.additional_information || (out.additional_information = { items: [], status: 'not_provided', confidence: 0 });
  const additionalItems = Array.isArray(additional.items) ? additional.items.slice() : [];
  const lifestyleKeys = { smoking: ['smok', 'धूम्रपान'], alcohol: ['alcohol', 'drink', 'दारू', 'शराब'], exercise: ['exercise', 'walk', 'व्यायाम'], sleep: ['sleep', 'नींद'], work: ['work', 'job', 'काम'], diet: ['diet', 'खाना', 'food'] };
  const personalKeys = { name: ['name', 'नाम'], age: ['age', 'उम्र'], sex: ['sex', 'gender', 'लिंग'], phone: ['phone', 'फ़ोन', 'फोन', 'mobile'], locality: ['locality', 'address', 'city', 'पता', 'शहर'] };
  for (const f of facts) {
    const label = String(f.label || '').toLowerCase();
    let placed = false;
    for (const [key, hints] of Object.entries(personalKeys)) {
      if (hints.some((h) => label.includes(h))) {
        if (!personal[key]) personal[key] = f.value;
        if (personal.status !== 'present') personal.status = 'present';
        placed = true; break;
      }
    }
    if (placed) continue;
    for (const [key, hints] of Object.entries(lifestyleKeys)) {
      if (hints.some((h) => label.includes(h))) {
        if (!lifestyle[key]) lifestyle[key] = f.value;
        if (lifestyle.status !== 'present') lifestyle.status = 'present';
        placed = true; break;
      }
    }
    if (placed) continue;
    // Don't double-add into additional if it would shadow a real structured section.
    const known = ['chief complaint', 'onset', 'severity', 'location', 'allergy', 'allergies', 'current medicine', 'medication', 'family history'];
    if (!known.some((k) => label.includes(k))) {
      additionalItems.push({ label: f.label, value: f.value });
    }
  }
  // De-dup additional by label+value.
  const seen = new Set();
  additional.items = additionalItems.filter((it) => {
    const k = `${(it.label || '').toLowerCase()}|${(it.value || '').toLowerCase()}`;
    if (seen.has(k)) return false; seen.add(k); return true;
  });
  if (additional.items.length) additional.status = 'present';
  return out;
}

function stubExtraction(qr) {
  // Naive map: pull one summary line per step and mark not-provided.
  const out = {};
  for (const key of SECTION_KEYS) out[key] = { text: null, confidence: 0, status: 'not_provided' };
  const byStep = {};
  for (const it of qr.item || []) {
    const flat = (it.item || [])
      .filter((x) => !x.linkId || !x.linkId.endsWith('.facts'))
      .map((x) => (x.answer || []).map((a) => a.valueString).filter(Boolean).join('; '))
      .filter(Boolean).join(' · ');
    if (flat) byStep[it.linkId] = flat;
    if (it.linkId === 'step1' && flat) out.personal_information = { text: flat, confidence: 0.6, status: 'present' };
    if (it.linkId === 'step2' && flat) out.chief_complaint = { text: flat, confidence: 0.6, status: 'present' };
    if (it.linkId === 'step3' && flat) out.history_present_illness = { text: flat, confidence: 0.55, status: 'present' };
    if (it.linkId === 'step4' && flat) {
      out.allergies = { text: flat, confidence: 0.5, status: 'present' };
      out.past_conditions = { text: flat, confidence: 0.4, status: 'present' };
      out.current_medications = { text: flat, confidence: 0.55, status: 'present' };
      out.family_history = { text: flat, confidence: 0.4, status: 'present' };
    }
    if (it.linkId === 'step5' && flat) out.lifestyle = { text: flat, confidence: 0.45, status: 'present' };
  }
  if (byStep.step1 && !byStep.step2 && !byStep.step3 && !byStep.step4 && !byStep.step5) {
    // All-at-once recordings are stored on step1; keep the demo useful even
    // without OpenAI by surfacing the raw recording across the clinical fields.
    out.chief_complaint = { text: byStep.step1, confidence: 0.45, status: 'present' };
    out.history_present_illness = { text: byStep.step1, confidence: 0.35, status: 'present' };
  }
  applyLiveFactsToSections(out, qr);
  return out;
}

function fallbackLiveFacts(text, step = 1) {
  // Normalize Unicode apostrophes ("’" → "'") and the variants Deepgram
  // produces in iOS Safari so the personal-info regexes (which use ASCII
  // apostrophes for `I'm`, `i'm`) match. Without this normalization the
  // server silently misses "I'm 25" on most mobile transcripts.
  const t = String(text || '').replace(/[\u2018\u2019\u02BC\u02BB]/g, "'").trim();
  if (!t) return [];
  const facts = [];
  const push = (label, value, category = 'Intake detail', confidence = 0.45) => {
    if (!value) return;
    const clean = String(value).trim().replace(/[.,;:]+$/, '');
    if (!clean) return;
    if (facts.some((f) => f.label === label && f.value.toLowerCase() === clean.toLowerCase())) return;
    facts.push({ label, value: clean, category, confidence });
  };

  const nameMatch = t.match(/\b(?:my name is|i am|i'm|name is|mera naam|मेरा नाम)\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,3})/i);
  const ageMatch = t.match(/\b(?:age is|i am|i'm|umar|उम्र)\s*(\d{1,3})\s*(?:years?|yrs?|साल)?\b/i);
  const sexMatch = t.match(/\b(?:i am|i'm|sex is|gender is)\s+(male|female|man|woman|other)\b/i);
  const phoneMatch = t.match(/(?:\+?91[\s-]?)?[6-9]\d[\d\s-]{7,12}\d/);
  // Locality / city: catches "I'm from <City>", "from <City>" and the Hindi
  // equivalent. The capture stops at sentence-end punctuation or filler
  // words so STT mistakes like "I'm from Yeah" don't trap a junk city.
  const locMatch = t.match(/\b(?:i'm from|i am from|from|live in|lives in|rehta hoon|rehti hoon|मैं|शहर)\s+([A-Z][A-Za-z\u0900-\u097F.'-]{2,}(?:\s+[A-Z][A-Za-z\u0900-\u097F.'-]+){0,2})(?=[\s.,!?]|$)/i);
  const FILLER = /^(yeah|yes|no|okay|ok|um|uh|hmm|right|sure|haan|nahi|jee|ji)$/i;
  if (step === 1 || step === 'all') {
    push('Name', nameMatch?.[1], 'Personal information', 0.7);
    push('Age', ageMatch?.[1] ? `${ageMatch[1]} years` : '', 'Personal information', 0.65);
    push('Sex/Gender', sexMatch?.[1], 'Personal information', 0.65);
    push('Phone', phoneMatch?.[0], 'Personal information', 0.7);
    const loc = (locMatch?.[1] || '').trim();
    if (loc && !FILLER.test(loc.split(/\s+/)[0])) push('Locality', loc, 'Personal information', 0.6);
  }

  if (/(pain|dard|दर्द|fever|bukhar|बुखार|cough|khansi|खांसी|vomit|loose motion|swelling)/i.test(t)) {
    push(step === 1 ? 'Chief complaint' : 'Problem detail', t, step === 1 ? 'Chief complaint' : 'Problem details', 0.5);
  } else if (step === 2) {
    push('Problem detail', t, 'Problem details', 0.35);
  }
  if (/(allerg|एलर्जी|दवा|medicine|tablet|bp|diabetes|sugar|family|mother|father|माँ|पिता)/i.test(t)) {
    push('Health background', t, 'Health background', 0.45);
  }
  if (/(smok|alcohol|drink|exercise|walk|sleep|diet|धूम्रपान|शराब|नींद|व्यायाम)/i.test(t)) {
    push('Lifestyle detail', t, 'Lifestyle', 0.45);
  }
  if (!facts.length) push('Spoken detail', t, LIVE_STEP_CONTEXT[step] ? 'Current step' : 'Intake detail', 0.3);
  return facts.slice(0, 8);
}

export async function extractLiveIntakeFacts({ transcript, step = 1, lang = 'en' } = {}) {
  const text = String(transcript || '').trim();
  if (!text) return { facts: [], source: 'empty' };
  const stepKey = step === 'all' ? 'all' : Math.max(1, Math.min(5, Number(step) || 1));
  const context = LIVE_STEP_CONTEXT[stepKey] || LIVE_STEP_CONTEXT[1];
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { facts: fallbackLiveFacts(text, stepKey), source: 'heuristic' };
  try {
    const client = new OpenAI({ apiKey: key });
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_OPD_LIVE_MODEL || 'gpt-4o-mini',
      response_format: { type: 'json_schema', json_schema: LIVE_INTAKE_SCHEMA },
      messages: [
        {
          role: 'system',
          content: `You are a live OPD intake extraction assistant for an Indian outpatient clinic.

Extract only facts explicitly stated in the transcript. The UI is live, so return concise facts as they become available.
Do not invent missing fields. Do not output placeholder fields. Preserve patient-spoken Hindi/English wording when it is clinically useful.
Use short labels such as Name, Age, Phone, Locality, Chief complaint, Onset, Location, Severity, Allergy, Current medicine, Family history, Smoking, Alcohol, Exercise, Sleep.
Return no more than 8 facts.`,
        },
        {
          role: 'user',
          content: `UI language: ${lang}
Current OPD intake focus: ${context}

Live transcript:
${text}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 900,
    });
    const parsed = JSON.parse(completion.choices?.[0]?.message?.content || '{"facts":[]}');
    const facts = Array.isArray(parsed.facts)
      ? parsed.facts
          .filter((f) => f && f.label && f.value)
          .map((f) => ({
            label: String(f.label),
            value: String(f.value),
            category: String(f.category || 'Intake detail'),
            confidence: typeof f.confidence === 'number' ? f.confidence : 0.6,
          }))
          .slice(0, 8)
      : [];
    if (!facts.length) return { facts: fallbackLiveFacts(text, stepKey), source: 'heuristic-empty-openai' };
    // Best-effort router enrichment: tag each fact with the card it belongs
    // to so the review page can show the right card without waiting for the
    // final extraction pass. If the router fails, we still return facts
    // (with no card tags) — the UI just falls back to category labels.
    try {
      const routed = await routeIntakeTranscript({ transcript: text, lang });
      const byKey = new Map();
      for (const r of routed.assignments || []) {
        const k = String(r.text || '').trim().toLowerCase();
        if (k) byKey.set(k, { card: r.card, reason: r.reason });
      }
      for (const f of facts) {
        const v = String(f.value || '').trim().toLowerCase();
        const hit = byKey.get(v);
        if (hit) {
          f.card = hit.card;
          if (hit.card === CARDS.ADDITIONAL && hit.reason) f.reason = hit.reason;
        }
      }
    } catch (_) { /* router optional */ }
    return { facts, source: 'openai' };
  } catch (e) {
    return { facts: fallbackLiveFacts(text, stepKey), source: 'heuristic', error: e.message };
  }
}

async function openAIExtraction(qr) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const client = new OpenAI({ apiKey: key });
  const text = gatherText(qr);
  const prompt = `You are a clinical intake assistant. Extract structured information from the patient's intake response.

Patient intake transcript:
"""
${text}
"""

Return strict JSON with this exact schema:
{
  "personal_information":     {"name": string|null, "age": string|null, "sex": string|null, "phone": string|null, "locality": string|null, "text": string|null, "confidence": number, "status": "present"|"not_provided"},
  "chief_complaint":          {"text": string|null, "confidence": number, "status": "present"|"not_provided"},
  "history_present_illness":  {"text": string|null, "structured": {"onset": string|null, "character": string|null, "location": string|null, "modifiers": string|null}, "confidence": number, "status": "present"|"not_provided"},
  "allergies":                {"items": [{"name": string, "reaction": string|null}], "confidence": number, "status": "present"|"not_provided"},
  "past_conditions":          {"items": [{"condition": string, "since": string|null, "status": string|null}], "confidence": number, "status": "present"|"not_provided"},
  "current_medications":      {"items": [{"name": string, "dose": string|null, "frequency": string|null, "indication": string|null}], "confidence": number, "status": "present"|"not_provided"},
  "family_history":           {"items": [{"relation": string, "condition": string}], "confidence": number, "status": "present"|"not_provided"},
  "lifestyle":                {"smoking": string|null, "alcohol": string|null, "exercise": string|null, "sleep": string|null, "work": string|null, "diet": string|null, "confidence": number, "status": "present"|"not_provided"},
  "additional_information":   {"items": [{"label": string, "value": string}], "confidence": number, "status": "present"|"not_provided"}
}

Rules:
- Preserve Hindi text verbatim in the "text" fields.
- Use "not_provided" when the section was left empty.
- Put any patient-spoken detail that does not fit the structured sections into additional_information.items (e.g., insurance, family situation, prior surgeries with no dates, occupation context, free-form concerns). Never invent.`;
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'You are a careful clinical intake extractor. Output only JSON.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.1,
  });
  const raw = completion.choices?.[0]?.message?.content || '{}';
  try { return JSON.parse(raw); } catch { return null; }
}

export async function runIntakeExtraction(encounterId) {
  const qrs = listResourcesByEncounter('QuestionnaireResponse', encounterId);
  const qr = qrs[qrs.length - 1];
  if (!qr) throw new Error('no QuestionnaireResponse to extract');

  let sections;
  let agenticLive = null;
  // OPD 1.7 production path: run the same Agentic Live quality engine used by
  // the lab, but with the real product QR as input. The harness preserves
  // step provenance, runs the router/card extractors, attaches evidence,
  // verifier, clinical sense checks, provenance, and cost metadata. In test
  // mode the harness is allowed to use its deterministic fallback; production
  // keeps using the LLM router/cards whenever keys are configured.
  try {
    const transcript = qrToTranscript(qr);
    if (transcript) {
      agenticLive = await runAgentHarnessLab({
        transcript,
        intakeSteps: qrToIntakeSteps(qr),
        lang: qrLang(qr),
        mode: process.env.OPD_AGENTIC_LIVE_MODE || 'agentic_live',
        tier: process.env.OPD_AGENTIC_LIVE_TIER || 'tier2',
        step: 5,
        forceHeuristic: process.env.HEALTHER_TEST_MODE === '1',
      });
      sections = normalizeHarnessSections(agenticLive.sections);
      await writeAuditEvent({
        encounterId,
        type: 'intake-extract-agentic-live',
        agent: 'OPD-Agentic-Live',
        outcome: '0',
        outcomeDesc: `tier=${agenticLive.tier} router=${agenticLive.router?.source || 'unknown'} calls=${agenticLive.cost?.calls || 0}`,
      });
    }
  } catch (e) {
    await writeAuditEvent({ encounterId, type: 'intake-extract-agentic-live', agent: 'OPD-Agentic-Live', outcome: '4', outcomeDesc: e.message });
  }
  // Legacy router/card extraction remains as a safety net while we roll the
  // harness into the product. It should only run if Agentic Live is empty or
  // failed, not as a parallel second source of truth.
  if (!sections || allSectionsEmpty(sections)) {
    try {
      const transcript = qrToTranscript(qr);
      if (transcript && process.env.OPENAI_API_KEY) {
        const result = await extractAllCards({ transcript, lang: qrLang(qr) });
        sections = result.sections;
        await writeAuditEvent({ encounterId, type: 'intake-extract-cards-fallback', agent: 'OpenAI-router+cards', outcome: '0', outcomeDesc: `router=${result.router?.source || 'unknown'}` });
      }
    } catch (e) {
      await writeAuditEvent({ encounterId, type: 'intake-extract-cards-fallback', agent: 'OpenAI-router+cards', outcome: '4', outcomeDesc: e.message });
    }
  }
  // Legacy single-pass extractor as a safety net if the cards pipeline
  // came back empty (e.g. all sections "not_provided" due to a router
  // failure). Keeps the demo useful without OpenAI too.
  if (!sections || allSectionsEmpty(sections)) {
    try {
      const legacy = await openAIExtraction(qr);
      if (legacy) sections = legacy;
    } catch (e) {
      await writeAuditEvent({ encounterId, type: 'intake-extract-openai-fallback', agent: 'GPT-4o-mini', outcome: '4', outcomeDesc: e.message });
    }
  }
  if (!sections) {
    sections = stubExtraction(qr);
    await writeAuditEvent({ encounterId, type: 'intake-extract-stub', agent: 'Healther-Stub', outcome: '0', outcomeDesc: 'fallback heuristic' });
  } else {
    // Merge live-extracted facts (heuristic + early OpenAI live runs)
    // so anything the patient said during recording but the router
    // missed is still surfaced.
    applyLiveFactsToSections(sections, qr);
  }

  const composition = {
    resourceType: 'Composition',
    status: 'preliminary',
    type: { coding: [{ system: 'http://healther.io/CodeSystem/composition-kind', code: 'intake-summary' }] },
    encounter: { reference: `Encounter/${encounterId}` },
    _encounterId: encounterId,
    date: new Date().toISOString(),
    title: 'AI-drafted intake summary',
    _healther: {
      kind: 'intake-summary',
      agenticLive: agenticLive ? {
        harnessVersion: agenticLive.harnessVersion,
        intakeScriptVersion: INTAKE_SCRIPT_VERSION,
        mode: agenticLive.mode,
        tier: agenticLive.tier,
        routerSource: agenticLive.router?.source || null,
        cost: agenticLive.cost || null,
        verifier: agenticLive.verifier || null,
        clinicalSense: agenticLive.clinicalSense || null,
        provenance: agenticLive.provenance || null,
        audit: agenticLive.audit || null,
      } : null,
    },
    section: SECTION_KEYS.map((key) => ({
      title: key.replace(/_/g, ' '),
      code: { coding: [{ code: key }] },
      _payload: sections[key] || { status: 'not_provided', confidence: 0 },
    })),
  };
  const stored = await storeResource('Composition', composition);

  await redriveDerivedFromComposition({ encounterId, sections, compositionId: stored.id, when: stored.date });

  await transition(encounterId, STATES.READY, { actor: 'System', activity: 'INTAKE_EXTRACTED', entity: { reference: `Composition/${stored.id}` } });
  return stored;
}

// ─── Redrive derived clinical FHIR resources ────────────────────────
// Used by the initial extraction AND by /section-patch and /section-delete
// after the patient corrects or removes something on the review page.
//
// Strategy:
//   1. Read every previously-derived resource for this encounter that was
//      stamped with `_derivedFrom = Composition/<this composition>`.
//   2. Best-effort delete each one from Medplum (so the doctor's view stops
//      seeing stale meds / allergies / family history that the patient
//      removed) and clear it from local disk.
//   3. Re-build the derived set from the latest sections and mirror it.
//
// On Medplum delete failure we still update the local copy — the doctor
// reads the local shadow first, so the stale row never surfaces in the
// app even if Medplum is briefly slow to catch up.
export async function redriveDerivedFromComposition({ encounterId, sections, compositionId, when }) {
  const enc = getEncounter(encounterId);
  const patientRef = enc?.subject?.reference;
  if (!patientRef) return;
  const patientId = patientRef.replace(/^Patient\//, '');

  // 1. Find old derived resources to clean up. We scope by encounter + by
  //    `_derivedFrom` reference so we never touch resources that came from
  //    a different Composition (or were created by the doctor's consult).
  const derivedFromRef = compositionId ? `Composition/${compositionId}` : null;
  const types = ['AllergyIntolerance', 'Condition', 'MedicationStatement', 'FamilyMemberHistory', 'Observation'];
  const medplum = getMedplum();
  const purged = [];
  for (const type of types) {
    let existing = [];
    try { existing = listResourcesByEncounter(type, encounterId) || []; } catch (_) { existing = []; }
    for (const r of existing) {
      const refs = (r._derivedFrom || r.derivedFrom || []).map((x) => x?.reference).filter(Boolean);
      if (derivedFromRef && !refs.includes(derivedFromRef)) continue;
      // Best-effort Medplum delete.
      if (medplum && r.id) {
        try { await medplum.deleteResource(type, r.id); } catch (_) {}
      }
      purged.push({ type, id: r.id });
    }
  }
  // Tombstone the local rows so the doctor's view-adapter / consult code
  // doesn't surface them again. We don't have a hard delete on the disk
  // store (everything is upsert-only), so we overwrite the row with
  // status='entered-in-error' and tag it `patient-deleted` for auditability.
  for (const p of purged) {
    try {
      const stale = listResourcesByEncounter(p.type, encounterId).find((r) => r.id === p.id);
      if (!stale) continue;
      await storeResource(p.type, {
        ...stale,
        status: 'entered-in-error',
        meta: { ...(stale.meta || {}), tag: [{ system: 'http://healther.io/CodeSystem/opd-tag', code: 'patient-deleted' }] },
      });
    } catch (e) {
      await writeAuditEvent({ encounterId, type: 'intake-derive-cleanup', agent: 'Healther', outcome: '4', outcomeDesc: e.message });
    }
  }

  // 2. Re-build the derived set from the current sections.
  try {
    const derived = deriveIntakeResources({
      encounterId,
      patientRef,
      sections,
      compositionId,
      when: when || new Date().toISOString(),
    });
    for (const r of derived) {
      await storeResource(r.resourceType, { ...r, _encounterId: encounterId });
      await mirrorResourceToMedplum(r, { encounterId, patientId, compositionId, kind: `opd:${r.resourceType}` });
    }
    await writeAuditEvent({
      encounterId, type: 'intake-derive-fhir', agent: 'Healther',
      outcome: '0', outcomeDesc: `purged=${purged.length} created=${derived.length}`,
    });
  } catch (e) {
    await writeAuditEvent({ encounterId, type: 'intake-derive-fhir', agent: 'Healther', outcome: '4', outcomeDesc: e.message });
  }
}

// Pull a `sections` map back out of a stored Composition so the redrive
// helper can be called from the patch/delete endpoints without re-running
// the LLM pipeline.
export function sectionsFromComposition(comp) {
  const out = {};
  for (const s of comp?.section || []) {
    const code = s.code?.coding?.[0]?.code;
    if (code) out[code] = s._payload || { status: 'not_provided', confidence: 0 };
  }
  return out;
}
