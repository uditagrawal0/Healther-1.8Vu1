/**
 * Shared event-icon helpers — used by both `medplum-timeline.mjs` (FHIR-side
 * projection) and `session-store.mjs` (local mirror) so that the same vital,
 * symptom, or medication renders with the same Lucide icon everywhere.
 *
 * All names below are valid Lucide icon kebab-case keys (resolved by the
 * front-end's HIcon component).
 */

const VITAL_ICONS = {
  bp:      'gauge',
  hr:      'heart-pulse',
  temp:    'thermometer',
  spo2:    'droplets',
  rr:      'wind',
  pain:    'target',
  glucose: 'flask-conical',
  weight:  'scale',
  other:   'activity',
};

export function vitalIconForKind(kind) {
  return VITAL_ICONS[String(kind || '').toLowerCase()] || VITAL_ICONS.other;
}

/**
 * Pick a distinct icon for a free-text symptom by matching keywords. Falls back
 * to a generic `circle-dot` so identical "thermometer" stamps don't pile up
 * on the timeline.
 */
const SYMPTOM_ICON_PATTERNS = [
  [/\b(fever|pyrexia|temperature)\b/i,                      'thermometer'],
  [/\b(cough|productive|dry\s*cough|throat)\b/i,            'wind'],
  [/\b(breath|dyspn|sob|short\s*of\s*breath|wheeze)\b/i,    'cloud-fog'],
  [/\b(chest\s*pain|angina)\b/i,                            'heart-crack'],
  [/\b(headache|migraine|head\b)\b/i,                       'brain'],
  [/\b(dizz|vertigo|lightheaded|faint)\b/i,                 'rotate-3d'],
  [/\b(naus|vomit|emesis)\b/i,                              'frown'],
  [/\b(diarr|loose\s*motion|stool|bowel)\b/i,               'droplet'],
  [/\b(rash|skin|itch|pruritus|hives)\b/i,                  'flame'],
  [/\b(fatig|tired|weak|lethargy|malaise)\b/i,              'battery-low'],
  [/\b(swell|edema|oedema)\b/i,                             'circle-dot'],
  [/\b(palpitation|tachycardi|brady)\b/i,                   'heart-pulse'],
  [/\b(abdom|stomach|tummy|belly|epigastric)\b/i,           'donut'],
  [/\b(joint|knee|back\s*pain|musc|sore)\b/i,               'bone'],
  [/\bpain\b/i,                                             'target'],
];

export function symptomIconForName(name) {
  const s = String(name || '');
  for (const [re, icon] of SYMPTOM_ICON_PATTERNS) {
    if (re.test(s)) return icon;
  }
  return 'circle-dot';
}

/**
 * Lightweight medication-name normaliser. Strips speech filler ("given him",
 * "started her on"), fixes common transliteration drift, and capitalises the
 * canonical brand/generic name. The model is the primary defence — this is the
 * belt-and-braces fallback so an obviously-misspelled name still gets cleaned.
 *
 * Returns null if the input is empty / not a recognisable drug-like token.
 */
const FILLER_PATTERNS = [
  /^\s*(give|gave|given|administer(?:ed)?|started?(?:\s+(?:him|her|them|on))?|put(?:ting)?(?:\s+(?:him|her|them|on))?|take|taken|taking|continue(?:d|ing)?|prescrib(?:e|ed)|order(?:ed)?|add(?:ed)?|switch(?:ed)?\s+to)\s+(?:him|her|them|the\s*patient)?\s*(?:on)?\s*/i,
  /^\s*(?:patient\s+)?(?:was\s+)?(?:given|started\s+on|continuing|continued)\s+/i,
  /^\s*(?:tab|tablet|cap|capsule|inj|injection|syp|syrup)\s+/i,
];

const TRANSLITERATION_FIXES = [
  // Common Indian-pharmacy brands the model occasionally garbles
  [/\bpentacid\b/i,    'Pantocid'],
  [/\bpantacid\b/i,    'Pantocid'],
  [/\bpan\s*40\b/i,    'Pan-40'],
  [/\bpantop\b/i,      'Pantoprazole'],
  [/\bpantopra?z(o|e)l\b/i, 'Pantoprazole'],
  [/\baugmenti?n\b/i,  'Augmentin'],
  [/\bcefta?z\b/i,     'Ceftazidime'],
  [/\bdolo\s*650\b/i,  'Dolo 650'],
  [/\bcrocin\b/i,      'Crocin'],
  [/\bparacet\b/i,     'Paracetamol'],
  [/\bpcm\b/i,         'Paracetamol'],
  [/\basprin\b/i,      'Aspirin'],
  [/\baspir(?:ene|in)\b/i, 'Aspirin'],
  [/\bmonocef\b/i,     'Monocef'],
  [/\bmagnex\b/i,      'Magnex'],
  [/\bzofer\b/i,       'Zofer'],
  [/\bondem?\b/i,      'Ondem'],
  [/\blasix\b/i,       'Lasix'],
  [/\bfurose?mide\b/i, 'Furosemide'],
  [/\bmetfor?min\b/i,  'Metformin'],
  [/\bmetop?(rolol|olol)\b/i, 'Metoprolol'],
  [/\bamlo\b/i,        'Amlodipine'],
  [/\bamlodi?pine\b/i, 'Amlodipine'],
  [/\btelma\b/i,       'Telma'],
  [/\btelmi?sartan\b/i, 'Telmisartan'],
  [/\bclopi(d|do)?gr?el\b/i, 'Clopidogrel'],
  [/\bheparin\b/i,     'Heparin'],
  [/\bdulcoflex\b/i,   'Dulcoflex'],
  [/\bompra?(zole)?\b/i, 'Omeprazole'],
];

export function cleanMedicationName(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  // Strip leading filler.
  for (const re of FILLER_PATTERNS) s = s.replace(re, '');
  // Apply transliteration fixes anywhere in the string.
  for (const [re, fix] of TRANSLITERATION_FIXES) s = s.replace(re, fix);
  // Drop trailing junk (commas, "please", "for him").
  s = s.replace(/\s*(please|for\s+(?:him|her|them|the\s*patient))\s*$/i, '').trim();
  s = s.replace(/[,.;]+$/g, '').trim();
  if (!s) return null;
  // Capitalise the first character of each space-separated token. Skip tokens
  // that look like numbers, dosages, or unit codes ("40", "mg", "IV", "BD",
  // "TDS") — those should keep whatever case the speaker / model used.
  return s
    .split(/\s+/)
    .map((tok) => {
      if (!tok) return tok;
      if (/[0-9]/.test(tok)) return tok;                 // "40", "1g", "40mg"
      if (tok === tok.toUpperCase() && tok.length <= 5) return tok; // IV, ORS, BD
      const lower = tok.toLowerCase();
      // Common dose / route / frequency words stay lowercase.
      if (/^(mg|mcg|g|ml|cc|iu|po|sc|im|inh|topical|oral|stat|prn)$/.test(lower)) return lower;
      return tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Build a one-line canonical medication phrase like "Pantocid 40 mg IV BD"
 * from the structured medication shape. Used as the chip-in-details label and
 * as a fallback when the speaker didn't give a natural phrasing.
 */
export function medicationDisplayText({ name, dose, route, frequency }) {
  const parts = [];
  const n = cleanMedicationName(name);
  if (n) parts.push(n);
  if (dose) parts.push(String(dose).trim());
  if (route) parts.push(String(route).trim().toUpperCase());
  if (frequency) parts.push(String(frequency).trim().toUpperCase());
  return parts.join(' ').trim();
}

/**
 * Format a *natural-language* medication phrase the way the speaker said it,
 * but with three normalisations applied:
 *   1. Common drug-name transliterations are corrected (pentacid → Pantocid).
 *   2. Drug names are properly capitalised in-place.
 *   3. Route / frequency tokens (iv, bd, tds, po, …) are upper-cased.
 *   4. The whole sentence starts with a capital letter.
 *
 * Unlike `cleanMedicationName`, this does NOT strip the verb — so
 *   "given him pentacid 40 mg iv bd"
 * becomes
 *   "Given him Pantocid 40 mg IV BD".
 *
 * Returns the cleaned phrase or empty string if input is empty.
 */
const MED_ROUTE_FREQ_TOKENS = /^(iv|im|sc|po|inh|topical|bd|tds|qid|qhs|stat|prn|od|hs|ac|pc|sos)$/i;
const SENTENCE_START_FILLER = /^(?:um|uh|so|then|now|okay|ok|right|alright|yeah|patient)\b\s*/i;

export function formatMedicationPhrase(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Drop a single leading hesitation token if present.
  s = s.replace(SENTENCE_START_FILLER, '');
  // Apply transliteration fixes anywhere — they rewrite to the proper-cased brand.
  for (const [re, fix] of TRANSLITERATION_FIXES) s = s.replace(re, fix);
  // Trim trailing junk.
  s = s.replace(/[,.;]+$/g, '').trim();
  if (!s) return '';
  // Token-level cleanups: uppercase route/frequency abbreviations; leave numbers
  // and units lowercase ("40 mg" stays "40 mg"); preserve capitalised brand
  // names already produced by the transliteration map.
  const tokens = s.split(/(\s+)/); // keep whitespace
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || /^\s+$/.test(tok)) continue;
    if (MED_ROUTE_FREQ_TOKENS.test(tok)) {
      tokens[i] = tok.toUpperCase();
    }
  }
  let out = tokens.join('').trim();
  // Capitalise the first character of the sentence.
  out = out.charAt(0).toUpperCase() + out.slice(1);
  return out;
}

/**
 * Distinct icon per medication action so the timeline shows different
 * affordances for "started", "stopped", "changed", "review", and the default
 * "continued".
 */
const MED_ACTION_ICONS = {
  start:    'circle-play',
  stop:     'circle-stop',
  change:   'repeat',
  review:   'eye',
  continue: 'pill',
};

export function medicationActionIcon(action) {
  return MED_ACTION_ICONS[String(action || '').toLowerCase()] || MED_ACTION_ICONS.continue;
}

/**
 * Variant pairing for medication-action chips on the timeline.
 */
const MED_ACTION_VARIANTS = {
  start:    'verified',
  stop:     'critical',
  change:   'warning',
  review:   'warning',
  continue: 'neutral',
};

export function medicationActionVariant(action) {
  return MED_ACTION_VARIANTS[String(action || '').toLowerCase()] || MED_ACTION_VARIANTS.continue;
}
