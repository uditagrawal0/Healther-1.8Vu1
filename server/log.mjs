/**
 * Healther structured logger.
 *
 * Wraps pino so every line emitted from the server is a parseable JSON
 * object. In dev (NODE_ENV != 'production') we pipe through pino-pretty
 * for a readable terminal stream; in prod we emit pure JSON suitable for
 * log shippers (CloudWatch, Loki, Datadog, etc.).
 *
 * Three named loggers:
 *
 *   - log.http      → request log middleware emits here
 *   - log.app       → general server-side events (auth, consent, safety)
 *   - log.fhir      → Medplum / FHIR write paths and queue replay
 *
 * Usage:
 *
 *   import { log } from './log.mjs';
 *   log.app.info({ patientId, action: 'admit' }, 'patient admitted');
 *
 * The legacy console.* calls scattered through the codebase keep working;
 * we don't ribbon-shim them now to keep the diff small. New code SHOULD
 * use this module so we have a single sink to replace later.
 */

import pino from 'pino';

const isProd = process.env.NODE_ENV === 'production';
const level = process.env.LOG_LEVEL || (isProd ? 'info' : 'debug');

// Shared base config. `redact` strips known PHI/secret fields anywhere in
// the payload tree — defence in depth in case a developer logs the wrong
// object. The `headers.cookie` and `req.headers.cookie` paths protect
// against logging the session cookie.
const baseOptions = {
  level,
  redact: {
    paths: [
      'password', '*.password',
      'IPD_AUTH_PASSWORD', '*.IPD_AUTH_PASSWORD',
      'apiKey', '*.apiKey',
      'authorization', '*.authorization',
      'cookie', '*.cookie',
      'headers.cookie', 'req.headers.cookie',
      'headers.authorization', 'req.headers.authorization',
      'transcript', '*.transcript',         // raw transcripts are PHI
      'narrative', '*.narrative',
    ],
    censor: '[redacted]',
  },
  base: {
    service: 'healther-ipd',
    env: process.env.NODE_ENV || 'development',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
};

// Pretty stream only in dev. Pino auto-detects when stdout is a TTY but
// we make it explicit so containers (no TTY) always get JSON.
//
// IMPORTANT: pino-pretty runs in a worker thread which keeps the Node
// process alive even after every server is closed. That's fine for
// `npm start`, but hangs `node --test` because the test runner waits
// for the process to drain before exiting. We skip the transport when
// HEALTHER_TEST_MODE=1 so test runs exit cleanly.
const isTestMode = process.env.HEALTHER_TEST_MODE === '1';
let root;
if (!isProd && !isTestMode) {
  try {
    const transport = pino.transport({
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'HH:MM:ss.l',
        ignore: 'pid,hostname,service,env',
      },
    });
    root = pino(baseOptions, transport);
  } catch (_) {
    root = pino(baseOptions);
  }
} else if (isTestMode) {
  // Quiet sink for tests so smoke output stays focused on test results.
  root = pino({ ...baseOptions, level: 'silent' });
} else {
  root = pino(baseOptions);
}

export const log = {
  root,
  http: root.child({ component: 'http' }),
  app: root.child({ component: 'app' }),
  fhir: root.child({ component: 'fhir' }),
  ai: root.child({ component: 'ai' }),
  auth: root.child({ component: 'auth' }),
  safety: root.child({ component: 'safety' }),
};

/**
 * Request-log middleware: one structured line per response.
 *   { method, path, status, durMs, ip, ua, sid }
 *
 * `sid` is a SHORT, NON-REVERSIBLE hash of the session cookie when present
 * — enough to correlate a single user's actions across requests, but
 * useless if the log file leaks (you can't reconstitute a session id from
 * the hash). Patient identifiers in the path are NOT redacted because the
 * audit trail wants them; we accept that trade-off for the pilot.
 */
import crypto from 'crypto';

function shortHash(s) {
  if (!s) return null;
  return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10);
}

export function httpLogger() {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durMs = Number(process.hrtime.bigint() - start) / 1e6;
      const sid = shortHash(req.headers.cookie?.match(/healther\.sid=([^;]+)/)?.[1] || null);
      const fields = {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durMs: Math.round(durMs * 10) / 10,
        ip: req.ip,
        ua: (req.headers['user-agent'] || '').slice(0, 80),
        sid,
      };
      // Promote 5xx to error, 4xx to warn, the rest to info. Cuts ops noise.
      if (res.statusCode >= 500) log.http.error(fields, 'http');
      else if (res.statusCode >= 400) log.http.warn(fields, 'http');
      else log.http.info(fields, 'http');
    });
    next();
  };
}
