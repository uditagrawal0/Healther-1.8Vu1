/**
 * Healther OPD encounter state machine.
 *
 * States: DRAFT → IN_PROGRESS → SUBMITTED → READY → IN_CONSULT → PRESCRIBED → COMPLETED
 *         plus ABANDONED, EXPIRED (terminal-ish).
 *
 * Storage strategy
 * ----------------
 * In demo mode (no Medplum or Medplum write failed) we persist encounters on
 * disk under `prototypes/data/opd-encounters.json`. The shape mirrors a real
 * FHIR Encounter with the custom extension
 *   `http://healther.io/fhir/StructureDefinition/opd-state`
 * carrying the fine-grained state (Encounter.status only has 4 values).
 *
 * Every transition produces a Provenance record (also persisted on disk).
 * If Medplum is live, we mirror the writes there too via getMedplum().
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { getMedplum } from '../medplum.mjs';
import { mirrorResourceToMedplum } from './medplum-sync.mjs';
import * as store from './medplum-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'prototypes', 'data');
const ENCOUNTERS_PATH = path.join(DATA_DIR, 'opd-encounters.json');
const PROVENANCE_PATH = path.join(DATA_DIR, 'opd-provenance.json');
const AUDIT_PATH = path.join(DATA_DIR, 'opd-audit.json');
const APPOINTMENTS_PATH = path.join(DATA_DIR, 'opd-appointments.json');

export const STATE_EXTENSION_URL =
  'http://healther.io/fhir/StructureDefinition/opd-state';

export const STATES = Object.freeze({
  DRAFT: 'DRAFT',
  IN_PROGRESS: 'IN_PROGRESS',
  SUBMITTED: 'SUBMITTED',
  READY: 'READY',
  IN_CONSULT: 'IN_CONSULT',
  PRESCRIBED: 'PRESCRIBED',
  COMPLETED: 'COMPLETED',
  ABANDONED: 'ABANDONED',
  EXPIRED: 'EXPIRED',
});

// Maps OPD fine-grained state → FHIR Encounter.status.
const FHIR_STATUS = {
  DRAFT: 'planned',
  IN_PROGRESS: 'planned',
  SUBMITTED: 'planned',
  READY: 'planned',
  IN_CONSULT: 'in-progress',
  PRESCRIBED: 'finished',
  COMPLETED: 'finished',
  ABANDONED: 'cancelled',
  EXPIRED: 'cancelled',
};

// Allowed transitions table. Lists every target reachable from each source.
const ALLOWED = {
  DRAFT: ['IN_PROGRESS', 'ABANDONED', 'EXPIRED'],
  IN_PROGRESS: ['SUBMITTED', 'ABANDONED', 'EXPIRED'],
  SUBMITTED: ['READY', 'IN_PROGRESS'], // patient reopens before doctor
  READY: ['IN_CONSULT', 'IN_PROGRESS'], // doctor open / patient reopen
  IN_CONSULT: ['PRESCRIBED', 'READY'], // accidental open can revert pre-capture
  PRESCRIBED: ['COMPLETED'],
  COMPLETED: [],
  ABANDONED: [],
  EXPIRED: ['IN_CONSULT'], // walk-in
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(p, fallback) {
  try {
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(p, data) {
  ensureDir();
  fs.writeFileSync(p, JSON.stringify(data, null, 2));
}

function loadEncounters() {
  return readJson(ENCOUNTERS_PATH, {});
}
function saveEncounters(map) {
  writeJson(ENCOUNTERS_PATH, map);
}
function loadProvenance() {
  return readJson(PROVENANCE_PATH, []);
}
function saveProvenance(arr) {
  writeJson(PROVENANCE_PATH, arr);
}
function loadAudit() {
  return readJson(AUDIT_PATH, []);
}
function saveAudit(arr) {
  writeJson(AUDIT_PATH, arr);
}

function getStateFromEncounter(enc) {
  const ext = (enc.extension || []).find((e) => e.url === STATE_EXTENSION_URL);
  return ext?.valueString || null;
}

function setStateOnEncounter(enc, state) {
  enc.extension = enc.extension || [];
  const ext = enc.extension.find((e) => e.url === STATE_EXTENSION_URL);
  if (ext) ext.valueString = state;
  else
    enc.extension.push({ url: STATE_EXTENSION_URL, valueString: state });
  enc.status = FHIR_STATUS[state] || 'planned';
  return enc;
}

/**
 * Create a new OPD Encounter in DRAFT.
 * patient: { id, displayName, phone?, age?, sex? }
 * appointment: { id, start, doctorId, doctorDisplay?, department? }
 */
export async function createEncounter({ patient, appointment }) {
  ensureDir();
  const encounters = loadEncounters();
  const id = `opd-${randomUUID()}`;
  const now = new Date().toISOString();
  const enc = {
    resourceType: 'Encounter',
    id,
    status: 'planned',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    subject: { reference: `Patient/${patient.id}`, display: patient.displayName },
    appointment: appointment?.id ? [{ reference: `Appointment/${appointment.id}` }] : [],
    period: { start: appointment?.start || now },
    participant: appointment?.doctorId
      ? [{ individual: { reference: `Practitioner/${appointment.doctorId}`, display: appointment.doctorDisplay } }]
      : [],
    extension: [{ url: STATE_EXTENSION_URL, valueString: STATES.DRAFT }],
    meta: { lastUpdated: now },
    _healther: {
      surface: 'opd',
      patientSnapshot: patient,
      appointmentSnapshot: appointment || null,
      department: appointment?.department || null,
    },
  };
  encounters[id] = enc;
  saveEncounters(encounters);
  await writeProvenance({ encounterId: id, fromState: null, toState: STATES.DRAFT, actor: 'System', activity: 'ENCOUNTER_CREATED' });
  // Push to Medplum through the store. The store stamps the encounter slug as
  // a FHIR identifier so we can find this Encounter from any local slug, and
  // mirrors the canonical (server-assigned id) copy back to disk.
  try {
    const canonical = await store.upsertEncounter(enc);
    if (canonical && canonical.id && canonical.id !== id) {
      // Keep the local map under our slug too — view-adapter still reads
      // encounters by our slug for now. The canonical Medplum id is in
      // `canonical.id`; we don't rename the local key.
      const map = loadEncounters();
      map[id] = { ...map[id], _medplumId: canonical.id };
      saveEncounters(map);
    }
  } catch (_) {}
  return enc;
}

export function getEncounter(id) {
  const encs = loadEncounters();
  return encs[id] || null;
}

/**
 * Async, Medplum-first read. Falls back to disk on transport failure and
 * back-fills the disk shadow with the canonical copy. Prefer this over
 * `getEncounter` for any user-facing surface so the doctor sees changes
 * made elsewhere (other devices, Medplum console).
 */
export async function fetchEncounter(id) {
  if (!id) return null;
  const remote = await store.getEncounterBySlug(id);
  if (remote) return { ...remote, _state: getStateFromEncounter(remote) };
  const local = getEncounter(id);
  return local ? { ...local, _state: getStateFromEncounter(local) } : null;
}

export function listEncounters({ date, state } = {}) {
  const encs = loadEncounters();
  let arr = Object.values(encs);
  if (date) {
    arr = arr.filter((e) => (e.period?.start || '').slice(0, 10) === date);
  }
  if (state) arr = arr.filter((e) => getStateFromEncounter(e) === state);
  arr.sort((a, b) => (a.period?.start || '').localeCompare(b.period?.start || ''));
  return arr.map((e) => ({ ...e, _state: getStateFromEncounter(e) }));
}

/**
 * Async, Medplum-first listing of encounters for a day. Merges any
 * local-only encounters (those that haven't synced yet) into the result.
 */
export async function fetchEncountersForDay(date) {
  const day = date || new Date().toISOString().slice(0, 10);
  const merged = await store.listEncountersForDay(day);
  // Always include local fallback in case Medplum is fully offline. Disk
  // entries are keyed by our slug; the store merge already handled de-dupe
  // for the rows that exist in both.
  const local = listEncounters({ date: day });
  const seen = new Set(merged.map((e) => e._opdSlug || e.id));
  for (const l of local) if (!seen.has(l.id) && !seen.has(l._opdSlug)) merged.push(l);
  return merged.map((e) => ({ ...e, _state: getStateFromEncounter(e) }))
    .sort((a, b) => (a._healther?.appointmentSnapshot?.start || a.period?.start || '').localeCompare(
      b._healther?.appointmentSnapshot?.start || b.period?.start || ''));
}

export function currentState(id) {
  const enc = getEncounter(id);
  if (!enc) return null;
  return getStateFromEncounter(enc);
}

function isAllowed(from, to) {
  return (ALLOWED[from] || []).includes(to);
}

/**
 * Idempotent transition. If the encounter is already at `to`, no-op (no extra
 * Provenance is written). If transition is disallowed, throws.
 */
export async function transition(id, to, { actor = 'System', activity, reason, entity } = {}) {
  const encs = loadEncounters();
  const enc = encs[id];
  if (!enc) throw Object.assign(new Error(`Encounter ${id} not found`), { code: 'NOT_FOUND' });
  const from = getStateFromEncounter(enc);
  if (from === to) return { encounter: enc, transitioned: false };
  if (!isAllowed(from, to)) {
    throw Object.assign(new Error(`Disallowed transition ${from} → ${to}`), {
      code: 'BAD_TRANSITION', from, to,
    });
  }
  setStateOnEncounter(enc, to);
  enc.meta = enc.meta || {};
  enc.meta.lastUpdated = new Date().toISOString();
  encs[id] = enc;
  saveEncounters(encs);
  await writeProvenance({ encounterId: id, fromState: from, toState: to, actor, activity: activity || `STATE_${to}`, reason, entity });
  // Push the state change through the store so Medplum gets the updated
  // Encounter.status + opd-state extension. Store handles retry-queue.
  try { await store.upsertEncounter(enc); } catch (_) {}
  return { encounter: enc, transitioned: true };
}

export async function writeProvenance({ encounterId, fromState, toState, actor, activity, reason, entity }) {
  ensureDir();
  const arr = loadProvenance();
  const rec = {
    resourceType: 'Provenance',
    id: `prov-${randomUUID()}`,
    target: [{ reference: `Encounter/${encounterId}` }],
    recorded: new Date().toISOString(),
    activity: { coding: [{ system: 'http://healther.io/CodeSystem/opd-activity', code: activity || 'STATE_CHANGE', display: activity }] },
    agent: [{ type: { coding: [{ code: 'author' }] }, who: { display: actor || 'System' } }],
    reason: reason ? [{ text: reason }] : undefined,
    entity: entity ? (Array.isArray(entity) ? entity.map((e) => ({ role: 'source', what: e })) : [{ role: 'source', what: entity }]) : undefined,
    _healther: { fromState, toState },
  };
  arr.push(rec);
  saveProvenance(arr);
  await mirrorResourceToMedplum(rec, { encounterId, kind: 'opd:Provenance' });
  return rec;
}

export async function writeAuditEvent({ encounterId, type, agent, outcome = '0', outcomeDesc, entity }) {
  ensureDir();
  const arr = loadAudit();
  const rec = {
    resourceType: 'AuditEvent',
    id: `aud-${randomUUID()}`,
    type: { code: type, display: type },
    recorded: new Date().toISOString(),
    agent: [{ who: { display: agent || 'System' }, requestor: false }],
    outcome,
    outcomeDesc,
    entity: [
      ...(encounterId ? [{ what: { reference: `Encounter/${encounterId}` } }] : []),
      ...(entity ? [{ what: entity }] : []),
    ],
  };
  arr.push(rec);
  saveAudit(arr);
  await mirrorResourceToMedplum(rec, { encounterId, kind: 'opd:AuditEvent' });
  return rec;
}

export function listProvenance(encounterId) {
  return loadProvenance().filter((p) => (p.target || []).some((t) => t.reference === `Encounter/${encounterId}`));
}

/**
 * Set/flip a free-form flag on encounter._healther (e.g. priority=true).
 * Returns the updated encounter, or null if the encounter doesn't exist.
 * Used by the reception "Notify reception/doctor" soft-priority action.
 */
export function flagEncounter(encounterId, key, value) {
  if (!encounterId || !key) return null;
  const encs = loadEncounters();
  const enc = encs[encounterId];
  if (!enc) return null;
  enc._healther = enc._healther || {};
  enc._healther[key] = value;
  enc.meta = enc.meta || {};
  enc.meta.lastUpdated = new Date().toISOString();
  encs[encounterId] = enc;
  saveEncounters(encs);
  // Push the flag through to Medplum (encoded inside Encounter.extension
  // so it survives a round-trip) so the doctor + reception sees the same
  // priority bit regardless of which device flipped it.
  store.upsertEncounter(enc).catch(() => {});
  return enc;
}

// ── Patient + Appointment helpers used by appointment-ingestion ────────────
const PATIENTS_PATH = path.join(DATA_DIR, 'opd-patients.json');

export function upsertPatient({ id, displayName, phone, age, sex, language, mrn }) {
  ensureDir();
  const map = readJson(PATIENTS_PATH, {});
  const pid = id || `pat-${randomUUID().slice(0, 8)}`;
  const existing = map[pid] || { resourceType: 'Patient', id: pid };
  const patient = {
    ...existing,
    resourceType: 'Patient',
    id: pid,
    name: [{ text: displayName }],
    telecom: phone ? [{ system: 'phone', value: phone }] : existing.telecom,
    gender: sex === 'F' ? 'female' : sex === 'M' ? 'male' : existing.gender,
    identifier: mrn ? [{ system: 'urn:hospital:mrn', value: mrn }] : existing.identifier,
    _healther: { age, language: language || 'hi' },
  };
  map[pid] = patient;
  writeJson(PATIENTS_PATH, map);
  // Fire-and-forget store call: it will dedupe by MRN/slug against the
  // Medplum-side Patient (so the same person across IPD+OPD reuses one
  // resource), then mirror the canonical copy back to disk. The disk
  // record under prototypes/data/opd-patients.json stays usable offline.
  store.findOrCreatePatient({ slug: pid, mrn, displayName, phone, age, sex, language })
    .catch(() => {});
  return patient;
}

export function getPatient(id) {
  const map = readJson(PATIENTS_PATH, {});
  return map[id] || null;
}

export async function fetchPatient({ id, mrn, slug } = {}) {
  return store.getPatient({ id: id || slug, mrn, slug: slug || id });
}

export function listPatients() {
  return Object.values(readJson(PATIENTS_PATH, {}));
}

export function upsertAppointment({ id, start, doctorId, doctorDisplay, department, patientId }) {
  ensureDir();
  const map = readJson(APPOINTMENTS_PATH, {});
  const aid = id || `appt-${randomUUID().slice(0, 8)}`;
  const appt = {
    resourceType: 'Appointment',
    id: aid,
    status: 'booked',
    start,
    participant: [
      patientId ? { actor: { reference: `Patient/${patientId}` }, status: 'accepted' } : null,
      doctorId ? { actor: { reference: `Practitioner/${doctorId}`, display: doctorDisplay }, status: 'accepted' } : null,
    ].filter(Boolean),
    serviceCategory: department ? [{ text: department }] : undefined,
  };
  map[aid] = appt;
  writeJson(APPOINTMENTS_PATH, map);
  return appt;
}

export function getAppointment(id) {
  const map = readJson(APPOINTMENTS_PATH, {});
  return map[id] || null;
}

export function listAppointments({ date } = {}) {
  const arr = Object.values(readJson(APPOINTMENTS_PATH, {}));
  if (date) return arr.filter((a) => (a.start || '').slice(0, 10) === date);
  return arr;
}

// ── Storage hooks for the rest of OPD modules (Composition, MedicationRequest,
//    QuestionnaireResponse, Communication, DocumentReference, Media) ────────
//
// These all flow through one generic `storeResource(resourceType, resource)`
// API so we don't have to repeat the disk + Medplum dance for every kind.

const RESOURCE_PATH = (type) => path.join(DATA_DIR, `opd-${type.toLowerCase()}.json`);

export async function storeResource(type, resource) {
  ensureDir();
  const p = RESOURCE_PATH(type);
  const map = readJson(p, {});
  const id = resource.id || `${type.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  const stamped = { ...resource, resourceType: type, id, meta: { ...(resource.meta || {}), lastUpdated: new Date().toISOString() } };
  map[id] = stamped;
  writeJson(p, map);
  // Push to Medplum via the store. The store reconciles by identifier slug,
  // so re-runs of /intake/extract or autosaves don't duplicate Compositions
  // / QuestionnaireResponses on the Medplum side.
  const encounterId = stamped._encounterId
    || (stamped.encounter?.reference || '').replace(/^Encounter\//, '')
    || (stamped.context?.reference || '').replace(/^Encounter\//, '')
    || undefined;
  try {
    const slugSystem = type === 'Composition' ? 'https://healther.io/opd/composition-slug'
      : type === 'QuestionnaireResponse' ? 'https://healther.io/opd/qr-slug'
      : 'https://healther.io/opd/resource-slug';
    await store.upsertResource(type, stamped, { slug: id, slugSystem, encounterId });
  } catch (_) {
    // Always make sure the disk row stays; store handles retry queue itself.
  }
  return stamped;
}

/**
 * Async Medplum-first list. Falls back to disk under the hood when Medplum
 * is unreachable, and merges any local-only rows (queued for sync).
 */
export async function fetchResourcesByEncounter(type, encounterId, opts = {}) {
  return store.listResourcesForEncounter(type, encounterId, opts);
}

export function getResource(type, id) {
  const map = readJson(RESOURCE_PATH(type), {});
  return map[id] || null;
}

export function listResourcesByEncounter(type, encounterId) {
  const map = readJson(RESOURCE_PATH(type), {});
  return Object.values(map).filter((r) => {
    if (r.encounter?.reference === `Encounter/${encounterId}`) return true;
    if ((r.context || r.encounter)?.reference === `Encounter/${encounterId}`) return true;
    if (Array.isArray(r.encounter) && r.encounter.some((e) => e.reference === `Encounter/${encounterId}`)) return true;
    if (r._encounterId === encounterId) return true;
    return false;
  });
}

export function listResources(type) {
  const map = readJson(RESOURCE_PATH(type), {});
  return Object.values(map);
}

/**
 * Walk every encounter and collect attached DocumentReference + Media items
 * with the patient + encounter context joined in. Read-only, never mutates.
 *
 * Each row: { id, kind, fileType, title, url, contentType, uploadedAt,
 *             patient:{id,displayName,mrn,age,sex}, encounter:{id,state} }
 */
export function listAllReports() {
  const encs = loadEncounters();
  const docs = readJson(RESOURCE_PATH('DocumentReference'), {});
  const media = readJson(RESOURCE_PATH('Media'), {});
  const out = [];

  function ctxFor(encounterId) {
    const enc = encs[encounterId];
    if (!enc) return { patient: null, encounter: null };
    const ps = enc._healther?.patientSnapshot || {};
    const state = (enc.extension || []).find((e) => e.url === STATE_EXTENSION_URL)?.valueString || null;
    const mrn = ps.mrn || ('UH-' + String(enc.id).slice(-8).toUpperCase());
    return {
      patient: {
        id: enc.subject?.reference?.replace(/^Patient\//, '') || null,
        displayName: ps.displayName || enc.subject?.display || 'Patient',
        mrn,
        age: ps.age || null,
        sex: ps.sex || '',
        phone: ps.phone || '',
      },
      encounter: { id: enc.id, state },
    };
  }

  function fileKindFromMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (!m) return 'file';
    if (m.startsWith('image/')) return 'image';
    if (m.startsWith('audio/')) return 'audio';
    if (m === 'application/pdf' || m.includes('pdf')) return 'pdf';
    if (m.startsWith('video/')) return 'video';
    return 'file';
  }

  for (const r of Object.values(docs)) {
    const eid = r._encounterId
      || r.context?.encounter?.[0]?.reference?.replace(/^Encounter\//, '')
      || (Array.isArray(r.encounter) ? r.encounter[0]?.reference?.replace(/^Encounter\//, '') : null);
    if (!eid) continue;
    const ctx = ctxFor(eid);
    if (!ctx.encounter) continue;
    const att = r.content?.[0]?.attachment || {};
    const code = r.type?.coding?.[0]?.code || 'document';
    out.push({
      id: r.id,
      kind: 'DocumentReference',
      docType: code,
      fileType: fileKindFromMime(att.contentType),
      contentType: att.contentType || null,
      title: att.title || code,
      url: att.url || null,
      uploadedAt: r.meta?.lastUpdated || r.date || null,
      patient: ctx.patient,
      encounter: ctx.encounter,
    });
  }

  for (const r of Object.values(media)) {
    const eid = r._encounterId || r.encounter?.reference?.replace(/^Encounter\//, '');
    if (!eid) continue;
    const ctx = ctxFor(eid);
    if (!ctx.encounter) continue;
    const att = r.content || {};
    const code = r.type?.coding?.[0]?.code || 'media';
    out.push({
      id: r.id,
      kind: 'Media',
      docType: code,
      fileType: fileKindFromMime(att.contentType),
      contentType: att.contentType || null,
      title: att.title || code,
      url: att.url || null,
      uploadedAt: r.meta?.lastUpdated || null,
      patient: ctx.patient,
      encounter: ctx.encounter,
    });
  }

  out.sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return out;
}

/**
 * Read-only aggregator: every Patient in the system (Patient store ∪
 * encounter snapshots) joined with their encounter count + most-recent
 * encounter. Used by the doctor's Patients directory.
 *
 * Returns an array of:
 *   {
 *     id, displayName, age, sex, phone, language, mrn,
 *     encounterCount,
 *     lastEncounterId, lastEncounterState, lastEncounterAt,
 *     lastEncounterDoctor, lastEncounterDepartment,
 *   }
 *
 * Patients with zero encounters still appear (so newly-created patients
 * surface even before their first appointment fires).
 */
export function listPatientsWithEncounterStats() {
  const patientsMap = readJson(PATIENTS_PATH, {});
  const encsMap = loadEncounters();
  const encs = Object.values(encsMap);

  // Group encounters by patientId.
  const encsByPid = new Map();
  for (const e of encs) {
    const pid = e.subject?.reference?.replace(/^Patient\//, '') || null;
    if (!pid) continue;
    if (!encsByPid.has(pid)) encsByPid.set(pid, []);
    encsByPid.get(pid).push(e);
  }

  // Make sure every patient referenced by an encounter exists in the
  // output even if the standalone Patient store doesn't have a row for
  // them yet (e.g. the appointment created the snapshot directly).
  const out = new Map();
  for (const p of Object.values(patientsMap)) {
    out.set(p.id, {
      id: p.id,
      displayName: p.name?.[0]?.text || 'Patient',
      age: p._healther?.age || null,
      sex: p.gender === 'female' ? 'F' : p.gender === 'male' ? 'M' : '',
      phone: (p.telecom || []).find((t) => t.system === 'phone')?.value || '',
      language: p._healther?.language || 'hi',
      mrn: (p.identifier || []).find((i) => i.value)?.value || '',
    });
  }
  for (const [pid, list] of encsByPid.entries()) {
    if (!out.has(pid)) {
      // Pull a snapshot from the first encounter to fabricate a minimal entry.
      const ps = list[0]._healther?.patientSnapshot || {};
      out.set(pid, {
        id: pid,
        displayName: ps.displayName || list[0].subject?.display || 'Patient',
        age: ps.age || null,
        sex: ps.sex || '',
        phone: ps.phone || '',
        language: ps.language || 'hi',
        mrn: ps.mrn || ('UH-' + String(pid).slice(-8).toUpperCase()),
      });
    }
  }

  for (const [pid, info] of out.entries()) {
    const list = (encsByPid.get(pid) || []).slice().sort((a, b) =>
      String(b.period?.start || b.meta?.lastUpdated || '').localeCompare(
        String(a.period?.start || a.meta?.lastUpdated || '')));
    info.encounterCount = list.length;
    const latest = list[0] || null;
    info.lastEncounterId = latest?.id || null;
    info.lastEncounterState = latest ? getStateFromEncounter(latest) : null;
    info.lastEncounterAt = latest?.period?.start
      || latest?._healther?.appointmentSnapshot?.start
      || latest?.meta?.lastUpdated
      || null;
    info.lastEncounterDoctor = latest?._healther?.appointmentSnapshot?.doctorDisplay || '';
    info.lastEncounterDepartment = latest?._healther?.appointmentSnapshot?.department || '';
    // Backfill MRN from encounter snapshot when the Patient row didn't have one.
    if (!info.mrn && latest?._healther?.patientSnapshot?.mrn) {
      info.mrn = latest._healther.patientSnapshot.mrn;
    }
    if (!info.mrn) info.mrn = 'UH-' + String(pid).slice(-8).toUpperCase();
  }

  return Array.from(out.values()).sort((a, b) =>
    String(a.displayName || '').localeCompare(String(b.displayName || ''), 'en', { sensitivity: 'base' }));
}

// ── Express handlers ───────────────────────────────────────────────────────
export function mountStateMachineRoutes(router) {
  router.post('/encounters', async (req, res) => {
    try {
      const { patient, appointment } = req.body || {};
      if (!patient?.id || !patient?.displayName) {
        return res.status(400).json({ error: 'patient.id and patient.displayName required' });
      }
      const enc = await createEncounter({ patient, appointment });
      res.json({ encounter: enc, state: STATES.DRAFT });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/encounters/:id', (req, res) => {
    const enc = getEncounter(req.params.id);
    if (!enc) return res.status(404).json({ error: 'not found' });
    res.json({ encounter: enc, state: getStateFromEncounter(enc) });
  });

  router.post('/encounters/:id/state/:target', async (req, res) => {
    try {
      const result = await transition(req.params.id, req.params.target, {
        actor: req.body?.actor || 'System',
        activity: req.body?.activity,
        reason: req.body?.reason,
        entity: req.body?.entity,
      });
      res.json({ encounter: result.encounter, state: getStateFromEncounter(result.encounter), transitioned: result.transitioned });
    } catch (e) {
      if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
      if (e.code === 'BAD_TRANSITION') return res.status(400).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/encounters/:id/history', (req, res) => {
    res.json({ encounterId: req.params.id, provenance: listProvenance(req.params.id) });
  });
}
