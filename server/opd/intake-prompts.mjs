/**
 * intake-prompts.mjs
 *
 * Specialised AI extraction for the OPD review page. Replaces the single
 * monolithic "extract everything in one JSON blob" prompt with a per-card
 * pipeline:
 *
 *   1. ROUTER       — classifies every sentence/utterance into one of the
 *                     review-page cards (or "additional" + a routing reason).
 *   2. CARD PROMPTS — one focused prompt per card that runs on ONLY the
 *                     sentences the router assigned to it. Each card has its
 *                     own output schema tuned to what the doctor needs:
 *                     clinical chief complaint, structured HPI, medication
 *                     items with dose/frequency, etc.
 *   3. PATCH        — contextual correction. Given (existing card content +
 *                     new spoken text + which card) → return the updated
 *                     card. Used by the red-pill "fix this card" flow.
 *
 * Each function is exported separately so the live-extract path can call the
 * router alone (cheap, ~one LLM call) and the final review extraction can
 * fan out to all card prompts in parallel.
 *
 * Compute is intentionally NOT optimised; quality is the bar.
 */

import OpenAI from 'openai';

const MODEL_ROUTER   = process.env.OPENAI_OPD_ROUTER_MODEL   || 'gpt-4o-mini';
const MODEL_CARD     = process.env.OPENAI_OPD_CARD_MODEL     || 'gpt-4o';
const MODEL_PATCH    = process.env.OPENAI_OPD_PATCH_MODEL    || 'gpt-4o';

function client() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

// ─── Card identifiers used everywhere ───────────────────────────────
// These match the review-page section IDs the frontend renders. Keep in
// lockstep with intake-review.jsx's section components.
export const CARDS = Object.freeze({
  PERSONAL:       'personal_information',
  CHIEF:          'chief_complaint',
  HPI:            'history_present_illness',
  ALLERGIES:      'allergies',
  PAST:           'past_conditions',
  MEDS:           'current_medications',
  FAMILY:         'family_history',
  LIFESTYLE:      'lifestyle',
  ADDITIONAL:     'additional_information',
});

// ─── ROUTER ─────────────────────────────────────────────────────────
// Splits the full intake transcript into sentences and classifies each
// into one of the cards. Anything that doesn't fit any clinical card is
// tagged as ADDITIONAL with a short routing reason ("possibly relevant:
// social context", "family situation", "insurance", "occupation", etc.).
//
// The router emits the sentence verbatim in `text`. Card prompts consume
// the sentence list for their card, never the full transcript. This is
// what stops the dumping-ground problem: nothing reaches the
// "Additional information" card unless the router explicitly decided so.

const ROUTER_SCHEMA = {
  name: 'opd_intake_router',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      assignments: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            text: { type: 'string' },
            card: {
              type: 'string',
              enum: Object.values(CARDS),
            },
            reason: { type: 'string' },
            confidence: { type: 'number' },
          },
          required: ['text', 'card', 'reason', 'confidence'],
        },
      },
    },
    required: ['assignments'],
  },
};

const ROUTER_SYSTEM = `You are the routing component of an OPD (outpatient) clinical intake AI.

Your job is to split a patient's intake transcript into sentences and decide which review-page card each sentence belongs to. Cards are:
- personal_information : name, age, sex/gender, phone, address/locality, hospital identifiers.
- chief_complaint       : the patient's main problem in their own words.
- history_present_illness : details of the present problem — onset, location, character, severity, duration, aggravating / relieving factors, associated symptoms, timing.
- allergies             : drug, food, environmental allergies and their reactions. "No known allergies" also belongs here.
- past_conditions       : prior diagnoses, past illnesses, surgeries, chronic conditions.
- current_medications   : medicines the patient is taking RIGHT NOW. Includes dose / frequency / indication if mentioned.
- family_history        : conditions in blood relatives (mother, father, siblings, grandparents).
- lifestyle             : smoking, alcohol, exercise, sleep, diet, occupation/work, physical activity.
- additional_information : anything clinically or contextually relevant that doesn't fit the above (e.g. insurance, caregivers, prior consultations, social context, work hardship, finances, language preference, fears, expectations).

Rules:
- Keep each sentence verbatim in \`text\` — do NOT translate or paraphrase. Preserve Hindi script if the patient spoke Hindi.
- A sentence or answer may belong to more than one card. If it contains medicine + allergy, past history + family history, or symptom + timing, output one assignment per card using the same verbatim patient sentence.
- If the transcript includes "Question:" / "Answer:" labels, use the question only as context. Route the patient answer content, not the label itself.
- Filler ("yeah", "okay", "umm", "haan", "ji") → discard, do not output.
- If you genuinely cannot place a sentence, send it to additional_information with a reason that tags what it is ("possibly relevant: social context" / "occupation hardship" / "insurance" / "language preference" / "fear or expectation").
- Do not invent content. Do not output sentences that aren't in the transcript.`;

export async function routeIntakeTranscript({ transcript, lang = 'en' }) {
  const text = String(transcript || '').trim();
  if (!text) return { assignments: [], source: 'empty' };
  const c = client();
  if (!c) return { assignments: heuristicRouter(text), source: 'heuristic' };
  try {
    const completion = await c.chat.completions.create({
      model: MODEL_ROUTER,
      response_format: { type: 'json_schema', json_schema: ROUTER_SCHEMA },
      messages: [
        { role: 'system', content: ROUTER_SYSTEM },
        { role: 'user', content: `UI language: ${lang}\n\nTranscript:\n${text}` },
      ],
      temperature: 0.1,
      max_tokens: 1400,
    });
    const parsed = JSON.parse(completion.choices?.[0]?.message?.content || '{"assignments":[]}');
    const assignments = Array.isArray(parsed.assignments) ? parsed.assignments : [];
    return { assignments, source: 'openai' };
  } catch (e) {
    return { assignments: heuristicRouter(text), source: 'heuristic', error: e.message };
  }
}

// Minimal regex fallback so demos without OPENAI_API_KEY still produce
// something meaningful. Not a clinical-grade router.
function heuristicRouter(text) {
  const out = [];
  const sentences = String(text || '').split(/(?<=[.!?।])\s+/).filter(Boolean);
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    const lower = s.toLowerCase();
    let card = CARDS.ADDITIONAL;
    let reason = 'heuristic: unclassified';
    if (/\b(name|umar|naam|उम्र|नाम|age|phone|mobile|live in|locality|address|शहर|पता)\b/i.test(s)) { card = CARDS.PERSONAL; reason = 'personal identifiers'; }
    else if (/\b(pain|dard|दर्द|fever|बुखार|cough|vomit|swelling|problem)\b/i.test(s)) { card = CARDS.CHIEF; reason = 'symptom keyword'; }
    else if (/\b(start|since|started|onset|hours?|days?|weeks?|months?|years?|when i|after|before|घंटे|दिन|हफ़्ते|महीने|साल)\b/i.test(s)) { card = CARDS.HPI; reason = 'temporal/character cue'; }
    else if (/\ballerg|एलर्जी/i.test(s)) { card = CARDS.ALLERGIES; reason = 'allergy keyword'; }
    else if (/\b(diabetes|sugar|bp|hypertension|asthma|surgery|operation|पुरानी|बीमारी)\b/i.test(s)) { card = CARDS.PAST; reason = 'chronic condition keyword'; }
    else if (/\b(taking|tablet|capsule|mg|every morning|every night|दवा|दवाई)\b/i.test(s)) { card = CARDS.MEDS; reason = 'medication phrase'; }
    else if (/\b(mother|father|brother|sister|family|माँ|पिता|भाई|बहन|परिवार)\b/i.test(s)) { card = CARDS.FAMILY; reason = 'family relation'; }
    else if (/\b(smok|alcohol|drink|exercise|walk|sleep|diet|work|job|धूम्रपान|शराब|व्यायाम|नींद|काम)\b/i.test(s)) { card = CARDS.LIFESTYLE; reason = 'lifestyle keyword'; }
    out.push({ text: s, card, reason, confidence: 0.4 });
  }
  return out;
}

// ─── PER-CARD SCHEMAS ───────────────────────────────────────────────

const PERSONAL_SCHEMA = {
  name: 'opd_personal_information',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name:     { type: ['string', 'null'] },
      age:      { type: ['string', 'null'] },
      sex:      { type: ['string', 'null'] },
      phone:    { type: ['string', 'null'] },
      locality: { type: ['string', 'null'] },
      text:     { type: ['string', 'null'] },
      confidence: { type: 'number' },
      status:   { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['name', 'age', 'sex', 'phone', 'locality', 'text', 'confidence', 'status'],
  },
};

// Chief complaint payload uses TWO lines that the review page shows
// stacked: a tight clinical SOAP-style one-liner the doctor scans
// in <1 second, and the patient's verbatim quote in smaller grey
// type underneath so the chart never loses the patient's own words.
//
//   doctor:  "Right knee pain x 6 months, mechanical, exacerbated
//             on stairs, with morning stiffness."
//   patient: "मुझे 6 महीने से दाएँ घुटने में दर्द है, सीढ़ी चढ़ने पर ज़्यादा होता है।"
//
// `text` stays for backwards compat (older view-adapter callers and
// derived FHIR Observations); we set it equal to the doctor line.
const CHIEF_SCHEMA = {
  name: 'opd_chief_complaint',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      text: { type: ['string', 'null'] },
      doctor: { type: ['string', 'null'] },
      patient: { type: ['string', 'null'] },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'absent', 'not_provided'] },
    },
    required: ['text', 'doctor', 'patient', 'confidence', 'status'],
  },
};

const HPI_SCHEMA = {
  name: 'opd_history_present_illness',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      text: { type: ['string', 'null'] },
      structured: {
        type: 'object',
        additionalProperties: false,
        properties: {
          onset: { type: ['string', 'null'] },
          location: { type: ['string', 'null'] },
          character: { type: ['string', 'null'] },
          severity: { type: ['string', 'null'] },
          duration: { type: ['string', 'null'] },
          aggravating: { type: ['string', 'null'] },
          relieving: { type: ['string', 'null'] },
          associated: { type: ['string', 'null'] },
          timing: { type: ['string', 'null'] },
        },
        required: ['onset', 'location', 'character', 'severity', 'duration', 'aggravating', 'relieving', 'associated', 'timing'],
      },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'absent', 'not_provided'] },
    },
    required: ['text', 'structured', 'confidence', 'status'],
  },
};

const ALLERGIES_SCHEMA = {
  name: 'opd_allergies',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            reaction: { type: ['string', 'null'] },
          },
          required: ['name', 'reaction'],
        },
      },
      text: { type: ['string', 'null'] },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'absent', 'not_provided'] },
    },
    required: ['items', 'text', 'confidence', 'status'],
  },
};

const PAST_SCHEMA = {
  name: 'opd_past_conditions',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            condition: { type: 'string' },
            since: { type: ['string', 'null'] },
            status: { type: ['string', 'null'] },
          },
          required: ['condition', 'since', 'status'],
        },
      },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['items', 'confidence', 'status'],
  },
};

const MEDS_SCHEMA = {
  name: 'opd_current_medications',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            dose: { type: ['string', 'null'] },
            frequency: { type: ['string', 'null'] },
            indication: { type: ['string', 'null'] },
          },
          required: ['name', 'dose', 'frequency', 'indication'],
        },
      },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['items', 'confidence', 'status'],
  },
};

const FAMILY_SCHEMA = {
  name: 'opd_family_history',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            relation: { type: 'string' },
            condition: { type: 'string' },
          },
          required: ['relation', 'condition'],
        },
      },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['items', 'confidence', 'status'],
  },
};

const LIFESTYLE_SCHEMA = {
  name: 'opd_lifestyle',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      smoking:  { type: ['string', 'null'] },
      alcohol:  { type: ['string', 'null'] },
      exercise: { type: ['string', 'null'] },
      sleep:    { type: ['string', 'null'] },
      diet:     { type: ['string', 'null'] },
      work:     { type: ['string', 'null'] },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['smoking', 'alcohol', 'exercise', 'sleep', 'diet', 'work', 'confidence', 'status'],
  },
};

const ADDITIONAL_SCHEMA = {
  name: 'opd_additional_information',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string' },
            value: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['label', 'value', 'reason'],
        },
      },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['present', 'not_provided'] },
    },
    required: ['items', 'confidence', 'status'],
  },
};

const CARD_SYSTEM_BASE = `You are a focused clinical intake extractor for an Indian OPD (outpatient) clinic.
- Output strict JSON matching the schema. Do not include any other text.
- Preserve Hindi/Hinglish wording verbatim where present. Do not translate.
- Never invent content. If the inputs don't contain the information, mark status "not_provided".
- Confidence is 0–1 reflecting how clearly the inputs state the information.
- Never produce demo placeholders (no "Telmisartan", no "John Doe", no example data).`;

const CARD_PROMPTS = {
  [CARDS.PERSONAL]: {
    schema: PERSONAL_SCHEMA,
    user: (sentences) => `Extract the patient's personal information from these sentences (already filtered to this card by the router):
${sentences}

Output:
- name, age, sex (if stated), phone, locality. Each is null if not stated.
- text = a one-line natural-language summary patient-side (e.g. "Asha Sharma · 28 years · F · 9876543210 · Jaipur"). Omit nulls in the summary.
- status = "present" if any field is filled, else "not_provided".`,
  },

  [CARDS.CHIEF]: {
    schema: CHIEF_SCHEMA,
    user: (sentences) => `You are extracting the patient's chief complaint from these router-assigned sentences. The OPD intake review page shows your output to the patient first (for confirmation) and then to the doctor (as the SOAP "S" line). Produce TWO outputs.

Patient sentences:
${sentences}

Output:
- doctor: one tight clinical SOAP-subjective line in English, doctor-facing. Format: "<problem>, <laterality if any>, <severity if stated as mild/moderate/severe or X/10>, <character if stated>, <duration>". Example: "Right knee pain, moderate, mechanical, ~6 months, worse on stairs with morning stiffness." Maximum ~140 characters. Do not invent severity, character, duration or modifiers — only include what was actually said.
- patient: the patient's own words, lightly cleaned (remove "um", "you know", "yeah" stutter, and repeated sentences). One sentence preferred. Keep Hindi/Hinglish verbatim if the patient spoke that.
- text: copy of "doctor" (legacy field used by the FHIR derived Observation).
- status = "present" if a complaint is stated, else "not_provided" with all three string fields = null.

Hard rules:
- The doctor line MUST NOT echo "I have", "my problem is", "main problem", or other lay phrasing — write it as a clinician would dictate.
- Never fabricate severity scores. If the patient said "a lot of pain" do not write "7/10"; write "severe" only if they said "severe" or equivalent.
- Preserve laterality (right/left/bilateral) if mentioned.`,
  },

  [CARDS.HPI]: {
    schema: HPI_SCHEMA,
    user: (sentences) => `Write a structured History of Present Illness from these patient sentences (router-assigned to HPI):
${sentences}

Output:
- structured: fill onset, location, character, severity, duration, aggravating, relieving, associated symptoms, timing. Each null if not stated. Be terse and clinical.
- text: a flowing paragraph (~3 sentences max) suitable for the doctor's chart. Preserve the patient's phrasing where it adds colour.
- Use the patient's own units ("6 months", "2 weeks", "since Holi") — do not normalise.
- Do not introduce any symptom not in the sentences.`,
  },

  [CARDS.ALLERGIES]: {
    schema: ALLERGIES_SCHEMA,
    user: (sentences) => `Extract allergies. Sentences:
${sentences}

Rules:
- items: each allergen the patient mentioned, with reaction if stated (else null).
- If the patient explicitly denied allergies (e.g. "no allergies", "कोई एलर्जी नहीं"), status = "absent" with items = [] and text = the patient's wording.
- If allergies are present, status = "present" with items populated and text = a short summary.
- If nothing about allergies appears, status = "not_provided", items = [], text = null.`,
  },

[CARDS.PAST]: {
    schema: PAST_SCHEMA,
    user: (sentences) => `Extract past medical conditions and surgeries from these sentences:
${sentences}

Output items: each condition with since (when it started, in the patient's words) and status (active / resolved / unknown). null if not stated.

Status rules:
- If the patient explicitly says there is no past history, no chronic illness, no surgery, "none", "nil", "kuch nahi", or equivalent for this question, status = "absent" and items = [].
- If only family history is mentioned and the patient's own past history is explicitly denied, status = "absent" and items = [].
- If the patient does not say anything about past history, status = "not_provided" and items = [].`,
  },

  [CARDS.MEDS]: {
    schema: MEDS_SCHEMA,
    user: (sentences) => `Extract current medications the patient is taking RIGHT NOW.
${sentences}

For each item:
- name (drug name as spoken; do not autocorrect or expand brand names),
- dose (e.g. "40mg", "1 tablet") if stated,
- frequency (e.g. "every morning", "twice a day") if stated,
- indication ("for BP", "for sugar") if stated.
Null otherwise.

Critical: NEVER fabricate medications. If medicines are explicitly denied ("none", "no medicine", "no regular medicine", "nil", "koi medicine nahi"), items = [] and status = "absent". If the patient does not say anything about medicines, items = [] and status = "not_provided". Do not output Telmisartan, Atenolol or any other example drug.`,
  },

  [CARDS.FAMILY]: {
    schema: FAMILY_SCHEMA,
    user: (sentences) => `Extract family history. Sentences:
${sentences}

Each item is (relation, condition). Relations: mother, father, brother, sister, son, daughter, grandparent, "family" if unspecified. Use the patient's terms when possible. Skip the patient's own conditions.`,
  },

  [CARDS.LIFESTYLE]: {
    schema: LIFESTYLE_SCHEMA,
    user: (sentences) => `Extract lifestyle from these patient sentences (router-assigned to lifestyle):
${sentences}

Fields:
- smoking: current/never/ex; pack-years if stated.
- alcohol: frequency / quantity.
- exercise: type and frequency.
- sleep: hours and quality if mentioned.
- diet: notable patterns (vegetarian, low salt, etc.).
- work: occupation, physical nature, hardship if mentioned.

Each null if not stated. Do not invent.`,
  },

  [CARDS.ADDITIONAL]: {
    schema: ADDITIONAL_SCHEMA,
    user: (sentences) => `These patient sentences did not fit any clinical card and were tagged "additional information" by the router. Surface them as items the doctor should glance at.

The patient is speaking on a noisy phone in Hindi/English/Hinglish via Deepgram STT, so the transcription is imperfect. Polish lightly before saving:

  Transcription polish rules (apply silently):
  - Fix obvious mishears that are visible from context. Examples:
      "Telma sartan" → "Telmisartan"
      "metro pharma" → "Metformin"
      "Krochin" → "Crocin"
      "Pinch all" → "Paracetamol" (only if the surrounding context makes it obvious)
  - Strip filler ("um", "uh", "yeah", "you know", "alright", "let's see").
  - Drop the patient repeating the same sentence twice. Keep the cleaner one.
  - Repair broken proper nouns where the surrounding context makes the answer unambiguous (e.g. patient is clearly stating a city / hospital / doctor name).
  - Do NOT translate. If the patient spoke Hindi/Hinglish, keep it Hindi/Hinglish.
  - Do NOT invent details that were not said.
  - Preserve all clinical numbers (doses, severities, durations) exactly.

Sentences with their routing reasons:
${sentences}

For each item:
- label: a short tag (≤4 words) summarising what kind of context this is. E.g. "Modifying factors", "Occupation", "Insurance", "Caregiver", "Prior treatment", "Concern".
- value: the polished patient sentence (one fluent line, not a fragment).
- reason: copy or refine the router's reason so the doctor sees why it's surfaced.

Skip filler-only sentences. Merge near-duplicates. Output at most 6 items.`,
  },
};

// Run a single card prompt against router-assigned sentences. Returns the
// parsed card object or a sane "not_provided" fallback.
export async function extractCard({ card, sentences, lang = 'en' }) {
  const cfg = CARD_PROMPTS[card];
  if (!cfg) throw new Error(`unknown card ${card}`);
  const list = (sentences || []).filter(Boolean).join('\n- ');
  const body = list ? `- ${list}` : '(no sentences for this card)';
  const c = client();
  if (!c) return emptyCard(card);
  try {
    const completion = await c.chat.completions.create({
      model: MODEL_CARD,
      response_format: { type: 'json_schema', json_schema: cfg.schema },
      messages: [
        { role: 'system', content: CARD_SYSTEM_BASE + `\n\nUI language: ${lang}` },
        { role: 'user', content: cfg.user(body) },
      ],
      temperature: 0.1,
      max_tokens: 700,
    });
    const parsed = JSON.parse(completion.choices?.[0]?.message?.content || 'null');
    if (parsed) return parsed;
    return emptyCard(card);
  } catch (e) {
    return { ...emptyCard(card), error: e.message };
  }
}

// Rebuild a card's display-side summary strings after a patch / delete so the
// review page never shows a stale memoised line. Pure, deterministic — no
// LLM call. Mutates `payload` in place AND returns it for convenience.
//
// What we touch per card:
//   PERSONAL  → payload.text: re-derived from name/age/sex/phone/locality
//   CHIEF     → no derived line (text IS the canonical field)
//   HPI       → if structured fields are filled but text is empty, build a
//               terse fallback sentence so the chart doesn't look blank
//   ALLERGIES → payload.text: "No known allergies" when status=absent and
//               text is empty; otherwise leave the patient's wording
//   PAST/MEDS/FAMILY/ADDITIONAL → no scalar summary (rendered from items)
//   LIFESTYLE → no scalar summary (rendered from individual fields)
export function regenerateCardDisplay(card, payload) {
  if (!payload || typeof payload !== 'object') return payload;
  switch (card) {
    case CARDS.PERSONAL: {
      const parts = [payload.name, payload.age, payload.sex, payload.phone, payload.locality]
        .map((v) => (v == null ? '' : String(v).trim()))
        .filter(Boolean);
      // Match the existing display convention from the cards prompt:
      //   "Asha Sharma · 28 years · F · 9876543210 · Jaipur"
      payload.text = parts.join(' · ') || null;
      const anyField = !!parts.length;
      payload.status = anyField ? 'present' : 'not_provided';
      break;
    }
    case CARDS.CHIEF: {
      // The chief-complaint card carries 3 strings: doctor (clinical),
      // patient (verbatim), text (legacy mirror of doctor for FHIR).
      // Keep them aligned after a patch / delete so the doctor's view
      // and the FHIR observation never disagree.
      if (payload.doctor && payload.text !== payload.doctor) payload.text = payload.doctor;
      if (!payload.doctor && payload.text) payload.doctor = payload.text;
      const hasAny = !!(payload.doctor || payload.patient || payload.text);
      payload.status = hasAny ? 'present' : 'not_provided';
      break;
    }
    case CARDS.HPI: {
      const s = payload.structured || {};
      if (!payload.text) {
        const parts = [s.onset, s.location, s.character, s.severity, s.duration,
          s.aggravating ? `worse with ${s.aggravating}` : '',
          s.relieving ? `better with ${s.relieving}` : '',
          s.associated, s.timing,
        ].map((v) => (v == null ? '' : String(v).trim())).filter(Boolean);
        if (parts.length) payload.text = parts.join('; ');
      }
      const hasAny = !!payload.text || Object.values(s).some((v) => v != null && v !== '');
      payload.status = hasAny ? 'present' : 'not_provided';
      break;
    }
    case CARDS.ALLERGIES: {
      if (payload.status === 'absent' && !payload.text) payload.text = 'No known allergies';
      break;
    }
    default:
      // List cards / scalar cards we don't memoise.
      break;
  }
  return payload;
}

function emptyCard(card) {
  switch (card) {
    case CARDS.PERSONAL:
      return { name: null, age: null, sex: null, phone: null, locality: null, text: null, confidence: 0, status: 'not_provided' };
    case CARDS.CHIEF:
      return { text: null, confidence: 0, status: 'not_provided' };
    case CARDS.HPI:
      return { text: null, structured: { onset: null, location: null, character: null, severity: null, duration: null, aggravating: null, relieving: null, associated: null, timing: null }, confidence: 0, status: 'not_provided' };
    case CARDS.ALLERGIES:
      return { items: [], text: null, confidence: 0, status: 'not_provided' };
    case CARDS.PAST:
    case CARDS.MEDS:
    case CARDS.FAMILY:
    case CARDS.ADDITIONAL:
      return { items: [], confidence: 0, status: 'not_provided' };
    case CARDS.LIFESTYLE:
      return { smoking: null, alcohol: null, exercise: null, sleep: null, diet: null, work: null, confidence: 0, status: 'not_provided' };
    default:
      return { confidence: 0, status: 'not_provided' };
  }
}

// ─── FULL EXTRACTION PIPELINE ───────────────────────────────────────
// Router → fan-out to card prompts in parallel → assemble into one
// composition-shaped object. Compute is intentionally generous.

export async function extractAllCards({ transcript, lang = 'en' }) {
  const routed = await routeIntakeTranscript({ transcript, lang });
  const bucketed = new Map();
  for (const card of Object.values(CARDS)) bucketed.set(card, []);
  for (const a of routed.assignments) {
    if (!bucketed.has(a.card)) continue;
    if (a.card === CARDS.ADDITIONAL) {
      bucketed.get(a.card).push(`${a.text}  (reason: ${a.reason || 'unclassified'})`);
    } else {
      bucketed.get(a.card).push(a.text);
    }
  }
  const cards = await Promise.all(
    Object.values(CARDS).map(async (card) => [card, await extractCard({ card, sentences: bucketed.get(card), lang })])
  );
  const out = {};
  for (const [card, value] of cards) out[card] = value;
  return { sections: out, router: routed };
}

// ─── SECTION PATCH ──────────────────────────────────────────────────
// Contextual correction: the patient is on the review page, looking at
// one specific card, and tells the AI what to fix ("Actually my name is
// Bhaskar Aggarwal"). The patch prompt sees the current card state plus
// the new spoken text and returns the updated card.
//
// It must respect the rule: only change what the patient corrected;
// preserve everything else verbatim.

const PATCH_SYSTEM = `You are a contextual correction extractor for an OPD intake review page.

The patient is reviewing one card of their intake and has spoken a correction. Your job is to apply ONLY the correction to the card while preserving every other field exactly as it was. Do not invent new fields, do not re-extract from scratch, do not translate.

Rules:
- If the new spoken text contradicts an existing field, replace that field.
- If the new spoken text adds a field that was previously null, fill it.
- If the new spoken text doesn't mention a field, KEEP THE OLD VALUE.
- Never drop information the patient didn't ask to drop.
- Preserve the schema exactly.
- Status: re-evaluate based on the patched state.`;

export async function patchCardWithCorrection({ card, current, correctionText, lang = 'en' }) {
  const cfg = CARD_PROMPTS[card];
  if (!cfg) throw new Error(`unknown card ${card}`);
  const c = client();
  if (!c) {
    // Without OpenAI we can't do contextual merging safely. Return the
    // current state unchanged so callers can show a "couldn't patch" UI.
    return { card: current, source: 'no-key' };
  }
  try {
    const completion = await c.chat.completions.create({
      model: MODEL_PATCH,
      response_format: { type: 'json_schema', json_schema: cfg.schema },
      messages: [
        { role: 'system', content: PATCH_SYSTEM + `\n\nUI language: ${lang}` },
        {
          role: 'user',
          content: `Card: ${card}

Current card state (JSON):
${JSON.stringify(current ?? emptyCard(card), null, 2)}

Patient's spoken correction:
"${String(correctionText || '').trim()}"

Return the updated card JSON.`,
        },
      ],
      temperature: 0.1,
      max_tokens: 700,
    });
    const parsed = JSON.parse(completion.choices?.[0]?.message?.content || 'null');
    return { card: parsed || current || emptyCard(card), source: 'openai' };
  } catch (e) {
    return { card: current || emptyCard(card), source: 'error', error: e.message };
  }
}
