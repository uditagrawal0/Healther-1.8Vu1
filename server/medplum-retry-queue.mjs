/**
 * Disk-backed retry queue for failed Medplum writes.
 *
 * Why this exists: prototypes/data/session/medplum-pending.jsonl is the
 * "data is not lost" guarantee. When `writeExtractionToMedplum` tries to
 * create an Observation / MedicationStatement / CarePlan and the request
 * fails (network, 5xx, validation, dangling subject ref), we DO NOT want
 * to silently drop the resource. We append it to this JSONL with the
 * failure reason; a periodic replayer drains the queue back into Medplum
 * once the underlying issue clears (e.g. patient is created, transient
 * 5xx settles).
 *
 * Each line is one JSON envelope:
 *   {
 *     id: <uuid>,
 *     enqueuedAt: ISO,
 *     attempts: number,            // 0 on first enqueue
 *     lastAttemptAt: ISO|null,
 *     lastError: string|null,
 *     nextAttemptAt: ISO,          // exponential backoff
 *     resource: <FHIR resource>,   // exactly what we wanted to POST
 *     context: { patientId, compositionId, kind }, // for ops visibility
 *   }
 *
 * The replayer reads the file, attempts each entry whose `nextAttemptAt`
 * is in the past, and rewrites the file with results. A successful
 * resource is removed; a failure increments `attempts`, pushes
 * `nextAttemptAt` out by min(2^attempts, 60) minutes, and stays. After
 * MAX_ATTEMPTS the entry is moved to a dead-letter file so it doesn't
 * spin forever.
 *
 * Surface area on the admin side:
 *   - GET /api/v1/usage/medplum-pending → queue depth + first 50 entries
 *   - POST /api/v1/medplum/replay-now    → trigger a replay pass manually
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'prototypes', 'data', 'session');
const QUEUE_PATH = path.join(DIR, 'medplum-pending.jsonl');
const DEAD_PATH = path.join(DIR, 'medplum-pending.dead.jsonl');

const MAX_ATTEMPTS = 8;

function ensureDir() {
  fs.mkdirSync(DIR, { recursive: true });
}

function readAll() {
  ensureDir();
  if (!fs.existsSync(QUEUE_PATH)) return [];
  const txt = fs.readFileSync(QUEUE_PATH, 'utf8');
  const out = [];
  for (const line of txt.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try { out.push(JSON.parse(t)); } catch (_) { /* skip corrupt */ }
  }
  return out;
}

function writeAll(entries) {
  ensureDir();
  const body = entries.map((e) => JSON.stringify(e)).join('\n');
  fs.writeFileSync(QUEUE_PATH, body ? body + '\n' : '', 'utf8');
}

function appendDead(entry) {
  ensureDir();
  fs.appendFileSync(DEAD_PATH, JSON.stringify(entry) + '\n', 'utf8');
}

/**
 * Add a failed resource to the queue. Returns the envelope.
 *
 * @param {object} resource - the FHIR resource we tried to create
 * @param {object} ctx - { patientId, compositionId, kind, error }
 */
export function enqueueFailedWrite(resource, ctx = {}) {
  const env = {
    id: crypto.randomUUID(),
    enqueuedAt: new Date().toISOString(),
    attempts: 0,
    lastAttemptAt: null,
    lastError: ctx.error || null,
    nextAttemptAt: new Date(Date.now() + 30_000).toISOString(),
    resource,
    context: {
      patientId: ctx.patientId || null,
      compositionId: ctx.compositionId || null,
      kind: ctx.kind || resource?.resourceType || 'unknown',
    },
  };
  ensureDir();
  fs.appendFileSync(QUEUE_PATH, JSON.stringify(env) + '\n', 'utf8');
  return env;
}

/** Number of pending entries — used by the admin panel header. */
export function getQueueDepth() {
  return readAll().length;
}

/** Read the first `limit` entries — used by the admin panel detail view. */
export function readPending(limit = 50) {
  const all = readAll();
  return all.slice(0, limit).map((e) => ({
    id: e.id,
    enqueuedAt: e.enqueuedAt,
    attempts: e.attempts,
    lastError: e.lastError,
    nextAttemptAt: e.nextAttemptAt,
    resourceType: e.resource?.resourceType || null,
    patientId: e.context?.patientId || null,
    compositionId: e.context?.compositionId || null,
    kind: e.context?.kind || null,
  }));
}

/**
 * Try every entry whose nextAttemptAt is in the past. Rewrites the queue
 * file with the outcome. Returns a summary for logging / the admin panel.
 *
 * @param {object} medplum - the MedplumClient (returns null if unavailable)
 * @returns {Promise<{ attempted: number, succeeded: number, failed: number, dead: number }>}
 */
export async function replayOnce(medplum) {
  if (!medplum) return { attempted: 0, succeeded: 0, failed: 0, dead: 0 };
  const all = readAll();
  if (!all.length) return { attempted: 0, succeeded: 0, failed: 0, dead: 0 };
  const nowMs = Date.now();
  const stillPending = [];
  let attempted = 0;
  let succeeded = 0;
  let failed = 0;
  let dead = 0;
  for (const env of all) {
    const due = !env.nextAttemptAt || Date.parse(env.nextAttemptAt) <= nowMs;
    if (!due) {
      stillPending.push(env);
      continue;
    }
    attempted++;
    try {
      // Always re-create rather than upsert — these resources never had a
      // server-assigned id (they failed before that).
      await medplum.createResource(env.resource);
      succeeded++;
    } catch (e) {
      env.attempts = (env.attempts || 0) + 1;
      env.lastAttemptAt = new Date().toISOString();
      env.lastError = e?.message || String(e);
      // Exponential backoff capped at 60 minutes.
      const minutes = Math.min(60, Math.pow(2, env.attempts));
      env.nextAttemptAt = new Date(Date.now() + minutes * 60_000).toISOString();
      if (env.attempts >= MAX_ATTEMPTS) {
        appendDead(env);
        dead++;
      } else {
        stillPending.push(env);
        failed++;
      }
    }
  }
  writeAll(stillPending);
  return { attempted, succeeded, failed, dead };
}

let _timer = null;

/**
 * Start the periodic replayer. Idempotent — calling twice does nothing.
 * Default interval is 30 s; use a larger value in unit tests.
 */
export function startReplayer(getMedplumFn, intervalMs = 30_000) {
  if (_timer) return;
  const tick = async () => {
    try {
      const medplum = getMedplumFn ? getMedplumFn() : null;
      if (!medplum) return;
      const summary = await replayOnce(medplum);
      if (summary.attempted > 0) {
        // Demote success-only output to debug; failures should still surface.
        if (summary.failed > 0 || summary.dead > 0) {
          console.warn('[medplum-retry]', summary);
        } else {
          console.log('[medplum-retry] drained', summary.succeeded, 'entries');
        }
      }
    } catch (e) {
      console.warn('[medplum-retry] tick failed:', e.message);
    }
  };
  _timer = setInterval(tick, intervalMs);
  // Don't keep the event loop alive on a clean shutdown.
  if (_timer.unref) _timer.unref();
}

export function stopReplayer() {
  if (_timer) {
    clearInterval(_timer);
    _timer = null;
  }
}
