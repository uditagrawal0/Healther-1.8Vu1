/**
 * Clinical dictionary loader.
 *
 * Loads `server/clinical-dictionary.json` once at boot and exposes:
 *   - `getKeyterms()`           → string[] for Deepgram keyterm boost
 *   - `snapDrugName(name)`      → fuzzy-snap an extracted drug name to a
 *                                  canonical entry within edit-distance 2
 *   - `snapPhraseDrugs(phrase)` → walk a free-text phrase and snap any drug-
 *                                  like token to canonical
 *
 * Design notes (see BACKLOG.md §3 for expansion):
 * - We never snap an already-canonical token to anything else.
 * - We never cross brand families. The dictionary uses curated alias lists
 *   per entry — fuzzy-snap only matches against (a) the canonical name and
 *   (b) the entry's own aliases. This avoids "Telmisartan → Telma" or
 *   "Amoxicillin → Augmentin" cross-snaps that pure Levenshtein would hit.
 * - We deliberately keep the dictionary small (~70 ward-round drugs) so
 *   STT keyterm boosting stays under Deepgram's documented practical
 *   recommendation of 50–100 terms per stream.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DICT_PATH = path.join(__dirname, 'clinical-dictionary.json');

let _cache = null;

function loadDictionary() {
  if (_cache) return _cache;
  try {
    const raw = fs.readFileSync(DICT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const drugs = Array.isArray(parsed?.drugs) ? parsed.drugs : [];
    // Pre-build a lookup table:
    //   - canonicalsByLower: canonical lowercase → entry
    //   - aliasIndex: alias lowercase → canonical
    //   - allTerms: every (canonical | alias) used for fuzzy candidate lookup
    const canonicalsByLower = new Map();
    const aliasIndex = new Map();
    const candidates = []; // [{ surface, canonical, isCanonical }]
    for (const d of drugs) {
      const name = String(d.name || '').trim();
      if (!name) continue;
      canonicalsByLower.set(name.toLowerCase(), d);
      candidates.push({ surface: name.toLowerCase(), canonical: name, isCanonical: true });
      const aliases = Array.isArray(d.aliases) ? d.aliases : [];
      for (const a of aliases) {
        const lower = String(a || '').trim().toLowerCase();
        if (!lower || lower === name.toLowerCase()) continue;
        if (!aliasIndex.has(lower)) aliasIndex.set(lower, name);
        candidates.push({ surface: lower, canonical: name, isCanonical: false });
      }
    }
    _cache = { drugs, canonicalsByLower, aliasIndex, candidates };
    return _cache;
  } catch (e) {
    console.warn('[clinical-dictionary] failed to load:', e.message);
    _cache = { drugs: [], canonicalsByLower: new Map(), aliasIndex: new Map(), candidates: [] };
    return _cache;
  }
}

/**
 * Drug names for the Deepgram keyterm boost.
 *
 * We include the canonical name plus up to two highly-confusable aliases
 * per drug so Deepgram's lattice can prefer a real drug spelling when the
 * acoustic signal is ambiguous. Capped at 96 terms total (Deepgram's
 * documented practical recommendation is 50-100 per stream).
 *
 * Why aliases too: the canonical name alone left "Paracetamol" mis-heard
 * as "parasitimol" / "para sit a mall" because Deepgram had no nearby
 * acoustic anchor for the soft Indian-English 't'. Boosting the closest
 * mis-spelling shifts the lattice toward the right token.
 */
export function getKeyterms() {
  const dict = loadDictionary();
  const out = [];
  const seen = new Set();
  const push = (term) => {
    if (!term) return;
    const k = term.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(term);
  };
  // Pass 1: canonicals.
  for (const d of dict.drugs) push(d.name);
  // Pass 2: a couple of phonetic aliases per drug.
  for (const d of dict.drugs) {
    const aliases = (d.aliases || []).filter((a) => a && a.length >= 4).slice(0, 2);
    for (const a of aliases) push(a);
  }
  return out.slice(0, 96);
}

/** All canonical names + aliases — used as a wider ASR vocabulary hint. */
export function getAllTerms() {
  const dict = loadDictionary();
  const out = new Set();
  for (const d of dict.drugs) {
    if (d.name) out.add(d.name);
    for (const a of (d.aliases || [])) {
      if (a) out.add(a);
    }
  }
  return [...out];
}

/* ----------------------------- Fuzzy snap ----------------------------- */

/**
 * Levenshtein distance, capped (returns `cap+1` if exceeded for early exit).
 */
function editDistance(a, b, cap = 3) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > cap) return cap + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;
  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ai === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > cap) return cap + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[lb];
}

/**
 * Snap a single token (the suspected drug name) to the closest canonical
 * dictionary entry, only if (a) the token isn't already canonical and (b)
 * the closest match is within an edit budget that scales with the input
 * length.
 *
 * Length-aware budget (chosen so longer drug names tolerate more drift
 * without false-positive snapping short ambiguous tokens):
 *   <4   chars: exact alias only — too short for fuzzy
 *   4-6  chars: 1 edit
 *   7-9  chars: 2 edits
 *   10+  chars: 3 edits     ← lets "parasitimol" snap to "Paracetamol"
 *
 * Caller may still pass an explicit `maxEdits`; the length budget is then
 * the lesser of the two.
 *
 * Returns the canonical name or the input unchanged.
 */
function lengthBudget(len) {
  if (len < 4) return 0;
  if (len <= 6) return 1;
  if (len <= 9) return 2;
  return 3;
}

export function snapDrugName(input, maxEdits = 3) {
  if (!input || typeof input !== 'string') return input;
  const dict = loadDictionary();
  const lower = input.trim().toLowerCase();
  if (!lower) return input;

  // Already canonical?  Pass through unchanged so we never replace a real
  // drug with a similarly-spelled one ("pentacide" stays "pentacide" only
  // if it's in the dictionary; otherwise we may snap to "Pantocid").
  if (dict.canonicalsByLower.has(lower)) {
    return dict.canonicalsByLower.get(lower).name;
  }
  // Exact alias match — cheap.
  if (dict.aliasIndex.has(lower)) {
    return dict.aliasIndex.get(lower);
  }
  // Length gate.
  if (lower.length < 4) return input;

  const budget = Math.min(maxEdits, lengthBudget(lower.length));
  if (budget < 1) return input;

  // Search for the closest candidate within the edit budget.
  let best = null;
  let bestEdits = budget + 1;
  for (const c of dict.candidates) {
    const ed = editDistance(lower, c.surface, budget);
    if (ed < bestEdits) {
      bestEdits = ed;
      best = c;
      if (ed === 0) break;
    }
  }
  if (best && bestEdits <= budget) return best.canonical;
  return input;
}

/**
 * Walk a free-text phrase and snap any "drug-like" token (length ≥ 4 letters)
 * to its canonical name. Numbers, units, route/freq tokens, and short words
 * are left alone.
 *
 * Used as a post-processing step in extraction so a transcript that says
 * "Started him on pentacid 40 mg IV BD" surfaces "Pantocid" in the natural
 * phrase and in the canonical name field.
 */
const NON_DRUG_TOKENS = new Set([
  'mg', 'mcg', 'gm', 'g', 'ml', 'cc', 'iu', 'iv', 'im', 'sc', 'po', 'inh',
  'oral', 'topical', 'bd', 'tds', 'qid', 'qhs', 'stat', 'prn', 'od', 'hs',
  'ac', 'pc', 'sos', 'continue', 'continued', 'started', 'stopped', 'review',
  'reviewed', 'change', 'changed', 'given', 'taken', 'patient', 'her', 'him',
  'them', 'the', 'and', 'with', 'for', 'on', 'now', 'today', 'morning',
  'evening', 'night', 'tab', 'tablet', 'cap', 'capsule', 'inj', 'injection',
  'syp', 'syrup', 'add', 'added',
]);

export function snapPhraseDrugs(phrase) {
  if (!phrase || typeof phrase !== 'string') return phrase;
  const dict = loadDictionary();
  if (!dict.candidates.length) return phrase;
  const tokens = phrase.split(/(\s+)/);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || /^\s+$/.test(tok)) continue;
    // Strip surrounding punctuation, snap, re-attach.
    const m = tok.match(/^([^\p{L}]*)([\p{L}-]+)([^\p{L}]*)$/u);
    if (!m) continue;
    const [, lead, core, trail] = m;
    const lower = core.toLowerCase();
    if (lower.length < 4) continue;
    if (NON_DRUG_TOKENS.has(lower)) continue;
    if (/^\d/.test(core)) continue;
    const snapped = snapDrugName(core);
    if (snapped && snapped !== core) {
      tokens[i] = `${lead}${snapped}${trail}`;
    }
  }
  return tokens.join('');
}
