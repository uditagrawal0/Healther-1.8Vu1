/**
 * Medplum-backed timeline reader.
 *
 * Treats Medplum as the source of truth for all clinical events on a patient.
 * Runs five FHIR searches in parallel (Composition, Observation,
 * MedicationStatement, CarePlan, DocumentReference) and projects each result
 * into the same shape produced by session-store::toTimelineEvent so the UI
 * code does not have to know whether a row came from Medplum or from the
 * local session JSON.
 *
 * Results are cached per-patient for 30 s in memory so the user does not pay
 * the FHIR search latency on every page hop. The session-store mirror is
 * still consulted for events <5 s old (race against FHIR search indexing).
 *
 * See WORKFLOW.md §15.
 */

import {
  vitalIconForKind,
  symptomIconForName,
  cleanMedicationName,
  medicationDisplayText,
  formatMedicationPhrase,
  medicationActionIcon,
  medicationActionVariant,
} from './event-icons.mjs';

const TTL_MS = 30_000;
const cache = new Map(); // patientId → { at, events }

/**
 * Composition statuses we accept onto the timeline. Drafts (`preliminary`,
 * `in-progress`, `entered-in-error`) are intentionally excluded so the
 * "AI draft · pending approval" banner never pollutes the verified record —
 * those drafts are still reachable from AI Review until they're signed.
 */
const ACCEPTED_COMP_STATUSES = new Set(['final', 'amended']);

const VITAL_LOINC_TO_KIND = {
  '8480-6': 'bp', '8462-4': 'bp', '85354-9': 'bp',
  '8867-4': 'hr',
  '8310-5': 'temp',
  '59408-5': 'spo2',
  '9279-1': 'rr',
  '2345-7': 'glucose',
  '29463-7': 'weight',
  '38208-5': 'pain',
};

const VITAL_KIND_LABELS = {
  bp: 'Blood pressure', hr: 'Heart rate', temp: 'Temperature',
  spo2: 'SpO₂', rr: 'Respiratory rate', glucose: 'Glucose',
  pain: 'Pain', weight: 'Weight', other: 'Vital',
};

function fmtTime(at) {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function isToday(at) {
  if (!at) return false;
  const d = new Date(at);
  const n = new Date();
  return d.getFullYear() === n.getFullYear()
    && d.getMonth() === n.getMonth()
    && d.getDate() === n.getDate();
}

function dayKeyFor(at) {
  if (!at) return 'day3';
  const d = new Date(at);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / 86400000);
  if (diff <= 0) return 'day3';
  if (diff === 1) return 'day2';
  return 'day1';
}

function authorOf(comp) {
  return comp?.author?.[0]?.display
    || comp?.author?.[0]?.reference?.replace(/^Practitioner\//, '')
    || 'Clinician';
}

function initials(name) {
  if (!name) return '';
  const parts = String(name).replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
}

function compositionToEvent(comp, derivedByComp) {
  // Drafts (preliminary / in-progress / cancelled / entered-in-error) never
  // make it to the timeline — see ACCEPTED_COMP_STATUSES above.
  if (!ACCEPTED_COMP_STATUSES.has(comp.status)) return null;
  const at = comp.date || comp.meta?.lastUpdated || new Date().toISOString();
  const author = authorOf(comp);
  const title = comp.title || comp.type?.text || 'Clinician event';
  const text = comp.section?.find((s) => s.title === 'Note')?.text?.div
    || comp.section?.[0]?.text?.div
    || '';
  const cleanedSummary = String(text || '').replace(/<[^>]+>/g, '').trim();
  const isQuickNote = /quick\s*note/i.test(comp.type?.text || comp.title || '');

  // For round Compositions, stitch the derived Observations / MedicationStatements /
  // CarePlan activities so every node — not just the latest — gets an
  // expandable details strip on the timeline.
  let chips = [];
  let details = null;
  if (!isQuickNote && derivedByComp) {
    const built = buildDetailsFromDerived(derivedByComp.get(comp.id) || {});
    chips = built.chips;
    details = built.details;
  }

  return {
    id: `Composition/${comp.id}`,
    sourceType: 'fhir',
    fhirId: comp.id,
    fhirResourceType: 'Composition',
    at,
    time: fmtTime(at),
    day: isToday(at) ? 'Today' : new Date(at).toDateString(),
    dayEmphasis: isToday(at),
    dayKey: dayKeyFor(at),
    state: 'verified',
    category: isQuickNote ? 'notes' : 'rounds',
    typeLabel: isQuickNote ? (comp.type?.text || 'Quick note') : (comp.type?.text || 'Signed event'),
    typeIcon: isQuickNote ? 'sticky-note' : 'stethoscope',
    title: isQuickNote ? (cleanedSummary.split(/[.\n]/)[0].slice(0, 80) || title) : title,
    summary: cleanedSummary,
    chips,
    details,
    meta: {
      text: `${author} · ${fmtTime(at)}`,
      avatar: initials(author),
      avatarBg: 'var(--verified-bg)',
      avatarColor: 'var(--verified-text)',
    },
  };
}

/**
 * Group the fetched FHIR derived resources by their parent Composition id
 * (read from `derivedFrom[*].reference` for Observation/MedicationStatement
 * and `supportingInfo[*].reference` for CarePlan). Returns
 *   Map<compositionId, { vitals: [], meds: [], symptoms: [], plan: [] }>
 * where each list is the *raw* FHIR resource — converted to chip rows lazily.
 */
function groupDerivedByComposition({ obs, meds, cps }, compAtMs = new Map()) {
  const map = new Map();
  const ensure = (id) => {
    if (!map.has(id)) map.set(id, { vitalsObs: [], medsResources: [], symptomsObs: [], planActivities: [] });
    return map.get(id);
  };
  const compIdOf = (refs) => {
    if (!Array.isArray(refs)) return null;
    for (const r of refs) {
      const ref = r?.reference || '';
      const m = ref.match(/^Composition\/([^?#/]+)/);
      if (m) return m[1];
    }
    return null;
  };
  // Skip retroactive items so the Composition row doesn't double-count them
  // (they're surfaced as standalone rows at their historical timestamp).
  const isWithinRound = (factAtIso, compId) => {
    if (!compAtMs?.has(compId)) return true;
    const factMs = Date.parse(factAtIso);
    const compMs = compAtMs.get(compId);
    if (!Number.isFinite(factMs)) return true;
    return Math.abs(factMs - compMs) < RETRO_THRESHOLD_MS;
  };

  for (const o of obs) {
    const compId = compIdOf(o.derivedFrom);
    if (!compId) continue;
    const at = o.effectiveDateTime || o.issued || o.meta?.lastUpdated;
    if (!isWithinRound(at, compId)) continue;
    const slot = ensure(compId);
    const isVitalSigns = o.category?.some((c) => c.coding?.some((cc) => cc.code === 'vital-signs'));
    const loinc = o.code?.coding?.find((c) => c.system === 'http://loinc.org')?.code;
    const looksVital = isVitalSigns || (loinc && VITAL_LOINC_TO_KIND[loinc]);
    if (looksVital) slot.vitalsObs.push(o);
    else slot.symptomsObs.push(o);
  }
  for (const m of meds) {
    const compId = compIdOf(m.derivedFrom);
    if (!compId) continue;
    const at = m.effectiveDateTime || m.dateAsserted || m.meta?.lastUpdated;
    if (!isWithinRound(at, compId)) continue;
    ensure(compId).medsResources.push(m);
  }
  for (const cp of cps) {
    const compId = compIdOf(cp.supportingInfo);
    if (!compId) continue;
    const slot = ensure(compId);
    for (const a of (Array.isArray(cp.activity) ? cp.activity : [])) {
      slot.planActivities.push(a);
    }
  }
  return map;
}

/**
 * Build the chips (with categories) + the per-category details list for a
 * round given the FHIR derived resources stitched against its Composition.
 */
function buildDetailsFromDerived(grp) {
  const vitals = [];
  for (const o of (grp.vitalsObs || [])) {
    const loinc = o.code?.coding?.find((c) => c.system === 'http://loinc.org')?.code;
    const kind = VITAL_LOINC_TO_KIND[loinc] || 'other';
    let label;
    if (kind === 'bp' && Array.isArray(o.component)) {
      const sys = o.component.find((c) => c.code?.coding?.some((cc) => cc.code === '8480-6'))?.valueQuantity?.value;
      const dia = o.component.find((c) => c.code?.coding?.some((cc) => cc.code === '8462-4'))?.valueQuantity?.value;
      label = sys != null && dia != null ? `BP ${sys}/${dia} mmHg` : (sys != null ? `BP ${sys} mmHg` : 'BP');
    } else if (o.valueQuantity?.value != null) {
      label = `${VITAL_KIND_LABELS[kind] || 'Vital'}: ${o.valueQuantity.value}${o.valueQuantity.unit ? ' ' + o.valueQuantity.unit : ''}`.trim();
    } else if (o.valueInteger != null) {
      label = `${VITAL_KIND_LABELS[kind] || 'Vital'}: ${o.valueInteger}`;
    } else {
      label = o.code?.text || VITAL_KIND_LABELS[kind] || 'Vital';
    }
    vitals.push({ icon: vitalIconForKind(kind), label, variant: 'verified' });
  }

  const symptoms = [];
  for (const o of (grp.symptomsObs || [])) {
    const name = o.code?.text || o.code?.coding?.[0]?.display || 'Symptom';
    const sev = Number(o.valueInteger);
    const variant = !Number.isFinite(sev) ? 'neutral'
      : sev >= 7 ? 'warning' : sev >= 4 ? 'neutral' : 'verified';
    symptoms.push({
      icon: symptomIconForName(name),
      label: name,
      sub: Number.isFinite(sev) ? `Severity ${sev}/10` : null,
      variant,
    });
  }

  const meds = [];
  for (const ms of (grp.medsResources || [])) {
    const rawName = ms.medicationCodeableConcept?.text
      || ms.medicationCodeableConcept?.coding?.[0]?.display || 'Medication';
    const name = cleanMedicationName(rawName) || rawName;
    const noteAction = noteValue(ms.note, 'Action');
    const action = (noteAction || (ms.status === 'stopped' ? 'stop' : ms.status === 'on-hold' ? 'review' : 'continue')).toLowerCase();
    const dose = ms.dosage?.[0]?.text || '';
    const route = ms.dosage?.[0]?.route?.text || '';
    const frequency = ms.dosage?.[0]?.timing?.code?.text || '';
    // Conditional/PRN trigger — read from `Trigger:` note first, fall back to
    // FHIR's native `asNeededCodeableConcept.text`. Surfaced inline ("Paracetamol
    // 500 mg PRN · for fever") so the doctor sees the condition at a glance.
    const trigger = noteValue(ms.note, 'Trigger')
      || ms.dosage?.[0]?.asNeededCodeableConcept?.text
      || '';
    const canonical = medicationDisplayText({ name, dose, route, frequency }) || name;
    const phrase = formatMedicationPhrase(noteValue(ms.note, 'Phrase'));
    const baseLabel = (phrase && new RegExp(`\\b${name.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(phrase))
      ? phrase
      : canonical;
    const label = trigger ? `${baseLabel} · ${trigger}` : baseLabel;
    const subParts = [];
    if (action !== 'continue') subParts.push(action);
    if (trigger) subParts.push('PRN');
    meds.push({
      icon: medicationActionIcon(action),
      label,
      sub: subParts.length ? subParts.join(' · ') : null,
      variant: medicationActionVariant(action),
    });
  }

  const plan = [];
  for (const a of (grp.planActivities || [])) {
    const detail = a?.detail || {};
    const desc = detail.description || 'Plan item';
    const due = detail.scheduledTiming?.code?.text || '';
    const lower = desc.toLowerCase();
    let icon = 'clipboard';
    if (/x[-\s]?ray|ct\b|mri|ultrasound|imaging/.test(lower)) icon = 'scan-line';
    else if (/cbc|panel|culture|biopsy|blood\b|lab\b|test\b/.test(lower)) icon = 'microscope';
    else if (/insertion|drainage|tube|catheter|surgery|procedure/.test(lower)) icon = 'scissors';
    else if (/consult|refer/.test(lower)) icon = 'user-round';
    else if (/discharge/.test(lower)) icon = 'log-out';
    else if (/follow[-\s]?up/.test(lower)) icon = 'calendar-clock';
    plan.push({ icon, label: desc, sub: due || null, variant: 'info' });
  }

  const details = {};
  if (vitals.length) details.vitals = vitals;
  if (meds.length) details.meds = meds;
  if (symptoms.length) details.symptoms = symptoms;
  if (plan.length) details.plan = plan;

  const chips = [];
  if (vitals.length) chips.push({
    label: `${vitals.length} vital${vitals.length === 1 ? '' : 's'}`,
    icon: 'gauge', variant: 'verified', category: 'vitals',
  });
  if (meds.length) chips.push({
    label: `${meds.length} med${meds.length === 1 ? '' : 's'}`,
    icon: 'pill', variant: 'warning', category: 'meds',
  });
  if (symptoms.length) chips.push({
    label: `${symptoms.length} symptom${symptoms.length === 1 ? '' : 's'}`,
    icon: 'thermometer', variant: 'neutral', category: 'symptoms',
  });
  if (plan.length) chips.push({
    label: `${plan.length} plan item${plan.length === 1 ? '' : 's'}`,
    icon: 'clipboard', variant: 'info', category: 'plan',
  });

  return { chips, details: Object.keys(details).length ? details : null };
}

function observationToEvent(obs, compAtMs = new Map()) {
  const at = obs.effectiveDateTime || obs.issued || obs.meta?.lastUpdated || new Date().toISOString();
  // Suppress vs. retroactive decision (matches the session-store path):
  //   - if this Observation is `derivedFrom Composition/X` and X exists with
  //     a known signing time, compare drift.
  //     • drift < threshold → suppressed (already counted in the Composition row)
  //     • drift ≥ threshold → keep at the historical time, mark retroactive
  //   - if not tied to a known Composition, behave as before
  const compId = parentCompositionId(obs.derivedFrom);
  const retro = retroDecision(at, compId, compAtMs);
  if (retro === 'suppress') return null;

  const loinc = obs.code?.coding?.find((c) => c.system === 'http://loinc.org')?.code;
  const kind = VITAL_LOINC_TO_KIND[loinc] || 'other';
  const isVital = obs.category?.some((c) => c.coding?.some((cc) => cc.code === 'vital-signs'));
  const codeText = obs.code?.text || obs.code?.coding?.[0]?.display || 'Observation';

  // Symptoms come in as `category=exam` with a free-text code (e.g. "Productive cough")
  // and an integer severity. We split observations into vitals vs symptoms here.
  const isSymptom = !isVital && (loinc === undefined && kind === 'other');
  if (isSymptom) {
    const sev = obs.valueInteger;
    const sevChip = Number.isFinite(sev)
      ? [{ label: `Severity ${sev}/10`, icon: 'activity',
          variant: sev >= 7 ? 'warning' : (sev >= 4 ? 'neutral' : 'verified') }]
      : [{ label: 'Symptom', icon: 'activity', variant: 'neutral' }];
    const sIcon = symptomIconForName(codeText);
    return applyRetroMarker({
      id: `Observation/${obs.id}`,
      sourceType: 'fhir',
      fhirId: obs.id,
      fhirResourceType: 'Observation',
      at,
      time: fmtTime(at),
      day: isToday(at) ? 'Today' : new Date(at).toDateString(),
      dayEmphasis: isToday(at),
      dayKey: dayKeyFor(at),
      state: 'verified',
      category: 'symptoms',
      typeLabel: 'Symptom',
      typeIcon: sIcon,
      title: codeText,
      chips: sevChip,
    }, retro, compId, compAtMs);
  }

  let text = '';
  if (kind === 'bp' && Array.isArray(obs.component)) {
    const sys = obs.component.find((c) => c.code?.coding?.some((cc) => cc.code === '8480-6'))?.valueQuantity?.value;
    const dia = obs.component.find((c) => c.code?.coding?.some((cc) => cc.code === '8462-4'))?.valueQuantity?.value;
    text = sys != null && dia != null ? `BP ${sys}/${dia} mmHg` : (sys != null ? `BP ${sys} mmHg` : codeText);
  } else if (obs.valueQuantity?.value != null) {
    text = `${VITAL_KIND_LABELS[kind] || codeText}: ${obs.valueQuantity.value}${obs.valueQuantity.unit ? ' ' + obs.valueQuantity.unit : ''}`.trim();
  } else if (obs.valueInteger != null) {
    text = `${VITAL_KIND_LABELS[kind] || codeText}: ${obs.valueInteger}`;
  } else if (obs.valueString) {
    text = obs.valueString;
  } else {
    text = codeText;
  }

  return applyRetroMarker({
    id: `Observation/${obs.id}`,
    sourceType: 'fhir',
    fhirId: obs.id,
    fhirResourceType: 'Observation',
    at,
    time: fmtTime(at),
    day: isToday(at) ? 'Today' : new Date(at).toDateString(),
    dayEmphasis: isToday(at),
    dayKey: dayKeyFor(at),
    state: 'verified',
    category: 'vitals',
    typeLabel: 'Vital recorded',
    typeIcon: vitalIconForKind(kind),
    title: text,
    chips: [{ label: VITAL_KIND_LABELS[kind] || 'Vital', icon: vitalIconForKind(kind), variant: 'verified' }],
  }, retro, compId, compAtMs);
}

/**
 * Threshold for "retroactive" facts. Keep in sync with `RETRO_THRESHOLD_MS`
 * in session-store.mjs and api-routes.mjs.
 */
const RETRO_THRESHOLD_MS = 5 * 60 * 1000;

function parentCompositionId(refs) {
  if (!Array.isArray(refs)) return null;
  for (const r of refs) {
    const ref = r?.reference || '';
    const m = ref.match(/^Composition\/([^?#/]+)/);
    if (m) return m[1];
  }
  return null;
}

/**
 * Decide whether a derived fact should be: 'suppress' (chip lives in the
 * Composition row), 'retro' (keep at historical time, mark "Logged at …"),
 * or 'keep' (no parent Composition / not retroactive).
 */
function retroDecision(factAtIso, compId, compAtMs) {
  if (!compId || !compAtMs?.has(compId)) return 'keep';
  const factMs = Date.parse(factAtIso);
  const compMs = compAtMs.get(compId);
  if (!Number.isFinite(factMs)) return 'keep';
  return Math.abs(factMs - compMs) >= RETRO_THRESHOLD_MS ? 'retro' : 'suppress';
}

function applyRetroMarker(ev, retro, compId, compAtMs) {
  if (!ev || retro !== 'retro') return ev;
  const compMs = compAtMs?.get(compId);
  if (!Number.isFinite(compMs)) return ev;
  return {
    ...ev,
    retroactive: true,
    retroactiveAt: new Date(compMs).toISOString(),
    retroactiveAtLabel: fmtTime(new Date(compMs).toISOString()),
  };
}

function noteValue(notes, key) {
  if (!Array.isArray(notes)) return '';
  for (const n of notes) {
    const t = n?.text || '';
    const re = new RegExp(`^${key}:\\s*(.+)$`, 'i');
    const m = t.match(re);
    if (m) return m[1].trim();
  }
  return '';
}

function medicationStatementToEvent(ms, compAtMs = new Map()) {
  const at = ms.effectiveDateTime || ms.dateAsserted || ms.meta?.lastUpdated || new Date().toISOString();
  const compId = parentCompositionId(ms.derivedFrom);
  const retro = retroDecision(at, compId, compAtMs);
  if (retro === 'suppress') return null;
  const rawName = ms.medicationCodeableConcept?.text
    || ms.medicationCodeableConcept?.coding?.[0]?.display
    || 'Medication';
  const name = cleanMedicationName(rawName) || rawName;
  // Tidy the dose phrase: uppercase route + frequency tokens (iv → IV, bd → BD)
  // so the timeline is consistent with the AI-Review chip.
  const rawDose = ms.dosage?.[0]?.text || '';
  const dose = rawDose
    .split(/\s+/)
    .map((tok) => /^(iv|im|sc|po|inh|topical|bd|tds|qid|qhs|stat|prn|od|hs|ac|pc)$/i.test(tok) ? tok.toUpperCase() : tok)
    .join(' ');
  const noteAction = noteValue(ms.note, 'Action');
  const action = (noteAction || (ms.status === 'stopped' ? 'stop' : ms.status === 'on-hold' ? 'review' : 'continue')).toLowerCase();
  const actionIcon = medicationActionIcon(action);
  const actionVariant = medicationActionVariant(action);
  const trigger = noteValue(ms.note, 'Trigger')
    || ms.dosage?.[0]?.asNeededCodeableConcept?.text
    || '';
  const chipLabel = action === 'continue' ? 'Med' : action.charAt(0).toUpperCase() + action.slice(1);
  // Prefer the speaker's natural phrasing if we tucked it into a note at write
  // time. Otherwise fall back to the canonical "Name · dose" projection.
  const phrase = formatMedicationPhrase(noteValue(ms.note, 'Phrase'));
  const naturalTitle = phrase
    && new RegExp(`\\b${name.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(phrase)
    ? phrase
    : null;
  const baseTitle = naturalTitle || (dose ? `${name} · ${dose}` : name);
  const title = trigger ? `${baseTitle} · ${trigger}` : baseTitle;
  const chips = [{ label: chipLabel, icon: actionIcon, variant: actionVariant }];
  if (trigger) {
    chips.push({ label: 'PRN', icon: 'alert-triangle', variant: 'warning' });
  }
  return applyRetroMarker({
    id: `MedicationStatement/${ms.id}`,
    sourceType: 'fhir',
    fhirId: ms.id,
    fhirResourceType: 'MedicationStatement',
    at,
    time: fmtTime(at),
    day: isToday(at) ? 'Today' : new Date(at).toDateString(),
    dayEmphasis: isToday(at),
    dayKey: dayKeyFor(at),
    state: 'verified',
    category: 'meds',
    typeLabel: action === 'start' ? 'Medication started'
      : action === 'stop' ? 'Medication stopped'
      : action === 'change' ? 'Medication changed'
      : action === 'review' ? 'Medication review'
      : 'Medication',
    typeIcon: actionIcon,
    title,
    summary: '',
    chips,
  }, retro, compId, compAtMs);
}

function carePlanToEvents(cp) {
  const at = cp.period?.start || cp.meta?.lastUpdated || new Date().toISOString();
  const items = Array.isArray(cp.activity) ? cp.activity : [];
  return items.map((act, i) => {
    const detail = act.detail || {};
    const desc = detail.description || 'Plan item';
    const due = detail.scheduledTiming?.code?.text || '';
    const lower = desc.toLowerCase();
    let category = 'notes';
    let typeLabel = 'Plan';
    let typeIcon = 'clipboard';
    let chipLabel = 'Plan';
    let chipIcon = 'clipboard';
    if (/x[-\s]?ray|ct\b|mri|ultrasound|imaging/.test(lower)) {
      category = 'tests'; typeLabel = 'Imaging order'; typeIcon = 'microscope'; chipLabel = 'Imaging'; chipIcon = 'microscope';
    } else if (/cbc|panel|culture|biopsy|blood\b|lab\b|test\b/.test(lower)) {
      category = 'tests'; typeLabel = 'Test ordered'; typeIcon = 'microscope'; chipLabel = 'Test'; chipIcon = 'microscope';
    } else if (/insertion|drainage|tube|catheter|surgery|procedure/.test(lower)) {
      category = 'procedures'; typeLabel = 'Procedure planned'; typeIcon = 'scissors'; chipLabel = 'Procedure'; chipIcon = 'scissors';
    }
    return {
      id: `CarePlan/${cp.id}#${i}`,
      sourceType: 'fhir',
      fhirId: `${cp.id}#${i}`,
      fhirResourceType: 'CarePlan',
      at,
      time: fmtTime(at),
      day: isToday(at) ? 'Today' : new Date(at).toDateString(),
      dayEmphasis: isToday(at),
      dayKey: dayKeyFor(at),
      state: 'verified',
      category,
      typeLabel,
      typeIcon,
      title: desc,
      chips: [
        { label: chipLabel, icon: chipIcon, variant: 'info' },
        ...(due ? [{ label: `Due ${due}`, icon: 'clock', variant: 'info' }] : []),
      ],
    };
  });
}

function documentReferenceToEvent(dr) {
  const at = dr.date || dr.meta?.lastUpdated || new Date().toISOString();
  const att = dr.content?.[0]?.attachment;
  const label = att?.title || dr.description || dr.type?.text || 'Uploaded file';
  const mimetype = att?.contentType || '';
  return {
    id: `DocumentReference/${dr.id}`,
    sourceType: 'fhir',
    fhirId: dr.id,
    fhirResourceType: 'DocumentReference',
    at,
    time: fmtTime(at),
    day: isToday(at) ? 'Today' : new Date(at).toDateString(),
    dayEmphasis: isToday(at),
    dayKey: dayKeyFor(at),
    state: 'verified',
    category: 'uploads',
    typeLabel: label,
    typeIcon: 'file-text',
    title: label,
    summary: '',
    chips: [{ label: mimetype || 'file', icon: 'paperclip', variant: 'neutral' }],
    meta: { text: 'Uploaded' },
  };
}

function bundleEntries(bundle) {
  return Array.isArray(bundle?.entry) ? bundle.entry.map((e) => e.resource).filter(Boolean) : [];
}

/**
 * Pull all of a patient's events from Medplum in five parallel searches.
 * @param {import('@medplum/core').MedplumClient} medplum
 * @param {string} patientId
 * @returns {Promise<Array<object>>}  events shaped like session-store timeline rows
 */
export async function fetchMedplumTimeline(medplum, patientId) {
  if (!medplum || !patientId) return [];
  const cached = cache.get(patientId);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.events;

  const subj = `Patient/${patientId}`;
  try {
    const [comps, obs, meds, cps, docs] = await Promise.all([
      medplum.search('Composition',         `subject=${subj}&_count=80&_sort=-date`).catch((e) => warn('Composition', e)),
      medplum.search('Observation',         `subject=${subj}&_count=200&_sort=-date`).catch((e) => warn('Observation', e)),
      medplum.search('MedicationStatement', `subject=${subj}&_count=80`).catch((e) => warn('MedicationStatement', e)),
      medplum.search('CarePlan',            `subject=${subj}&_count=40`).catch((e) => warn('CarePlan', e)),
      medplum.search('DocumentReference',   `subject=${subj}&_count=80&_sort=-date`).catch((e) => warn('DocumentReference', e)),
    ]);

    const compsList = bundleEntries(comps);
    const obsList = bundleEntries(obs);
    const medsList = bundleEntries(meds);
    const cpsList = bundleEntries(cps);
    const docsList = bundleEntries(docs);

    // Build a quick lookup: Composition.id → ms timestamp. Used to suppress
    // standalone Observation / MedicationStatement rows that share the same
    // moment as the parent round (their fact is already counted inside the
    // Composition's chips/details), while keeping retroactive ones at their
    // historical time and tagged so the UI can mark them.
    const compAtMs = new Map();
    for (const c of compsList) {
      const ts = c.date || c.meta?.lastUpdated;
      const ms = ts ? Date.parse(ts) : NaN;
      if (Number.isFinite(ms)) compAtMs.set(c.id, ms);
    }

    const derivedByComp = groupDerivedByComposition({
      obs: obsList, meds: medsList, cps: cpsList,
    }, compAtMs);

    const events = [
      ...compsList.map((c) => compositionToEvent(c, derivedByComp)),
      ...obsList.map((o) => observationToEvent(o, compAtMs)),
      ...medsList.map((m) => medicationStatementToEvent(m, compAtMs)),
      ...cpsList.flatMap(carePlanToEvents),
      ...docsList.map(documentReferenceToEvent),
    ].filter((ev) => ev && ev.state === 'verified');

    cache.set(patientId, { at: Date.now(), events });
    return events;
  } catch (e) {
    console.warn('[medplum-timeline]', patientId, e?.message || e);
    return cached?.events || [];
  }
}

function warn(kind, e) {
  console.warn(`[medplum-timeline] ${kind} search failed:`, e?.message || e);
  return null;
}

/**
 * Merge Medplum events with the local session-store mirror.
 *
 * Dedupe rule:
 *   1. If both stores have the same FHIR id (Composition/X, Observation/Y …),
 *      Medplum wins for events older than RACE_WINDOW_MS, the local mirror
 *      wins for events newer than that (Medplum search index lag race).
 *   2. Local-only records (those not yet in Medplum, e.g. an offline session)
 *      are always included.
 *   3. Sort by `at` descending.
 */
const RACE_WINDOW_MS = 5_000;

export function mergeTimelines({ medplumEvents = [], sessionEvents = [] }) {
  const now = Date.now();
  const indexById = new Map();

  // Build a quick set of every Composition id Medplum already has, so we can
  // suppress legacy session-side fact rows that came from a round whose
  // structured facts have already been written to Medplum (and are now showing
  // as canonical Observation/MedicationStatement/CarePlan rows).
  const medplumCompositionIds = new Set();
  for (const ev of medplumEvents) {
    if (ev?.fhirResourceType === 'Composition' && ev.fhirId) {
      medplumCompositionIds.add(ev.fhirId);
    }
  }

  // Build a set of upload-binary URLs (and DocumentReference ids) that are
  // ALREADY represented by a richer "Uploaded clinical note" Composition
  // row. The /upload/binary endpoint persists a bare `kind: 'upload'`
  // record alongside the file; once /upload/auto-draft fires, the same
  // file also appears as a `kind: 'composition'` round with the OCR'd
  // facts attached. Without this dedupe, every upload renders TWICE on
  // the timeline — once as an empty "image.png" row, once as the rich
  // "Uploaded clinical note" card with meds/symptoms underneath. Pick
  // the rich one and drop the bare one. Linking key is the binary URL
  // (always populated locally) with documentReferenceId as a backup.
  const fileUrlsCoveredByComposition = new Set();
  const fileDocRefIdsCoveredByComposition = new Set();
  // url|docRefId → parent composition event id, so suppressed upload rows
  // can carry a `linkedCompositionId` back to the client and the Uploads
  // tab can offer a "Linked to round →" jump.
  const compIdByFileUrl = new Map();
  const compIdByFileDocRef = new Map();
  const collectCoveredFile = (ev) => {
    const sf = ev?.sourceFile;
    if (!sf) return;
    const isCompositionLike = ev.kind === 'composition'
      || ev.fhirResourceType === 'Composition'
      || ev.category === 'rounds';
    if (!isCompositionLike) return;
    if (sf.url) {
      fileUrlsCoveredByComposition.add(sf.url);
      if (ev.id && !compIdByFileUrl.has(sf.url)) compIdByFileUrl.set(sf.url, ev.id);
    }
    if (sf.documentReferenceId) {
      fileDocRefIdsCoveredByComposition.add(sf.documentReferenceId);
      if (ev.id && !compIdByFileDocRef.has(sf.documentReferenceId)) {
        compIdByFileDocRef.set(sf.documentReferenceId, ev.id);
      }
    }
  };
  for (const ev of medplumEvents) collectCoveredFile(ev);
  for (const ev of sessionEvents) collectCoveredFile(ev);

  // Upload rows that we *would* normally suppress because a Composition
  // already covers the same file. The Uploads tab on the client wants to
  // surface every uploaded file regardless, so we collect the suppressed
  // rows here and ship them in a sidecar list. Each row gets a flag
  // (`coveredByComposition`) and a back-pointer (`linkedCompositionId`).
  const linkedUploads = [];
  const seenLinkedKey = new Set();
  const pushLinked = (ev, url, docRefId) => {
    const compId = (url && compIdByFileUrl.get(url))
      || (docRefId && compIdByFileDocRef.get(docRefId))
      || null;
    const key = ev.id || `linked:${url || ''}:${docRefId || ''}`;
    if (seenLinkedKey.has(key)) return;
    seenLinkedKey.add(key);
    linkedUploads.push({
      ...ev,
      coveredByComposition: true,
      linkedCompositionId: compId,
    });
  };

  for (const ev of medplumEvents) {
    if (!ev?.id) continue;
    // Same upload-vs-Composition dedupe applied to the Medplum side: a
    // DocumentReference-derived 'uploads' event whose file is also the
    // anchor of a Composition row should not render as its own card.
    if (ev.category === 'uploads' || ev.kind === 'upload') {
      const url = ev.sourceFile?.url || ev.url || null;
      const docRefId = ev.documentReferenceId || ev.sourceFile?.documentReferenceId
        || (ev.fhirResourceType === 'DocumentReference' ? ev.fhirId : null);
      if ((url && fileUrlsCoveredByComposition.has(url))
          || (docRefId && fileDocRefIdsCoveredByComposition.has(docRefId))) {
        pushLinked(ev, url, docRefId);
        continue;
      }
    }
    indexById.set(ev.id, ev);
  }

  for (const ev of sessionEvents) {
    if (!ev) continue;
    const fhirId = sessionEventFhirId(ev);
    if (fhirId && indexById.has(fhirId)) {
      const m = indexById.get(fhirId);
      const ageMs = now - new Date(m.at || ev.at || 0).getTime();
      if (ageMs < RACE_WINDOW_MS) {
        // Local copy wins while FHIR search indexer catches up.
        indexById.set(fhirId, { ...m, ...ev, id: fhirId, sourceType: 'session+fhir' });
      } else {
        // Medplum copy is canonical now, but keep some session-only fields
        // (rich expansion details + author meta) that FHIR doesn't carry.
        indexById.set(fhirId, {
          ...m,
          sourceType: 'fhir',
          meta: ev.meta || m.meta,
          // Preserve the locally-stitched chip details + chips so the timeline
          // can keep rendering the click-to-expand summary even after Medplum
          // is canonical for the row.
          details: ev.details || m.details || null,
          chips: (Array.isArray(ev.chips) && ev.chips.length) ? ev.chips : m.chips,
          // Local-only structured payload (medClass, actor, dose breakdown,
          // natural phrase) — the canonical FHIR resource doesn't carry
          // these so we copy them across when merging.
          structured: ev.structured || m.structured || null,
          naturalPhrase: ev.naturalPhrase || m.naturalPhrase || null,
          // Source attachment metadata — Medplum's Composition has no place
          // to store the original upload's filename + URL, so the session
          // mirror is the only carrier. Preserve it across the dedupe so
          // the bedside timeline keeps the file chip on the row.
          sourceFile: ev.sourceFile || m.sourceFile || null,
          // Recorded-at (when the entry hit the chart) is a session-only
          // concept — Medplum's `Resource.meta.lastUpdated` exists but the
          // simple FHIR fetcher above doesn't populate it. Without this,
          // the bedside Patient Timeline's "When recorded" sort would
          // collapse retroactive uploads back into their effective date,
          // defeating the toggle.
          recordedAt: ev.recordedAt || m.recordedAt || null,
          // Same story for the retroactive flag and historical-effective
          // metadata — Medplum doesn't carry it but the timeline relies on
          // it to render the divergence chip and to skip the legacy
          // suppression rule.
          retroactive: ev.retroactive ?? m.retroactive ?? false,
          retroactiveAt: ev.retroactiveAt || m.retroactiveAt || null,
          retroactiveAtLabel: ev.retroactiveAtLabel || m.retroactiveAtLabel || null,
        });
      }
      continue;
    }
    // Legacy mirror suppression: a fact-style session record (vital, med,
    // symptom, plan) whose Composition lives in Medplum is normally
    // redundant — Medplum already returned the same fact as a derived
    // resource. Skip it unless it's still inside the FHIR-indexer race
    // window. EXCEPTIONS: rows that need to stay alive because the
    // session mirror is the only carrier of historical context Medplum
    // can't reproduce:
    //   - ev.retroactive=true (set by the round-vs-fact drift heuristic
    //     in sessionEventsForTimeline), or
    //   - recordedAt ≠ at by more than 5 minutes (backdated upload — the
    //     "When it happened" sort needs to slide this row to its
    //     effective day-band, which Medplum's MedicationStatement /
    //     Observation doesn't track).
    const RECORDED_VS_EFFECTIVE_MS = 5 * 60 * 1000;
    const recordedTs = ev.recordedAt ? Date.parse(ev.recordedAt) : null;
    const effectiveTs = ev.at ? Date.parse(ev.at) : null;
    const recordedDivergence = (Number.isFinite(recordedTs) && Number.isFinite(effectiveTs))
      ? Math.abs(recordedTs - effectiveTs) >= RECORDED_VS_EFFECTIVE_MS
      : false;
    // Bare-upload row suppression: a `kind: 'upload'` session record
    // whose underlying file is ALSO carried by a richer Composition row
    // (auto-draft) renders twice on the timeline — once as a tiny
    // "image.png · 1.9 MB" row, once as the full "Uploaded clinical note"
    // card. The user only ever wants the rich one. Skip the bare row.
    if (ev.kind === 'upload') {
      const url = ev.url || null;
      const docRefId = ev.documentReferenceId || null;
      if ((url && fileUrlsCoveredByComposition.has(url))
          || (docRefId && fileDocRefIdsCoveredByComposition.has(docRefId))) {
        pushLinked(ev, url, docRefId);
        continue;
      }
    }
    const isFact = ev.category === 'vitals' || ev.category === 'meds'
      || ev.category === 'symptoms' || ev.category === 'tests' || ev.category === 'procedures';
    if (isFact && ev.compositionId && medplumCompositionIds.has(ev.compositionId)
        && !ev.retroactive && !recordedDivergence) {
      const ageMs = now - new Date(ev.at || 0).getTime();
      if (ageMs >= RACE_WINDOW_MS) continue;
    }
    // Local-only event (offline session, or kind we don't yet write to FHIR like raw 'note' summaries already covered above).
    const key = ev.id || `local:${ev.at}:${ev.category}:${ev.title}`;
    indexById.set(key, { ...ev, sourceType: ev.sourceType || 'session' });
  }

  const all = [...indexById.values()].filter((ev) => ev && ev.state !== 'ai' && ev.state !== 'draft');
  all.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  // Re-resolve `linkedCompositionId` to the id the merged Composition row
  // actually carries. Collecting it earlier (off the raw input arrays) can
  // pick up a session-local uuid that the dedupe replaces with
  // `Composition/<id>` — the client's DOM id wouldn't match. Build a
  // sourceFile-url → finalCompositionEventId map from the merged set and
  // use it to overwrite the back-pointer.
  const finalCompIdByUrl = new Map();
  const finalCompIdByDocRef = new Map();
  for (const ev of all) {
    const isCompositionLike = ev.kind === 'composition'
      || ev.fhirResourceType === 'Composition'
      || ev.category === 'rounds';
    if (!isCompositionLike) continue;
    const sf = ev.sourceFile;
    if (!sf || !ev.id) continue;
    if (sf.url && !finalCompIdByUrl.has(sf.url)) finalCompIdByUrl.set(sf.url, ev.id);
    if (sf.documentReferenceId && !finalCompIdByDocRef.has(sf.documentReferenceId)) {
      finalCompIdByDocRef.set(sf.documentReferenceId, ev.id);
    }
  }
  for (const lu of linkedUploads) {
    const url = lu.sourceFile?.url || lu.url || null;
    const docRefId = lu.documentReferenceId || lu.sourceFile?.documentReferenceId || null;
    const resolved = (url && finalCompIdByUrl.get(url))
      || (docRefId && finalCompIdByDocRef.get(docRefId))
      || lu.linkedCompositionId
      || null;
    lu.linkedCompositionId = resolved;
  }
  linkedUploads.sort((a, b) => (b.recordedAt || b.at || '').localeCompare(a.recordedAt || a.at || ''));
  return { events: all, linkedUploads };
}

function sessionEventFhirId(ev) {
  if (ev.fhirId && ev.fhirResourceType) return `${ev.fhirResourceType}/${ev.fhirId}`;
  if (ev.observationId) return `Observation/${ev.observationId}`;
  if (ev.medicationStatementId) return `MedicationStatement/${ev.medicationStatementId}`;
  if (ev.documentReferenceId) return `DocumentReference/${ev.documentReferenceId}`;
  if (ev.carePlanId != null && ev.carePlanActivityIndex != null) {
    return `CarePlan/${ev.carePlanId}#${ev.carePlanActivityIndex}`;
  }
  // Quick notes and round summaries both flow through Composition. Only dedupe
  // those when the row really *is* the composition itself (kind 'composition'
  // or 'note'), not for derived facts that also carry compositionId.
  if (ev.compositionId && (ev.category === 'rounds' || ev.category === 'notes')) {
    return `Composition/${ev.compositionId}`;
  }
  return null;
}

export function invalidateTimelineCache(patientId) {
  if (patientId) cache.delete(patientId);
  else cache.clear();
}
