/**
 * Unified ward state.
 *
 * Single source of truth for nurse dashboard, doctor mobile queue, admin
 * usage metrics, and the launcher bed grid. Merges three inputs:
 *   1. Static ward seed (`prototypes/data/ward-mock.json`) — gives us a
 *      stable bed numbering, demo patients, and the demo hero flag.
 *   2. Local bed registry (`prototypes/data/session/beds/*.json`) written
 *      by `admitPatientToBed` — this is where freshly-admitted patients
 *      live. The registry wins for any bed it covers.
 *   3. Per-patient session events (`prototypes/data/session/<patientId>.json`)
 *      via `readEvents` — used to derive `flag`, `pendingApprovals`, and
 *      `lastEventAt`.
 *
 * Beds present in the registry but not in the seed are appended; beds
 * present in the seed but not in the registry keep their seeded patient
 * (or stay empty).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { listBeds } from './bed-management.mjs';
import { readEvents } from './session-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'prototypes', 'data');
const SESSION_DIR = path.join(DATA, 'session');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
}

let _wardMock = null;
function wardMock() {
  if (!_wardMock) _wardMock = readJson('ward-mock.json');
  return _wardMock;
}

function flagToBadge(flag) {
  if (flag === 'approval') return { label: 'Approval pending', variant: 'ai', icon: 'sparkles' };
  if (flag === 'vitals') return { label: 'Vitals attention', variant: 'warning', icon: 'activity' };
  if (flag === 'critical') return { label: 'Critical', variant: 'critical', icon: 'alert-triangle' };
  return null;
}

function sessionFiles() {
  if (!fs.existsSync(SESSION_DIR)) return [];
  return fs.readdirSync(SESSION_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('practitioners.'));
}

/** All session events across all patients, with patientId stamped. */
export function allSessionRecords() {
  const out = [];
  for (const file of sessionFiles()) {
    try {
      const arr = JSON.parse(fs.readFileSync(path.join(SESSION_DIR, file), 'utf8'));
      if (Array.isArray(arr)) {
        const patientId = file.replace(/\.json$/, '');
        for (const r of arr) out.push({ ...r, patientId: r.patientId || patientId });
      }
    } catch {
      /* skip corrupt file */
    }
  }
  return out;
}

/** Derive a numeric bedNumber from a bedId like "GM-3B-12" or "bed-07". */
function inferBedNumber(bedId) {
  const m = String(bedId || '').match(/(\d+)(?!.*\d)/);
  return m ? Number(m[1]) : null;
}

/**
 * Build the merged bed list. Order: ward-mock seed first (stable), then any
 * registry-only beds appended in registry order.
 */
function mergeBeds() {
  const seed = wardMock().beds.slice();
  const registry = listBeds();
  const byId = new Map();
  for (const b of seed) byId.set(b.bedId, { ...b, source: 'seed' });
  for (const r of registry) {
    const existing = byId.get(r.bedId);
    if (existing) {
      // Registry wins for occupied state and patient identity.
      if (r.patientId) {
        byId.set(r.bedId, {
          ...existing,
          status: 'occupied',
          patientId: r.patientId,
          displayName: r.patient?.displayName || existing.displayName || null,
          mrn: r.patient?.mrn || null,
          ageYears: r.patient?.ageYears ?? null,
          sex: r.patient?.sex || null,
          primaryCondition: r.patient?.primaryCondition || null,
          allergyLabel: r.patient?.allergyLabel || null,
          attendingDisplay: r.patient?.attendingDisplay || null,
          admissionDay: r.admissionDay || 1,
          admissionDateLabel: r.admissionDateLabel || null,
          ward: r.ward || existing.ward || null,
          bedLabel: r.bedLabel || existing.bedLabel || `Bed ${existing.bedNumber}`,
          source: 'registry',
        });
      } else if (existing.source === 'seed' && existing.patientId) {
        // Seed had a demo patient; registry has explicit no-patient (released).
        byId.set(r.bedId, {
          ...existing,
          status: 'empty',
          patientId: null,
          displayName: null,
          source: 'registry',
        });
      }
    } else {
      // Registry-only bed (admitted to a brand-new bedId).
      byId.set(r.bedId, {
        bedId: r.bedId,
        bedNumber: inferBedNumber(r.bedId) ?? byId.size + 1,
        bedLabel: r.bedLabel || `Bed ${r.bedId}`,
        ward: r.ward || null,
        status: r.patientId ? 'occupied' : 'empty',
        patientId: r.patientId || null,
        displayName: r.patient?.displayName || null,
        mrn: r.patient?.mrn || null,
        ageYears: r.patient?.ageYears ?? null,
        sex: r.patient?.sex || null,
        primaryCondition: r.patient?.primaryCondition || null,
        allergyLabel: r.patient?.allergyLabel || null,
        attendingDisplay: r.patient?.attendingDisplay || null,
        admissionDay: r.admissionDay || 1,
        admissionDateLabel: r.admissionDateLabel || null,
        flag: null,
        source: 'registry',
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const an = a.bedNumber ?? 999;
    const bn = b.bedNumber ?? 999;
    return an - bn;
  });
}

/**
 * Enrich beds with session-derived activity (flag, pending count, last event).
 * Mirrors the previous logic in dashboards.mjs but operates on the merged list.
 */
function enrich(beds, opts = {}) {
  const session = allSessionRecords();
  const sessionByPatient = new Map();
  for (const r of session) {
    const list = sessionByPatient.get(r.patientId) || [];
    list.push(r);
    sessionByPatient.set(r.patientId, list);
  }
  return beds.map((b) => {
    const records = b.patientId ? sessionByPatient.get(b.patientId) || [] : [];
    const lastAt = records.map((r) => r.at).filter(Boolean).sort().pop();
    const pendingCompositions = records.filter(
      (r) => r.kind === 'composition' && r.state !== 'verified'
    ).length;
    const pendingUploads = records.filter(
      (r) => r.kind === 'upload' && r.state !== 'verified'
    ).length;
    const liveFlag = pendingCompositions + pendingUploads > 0 ? 'approval' : null;
    const flag = (records.length > 0)
      ? (liveFlag || (b.flag === 'approval' ? null : b.flag))
      : (b.flag || null);
    return {
      ...b,
      flag,
      badge: flagToBadge(flag),
      lastEventAt: lastAt || null,
      pendingApprovals: pendingCompositions + pendingUploads,
      sessionEventCount: records.length,
    };
  });
}

/**
 * The unified ward snapshot.
 *
 * @param {object} [opts]
 * @returns {{
 *   wardName: string, wardCode: string, bedCount: number,
 *   beds: object[], summary: object, asOf: string,
 * }}
 */
export function getWardState(opts = {}) {
  const merged = mergeBeds();
  const beds = enrich(merged, opts);
  const occupied = beds.filter((b) => b.status === 'occupied');
  const seed = wardMock();
  return {
    wardName: seed.wardName,
    wardCode: seed.wardCode,
    bedCount: Math.max(seed.bedCount || 0, beds.length),
    beds,
    summary: {
      bedCount: Math.max(seed.bedCount || 0, beds.length),
      occupied: occupied.length,
      empty: beds.filter((b) => b.status === 'empty').length,
      pendingApprovals: occupied.reduce((n, b) => n + (b.pendingApprovals || 0), 0),
      vitalsAttention: occupied.filter((b) => b.flag === 'vitals').length,
      criticalFlags: occupied.filter((b) => b.flag === 'critical').length,
      activeRecording: countActiveRecording(occupied),
    },
    asOf: new Date().toISOString(),
  };
}

/** A bed counts as "actively recording" if a non-verified composition or
 *  upload landed in the last 5 minutes. Used by the nurse pill. */
function countActiveRecording(beds) {
  const cutoff = Date.now() - 5 * 60 * 1000;
  let n = 0;
  for (const b of beds) {
    if (!b.lastEventAt) continue;
    const t = new Date(b.lastEventAt).getTime();
    if (Number.isFinite(t) && t >= cutoff && (b.pendingApprovals || 0) > 0) n += 1;
  }
  return n;
}

/** Convenience: just the occupied beds (for the doctor queue). */
export function getOccupiedBeds() {
  return getWardState().beds.filter((b) => b.status === 'occupied');
}

/**
 * Cross-patient pending approvals inbox for doctor mobile.
 * Returns one row per non-verified composition/upload, newest first.
 */
export function getPendingApprovals({ practitionerId } = {}) {
  const state = getWardState();
  const beds = state.beds.filter((b) => b.status === 'occupied');
  const bedByPatient = new Map();
  for (const b of beds) if (b.patientId) bedByPatient.set(b.patientId, b);

  const rows = [];
  const now = Date.now();
  for (const b of beds) {
    if (!b.patientId) continue;
    const events = readEvents(b.patientId);
    for (const ev of events) {
      if (!ev || ev.state === 'verified') continue;
      if (ev.kind !== 'composition' && ev.kind !== 'upload') continue;
      const at = ev.at ? new Date(ev.at).getTime() : null;
      const ageMinutes = at ? Math.max(0, Math.floor((now - at) / 60000)) : null;
      rows.push({
        patientId: b.patientId,
        patientName: b.displayName || 'Patient',
        bed: String(b.bedNumber ?? '').padStart(2, '0'),
        bedId: b.bedId,
        compositionId: ev.compositionId || ev.id,
        kind: ev.kind,
        title: ev.title || ev.typeLabel || (ev.kind === 'upload' ? 'Uploaded file' : 'AI draft'),
        summary: ev.summary || ev.text || '',
        typeIcon: ev.typeIcon || (ev.kind === 'upload' ? 'file-text' : (ev.sourceFile ? 'file-text' : 'sparkles')),
        state: ev.state || 'draft',
        at: ev.at || null,
        ageMinutes,
        practitionerDisplay: ev.author || null,
        sourceFile: ev.sourceFile || null,
      });
    }
  }
  rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  return {
    practitionerId: practitionerId || null,
    asOf: new Date().toISOString(),
    count: rows.length,
    rows,
  };
}
