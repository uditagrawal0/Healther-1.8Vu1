/**
 * /api/v1/opd/encounters/:id/paper-rx/* — photo-of-paper prescription flow.
 *
 * Stage 1 — Capture: client posts a multipart photo
 * Stage 2 — Server OCR: GPT-4 vision extracts {findings, diagnosis, icd10,
 *   medications, investigations, followup, instructions}; falls back to a stub
 *   when OPENAI_API_KEY is unset. A `_testDraft` form field short-circuits the
 *   model call (used by smoke tests so we don't need a real photo).
 * Stage 3 — Storage:
 *   - photo → Media resource tagged `_healther.kind = 'paper-rx-photo'`
 *   - draft → Composition tagged `_healther.kind = 'paper-rx-draft'`,
 *             `_healther.ocr = 'gpt-4-vision'`
 *
 * Response:
 *   { ok:true, photoId, draftId, extracted:{…}, confidence:'low|mid|high' }
 *
 * NOTE: This module deliberately does NOT touch server/opd/prescription.mjs
 * (Agent 2's territory). The signing of the paper Rx reuses the existing
 * /encounters/:id/prescription/sign endpoint, which already accepts a `draft`
 * body — the frontend just passes the edited extracted draft through.
 */

import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import OpenAI from 'openai';
import {
  storeResource, getEncounter, writeAuditEvent,
} from './state-machine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, '..', '..', 'prototypes', 'data', 'uploads', 'opd');
fs.mkdirSync(UPLOADS, { recursive: true });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

const PAPER_RX_PROMPT = `Extract the prescription from this Indian handwritten medical paper.
Return strict JSON with this exact shape (no commentary, JSON only):
{
  "findings": string|null,
  "diagnosis": string|null,
  "icd10": string|null,
  "medications": [
    {"name": string, "dose": string|null, "frequency": string|null, "duration": string|null, "reason": string|null}
  ],
  "investigations": [string],
  "followup": string|null,
  "instructions": string|null,
  "_perField": {
    "diagnosis": "low|mid|high",
    "medications": ["low|mid|high", ...],
    "investigations": ["low|mid|high", ...]
  },
  "_overall": "low|mid|high"
}
Use Indian dosing notation like "1-0-1" (morning-noon-night) where appropriate. BD/TDS/SOS/OD are also fine. Preserve drug names exactly as written; if a token is unreadable, put "???" inside the name and mark that med's per-field confidence as "low".`;

async function gptVisionExtract(buffer, mimeType) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const client = new OpenAI({ apiKey: key });
  const dataUrl = `data:${mimeType || 'image/jpeg'};base64,${buffer.toString('base64')}`;
  const r = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: PAPER_RX_PROMPT },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    }],
    temperature: 0.1,
  });
  const raw = r.choices?.[0]?.message?.content || '{}';
  try { return JSON.parse(raw); } catch { return null; }
}

function stubExtract() {
  return {
    findings: '(OCR unavailable — set OPENAI_API_KEY)',
    diagnosis: null,
    icd10: null,
    medications: [],
    investigations: [],
    followup: null,
    instructions: null,
    _overall: 'low',
    _stub: true,
  };
}

function summarizeConfidence(draft) {
  if (draft && typeof draft._overall === 'string') return draft._overall;
  const meds = Array.isArray(draft?.medications) ? draft.medications : [];
  if (!meds.length) return 'low';
  const lowCount = meds.filter((m) => /\?\?\?/.test(String(m?.name || ''))).length;
  if (lowCount === 0) return 'high';
  if (lowCount / meds.length < 0.34) return 'mid';
  return 'low';
}

function parseTestDraft(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw)); } catch { return null; }
}

export function mountPaperRxRoutes(router) {
  router.post('/encounters/:id/paper-rx/upload', upload.single('photo'), async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      if (!req.file) return res.status(400).json({ error: 'photo multipart field required' });

      const filename = `paper-rx-${req.params.id}-${Date.now()}-${randomUUID().slice(0, 6)}.jpg`;
      const abs = path.join(UPLOADS, filename);
      fs.writeFileSync(abs, req.file.buffer);

      const media = await storeResource('Media', {
        resourceType: 'Media',
        status: 'completed',
        type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/media-type', code: 'image' }] },
        subject: enc.subject,
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        createdDateTime: new Date().toISOString(),
        content: {
          contentType: req.file.mimetype || 'image/jpeg',
          url: `/uploads/opd/${filename}`,
          size: req.file.size,
          title: 'Photographed paper prescription',
        },
        _healther: {
          kind: 'paper-rx-photo',
          encounterId: req.params.id,
          filename,
        },
      });

      // Test escape hatch: skip OCR if `_testDraft` is provided.
      const testDraft = parseTestDraft(req.body?._testDraft);
      let extracted;
      let usedSource;
      if (testDraft) {
        extracted = testDraft;
        usedSource = 'test-draft';
      } else {
        try {
          extracted = await gptVisionExtract(req.file.buffer, req.file.mimetype);
          usedSource = extracted ? 'gpt-4-vision' : 'stub';
        } catch (e) {
          await writeAuditEvent({
            encounterId: req.params.id,
            type: 'paper-rx-ocr-error',
            agent: 'gpt-4-vision',
            outcome: '4',
            outcomeDesc: e.message,
          });
          extracted = null;
          usedSource = 'stub';
        }
        if (!extracted) extracted = stubExtract();
      }

      const confidence = summarizeConfidence(extracted);

      const draft = await storeResource('Composition', {
        resourceType: 'Composition',
        status: 'preliminary',
        type: { coding: [{ system: 'http://healther.io/CodeSystem/composition-kind', code: 'paper-rx-draft' }] },
        subject: enc.subject,
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        date: new Date().toISOString(),
        title: 'Paper prescription — AI draft',
        _draft: extracted,
        _healther: {
          kind: 'paper-rx-draft',
          encounterId: req.params.id,
          ocr: 'gpt-4-vision',
          source: usedSource,
          photoId: media.id,
          confidence,
        },
      });

      await writeAuditEvent({
        encounterId: req.params.id,
        type: 'paper-rx-extracted',
        agent: usedSource,
        outcome: '0',
        outcomeDesc: `confidence=${confidence}`,
        entity: { reference: `Composition/${draft.id}` },
      });

      res.json({
        ok: true,
        photoId: media.id,
        draftId: draft.id,
        photoUrl: media.content?.url || null,
        extracted,
        confidence,
        source: usedSource,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/encounters/:id/paper-rx', (req, res) => {
    // Convenience GET for the review screen / refresh — returns the latest
    // photo + draft so the SPA can rehydrate without a re-upload.
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      // Lazy import to keep this module's surface small.
      // eslint-disable-next-line global-require
      import('./state-machine.mjs').then(({ listResourcesByEncounter }) => {
        const photos = (listResourcesByEncounter('Media', req.params.id) || [])
          .filter((m) => m._healther?.kind === 'paper-rx-photo');
        const drafts = (listResourcesByEncounter('Composition', req.params.id) || [])
          .filter((c) => c._healther?.kind === 'paper-rx-draft');
        const photo = photos[photos.length - 1] || null;
        const draft = drafts[drafts.length - 1] || null;
        res.json({
          ok: true,
          photo: photo ? { id: photo.id, url: photo.content?.url || null } : null,
          draft: draft ? { id: draft.id, extracted: draft._draft, confidence: draft._healther?.confidence || 'low' } : null,
        });
      }).catch((e) => res.status(500).json({ error: e.message }));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
