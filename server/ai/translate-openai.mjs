/**
 * Text translation → clinical English, OpenAI.
 * Only used when the transcript or OCR text contains non-Latin characters.
 * Preserves numbers, units, and drug names verbatim.
 */
import OpenAI from 'openai';

export function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

const SYSTEM_PROMPT =
  'You are translating a live bedside ward round on an Indian inpatient ward. ' +
  'Speakers include the attending doctor, junior residents, the bedside nurse, ' +
  'the patient, and family members. The conversation mixes Hindi and English ' +
  '(code-switching) and may contain regional drug brand names (Pantocid, ' +
  'Crocin, Augmentin, Telma, Lasix, Monocef, Magnex, Dolo, etc.).\n' +
  '\n' +
  'Translate the user text into clear clinical English suitable for the patient ' +
  'chart. Rules you MUST follow strictly:\n' +
  '1. Preserve every numeric value exactly ("37.6", "10 ml", "BP 128/82", "92 bpm").\n' +
  '2. Preserve every drug name, dose, route, and frequency verbatim — never substitute ' +
  '   a generic for a brand or vice versa. "Pantocid 40 mg IV BD" stays "Pantocid 40 mg IV BD".\n' +
  '3. Preserve transliterated drug names even when they look misspelled. If the speaker ' +
  '   says "pentacid", emit "pentacid" — downstream extraction will canonicalise it. ' +
  '   Do NOT silently rewrite "pentacid" to "pantoprazole".\n' +
  '4. Preserve speaker labels such as "Doctor:" / "Patient:" / "Nurse:" / "Family:" ' +
  '   if they are already in the source, one per line.\n' +
  '5. Translate clinical idioms faithfully: "बुखार उतर गया" → "fever has come down"; ' +
  '   "साँस फूल रही है" → "patient is breathless"; "पेट दर्द है" → "complains of abdominal pain".\n' +
  '6. Do not summarize, do not add clinical commentary, do not interpret intent, ' +
  '   do not invent any content not present in the source.\n' +
  '7. If the text is already in English, return it unchanged.\n' +
  '8. Output only the translated text — no preamble, no notes, no JSON, no headings.';

/**
 * Detects whether translation is likely needed. A simple character-class heuristic:
 * if more than 20 characters fall outside ASCII printable + common Latin accents,
 * we treat the text as non-English.
 *
 * @param {string} text
 * @param {number} [threshold=20]
 * @returns {{ needsTranslation: boolean, nonLatinCount: number, sampleScripts: string[] }}
 */
export function shouldTranslate(text, threshold = 20) {
  if (!text || typeof text !== 'string') {
    return { needsTranslation: false, nonLatinCount: 0, sampleScripts: [] };
  }
  let nonLatin = 0;
  const scripts = new Set();
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp == null) continue;
    if (cp < 0x0080) continue; // ASCII
    if (cp >= 0x00C0 && cp <= 0x024F) continue; // Latin extended
    nonLatin++;
    if (cp >= 0x0900 && cp <= 0x097F) scripts.add('Devanagari');
    else if (cp >= 0x0980 && cp <= 0x09FF) scripts.add('Bengali');
    else if (cp >= 0x0B80 && cp <= 0x0BFF) scripts.add('Tamil');
    else if (cp >= 0x0C00 && cp <= 0x0C7F) scripts.add('Telugu');
    else if (cp >= 0x0A00 && cp <= 0x0A7F) scripts.add('Gurmukhi');
    else if (cp >= 0x0A80 && cp <= 0x0AFF) scripts.add('Gujarati');
    else if (cp >= 0x0D00 && cp <= 0x0D7F) scripts.add('Malayalam');
    else if (cp >= 0x0C80 && cp <= 0x0CFF) scripts.add('Kannada');
    else scripts.add('Other');
  }
  return {
    needsTranslation: nonLatin >= threshold,
    nonLatinCount: nonLatin,
    sampleScripts: Array.from(scripts),
  };
}

/**
 * @param {string} text — already redacted, may contain Hindi/other Indian language text
 * @returns {Promise<{ text: string, sourceLangHint: string, model: string, passthrough: boolean }>}
 */
export async function translateToEnglish(text) {
  const signal = shouldTranslate(text);
  if (!signal.needsTranslation) {
    return {
      text,
      sourceLangHint: 'en',
      model: 'passthrough',
      passthrough: true,
    };
  }

  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }

  const model = process.env.OPENAI_TRANSLATE_MODEL || 'gpt-4o-mini';
  const completion = await client.chat.completions.create({
    model,
    temperature: 0.1,
    max_tokens: Math.max(600, text.length * 2),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: text },
    ],
  });

  const out = completion.choices?.[0]?.message?.content;
  if (!out) throw new Error('Empty OpenAI translate response');
  return {
    text: out.trim(),
    sourceLangHint: signal.sampleScripts.join('+') || 'unknown',
    model,
    passthrough: false,
  };
}
