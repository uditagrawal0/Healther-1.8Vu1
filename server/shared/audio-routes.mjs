/**
 * /api/v1/shared/audio/* — chunked, idempotent audio upload pipeline used by
 * both OPD intake and consult capture (and ready for IPD adoption later).
 *
 * Endpoints:
 *   POST /audio/chunk             — multipart { sessionId, index, blob }
 *   POST /audio/session/end       — body { sessionId, totalChunks, encounterId, sessionType }
 *   GET  /audio/session/:id/status
 *   POST /audio/session/:id/chunk/:index/retry   (server-initiated; UI calls this)
 *
 * Storage layout on disk:
 *   prototypes/data/uploads/audio/<sessionId>/<index>.webm
 *   prototypes/data/uploads/audio/<sessionId>/_session.json
 */

import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { transcribeBuffer } from '../stt/deepgram.mjs';
import { storeResource } from '../opd/state-machine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const AUDIO_DIR = path.join(ROOT, 'prototypes', 'data', 'uploads', 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

function sessionDir(sessionId) {
  const d = path.join(AUDIO_DIR, sessionId);
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function sessionMetaPath(sessionId) {
  return path.join(sessionDir(sessionId), '_session.json');
}
function readMeta(sessionId) {
  const p = sessionMetaPath(sessionId);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}
function writeMeta(sessionId, meta) {
  fs.writeFileSync(sessionMetaPath(sessionId), JSON.stringify(meta, null, 2));
}
function chunkPath(sessionId, index) {
  return path.join(sessionDir(sessionId), `${String(index).padStart(6, '0')}.webm`);
}
function listChunks(sessionId) {
  const d = sessionDir(sessionId);
  return fs.readdirSync(d).filter((f) => /^\d+\.webm$/.test(f)).map((f) => parseInt(f, 10)).sort((a, b) => a - b);
}

export function mountAudioRoutes(router) {
  router.post('/audio/chunk', upload.single('blob'), (req, res) => {
    const sessionId = req.body.sessionId || req.query.sessionId;
    const index = parseInt(req.body.index || req.query.index, 10);
    if (!sessionId || !Number.isFinite(index)) return res.status(400).json({ error: 'sessionId + index required' });
    if (!req.file) return res.status(400).json({ error: 'blob multipart field required' });
    const out = chunkPath(sessionId, index);
    // Idempotent: re-uploads are OK.
    fs.writeFileSync(out, req.file.buffer);
    // Lazy session metadata.
    let meta = readMeta(sessionId);
    if (!meta) {
      meta = {
        sessionId, createdAt: new Date().toISOString(),
        encounterId: req.body.encounterId || null,
        sessionType: req.body.sessionType || 'opd-intake',
        endedAt: null, totalChunks: null, transcribedAt: null,
      };
    }
    meta.lastChunkAt = new Date().toISOString();
    writeMeta(sessionId, meta);
    res.json({ received: true, sessionId, index, persistedAt: meta.lastChunkAt });
  });

  router.post('/audio/session/end', async (req, res) => {
    const { sessionId, totalChunks, encounterId, sessionType } = req.body || {};
    if (!sessionId || !Number.isFinite(totalChunks)) return res.status(400).json({ error: 'sessionId + totalChunks required' });
    const chunks = listChunks(sessionId);
    const missing = [];
    for (let i = 0; i < totalChunks; i++) if (!chunks.includes(i)) missing.push(i);
    if (missing.length) {
      return res.status(409).json({ error: 'missing-chunks', missingChunks: missing });
    }
    let meta = readMeta(sessionId) || { sessionId, sessionType: sessionType || 'opd-intake', encounterId: encounterId || null };
    meta.totalChunks = totalChunks;
    meta.endedAt = new Date().toISOString();
    meta.encounterId = meta.encounterId || encounterId || null;
    meta.sessionType = meta.sessionType || sessionType || 'opd-intake';
    writeMeta(sessionId, meta);

    // Reassemble — naive concat of bytes works for webm/opus single-codec
    // streams produced by MediaRecorder. Good enough for the demo. We keep
    // each chunk on disk separately too for debugging.
    const combinedPath = path.join(sessionDir(sessionId), 'combined.webm');
    const ws = fs.createWriteStream(combinedPath);
    for (let i = 0; i < totalChunks; i++) {
      ws.write(fs.readFileSync(chunkPath(sessionId, i)));
    }
    ws.end();

    // Best-effort transcription + Media write.
    let transcript = null;
    try {
      const buf = fs.readFileSync(combinedPath);
      transcript = await transcribeBuffer(buf);
      meta.transcribedAt = new Date().toISOString();
      writeMeta(sessionId, meta);
    } catch (e) {
      meta.transcribeError = e.message;
      writeMeta(sessionId, meta);
    }

    let media = null;
    if (meta.encounterId) {
      media = await storeResource('Media', {
        resourceType: 'Media',
        status: 'completed',
        type: { coding: [{ code: 'audio' }] },
        encounter: { reference: `Encounter/${meta.encounterId}` },
        _encounterId: meta.encounterId,
        content: {
          contentType: 'audio/webm',
          url: `/uploads/audio/${sessionId}/combined.webm`,
          title: `${meta.sessionType || 'opd-audio'} session ${sessionId}`,
        },
        _transcript: transcript,
        _sessionId: sessionId,
      });
    }

    res.json({ received: true, sessionId, totalChunks, transcript, media });
  });

  router.get('/audio/session/:id/status', (req, res) => {
    const meta = readMeta(req.params.id);
    if (!meta) return res.status(404).json({ error: 'not-found' });
    const chunks = listChunks(req.params.id);
    res.json({ ...meta, chunksReceived: chunks.length, chunksOnDisk: chunks });
  });

  router.post('/audio/session/:id/chunk/:index/retry', (req, res) => {
    // We don't truly need this in this round — the client retries
    // unconditionally. Endpoint returns 200 so the client treats absence as OK.
    res.json({ ok: true });
  });

  /**
   * Single-shot transcription used by `opd-voice.js` as a fallback when the
   * Deepgram WebSocket fails. Body is the recorded blob + small metadata.
   * Returns { transcript, durationMs, confidence, mediaId? }.
   */
  router.post('/audio/transcribe', upload.single('audio'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'audio multipart field required' });
    const encounterId = req.body.encounterId || null;
    const sessionType = req.body.sessionType || 'opd-intake';
    const speaker = req.body.speaker || 'Patient';

    let transcript = null;
    try {
      transcript = await transcribeBuffer(req.file.buffer);
    } catch (e) {
      return res.status(502).json({ error: 'transcribe-failed', message: e.message });
    }

    let media = null;
    if (encounterId) {
      try {
        const sessionId = 'rest-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        const d = sessionDir(sessionId);
        fs.writeFileSync(path.join(d, 'combined.webm'), req.file.buffer);
        writeMeta(sessionId, {
          sessionId, sessionType, encounterId, speaker,
          createdAt: new Date().toISOString(),
          endedAt: new Date().toISOString(),
          totalChunks: 1, source: 'rest-fallback',
        });
        media = await storeResource('Media', {
          resourceType: 'Media',
          status: 'completed',
          type: { coding: [{ code: 'audio' }] },
          encounter: { reference: `Encounter/${encounterId}` },
          _encounterId: encounterId,
          content: { contentType: 'audio/webm', url: `/uploads/audio/${sessionId}/combined.webm`, title: `${sessionType} via REST fallback` },
          _transcript: transcript,
          _sessionId: sessionId,
          _healther: { sessionId, sessionType, encounterId, speaker, source: 'rest-fallback' },
        });
      } catch (e) { /* non-fatal */ }
    }
    res.json({
      transcript: transcript?.transcript || '',
      durationMs: transcript?.durationMs || 0,
      confidence: transcript?.confidence || null,
      mediaId: media?.id || null,
    });
  });
}
