/**
 * Pilot consent registry.
 *
 * Healther IPD records audio at the bedside, runs ASR + LLM extraction,
 * and persists clinical facts under the patient's record. That workflow
 * needs explicit, documented consent from the patient (or an authorised
 * guardian). For the pilot we record consent at *admit* time and require
 * it to be present before any recording or signing flow runs.
 *
 * This module owns three things:
 *
 *   1. A local file-backed registry (`prototypes/data/consent/<patientId>.json`)
 *      with one record per active admit. The record captures who explained
 *      what, who agreed, when, and which staff member witnessed it.
 *   2. A FHIR `Consent` resource emitted to Medplum when reachable, so the
 *      authoritative copy lives alongside the rest of the patient record.
 *   3. A check helper used by the recording / sign-composition routes to
 *      hard-block the AI write path when consent is missing or revoked.
 *
 * Pilot scope (deferred to 1.9+):
 *   - Multi-language audio playback of the consent script. We render a
 *     paper PDF with English+Hindi side-by-side instead, and the nurse
 *     reads it aloud — see /api/v1/patient/:id/consent-pdf.
 *   - Patient-facing self-revoke flow. Today the nurse calls
 *     POST /api/v1/patient/:id/consent with status=revoked.
 *   - Counsel-reviewed consent copy. The current text is marked DRAFT
 *     and MUST be reviewed by hospital counsel before live use.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getMedplum } from './medplum.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'prototypes', 'data', 'consent');

function ensureDir() {
  fs.mkdirSync(DIR, { recursive: true });
}
ensureDir();

function safeId(id) {
  return String(id || '').replace(/[^a-z0-9_-]/gi, '_');
}

function consentFile(patientId) {
  return path.join(DIR, `${safeId(patientId)}.json`);
}

/** Read the latest local consent entry for a patient, or null if none. */
export function readConsent(patientId) {
  const p = consentFile(patientId);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function writeConsent(patientId, payload) {
  fs.writeFileSync(consentFile(patientId), JSON.stringify(payload, null, 2), 'utf8');
}

/**
 * Normalised shape of a stored consent record. Reflected in the FHIR
 * `Consent` we emit when Medplum is reachable.
 */
function buildConsentRecord({
  patientId,
  bedId,
  granted,
  grantedBy,        // 'patient' | 'spouse' | 'son' | 'daughter' | 'guardian' | 'other'
  grantorName,
  language,         // 'en' | 'hi' | 'mixed'
  witnessedBy,
  consentVersion,
  notes,
}) {
  const now = new Date().toISOString();
  return {
    patientId,
    bedId: bedId || null,
    status: granted ? 'active' : 'rejected',
    granted: !!granted,
    grantedBy: grantedBy || (granted ? 'patient' : null),
    grantorName: grantorName || null,
    language: language || 'mixed',
    witnessedBy: witnessedBy || null,
    consentVersion: consentVersion || 'pilot-1.8-draft',
    notes: notes || null,
    capturedAt: now,
    revokedAt: null,
  };
}

/**
 * Try to mirror the consent into Medplum. Best-effort: failures are logged
 * and surfaced in the return value but never break the local write.
 */
async function emitFhirConsent(record, medplumPatientId) {
  const medplum = getMedplum();
  if (!medplum || !medplumPatientId) return null;
  try {
    const created = await medplum.createResource({
      resourceType: 'Consent',
      status: record.granted ? 'active' : 'rejected',
      scope: {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/consentscope',
          code: 'patient-privacy',
          display: 'Privacy Consent',
        }],
      },
      category: [{
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'INFA',
          display: 'information access',
        }],
        text: 'Healther IPD bedside recording and AI extraction',
      }],
      patient: { reference: `Patient/${medplumPatientId}` },
      dateTime: record.capturedAt,
      sourceAttachment: {
        title: `Healther IPD pilot consent script ${record.consentVersion}`,
      },
      policyRule: {
        text: `Pilot policy: bedside audio is captured, transcribed via Deepgram, ` +
              `summarised by GPT-4 / Claude, and persisted as part of the patient ` +
              `record. The patient or guardian agreed verbally and ` +
              `${record.witnessedBy ? `${record.witnessedBy} ` : 'a clinician '}` +
              `witnessed the agreement.`,
      },
      provision: {
        type: record.granted ? 'permit' : 'deny',
        actor: record.grantedBy ? [{
          role: {
            text: record.grantedBy,
          },
          reference: { display: record.grantorName || record.grantedBy },
        }] : undefined,
      },
    });
    return created.id || null;
  } catch (e) {
    console.warn('[consent] FHIR Consent emit failed:', e.message);
    return null;
  }
}

/**
 * Record consent for a patient. Idempotent per (patientId, capturedAt) — a
 * second call replaces the prior record so re-keying the form on the admit
 * page can't double-write.
 *
 * Returns the persisted record (with Medplum id when applicable).
 */
export async function recordConsent(input) {
  if (!input || !input.patientId) {
    throw new Error('patientId is required');
  }
  const record = buildConsentRecord(input);
  const fhirId = await emitFhirConsent(record, input.medplumPatientId);
  if (fhirId) record.medplumConsentId = fhirId;
  writeConsent(record.patientId, record);
  return record;
}

/**
 * Mark an existing consent as revoked. Used when a patient changes their
 * mind mid-stay — every subsequent recording attempt is then blocked until
 * a new consent is captured.
 */
export async function revokeConsent(patientId, { reason, by } = {}) {
  const cur = readConsent(patientId);
  if (!cur) return null;
  const next = {
    ...cur,
    status: 'revoked',
    granted: false,
    revokedAt: new Date().toISOString(),
    revokedReason: reason || null,
    revokedBy: by || null,
  };
  writeConsent(patientId, next);
  // Try to update the FHIR resource too.
  const medplum = getMedplum();
  if (medplum && cur.medplumConsentId) {
    try {
      await medplum.updateResource({
        resourceType: 'Consent',
        id: cur.medplumConsentId,
        status: 'inactive',
      });
    } catch (e) {
      console.warn('[consent] FHIR Consent revoke failed:', e.message);
    }
  }
  return next;
}

/**
 * Centralised gate: returns `{ ok: true }` when this patient currently has
 * an active consent on file, otherwise `{ ok: false, reason, status }`.
 *
 * Two escape hatches for ops:
 *
 *   - `IPD_REQUIRE_CONSENT=0` disables the gate entirely. Set ONLY for dev /
 *     CI. The startup banner warns when this is set.
 *   - The check is fail-CLOSED in production: missing record == blocked.
 */
export function checkConsent(patientId) {
  if (process.env.IPD_REQUIRE_CONSENT === '0') {
    return { ok: true, bypassed: true };
  }
  if (!patientId) {
    return { ok: false, reason: 'missing_patient_id', status: null };
  }
  const rec = readConsent(patientId);
  if (!rec) {
    return { ok: false, reason: 'no_consent_on_file', status: null };
  }
  if (rec.status === 'revoked') {
    return { ok: false, reason: 'consent_revoked', status: rec.status, capturedAt: rec.capturedAt, revokedAt: rec.revokedAt };
  }
  if (!rec.granted || rec.status !== 'active') {
    return { ok: false, reason: 'consent_not_granted', status: rec.status };
  }
  return { ok: true, status: rec.status, capturedAt: rec.capturedAt, grantedBy: rec.grantedBy, consentVersion: rec.consentVersion };
}

/**
 * Express middleware factory: extracts `patientId` from `req.body` (POST),
 * `req.query` (GET), or `req.params`, runs the gate, and rejects with
 * 403 + { error: 'consent_required', reason } when not satisfied.
 *
 * IMPORTANT: only mount this on routes that *write* clinical data —
 * specifically /record/sign-composition. Reads must NEVER be gated by
 * consent because clinicians need to read existing data to discharge
 * the patient even after a revoke.
 */
export function consentRequired(opts = {}) {
  return (req, res, next) => {
    const pid = (req.body && req.body.patientId)
      || (req.query && req.query.patientId)
      || (req.params && req.params.patientId)
      || (req.params && req.params.id)
      || null;
    const decision = checkConsent(pid);
    if (decision.ok) {
      req.consent = decision;
      return next();
    }
    return res.status(403).json({
      error: 'consent_required',
      reason: decision.reason,
      patientId: pid || null,
      hint: 'Capture recording consent on the Admit Patient screen before continuing.',
      ...(opts.includeStatus ? { consentStatus: decision } : {}),
    });
  };
}

/**
 * Wipe a patient's consent on bed release. Called from the bed-release route
 * so the next admit on the same bed starts with a clean slate.
 */
export function clearConsent(patientId) {
  if (!patientId) return false;
  const p = consentFile(patientId);
  try {
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return true;
  } catch {
    return false;
  }
}
