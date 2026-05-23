/**
 * Map a (v2) extraction payload to FHIR R4 resources and write them to Medplum.
 * See docs/AI_REVIEW_BUILDOUT.md §6 for the canonical mapping table.
 *
 * Each resource carries `derivedFrom: Composition/{id}` so the audit chain stays
 * intact, and the Composition is patched with an `entry[]` listing all created
 * resources at the end. Failures on any one resource are logged and skipped —
 * the Composition still signs, the local session store still has the fact.
 */
import {
  normalizeVital, normalizeSymptom, normalizeMedication, normalizePlan,
} from './session-store.mjs';
import { snapDrugName, snapPhraseDrugs } from './clinical-dictionary.mjs';
import { enqueueFailedWrite } from './medplum-retry-queue.mjs';

const VITAL_LOINC = {
  bp:      { code: '85354-9', display: 'Blood pressure panel',
             componentSystolic:  { code: '8480-6', display: 'Systolic blood pressure', unit: 'mm[Hg]' },
             componentDiastolic: { code: '8462-4', display: 'Diastolic blood pressure', unit: 'mm[Hg]' } },
  hr:      { code: '8867-4',  display: 'Heart rate',                unit: '/min',     unitDisplay: 'bpm' },
  temp:    { code: '8310-5',  display: 'Body temperature',          unit: 'Cel',      unitDisplay: '°C' },
  spo2:    { code: '59408-5', display: 'Oxygen saturation',         unit: '%',        unitDisplay: '%' },
  rr:      { code: '9279-1',  display: 'Respiratory rate',          unit: '/min',     unitDisplay: '/min' },
  glucose: { code: '2345-7',  display: 'Glucose',                   unit: 'mg/dL',    unitDisplay: 'mg/dL' },
  weight:  { code: '29463-7', display: 'Body weight',               unit: 'kg',       unitDisplay: 'kg' },
  pain:    { code: '38208-5', display: 'Pain severity score',       unit: '{score}',  unitDisplay: 'score' },
};

const VITAL_SIGNS_KINDS = new Set(['bp', 'hr', 'temp', 'spo2', 'rr', 'weight']);

/**
 * @returns {Promise<{
 *   created: { observations: string[], medications: string[], carePlanId: string|null },
 *   failures: Array<{ kind: string, message: string }>,
 * }>}
 */
export async function writeExtractionToMedplum(medplum, {
  extraction, patientId, encounterId, compositionId, when,
}) {
  const created = { observations: [], medications: [], carePlanId: null };
  const failures = [];
  if (!medplum || !extraction || !compositionId || !patientId) return { created, failures };

  const at = when || new Date().toISOString();
  const subject = { reference: `Patient/${patientId}` };
  const encounter = encounterId ? { reference: `Encounter/${encounterId}` } : undefined;
  const derivedFrom = [{ reference: `Composition/${compositionId}` }];

  const vitals = Array.isArray(extraction.vitals) ? extraction.vitals.map(normalizeVital) : [];
  const symptoms = Array.isArray(extraction.symptoms) ? extraction.symptoms.map(normalizeSymptom) : [];
  const medications = Array.isArray(extraction.medications) ? extraction.medications.map(normalizeMedication) : [];
  const plan = Array.isArray(extraction.plan) ? extraction.plan.map(normalizePlan) : [];

  for (const v of vitals) {
    // Use the speaker-resolved effectiveAt (e.g. "fever two hours ago") if
    // present so the Observation lands at the right moment on the timeline.
    const vAt = v.effectiveAt || at;
    const obs = vitalToObservation(v, { subject, encounter, at: vAt, derivedFrom });
    if (!obs) continue;
    try {
      const r = await medplum.createResource(obs);
      created.observations.push(r.id);
    } catch (e) {
      failures.push({ kind: `vital:${v.kind}`, message: e.message });
      // Durable retry: never silently drop a clinical fact. The queue
      // replays this in the background once Medplum can accept it
      // (e.g. once the patient subject reference resolves).
      enqueueFailedWrite(obs, {
        patientId, compositionId, kind: `vital:${v.kind}`, error: e.message,
      });
    }
  }

  for (const s of symptoms) {
    const sAt = s.effectiveAt || at;
    const obs = symptomToObservation(s, { subject, encounter, at: sAt, derivedFrom });
    try {
      const r = await medplum.createResource(obs);
      created.observations.push(r.id);
    } catch (e) {
      failures.push({ kind: 'symptom', message: e.message });
      enqueueFailedWrite(obs, {
        patientId, compositionId, kind: 'symptom', error: e.message,
      });
    }
  }

  for (const m of medications) {
    const mAt = m.effectiveAt || at;
    const ms = medicationToStatement(m, { subject, encounter, at: mAt, derivedFrom });
    try {
      const r = await medplum.createResource(ms);
      created.medications.push(r.id);
      // For "change" or "stop" actions, supersede any prior active
      // MedicationStatement for the same drug on this patient so the
      // chart doesn't simultaneously show "Paracetamol 1 g IV BD" and
      // "Paracetamol 500 mg PO PRN for fever" both as active. Best-effort —
      // a failure here doesn't block the new statement from being written.
      if (m.action === 'change' || m.action === 'stop') {
        try {
          await supersedePriorActive(medplum, {
            patientId,
            drugName: m.name,
            newStatementId: r.id,
            action: m.action,
            when: mAt,
          });
        } catch (e) {
          failures.push({ kind: `supersede:${m.name}`, message: e.message });
        }
      }
    } catch (e) {
      failures.push({ kind: 'medication', message: e.message });
      enqueueFailedWrite(ms, {
        patientId, compositionId, kind: `medication:${m.name || 'unknown'}`, error: e.message,
      });
    }
  }

  if (plan.length) {
    const cp = planToCarePlan(plan, { subject, encounter, at, supportingComposition: compositionId });
    try {
      const r = await medplum.createResource(cp);
      created.carePlanId = r.id;
    } catch (e) {
      failures.push({ kind: 'careplan', message: e.message });
      enqueueFailedWrite(cp, {
        patientId, compositionId, kind: 'careplan', error: e.message,
      });
    }
  }

  // Patch the Composition with an entry[] section listing all created resources
  // so the round is one navigable graph.
  try {
    const comp = await medplum.readResource('Composition', compositionId);
    const entries = [
      ...created.observations.map((id) => ({ reference: `Observation/${id}` })),
      ...created.medications.map((id) => ({ reference: `MedicationStatement/${id}` })),
      ...(created.carePlanId ? [{ reference: `CarePlan/${created.carePlanId}` }] : []),
    ];
    if (entries.length) {
      const sections = Array.isArray(comp.section) ? [...comp.section] : [];
      const existing = sections.find((s) => s.title === 'Structured facts');
      if (existing) {
        existing.entry = entries;
      } else {
        sections.push({ title: 'Structured facts', entry: entries });
      }
      await medplum.updateResource({ ...comp, section: sections });
    }
  } catch (e) {
    failures.push({ kind: 'composition-patch', message: e.message });
  }

  return { created, failures };
}

/* --------------------------------------------------------------------- */
/* Resource builders                                                      */
/* --------------------------------------------------------------------- */

function vitalToObservation(v, { subject, encounter, at, derivedFrom }) {
  const meta = VITAL_LOINC[v.kind];
  const isVitalSigns = VITAL_SIGNS_KINDS.has(v.kind);
  const obs = {
    resourceType: 'Observation',
    status: 'final',
    category: [{
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/observation-category',
        code: isVitalSigns ? 'vital-signs' : (v.kind === 'pain' ? 'survey' : 'exam'),
        display: isVitalSigns ? 'Vital Signs' : (v.kind === 'pain' ? 'Survey' : 'Exam'),
      }],
    }],
    code: meta
      ? { coding: [{ system: 'http://loinc.org', code: meta.code, display: meta.display }],
          text: v.text || meta.display }
      : { text: v.text || 'Vital' },
    subject,
    encounter,
    effectiveDateTime: at,
    derivedFrom,
  };

  if (v.kind === 'bp') {
    if (v.value == null && v.valueDiastolic == null) return null;
    obs.component = [];
    if (v.value != null) {
      obs.component.push({
        code: { coding: [{ system: 'http://loinc.org', code: meta.componentSystolic.code, display: meta.componentSystolic.display }] },
        valueQuantity: { value: v.value, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: meta.componentSystolic.unit },
      });
    }
    if (v.valueDiastolic != null) {
      obs.component.push({
        code: { coding: [{ system: 'http://loinc.org', code: meta.componentDiastolic.code, display: meta.componentDiastolic.display }] },
        valueQuantity: { value: v.valueDiastolic, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: meta.componentDiastolic.unit },
      });
    }
    return obs;
  }

  if (v.kind === 'pain') {
    if (v.value == null) return null;
    obs.valueInteger = Math.round(v.value);
    return obs;
  }

  if (v.kind === 'other' || !meta) {
    if (v.value != null) {
      obs.valueQuantity = { value: v.value, unit: v.unit || '' };
    } else if (v.text) {
      obs.valueString = v.text;
    } else {
      return null;
    }
    return obs;
  }

  if (v.value == null) return null;
  obs.valueQuantity = {
    value: v.value,
    unit: v.unit || meta.unitDisplay || '',
    system: 'http://unitsofmeasure.org',
    code: meta.unit,
  };
  return obs;
}

function symptomToObservation(s, { subject, encounter, at, derivedFrom }) {
  const note = [];
  if (s.severity != null) note.push(`Severity ${s.severity}/10`);
  if (s.onset) note.push(`Onset: ${s.onset}`);
  return {
    resourceType: 'Observation',
    status: 'final',
    category: [{
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/observation-category',
        code: 'exam', display: 'Exam',
      }],
    }],
    code: { text: s.name || s.text || 'Symptom' },
    subject,
    encounter,
    effectiveDateTime: at,
    valueInteger: Number.isFinite(s.severity) ? s.severity : undefined,
    note: note.length ? [{ text: note.join(' · ') }] : undefined,
    derivedFrom,
  };
}

function medicationToStatement(m, { subject, encounter, at, derivedFrom }) {
  // Snap the drug name + natural phrase against the clinical dictionary
  // before they hit Medplum so a mistranscribed "pentacid" becomes the
  // canonical "Pantocid" in the chart.
  const snappedName = snapDrugName(m.name) || m.name;
  const snappedText = m.text ? snapPhraseDrugs(m.text) : m.text;
  const status = m.action === 'stop' ? 'stopped'
    : m.action === 'review' ? 'on-hold'
    : 'active';
  const dosageText = [m.dose, m.route, m.frequency].filter(Boolean).join(' ');
  // Conditional / PRN dose? FHIR has dedicated semantics for "as needed":
  //   - dosage[0].asNeededBoolean = true if there's a trigger
  //   - dosage[0].asNeededCodeableConcept.text = "for fever" (when known)
  // We keep both to maximise interoperability and to make the timeline UI's
  // job easier (reading back without parsing free-text notes).
  const hasTrigger = !!(m.condition && String(m.condition).trim());
  const doseObj = (dosageText || m.route || m.frequency || hasTrigger)
    ? [{
        text: dosageText || undefined,
        route: m.route ? { text: m.route } : undefined,
        timing: m.frequency ? { code: { text: m.frequency } } : undefined,
        ...(hasTrigger ? {
          asNeededBoolean: true,
          asNeededCodeableConcept: { text: String(m.condition).trim() },
        } : {}),
      }]
    : undefined;
  // FHIR notes — first line carries the action; second line preserves the
  // speaker's natural phrasing; third line (optional) carries the trigger so
  // the timeline can render it back inline even before it parses dosage.
  const notes = [{ text: `Action: ${m.action}` }];
  if (snappedText && String(snappedText).trim()) {
    notes.push({ text: `Phrase: ${String(snappedText).trim()}` });
  }
  if (hasTrigger) {
    notes.push({ text: `Trigger: ${String(m.condition).trim()}` });
  }
  return {
    resourceType: 'MedicationStatement',
    status,
    // Keep the medication name canonical — dose / route / frequency live in
    // `dosage` below. Avoids the timeline showing "Pantocid 40 mg · 40 mg".
    medicationCodeableConcept: { text: snappedName || snappedText || 'Medication' },
    subject,
    context: encounter,
    effectiveDateTime: at,
    dosage: doseObj,
    note: notes,
    derivedFrom,
  };
}

/**
 * Find any existing active `MedicationStatement` on this patient for the same
 * drug name and mark it superseded by the newly-created statement.
 *
 * - For `action=change`: prior status → 'completed' (FHIR vocabulary for
 *   "the order is no longer current because the regimen has been replaced").
 * - For `action=stop`:   prior status → 'stopped'.
 *
 * Match rule: case-insensitive equality on the canonical name (the
 * `medicationCodeableConcept.text` field). We deliberately do NOT match on
 * dose/route/frequency — a "change" in any of those is the whole point.
 *
 * Skipped silently when no prior active statement is found.
 */
async function supersedePriorActive(medplum, { patientId, drugName, newStatementId, action, when }) {
  if (!patientId || !drugName || !newStatementId) return;
  const subj = `Patient/${patientId}`;
  const bundle = await medplum.search(
    'MedicationStatement',
    `subject=${subj}&status=active&_count=20&_sort=-_lastUpdated`,
  ).catch(() => null);
  const candidates = Array.isArray(bundle?.entry) ? bundle.entry.map((e) => e.resource).filter(Boolean) : [];
  const target = drugName.trim().toLowerCase();
  for (const ms of candidates) {
    if (ms.id === newStatementId) continue;
    const name = String(ms.medicationCodeableConcept?.text || '').trim().toLowerCase();
    if (!name || name !== target) continue;
    const newStatus = action === 'stop' ? 'stopped' : 'completed';
    const note = Array.isArray(ms.note) ? [...ms.note] : [];
    note.push({ text: `Superseded by MedicationStatement/${newStatementId} (${action}) at ${when}` });
    try {
      await medplum.updateResource({
        ...ms,
        status: newStatus,
        note,
        effectivePeriod: {
          ...(ms.effectivePeriod || {}),
          end: when,
        },
      });
    } catch (e) {
      // Bubble up as part of failures via the caller.
      throw new Error(`failed to supersede MedicationStatement/${ms.id}: ${e.message}`);
    }
  }
}

function planToCarePlan(planItems, { subject, encounter, at, supportingComposition }) {
  return {
    resourceType: 'CarePlan',
    status: 'active',
    intent: 'plan',
    subject,
    encounter,
    period: { start: at },
    activity: planItems.map((p) => ({
      detail: {
        status: 'scheduled',
        description: p.text,
        scheduledTiming: p.dueIn ? { code: { text: p.dueIn } } : undefined,
        kind: p.category ? undefined : undefined,
      },
    })),
    supportingInfo: [{ reference: `Composition/${supportingComposition}` }],
  };
}
