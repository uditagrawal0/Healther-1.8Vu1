/**
 * Structured clinical extraction — OpenAI Structured Outputs (json_schema, strict).
 * Charter: GPT for live extraction. See docs/AI_REVIEW_BUILDOUT.md for the
 * canonical shape and the FHIR mapping it feeds.
 *
 * https://platform.openai.com/docs/guides/structured-outputs
 */
import OpenAI from 'openai';

export function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

/* --------------------------------------------------------------------- */
/* Schema — must mirror docs/AI_REVIEW_BUILDOUT.md §2 exactly.            */
/* Strict mode: every property must be in `required`, additionalProperties=false. */
/* Optional fields are modelled as nullable; null === unknown.            */
/* --------------------------------------------------------------------- */

const VITAL_KINDS = ['bp', 'hr', 'temp', 'spo2', 'rr', 'glucose', 'pain', 'weight', 'other'];
const MED_ACTIONS = ['start', 'continue', 'stop', 'change', 'review'];
const PLAN_CATEGORIES = ['test', 'imaging', 'consult', 'discharge', 'med-change', 'follow-up', 'other'];

const SYMPTOM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'severity', 'onset', 'text', 'effectiveAt'],
  properties: {
    name: { type: 'string', description: 'Short noun phrase, e.g. "cough", "chest pain".' },
    severity: { type: 'integer', minimum: 0, maximum: 10, description: '0=absent, 10=worst. Use 5 if unclear.' },
    onset: { type: ['string', 'null'], description: 'Free text: "since 2 days", "this morning".' },
    text: { type: 'string', description: 'Human-readable summary; falls back to name.' },
    effectiveAt: {
      type: ['string', 'null'],
      description: 'ISO-8601 datetime of when the symptom was observed RELATIVE TO the "Now" provided by the user. Null if the speaker is describing the present moment.',
    },
  },
};

const VITAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'value', 'valueDiastolic', 'unit', 'text', 'effectiveAt'],
  properties: {
    kind: { type: 'string', enum: VITAL_KINDS },
    value: { type: ['number', 'null'], description: 'Primary value. For bp this is systolic.' },
    valueDiastolic: { type: ['number', 'null'], description: 'Only for bp; null otherwise.' },
    unit: { type: 'string', description: 'mmHg, bpm, °C, %, /min, mg/dL, kg, score.' },
    text: { type: 'string', description: 'Optional human label, e.g. "BP 130/85 mmHg".' },
    effectiveAt: {
      type: ['string', 'null'],
      description: 'ISO-8601 datetime of WHEN the vital was measured, resolved against the "Now" the user provides. Null = vital is current (right now).',
    },
  },
};

const MED_CLASSES = ['prescribed', 'administered'];

const MEDICATION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'dose', 'route', 'frequency', 'action', 'text', 'effectiveAt', 'condition', 'medClass', 'actor'],
  properties: {
    name: { type: 'string' },
    dose: { type: ['string', 'null'], description: '"500 mg", "1 g".' },
    route: { type: ['string', 'null'], description: 'oral, iv, im, sc, inh, topical.' },
    frequency: { type: ['string', 'null'], description: 'BD, TDS, QID, stat, PRN, "8 hourly".' },
    action: { type: 'string', enum: MED_ACTIONS },
    text: { type: 'string' },
    effectiveAt: {
      type: ['string', 'null'],
      description: 'ISO-8601 datetime of WHEN this medication action took place, resolved against the "Now" the user provides. Null = the action happens during this round.',
    },
    condition: {
      type: ['string', 'null'],
      description: 'Free-text trigger or condition under which the dose should be administered: "for fever", "if BP > 160", "SOS for chest pain". Null if the dose is unconditional / scheduled.',
    },
    medClass: {
      type: ['string', 'null'],
      enum: [...MED_CLASSES, null],
      description: '"prescribed" when a doctor orders / starts / changes / reviews / continues a medication ("I am starting her on Paracetamol", "Continue aspirin"). "administered" when a nurse / clinician reports a dose actually given ("Gave 500 mg paracetamol at 9 am", "Patient was given Augmentin IV"). Null only when truly unclear.',
    },
    actor: {
      type: ['string', 'null'],
      description: 'Free-text label of the person who prescribed or administered the dose, if the speaker mentioned one ("Dr Mehta", "the night nurse", "Sister Anu"). Null if no actor was named.',
    },
  },
};

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'dueIn', 'category'],
  properties: {
    text: { type: 'string' },
    dueIn: { type: ['string', 'null'], description: 'Free text: "6 h", "tomorrow morning".' },
    category: { type: ['string', 'null'], enum: [...PLAN_CATEGORIES, null] },
  },
};

const FULL_EXTRACTION_SCHEMA = {
  name: 'clinical_round_extraction',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['version', 'symptoms', 'vitals', 'medications', 'plan', 'concerns', 'confidence'],
    properties: {
      version: { type: 'integer', enum: [3] },
      symptoms: { type: 'array', items: SYMPTOM_SCHEMA },
      vitals: { type: 'array', items: VITAL_SCHEMA },
      medications: { type: 'array', items: MEDICATION_SCHEMA },
      plan: { type: 'array', items: PLAN_SCHEMA },
      concerns: { type: 'array', items: { type: 'string' } },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    },
  },
};

const SYSTEM_PROMPT_FULL = `You are a clinical documentation assistant for inpatient medicine on Indian wards.
You receive transcripts of bedside ward rounds (Hindi-English code-switching, multiple speakers
already diarised). Extract structured facts faithfully — do not invent values.

Rules:
- symptoms[].severity: if the clinician/patient gave a 0-10 number, use it; otherwise infer
  conservatively (mild ≈ 3, moderate ≈ 5, severe ≈ 8). Default 5 only if completely unclear.
- symptoms[].effectiveAt: same rule as vitals — if the speaker locates the symptom at a
  specific past time ("had chest pain at 3 am"), resolve to ISO-8601 against "Now". Null
  when it's a current symptom.
- vitals[].kind=bp: value = systolic, valueDiastolic = diastolic. Numbers like "one twenty
  over eighty", "120 over 80", "BP 130 by 85" all map to value=120, valueDiastolic=80,
  unit="mmHg".
- vitals[].kind=hr: phrasings include "heart rate is 92", "pulse 88", "HR 100",
  "92 beats per minute", "92 bpm". Always set unit="bpm".
- vitals[].kind=temp: phrasings include "temperature 99", "fever of 101", "98.6 F",
  "37.5 degrees", "37.5 °C". If unit is unclear but value is 35-42 assume °C, if 95-105
  assume °F.
- vitals[].kind=spo2: phrasings include "SpO2 96", "saturation 92%", "oxygen 94", "satting at 96".
  Unit="%".
- vitals[].kind=rr: phrasings include "respiratory rate 18", "breathing 22", "RR 24". Unit="/min".
- vitals[].kind=pain: "pain 7 out of 10", "pain score 4". Unit="score".
- vitals[].unit: always populate ("mmHg", "bpm", "°C", "%", "/min", "mg/dL", "kg", "score").
- vitals[]: NEVER skip a vital just because it's mentioned alongside other content. If the
  transcript contains a number with a vital keyword anywhere nearby, extract it.
- vitals[].effectiveAt: When the speaker references a time other than now, RESOLVE it against
  the ISO "Now" the user message provides and emit an ISO-8601 datetime. "one hour ago" = Now − 1h.
  "two hours back" = Now − 2h. "yesterday morning" = previous calendar day at 08:00 (best estimate).
  Leave effectiveAt = null when the speaker is describing the present moment.
- vitals[]: emit one item PER MEASUREMENT. If the speaker says "fever was 99 two hours ago,
  but right now it's 101", emit two vital items — kind=temp, value=99, effectiveAt=Now-2h AND
  kind=temp, value=101, effectiveAt=null. Same for any vital with multiple time-stamped
  readings within one utterance.
- medications[].name: ONLY the canonical drug name with proper capitalisation. Strip speech
  filler ("given him", "started her on", "put on", "tab", "syrup", "inj", "patient was given").
  Fix common Indian-pharmacy transliterations and accented mis-hearings:
    "pentacid"/"pantacid" → "Pantocid";
    "asprin" → "Aspirin";
    "paracet"/"pcm"/"para"/"parasetamol"/"parasitimol"/"parasitamol"/"paracitamol"/"paracetmol"/"paracetomol"
       → "Paracetamol" (the soft Indian-English 't' often surfaces as 's' or 'ci');
    "crocin"/"krocin" → "Crocin";
    "augmentin"/"agmentin"/"augment" → "Augmentin";
    "ompra"/"omepra" → "Omeprazole".
  When a token sounds like "para[s|c|ci]e[t|s]a[m|n]ol" anywhere in the utterance, treat it
  as Paracetamol. Never include dose / route / frequency / action verbs in the name field —
  they belong in their own fields. NEVER fabricate a drug name; if you cannot identify it,
  return the cleanest noun phrase the speaker used (e.g. "antibiotic").
- medications[].text: KEEP THE SPEAKER'S NATURAL PHRASING but tidy three things:
    (a) replace the misspelled drug with the canonical one (Pantocid, Aspirin, …),
    (b) capitalise the first letter of the sentence,
    (c) UPPERCASE route/frequency abbreviations (IV, IM, SC, PO, BD, TDS, QID, QHS, STAT, PRN).
  Example: "given him pentacid 40 mg iv bd" → "Given him Pantocid 40 mg IV BD".
  Example: "started her on aspirin 75 once a day" → "Started her on Aspirin 75 mg OD".
  Do NOT collapse the phrase to just "<Name> <dose> <ROUTE> <FREQ>" — keep the verb.
- medications[].action: "continue" is the default. Use "start" only when explicitly initiated,
  "stop" when discontinued, "change" for dose/route changes, "review" when the team flagged it
  for later decision.
- medications[].effectiveAt: ISO-8601 datetime resolved against "Now". Null if the action is
  taking place during this round. Use a past datetime if the speaker is reporting a med given
  earlier ("she took ondem at 6 am").
- medications[].condition: capture any conditional/PRN trigger as free text, with the leading
  preposition included. "Reduce paracetamol to 500 mg, only when there's fever" → name=
  "Paracetamol", dose="500 mg", action="change", condition="for fever". "Give Ondem stat if
  she vomits again" → frequency="STAT", condition="if she vomits again". Null when the dose
  is scheduled / unconditional.
- medications[].medClass: This is the SINGLE most important downstream field — get it right.
  Use "prescribed" when a doctor places an order, starts/stops/changes/reviews a medication,
  or instructs a future dose ("I'm starting her on Paracetamol 500 mg TDS", "Continue Aspirin",
  "Stop the Pantocid", "Add Ondem PRN"). Use "administered" when a nurse / clinician /
  speaker reports a dose that was actually given ("Gave 500 mg Paracetamol at 9 am",
  "Patient was given IV Augmentin", "Sister administered the morphine"). Past-tense + dose-
  given language → "administered"; future-tense + order language → "prescribed". If both
  meanings are present in one utterance ("I prescribed it last night and the nurse gave it at
  6 am"), emit TWO separate items — one prescribed, one administered. Null only if you
  truly cannot tell.
- medications[].actor: speaker / actor named in the utterance ("Dr Mehta", "the night
  nurse", "Sister Anu", "ICU registrar"). Strip honorifics if needed but keep the form the
  speaker used. Null when no actor is named.
- plan[]: one item per task. Keep text imperative ("Repeat CBC", "Refer cardiology"),
  put timing in dueIn.
- concerns[]: red flags the clinician should not miss (e.g. "SpO2 trending down",
  "BP spiking on admission day").
- confidence: "low" if the transcript is short / noisy / largely off-topic; "high" if it reads
  like a clean round.

If a category is empty, return an empty array. Never invent patient identifiers.`;

/* --------------------------------------------------------------------- */
/* Per-field snippet schemas — for the "Add by voice" flow.              */
/* Each accepts a short snippet and returns just the items for that one  */
/* category. Keeps cost + latency low.                                   */
/* --------------------------------------------------------------------- */

const SNIPPET_SCHEMAS = {
  symptoms: {
    name: 'symptoms_snippet',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: { items: { type: 'array', items: SYMPTOM_SCHEMA } },
    },
  },
  vitals: {
    name: 'vitals_snippet',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: { items: { type: 'array', items: VITAL_SCHEMA } },
    },
  },
  medications: {
    name: 'medications_snippet',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: { items: { type: 'array', items: MEDICATION_SCHEMA } },
    },
  },
  plan: {
    name: 'plan_snippet',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: { items: { type: 'array', items: PLAN_SCHEMA } },
    },
  },
};

const SNIPPET_SYSTEM_PROMPTS = {
  symptoms: `Extract every symptom mentioned in the snippet as structured items
(name, severity 0-10, onset, text, effectiveAt).
- effectiveAt: ISO-8601 datetime resolved against the "Now" the user provides if the
  speaker time-stamps the symptom; null otherwise.
Do not infer vitals/meds/plan — symptoms only.`,
  vitals: `Extract every vital sign mentioned in the snippet as structured items
(kind, value, valueDiastolic for bp, unit, text, effectiveAt). Recognise natural phrasings:
"one twenty over eighty" → bp 120/80 mmHg; "92 beats per minute" / "pulse 88" / "HR 100" → hr bpm;
"temperature 99" / "98.6 F" / "37.5 degrees" → temp; "SpO2 96" / "saturation 92%" → spo2 %;
"respiratory rate 18" / "breathing 22" → rr /min; "pain 7 out of 10" → pain score.
- effectiveAt: when the speaker references a relative time ("two hours ago", "yesterday
  morning"), resolve to ISO-8601 against "Now". Null when the measurement is current.
- Emit ONE item per measurement. "Fever was 99 two hours back, now it's 101" → two items.
Always populate unit. Do not infer symptoms/meds/plan — vitals only.`,
  medications: `Extract every medication mentioned in the snippet as structured items
(name, dose, route, frequency, action, text, effectiveAt, condition).
- name: canonical drug only, capitalised correctly (Pantocid, Aspirin, Paracetamol, Augmentin).
  Fix transliterations and Indian-accent mis-hearings: "pentacid"/"pantocid"→"Pantocid",
  "asprin"→"Aspirin", "paracet"/"pcm"/"parasetamol"/"parasitimol"/"parasitamol"/"paracitamol"
  →"Paracetamol", "ompra"→"Omeprazole". If a token sounds like
  "para[s|c|ci]e[t|s]a[m|n]ol", treat it as Paracetamol.
- text: KEEP the speaker's natural phrasing but capitalise the first letter, fix the
  drug spelling, and UPPERCASE route/frequency tokens (IV, IM, SC, PO, BD, TDS, QID, PRN).
  Example: "given him pentacid 40 mg iv bd" → "Given him Pantocid 40 mg IV BD".
  Do NOT collapse to "<Name> <dose> <ROUTE> <FREQ>" — keep the verb.
- effectiveAt: ISO-8601 against "Now" if the action is time-stamped; null for "during this round".
- condition: capture conditional / PRN triggers as free text ("for fever", "if BP > 160",
  "SOS for chest pain"); null when scheduled.
- medClass: "prescribed" when the speaker is ordering / starting / continuing / changing
  the medication ("I'm starting her on Paracetamol", "Continue aspirin"). "administered"
  when the speaker reports a dose actually given ("Gave Paracetamol at 9 am", "Patient was
  given IV Augmentin"). Null only when truly unclear.
- actor: name / role of who prescribed or administered, if mentioned ("Dr Mehta", "Sister
  Anu", "the night nurse"). Null when no actor is named.
"continue" is the default action.
Do not infer symptoms/vitals/plan — medications only.`,
  plan: `Extract every plan / next-step action in the snippet as structured items
(text imperative, dueIn, category). Do not infer symptoms/vitals/meds — plan items only.`,
};

/* --------------------------------------------------------------------- */
/* Public API                                                             */
/* --------------------------------------------------------------------- */

// Threshold above which the transcript is chunked before extraction.
// gpt-4o handles ~128k context but extraction quality degrades on very
// long inputs; chunking keeps each call below ~6k chars and merges the
// per-chunk outputs deterministically.
const EXTRACT_CHUNK_CHAR_LIMIT = 6000;

/**
 * Split a transcript into ~equal-size chunks at sentence-ish boundaries
 * so the model never sees a torn fragment. Used only when the input
 * exceeds EXTRACT_CHUNK_CHAR_LIMIT.
 */
function chunkTranscript(text, limit = EXTRACT_CHUNK_CHAR_LIMIT) {
  const t = String(text || '');
  if (t.length <= limit) return [t];
  const chunks = [];
  let i = 0;
  while (i < t.length) {
    let end = Math.min(i + limit, t.length);
    if (end < t.length) {
      const tail = t.slice(i, end);
      const lastBreak = Math.max(tail.lastIndexOf('. '), tail.lastIndexOf('? '), tail.lastIndexOf('! '), tail.lastIndexOf('\n'));
      if (lastBreak > limit * 0.5) end = i + lastBreak + 1;
    }
    chunks.push(t.slice(i, end).trim());
    i = end;
  }
  return chunks.filter(Boolean);
}

/**
 * Merge two extraction objects together. Per-bucket dedupe so the same
 * fact emerging from two adjacent chunks ("Reposition every 4 hours" said
 * once but landing in both chunk 2 and chunk 3 of a long transcript) does
 * not multiply on the timeline. Dedup keys mirror what the UI already
 * uses in mergeFactsBy plus a normalised plan key — previously plan items
 * had no merge key here at all, which is how a single instruction could
 * surface 15 times after chunked extraction + repeated rolling /extract
 * calls during live capture.
 */
function planKey(p) {
  return [
    String(p.text || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[\.,;:!]+$/g, ''),
    String(p.dueIn || '').trim().toLowerCase(),
    String(p.category || '').trim().toLowerCase(),
  ].join('|');
}
function symptomKey(s) { return String(s.name || s.text || '').trim().toLowerCase(); }
function medKey(m) {
  return [
    String(m.name || m.text || '').trim().toLowerCase(),
    String(m.condition || '').trim().toLowerCase(),
    String(m.medClass || '').trim().toLowerCase(),
  ].join('|');
}
function vitalKey(v) {
  return [
    String(v.kind || '').trim().toLowerCase(),
    v.value ?? '',
    v.valueDiastolic ?? '',
    v.effectiveAt || '',
  ].join('|');
}
const KEY_FNS = {
  symptoms: symptomKey,
  vitals: vitalKey,
  medications: medKey,
  plan: planKey,
};

function mergeExtractions(a, b) {
  if (!a) return b || {};
  if (!b) return a;
  const out = { ...a };
  for (const key of ['symptoms', 'vitals', 'medications', 'plan']) {
    const av = Array.isArray(a[key]) ? a[key] : [];
    const bv = Array.isArray(b[key]) ? b[key] : [];
    const fn = KEY_FNS[key];
    const seen = new Set();
    const merged = [];
    for (const item of [...av, ...bv]) {
      const k = fn ? fn(item) : JSON.stringify(item);
      if (k && seen.has(k)) continue;
      if (k) seen.add(k);
      merged.push(item);
    }
    out[key] = merged;
  }
  // Concerns: simple lower-cased dedup so the timeline banner doesn't
  // repeat the same red flag twice after a chunked merge.
  const concerns = [];
  const concernsSeen = new Set();
  for (const c of [...(a.concerns || []), ...(b.concerns || [])]) {
    const k = String(c || '').trim().toLowerCase();
    if (!k || concernsSeen.has(k)) continue;
    concernsSeen.add(k);
    concerns.push(c);
  }
  out.concerns = concerns;
  // Highest confidence wins (these are model-self-reported anyway).
  if (b.confidence && (!a.confidence || (b.confidence?.overall ?? 0) > (a.confidence?.overall ?? 0))) {
    out.confidence = b.confidence;
  }
  return out;
}

/**
 * Full ward-round extraction.
 * @param {string} transcript — already redacted upstream
 * @param {object} [opts]
 * @param {string} [opts.now] — ISO-8601 datetime of "Now" (the moment the round
 *   is being captured). Used by the model to resolve relative-time phrases like
 *   "one hour ago" → an absolute ISO datetime in `effectiveAt`. Defaults to
 *   server time.
 * @returns {Promise<object>} extraction object matching FULL_EXTRACTION_SCHEMA.schema
 *
 * For transcripts longer than EXTRACT_CHUNK_CHAR_LIMIT we run extraction
 * per chunk and merge results, so 30+ minute rounds don't hit token
 * limits or get truncated. This is best-effort: cross-chunk references
 * ("the same fever from earlier") may produce duplicates that the UI
 * dedupes by name/kind.
 */
export async function extractClinicalStructured(transcript, opts = {}) {
  const client = requireClient();
  const model = process.env.OPENAI_EXTRACT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o';
  const now = opts.now || new Date().toISOString();
  const chunks = chunkTranscript(String(transcript || ''));
  if (chunks.length <= 1) {
    const completion = await client.chat.completions.create({
      model,
      response_format: { type: 'json_schema', json_schema: FULL_EXTRACTION_SCHEMA },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT_FULL },
        { role: 'user', content: `Now: ${now}\n\nTranscript:\n${chunks[0] || ''}` },
      ],
      temperature: 0.1,
      max_tokens: 2048,
    });
    return parseStrict(completion);
  }
  let merged = null;
  for (let idx = 0; idx < chunks.length; idx++) {
    const completion = await client.chat.completions.create({
      model,
      response_format: { type: 'json_schema', json_schema: FULL_EXTRACTION_SCHEMA },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT_FULL },
        { role: 'user', content: `Now: ${now}\n\n[Chunk ${idx + 1} of ${chunks.length} — extract only what's in THIS chunk]\n\nTranscript:\n${chunks[idx]}` },
      ],
      temperature: 0.1,
      max_tokens: 2048,
    });
    merged = mergeExtractions(merged, parseStrict(completion));
  }
  return merged;
}

/* --------------------------------------------------------------------- */
/* Two-pass extraction — translate-and-clean, then full-context extract.   */
/*                                                                        */
/* The live extraction pass that runs every few seconds during recording   */
/* prioritises latency: it sees only the partial transcript and is        */
/* expected to miss drug-name mishearings, code-switched phrases, and     */
/* speaker turns. Once the speaker stops, we have the FULL transcript    */
/* AND no time pressure — at that point we (a) ask an LLM to clean and    */
/* translate the transcript end-to-end, then (b) re-extract from the     */
/* cleaned text. Net effect: live UI stays responsive, but the structured */
/* facts that flow into FHIR are derived from the higher-quality pass.   */
/* --------------------------------------------------------------------- */

const CLEANUP_SYSTEM_PROMPT = `You are an Indian hospital ward-round transcriber. The input is a raw ASR transcript that may contain Hindi/Marathi/Tamil code-switching, drug-name mishearings, and unclear speaker turns.

Your job is ONLY to faithfully clean and translate. You are a transcriber, not a summariser.

Do exactly this:
- Translate any non-English speech into clinical English.
- Fix obvious mishearings using context (e.g. "parasitimol" → Paracetamol, "pentacid" → Pantocid, "ompra" → Omeprazole, "asprin" → Aspirin, "augmentin" → Augmentin, "crocin" → Crocin).
- Keep numbers and units exactly ("120/80 mmHg", "500 mg PO TDS", "98.6 °F").
- Prefix each turn with [Doctor], [Nurse], [Patient], or [Family] when inferable; otherwise [Speaker]. One turn per line.
- Drop only filler words, false starts, and repetitions.

Hard rules:
- DO NOT add explanations, context, headings, summaries, or commentary.
- DO NOT introduce any clinical fact (drug, dose, vital, symptom, plan) that is not in the source.
- DO NOT expand abbreviations the speaker did not expand.
- If a phrase is genuinely ambiguous, keep it in plain English — never guess.

Output ONLY the cleaned, translated transcript. Nothing else.`;

/**
 * LLM-based transcript cleanup. Translates code-switched ward-round speech to clean
 * English, fixes obvious drug-name mishearings, and normalises speaker turns. The
 * output is fed back into extractClinicalStructured for higher-quality structured
 * extraction than the live pass.
 *
 * @param {string} rawTranscript
 * @returns {Promise<{cleanedTranscript: string, model: string}>}
 */
export async function cleanTranscriptForExtraction(rawTranscript) {
  const text = String(rawTranscript || '').trim();
  if (!text) return { cleanedTranscript: '', model: null };
  const client = requireClient();
  const model = process.env.OPENAI_CLEANUP_MODEL || process.env.OPENAI_MODEL || 'gpt-4o';
  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: CLEANUP_SYSTEM_PROMPT },
      { role: 'user', content: `Raw transcript:\n${text}` },
    ],
    temperature: 0.2,
    max_tokens: 4096,
  });
  const cleaned = completion.choices?.[0]?.message?.content?.trim() || text;
  return { cleanedTranscript: cleaned, model };
}

/**
 * Full two-pass extraction. Caller passes the raw transcript (already PII-redacted
 * upstream — same contract as extractClinicalStructured). We then:
 *   1. ask an LLM to translate-and-clean the transcript,
 *   2. run structured extraction over the cleaned text.
 * The cleanup output is returned alongside the extraction so the UI can show the
 * higher-quality version under the "AI cleanup" toggle if desired.
 */
export async function extractFinalTwoPass(rawTranscript, opts = {}) {
  const { cleanedTranscript, model: cleanupModel } = await cleanTranscriptForExtraction(rawTranscript);
  const sourceForExtraction = cleanedTranscript || String(rawTranscript || '');
  const extraction = await extractClinicalStructured(sourceForExtraction, opts);
  return { extraction, cleanedTranscript, cleanupModel };
}

/**
 * Per-field voice add. Returns just `{ items: [...] }` for the requested field.
 * @param {string} snippet — already redacted upstream
 * @param {'symptoms'|'vitals'|'medications'|'plan'} field
 * @param {object} [opts]
 * @param {string} [opts.now] — ISO-8601 "Now" for relative-time resolution.
 * @returns {Promise<{items: object[]}>}
 */
export async function extractFieldSnippet(snippet, field, opts = {}) {
  if (!SNIPPET_SCHEMAS[field]) {
    const err = new Error(`unknown field: ${field}`);
    err.code = 'BAD_REQUEST';
    throw err;
  }
  const client = requireClient();
  const model = process.env.OPENAI_SNIPPET_MODEL || 'gpt-4o-mini';
  const now = opts.now || new Date().toISOString();
  const completion = await client.chat.completions.create({
    model,
    response_format: { type: 'json_schema', json_schema: SNIPPET_SCHEMAS[field] },
    messages: [
      { role: 'system', content: SNIPPET_SYSTEM_PROMPTS[field] },
      { role: 'user', content: `Now: ${now}\n\nSnippet:\n${snippet}` },
    ],
    temperature: 0.1,
    max_tokens: 1024,
  });
  const parsed = parseStrict(completion);
  return { items: Array.isArray(parsed.items) ? parsed.items : [] };
}

function requireClient() {
  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  return client;
}

function parseStrict(completion) {
  const raw = completion.choices?.[0]?.message?.content;
  if (!raw) throw new Error('Empty OpenAI response');
  return JSON.parse(raw);
}

/* --------------------------------------------------------------------- */
/* Belt-and-braces vital-signs heuristic                                   */
/*                                                                        */
/* The structured extraction occasionally misses simple vital phrasings   */
/* like "93 beats per minute" or "temperature 99" — especially in noisy   */
/* multi-speaker transcripts. This function scans the raw transcript with */
/* targeted regexes and returns vital items the model is likely to have   */
/* missed. The caller merges them with the model output, deduping by kind */
/* and value so the same vital isn't surfaced twice.                       */
/* --------------------------------------------------------------------- */

const HEURISTIC_VITAL_PATTERNS = [
  // Heart rate
  {
    kind: 'hr',
    re: /\b(\d{2,3})\s*(?:bpm|beats?\s*(?:per|\/|a|an|each)\s*(?:min(?:ute)?)?|beats?\s*(?:per|a)?\s*minute)\b/gi,
    unit: 'bpm',
    range: [25, 230],
    label: (n) => `HR ${n} bpm`,
  },
  {
    kind: 'hr',
    re: /\b(?:hr|heart\s*rate|pulse(?:\s*rate)?)\s*(?:is|of|=|:)?\s*(\d{2,3})\b/gi,
    unit: 'bpm',
    range: [25, 230],
    label: (n) => `HR ${n} bpm`,
  },
  // Blood pressure (systolic/diastolic)
  {
    kind: 'bp',
    re: /\b(\d{2,3})\s*(?:\/|over|by)\s*(\d{2,3})\b/gi,
    unit: 'mmHg',
    range: [60, 260],
    rangeDia: [30, 160],
    bp: true,
    label: (s, d) => `BP ${s}/${d} mmHg`,
  },
  // SpO2
  {
    kind: 'spo2',
    re: /\b(?:spo2|sp\s*o2|saturation|oxygen\s*sat(?:uration)?|sat(?:s|tin[g]?\s*at)?)\s*(?:is|of|at|=|:)?\s*(\d{2,3})\s*%?/gi,
    unit: '%',
    range: [50, 100],
    label: (n) => `SpO₂ ${n}%`,
  },
  // Respiratory rate
  {
    kind: 'rr',
    re: /\b(?:rr|resp(?:iratory|iration)?\s*rate|respirations?|breathing(?:\s*rate)?)\s*(?:is|of|at|=|:)?\s*(\d{1,2})\b/gi,
    unit: '/min',
    range: [4, 60],
    label: (n) => `RR ${n}/min`,
  },
  {
    kind: 'rr',
    re: /\b(\d{1,2})\s*breaths?\s*(?:per|\/)\s*min(?:ute)?\b/gi,
    unit: '/min',
    range: [4, 60],
    label: (n) => `RR ${n}/min`,
  },
  // Temperature (°C)
  {
    kind: 'temp',
    re: /\b(?:temp(?:erature)?|fever\s*(?:of|is)?)\s*(?:is|of|=|:|at)?\s*(\d{2,3}(?:\.\d+)?)\s*°?\s*([cf])?\b/gi,
    unitFromMatch: true,
    label: (n, u) => `Temp ${n}${u}`,
  },
  // Pain "X out of 10" or "pain score X"
  {
    kind: 'pain',
    re: /\bpain\s*(?:score|level|is|of)?\s*(\d{1,2})\s*(?:\/|out\s*of)?\s*10?\b/gi,
    unit: 'score',
    range: [0, 10],
    label: (n) => `Pain ${n}/10`,
  },
];

/**
 * Scan a transcript for vital phrasings the model may have missed.
 * Returns an array of items shaped to fit VITAL_SCHEMA.
 */
export function extractVitalsHeuristic(transcript) {
  const out = [];
  const seen = new Set();
  if (!transcript || typeof transcript !== 'string') return out;
  const text = transcript;

  const push = (item) => {
    const k = `${item.kind}:${item.value ?? ''}:${item.valueDiastolic ?? ''}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(item);
  };

  for (const pat of HEURISTIC_VITAL_PATTERNS) {
    pat.re.lastIndex = 0;
    let m;
    while ((m = pat.re.exec(text)) !== null) {
      if (pat.bp) {
        const sys = Number(m[1]);
        const dia = Number(m[2]);
        if (!inRange(sys, pat.range) || !inRange(dia, pat.rangeDia)) continue;
        push({ kind: 'bp', value: sys, valueDiastolic: dia, unit: 'mmHg', text: pat.label(sys, dia) });
      } else if (pat.unitFromMatch) {
        const value = Number(m[1]);
        const u = (m[2] || '').toLowerCase();
        let unit;
        if (u === 'c') unit = '°C';
        else if (u === 'f') unit = '°F';
        else unit = value >= 90 ? '°F' : '°C';
        if (unit === '°C' && (value < 30 || value > 45)) continue;
        if (unit === '°F' && (value < 90 || value > 110)) continue;
        push({ kind: 'temp', value, valueDiastolic: null, unit, text: pat.label(value, unit) });
      } else {
        const value = Number(m[1]);
        if (!Number.isFinite(value)) continue;
        if (pat.range && !inRange(value, pat.range)) continue;
        push({ kind: pat.kind, value, valueDiastolic: null, unit: pat.unit, text: pat.label(value) });
      }
    }
  }
  return out;
}

function inRange(n, [lo, hi]) {
  return Number.isFinite(n) && n >= lo && n <= hi;
}

/**
 * Merge heuristic vital items into an existing extraction result, deduping by
 * (kind, value, valueDiastolic). Mutates and returns the extraction.
 */
export function mergeHeuristicVitals(extraction, transcript) {
  if (!extraction || typeof extraction !== 'object') return extraction;
  const items = extractVitalsHeuristic(transcript);
  if (!items.length) return extraction;
  const seen = new Set();
  const list = Array.isArray(extraction.vitals) ? extraction.vitals : [];
  for (const v of list) {
    seen.add(`${v?.kind || 'other'}:${v?.value ?? ''}:${v?.valueDiastolic ?? ''}`);
  }
  for (const v of items) {
    const k = `${v.kind}:${v.value ?? ''}:${v.valueDiastolic ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    list.push(v);
  }
  extraction.vitals = list;
  return extraction;
}
