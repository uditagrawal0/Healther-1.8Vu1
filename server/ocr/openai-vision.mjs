/**
 * OCR via OpenAI Vision (there is no "OpenAI Textract" product).
 * Uses Chat Completions with image_url base64 input.
 *
 * PII boundary: image bytes themselves can contain identifiers (printed
 * patient name on a prescription header). The vision model sees those as
 * pixels — we cannot regex-redact pixels. The redaction in this module
 * runs on the model's *returned* text, so any patient identifiers that
 * came back become tokenized before downstream consumers (extract,
 * summarize) see them. For pilot deployments where pre-LLM image
 * de-identification is required, see BACKLOG.md §1 (image region blur is
 * a Phase 6 hardening task).
 */
import OpenAI from 'openai';
import { redactForLlm } from '../pii/redact.mjs';

function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

/**
 * @param {Buffer} fileBuffer
 * @param {string} mimetype
 * @param {string} [hint]
 * @param {{displayName?:string, mrn?:string}} [piiHints]
 *   Patient context used to tokenize identifiers (name / MRN) in the
 *   returned OCR text. Without these, name + MRN remain unredacted.
 */
export async function ocrWithOpenAI(fileBuffer, mimetype, hint, piiHints) {
  const client = getOpenAI();
  if (!client) {
    const err = new Error('OPENAI_API_KEY is not set');
    err.code = 'NOT_CONFIGURED';
    throw err;
  }

  const model = process.env.OPENAI_OCR_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const isPdf = (mimetype || '').toLowerCase() === 'application/pdf';
  const b64 = fileBuffer.toString('base64');
  const url = `data:${mimetype || 'image/png'};base64,${b64}`;
  const warningsExtra = [];
  if (isPdf) {
    // The Chat Completions vision endpoint accepts images; behaviour with
    // raw PDFs is model-dependent and brittle for multi-page lab reports.
    // Surface a structured warning so the UI can prompt for an image.
    // Pilot fix is to rasterize PDF pages server-side (BACKLOG.md §1).
    warningsExtra.push('PDF input: only the first page is reliably parsed by the vision model. For multi-page lab reports, export page images and upload those.');
  }

  const completion = await client.chat.completions.create({
    model,
    response_format: { type: 'json_object' },
    temperature: 0.1,
    max_tokens: 2500,
    messages: [
      {
        role: 'system',
        content:
          'You extract text from clinical images/scans and return strict JSON only. ' +
          'Output JSON with keys: text (string), fields (array of {label, value}), warnings (array of strings). ' +
          'If the document is unclear, still return best-effort text and add warnings. ' +
          'Preserve numbers, units, drug names, and dosages verbatim.',
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: `OCR this medical document. Hint: ${hint || 'none'}` },
          { type: 'image_url', image_url: { url, detail: 'high' } },
        ],
      },
    ],
  });

  const raw = completion.choices?.[0]?.message?.content;
  if (!raw) throw new Error('Empty OpenAI OCR response');
  const json = JSON.parse(raw);
  // Pass patient hints into the redactor so the patient's printed name and
  // MRN get tokenized, not just the generic phone/email/MRN regex matches.
  const { redacted } = redactForLlm(String(json.text || ''), piiHints || {});
  const warnings = Array.isArray(json.warnings) ? json.warnings.slice() : [];
  for (const w of warningsExtra) {
    if (!warnings.includes(w)) warnings.push(w);
  }
  return { ...json, warnings, redactedText: redacted, model };
}

