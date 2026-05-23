/**
 * Voice-driven admission: a single recording of a doctor / nurse / patient
 * conversation gets transcribed and turned into structured admission fields
 * the front-end pre-fills on the Admit Patient form.
 *
 * Two endpoints:
 *   POST /api/v1/admit/voice-extract  { transcript }
 *     → { fields, missing, source: { transcript, model } }
 *   GET  /api/v1/admit/next-bed-id
 *     → { bedId, bedLabel }
 *
 * Design notes:
 * - We do NOT block on OpenAI being available — if no key, the endpoint
 *   returns a useful 503 with a message the UI can render.
 * - Structured Outputs (json_schema, strict) keep the front-end contract
 *   tight: every field is present in the response, with null=unknown.
 * - Required-for-admit fields are listed in REQUIRED_FOR_ADMIT below; the
 *   "missing" array is the subset whose values are still unknown after the
 *   model's pass, so the UI can paint them red.
 * - Bed-id picker picks the lowest unused integer 1..9999 by reading the
 *   merged registry. Operators can override.
 */
import { getOpenAI } from './ai/extract-openai.mjs';
import { listBeds } from './bed-management.mjs';
import { log } from './log.mjs';

const ADMIT_SCHEMA = {
  name: 'AdmitFields',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: [
      'displayName', 'mrn', 'abhaId',
      'sex', 'ageYears', 'birthDate',
      'primaryCondition', 'allergyLabel', 'attendingDisplay',
      'ward', 'department',
    ],
    properties: {
      displayName:       { type: ['string', 'null'], description: 'Full name spoken for the patient.' },
      mrn:               { type: ['string', 'null'], description: 'Hospital MRN / UHID number, e.g. "UH-204321".' },
      abhaId:            { type: ['string', 'null'], description: 'ABHA / Ayushman ID, 14-digit canonical form if heard.' },
      sex:               { type: ['string', 'null'], enum: ['male', 'female', 'other', null], description: 'Lowercase enum.' },
      ageYears:          { type: ['integer', 'null'], minimum: 0, maximum: 120, description: 'Age in years.' },
      birthDate:         { type: ['string', 'null'], description: 'YYYY-MM-DD if a full DOB was spoken; otherwise null.' },
      primaryCondition:  { type: ['string', 'null'], description: 'One-line working diagnosis or chief complaint.' },
      allergyLabel:      { type: ['string', 'null'], description: 'Free-text allergy label, e.g. "Penicillin", "NKDA" if explicitly denied.' },
      attendingDisplay:  { type: ['string', 'null'], description: 'Attending clinician name with title, e.g. "Dr Arvind Sharma".' },
      ward:              { type: ['string', 'null'], description: 'Full ward label if mentioned, e.g. "Ward 3B · General Medicine".' },
      department:        { type: ['string', 'null'], description: 'Department only, e.g. "General Medicine".' },
    },
  },
};

const SYSTEM_PROMPT = `You are an admission-desk assistant at an Indian hospital. The transcript is a short conversation between a clinician (doctor or nurse) and the patient or family that establishes who is being admitted.

Your job is to extract a JSON object with the patient's admission demographics. Hard rules:
- Only fill a field if the conversation states or strongly implies it. If unsure, return null.
- Never guess sex from the name alone; only fill sex when the speakers say it (or use a clearly gendered honorific like "she" / "he").
- Numbers spoken in words must become digits ("fifty-eight" → 58). Indian-English age phrasing like "she is fifty-five years" is fine.
- Indian dates spoken DD-MM-YYYY: convert to ISO YYYY-MM-DD.
- MRN / UHID: keep punctuation as spoken ("UH dash 2 0 4 3 2 1" → "UH-204321"). Strip filler words.
- ABHA / Ayushman ID: always 14 digits. If only a partial number was spoken, return null.
- For allergyLabel: if the patient or family explicitly denies allergies ("no allergies", "NKDA"), put "NKDA". Otherwise list the substance literally.
- Return ONLY the JSON object that matches the schema. No commentary.`;

/* ---------------------------------------------------------------------- */
/* OpenAI extractor                                                       */
/* ---------------------------------------------------------------------- */

const REQUIRED_FOR_ADMIT = ['displayName']; // mrn satisfies "name OR mrn"; we surface UI-side
const NULLABLE_KEYS = ADMIT_SCHEMA.schema.required;

function emptyFields() {
  const f = {};
  for (const k of NULLABLE_KEYS) f[k] = null;
  return f;
}

/**
 * Run the LLM against a (possibly long) raw conversation transcript.
 * Returns the parsed JSON; throws on configuration or model errors.
 */
export async function extractAdmissionFields(transcript) {
  const text = String(transcript || '').trim();
  if (!text) return { fields: emptyFields(), model: null };

  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY not configured');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const model = process.env.OPENAI_EXTRACT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o';

  const completion = await client.chat.completions.create({
    model,
    response_format: { type: 'json_schema', json_schema: ADMIT_SCHEMA },
    temperature: 0.1,
    max_tokens: 700,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Conversation:\n${text}\n\nReturn the AdmitFields JSON.` },
    ],
  });

  const raw = completion.choices?.[0]?.message?.content || '{}';
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    log.ai.warn({ err: e.message, raw: raw.slice(0, 200) }, 'admit-voice: model returned non-JSON');
    throw new Error('model returned malformed JSON');
  }
  // Belt-and-braces: ensure every key is present so the front-end can iterate.
  const fields = { ...emptyFields(), ...parsed };
  return { fields, model };
}

/**
 * Compute which fields are still missing for a complete admit.
 * Logic mirrors the form: a record is admittable if it has either
 * displayName or mrn AND a bed.
 */
export function missingRequiredFields(fields) {
  const missing = [];
  const hasName = fields.displayName && String(fields.displayName).trim();
  const hasMrn  = fields.mrn         && String(fields.mrn).trim();
  if (!hasName && !hasMrn) missing.push('displayName-or-mrn');
  return missing;
}

/* ---------------------------------------------------------------------- */
/* Verifier — second-pass agent that audits the extraction                */
/*                                                                        */
/* The voice extractor is fast and structured; the verifier is slower and */
/* more cautious. It re-reads the original transcript alongside the       */
/* proposed fields and either confirms or flags issues, with concrete     */
/* "ask the patient" follow-ups the operator can read aloud. Output is    */
/* used purely for UI nudges — never auto-mutates the form.               */
/* ---------------------------------------------------------------------- */

const VERIFIER_SCHEMA = {
  name: 'AdmitVerification',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['confidence', 'fieldChecks', 'questionsForOperator', 'verdict'],
    properties: {
      confidence: { type: 'string', enum: ['high', 'medium', 'low'], description: 'Overall confidence the extraction matches the transcript.' },
      verdict:    { type: 'string', enum: ['ok', 'needs-review', 'reject'], description: '"ok" → safe to admit; "needs-review" → operator should glance; "reject" → at least one field is wrong or hallucinated.' },
      fieldChecks: {
        type: 'array',
        description: 'One entry per non-null extracted field. Each says whether the value is supported by the transcript.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['field', 'status', 'note'],
          properties: {
            field:  { type: 'string', description: 'displayName | mrn | abhaId | sex | ageYears | birthDate | primaryCondition | allergyLabel | attendingDisplay | ward | department.' },
            status: { type: 'string', enum: ['supported', 'partial', 'unsupported', 'missing'], description: '"supported" — clearly stated. "partial" — implied but ambiguous. "unsupported" — looks made up. "missing" — never mentioned.' },
            note:   { type: 'string', description: 'One short sentence explaining why. Empty string is fine.' },
          },
        },
      },
      questionsForOperator: {
        type: 'array',
        description: 'Concrete questions the clinician should ask the patient before admitting (e.g. "Confirm the spelling of MRN, was it UH-204321?"). Empty array if confidence is high.',
        items: { type: 'string' },
      },
    },
  },
};

const VERIFIER_PROMPT = `You are a verifier agent for a hospital admission desk. You are given:
1. The raw admit-conversation transcript
2. The fields a junior agent extracted from it

Your job: audit the extraction. For each non-null field, decide whether the transcript actually supports the value, partially supports it, contradicts it (unsupported), or never mentioned it. Be skeptical — favour "partial" over "supported" if you have any doubt. If a field is null in the extraction but mentioned in the transcript, flag it as "missing".

Then write 0-4 short, concrete questions the operator can read aloud to the patient before admitting — only the ones that matter (correct critical facts like MRN, allergies, sex, primary condition).

Hard rules:
- Never invent values; you are auditing, not extracting.
- One sentence per note, plain English.
- "verdict" = "reject" only if a field is clearly wrong (e.g. extracted ABHA contradicts the transcript). Default is "needs-review" if any field is partial/unsupported/missing, otherwise "ok".

Return ONLY the AdmitVerification JSON.`;

export async function verifyAdmissionExtraction(transcript, fields) {
  const text = String(transcript || '').trim();
  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY not configured');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const model = process.env.OPENAI_VERIFY_MODEL || process.env.OPENAI_EXTRACT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o';
  const completion = await client.chat.completions.create({
    model,
    response_format: { type: 'json_schema', json_schema: VERIFIER_SCHEMA },
    temperature: 0.0,
    max_tokens: 800,
    messages: [
      { role: 'system', content: VERIFIER_PROMPT },
      { role: 'user', content: `Transcript:\n${text}\n\nExtracted fields:\n${JSON.stringify(fields, null, 2)}\n\nReturn the AdmitVerification JSON.` },
    ],
  });
  const raw = completion.choices?.[0]?.message?.content || '{}';
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    log.ai.warn({ err: e.message, raw: raw.slice(0, 200) }, 'admit-voice: verifier returned non-JSON');
    throw new Error('verifier returned malformed JSON');
  }
  return { verification: parsed, model };
}

/* ---------------------------------------------------------------------- */
/* Bed picker — lowest free integer in 1..9999                            */
/* ---------------------------------------------------------------------- */

/**
 * Pick the next bedId that isn't already in the merged bed registry.
 * Returns { bedId, bedLabel }. We scan listBeds() (registry+seed combined),
 * collect any numeric component, and return min unused 1..9999.
 *
 * Operators can still type their own bed id; this is a hint, not a lock.
 */
export function nextAvailableBedId() {
  const inUse = new Set();
  let beds = [];
  try { beds = listBeds(); } catch (_) { beds = []; }
  for (const b of beds) {
    const id = String(b?.bedId || '');
    const m = id.match(/(\d+)(?!.*\d)/);
    if (m) inUse.add(Number(m[1]));
  }
  // Reasonable starting cursor — most demos use 1-100.
  for (let i = 1; i < 10000; i += 1) {
    if (!inUse.has(i)) {
      return { bedId: String(i), bedLabel: `Bed ${i}` };
    }
  }
  return { bedId: 'NEW', bedLabel: 'New bed' };
}

/* ---------------------------------------------------------------------- */
/* Router                                                                 */
/* ---------------------------------------------------------------------- */

export function mountAdmitVoiceRoutes(router) {
  router.get('/admit/next-bed-id', (_req, res) => {
    try {
      res.json(nextAvailableBedId());
    } catch (e) {
      res.status(500).json({ error: e.message || 'next-bed-id failed' });
    }
  });

  router.post('/admit/voice-extract', async (req, res) => {
    try {
      const { transcript, verify } = req.body || {};
      if (typeof transcript !== 'string' || !transcript.trim()) {
        return res.status(400).json({ error: 'transcript (non-empty string) required' });
      }
      const { fields, model } = await extractAdmissionFields(transcript);
      const missing = missingRequiredFields(fields);
      const bedHint = nextAvailableBedId();
      // Verifier runs on the same request when verify !== false (default on).
      // We surface verifier failures as a soft `verifier.error` field so the
      // primary extraction always lands even if the verifier model errors.
      let verification = null;
      let verifierError = null;
      let verifierModel = null;
      if (verify !== false) {
        try {
          const v = await verifyAdmissionExtraction(transcript, fields);
          verification = v.verification;
          verifierModel = v.model;
        } catch (e) {
          verifierError = e.message || 'verifier failed';
          log.ai.warn({ err: verifierError }, 'admit-voice: verifier non-fatal failure');
        }
      }
      res.json({
        fields,
        missing,
        bedHint,
        verification,
        source: { extractModel: model, verifyModel: verifierModel, verifierError },
      });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      log.ai.error({ err: e.message }, 'admit-voice: extract failed');
      res.status(500).json({ error: e.message || 'extract failed' });
    }
  });
}
