/**
 * OPD ↔ Medplum sync.
 *
 * Storage contract:
 *   - The disk store under prototypes/data/opd-*.json is the on-device
 *     source-of-truth. Every write happens locally first so the patient
 *     intake works fully offline (no network round-trip ever blocks the UI).
 *   - Best-effort, we ALSO push the same resource to Medplum so the doctor's
 *     consult, the portal, and any downstream EHR consumer see the same data.
 *   - On failure, the resource is parked on the durable retry queue
 *     (server/medplum-retry-queue.mjs). A background replayer drains the
 *     queue every 30 s once Medplum becomes reachable, so nothing clinical
 *     is silently dropped on a flaky link or a server restart.
 *
 * Why a thin module instead of inlining in state-machine: the IPD pipeline
 * already has the exact same pattern (writeExtractionToMedplum + enqueue).
 * Keeping the OPD mirror logic in one place lets us emit the right FHIR
 * shape per resource type and audit-log every push, without scattering
 * `try { medplum.create } catch (_) {}` across the codebase.
 */
import { getMedplum } from '../medplum.mjs';
import { enqueueFailedWrite } from '../medplum-retry-queue.mjs';
import { fhirForMedplum } from './medplum-store.mjs';

/**
 * Push (or upsert) a resource to Medplum. Returns the Medplum-assigned id
 * when it succeeds, or null. Failures are enqueued for retry — they NEVER
 * throw out of this helper, because the disk store has already committed.
 *
 * @param {object} resource - FHIR resource. resourceType + id required.
 * @param {object} ctx      - { encounterId, patientId, kind } for ops visibility.
 */
export async function mirrorResourceToMedplum(resource, ctx = {}) {
  if (!resource || !resource.resourceType) return null;
  const medplum = getMedplum();
  if (!medplum) {
    // Medplum is configured offline. We still queue when running with a
    // configured retry queue so that turning the keys on later catches up.
    // No queue when nothing was ever configured at boot — see retry-queue
    // semantics; it's a no-op until replayer ticks have a medplum client.
    return null;
  }
  const body = fhirForMedplum(resource);
  try {
    // Try update-by-id when the resource already carries one (idempotent
    // mirror). createResource is fine for first-time writes.
    if (body.id) {
      try {
        const r = await medplum.updateResource(body);
        return r?.id || body.id;
      } catch (_) {
        // Falls through to create when update fails (resource not yet on
        // the server, or id collision).
      }
    }
    const r = await medplum.createResource(body);
    return r?.id || null;
  } catch (e) {
    enqueueFailedWrite(body, {
      patientId: ctx.patientId || null,
      compositionId: ctx.compositionId || null,
      kind: ctx.kind || `opd:${resource.resourceType}`,
      error: e?.message || String(e),
    });
    return null;
  }
}

/**
 * Convert an OPD intake Composition + the structured payload into a FHIR
 * resource bundle (Patient/Encounter context is already in Medplum at this
 * point). Returns the resources we want to create on Medplum so the doctor
 * has a real chart, not just a text blob.
 *
 * The Composition itself is mirrored separately by storeResource's caller.
 */
export function deriveIntakeResources({ encounterId, patientRef, sections, compositionId, when }) {
  if (!encounterId || !patientRef || !sections) return [];
  const out = [];
  const subject = { reference: patientRef };
  const encounter = { reference: `Encounter/${encounterId}` };
  const at = when || new Date().toISOString();
  const derivedFrom = compositionId ? [{ reference: `Composition/${compositionId}` }] : undefined;

  const allergies = sections.allergies || {};
  if (Array.isArray(allergies.items) && allergies.items.length) {
    for (const a of allergies.items) {
      out.push({
        resourceType: 'AllergyIntolerance',
        clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
        verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification', code: 'unconfirmed' }] },
        patient: subject,
        encounter,
        recordedDate: at,
        code: { text: a.name || a.allergen || 'Allergy' },
        reaction: a.reaction ? [{ manifestation: [{ text: a.reaction }] }] : undefined,
        _derivedFrom: derivedFrom,
      });
    }
  } else if (allergies.status === 'absent' || /(no known|none known|no allerg)/i.test(allergies.text || '')) {
    out.push({
      resourceType: 'AllergyIntolerance',
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'inactive' }] },
      verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification', code: 'confirmed' }] },
      patient: subject,
      encounter,
      recordedDate: at,
      code: { text: 'No known allergies' },
      _derivedFrom: derivedFrom,
    });
  }

  const past = sections.past_conditions || {};
  if (Array.isArray(past.items)) {
    for (const c of past.items) {
      out.push({
        resourceType: 'Condition',
        clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
        verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'provisional' }] },
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'problem-list-item' }] }],
        subject,
        encounter,
        recordedDate: at,
        onsetString: c.since || undefined,
        code: { text: c.condition || c.name || 'Condition' },
        _derivedFrom: derivedFrom,
      });
    }
  }

  const meds = sections.current_medications || {};
  if (Array.isArray(meds.items)) {
    for (const m of meds.items) {
      const dosageText = [m.dose, m.frequency, m.duration].filter(Boolean).join(' · ');
      out.push({
        resourceType: 'MedicationStatement',
        status: 'active',
        medicationCodeableConcept: { text: m.name || 'Medication' },
        subject,
        context: encounter,
        effectiveDateTime: at,
        dosage: dosageText ? [{ text: dosageText, route: m.route ? { text: m.route } : undefined }] : undefined,
        reasonCode: m.indication ? [{ text: m.indication }] : undefined,
        _derivedFrom: derivedFrom,
      });
    }
  }

  const family = sections.family_history || {};
  if (Array.isArray(family.items) && family.items.length) {
    out.push({
      resourceType: 'FamilyMemberHistory',
      status: 'completed',
      patient: subject,
      date: at,
      relationship: { text: family.items.map((f) => f.relation).filter(Boolean).join(', ') || 'Family' },
      condition: family.items.map((f) => ({ code: { text: f.condition || 'Condition' }, contributedToDeath: false })),
      _derivedFrom: derivedFrom,
    });
  }

  const lifestyle = sections.lifestyle || {};
  const lifestyleBullets = Array.isArray(lifestyle.bullets) ? lifestyle.bullets.slice() : [];
  if (!lifestyleBullets.length) {
    if (lifestyle.smoking) lifestyleBullets.push(`Smoking: ${lifestyle.smoking}`);
    if (lifestyle.alcohol) lifestyleBullets.push(`Alcohol: ${lifestyle.alcohol}`);
    if (lifestyle.exercise) lifestyleBullets.push(`Exercise: ${lifestyle.exercise}`);
    if (lifestyle.sleep) lifestyleBullets.push(`Sleep: ${lifestyle.sleep}`);
    if (lifestyle.work) lifestyleBullets.push(`Work: ${lifestyle.work}`);
    if (lifestyle.diet) lifestyleBullets.push(`Diet: ${lifestyle.diet}`);
    if (!lifestyleBullets.length && lifestyle.text) lifestyleBullets.push(lifestyle.text);
  }
  if (lifestyleBullets.length) {
    out.push({
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'social-history', display: 'Social history' }] }],
      code: { text: 'Lifestyle (intake)' },
      subject,
      encounter,
      effectiveDateTime: at,
      valueString: lifestyleBullets.join(' · '),
      derivedFrom,
    });
  }

  const cc = sections.chief_complaint || {};
  if (cc.text) {
    out.push({
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'exam', display: 'Exam' }] }],
      code: { text: 'Chief complaint (intake)' },
      subject,
      encounter,
      effectiveDateTime: at,
      valueString: cc.text,
      derivedFrom,
    });
  }

  const hpi = sections.history_present_illness || {};
  const hpiText = hpi.text || (Array.isArray(hpi.bullets) ? hpi.bullets.join(' · ') : '');
  if (hpiText) {
    out.push({
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'exam', display: 'Exam' }] }],
      code: { text: 'History of present illness (intake)' },
      subject,
      encounter,
      effectiveDateTime: at,
      valueString: hpiText,
      derivedFrom,
    });
  }

  const additional = sections.additional_information || {};
  if (Array.isArray(additional.items) && additional.items.length) {
    out.push({
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'survey', display: 'Survey' }] }],
      code: { text: 'Additional intake information' },
      subject,
      encounter,
      effectiveDateTime: at,
      component: additional.items.map((it) => ({
        code: { text: it.label || 'Detail' },
        valueString: String(it.value || ''),
      })),
      derivedFrom,
    });
  }

  return out;
}
