/**
 * Deepgram prerecorded STT — charter path for batch / upload audio.
 * Streaming live STT: WebSocket proxy (documented in explanation.md); not required for REST demos.
 */
import { DeepgramClient } from '@deepgram/sdk';
import { getKeyterms } from '../clinical-dictionary.mjs';

export function getDeepgram() {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return null;
  return new DeepgramClient({ apiKey: key });
}

/**
 * Deepgram short-lived JWT for browser WebSocket auth.
 * Browser uses: new WebSocket(url, ['bearer', token])
 */
export async function mintDeepgramStreamingToken(ttlSeconds = 30) {
  const dg = getDeepgram();
  if (!dg) {
    const err = new Error('DEEPGRAM_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const resp = await dg.auth.v1.tokens.grant({ ttl_seconds: ttlSeconds });
  const body = resp?.data ?? resp;
  const token = body?.access_token;
  if (!token) throw new Error('Deepgram token mint failed');
  return { access_token: token, expires_in: body?.expires_in ?? ttlSeconds };
}

/**
 * @param {Buffer} audioBuffer
 *
 * Defaults are tuned for Indian inpatient ward rounds:
 *   - nova-3 (only model that honours `language=multi` for Hindi+English code-switching)
 *   - diarization on (per-speaker utterances; doctor / patient / family)
 *   - numerals on (spoken "one twenty over eighty" → "120/80" for vitals capture)
 *   - paragraphs on (cleaner long-form output for uploaded recordings)
 *   - filler words / profanity filter explicitly disabled
 *
 * Optional: a clinical keyterm boost list (drug names, vitals, conditions)
 * can be appended to lift recognition accuracy. Wire it via DEEPGRAM_KEYTERMS.
 * See BUILD_PLAN.md → "Deepgram clinical keyterm boost" for the rollout note.
 */
export async function transcribeBuffer(audioBuffer) {
  const dg = getDeepgram();
  if (!dg) {
    const err = new Error('DEEPGRAM_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const model = process.env.DEEPGRAM_MODEL || 'nova-3';
  const options = {
    model,
    language: process.env.DEEPGRAM_LANGUAGE || 'multi',
    smart_format: true,
    punctuate: true,
    paragraphs: true,
    numerals: true,
    diarize: true,
    utterances: true,
    filler_words: false,
    profanity_filter: false,
  };
  // Clinical keyterm boost — feeds Deepgram a curated ward-round vocabulary
  // (Pantocid, Augmentin, Telma, …) so commonly-spoken brand names don't
  // get mistranscribed as random English words. Source of truth:
  // server/clinical-dictionary.json. Override via DEEPGRAM_KEYTERMS env (CSV)
  // when piloting against a different formulary.
  const keyterms = (process.env.DEEPGRAM_KEYTERMS
    ? process.env.DEEPGRAM_KEYTERMS.split(',').map((s) => s.trim()).filter(Boolean)
    : getKeyterms());
  if (keyterms.length) options.keyterm = keyterms;
  const response = await dg.listen.v1.media.transcribeFile(audioBuffer, options);

  const body = response?.results ? response : response;
  const transcript = extractTranscript(body);
  const utterances = extractUtterances(body);
  return {
    transcript,
    utterances,
    raw: process.env.DEEPGRAM_RETURN_RAW === '1' ? body : undefined,
  };
}

function extractTranscript(body) {
  try {
    const alt = body?.results?.channels?.[0]?.alternatives?.[0];
    if (alt?.transcript) return alt.transcript;
    const segs = alt?.paragraphs?.transcript;
    if (segs) return segs;
  } catch {
    /* fall through */
  }
  const utt = body?.results?.utterances;
  if (Array.isArray(utt) && utt.length) {
    return utt.map((u) => u.transcript || '').filter(Boolean).join(' ');
  }
  return '';
}

function extractUtterances(body) {
  const utt = body?.results?.utterances;
  if (!Array.isArray(utt)) return [];
  return utt.map((u) => ({
    speaker: u.speaker,
    start: u.start,
    end: u.end,
    transcript: u.transcript,
  }));
}
