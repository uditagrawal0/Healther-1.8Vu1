/**
 * Voice extraction for the patient self-introduction step.
 *
 * Reads the assembled audio for a given audio sessionId, transcribes via
 * Deepgram, then asks GPT-4o-mini to extract structured fields per `schema`:
 *
 *   - 'self-intro': { name, age, sex, phone, language, chiefComplaint }
 *   - 'free-text' : { text } (raw transcript only)
 *
 * Called from /api/v1/opd/_voice-extract.
 *
 * Falls back gracefully when keys are missing or the audio hasn't reassembled
 * yet (returns { ok:true, fields: { transcribed:false }, transcript:null }).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import { transcribeBuffer } from '../stt/deepgram.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUDIO_DIR = path.join(__dirname, '..', '..', 'prototypes', 'data', 'uploads', 'audio');

function sessionDir(sessionId) {
  return path.join(AUDIO_DIR, sessionId);
}
function combinedPath(sessionId) {
  return path.join(sessionDir(sessionId), 'combined.webm');
}

async function readAudio(sessionId, { timeoutMs = 6000 } = {}) {
  const p = combinedPath(sessionId);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

const SELF_INTRO_PROMPT = (transcript, lang) => `A patient just recorded a short self-introduction at the start of an OPD visit. Extract structured fields.

Transcript (language: ${lang}):
"""
${transcript}
"""

Return strict JSON:
{
  "name":           string | null,
  "age":            number | null,
  "sex":            "M" | "F" | null,
  "phone":          string | null,
  "language":       "hi" | "en" | null,
  "chiefComplaint": string | null,
  "notes":          string | null
}

Rules:
- Preserve names exactly as spoken (Devanagari OK).
- If age is given in years, parse as integer; if "saal" / "years" / "yrs" — same.
- If sex inferred only from name, leave null.
- chiefComplaint should be one short phrase, in the speaker's language.
- "notes" can capture anything else the patient mentioned that doesn't fit.
- Output JSON only, no commentary.`;

export async function extractFromAudio({ sessionId, schema = 'free-text', lang = 'en' }) {
  const buf = await readAudio(sessionId);
  if (!buf) {
    return { ok: true, transcript: null, fields: { transcribed: false, error: 'audio-not-ready' } };
  }

  let stt = null;
  try {
    stt = await transcribeBuffer(buf);
  } catch (e) {
    return { ok: true, transcript: null, fields: { transcribed: false, error: 'stt-failed', detail: e.message } };
  }
  const transcript = (stt && stt.transcript) || '';

  if (schema === 'free-text') {
    return { ok: true, transcript, fields: { text: transcript } };
  }

  if (schema === 'self-intro') {
    if (!transcript.trim()) {
      return { ok: true, transcript: '', fields: { transcribed: false, error: 'empty-transcript' } };
    }
    const key = process.env.OPENAI_API_KEY;
    if (!key) {
      return {
        ok: true, transcript,
        fields: { transcribed: true, chiefComplaint: transcript.slice(0, 120) },
      };
    }
    try {
      const client = new OpenAI({ apiKey: key });
      const completion = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are an OPD intake assistant. Output JSON only.' },
          { role: 'user', content: SELF_INTRO_PROMPT(transcript, lang) },
        ],
        temperature: 0.1,
      });
      const raw = completion.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(raw);
      return { ok: true, transcript, fields: { transcribed: true, ...parsed } };
    } catch (e) {
      return { ok: true, transcript, fields: { transcribed: true, error: 'extraction-failed', detail: e.message, chiefComplaint: transcript.slice(0, 120) } };
    }
  }

  return { ok: false, error: 'unknown schema' };
}

export function mountVoiceExtractRoutes(router) {
  router.post('/_voice-extract', async (req, res) => {
    try {
      const { sessionId, schema, lang } = req.body || {};
      if (!sessionId) return res.status(400).json({ error: 'sessionId required' });
      const result = await extractFromAudio({ sessionId, schema, lang });
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
