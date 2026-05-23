/**
 * REST API for AI + STT — keys stay on server only.
 */
import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { redactForLlm } from './pii/redact.mjs';
import { extractClinicalStructured, extractFieldSnippet, mergeHeuristicVitals, extractVitalsHeuristic, extractFinalTwoPass } from './ai/extract-openai.mjs';
import { summarizeWithClaude } from './ai/summarize-claude.mjs';
import { summarizeWithOpenAI } from './ai/summarize-openai.mjs';
import { translateToEnglish, shouldTranslate } from './ai/translate-openai.mjs';
import { mintDeepgramStreamingToken, transcribeBuffer } from './stt/deepgram.mjs';
import { getKeyterms, snapPhraseDrugs, snapDrugName } from './clinical-dictionary.mjs';
import { logAiSuggestionAudit } from './medplum-audit.mjs';
import { getMedplum } from './medplum.mjs';
import { writeExtractionToMedplum } from './fhir-extraction-writer.mjs';
import { ocrWithOpenAI } from './ocr/openai-vision.mjs';
import { invalidateTimelineCache } from './medplum-timeline.mjs';
import { mountAdmitVoiceRoutes } from './admit-voice.mjs';
import { invalidatePatientNegativeCache } from './patient-context-cache.mjs';
import { getQueueDepth as getMedplumQueueDepth, readPending as readMedplumPending, replayOnce as replayMedplumOnce } from './medplum-retry-queue.mjs';
import {
  vitalIconForKind,
  symptomIconForName,
  cleanMedicationName,
  medicationDisplayText,
  formatMedicationPhrase,
  medicationActionIcon,
  medicationActionVariant,
} from './event-icons.mjs';
import {
  appendEvents,
  readEvents,
  writeEvents,
  saveUpload,
  extractionToRecords,
  readPractitioners,
  upsertPractitioner,
  getAttendingPractitioner,
  patientSummary,
  clearEvents,
  normalizeMedication,
  removeDraftCompositions,
  removeDraftRecordsForComposition,
} from './session-store.mjs';
import {
  listBeds,
  readBed,
  admitPatientToBed,
  dischargeBed,
  bedForPatient,
  findOrCreatePatient,
} from './bed-management.mjs';
import {
  recordConsent,
  revokeConsent,
  readConsent,
  checkConsent,
  consentRequired,
  clearConsent,
} from './consent.mjs';
import { renderConsentPdf, renderDischargePdf } from './pdf-templates.mjs';
import {
  checkSafetyForSign,
  summariseOverrideForProvenance,
} from './clinical-safety.mjs';

// Multer config for clinical uploads.
//   - 30 MB ceiling (a chest X-ray PDF + a few photos comfortably).
//   - Strict mime whitelist: only images and PDFs may hit /upload/binary
//     and /ocr/openai. Audio uploads (transcribe) get their own instance.
//   - Errors flow through a centralized handler at the end of createApiRouter
//     so LIMIT_FILE_SIZE returns 413 + JSON instead of HTML.
const ACCEPTED_MIMETYPES = new Set([
  'application/pdf',
]);
const ACCEPTED_MIME_PREFIXES = ['image/'];
function clinicalFileFilter(req, file, cb) {
  const mt = (file?.mimetype || '').toLowerCase();
  if (ACCEPTED_MIMETYPES.has(mt) || ACCEPTED_MIME_PREFIXES.some((p) => mt.startsWith(p))) {
    return cb(null, true);
  }
  const err = new Error(`Unsupported file type: ${mt || 'unknown'}. Only images and PDFs are accepted.`);
  err.code = 'UNSUPPORTED_MEDIA_TYPE';
  cb(err);
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: clinicalFileFilter,
});
// Audio uploads bypass the image whitelist — used by /stt/transcribe only.
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

/**
 * Minimal XML escape for narrative div bodies. FHIR Composition narrative
 * is XHTML; only need to escape the entity-significant chars.
 */
function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Stable short digest for audit detail. Uses sha256 truncated so a future
 * audit search by digest (verifying "this is the same narrative") works
 * without storing the raw text. Returns 16 hex chars.
 */
function digestText(s) {
  if (!s) return '';
  return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex').slice(0, 16);
}

export function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '2mb' }));

  router.get('/health', (req, res) => {
    const configuredProvider = (process.env.SUMMARY_PROVIDER || 'openai').toLowerCase();
    const effectiveProvider = configuredProvider === 'anthropic' && !process.env.ANTHROPIC_API_KEY
      ? 'openai'
      : configuredProvider;
    res.json({
      medplumConnected: Boolean(getMedplum()),
      openai: Boolean(process.env.OPENAI_API_KEY),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
      summaryProvider: effectiveProvider,
      summaryProviderConfigured: configuredProvider,
      models: {
        extract: process.env.OPENAI_EXTRACT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o',
        translate: process.env.OPENAI_TRANSLATE_MODEL || 'gpt-4o-mini',
        summaryOpenai: process.env.OPENAI_SUMMARY_MODEL || process.env.OPENAI_MODEL || 'gpt-4o',
        summaryAnthropic: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022',
        ocr: process.env.OPENAI_OCR_MODEL || 'gpt-4o-mini',
      },
    });
  });

  /**
   * Short-lived Deepgram JWT for browser streaming WebSocket auth.
   * Browser uses: new WebSocket(wssUrl, ['bearer', token])
   */
  router.get('/stt/deepgram-token', async (req, res) => {
    try {
      const ttl = Math.min(60, Math.max(10, Number(req.query.ttl || 30)));
      const tok = await mintDeepgramStreamingToken(ttl);
      // Send the keyterm vocabulary alongside the token so the browser can
      // append it to the streaming WebSocket URL. See server/clinical-dictionary.mjs.
      const keyterms = (process.env.DEEPGRAM_KEYTERMS
        ? process.env.DEEPGRAM_KEYTERMS.split(',').map((s) => s.trim()).filter(Boolean)
        : getKeyterms());
      res.json({ ...tok, keyterms });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] deepgram-token', e);
      res.status(500).json({ error: e.message || 'token mint failed' });
    }
  });

  /**
   * POST { transcript, patientId?, displayName?, mrn?, audit?: boolean }
   */
  router.post('/ai/extract', async (req, res) => {
    try {
      const { transcript, patientId, displayName, mrn, audit, encounterId } = req.body || {};
      if (!transcript || typeof transcript !== 'string') {
        return res.status(400).json({ error: 'transcript (string) required' });
      }
      const { redacted } = redactForLlm(transcript, { displayName, mrn });
      const now = (req.body && typeof req.body.now === 'string' && req.body.now) || new Date().toISOString();
      const extraction = await extractClinicalStructured(redacted, { now });
      // Belt-and-braces: merge in any vitals the model missed via regex
      // (e.g. "93 beats per minute"). Only adds non-duplicates.
      mergeHeuristicVitals(extraction, redacted);
      // Fuzzy-snap medication names against the clinical dictionary so a
      // mistranscribed "pentacid" in either name or natural phrase becomes
      // canonical "Pantocid" before it hits Medplum / the timeline.
      snapMedicationsInExtraction(extraction);
      if (audit && patientId) {
        await logAiSuggestionAudit({
          patientId,
          encounterId,
          action: 'extract',
          detail: JSON.stringify(extraction).slice(0, 1500),
        });
      }
      res.json({ extraction, redactionApplied: true });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] extract', e);
      res.status(500).json({ error: e.message || 'extract failed' });
    }
  });

  /**
   * POST { snippet, field, patientId?, displayName?, mrn?, audit?, encounterId? }
   * Per-field "Add by voice" extraction. `field` ∈ symptoms|vitals|medications|plan.
   * Returns { items: [...] } shaped per docs/AI_REVIEW_BUILDOUT.md §2.
   */
  router.post('/ai/extract-snippet', async (req, res) => {
    try {
      const { snippet, field, patientId, displayName, mrn, audit, encounterId } = req.body || {};
      if (!snippet || typeof snippet !== 'string') {
        return res.status(400).json({ error: 'snippet (string) required' });
      }
      if (!['symptoms', 'vitals', 'medications', 'plan'].includes(field)) {
        return res.status(400).json({ error: 'field must be symptoms|vitals|medications|plan' });
      }
      const { redacted } = redactForLlm(snippet, { displayName, mrn });
      const now = (req.body && typeof req.body.now === 'string' && req.body.now) || new Date().toISOString();
      const out = await extractFieldSnippet(redacted, field, { now });
      // Snap drug names in per-field "add by voice" too.
      if (field === 'medications' && Array.isArray(out.items)) {
        for (const m of out.items) {
          if (m && typeof m === 'object') {
            if (m.name) m.name = snapDrugName(m.name);
            if (m.text) m.text = snapPhraseDrugs(m.text);
          }
        }
      }
      // Belt-and-braces vital regex when the user is doing the per-field add.
      if (field === 'vitals') {
        const heur = extractVitalsHeuristic(redacted);
        if (heur.length) {
          const seen = new Set((out.items || []).map((v) => `${v?.kind}:${v?.value ?? ''}:${v?.valueDiastolic ?? ''}`));
          for (const v of heur) {
            const k = `${v.kind}:${v.value ?? ''}:${v.valueDiastolic ?? ''}`;
            if (!seen.has(k)) {
              out.items = [...(out.items || []), v];
              seen.add(k);
            }
          }
        }
      }
      if (audit && patientId) {
        await logAiSuggestionAudit({
          patientId,
          encounterId,
          action: `extract-snippet:${field}`,
          detail: JSON.stringify(out).slice(0, 1500),
        });
      }
      res.json({ ...out, field, redactionApplied: true });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      if (e.code === 'BAD_REQUEST') {
        return res.status(400).json({ error: e.message });
      }
      console.error('[api] extract-snippet', e);
      res.status(500).json({ error: e.message || 'extract-snippet failed' });
    }
  });

  /**
   * POST /ai/extract-final
   *
   * Two-pass "elegant cleanup" extraction. Used by Live Capture once the
   * speaker stops recording (and by future "transcribe and review" non-live
   * flows). The full transcript is:
   *   1. PII-redacted (server side, same as /ai/extract).
   *   2. Sent to an LLM that translates code-switched speech to English,
   *      fixes drug-name mishearings, and normalises speaker turns.
   *   3. Re-extracted from the cleaned text using extractClinicalStructured.
   *   4. Heuristic vitals + dictionary-snapped med names applied as belt-
   *      and-braces, exactly as in the live /ai/extract path.
   *
   * Body: { transcript, patientId?, displayName?, mrn?, audit?, encounterId?, now? }
   * Returns: { extraction, cleanedTranscript, redactionApplied: true, model: { cleanup, extract } }
   */
  router.post('/ai/extract-final', async (req, res) => {
    try {
      const { transcript, patientId, displayName, mrn, audit, encounterId } = req.body || {};
      if (!transcript || typeof transcript !== 'string') {
        return res.status(400).json({ error: 'transcript (string) required' });
      }
      const { redacted } = redactForLlm(transcript, { displayName, mrn });
      const now = (req.body && typeof req.body.now === 'string' && req.body.now) || new Date().toISOString();
      const { extraction, cleanedTranscript, cleanupModel } = await extractFinalTwoPass(redacted, { now });
      mergeHeuristicVitals(extraction, cleanedTranscript || redacted);
      snapMedicationsInExtraction(extraction);
      if (audit && patientId) {
        await logAiSuggestionAudit({
          patientId,
          encounterId,
          action: 'extract-final',
          detail: JSON.stringify({
            extractionSize: JSON.stringify(extraction).length,
            cleanedLen: cleanedTranscript?.length || 0,
          }).slice(0, 1500),
        });
      }
      res.json({
        extraction,
        cleanedTranscript,
        redactionApplied: true,
        model: { cleanup: cleanupModel },
      });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] extract-final', e);
      res.status(500).json({ error: e.message || 'extract-final failed' });
    }
  });

  /**
   * POST { text, task?: event_summary|daily_summary|handoff|soap_draft|trend_narration,
   *        patientId?, displayName?, mrn?, audit?: boolean, provider?: 'openai'|'anthropic' }
   *
   * Dispatches to OpenAI (default) or Anthropic Claude based on SUMMARY_PROVIDER.
   * If Anthropic is requested but ANTHROPIC_API_KEY is missing, falls back to
   * OpenAI and sets `x-healther-summary-fallback: openai`.
   */
  router.post('/ai/translate', async (req, res) => {
    try {
      const { text, patientId, displayName, mrn, audit, encounterId } = req.body || {};
      if (!text || typeof text !== 'string') {
        return res.status(400).json({ error: 'text (string) required' });
      }
      const { redacted } = redactForLlm(text, { displayName, mrn });
      const out = await translateToEnglish(redacted);
      if (audit && patientId) {
        await logAiSuggestionAudit({
          patientId,
          encounterId,
          action: 'translate',
          detail: `${out.passthrough ? 'passthrough' : out.model}:${out.text.length}ch`,
        });
      }
      res.json({ ...out, redactionApplied: true });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] translate', e);
      res.status(500).json({ error: e.message || 'translate failed' });
    }
  });

  router.post('/ai/summarize', async (req, res) => {
    try {
      const { text, task, patientId, displayName, mrn, audit, encounterId, provider: bodyProvider } = req.body || {};
      if (!text || typeof text !== 'string') {
        return res.status(400).json({ error: 'text (string) required' });
      }
      const { redacted } = redactForLlm(text, { displayName, mrn });

      const requested = String(bodyProvider || process.env.SUMMARY_PROVIDER || 'openai').toLowerCase();
      let providerUsed = requested === 'anthropic' ? 'anthropic' : 'openai';
      let fellBackFrom = null;
      let out;

      try {
        if (providerUsed === 'anthropic') {
          out = await summarizeWithClaude(redacted, task || 'event_summary');
          out.provider = 'anthropic';
        } else {
          out = await summarizeWithOpenAI(redacted, task || 'event_summary');
        }
      } catch (primaryErr) {
        if (providerUsed === 'anthropic' && (primaryErr.code === 'NOT_CONFIGURED' || !process.env.ANTHROPIC_API_KEY)) {
          fellBackFrom = 'anthropic';
          providerUsed = 'openai';
          out = await summarizeWithOpenAI(redacted, task || 'event_summary');
        } else {
          throw primaryErr;
        }
      }

      if (audit && patientId) {
        await logAiSuggestionAudit({
          patientId,
          encounterId,
          action: 'summarize',
          detail: `${providerUsed}:${out.text.slice(0, 1400)}`,
        });
      }
      if (fellBackFrom) res.setHeader('x-healther-summary-fallback', fellBackFrom);
      res.json({
        ...out,
        provider: providerUsed,
        fellBackFrom,
        redactionApplied: true,
      });
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] summarize', e);
      res.status(500).json({ error: e.message || 'summarize failed' });
    }
  });

  /**
   * Batch / prerecorded Deepgram path. multipart field "audio".
   *
   * Note: the bedside HTML surfaces stream directly browser → Deepgram via
   * the short-lived JWT path, so this endpoint is currently used by dev
   * tools and audit-quality re-transcription scripts only (see BACKLOG.md
   * §1). Kept in the public API surface so external integrators or future
   * upload-audio flows can reuse it.
   */
  router.post('/stt/transcribe', audioUpload.single('audio'), async (req, res) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ error: 'multipart field "audio" required' });
      }
      const out = await transcribeBuffer(req.file.buffer);
      res.json(out);
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] transcribe', e);
      res.status(500).json({ error: e.message || 'transcribe failed' });
    }
  });

  /**
   * OpenAI Vision OCR (\"ChatGPT-style Textract\")\n
   * multipart field: file (image)\n
   * Returns: { text, fields } where fields are best-effort structured elements.
   */
  router.post('/ocr/openai', upload.single('file'), async (req, res) => {
    try {
      if (!req.file?.buffer) return res.status(400).json({ error: 'multipart field \"file\" required' });
      // Pass patient header context so PII redaction can tokenize the
      // patient's name / MRN appearing in the OCR'd text. Without these
      // hints, redactForLlm only catches generic phone/email/MRN regex.
      const piiHints = {
        displayName: req.body?.displayName,
        mrn: req.body?.mrn,
      };
      const result = await ocrWithOpenAI(req.file.buffer, req.file.mimetype, req.body?.hint, piiHints);
      res.json(result);
    } catch (e) {
      if (e.code === 'NOT_CONFIGURED') {
        return res.status(503).json({ error: e.message });
      }
      console.error('[api] ocr/openai', e);
      res.status(500).json({ error: e.message || 'ocr failed' });
    }
  });

  /**
   * Immediate file persistence. Creates Binary+DocumentReference when Medplum is
   * connected, otherwise writes to local uploads dir + session store.
   */
  router.post('/upload/binary', upload.single('file'), async (req, res) => {
    try {
      if (!req.file?.buffer) return res.status(400).json({ error: 'multipart field "file" required' });
      const { patientId, label } = req.body || {};
      if (!patientId) return res.status(400).json({ error: 'patientId required' });

      const medplum = getMedplum();
      let binaryId = null;
      let documentReferenceId = null;
      let storedUrl = null;

      if (medplum) {
        try {
          const bin = await medplum.createResource({
            resourceType: 'Binary',
            contentType: req.file.mimetype || 'application/octet-stream',
            data: req.file.buffer.toString('base64'),
          });
          binaryId = bin.id;
          const docRef = await medplum.createResource({
            resourceType: 'DocumentReference',
            status: 'current',
            type: { text: label || 'Uploaded file' },
            subject: { reference: `Patient/${patientId}` },
            date: new Date().toISOString(),
            content: [
              {
                attachment: {
                  contentType: req.file.mimetype,
                  url: `Binary/${bin.id}`,
                  size: req.file.size,
                  title: req.file.originalname,
                },
              },
            ],
          });
          documentReferenceId = docRef.id;
        } catch (e) {
          console.warn('[api] upload/binary medplum fallback', e.message);
        }
      }

      const saved = saveUpload(req.file.buffer, req.file.mimetype, req.file.originalname);
      storedUrl = saved.url;

      const record = {
        id: crypto.randomUUID(),
        kind: 'upload',
        at: new Date().toISOString(),
        patientId,
        label: label || req.file.originalname || 'Uploaded file',
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        bytes: req.file.size,
        url: storedUrl,
        binaryId,
        documentReferenceId,
        state: 'verified',
      };
      appendEvents(patientId, [record]);
      invalidateTimelineCache(patientId);
      await logAiSuggestionAudit({ patientId, action: 'upload', detail: JSON.stringify({ binaryId, documentReferenceId, url: storedUrl }).slice(0, 1500) });

      res.json({
        id: record.id,
        url: record.url,
        binaryId,
        documentReferenceId,
        mimetype: record.mimetype,
        bytes: record.bytes,
      });
    } catch (e) {
      console.error('[api] upload/binary', e);
      res.status(500).json({ error: e.message || 'upload failed' });
    }
  });

  /**
   * One-call upload→draft path. After the client has run /upload/binary
   * (file persisted) and /ocr/openai + /ai/extract (OCR text + structured
   * facts), it can call this endpoint to create a durable DRAFT
   * Composition that bundles the OCR text + extracted facts and ties them
   * to the original DocumentReference.
   *
   * Result: the upload immediately appears in the doctor mobile Pending
   * Approvals inbox AND on the bedside timeline as an AI-draft round whose
   * derived facts are visible on the Meds / Vitals / Symptoms / Plan
   * tabs. The doctor signs once via Quick Approve or AI Review and the
   * row flips to verified — no need to detour through AI Review just to
   * persist facts.
   *
   * Each call produces ONE draft Composition, so two uploaded photos =
   * two distinct events in the timeline (matching the per-file send rule
   * in `Upload and Capture.html`).
   */
  router.post('/upload/auto-draft', async (req, res) => {
    try {
      const {
        patientId,
        encounterId,
        title,
        type,
        ocrText,
        extraction,
        translated,
        sourceFile,
        practitionerDisplay,
        documentDate,
      } = req.body || {};
      if (!patientId) return res.status(400).json({ error: 'patientId required' });
      const text = String(ocrText || '').trim();
      if (!text && !extraction) {
        return res.status(400).json({ error: 'ocrText or extraction required' });
      }

      const now = new Date().toISOString();
      // documentDate is a YYYY-MM-DD (or full ISO) string carrying the
      // *clinical* timestamp printed on the source — e.g. "Date: 24/05/24"
      // on a prescription. We anchor the Composition's `at` (effective)
      // here so the bedside Patient Timeline's "When it happened" sort
      // can drop the row into a historical day-band instead of pretending
      // a 2024 prescription is a today's event. `recordedAt` (set by
      // appendEvents on its way into the session store) stays at "now",
      // which is what the "When recorded" sort uses — that's how the
      // toggle splits the same row across the two views.
      const docAtIso = (() => {
        if (documentDate) {
          // Explicit doc date wins. Accept either "YYYY-MM-DD" or a full ISO.
          const candidate = /^\d{4}-\d{2}-\d{2}$/.test(documentDate)
            ? `${documentDate}T00:00:00.000Z`
            : documentDate;
          const d = new Date(candidate);
          if (!Number.isNaN(d.getTime())) return d.toISOString();
        }
        // Fallback: the OCR text didn't carry a "Date: …" line, but the
        // extractor stamped historical effectiveAts on individual facts
        // (typical when the LLM interpreted phrases like "started two
        // weeks ago"). Anchor the parent at the earliest historical fact
        // so the round + its facts move together in 'When it happened'.
        return inferDocDateFromExtraction(extraction);
      })();
      const effectiveAt = docAtIso || now;
      const medplum = getMedplum();
      let compositionId = null;
      let source = 'local';
      let status = 'preliminary';

      const niceTitle =
        title
        || (sourceFile?.name ? `Uploaded ${sourceFile.name}` : 'Uploaded document');
      const niceType = type || 'Uploaded clinical note';

      if (medplum) {
        try {
          const composition = {
            resourceType: 'Composition',
            status: 'preliminary',
            type: { text: niceType },
            subject: { reference: `Patient/${patientId}` },
            encounter: encounterId ? { reference: `Encounter/${encounterId}` } : undefined,
            date: effectiveAt,
            title: niceTitle,
            author: [{ display: practitionerDisplay || 'Healther AI assistant' }],
            section: [{
              title: 'OCR text',
              text: {
                status: 'generated',
                div: `<div xmlns="http://www.w3.org/1999/xhtml"><pre>${escapeHtml(text)}</pre></div>`,
              },
            }],
          };
          const created = await medplum.createResource(composition);
          compositionId = created.id;
          status = created.status;
          source = 'medplum';
        } catch (e) {
          console.warn('[api] upload/auto-draft medplum fallback', e.message);
        }
      }
      if (!compositionId) compositionId = `local-${crypto.randomUUID()}`;

      const sourceMeta = sourceFile && (sourceFile.name || sourceFile.url || sourceFile.documentReferenceId)
        ? {
            name: sourceFile.name || null,
            mimetype: sourceFile.mimetype || null,
            url: sourceFile.url || null,
            documentReferenceId: sourceFile.documentReferenceId || null,
          }
        : null;

      // Replace any prior draft for the same compositionId (defensive — the
      // id is fresh here, but the helper is idempotent).
      try { removeDraftCompositions(patientId, compositionId); } catch (_) {}

      // The Composition row itself. `at` is the clinical effective time
      // (= documentDate when the OCR found one, falls back to now).
      // recordedAt gets stamped to "now" by appendEvents downstream.
      const compRecord = {
        id: crypto.randomUUID(),
        kind: 'composition',
        state: 'draft',
        at: effectiveAt,
        effectiveAt,
        documentDate: docAtIso || null,
        patientId,
        compositionId,
        encounterId: encounterId || null,
        title: niceTitle,
        summary: text.slice(0, 600),
        typeLabel: niceType,
        typeIcon: 'file-text',
        author: practitionerDisplay || 'Healther AI assistant',
        source,
        translated: !!translated,
        sourceFile: sourceMeta,
      };

      // Per-fact rows (vitals, meds, symptoms, plan) tied to compositionId.
      // Stamp sourceFile on each so timeline rows can show the source chip.
      // Mark them draft so the bedside timeline renders the row in the
      // amber AI-draft treatment until the parent Composition is signed.
      // For backdated uploads we also need each fact whose extraction
      // didn't carry its own `effectiveAt` to inherit the document date
      // — otherwise the LLM would have to perfectly stamp every med to
      // get them to slide together in 'When it happened' sort.
      let factRecords = [];
      try {
        factRecords = extraction
          ? extractionToRecords({ patientId, compositionId, extraction, at: effectiveAt })
          : [];
        for (const r of factRecords) {
          r.state = 'draft';
          if (sourceMeta) r.sourceFile = sourceMeta;
          if (docAtIso && !r.effectiveAt) {
            r.effectiveAt = docAtIso;
            r.at = docAtIso;
          }
        }
      } catch (e) {
        console.warn('[api] upload/auto-draft extraction fan-out failed', e.message);
      }

      appendEvents(patientId, [compRecord, ...factRecords]);
      try { invalidateTimelineCache(patientId); } catch (_) {}
      try { invalidatePatientNegativeCache(patientId); } catch (_) {}

      await logAiSuggestionAudit({
        patientId,
        encounterId,
        action: 'upload-auto-draft',
        detail: JSON.stringify({
          compositionId,
          source,
          sourceFile: sourceMeta,
          factCount: factRecords.length,
        }).slice(0, 1500),
      });

      res.json({
        id: compositionId,
        compositionId,
        status,
        source,
        appendedEventIds: [compRecord.id, ...factRecords.map((r) => r.id)],
        factCount: factRecords.length,
      });
    } catch (e) {
      console.error('[api] upload/auto-draft', e);
      res.status(500).json({ error: e.message || 'auto-draft failed' });
    }
  });

  /**
   * AI draft -> clinician sign-off.
   * Works with OR without Medplum: Medplum path creates Composition/Provenance,
   * local fallback stashes the composition content in session store so the UI
   * can still reflect a signed event immediately.
   */
  router.post('/record/draft-composition', async (req, res) => {
    try {
      const { patientId, encounterId, title, text, type, practitionerDisplay, sourceFile } = req.body || {};
      if (!patientId || !text) return res.status(400).json({ error: 'patientId and text required' });
      const sourceMeta = sourceFile && (sourceFile.name || sourceFile.url || sourceFile.documentReferenceId)
        ? {
            name: sourceFile.name || null,
            mimetype: sourceFile.mimetype || null,
            url: sourceFile.url || null,
            documentReferenceId: sourceFile.documentReferenceId || null,
          }
        : null;

      const medplum = getMedplum();
      let compositionId = null;
      let status = 'preliminary';
      let source = 'local';

      if (medplum) {
        const composition = {
          resourceType: 'Composition',
          status: 'preliminary',
          type: { text: type || 'Clinical note draft' },
          subject: { reference: `Patient/${patientId}` },
          encounter: encounterId ? { reference: `Encounter/${encounterId}` } : undefined,
          date: new Date().toISOString(),
          title: title || 'AI draft',
          // Medplum requires Composition.author. Use the explicit display name
          // when given; otherwise fall back to a generic AI-assistant attribution
          // (Provenance still records the human signer at sign time).
          author: [{ display: practitionerDisplay || 'Healther AI assistant' }],
          section: [
            {
              title: 'AI draft',
              text: {
                status: 'generated',
                div: `<div xmlns="http://www.w3.org/1999/xhtml"><pre>${escapeHtml(text)}</pre></div>`,
              },
            },
          ],
        };
        const created = await medplum.createResource(composition);
        compositionId = created.id;
        status = created.status;
        source = 'medplum';
        await logAiSuggestionAudit({ patientId, encounterId, action: 'draft-composition', detail: `Composition/${compositionId}` });
      } else {
        compositionId = `local-${crypto.randomUUID()}`;
        await logAiSuggestionAudit({ patientId, encounterId, action: 'draft-composition-local', detail: compositionId });
      }

      // Append a durable draft event so the doctor mobile pending inbox
      // can list this draft until it's signed. We replace any previous
      // draft row for the same compositionId so re-clicking "Save draft"
      // doesn't accumulate duplicates.
      try {
        const now = new Date().toISOString();
        removeDraftCompositions(patientId, compositionId);
        appendEvents(patientId, [{
          id: crypto.randomUUID(),
          kind: 'composition',
          state: 'draft',
          at: now,
          patientId,
          compositionId,
          encounterId: encounterId || null,
          title: title || 'AI draft',
          summary: String(text || '').slice(0, 600),
          typeLabel: type || title || 'Clinical note draft',
          typeIcon: sourceMeta ? 'file-text' : 'sparkles',
          author: practitionerDisplay || 'Healther AI assistant',
          source,
          sourceFile: sourceMeta,
        }]);
        invalidateTimelineCache(patientId);
      } catch (e) {
        console.warn('[api] draft-composition durable-draft append failed', e.message);
      }

      res.json({ id: compositionId, status, source });
    } catch (e) {
      console.error('[api] draft-composition', e);
      res.status(500).json({ error: e.message || 'draft failed' });
    }
  });

  // In-process idempotency cache for sign-composition. Keyed by
  // compositionId, holds the response payload for IDEMPOTENT_TTL_MS so a
  // duplicate click — same compositionId arriving within the window —
  // returns the original result instead of writing a second Composition,
  // a second per-fact fan-out, and a second Provenance. This is the
  // server-side complement to the in-flight ref + disabled button on the
  // AI Review client; both layers exist because the client guard alone
  // can't survive a fast page-reload mid-request.
  const SIGN_IDEMPOTENT_TTL_MS = 60_000;
  const _signCache = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of _signCache) if (v.expiresAt < now) _signCache.delete(k);
  }, 30_000).unref?.();

  router.post('/record/sign-composition', consentRequired(), async (req, res) => {
    try {
      const {
        compositionId,
        patientId,
        practitionerDisplay,
        extraction,
        title,
        text,
        type,
        sourceFile,
        documentDate,
        acknowledgedCollisions,
        clinicalOverrides,
      } = req.body || {};
      if (!compositionId || !patientId) {
        return res.status(400).json({ error: 'compositionId and patientId required' });
      }

      // Phase 3 of healther-1.8 — clinical-safety gate.
      // Run the allergy-collision check on the extraction. When a hard
      // collision exists (med belongs to the same class as a recorded
      // allergy), refuse to sign with 409 unless the caller passes
      // `acknowledgedCollisions: true` (or `clinicalOverrides.allergy: true`).
      // The override is recorded in Provenance further down so the audit
      // trail captures the acknowledgement.
      let safetyReport = null;
      let safetyOverride = null;
      try {
        safetyReport = await checkSafetyForSign({ patientId, extraction });
      } catch (e) {
        console.warn('[safety] check failed (allowing sign):', e.message);
      }
      const overrideAck = !!(acknowledgedCollisions || clinicalOverrides?.allergy);
      if (safetyReport && safetyReport.blocking?.length && !overrideAck) {
        // Surface the cautions too — the UI shows both, but only `blocking`
        // counts toward the 409.
        return res.status(409).json({
          error: 'allergy_collision',
          requiresAcknowledgement: true,
          collisions: safetyReport.blocking,
          cautions: safetyReport.cautions,
          allergies: safetyReport.allergies,
          hint: 'Resubmit with acknowledgedCollisions=true after confirming with the prescriber.',
        });
      }
      if (overrideAck && safetyReport && (safetyReport.blocking?.length || safetyReport.cautions?.length)) {
        safetyOverride = summariseOverrideForProvenance(safetyReport);
        // Audit the override even if Medplum is offline — append-only
        // log so we always have a record of who ack'd what.
        try {
          await logAiSuggestionAudit({
            patientId,
            action: 'allergy-override',
            detail: JSON.stringify({
              compositionId,
              override: safetyOverride,
              practitionerDisplay: practitionerDisplay || null,
            }).slice(0, 1500),
          });
        } catch (_) {}
      }
      const signSourceMeta = sourceFile && (sourceFile.name || sourceFile.url || sourceFile.documentReferenceId)
        ? {
            name: sourceFile.name || null,
            mimetype: sourceFile.mimetype || null,
            url: sourceFile.url || null,
            documentReferenceId: sourceFile.documentReferenceId || null,
          }
        : null;
      // Backdated upload anchor: when the doc itself carried a date (e.g.
      // a prescription "Date: 24/05/24"), use it as the *clinical*
      // effective time for the signed Composition AND as the fallback
      // effectiveAt for any fact records whose extractor didn't stamp
      // their own. recordedAt for everything stays at "now" (set by
      // appendEvents) so 'When recorded' still groups the row at today.
      // When no explicit date was supplied, infer one from the earliest
      // historical effectiveAt the LLM stamped on a fact — otherwise
      // the parent round would stay anchored to "now" while its facts
      // jump into Earlier history, scattering one clinical event across
      // two day-bands.
      const docAtIso = (() => {
        if (documentDate) {
          const candidate = /^\d{4}-\d{2}-\d{2}$/.test(documentDate)
            ? `${documentDate}T00:00:00.000Z`
            : documentDate;
          const d = new Date(candidate);
          if (!Number.isNaN(d.getTime())) return d.toISOString();
        }
        return inferDocDateFromExtraction(extraction);
      })();
      // Idempotency check — if we already signed this compositionId in the
      // last 60 s, return the cached payload. Adds an `idempotent: true`
      // flag so the client can show "already signed" rather than "signed".
      const cached = _signCache.get(compositionId);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json({ ...cached.payload, idempotent: true });
      }

      const medplum = getMedplum();
      let compositionStatus = 'final';
      let provenanceId = null;
      let source = 'local';
      let fhirCreated = null;
      let fhirFailures = [];
      const signedAt = new Date().toISOString();

      if (medplum && !String(compositionId).startsWith('local-')) {
        let compositionFlippedToFinal = false;
        try {
          const comp = await medplum.readResource('Composition', compositionId);

          // Phase 3 of healther-1.8 — append-only enforcement.
          // FHIR Composition is meant to be flipped from `preliminary` to
          // `final` once. If we encounter a Composition that's already
          // `final` outside the in-process idempotency window, refuse to
          // re-edit it: the correct workflow is a NEW Composition with
          // `relatesTo: replaces`. Returning 409 means the client (AI
          // Review or doctor mobile) gets a clear signal to either show
          // "already signed" or kick off an amendment flow.
          if (comp?.status === 'final') {
            return res.status(409).json({
              error: 'composition_already_final',
              hint: 'This composition is already signed. Create a new draft with relatesTo=replaces to amend.',
              compositionId,
              signedAt: comp.date || null,
            });
          }

          // B3.3: write the latest narrative INTO the Composition section
          // before flipping status, so the signed FHIR record reflects what
          // the clinician actually approved (not stale draft text).
          const sections = Array.isArray(comp.section) && comp.section.length
            ? comp.section.slice()
            : [{}];
          const narrative = String(text || '').trim();
          if (narrative) {
            sections[0] = {
              ...sections[0],
              text: {
                status: 'additional',
                div: `<div xmlns="http://www.w3.org/1999/xhtml">${escapeXml(narrative)}</div>`,
              },
            };
          }
          const updated = await medplum.updateResource({
            ...comp,
            status: 'final',
            section: sections,
            // Backdated upload: stamp Composition.date with the
            // document's own date so the FHIR resource matches the
            // session mirror used by 'When it happened' sort. Falls
            // through to Medplum's existing date when no doc date
            // was detected.
            ...(docAtIso ? { date: docAtIso } : {}),
          });
          compositionStatus = updated.status;
          compositionFlippedToFinal = true;

          if (extraction) {
            try {
              const w = await writeExtractionToMedplum(medplum, {
                extraction,
                patientId,
                encounterId: comp.encounter?.reference?.split('/')?.[1],
                compositionId,
                // Use the document date (when present) as the FHIR
                // effective time so Medplum's canonical Observation /
                // MedicationStatement rows agree with the session
                // mirror — otherwise the merge layer overwrites our
                // 2024 effective with the now() we'd otherwise pass.
                when: docAtIso || signedAt,
              });
              fhirCreated = w.created;
              fhirFailures = w.failures || [];
            } catch (e) {
              console.warn('[api] sign-composition fhir extract write failed', e.message);
              fhirFailures.push({ kind: 'all', message: e.message });
            }
          }

          // B3.4: Provenance is the audit anchor. If we flipped status to
          // `final` but Provenance fails, surface that explicitly so the
          // client doesn't think the sign was clean. The Composition stays
          // final (we don't roll it back — that risks losing the narrative
          // we just wrote), but the response shape signals the gap.
          //
          // B3.8: when we can match the practitioner display to a known
          // local id, include `Practitioner/{id}` as a reference so the
          // signature trail is cross-resource resolvable instead of just
          // a free-text string. Real auth (BACKLOG.md §9) replaces this.
          let provError = null;
          try {
            const practAgent = { type: { text: 'Authorizer' } };
            try {
              const reg = readPractitioners(patientId);
              const matched = (reg?.list || []).find((p) => p.displayName === practitionerDisplay)
                || (reg?.list || []).find((p) => p.id === reg.attendingId);
              if (matched) {
                practAgent.who = {
                  reference: `Practitioner/${matched.id}`,
                  display: matched.displayName,
                };
              } else {
                practAgent.who = { display: practitionerDisplay || 'Clinician' };
              }
            } catch (_) {
              practAgent.who = { display: practitionerDisplay || 'Clinician' };
            }
            const provBase = {
              resourceType: 'Provenance',
              recorded: signedAt,
              target: [
                { reference: `Composition/${compositionId}` },
                ...((fhirCreated?.observations || []).map((id) => ({ reference: `Observation/${id}` }))),
                ...((fhirCreated?.medications || []).map((id) => ({ reference: `MedicationStatement/${id}` }))),
                ...(fhirCreated?.carePlanId ? [{ reference: `CarePlan/${fhirCreated.carePlanId}` }] : []),
              ],
              agent: [practAgent],
            };
            // Phase 3 of healther-1.8: when the clinician signed *through*
            // an allergy collision, capture the override summary so the
            // audit trail records what they ack'd. Stored as a structured
            // extension AND a human-readable reason.text so downstream
            // tooling can both filter and display.
            if (safetyOverride) {
              provBase.reason = [{
                coding: [{
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ActReason',
                  code: 'OVRINS',
                  display: 'override of clinical-safety alert',
                }],
                text: `Clinician acknowledged ${safetyOverride.blockingCount} blocking and ` +
                      `${safetyOverride.cautionCount} caution allergy collision(s).`,
              }];
              provBase.extension = [{
                url: 'http://healther.io/fhir/StructureDefinition/clinical-safety-override',
                valueString: JSON.stringify(safetyOverride),
              }];
            }
            const prov = await medplum.createResource(provBase);
            provenanceId = prov.id;
          } catch (e) {
            provError = e;
            console.error('[api] Provenance write failed AFTER Composition.final', e.message);
            fhirFailures.push({ kind: 'provenance', message: e.message });
          }

          source = 'medplum';
          await logAiSuggestionAudit({
            patientId,
            action: 'sign-composition',
            // B3.12: store a digest, not the raw narrative — keeps audit
            // payloads small and avoids re-leaking summary text into a
            // resource that may have a wider read scope than LLM logs.
            detail: JSON.stringify({
              provenance: provenanceId,
              created: fhirCreated,
              failures: fhirFailures,
              narrativeDigest: digestText(narrative),
              narrativeLen: narrative.length,
            }).slice(0, 1500),
          });

          // If Provenance failed, surface a 207 (multi-status) so the
          // client knows the sign was partial. The local fan-out below
          // still runs so the timeline / daily / trends views update.
          if (provError) {
            // Continue to the local fan-out, but flag the issue in the
            // response. We do NOT throw — that would hide the fact that
            // the Composition is already `final` in Medplum.
          }
        } catch (e) {
          console.warn('[api] sign-composition medplum fallback', e.message);
          // If we got past the status flip but threw later, mark the
          // failure so the response reflects partial Medplum state.
          if (compositionFlippedToFinal) {
            fhirFailures.push({ kind: 'medplum-followup', message: e.message });
          }
        }
      }

      const now = new Date().toISOString();
      // Effective (clinical) timestamp = the doc's own date when present,
      // otherwise the sign-time clock. The "signed at HH:mm" footer keeps
      // using `now` so the audit string still says when the human approved.
      const compEffectiveAt = docAtIso || now;
      const compRecord = {
        id: crypto.randomUUID(),
        kind: 'composition',
        at: compEffectiveAt,
        effectiveAt: compEffectiveAt,
        documentDate: docAtIso || null,
        patientId,
        compositionId,
        provenanceId,
        // Stamp the FHIR resource type + id so mergeTimelines() can collapse
        // this local mirror with the Medplum-side Composition row instead
        // of rendering both. Previously the dedupe key was only set when
        // the local id happened to equal the Medplum id, which broke for
        // local fallback ids like "local-…".
        fhirResourceType: 'Composition',
        fhirId: compositionId,
        typeLabel: type || title || 'Signed event',
        typeIcon: signSourceMeta ? 'file-text' : 'stethoscope',
        title: title || 'Clinician event',
        summary: text || '',
        state: 'verified',
        chips: buildChipsFromExtraction(extraction, compEffectiveAt),
        details: buildDetailsFromExtraction(extraction, compEffectiveAt),
        meta: {
          text: `${practitionerDisplay || 'Clinician'} · signed ${new Date(now).toTimeString().slice(0, 5)}`,
          avatar: initialsFor(practitionerDisplay || 'Clinician'),
          avatarBg: 'var(--verified-bg)',
          avatarColor: 'var(--verified-text)',
        },
        sourceFile: signSourceMeta,
      };
      const factRecords = extraction
        ? extractionToRecords({ patientId, compositionId, extraction, at: compEffectiveAt })
        : [];
      if (signSourceMeta) {
        for (const r of factRecords) r.sourceFile = signSourceMeta;
      }
      // Backdated-upload propagation: any fact whose extractor didn't
      // stamp its own effectiveAt inherits the document date. Without
      // this the per-fact rows would still sit at "today" and the
      // "When it happened" sort wouldn't move them with the round.
      if (docAtIso) {
        for (const r of factRecords) {
          if (!r.effectiveAt) {
            r.effectiveAt = docAtIso;
            r.at = docAtIso;
          }
        }
      }

      // Stitch the just-created Medplum FHIR ids onto the local mirror records
      // so the timeline dedupe can collapse the (Medplum-side, JSON-side) pair
      // into one row instead of showing the same vital twice.
      if (fhirCreated) {
        const obsIds = [...(fhirCreated.observations || [])];
        const medIds = [...(fhirCreated.medications || [])];
        let cpActivity = 0;
        for (const fr of factRecords) {
          if ((fr.kind === 'observation' || fr.kind === 'symptom') && obsIds.length) {
            fr.observationId = obsIds.shift();
          } else if (fr.kind === 'medication' && medIds.length) {
            fr.medicationStatementId = medIds.shift();
          } else if (fr.kind === 'plan' && fhirCreated.carePlanId != null) {
            fr.carePlanId = fhirCreated.carePlanId;
            fr.carePlanActivityIndex = cpActivity++;
          }
        }
      }
      // Drop any prior durable-draft row for this compositionId so the
      // doctor mobile pending inbox loses it the moment the sign succeeds,
      // and the timeline shows only the verified row. Also drop draft fact
      // rows for the same compositionId — when this Composition was created
      // via /upload/auto-draft, those facts already exist as draft and will
      // double-render alongside the freshly-appended verified ones.
      try { removeDraftCompositions(patientId, compositionId); } catch (_) {}
      try { removeDraftRecordsForComposition(patientId, compositionId); } catch (_) {}
      appendEvents(patientId, [compRecord, ...factRecords]);
      invalidateTimelineCache(patientId);
      // Successful Medplum sign means the patient must exist there — drop
      // any stale negative-cache entry so the next /context call sees the
      // new Composition without waiting out the TTL.
      if (source === 'medplum') {
        try { invalidatePatientNegativeCache(patientId); } catch (_) {}
      }

      if (!medplum) {
        await logAiSuggestionAudit({ patientId, action: 'sign-composition-local', detail: compRecord.id });
      }

      const payload = {
        compositionId,
        compositionStatus,
        provenanceId,
        source,
        appendedEventIds: [compRecord.id, ...factRecords.map((r) => r.id)],
        fhirCreated,
        fhirFailures,
      };
      _signCache.set(compositionId, {
        payload,
        expiresAt: Date.now() + SIGN_IDEMPOTENT_TTL_MS,
      });
      res.json(payload);
    } catch (e) {
      console.error('[api] sign-composition', e);
      res.status(500).json({ error: e.message || 'sign failed' });
    }
  });

  /**
   * Quick note from the timeline FAB.
   *   POST /api/v1/quick-note
   *   body: { patientId, text, who?, label? }
   * Always appends to the local session store so the timeline updates
   * instantly. If Medplum is connected, also creates a tiny final
   * Composition (type=quick-note) and a Provenance for the author.
   */
  router.post('/quick-note', async (req, res) => {
    try {
      const { patientId, text, who, label, displayName, mrn } = req.body || {};
      if (!patientId) return res.status(400).json({ error: 'patientId required' });
      const note = String(text || '').trim();
      if (!note) return res.status(400).json({ error: 'text required' });
      const author =
        (who && String(who).trim()) ||
        getAttendingPractitioner(patientId)?.displayName ||
        'Clinician';
      const now = new Date().toISOString();

      // Run structured extraction on the note text so vitals / meds /
      // symptoms / plan items mentioned in a quick note show up on those
      // tabs instead of being trapped inside a free-text blob.
      // Mirrors the round flow — a quick note is effectively a "mini round"
      // with the same fact fan-out. Falls back gracefully (extraction
      // simply omitted) if the LLM is unavailable.
      let extraction = null;
      try {
        const { redacted } = redactForLlm(note, { displayName, mrn });
        extraction = await extractClinicalStructured(redacted, { now });
        mergeHeuristicVitals(extraction, redacted);
        snapMedicationsInExtraction(extraction);
      } catch (e) {
        if (e?.code !== 'NOT_CONFIGURED') {
          console.warn('[api] quick-note extract skipped:', e.message);
        }
      }

      let compositionId = null;
      let source = 'session';
      let fhirCreated = null;
      const medplum = getMedplum();
      if (medplum) {
        try {
          const c = await medplum.createResource({
            resourceType: 'Composition',
            status: 'final',
            type: { text: label || 'Quick note' },
            subject: { reference: `Patient/${patientId}` },
            date: now,
            author: [{ display: author }],
            title: label || 'Quick note',
            section: [{ title: 'Note', text: { status: 'generated', div: `<div>${escapeHtml(note)}</div>` } }],
          });
          compositionId = c.id;
          source = 'medplum';
          await logAiSuggestionAudit({ patientId, action: 'quick-note', detail: compositionId });
          // Fan extracted facts into Medplum the same way sign-composition does.
          if (extraction) {
            try {
              const writeRes = await writeExtractionToMedplum(medplum, {
                extraction, patientId, compositionId, when: now,
              });
              fhirCreated = writeRes?.created || null;
            } catch (e) {
              console.warn('[api] quick-note fact fan-out skipped:', e.message);
            }
          }
        } catch (e) {
          console.warn('[api] quick-note medplum fallback', e.message);
        }
      }
      // Local fallback id when Medplum write failed — matches the
      // sign-composition convention so the dedupe path is consistent.
      if (!compositionId) compositionId = `local-${Date.now()}-${patientId}`;

      // The note row carries the structured chips + detail strip so the
      // user sees "2 vitals · 1 med" inline and can expand to see them,
      // exactly like a signed round.
      const chips = extraction
        ? buildChipsFromExtraction(extraction, now)
        : [];
      if (chips.length === 0) {
        chips.push({ label: 'Quick note', icon: 'sticky-note', variant: 'neutral' });
      }
      const rec = {
        id: crypto.randomUUID(),
        kind: 'note',
        at: now,
        patientId,
        compositionId,
        fhirResourceType: 'Composition',
        fhirId: compositionId,
        author,
        label: label || 'Quick note',
        title: note.split(/[.\n]/)[0].slice(0, 80),
        text: note,
        state: 'verified',
        chips,
        details: extraction ? buildDetailsFromExtraction(extraction, now) : null,
        meta: { text: `${author} · ${new Date(now).toTimeString().slice(0, 5)}`, avatar: initialsFor(author) },
      };

      // Per-fact mirror records — same path the rounds flow uses, so the
      // Meds / Vitals / Symptoms / Plan filter tabs include items captured
      // in quick notes too.
      const factRecords = extraction
        ? extractionToRecords({ patientId, compositionId, extraction, at: now })
        : [];
      if (fhirCreated) {
        const obsIds = [...(fhirCreated.observations || [])];
        const medIds = [...(fhirCreated.medications || [])];
        let cpActivity = 0;
        for (const fr of factRecords) {
          if ((fr.kind === 'observation' || fr.kind === 'symptom') && obsIds.length) {
            fr.observationId = obsIds.shift();
          } else if (fr.kind === 'medication' && medIds.length) {
            fr.medicationStatementId = medIds.shift();
          } else if (fr.kind === 'plan' && fhirCreated.carePlanId != null) {
            fr.carePlanId = fhirCreated.carePlanId;
            fr.carePlanActivityIndex = cpActivity++;
          }
        }
      }
      appendEvents(patientId, [rec, ...factRecords]);
      invalidateTimelineCache(patientId);

      res.json({
        ok: true,
        eventId: rec.id,
        compositionId,
        source,
        extracted: extraction ? {
          vitals: extraction.vitals?.length || 0,
          meds: extraction.medications?.length || 0,
          symptoms: extraction.symptoms?.length || 0,
          plan: extraction.plan?.length || 0,
        } : null,
        fhirCreated,
      });
    } catch (e) {
      console.error('[api] quick-note', e);
      res.status(500).json({ error: e.message || 'quick-note failed' });
    }
  });

  /**
   * POST /api/v1/record/log-administration
   *
   * Append a single nurse-administration event to the session store. This is
   * the explicit "we just gave this dose" path — distinct from voice/note
   * extractions where the LLM infers `medClass: 'administered'` from speech.
   *
   * Body:
   *   { patientId, prescriptionId?, name, dose?, route?, frequency?,
   *     administeredAtIso?, actor?, note? }
   *
   * The record is shaped exactly like a normal `kind: 'medication'` row so
   * the timeline / Meds tab / Upcoming dock all read it without special-
   * casing. `administrationOf` links it back to its parent Rx so the
   * Upcoming dock can compute "lastAdministered" without a name-match join
   * for prescriptions that have a known id.
   */
  router.post('/record/log-administration', (req, res) => {
    try {
      const {
        patientId,
        prescriptionId,
        name,
        dose,
        route,
        frequency,
        administeredAtIso,
        actor,
        note,
        condition,
      } = req.body || {};
      if (!patientId) return res.status(400).json({ error: 'patientId required' });
      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: 'name required' });
      }
      // Default the administration time to "now" so the bedside "we just
      // gave it" tap doesn't require the client to thread a clock through.
      // Validate any explicit ISO so we never persist a row whose `at` is
      // unparseable downstream (the trends/timeline sorters use Date.parse).
      let atIso = new Date().toISOString();
      if (administeredAtIso) {
        const d = new Date(administeredAtIso);
        if (!Number.isNaN(d.getTime())) atIso = d.toISOString();
      }

      // If the caller pointed at an existing Rx in the session store, copy
      // its identifying fields onto the admin row. This means the Meds tab
      // can render dose/route/frequency on the admin record without joining
      // back to its parent Rx every time. Falls back gracefully when the
      // prescriptionId doesn't match anything (free-text / unknown drugs).
      let parentRx = null;
      if (prescriptionId) {
        const records = readEvents(patientId);
        parentRx = records.find((r) =>
          r && r.kind === 'medication'
          && r.medClass === 'prescribed'
          && r.id === prescriptionId,
        ) || null;
      }

      const cleanedName = (parentRx?.name) || String(name).trim();
      const finalDose = dose || parentRx?.dose || null;
      const finalRoute = route || parentRx?.route || null;
      const finalFreq = frequency || parentRx?.frequency || null;
      const finalCond = condition || parentRx?.condition || null;
      const phrase = [cleanedName, finalDose, finalRoute].filter(Boolean).join(' · ');

      const id = crypto.randomUUID();
      const record = {
        id,
        kind: 'medication',
        medClass: 'administered',
        action: 'continue',
        administrationOf: prescriptionId || null,
        patientId,
        name: cleanedName,
        dose: finalDose,
        route: finalRoute,
        frequency: finalFreq,
        condition: finalCond,
        actor: actor || null,
        instruction: [finalDose, finalRoute, finalFreq].filter(Boolean).join(' · '),
        text: note ? `${phrase} — ${String(note).trim()}` : phrase,
        at: atIso,
        state: 'verified',
      };
      appendEvents(patientId, [record]);
      try { invalidateTimelineCache(patientId); } catch (_) {}

      res.json({ ok: true, id });
    } catch (e) {
      console.error('[api] log-administration', e);
      res.status(500).json({ error: e.message || 'log-administration failed' });
    }
  });

  /**
   * DELETE /api/v1/record/administration/:id
   *
   * Removes a single administration record from the session store. Backs
   * the "undo last admin" button on the bedside Meds tab. Match is
   * deliberately tight (kind === 'medication' AND medClass === 'administered'
   * AND id === :id) so an accidental call can't delete a prescription row.
   */
  router.delete('/record/administration/:id', (req, res) => {
    try {
      const { id } = req.params;
      const patientId = (req.query.patientId || req.body?.patientId || '').toString().trim();
      if (!patientId) return res.status(400).json({ error: 'patientId required (query or body)' });
      if (!id) return res.status(400).json({ error: 'id required' });
      const current = readEvents(patientId);
      const filtered = current.filter((r) =>
        !(r && r.kind === 'medication' && r.medClass === 'administered' && r.id === id),
      );
      if (filtered.length === current.length) {
        return res.status(404).json({ ok: false, error: 'administration record not found' });
      }
      writeEvents(patientId, filtered);
      try { invalidateTimelineCache(patientId); } catch (_) {}
      res.json({ ok: true, id, removed: current.length - filtered.length });
    } catch (e) {
      console.error('[api] delete-administration', e);
      res.status(500).json({ error: e.message || 'delete failed' });
    }
  });

  /**
   * Practitioner registry per patient — backs the attending picker in the
   * bedside workspace top bar. File-backed so it works offline.
   */
  router.get('/patient/:id/practitioners', (req, res) => {
    try {
      const reg = readPractitioners(req.params.id);
      const attending = reg.list.find((p) => p.id === reg.attendingId) || reg.list[0] || null;
      res.json({ patientId: req.params.id, attending, attendingId: reg.attendingId, list: reg.list });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.put('/patient/:id/practitioners', (req, res) => {
    try {
      const reg = upsertPractitioner(req.params.id, req.body || {});
      const attending = reg.list.find((p) => p.id === reg.attendingId) || reg.list[0] || null;
      res.json({ patientId: req.params.id, attending, attendingId: reg.attendingId, list: reg.list });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /**
   * Bed-centric enrolment.
   *
   * The bedside tablet is anchored to a *bed*. These routes let the operator
   * admit a patient to a bed, look up the current binding, list beds, and
   * (after the patient session ends) clear the bed for the next admit.
   *
   * The patient's clinical record itself is created/located by the bed
   * module — see `server/bed-management.mjs`. This is *separate* from
   * /patient/:id/discharge, which writes the Discharge summary Composition.
   * Typical end-of-stay sequence:
   *   1. POST /api/v1/patient/:id/discharge   — sign discharge note.
   *   2. POST /api/v1/beds/:bedId/release      — clear the bed for the next admit.
   */
  router.get('/beds', (req, res) => {
    try {
      res.json({ beds: listBeds() });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/beds/:bedId', (req, res) => {
    try {
      const bed = readBed(req.params.bedId);
      if (!bed) return res.status(404).json({ error: 'bed not found', bedId: req.params.bedId });
      res.json(bed);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /**
   * Ensure a Medplum Patient exists for a given id or displayName.
   *
   * Why this exists: the root launcher has a free-text "demo patient" input
   * that historically just dumped the typed value into ?patient=… on every
   * surface. If Medplum was connected, that produced phantom patients —
   * downstream Composition writes succeeded with a dangling
   * `subject: Patient/<typed-text>` reference, but per-fact searches
   * (Observation?subject=Patient/<typed-text>) returned nothing because
   * the subject couldn't be resolved. End result: timeline tabs read zero
   * meds/symptoms/vitals even after a successful sign.
   *
   * This endpoint resolves the input to a real Medplum Patient.id (creating
   * one if needed) and returns the canonical id the caller should use from
   * that point on. Demo sentinels (pat-demo, ramesh-kumar-sharma) bypass —
   * those run on bundled mock data and don't need a Medplum-side patient.
   *
   * Body: { id?: string, displayName?: string, mrn?: string }
   * Returns: { patientId: string, displayName?: string, source: 'medplum'|'demo'|'local' }
   */
  const DEMO_PATIENT_IDS = new Set(['ramesh-kumar-sharma', 'pat-demo']);
  router.post('/patient/ensure', async (req, res) => {
    try {
      const id = (req.body?.id || '').toString().trim();
      const displayName = (req.body?.displayName || '').toString().trim();
      const mrn = (req.body?.mrn || '').toString().trim();
      if (!id && !displayName && !mrn) {
        return res.status(400).json({ error: 'id, displayName or mrn required' });
      }
      // Demo sentinels — never touch Medplum, the timeline reads bundled
      // seed data for these.
      if (id && DEMO_PATIENT_IDS.has(id)) {
        return res.json({ patientId: id, source: 'demo' });
      }
      // If this id matches a bed registry entry that already has a Medplum
      // UUID, return that without re-querying Medplum — keeps the launcher
      // fast across reloads.
      if (id) {
        const bed = bedForPatient(id);
        if (bed?.medplum?.patientId) {
          return res.json({
            patientId: bed.medplum.patientId,
            displayName: bed.patient?.displayName || displayName || null,
            source: 'medplum',
          });
        }
      }
      const medplum = getMedplum();
      if (!medplum) {
        // Local-only fallback: caller continues using the typed id; downstream
        // FHIR writes will land in the disk retry queue.
        return res.json({ patientId: id || mrn || displayName, source: 'local' });
      }
      // 1. Try Medplum first by id (UUID-shape match), then by MRN, then by
      //    name. If nothing found, create.
      let patient = null;
      // Treat id as a Medplum id only if it has UUID-ish length/shape;
      // typed slugs like "Bhaskar" are NOT valid Medplum ids.
      if (id && /^[A-Za-z0-9-]{16,}$/.test(id)) {
        try { patient = await medplum.readResource('Patient', id); } catch (_) {}
      }
      if (!patient && mrn) {
        try {
          patient = await medplum.searchOne(
            'Patient',
            `identifier=https://healther.io/mrn|${encodeURIComponent(mrn)}`,
          );
        } catch (_) {}
      }
      if (!patient && displayName) {
        try {
          patient = await medplum.searchOne(
            'Patient',
            `name=${encodeURIComponent(displayName)}`,
          );
        } catch (_) {}
      }
      if (!patient) {
        patient = await findOrCreatePatient(medplum, {
          displayName: displayName || id || null,
          mrn: mrn || null,
        });
      }
      if (!patient?.id) {
        return res.status(502).json({ error: 'medplum returned no patient id' });
      }
      // Bust any negative cache so the next /context call goes through to
      // Medplum and finds the freshly-created Patient.
      try { invalidatePatientNegativeCache && invalidatePatientNegativeCache(patient.id); } catch (_) {}
      res.json({
        patientId: patient.id,
        displayName: patient.name?.[0]?.text || patient.name?.[0]?.given?.join(' ') || displayName || null,
        source: 'medplum',
      });
    } catch (e) {
      console.error('[api] patient/ensure', e);
      res.status(500).json({ error: e.message || 'ensure failed' });
    }
  });

  /**
   * Visibility into the disk-backed Medplum retry queue.
   *
   * `medplum-pending.jsonl` accumulates Observations / MedicationStatements
   * / CarePlans whose original `createResource` call was rejected (most
   * commonly because the patient subject reference doesn't resolve). The
   * background replayer drains this queue every 30 s; this endpoint lets
   * the admin panel (and a curious operator) see what's stuck.
   */
  router.get('/usage/medplum-pending', (req, res) => {
    try {
      const depth = getMedplumQueueDepth();
      const entries = readMedplumPending(50);
      res.json({ depth, entries });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /** Trigger a manual replay pass — handy after fixing a Medplum-side issue. */
  router.post('/medplum/replay-now', async (req, res) => {
    try {
      const summary = await replayMedplumOnce(getMedplum());
      res.json({ ok: true, ...summary });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/beds/:bedId/admit', async (req, res) => {
    try {
      const payload = { ...(req.body || {}), bedId: req.params.bedId };
      if (!payload.displayName && !payload.mrn) {
        return res.status(400).json({ error: 'either displayName or mrn is required' });
      }
      // Pull consent off the payload BEFORE admit so we can split the call:
      // the bed module doesn't know about consent, the consent module needs
      // the patientId admit returns. Required by default; bypass with
      // IPD_REQUIRE_CONSENT=0 for dev only.
      const consentInput = (payload.consent && typeof payload.consent === 'object')
        ? payload.consent : null;
      const consentRequiredForAdmit = process.env.IPD_REQUIRE_CONSENT !== '0';
      if (consentRequiredForAdmit && (!consentInput || !consentInput.granted)) {
        return res.status(400).json({
          error: 'consent_required',
          reason: 'no_consent_on_admit',
          hint: 'Tick the recording-consent checkbox before admitting.',
        });
      }
      delete payload.consent;
      const entry = await admitPatientToBed(payload);
      // If the bed module created/found a Medplum Patient, drop any prior
      // "Patient not found" negative cache entry so the next /context call
      // resolves cleanly instead of waiting out the TTL.
      if (entry?.medplum?.patientId) {
        try { invalidatePatientNegativeCache(entry.medplum.patientId); } catch (_) {}
        try { invalidatePatientNegativeCache(entry.patientId); } catch (_) {}
      }
      try {
        await logAiSuggestionAudit({
          patientId: entry.patientId,
          action: 'bed-admit',
          detail: JSON.stringify({
            bedId: entry.bedId,
            mrn: entry.patient?.mrn || null,
            displayName: entry.patient?.displayName || null,
            medplum: entry.medplum || null,
          }).slice(0, 1500),
        });
      } catch (_) {}

      // Persist consent linked to the patientId we just minted.
      let consent = null;
      if (consentInput) {
        try {
          consent = await recordConsent({
            patientId: entry.patientId,
            bedId: entry.bedId,
            medplumPatientId: entry.medplum?.patientId || null,
            granted: !!consentInput.granted,
            grantedBy: consentInput.grantedBy || 'patient',
            grantorName: consentInput.grantorName || entry.patient?.displayName || null,
            language: consentInput.language || 'mixed',
            witnessedBy: consentInput.witnessedBy || null,
            consentVersion: consentInput.consentVersion || 'pilot-1.8-draft',
            notes: consentInput.notes || null,
          });
          await logAiSuggestionAudit({
            patientId: entry.patientId,
            action: 'consent-record',
            detail: JSON.stringify({
              status: consent.status,
              grantedBy: consent.grantedBy,
              language: consent.language,
              consentVersion: consent.consentVersion,
              medplumConsentId: consent.medplumConsentId || null,
            }).slice(0, 1500),
          });
        } catch (e) {
          console.warn('[api] consent capture on admit failed:', e.message);
        }
      }

      res.json({ ok: true, bed: entry, consent });
    } catch (e) {
      console.error('[api] bed admit', e);
      res.status(500).json({ error: e.message || 'admit failed' });
    }
  });

  router.post('/beds/:bedId/release', async (req, res) => {
    try {
      const before = readBed(req.params.bedId);
      const after = dischargeBed(req.params.bedId);
      if (!after) return res.status(404).json({ error: 'bed not found', bedId: req.params.bedId });
      try {
        if (before?.patientId) {
          await logAiSuggestionAudit({
            patientId: before.patientId,
            action: 'bed-release',
            detail: JSON.stringify({ bedId: before.bedId }).slice(0, 1500),
          });
          // Bed-release wipes the *consent* file so the next patient on this
          // bed cannot accidentally inherit the previous patient's consent.
          // The Medplum Consent resource is left intact for audit; only the
          // local cache entry is removed.
          try { clearConsent(before.patientId); } catch (_) {}
        }
      } catch (_) {}
      res.json({ ok: true, bed: after });
    } catch (e) {
      console.error('[api] bed release', e);
      res.status(500).json({ error: e.message || 'release failed' });
    }
  });

  /**
   * Consent endpoints (Phase 2 of healther-1.8).
   *
   * GET  /patient/:id/consent          → current consent decision
   * POST /patient/:id/consent          → record/replace consent
   * POST /patient/:id/consent/revoke   → revoke an existing consent
   * GET  /patient/:id/consent-pdf      → printable English+Hindi PDF
   *
   * The consent gate itself lives on /record/sign-composition (mounted
   * via consentRequired middleware below).
   */
  /**
   * Phase 6 of healther-1.8 — on-call escalation lookup.
   *
   * GET /api/v1/oncall — returns { name, phone } for the current on-call
   * clinician based on env vars. Phone is digits-only (international
   * format without the +) so the bedside lock-screen WhatsApp link
   * works directly via wa.me/<digits>.
   *
   * If the env vars aren't set we return 200 with `phone: null` so the
   * client can degrade gracefully (the lock-screen tile shows a helpful
   * "ask IT to set this up" alert instead of a broken link).
   *
   * No PHI on this endpoint, so it's intentionally on the public side
   * of the auth wall — but we still keep it under /api/v1 to keep the
   * monitoring surface tidy. (Auth is enforced everywhere except the
   * paths in auth.mjs's PUBLIC_PATH_PATTERNS; we leave this gated by
   * the wall when the wall is on, since the lock-screen fetches it
   * before login is shown.) The lock-screen sends credentials:omit
   * so this works either way.
   */
  router.get('/oncall', (_req, res) => {
    const phone = (process.env.OPS_ONCALL_PHONE || '').replace(/[^0-9]/g, '') || null;
    const name = (process.env.OPS_ONCALL_NAME || '').trim() || null;
    res.json({ name, phone });
  });

  router.get('/patient/:id/consent', (req, res) => {
    const decision = checkConsent(req.params.id);
    const record = readConsent(req.params.id);
    res.json({
      ok: decision.ok,
      decision,
      record: record ? {
        // Trim any internal-only fields before returning to the client.
        status: record.status,
        granted: record.granted,
        grantedBy: record.grantedBy,
        grantorName: record.grantorName,
        language: record.language,
        witnessedBy: record.witnessedBy,
        consentVersion: record.consentVersion,
        capturedAt: record.capturedAt,
        revokedAt: record.revokedAt,
      } : null,
    });
  });

  router.post('/patient/:id/consent', async (req, res) => {
    try {
      const body = req.body || {};
      const bed = bedForPatient(req.params.id);
      const record = await recordConsent({
        patientId: req.params.id,
        bedId: bed?.bedId || null,
        medplumPatientId: bed?.medplum?.patientId || null,
        granted: !!body.granted,
        grantedBy: body.grantedBy || 'patient',
        grantorName: body.grantorName || bed?.patient?.displayName || null,
        language: body.language || 'mixed',
        witnessedBy: body.witnessedBy || null,
        consentVersion: body.consentVersion || 'pilot-1.8-draft',
        notes: body.notes || null,
      });
      try {
        await logAiSuggestionAudit({
          patientId: req.params.id,
          action: 'consent-record',
          detail: JSON.stringify({
            status: record.status,
            grantedBy: record.grantedBy,
          }).slice(0, 1500),
        });
      } catch (_) {}
      res.json({ ok: true, record });
    } catch (e) {
      console.error('[api] consent record', e);
      res.status(500).json({ error: e.message || 'consent failed' });
    }
  });

  router.post('/patient/:id/consent/revoke', async (req, res) => {
    try {
      const body = req.body || {};
      const updated = await revokeConsent(req.params.id, {
        reason: body.reason,
        by: body.by,
      });
      if (!updated) {
        return res.status(404).json({ error: 'no_consent_on_file', patientId: req.params.id });
      }
      try {
        await logAiSuggestionAudit({
          patientId: req.params.id,
          action: 'consent-revoke',
          detail: JSON.stringify({
            reason: body.reason || null,
            by: body.by || null,
          }).slice(0, 1500),
        });
      } catch (_) {}
      res.json({ ok: true, record: updated });
    } catch (e) {
      console.error('[api] consent revoke', e);
      res.status(500).json({ error: e.message || 'revoke failed' });
    }
  });

  router.get('/patient/:id/consent-pdf', async (req, res) => {
    try {
      const bed = bedForPatient(req.params.id);
      const record = readConsent(req.params.id);
      const buffer = await renderConsentPdf({
        patient: {
          id: req.params.id,
          displayName: bed?.patient?.displayName || record?.grantorName || req.params.id,
          mrn: bed?.patient?.mrn || null,
          ageYears: bed?.patient?.ageYears || null,
          sex: bed?.patient?.sex || null,
          ward: bed?.ward || null,
          bedLabel: bed?.bedLabel || null,
        },
        consent: record,
        generatedAt: new Date().toISOString(),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="consent-${req.params.id}.pdf"`,
      );
      res.send(buffer);
    } catch (e) {
      console.error('[api] consent pdf', e);
      res.status(500).json({ error: e.message || 'pdf failed' });
    }
  });

  router.get('/patient/:id/bed', (req, res) => {
    const bed = bedForPatient(req.params.id);
    if (!bed) return res.status(404).json({ error: 'patient is not bound to any bed' });
    res.json(bed);
  });

  /**
   * End the current bedside session for a patient.
   * - Writes a Discharge summary Composition (status=final) to Medplum.
   * - Flips the active Encounter status to 'finished' (best-effort).
   * - Mirrors the discharge into the local session store as a 'composition' kind
   *   row of category 'rounds' (so the timeline shows the bookend).
   * - Logs an AuditEvent.
   * - Optionally clears the local session JSON cache (clearLocal=true).
   *
   * The portal/shell UX uses the response to decide whether to redirect away.
   */
  router.post('/patient/:id/discharge', async (req, res) => {
    try {
      const patientId = req.params.id;
      const {
        practitionerDisplay,
        summary,
        disposition,
        clearLocal,
      } = req.body || {};

      const medplum = getMedplum();
      const now = new Date().toISOString();
      const author = practitionerDisplay || 'Clinician';
      const summaryStats = patientSummary(patientId);
      const counts = summaryStats?.counts || {};
      const dischargeBody =
        (typeof summary === 'string' && summary.trim())
          ? summary.trim()
          : `Patient session ended. ${counts.rounds || 0} rounds, ${counts.notes || 0} notes, ${counts.uploads || 0} uploads, ${counts.vitals || 0} vital readings during this stay.`;

      let compositionId = null;
      let encounterUpdated = false;
      let provenanceId = null;
      let source = 'local';
      const fhirFailures = [];

      if (medplum) {
        // 1. Write the discharge Composition.
        try {
          const created = await medplum.createResource({
            resourceType: 'Composition',
            status: 'final',
            type: { text: 'Discharge summary' },
            subject: { reference: `Patient/${patientId}` },
            date: now,
            title: `Discharge summary · ${author}`,
            author: [{ display: author }],
            section: [
              {
                title: 'Discharge note',
                text: {
                  status: 'generated',
                  div: `<div xmlns="http://www.w3.org/1999/xhtml"><pre>${escapeHtml(dischargeBody)}</pre></div>`,
                },
              },
              ...(disposition ? [{ title: 'Disposition', text: {
                status: 'generated',
                div: `<div xmlns="http://www.w3.org/1999/xhtml">${escapeHtml(disposition)}</div>`,
              } }] : []),
            ],
          });
          compositionId = created.id;
          source = 'medplum';
        } catch (e) {
          fhirFailures.push({ kind: 'composition', message: e.message });
        }

        // 2. Find this patient's open Encounter and flip it to 'finished'.
        try {
          const bundle = await medplum.search('Encounter', `subject=Patient/${patientId}&status:not=finished&_count=1`);
          const enc = bundle?.entry?.[0]?.resource;
          if (enc) {
            const ended = {
              ...enc,
              status: 'finished',
              period: { ...(enc.period || {}), end: now },
            };
            await medplum.updateResource(ended);
            encounterUpdated = true;
          }
        } catch (e) {
          fhirFailures.push({ kind: 'encounter', message: e.message });
        }

        // 3. Provenance for the discharge signature.
        if (compositionId) {
          try {
            const prov = await medplum.createResource({
              resourceType: 'Provenance',
              recorded: now,
              target: [{ reference: `Composition/${compositionId}` }],
              agent: [{
                type: { text: 'Authorizer' },
                who: { display: author },
              }],
            });
            provenanceId = prov.id;
          } catch (e) {
            fhirFailures.push({ kind: 'provenance', message: e.message });
          }
        }
      }

      // 4. Mirror the discharge into the local session store so the timeline
      //    and Daily Summary still see the bookend even with Medplum offline.
      if (!compositionId) compositionId = `local-${crypto.randomUUID()}`;
      const rec = {
        id: crypto.randomUUID(),
        kind: 'composition',
        category: 'rounds',
        at: now,
        patientId,
        compositionId,
        provenanceId,
        typeLabel: 'Discharge summary',
        typeIcon: 'log-out',
        title: 'Patient discharged',
        summary: dischargeBody,
        state: 'verified',
        chips: [{ label: 'Discharge', icon: 'log-out', variant: 'verified' }],
        meta: {
          text: `${author} · ${new Date(now).toTimeString().slice(0, 5)}`,
          avatar: initialsFor(author),
          avatarBg: 'var(--verified-bg)',
          avatarColor: 'var(--verified-text)',
        },
      };
      appendEvents(patientId, [rec]);
      invalidateTimelineCache(patientId);

      await logAiSuggestionAudit({
        patientId,
        action: 'discharge',
        detail: JSON.stringify({ compositionId, provenanceId, encounterUpdated }).slice(0, 1500),
      });

      // 5. Optionally clear the local cache for the patient. We do NOT clear by
      //    default because the user may want the timeline to remain readable
      //    after discharge; the bedside shell calls this with clearLocal=false.
      if (clearLocal) clearEvents(patientId);

      res.json({
        ok: true,
        patientId,
        compositionId,
        provenanceId,
        encounterUpdated,
        source,
        fhirFailures,
        summary: dischargeBody,
        endedAt: now,
      });
    } catch (e) {
      console.error('[api] discharge', e);
      res.status(500).json({ error: e.message || 'discharge failed' });
    }
  });

  /**
   * Phase 5 of healther-1.8 — discharge PDF.
   *
   * GET /patient/:id/discharge-pdf
   *
   * Returns a printable A4 discharge summary using the latest discharge
   * note recorded for the patient (kind=composition typeLabel='Discharge
   * summary'). Falls back to the latest signed composition if no explicit
   * discharge note is present, so a clinician can hit Print before the
   * formal discharge step.
   *
   * Optional body fields (POST variant) allow passing a structured
   * `summary` object for richer PDFs (medications-at-discharge,
   * follow-up, etc.) without requiring the discharge to be signed first.
   */
  function buildDischargeSummaryFromEvents(patientId) {
    const events = readEvents(patientId);
    // Find the most recent discharge composition first.
    const discharge = [...events]
      .reverse()
      .find((e) => e.kind === 'composition' && /discharge/i.test(e.typeLabel || ''));
    // Distill medications: every "medication" event with action !== 'stop'
    // and the latest action per drug name.
    const medsByName = new Map();
    for (const e of events) {
      if (e.kind !== 'medication') continue;
      const name = (e.normalized?.name || e.title || '').trim();
      if (!name) continue;
      medsByName.set(name.toLowerCase(), e);
    }
    const medicationsAtDischarge = [...medsByName.values()]
      .filter((e) => (e.normalized?.action || 'continue') !== 'stop')
      .map((e) => ({
        name: e.normalized?.name || e.title,
        dose: e.normalized?.dose || null,
        frequency: e.normalized?.frequency || null,
        durationDays: null,
        notes: e.normalized?.condition ? `For ${e.normalized.condition}` : null,
      }));
    // Diagnoses: pull the bed entry's primaryCondition + any discharge
    // composition's free-text first paragraph.
    const bed = bedForPatient(patientId);
    const diagnoses = [];
    if (bed?.patient?.primaryCondition) diagnoses.push({ text: bed.patient.primaryCondition });
    return {
      admissionDate: bed?.admittedAt || null,
      dischargeDate: discharge?.at || new Date().toISOString(),
      diagnoses,
      courseSummary: discharge?.summary || '—',
      medicationsAtDischarge,
      followUp: [],
      diet: null,
      activity: null,
      woundCare: null,
      redFlags: null,
    };
  }

  router.get('/patient/:id/discharge-pdf', async (req, res) => {
    try {
      const patientId = req.params.id;
      const bed = bedForPatient(patientId);
      const summary = buildDischargeSummaryFromEvents(patientId);
      const buffer = await renderDischargePdf({
        patient: {
          id: patientId,
          displayName: bed?.patient?.displayName || patientId,
          mrn: bed?.patient?.mrn || null,
          ageYears: bed?.patient?.ageYears || null,
          sex: bed?.patient?.sex || null,
          bedLabel: bed?.bedLabel || null,
          ward: bed?.ward || null,
          hospitalName: process.env.HOSPITAL_NAME || null,
        },
        summary,
        signedBy: { name: req.query.signedBy || null },
        generatedAt: new Date().toISOString(),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="discharge-${patientId}.pdf"`);
      res.send(buffer);
    } catch (e) {
      console.error('[api] discharge-pdf', e);
      res.status(500).json({ error: e.message || 'pdf failed' });
    }
  });

  /**
   * POST variant: caller passes the structured `summary` directly (e.g.
   * the Daily Summary screen builds it from the on-screen draft so the
   * clinician sees exactly what will print without first signing).
   */
  router.post('/patient/:id/discharge-pdf', async (req, res) => {
    try {
      const patientId = req.params.id;
      const bed = bedForPatient(patientId);
      const fallback = buildDischargeSummaryFromEvents(patientId);
      const summary = { ...fallback, ...(req.body?.summary || {}) };
      const buffer = await renderDischargePdf({
        patient: {
          id: patientId,
          displayName: bed?.patient?.displayName || patientId,
          mrn: bed?.patient?.mrn || null,
          ageYears: bed?.patient?.ageYears || null,
          sex: bed?.patient?.sex || null,
          bedLabel: bed?.bedLabel || null,
          ward: bed?.ward || null,
          hospitalName: req.body?.hospitalName || process.env.HOSPITAL_NAME || null,
        },
        summary,
        signedBy: req.body?.signedBy || null,
        generatedAt: new Date().toISOString(),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="discharge-${patientId}.pdf"`);
      res.send(buffer);
    } catch (e) {
      console.error('[api] discharge-pdf POST', e);
      res.status(500).json({ error: e.message || 'pdf failed' });
    }
  });

  /** optional: log only */
  router.post('/ai/audit-suggestion', express.json(), async (req, res) => {
    try {
      const { patientId, encounterId, detail } = req.body || {};
      if (!patientId) return res.status(400).json({ error: 'patientId required' });
      const r = await logAiSuggestionAudit({ patientId, encounterId, action: 'manual', detail });
      res.json(r);
    } catch (e) {
      console.error('[api] audit', e);
      res.status(500).json({ error: e.message });
    }
  });

  // Centralized error handler — catches Multer rejections (file too large,
  // unsupported mime) so the client gets clean JSON + a sensible status
  // code instead of an HTML stack trace. Any non-Multer errors fall
  // through to Express's default 500 handler.
  router.use((err, req, res, next) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'File too large. Server limit is 30 MB per upload.',
        code: 'LIMIT_FILE_SIZE',
      });
    }
    if (err.code === 'UNSUPPORTED_MEDIA_TYPE') {
      return res.status(415).json({
        error: err.message || 'Unsupported file type.',
        code: 'UNSUPPORTED_MEDIA_TYPE',
      });
    }
    if (err.code && String(err.code).startsWith('LIMIT_')) {
      return res.status(400).json({ error: err.message || 'Upload error', code: err.code });
    }
    return next(err);
  });

  mountAdmitVoiceRoutes(router);

  return router;
}

/**
 * Apply clinical-dictionary fuzzy-snap to every medication item in an extraction
 * payload. Mutates in place. Only acts on items shaped like the v2 medication
 * schema; ignores anything else.
 */
function snapMedicationsInExtraction(extraction) {
  if (!extraction || !Array.isArray(extraction.medications)) return;
  for (const m of extraction.medications) {
    if (!m || typeof m !== 'object') continue;
    if (m.name) m.name = snapDrugName(m.name);
    if (m.text) m.text = snapPhraseDrugs(m.text);
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function initialsFor(name) {
  return String(name || 'CL')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('') || 'CL';
}

/**
 * Summary chips for a round Composition. Each chip carries a `category` field
 * so the front-end can pair it with `event.details[category]` and slide the
 * specific items down inline when tapped.
 */
/**
 * Drift threshold (ms) between a fact's `effectiveAt` and the round's signing
 * time, beyond which we consider the fact "retroactively logged" and pull it
 * out of the Composition row's chips/details — it's surfaced separately at
 * its historical timestamp on the timeline. Keep in sync with
 * `RETRO_THRESHOLD_MS` in `session-store.mjs` and `medplum-timeline.mjs`.
 */
const RETRO_THRESHOLD_MS = 5 * 60 * 1000;

function isRetroactive(item, signedAtIso) {
  if (!item || !item.effectiveAt || !signedAtIso) return false;
  const factMs = Date.parse(item.effectiveAt);
  const signMs = Date.parse(signedAtIso);
  if (!Number.isFinite(factMs) || !Number.isFinite(signMs)) return false;
  return Math.abs(factMs - signMs) >= RETRO_THRESHOLD_MS;
}

/**
 * Look across the extraction's facts for the earliest non-future
 * effectiveAt timestamp. Used as a fallback when the OCR text didn't
 * carry an explicit "Date: …" line but the LLM still managed to stamp
 * historical effectiveAts on individual meds/vitals/symptoms (e.g. it
 * understood the prescription's directives as past prescriptions).
 *
 * The bedside timeline anchors the *parent* Composition row at this
 * date so it slides together with its facts in 'When it happened'
 * sort, instead of staying at "now" while its facts move into the
 * Earlier-history band — which would scatter a single clinical event
 * across two day-bands.
 *
 * Returns null when nothing is meaningfully old (everything within
 * the retro-threshold of now), so we keep falling back to "now" in
 * the routine same-day-round case.
 */
function inferDocDateFromExtraction(extraction) {
  if (!extraction || typeof extraction !== 'object') return null;
  const buckets = ['vitals', 'symptoms', 'medications', 'plan'];
  const stamps = [];
  for (const bucket of buckets) {
    const arr = extraction[bucket];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      const ts = item && item.effectiveAt ? Date.parse(item.effectiveAt) : NaN;
      if (Number.isFinite(ts)) stamps.push(ts);
    }
  }
  if (!stamps.length) return null;
  const earliest = Math.min(...stamps);
  if (!Number.isFinite(earliest)) return null;
  // Only override "now" when the earliest fact is materially in the
  // past — otherwise we'd shove same-day rounds into the past for no
  // reason just because the LLM stamped a precise effectiveAt.
  if ((Date.now() - earliest) < RETRO_THRESHOLD_MS) return null;
  return new Date(earliest).toISOString();
}

function buildChipsFromExtraction(extraction, signedAtIso) {
  if (!extraction || typeof extraction !== 'object') return [];
  const out = [];
  const live = (k) => (Array.isArray(extraction[k]) ? extraction[k].filter((it) => !isRetroactive(it, signedAtIso)) : []);
  const retro = (k) => (Array.isArray(extraction[k]) ? extraction[k].filter((it) => isRetroactive(it, signedAtIso)) : []);
  const v = live('vitals');
  if (v.length) out.push({
    label: `${v.length} vital${v.length === 1 ? '' : 's'}`,
    icon: 'gauge', variant: 'verified', category: 'vitals',
  });
  const m = live('medications');
  if (m.length) out.push({
    label: `${m.length} med${m.length === 1 ? '' : 's'}`,
    icon: 'pill', variant: 'warning', category: 'meds',
  });
  const s = live('symptoms');
  if (s.length) out.push({
    label: `${s.length} symptom${s.length === 1 ? '' : 's'}`,
    icon: 'thermometer', variant: 'neutral', category: 'symptoms',
  });
  const p = live('plan');
  if (p.length) out.push({
    label: `${p.length} plan item${p.length === 1 ? '' : 's'}`,
    icon: 'clipboard', variant: 'info', category: 'plan',
  });
  // Retroactive items surface as one chip per category (so the user can see
  // exactly *what* was earlier-dated — e.g. an uploaded prescription with
  // 3 meds dated last year shows "3 meds · earlier date" instead of an
  // opaque "3 retroactive"). The actual facts also appear as standalone
  // timeline rows at their historical timestamp; this chip is the round-row
  // breadcrumb that links you back to where they came from.
  const retroCounts = {
    vitals:      retro('vitals').length,
    medications: retro('medications').length,
    symptoms:    retro('symptoms').length,
    plan:        retro('plan').length,
  };
  const retroLabel = (k, n) => {
    if (k === 'vitals')      return `${n} vital${n === 1 ? '' : 's'} · earlier date`;
    if (k === 'medications') return `${n} med${n === 1 ? '' : 's'} · earlier date`;
    if (k === 'symptoms')    return `${n} symptom${n === 1 ? '' : 's'} · earlier date`;
    return `${n} plan item${n === 1 ? '' : 's'} · earlier date`;
  };
  const retroCategory = {
    vitals: 'vitals-retro', medications: 'meds-retro',
    symptoms: 'symptoms-retro', plan: 'plan-retro',
  };
  for (const k of ['vitals', 'medications', 'symptoms', 'plan']) {
    const n = retroCounts[k];
    if (!n) continue;
    out.push({
      label: retroLabel(k, n),
      icon: 'clock',
      variant: 'neutral',
      category: retroCategory[k],
      retroactive: true,
    });
  }
  return out;
}

/**
 * Build the per-category detail rows for a round so the timeline UI can
 * expand a chip and show the underlying items. Mirrors the Lucide icon
 * choices used by the per-row timeline events so the design language stays
 * consistent.
 */
function buildDetailsFromExtraction(extraction, signedAtIso) {
  if (!extraction || typeof extraction !== 'object') return null;
  // Live items: the OCR / transcript said this happened around signing time.
  // They fill the standard meds / vitals / symptoms / plan chips.
  const pickArr = (k) => (Array.isArray(extraction[k])
    ? extraction[k].filter((it) => !isRetroactive(it, signedAtIso))
    : []);
  // Retroactive items: the source mentions a far-earlier date (e.g. an
  // uploaded prescription written months ago). They get their own chips
  // (handled in buildChipsFromExtraction) and their own expansion buckets
  // here so the user can tap "3 meds · earlier date" and see what those
  // meds are, with the historical effective date attached.
  const pickRetro = (k) => (Array.isArray(extraction[k])
    ? extraction[k].filter((it) => isRetroactive(it, signedAtIso))
    : []);
  const fmtRetroDate = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const mapVital = (v) => {
    const sys = v?.value;
    const dia = v?.valueDiastolic;
    const unit = v?.unit || '';
    const label = v?.text
      || (v?.kind === 'bp' && sys != null && dia != null
        ? `BP ${sys}/${dia} ${unit}`.trim()
        : sys != null
          ? `${v?.kind || 'vital'}: ${sys} ${unit}`.trim()
          : (v?.kind || 'Vital'));
    return {
      icon: vitalIconForKind(v?.kind),
      label,
      variant: 'verified',
      structured: {
        kind: v?.kind || null,
        value: sys != null ? sys : null,
        valueDiastolic: dia != null ? dia : null,
        unit: unit || null,
      },
    };
  };
  const mapMed = (rawM) => {
    // Run through the same normaliser that the FHIR fan-out uses so the
    // detail strip always carries a class (prescribed / administered) and
    // an actor — even when the LLM left them null. Without this the Meds
    // tab cards never show the asymmetric prescribed-vs-administered
    // layout because every `medClass` was null in real-world data.
    const m = normalizeMedication(rawM);
    const cleanedName = cleanMedicationName(m?.name) || m?.name || 'Medication';
    // Prefer the natural phrase the speaker used (verb + drug + dose) when
    // present; fall back to a clean canonical phrase. Either way the drug
    // gets capitalised and route/freq tokens get uppercased.
    const natural = formatMedicationPhrase(m?.text);
    const canonical = medicationDisplayText({ ...m, name: cleanedName }) || cleanedName;
    const baseText = (natural && new RegExp(`\\b${cleanedName.split(/\s+/)[0].replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}`, 'i').test(natural))
      ? natural
      : canonical;
    const trigger = (m?.condition && String(m.condition).trim()) ? String(m.condition).trim() : '';
    const text = trigger ? `${baseText} · ${trigger}` : baseText;
    const action = (m?.action || 'continue').toLowerCase();
    const subParts = [];
    if (action !== 'continue') subParts.push(action);
    if (trigger) subParts.push('PRN');
    return {
      icon: medicationActionIcon(action),
      label: text,
      sub: subParts.length ? subParts.join(' · ') : null,
      variant: medicationActionVariant(action),
      // Structured fields for the per-fact row UI ("Drug · Dose · Route · Freq").
      // The Meds tab renders a small label/value table from these so the user
      // sees the AI's interpretation alongside the natural phrase. medClass
      // and actor drive the prescribed-vs-administered card asymmetry on the
      // timeline (prescribed → right, administered → left).
      structured: {
        name: cleanedName,
        dose: m?.dose || null,
        route: m?.route || null,
        frequency: m?.frequency || null,
        action,
        condition: trigger || null,
        medClass: m?.medClass || null,
        actor: m?.actor || null,
        when: m?.effectiveAt || null,
        natural: m?.text || null,
      },
    };
  };
  const mapSymptom = (s) => {
    const name = s?.text || s?.name || 'Symptom';
    const sev = Number(s?.severity);
    const variant = !Number.isFinite(sev) ? 'neutral'
      : sev >= 7 ? 'warning' : sev >= 4 ? 'neutral' : 'verified';
    return {
      icon: symptomIconForName(name),
      label: name,
      sub: Number.isFinite(sev) ? `Severity ${sev}/10` : null,
      variant,
      structured: {
        name: s?.name || name,
        severity: Number.isFinite(sev) ? sev : null,
        onset: s?.onset || null,
      },
    };
  };
  const mapPlan = (p) => {
    const text = p?.text || 'Plan item';
    const cat = String(p?.category || '').toLowerCase();
    const icon = /^(test|lab)$/.test(cat) ? 'microscope'
      : cat === 'imaging' ? 'scan-line'
      : cat === 'consult' ? 'user-round'
      : cat === 'discharge' ? 'log-out'
      : cat === 'med-change' ? 'pill'
      : cat === 'follow-up' ? 'calendar-clock'
      : 'clipboard';
    return {
      icon, label: text, sub: p?.dueIn || null, variant: 'info',
      structured: {
        text,
        dueIn: p?.dueIn || null,
        category: p?.category || null,
      },
    };
  };

  // For retroactive items, decorate the rendered row with the historical
  // date so the user can see when the fact actually happened (e.g. an
  // uploaded prescription dated months earlier than today's signing).
  const decorateRetro = (row, src) => {
    const when = fmtRetroDate(src?.effectiveAt);
    if (!when) return row;
    return {
      ...row,
      sub: row.sub ? `${row.sub} · ${when}` : when,
    };
  };

  const vitals = pickArr('vitals').map(mapVital);
  const meds = pickArr('medications').map(mapMed);
  const symptoms = pickArr('symptoms').map(mapSymptom);
  const plan = pickArr('plan').map(mapPlan);

  const vitalsRetro = pickRetro('vitals').map((v) => decorateRetro(mapVital(v), v));
  const medsRetro = pickRetro('medications').map((v) => decorateRetro(mapMed(v), v));
  const symptomsRetro = pickRetro('symptoms').map((v) => decorateRetro(mapSymptom(v), v));
  const planRetro = pickRetro('plan').map((v) => decorateRetro(mapPlan(v), v));

  const details = {};
  if (vitals.length) details.vitals = vitals;
  if (meds.length) details.meds = meds;
  if (symptoms.length) details.symptoms = symptoms;
  if (plan.length) details.plan = plan;
  if (vitalsRetro.length) details['vitals-retro'] = vitalsRetro;
  if (medsRetro.length) details['meds-retro'] = medsRetro;
  if (symptomsRetro.length) details['symptoms-retro'] = symptomsRetro;
  if (planRetro.length) details['plan-retro'] = planRetro;
  return Object.keys(details).length ? details : null;
}
