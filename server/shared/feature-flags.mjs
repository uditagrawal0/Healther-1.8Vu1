/**
 * Env-driven feature flags for OPD rollout.
 *
 * Each flag is a process.env variable; values "1"/"true"/"yes"/"on" enable it,
 * "0"/"false"/"no"/"off" disable it.
 *
 * Defaults: OPD flags now default to ON because the product ships at
 * /healther/opd/ and users hit "feature disabled" otherwise. To run an
 * IPD-only deployment, set FEATURE_OPD_ENABLED=0 explicitly. Tests can
 * still pass an explicit override via startTestServer({ flags: { … } }).
 *
 * Usage:
 *   import { isEnabled } from '../shared/feature-flags.mjs';
 *   if (!isEnabled('FEATURE_OPD_ENABLED')) return res.status(404).end();
 */

const TRUTHY = new Set(['1', 'true', 'yes', 'on']);
const FALSY = new Set(['0', 'false', 'no', 'off']);

const DEFAULTS = {
  FEATURE_OPD_ENABLED: true,
  FEATURE_OPD_PATIENT_INTAKE: true,
  FEATURE_OPD_CONSULT: true,
  FEATURE_OPD_PORTAL: true,
  FEATURE_OPD_RECEPTION: true,
  FEATURE_OPD_PAPER_RX: true,
  FEATURE_OPD_OFFLINE_AUDIO: true,
  FEATURE_OPD_WHATSAPP: false,
};

export const FLAGS = Object.keys(DEFAULTS);

export function isEnabled(flag) {
  const raw = process.env[flag];
  if (raw == null || raw === '') return DEFAULTS[flag] === true;
  const v = String(raw).toLowerCase().trim();
  if (TRUTHY.has(v)) return true;
  if (FALSY.has(v)) return false;
  return DEFAULTS[flag] === true;
}

export function snapshot() {
  const out = {};
  for (const f of FLAGS) out[f] = isEnabled(f);
  return out;
}

/**
 * Express middleware that 404s if the flag is off.
 * Mount on a router or a single route.
 */
export function requireFlag(flag) {
  return (req, res, next) => {
    if (!isEnabled(flag)) {
      return res.status(404).json({
        error: 'feature-disabled',
        flag,
        hint: `Set ${flag}=1 in .env to enable.`,
      });
    }
    next();
  };
}
