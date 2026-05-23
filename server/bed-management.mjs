/**
 * Bed-centric enrolment and lifecycle.
 *
 * The bedside tablet is anchored to a *bed*, not a patient. The bed is the
 * stable identity (e.g. "ICU-3", "GM-3B-12") and patients come and go.
 *
 * This module owns:
 *   - The local bed registry (file-backed JSON, one file per bed under
 *     `prototypes/data/session/beds/<bedId>.json`). It records which patient
 *     is currently admitted, when they were admitted, and the signboard fields
 *     (day-of-stay, primary condition, attending) that the bedside topbar
 *     reads.
 *   - The Medplum side: ensure a `Location` per bed, find/create a `Patient`
 *     by MRN, open an `Encounter` linking the patient to the bed Location.
 *
 * Falls back to local-only when Medplum is offline so the demo flow still
 * works.
 *
 * Companion routes live in `api-routes.mjs` under `/api/v1/beds/...`.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getMedplum } from './medplum.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'prototypes', 'data', 'session', 'beds');

function ensureDirs() {
  fs.mkdirSync(DIR, { recursive: true });
}
ensureDirs();

function safeId(id) {
  return String(id || '').replace(/[^a-z0-9_-]/gi, '_');
}

function bedFile(bedId) {
  return path.join(DIR, `${safeId(bedId)}.json`);
}

/** Read the local bed registry entry. Returns null when the bed is unknown. */
export function readBed(bedId) {
  const p = bedFile(bedId);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function writeBed(bedId, payload) {
  fs.writeFileSync(bedFile(bedId), JSON.stringify(payload, null, 2), 'utf8');
}

/** List every bed we know about locally. */
export function listBeds() {
  if (!fs.existsSync(DIR)) return [];
  const out = [];
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
      out.push(j);
    } catch (_) {}
  }
  // Newest activity first.
  out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return out;
}

function patientIdFromAdmit(payload) {
  // Prefer the explicit one if the operator typed it; otherwise derive a
  // stable, URL-safe id from MRN (preferred) or display name.
  if (payload.patientId && /^[a-z0-9_-]+$/i.test(String(payload.patientId).trim())) {
    return String(payload.patientId).trim();
  }
  const seed = (payload.mrn || payload.displayName || '').toString().trim();
  if (!seed) return `pt-${crypto.randomBytes(3).toString('hex')}`;
  return seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || `pt-${crypto.randomBytes(3).toString('hex')}`;
}

async function ensureBedLocation(medplum, { bedId, label, ward }) {
  if (!medplum) return null;
  try {
    const found = await medplum.searchOne(
      'Location',
      `identifier=https://healther.io/bed|${bedId}`,
    );
    if (found) return found;
  } catch (_) {}
  try {
    return await medplum.createResource({
      resourceType: 'Location',
      status: 'active',
      name: label || `Bed ${bedId}`,
      identifier: [
        { system: 'https://healther.io/bed', value: bedId },
      ],
      physicalType: {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
          code: 'bd',
          display: 'Bed',
        }],
      },
      ...(ward ? { description: ward } : {}),
    });
  } catch (e) {
    console.warn('[bed] ensureBedLocation failed:', e.message);
    return null;
  }
}

export async function findOrCreatePatient(medplum, payload) {
  if (!medplum) return null;
  const mrn = (payload.mrn || '').toString().trim();
  if (mrn) {
    try {
      const hit = await medplum.searchOne(
        'Patient',
        `identifier=https://healther.io/mrn|${encodeURIComponent(mrn)}`,
      );
      if (hit) return hit;
    } catch (_) {}
  }
  try {
    return await medplum.createResource({
      resourceType: 'Patient',
      ...(payload.displayName ? { name: [{ text: payload.displayName }] } : {}),
      ...(payload.sex ? { gender: payload.sex === 'M' ? 'male' : payload.sex === 'F' ? 'female' : 'unknown' } : {}),
      ...(payload.birthDate ? { birthDate: payload.birthDate } : {}),
      identifier: mrn ? [{ system: 'https://healther.io/mrn', value: mrn }] : [],
      extension: [
        ...(payload.primaryCondition ? [{
          url: 'http://healther.io/fhir/StructureDefinition/primary-condition-summary',
          valueString: payload.primaryCondition,
        }] : []),
        ...(payload.attendingDisplay ? [{
          url: 'http://healther.io/fhir/StructureDefinition/attending-practitioner-name',
          valueString: payload.attendingDisplay,
        }] : []),
        ...(typeof payload.admissionDay === 'number' && payload.admissionDay > 0 ? [{
          url: 'http://healther.io/fhir/StructureDefinition/admission-day',
          valueInteger: payload.admissionDay,
        }] : []),
      ],
    });
  } catch (e) {
    console.warn('[bed] findOrCreatePatient failed:', e.message);
    return null;
  }
}

async function openEncounter(medplum, { patient, bedLocation, ward, admittedAt }) {
  if (!medplum || !patient) return null;
  try {
    return await medplum.createResource({
      resourceType: 'Encounter',
      status: 'in-progress',
      class: {
        system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
        code: 'IMP',
        display: 'inpatient encounter',
      },
      subject: { reference: `Patient/${patient.id}` },
      period: { start: admittedAt },
      ...(bedLocation ? {
        location: [{
          location: { reference: `Location/${bedLocation.id}`, display: bedLocation.name },
          status: 'active',
          period: { start: admittedAt },
        }],
      } : {}),
      ...(ward ? { serviceProvider: { display: ward } } : {}),
    });
  } catch (e) {
    console.warn('[bed] openEncounter failed:', e.message);
    return null;
  }
}

/**
 * Admit a patient to a bed.
 *
 * `payload` shape:
 *   {
 *     bedId, bedLabel, ward, department,
 *     mrn, displayName, sex ('M'|'F'|'U'), ageYears, birthDate,
 *     primaryCondition, allergyLabel,
 *     attendingDisplay, admissionDateLabel, admissionDay (default 1),
 *     patientId (optional explicit slug)
 *   }
 *
 * Returns the new local bed entry. Always succeeds locally; FHIR-side IDs
 * are populated only when Medplum is reachable.
 */
export async function admitPatientToBed(payload) {
  if (!payload || !payload.bedId) {
    throw new Error('bedId is required');
  }
  const bedId = String(payload.bedId).trim();
  const now = new Date().toISOString();
  // Local fallback id (used when Medplum is offline). When Medplum is up, we
  // override `patientId` below with the Medplum-assigned UUID so every
  // downstream FHIR write/read references a Patient that actually exists.
  let patientId = patientIdFromAdmit(payload);

  let medplumPatientId = null;
  let medplumEncounterId = null;
  let medplumLocationId = null;
  const fhirFailures = [];
  const medplum = getMedplum();
  if (medplum) {
    try {
      const loc = await ensureBedLocation(medplum, {
        bedId,
        label: payload.bedLabel || `Bed ${bedId}`,
        ward: payload.ward,
      });
      medplumLocationId = loc?.id || null;
      const pat = await findOrCreatePatient(medplum, payload);
      medplumPatientId = pat?.id || null;
      // Use the Medplum patient UUID as the canonical patientId so FHIR
      // writes from /api/v1/extract land on the real Patient resource.
      if (medplumPatientId) patientId = medplumPatientId;
      const enc = await openEncounter(medplum, {
        patient: pat,
        bedLocation: loc,
        ward: payload.ward,
        admittedAt: now,
      });
      medplumEncounterId = enc?.id || null;
    } catch (e) {
      fhirFailures.push({ message: e.message });
    }
  }

  // If the operator picked an MRN that already had a stable patientId locally,
  // prefer that — keeps the local cache aligned across re-admissions.
  const entry = {
    bedId,
    bedLabel: payload.bedLabel || `Bed ${bedId}`,
    ward: payload.ward || null,
    department: payload.department || null,
    patientId,
    patient: {
      id: patientId,
      mrn: payload.mrn || null,
      displayName: payload.displayName || null,
      sex: payload.sex || null,
      ageYears: typeof payload.ageYears === 'number' ? payload.ageYears : null,
      birthDate: payload.birthDate || null,
      primaryCondition: payload.primaryCondition || null,
      allergyLabel: payload.allergyLabel || null,
      attendingDisplay: payload.attendingDisplay || null,
    },
    admissionDateLabel: payload.admissionDateLabel
      || new Date(now).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    admissionDay: typeof payload.admissionDay === 'number' && payload.admissionDay > 0
      ? payload.admissionDay
      : 1,
    admittedAt: now,
    updatedAt: now,
    medplum: {
      patientId: medplumPatientId,
      encounterId: medplumEncounterId,
      locationId: medplumLocationId,
    },
    history: [
      ...(readBed(bedId)?.history || []),
      {
        action: 'admit',
        at: now,
        patientId,
        displayName: payload.displayName || null,
        mrn: payload.mrn || null,
      },
    ],
    fhirFailures,
  };
  writeBed(bedId, entry);
  return entry;
}

/**
 * Mark the bed as empty. The patient's clinical record is NOT deleted —
 * `clearEvents` for the patient happens via the existing
 * /patient/:id/discharge route. This one just unbinds the bed.
 */
export function dischargeBed(bedId) {
  const cur = readBed(bedId);
  if (!cur) return null;
  const now = new Date().toISOString();
  const next = {
    ...cur,
    patientId: null,
    patient: null,
    admittedAt: null,
    updatedAt: now,
    medplum: { ...(cur.medplum || {}), patientId: null, encounterId: null },
    history: [
      ...(cur.history || []),
      { action: 'discharge', at: now, patientId: cur.patientId || null },
    ],
  };
  writeBed(bedId, next);
  return next;
}

/**
 * Look up the current bed for a given patientId by scanning the registry.
 * Useful when a screen knows the patient but wants to display the bed pill.
 */
export function bedForPatient(patientId) {
  const safe = String(patientId || '').trim();
  if (!safe) return null;
  for (const b of listBeds()) {
    if (b.patientId === safe) return b;
  }
  return null;
}
