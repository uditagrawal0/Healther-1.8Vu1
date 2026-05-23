/**
 * Summaries, handoffs, SOAP drafts — OpenAI (default provider).
 * Same task prompts as summarize-claude.mjs so output shape is stable
 * across providers.
 * https://platform.openai.com/docs/api-reference/chat/create
 */
import OpenAI from 'openai';

export function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

const TASK_PROMPTS = {
  // event_summary used to read like a discharge note — the LLM was adding
  // its own justifications ("mechanical sponging is recommended as a
  // supportive measure to help manage the fever..."), inventing rationale
  // the doctor never gave, and rewording short clinical phrases into
  // verbose explanations. The prompt below is intentionally restrictive:
  // the summary is a *faithful recap* of what was said, nothing more.
  event_summary: [
    'Write a faithful, concise recap of THIS clinical event for the chart.',
    'Strict rules:',
    '- Include ONLY facts that were stated in the input. Do NOT add rationale, justification, mechanism, supporting reasoning, or context the speaker did not provide.',
    '- Keep the speaker\'s phrasing. If they said "sponging", write "sponging" — not "mechanical sponging" or "tepid sponging". If they said "PCM 1000 mg", write "Paracetamol 1000 mg" only if you are correcting a known mishearing.',
    '- 2-5 short bullet points OR 2-3 short sentences. No headings, no preamble, no closing remarks.',
    '- Order: vitals → symptoms → medications administered/prescribed → plan/next steps.',
    '- Do NOT explain why a medication or measure helps. Do NOT add safety advice. Do NOT speculate on causes.',
    '- If the input is empty or unclear, say so in one short line.',
  ].join('\n'),
  daily_summary:
    'Produce a daily inpatient summary using the material below. Headings: What changed · Active problems · Pending tasks · Next steps. Each section is bullet points of facts that appear in the input. Do not add reasoning, mechanism, or safety advice the team did not state.',
  handoff:
    'Shift handoff note. Bullet points only. Critical updates, pending tasks, safety concerns — drawn ONLY from the input. Do not add rationale.',
  soap_draft:
    'Draft a SOAP note (Subjective, Objective, Assessment, Plan) from the material. Each line is a fact from the input. Mark uncertainty explicitly. Do not invent diagnoses or rationale.',
  trend_narration:
    'Narrate the vital-sign trend in 2-3 sentences. Call out direction (improving, worsening, stable) and any concerning values. Do not invent clinical claims beyond what the numbers support.',
};

/**
 * @param {string} text — already redacted
 * @param {'event_summary'|'daily_summary'|'handoff'|'soap_draft'|'trend_narration'} task
 * @returns {Promise<{ text: string, model: string, id: string, provider: 'openai' }>}
 */
export async function summarizeWithOpenAI(text, task = 'event_summary') {
  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const model = process.env.OPENAI_SUMMARY_MODEL || process.env.OPENAI_MODEL || 'gpt-4o';
  const instruction = TASK_PROMPTS[task] || TASK_PROMPTS.event_summary;

  const completion = await client.chat.completions.create({
    model,
    temperature: 0.3,
    max_tokens: 1200,
    messages: [
      {
        role: 'system',
        content:
          'You are a clinical scribe for inpatient medicine in India. Your only job is to ' +
          'restate what the speaker said, in clean clinical English, without adding rationale, ' +
          'mechanism, justification, or safety commentary. Treat every word the doctor or nurse ' +
          'said as a hard constraint — preserve their phrasing, drug names, doses, and order. ' +
          'Never invent diagnoses, doses, numbers, or instructions. If the input is empty or ' +
          'unclear, say so in one short sentence instead of fabricating content.',
      },
      {
        role: 'user',
        content: `${instruction}\n\n---\n\n${text}`,
      },
    ],
  });

  const out = completion.choices?.[0]?.message?.content;
  if (!out) throw new Error('Empty OpenAI summary response');
  return {
    text: out.trim(),
    model,
    id: completion.id,
    provider: 'openai',
  };
}
