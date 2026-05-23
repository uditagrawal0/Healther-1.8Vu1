/**
 * AuditEvent for AI suggestions (charter compliance trail).
 *
 * When Medplum is connected: writes a FHIR AuditEvent resource directly.
 * When Medplum is offline: B3.5 — appends a JSONL row to a local audit
 * journal under `prototypes/data/audit-fallback.jsonl`. On reconnect the
 * journal can be flushed to Medplum (out of MVP scope; the journal itself
 * is the non-negotiable trail).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getMedplum } from './medplum.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_PATH = path.join(__dirname, '..', 'prototypes', 'data', 'audit-fallback.jsonl');

function ensureDir() {
  const dir = path.dirname(FALLBACK_PATH);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
}

function appendFallbackRow(row) {
  try {
    ensureDir();
    fs.appendFileSync(FALLBACK_PATH, JSON.stringify(row) + '\n', 'utf8');
    return true;
  } catch (e) {
    console.warn('[audit] fallback journal write failed:', e.message);
    return false;
  }
}

/**
 * @param {{ patientId: string; encounterId?: string; action: string; detail?: string }} p
 */
export async function logAiSuggestionAudit(p) {
  const recordedAt = new Date().toISOString();
  const medplum = getMedplum();
  if (!medplum) {
    // Charter §8 requires every AI suggestion to be logged. Without
    // Medplum, write to a local journal so the trail still exists.
    const row = {
      ts: recordedAt,
      patientId: p?.patientId || null,
      encounterId: p?.encounterId || null,
      action: p?.action || 'unknown',
      detail: p?.detail ? String(p.detail).slice(0, 1500) : null,
      source: 'fallback-journal',
    };
    const ok = appendFallbackRow(row);
    return { skipped: false, source: 'fallback', recorded: ok, ts: recordedAt };
  }

  // AuditEvent.type is a single Coding (NOT a CodeableConcept).
  // AuditEvent.agent[].type IS a CodeableConcept (so it keeps `coding[]`).
  // Spec: https://hl7.org/fhir/R4/auditevent.html
  const audit = {
    resourceType: 'AuditEvent',
    type: {
      system: 'http://terminology.hl7.org/CodeSystem/audit-event-type',
      code: '110112',
      display: 'Query',
    },
    action: 'E',
    recorded: recordedAt,
    outcome: '0',
    agent: [
      {
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/extra-security-role-type',
              code: '110153',
              display: 'Application',
            },
          ],
        },
        requestor: false,
        who: { display: 'Healther AI orchestration' },
      },
    ],
    source: { observer: { display: 'healther-server' } },
    entity: [
      {
        what: { reference: `Patient/${p.patientId}` },
      },
    ],
  };

  try {
    const created = await medplum.createResource(audit);
    return { skipped: false, source: 'medplum', id: created.id };
  } catch (e) {
    // If Medplum is reachable but the write throws, fall back to the
    // journal so we never silently drop an audit event.
    console.warn('[medplum] AuditEvent create failed; falling back to journal:', e.message);
    const row = {
      ts: recordedAt,
      patientId: p?.patientId || null,
      encounterId: p?.encounterId || null,
      action: p?.action || 'unknown',
      detail: p?.detail ? String(p.detail).slice(0, 1500) : null,
      source: 'fallback-on-error',
      error: e.message,
    };
    appendFallbackRow(row);
    return { skipped: false, source: 'fallback-on-error', error: e.message, ts: recordedAt };
  }
}

/**
 * Read recent rows from the fallback journal (for the admin audit UI).
 * Returns most-recent first, optionally filtered by patientId.
 */
export function readAuditFallback({ limit = 50, patientId = null } = {}) {
  try {
    if (!fs.existsSync(FALLBACK_PATH)) return [];
    const lines = fs.readFileSync(FALLBACK_PATH, 'utf8').split('\n').filter(Boolean);
    const rows = [];
    for (let i = lines.length - 1; i >= 0 && rows.length < limit; i--) {
      try {
        const r = JSON.parse(lines[i]);
        if (patientId && r.patientId !== patientId) continue;
        rows.push(r);
      } catch (_) {}
    }
    return rows;
  } catch (e) {
    console.warn('[audit] fallback read failed:', e.message);
    return [];
  }
}
