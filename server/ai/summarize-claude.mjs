/**
 * Summaries, handoff, SOAP drafts — Anthropic Claude (charter).
 * https://docs.anthropic.com/en/api/messages
 */
import Anthropic from '@anthropic-ai/sdk';

export function getAnthropic() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  return new Anthropic({ apiKey: key });
}

const TASK_PROMPTS = {
  // Match summarize-openai.mjs verbatim — both providers must produce
  // the same shape and the same restraint level.
  event_summary: [
    'You are a clinical scribe. Write a faithful, concise recap of THIS clinical event for the chart.',
    'Strict rules:',
    '- Include ONLY facts stated in the input. Do NOT add rationale, mechanism, justification, supporting reasoning, or safety advice the speaker did not give.',
    '- Keep the speaker\'s phrasing. If they said "sponging", write "sponging" — not "mechanical sponging".',
    '- 2-5 short bullet points OR 2-3 short sentences. No headings, no preamble, no closing remarks.',
    '- Order: vitals → symptoms → medications administered/prescribed → plan/next steps.',
    '- Do NOT explain why a measure helps. Do NOT speculate on causes.',
    '- If the input is empty or unclear, say so in one short line.',
  ].join('\n'),
  daily_summary:
    'Daily inpatient summary using the material below. Headings: What changed · Active problems · Pending tasks · Next steps. Each section is bullet points of facts present in the input. No reasoning or safety advice the team did not state.',
  handoff:
    'Shift handoff note. Bullet points only. Critical updates, pending tasks, safety concerns — drawn ONLY from the input. No invented rationale.',
  soap_draft:
    'Draft a SOAP note (Subjective, Objective, Assessment, Plan) from the material. Each line is a fact from the input. Mark uncertainty explicitly. Do not invent diagnoses or rationale.',
};

/**
 * @param {string} text — redacted clinical text
 * @param {'event_summary'|'daily_summary'|'handoff'|'soap_draft'} task
 */
export async function summarizeWithClaude(text, task = 'event_summary') {
  const client = getAnthropic();
  if (!client) {
    const err = new Error('ANTHROPIC_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  const model = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
  const instruction = TASK_PROMPTS[task] || TASK_PROMPTS.event_summary;

  const msg = await client.messages.create({
    model,
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: `${instruction}\n\n---\n\n${text}`,
      },
    ],
  });
  const block = msg.content?.[0];
  if (block?.type !== 'text') throw new Error('Unexpected Claude response shape');
  return { text: block.text, model, id: msg.id };
}
