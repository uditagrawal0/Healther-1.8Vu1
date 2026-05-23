/**
 * Verbose health endpoint for ops monitoring.
 *
 * GET /api/v1/health         → minimal liveness {status: 'ok'} — used by
 *                              Railway/Cloud Run liveness probes
 * GET /api/v1/health/full    → richer status with subsystem checks:
 *                                - process uptime, memory, version
 *                                - feature flag inventory
 *                                - Medplum connectivity (best-effort)
 *                                - retry queue depth
 *                                - Deepgram / OpenAI / Anthropic key
 *                                  presence (NOT validity — just env-var
 *                                  configured)
 *                                - auth wall on/off
 *                                - last 10 5xx in-memory
 *
 * The `/full` version is gated by an `?key=...` query parameter that
 * matches `OPS_HEALTH_KEY` (or `SESSION_SECRET` as a fallback). This
 * keeps the surface usable for an on-call engineer with the env var
 * but prevents anonymous internet scrapers from enumerating env state.
 */

import os from 'os';
import { getMedplum } from './medplum.mjs';
import { getQueueDepth as getMedplumQueueDepth } from './medplum-retry-queue.mjs';

// Tiny ring buffer of recent 5xx errors. Populated by the Express error
// middleware in server/index.mjs.
const RECENT_ERRORS = [];
const RECENT_ERRORS_MAX = 10;

export function recordError(err, req) {
  const row = {
    at: new Date().toISOString(),
    message: String(err?.message || err).slice(0, 240),
    path: req?.path || null,
    method: req?.method || null,
    status: err?.status || 500,
  };
  RECENT_ERRORS.unshift(row);
  if (RECENT_ERRORS.length > RECENT_ERRORS_MAX) RECENT_ERRORS.length = RECENT_ERRORS_MAX;
}

function envHas(name) {
  const v = process.env[name];
  return !!(v && String(v).trim());
}

function checkOpsKey(req) {
  const expected = process.env.OPS_HEALTH_KEY || process.env.SESSION_SECRET || null;
  if (!expected) return true; // not configured in dev → open
  const provided = (req.query && req.query.key) || req.headers['x-ops-key'] || null;
  return provided === expected;
}

export async function buildFullHealth() {
  const mem = process.memoryUsage();
  let medplum = { configured: false };
  try {
    const m = getMedplum();
    if (m) {
      medplum = { configured: true, baseUrl: m.baseUrl?.toString() || null };
      // Best-effort ping — search for a single Practitioner with limit=0.
      // Don't await indefinitely; cap at 2s.
      try {
        await Promise.race([
          m.search('Practitioner', '_count=0'),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
        ]);
        medplum.reachable = true;
      } catch (e) {
        medplum.reachable = false;
        medplum.error = e.message?.slice(0, 200) || 'unknown';
      }
    }
  } catch (e) {
    medplum = { configured: false, error: e.message };
  }

  let queueDepth = null;
  try { queueDepth = getMedplumQueueDepth(); } catch (_) {}

  return {
    status: 'ok',
    service: 'healther-ipd',
    env: process.env.NODE_ENV || 'development',
    nodeVersion: process.version,
    uptimeSec: Math.round(process.uptime()),
    pid: process.pid,
    hostname: os.hostname(),
    memory: {
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
    },
    auth: {
      enabled: envHas('IPD_AUTH_PASSWORD') || envHas('IPD_AUTH_PASSWORD_HASH'),
      sessionSecretSet: envHas('SESSION_SECRET'),
      consentRequired: process.env.IPD_REQUIRE_CONSENT !== '0',
      allowedOrigin: process.env.ALLOWED_ORIGIN || null,
    },
    integrations: {
      deepgram: { configured: envHas('DEEPGRAM_API_KEY') },
      openai: { configured: envHas('OPENAI_API_KEY') },
      anthropic: { configured: envHas('ANTHROPIC_API_KEY') },
      medplum,
    },
    retryQueue: { depth: queueDepth },
    featureFlags: {
      opdEnabled: process.env.FEATURE_OPD_ENABLED === '1',
    },
    recentErrors: RECENT_ERRORS,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Mount /api/v1/health and /api/v1/health/full on the given router.
 * Caller is responsible for ensuring this is mounted on the auth-public
 * path (auth.mjs already exempts /api/v1/health).
 */
export function mountHealthRoutes(router) {
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.get('/health/full', async (req, res) => {
    if (!checkOpsKey(req)) {
      return res.status(401).json({ error: 'unauthorized', hint: 'pass ?key=… or set OPS_HEALTH_KEY' });
    }
    try {
      const body = await buildFullHealth();
      res.json(body);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
