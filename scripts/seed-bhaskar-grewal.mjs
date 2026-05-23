#!/usr/bin/env node
/**
 * One-shot generator for the Bhaskar Grewal demo patient.
 *
 * Writes:
 *   prototypes/data/seed/session/<id>.json                — events
 *   prototypes/data/seed/session/practitioners.<id>.json  — sidecar
 *   prototypes/data/seed/session/beds/<bedId>.json        — bed registry entry
 *
 * Density profile (relative to today, in days):
 *   t-90 to t-60  — 1-2 events / week    (HTN diagnosis era, retroactive)
 *   t-60 to t-30  — 1-2 events / week    (DM diagnosis, URI antibiotics)
 *   t-30 to t-7   — 2-3 events / week    (cardiology consult, pre-admission)
 *   t-7  to t-1   — 4-6 events / day     (acute admission, current stay)
 *   t-0           — 5+ events            (today's morning round, vitals, plan)
 *   t+1           — 2 events             (planned discharge round)
 *
 * Determinism: uses a seeded RNG so re-running this script produces the
 * same UUIDs. Safe to commit the output and replay.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SEED = path.join(ROOT, 'prototypes', 'data', 'seed', 'session');

// ---------------------------------------------------------------------------
// Patient identity
// ---------------------------------------------------------------------------
const PATIENT_ID = 'bhaskar-grewal-demo';
const PATIENT_NAME = 'Bhaskar Grewal';
const PATIENT_MRN = 'UH-307812';
const PATIENT_AGE = 45;
const PATIENT_SEX = 'M';
const PATIENT_DOB = '1980-11-04';
const ATTENDING = 'Dr Arvind Sharma';
const WARD = 'Ward 3B · General Medicine';
const DEPARTMENT = 'General Medicine';
const BED_ID = 'GM-3B-15';
const BED_NUMBER = 15;
const PRIMARY_CONDITION = 'Community-acquired pneumonia, day 4';
const ALLERGY_LABEL = 'Sulpha drugs';

// ---------------------------------------------------------------------------
// Deterministic UUIDv4
// ---------------------------------------------------------------------------
let rngState = 0xc0ffee01;
function rand() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 0x100000000;
}
function uuid() {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(rand() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

// ---------------------------------------------------------------------------
// Time anchors. We anchor "today" to a fixed ISO date so the demo is the same
// regardless of when the script ran. Bhaskar was admitted 4 days before the
// anchor date, has 3 months of pre-admission history retro-uploaded.
// ---------------------------------------------------------------------------
const TODAY = new Date('2026-05-21T08:00:00.000Z'); // matches current demo time
const dayMs = 24 * 60 * 60 * 1000;
function dayOffset(days, hours = 9, minutes = 0) {
  const d = new Date(TODAY.getTime() + days * dayMs);
  d.setUTCHours(hours, minutes, 0, 0);
  return d.toISOString();
}

// ---------------------------------------------------------------------------
// Event factories
// ---------------------------------------------------------------------------
const events = [];

function pushObservation({ at, kind, kindHint, label, value, unit, valueDiastolic = null, compositionId = null, retroactive = false }) {
  events.push({
    id: uuid(),
    kind: 'observation',
    vitalKind: kind,
    kindHint,
    label,
    value,
    valueDiastolic,
    unit,
    text: `${label} ${value}${valueDiastolic ? `/${valueDiastolic}` : ''} ${unit}`.trim(),
    effectiveAt: retroactive ? at : null,
    compositionId,
    at,
    observationId: uuid(),
    retroactive,
  });
}

function pushSymptom({ at, name, severity, text, onset = null, compositionId = null, retroactive = false }) {
  events.push({
    id: uuid(),
    kind: 'symptom',
    name,
    severity,
    onset,
    text: text || name,
    effectiveAt: retroactive ? at : null,
    compositionId,
    at,
    observationId: uuid(),
    retroactive,
  });
}

function pushMedication({ at, name, dose = null, route = null, frequency = null, action = 'continue', condition = null, instruction = '', medClass = 'prescribed', compositionId = null, retroactive = false }) {
  events.push({
    id: uuid(),
    kind: 'medication',
    name,
    dose,
    route,
    frequency,
    action,
    condition,
    instruction,
    text: `${name}${dose ? ' · ' + dose : ''}${frequency ? ' ' + frequency : ''}${route ? ' ' + route : ''}`.trim(),
    canonicalText: `${name}${frequency ? ' ' + frequency : ''}`,
    effectiveAt: retroactive ? at : null,
    compositionId,
    at,
    medicationStatementId: uuid(),
    medClass,
    retroactive,
  });
}

function pushPlan({ at, text, dueIn = null, category = 'follow-up', compositionId = null }) {
  events.push({
    id: uuid(),
    kind: 'plan',
    text,
    dueIn,
    category,
    compositionId,
    at,
    carePlanId: uuid(),
    carePlanActivityIndex: 0,
  });
}

function pushComposition({ at, title, summary, typeLabel = 'Event summary', typeIcon = 'stethoscope', chips = [], details = {}, retroactive = false }) {
  const compositionId = uuid();
  events.push({
    id: uuid(),
    kind: 'composition',
    at,
    patientId: PATIENT_ID,
    compositionId,
    provenanceId: uuid(),
    fhirResourceType: 'Composition',
    fhirId: compositionId,
    typeLabel,
    typeIcon,
    title,
    summary,
    state: 'verified',
    chips,
    details,
    meta: {
      author: ATTENDING,
      capturedBy: 'Healther bedside agent',
      retroactive,
    },
    retroactive,
  });
  return compositionId;
}

function pushUpload({ at, filename, label, description, retroactive = true }) {
  events.push({
    id: uuid(),
    kind: 'composition',
    at,
    patientId: PATIENT_ID,
    compositionId: uuid(),
    provenanceId: uuid(),
    fhirResourceType: 'DocumentReference',
    fhirId: uuid(),
    typeLabel: 'Uploaded clinical note',
    typeIcon: 'file-text',
    title: filename,
    summary: description,
    state: 'verified',
    chips: [
      { label, icon: 'paperclip', variant: 'neutral', category: 'upload' },
      ...(retroactive ? [{ label: 'earlier date', icon: 'clock', variant: 'neutral', category: 'meds-retro', retroactive: true }] : []),
    ],
    details: {},
    retroactive,
    meta: { uploadFilename: filename },
  });
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

// t-90 to t-60: HTN diagnosis era. Retroactive uploads from outpatient visits.
pushUpload({
  at: dayOffset(-90, 10, 30),
  filename: 'OPD-card-2026-02-20.png',
  label: 'OPD card · 20 Feb 2026',
  description: 'OPD note: BP 158/96 on three readings. Started Telma 40 OD. Lifestyle counselled. Repeat BP in 2 weeks.',
});
let cid = pushComposition({
  at: dayOffset(-90, 10, 35),
  title: 'OPD encounter (retroactive) · Hypertension diagnosis',
  summary: 'Routine well-visit. BP elevated at 158/96 on three readings, ten-minute apart. No end-organ symptoms. Started on Telma 40 OD with lifestyle counselling. Patient educated on home BP monitoring.',
  typeLabel: 'Retroactive note',
  typeIcon: 'file-text',
  retroactive: true,
  chips: [
    { label: '1 vital', icon: 'gauge', variant: 'neutral', category: 'vitals' },
    { label: '1 med · earlier date', icon: 'pill', variant: 'neutral', category: 'meds-retro', retroactive: true },
  ],
});
pushObservation({ at: dayOffset(-90, 10, 35), kind: 'bp', kindHint: 'Blood pressure', label: 'BP', value: 158, valueDiastolic: 96, unit: 'mmHg', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-90, 10, 35), name: 'Telma', dose: '40 mg', route: 'oral', frequency: 'OD', action: 'start', medClass: 'prescribed', compositionId: cid, retroactive: true });

pushObservation({ at: dayOffset(-83, 9, 0), kind: 'bp', kindHint: 'Blood pressure', label: 'BP (home)', value: 142, valueDiastolic: 88, unit: 'mmHg', retroactive: true });
pushObservation({ at: dayOffset(-76, 9, 0), kind: 'bp', kindHint: 'Blood pressure', label: 'BP (home)', value: 138, valueDiastolic: 84, unit: 'mmHg', retroactive: true });

// t-60: DM diagnosis on lab follow-up.
pushUpload({
  at: dayOffset(-60, 11, 0),
  filename: 'Lab-fasting-glucose-2026-03-22.pdf',
  label: 'Lab report · Fasting glucose',
  description: 'Fasting glucose 168 mg/dL, HbA1c 7.4%. T2DM confirmed. Counselled. Started on Metformin 500 mg BD.',
});
cid = pushComposition({
  at: dayOffset(-60, 11, 5),
  title: 'OPD encounter (retroactive) · T2DM diagnosis',
  summary: 'Follow-up labs. Fasting glucose 168 mg/dL, HbA1c 7.4%. Diabetes mellitus type 2 confirmed. Started Metformin 500 mg BD with meals. Diabetic diet counselling. Repeat HbA1c in 3 months.',
  typeLabel: 'Retroactive note',
  typeIcon: 'file-text',
  retroactive: true,
  chips: [
    { label: '2 vitals', icon: 'gauge', variant: 'neutral', category: 'vitals' },
    { label: '1 med · earlier date', icon: 'pill', variant: 'neutral', category: 'meds-retro', retroactive: true },
  ],
});
pushObservation({ at: dayOffset(-60, 11, 5), kind: 'glucose', kindHint: 'Fasting glucose', label: 'Fasting glucose', value: 168, unit: 'mg/dL', compositionId: cid, retroactive: true });
pushObservation({ at: dayOffset(-60, 11, 5), kind: 'other', kindHint: 'HbA1c', label: 'HbA1c', value: 7.4, unit: '%', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-60, 11, 5), name: 'Metformin', dose: '500 mg', route: 'oral', frequency: 'BD', action: 'start', condition: 'with meals', medClass: 'prescribed', compositionId: cid, retroactive: true });

// t-45: URI episode, treated with antibiotics.
cid = pushComposition({
  at: dayOffset(-45, 16, 0),
  title: 'OPD walk-in · Acute URI',
  summary: 'Three-day history of sore throat, low-grade fever, productive cough. Throat congested, tonsils non-enlarged. Started on Augmentin 625 mg BD x 5 days. Paracetamol 500 mg PRN.',
  retroactive: true,
  chips: [
    { label: '3 symptoms', icon: 'thermometer', variant: 'neutral', category: 'symptoms' },
    { label: '2 meds · earlier date', icon: 'pill', variant: 'neutral', category: 'meds-retro', retroactive: true },
  ],
});
pushSymptom({ at: dayOffset(-45, 16, 0), name: 'sore throat', severity: 4, text: 'sore throat for three days', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-45, 16, 0), name: 'fever', severity: 3, text: 'low-grade fever 99-100 °F', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-45, 16, 0), name: 'productive cough', severity: 4, text: 'productive cough, white sputum', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-45, 16, 0), name: 'Augmentin', dose: '625 mg', route: 'oral', frequency: 'BD', action: 'start', medClass: 'prescribed', condition: 'x 5 days', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-45, 16, 0), name: 'Paracetamol', dose: '500 mg', route: 'oral', frequency: 'PRN', action: 'start', medClass: 'prescribed', compositionId: cid, retroactive: true });

// t-30: cardiology consult for chest discomfort + lipid panel.
pushUpload({
  at: dayOffset(-30, 11, 0),
  filename: 'Cardiology-consult-2026-04-21.pdf',
  label: 'Cardiology consult · 21 Apr 2026',
  description: 'Mild exertional chest discomfort. ECG: NSR, no ischaemic changes. TMT scheduled. Advise: continue HTN/DM meds, add Atorvastatin 10 mg HS. Repeat lipid panel in 6 weeks.',
});
cid = pushComposition({
  at: dayOffset(-30, 11, 30),
  title: 'OPD · Cardiology follow-up',
  summary: 'Mild exertional chest discomfort. ECG: normal sinus rhythm, no ischaemic changes. TMT planned. Lipid panel: total cholesterol 228, LDL 152. Started Atorvastatin 10 mg HS. Continue Telma + Metformin.',
  retroactive: true,
  chips: [
    { label: '2 vitals', icon: 'gauge', variant: 'neutral', category: 'vitals' },
    { label: '1 symptom', icon: 'thermometer', variant: 'neutral', category: 'symptoms' },
    { label: '1 med · earlier date', icon: 'pill', variant: 'neutral', category: 'meds-retro', retroactive: true },
  ],
});
pushObservation({ at: dayOffset(-30, 11, 30), kind: 'other', kindHint: 'Total cholesterol', label: 'Total cholesterol', value: 228, unit: 'mg/dL', compositionId: cid, retroactive: true });
pushObservation({ at: dayOffset(-30, 11, 30), kind: 'other', kindHint: 'LDL', label: 'LDL', value: 152, unit: 'mg/dL', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-30, 11, 30), name: 'exertional chest discomfort', severity: 3, text: 'mild exertional chest discomfort, climbing two flights', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-30, 11, 30), name: 'Atorvastatin', dose: '10 mg', route: 'oral', frequency: 'HS', action: 'start', medClass: 'prescribed', compositionId: cid, retroactive: true });

// t-21 to t-7: a few sparse home BP readings + fever onset 7 days ago.
pushObservation({ at: dayOffset(-21, 8, 0), kind: 'bp', kindHint: 'BP (home)', label: 'BP (home)', value: 132, valueDiastolic: 82, unit: 'mmHg', retroactive: true });
pushObservation({ at: dayOffset(-14, 8, 0), kind: 'bp', kindHint: 'BP (home)', label: 'BP (home)', value: 134, valueDiastolic: 84, unit: 'mmHg', retroactive: true });

// t-7: prodrome of pneumonia
cid = pushComposition({
  at: dayOffset(-7, 19, 0),
  title: 'Tele-OPD · Fever and cough onset',
  summary: 'Two-day history of fever spiking to 101 °F, dry cough turning productive, mild chest tightness. SOB on exertion. Advised symptomatic Rx, repeat call in 48 h or come in if SpO2 < 94% / RR > 22.',
  chips: [
    { label: '4 symptoms', icon: 'thermometer', variant: 'warning', category: 'symptoms' },
    { label: '2 meds · earlier date', icon: 'pill', variant: 'neutral', category: 'meds-retro', retroactive: true },
  ],
  retroactive: true,
});
pushSymptom({ at: dayOffset(-7, 19, 0), name: 'fever', severity: 6, text: 'fever spiking to 101 °F', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-7, 19, 0), name: 'productive cough', severity: 6, text: 'productive cough, yellow sputum', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-7, 19, 0), name: 'chest tightness', severity: 4, text: 'mild chest tightness on cough', compositionId: cid, retroactive: true });
pushSymptom({ at: dayOffset(-7, 19, 0), name: 'shortness of breath', severity: 4, text: 'SOB on exertion, climbing stairs', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-7, 19, 0), name: 'Paracetamol', dose: '650 mg', route: 'oral', frequency: 'TDS', action: 'start', condition: 'for fever', medClass: 'prescribed', compositionId: cid, retroactive: true });
pushMedication({ at: dayOffset(-7, 19, 0), name: 'Levocetirizine', dose: '5 mg', route: 'oral', frequency: 'OD', action: 'start', medClass: 'prescribed', compositionId: cid, retroactive: true });

// ---------------------------------------------------------------------------
// Acute admission: t-4 ER, then daily ward rounds. Dense.
// ---------------------------------------------------------------------------

// t-4: ER admission
pushUpload({
  at: dayOffset(-4, 14, 0),
  filename: 'CXR-PA-2026-05-17.png',
  label: 'CXR PA · 17 May 2026',
  description: 'CXR PA: right lower lobe consolidation. No effusion. Heart size normal. Right hilar prominence.',
  retroactive: false,
});
cid = pushComposition({
  at: dayOffset(-4, 14, 30),
  title: 'ER admission · Day 0',
  typeLabel: 'Admission note',
  summary: 'Bhaskar Grewal, 45-year-old male with HTN, T2DM, dyslipidaemia. Presents with 5-day fever, productive cough with yellow sputum, worsening dyspnoea over 48 h. SpO2 88% on RA, RR 28, HR 112, BP 148/92, T 38.9 °C. CXR: right lower lobe consolidation. CRP 142, WBC 14.6 with neutrophilia. Started on IV Ceftriaxone 2 g OD + Azithromycin 500 mg OD. O2 by nasal prongs at 4 L/min. Admitted to Ward 3B, bed 15.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'warning', category: 'vitals' },
    { label: '5 symptoms', icon: 'thermometer', variant: 'warning', category: 'symptoms' },
    { label: '3 meds', icon: 'pill', variant: 'neutral', category: 'meds' },
    { label: '2 plan items', icon: 'clipboard', variant: 'info', category: 'plan' },
  ],
});
pushObservation({ at: dayOffset(-4, 14, 30), kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 38.9, unit: '°C', compositionId: cid });
pushObservation({ at: dayOffset(-4, 14, 30), kind: 'hr', kindHint: 'Heart rate', label: 'HR', value: 112, unit: 'bpm', compositionId: cid });
pushObservation({ at: dayOffset(-4, 14, 30), kind: 'rr', kindHint: 'Respiratory rate', label: 'RR', value: 28, unit: '/min', compositionId: cid });
pushObservation({ at: dayOffset(-4, 14, 30), kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 88, unit: '%', compositionId: cid });
pushObservation({ at: dayOffset(-4, 14, 30), kind: 'bp', kindHint: 'BP', label: 'BP', value: 148, valueDiastolic: 92, unit: 'mmHg', compositionId: cid });
pushSymptom({ at: dayOffset(-4, 14, 30), name: 'fever', severity: 8, text: 'fever 5 days', compositionId: cid });
pushSymptom({ at: dayOffset(-4, 14, 30), name: 'productive cough', severity: 8, text: 'productive cough, yellow sputum', compositionId: cid });
pushSymptom({ at: dayOffset(-4, 14, 30), name: 'dyspnoea', severity: 7, text: 'worsening dyspnoea over 48h', compositionId: cid });
pushSymptom({ at: dayOffset(-4, 14, 30), name: 'pleuritic chest pain', severity: 5, text: 'right-sided pleuritic chest pain', compositionId: cid });
pushSymptom({ at: dayOffset(-4, 14, 30), name: 'fatigue', severity: 7, text: 'severe fatigue, can barely walk to bathroom', compositionId: cid });
pushMedication({ at: dayOffset(-4, 14, 30), name: 'Ceftriaxone', dose: '2 g', route: 'IV', frequency: 'OD', action: 'start', medClass: 'prescribed', compositionId: cid });
pushMedication({ at: dayOffset(-4, 14, 30), name: 'Azithromycin', dose: '500 mg', route: 'oral', frequency: 'OD', action: 'start', medClass: 'prescribed', compositionId: cid });
pushMedication({ at: dayOffset(-4, 14, 30), name: 'Paracetamol', dose: '1 g', route: 'IV', frequency: 'QID', action: 'start', condition: 'PRN fever > 38.5', medClass: 'prescribed', compositionId: cid });
pushPlan({ at: dayOffset(-4, 14, 30), text: 'Continuous SpO2 monitoring, target ≥ 94%', compositionId: cid });
pushPlan({ at: dayOffset(-4, 14, 30), text: 'Sputum culture + blood culture before next AB dose', dueIn: '0 h', category: 'test', compositionId: cid });

// Helper: a single ward-round morning composition with vitals + meds-given + plan
function wardRound({ dayDelta, hour, minute, title, summary, chips, vitals = [], symptoms = [], givenMeds = [], rxMeds = [], plans = [] }) {
  const compId = pushComposition({
    at: dayOffset(dayDelta, hour, minute),
    title,
    summary,
    chips,
  });
  for (const v of vitals) pushObservation({ at: dayOffset(dayDelta, hour, minute), compositionId: compId, ...v });
  for (const s of symptoms) pushSymptom({ at: dayOffset(dayDelta, hour, minute), compositionId: compId, ...s });
  for (const m of givenMeds) pushMedication({ at: dayOffset(dayDelta, hour, minute), action: 'continue', medClass: 'administered', compositionId: compId, ...m });
  for (const m of rxMeds) pushMedication({ at: dayOffset(dayDelta, hour, minute), compositionId: compId, ...m });
  for (const p of plans) pushPlan({ at: dayOffset(dayDelta, hour, minute), compositionId: compId, ...p });
}

// t-3 morning round
wardRound({
  dayDelta: -3, hour: 8, minute: 30,
  title: 'Morning round · Day 1 of treatment',
  summary: 'Patient slept poorly, two episodes of cough. Fever down to 38.2 °C overnight. SpO2 91% on 4L NP, plan to titrate down. HR 102, BP 138/86, RR 22. Lungs: right basal crackles, less than yesterday. Continuing AB regimen, day 2 of 7. Expectorated yellow sputum sent yesterday — preliminary growth pending.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'warning', category: 'vitals' },
    { label: '3 meds given', icon: 'pill', variant: 'verified', category: 'meds' },
    { label: '2 symptoms', icon: 'thermometer', variant: 'neutral', category: 'symptoms' },
  ],
  vitals: [
    { kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 38.2, unit: '°C' },
    { kind: 'hr', kindHint: 'HR', label: 'HR', value: 102, unit: 'bpm' },
    { kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 91, unit: '%' },
    { kind: 'bp', kindHint: 'BP', label: 'BP', value: 138, valueDiastolic: 86, unit: 'mmHg' },
  ],
  symptoms: [
    { name: 'fever', severity: 6, text: 'fever still spiking but lower' },
    { name: 'productive cough', severity: 6, text: 'productive cough, less than yesterday' },
  ],
  givenMeds: [
    { name: 'Ceftriaxone', dose: '2 g', route: 'IV', frequency: 'OD' },
    { name: 'Azithromycin', dose: '500 mg', route: 'oral', frequency: 'OD' },
    { name: 'Paracetamol', dose: '1 g', route: 'IV', frequency: 'QID', condition: 'PRN fever' },
  ],
  plans: [
    { text: 'Wean O2 to 2L if SpO2 ≥ 94%', dueIn: '4 h', category: 'follow-up' },
    { text: 'Recheck CRP, WBC tomorrow morning', dueIn: '24 h', category: 'test' },
  ],
});

// t-3 evening administered meds (separate small notes — operational realism)
pushMedication({ at: dayOffset(-3, 20, 0), name: 'Ceftriaxone', dose: '2 g', route: 'IV', frequency: 'OD', action: 'continue', medClass: 'administered' });
pushMedication({ at: dayOffset(-3, 20, 0), name: 'Insulin (sliding scale)', dose: '4 units SC', route: 'sc', action: 'start', medClass: 'administered', condition: 'glucose 224 pre-dinner' });

// t-2 morning round — clinical improvement
wardRound({
  dayDelta: -2, hour: 8, minute: 30,
  title: 'Morning round · Day 2 of treatment',
  summary: 'Patient feels better, slept 6 hours uninterrupted. No new fever spike since 23:00 last night. SpO2 94% on 2L NP, plan to discontinue O2 today if maintained. HR 92, BP 132/82, RR 18. Lungs: minimal right basal crackles. Sputum culture: Streptococcus pneumoniae, sensitive to ceftriaxone. CRP down to 84 from 142.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'verified', category: 'vitals' },
    { label: '3 meds given', icon: 'pill', variant: 'verified', category: 'meds' },
    { label: '1 plan', icon: 'clipboard', variant: 'info', category: 'plan' },
  ],
  vitals: [
    { kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 37.4, unit: '°C' },
    { kind: 'hr', kindHint: 'HR', label: 'HR', value: 92, unit: 'bpm' },
    { kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 94, unit: '%' },
    { kind: 'other', kindHint: 'CRP', label: 'CRP', value: 84, unit: 'mg/L' },
  ],
  symptoms: [
    { name: 'productive cough', severity: 4, text: 'productive cough, much improved' },
    { name: 'fatigue', severity: 4, text: 'fatigue still present, mobilising' },
  ],
  givenMeds: [
    { name: 'Ceftriaxone', dose: '2 g', route: 'IV', frequency: 'OD' },
    { name: 'Azithromycin', dose: '500 mg', route: 'oral', frequency: 'OD' },
    { name: 'Telma', dose: '40 mg', route: 'oral', frequency: 'OD' },
  ],
  plans: [
    { text: 'Discontinue O2 if SpO2 maintained ≥ 94% on RA over 2 h', dueIn: '2 h', category: 'follow-up' },
  ],
});

pushUpload({
  at: dayOffset(-2, 11, 30),
  filename: 'Sputum-culture-2026-05-19.pdf',
  label: 'Sputum culture · 19 May 2026',
  description: 'Sputum culture: Streptococcus pneumoniae. Sensitive to penicillin, ceftriaxone, levofloxacin. Resistant to erythromycin. No fungi seen.',
  retroactive: false,
});

// t-1 morning round — almost discharge
wardRound({
  dayDelta: -1, hour: 8, minute: 30,
  title: 'Morning round · Day 3 of treatment',
  summary: 'Patient afebrile for 30+ hours, off O2 since yesterday afternoon. Eating well, ambulating in corridor. SpO2 95% on RA, HR 84, BP 128/80, RR 16. Lungs: only minimal end-expiratory crackles right base. Sugars controlled with sliding scale; restart Metformin today. CRP 42. Plan: switch to oral cefuroxime tomorrow morning, total 7 days AB. Discharge planned tomorrow afternoon if remains stable.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'verified', category: 'vitals' },
    { label: '3 meds given', icon: 'pill', variant: 'verified', category: 'meds' },
    { label: '1 med change', icon: 'pill', variant: 'info', category: 'meds' },
    { label: '2 plan items', icon: 'clipboard', variant: 'info', category: 'plan' },
  ],
  vitals: [
    { kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 37.0, unit: '°C' },
    { kind: 'hr', kindHint: 'HR', label: 'HR', value: 84, unit: 'bpm' },
    { kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 95, unit: '%' },
    { kind: 'bp', kindHint: 'BP', label: 'BP', value: 128, valueDiastolic: 80, unit: 'mmHg' },
  ],
  symptoms: [
    { name: 'productive cough', severity: 2, text: 'minimal residual cough' },
  ],
  givenMeds: [
    { name: 'Ceftriaxone', dose: '2 g', route: 'IV', frequency: 'OD' },
    { name: 'Azithromycin', dose: '500 mg', route: 'oral', frequency: 'OD' },
    { name: 'Metformin', dose: '500 mg', route: 'oral', frequency: 'BD', condition: 'restarted with breakfast' },
  ],
  rxMeds: [
    { name: 'Cefuroxime', dose: '500 mg', route: 'oral', frequency: 'BD', action: 'start', condition: 'switch from IV ceftriaxone tomorrow', medClass: 'prescribed' },
  ],
  plans: [
    { text: 'Switch to oral cefuroxime in the morning, complete 7-day course', dueIn: '24 h', category: 'med-change' },
    { text: 'Plan discharge tomorrow afternoon if stable on RA + oral AB', dueIn: '36 h', category: 'discharge' },
  ],
});

// Today (t-0) — morning round
wardRound({
  dayDelta: 0, hour: 8, minute: 30,
  title: 'Morning round · Day 4 of treatment (today)',
  summary: 'Afebrile 48+ hours, no cough overnight, slept well. SpO2 96% on RA, HR 80, BP 124/78, RR 16. Lungs: clear, no crackles. Switched IV ceftriaxone to oral cefuroxime this morning as planned. Patient ate full breakfast. Sugars 142 fasting on Metformin alone; insulin sliding scale discontinued. Mobile, comfortable, asking when he can go home. Discharge planned for tomorrow morning if remains stable on oral AB tonight.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'verified', category: 'vitals' },
    { label: '3 meds given', icon: 'pill', variant: 'verified', category: 'meds' },
    { label: '2 plan items', icon: 'clipboard', variant: 'info', category: 'plan' },
  ],
  vitals: [
    { kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 36.7, unit: '°C' },
    { kind: 'hr', kindHint: 'HR', label: 'HR', value: 80, unit: 'bpm' },
    { kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 96, unit: '%' },
    { kind: 'bp', kindHint: 'BP', label: 'BP', value: 124, valueDiastolic: 78, unit: 'mmHg' },
  ],
  givenMeds: [
    { name: 'Cefuroxime', dose: '500 mg', route: 'oral', frequency: 'BD' },
    { name: 'Metformin', dose: '500 mg', route: 'oral', frequency: 'BD' },
    { name: 'Atorvastatin', dose: '10 mg', route: 'oral', frequency: 'HS' },
  ],
  plans: [
    { text: 'Repeat CRP, WBC at 18:00 today', dueIn: '8 h', category: 'test' },
    { text: 'Discharge planning round tomorrow 10:00 if stable', dueIn: '26 h', category: 'discharge' },
  ],
});

pushObservation({ at: dayOffset(0, 12, 30), kind: 'glucose', kindHint: 'Pre-lunch glucose', label: 'Glucose (pre-lunch)', value: 156, unit: 'mg/dL' });

// Tomorrow (t+1) — planned discharge round
wardRound({
  dayDelta: 1, hour: 10, minute: 0,
  title: 'Discharge round · Day 5',
  summary: 'Patient afebrile 72 hours, asymptomatic. SpO2 97% on RA, HR 76, BP 122/76, RR 14. Lungs clear. CRP 18, WBC 9.4 — both back to near-baseline. Discharging on oral cefuroxime to complete day 7. Restart full home medication regimen: Telma 40 OD, Metformin 500 BD, Atorvastatin 10 HS. OPD review with Dr Sharma in 7 days. Patient counselled on red-flag symptoms requiring immediate return: fever > 38, dyspnoea, chest pain, persistent cough.',
  chips: [
    { label: '4 vitals', icon: 'gauge', variant: 'verified', category: 'vitals' },
    { label: '4 meds rx', icon: 'pill', variant: 'info', category: 'meds' },
    { label: '2 plan items', icon: 'clipboard', variant: 'info', category: 'plan' },
  ],
  vitals: [
    { kind: 'temp', kindHint: 'Temperature', label: 'Temp', value: 36.6, unit: '°C' },
    { kind: 'hr', kindHint: 'HR', label: 'HR', value: 76, unit: 'bpm' },
    { kind: 'spo2', kindHint: 'SpO2', label: 'SpO2', value: 97, unit: '%' },
    { kind: 'bp', kindHint: 'BP', label: 'BP', value: 122, valueDiastolic: 76, unit: 'mmHg' },
  ],
  rxMeds: [
    { name: 'Cefuroxime', dose: '500 mg', route: 'oral', frequency: 'BD', action: 'continue', condition: 'complete 3 more days', medClass: 'prescribed' },
    { name: 'Telma', dose: '40 mg', route: 'oral', frequency: 'OD', action: 'continue', medClass: 'prescribed' },
    { name: 'Metformin', dose: '500 mg', route: 'oral', frequency: 'BD', action: 'continue', medClass: 'prescribed' },
    { name: 'Atorvastatin', dose: '10 mg', route: 'oral', frequency: 'HS', action: 'continue', medClass: 'prescribed' },
  ],
  plans: [
    { text: 'OPD follow-up in 7 days', dueIn: '7 d', category: 'follow-up' },
    { text: 'Home BP and glucose log; flag fever > 38 °C', dueIn: '0 h', category: 'follow-up' },
  ],
});

// ---------------------------------------------------------------------------
// Sort by `at` ascending so timeline rendering is in chronological order.
// ---------------------------------------------------------------------------
events.sort((a, b) => String(a.at).localeCompare(String(b.at)));

// ---------------------------------------------------------------------------
// Output: events file, practitioners sidecar, bed registry
// ---------------------------------------------------------------------------
fs.mkdirSync(SEED, { recursive: true });
fs.mkdirSync(path.join(SEED, 'beds'), { recursive: true });

fs.writeFileSync(path.join(SEED, `${PATIENT_ID}.json`), JSON.stringify(events, null, 2));

const practitioners = {
  attending: { display: ATTENDING },
  capturedBy: { display: 'Healther bedside agent' },
};
fs.writeFileSync(path.join(SEED, `practitioners.${PATIENT_ID}.json`), JSON.stringify(practitioners, null, 2));

const bedEntry = {
  bedId: BED_ID,
  bedLabel: `Bed ${BED_NUMBER}`,
  ward: WARD,
  department: DEPARTMENT,
  patientId: PATIENT_ID,
  patient: {
    id: PATIENT_ID,
    mrn: PATIENT_MRN,
    displayName: PATIENT_NAME,
    sex: PATIENT_SEX,
    ageYears: PATIENT_AGE,
    birthDate: PATIENT_DOB,
    primaryCondition: PRIMARY_CONDITION,
    allergyLabel: ALLERGY_LABEL,
    attendingDisplay: ATTENDING,
  },
  admissionDateLabel: '17 May 2026',
  admissionDay: 4,
  admittedAt: dayOffset(-4, 14, 0),
  updatedAt: dayOffset(0, 9, 0),
  medplum: { patientId: null, encounterId: null, locationId: null },
  history: [{ action: 'admit', at: dayOffset(-4, 14, 0), patientId: PATIENT_ID, displayName: PATIENT_NAME, mrn: PATIENT_MRN }],
  fhirFailures: [],
};
fs.writeFileSync(path.join(SEED, 'beds', `${BED_ID}.json`), JSON.stringify(bedEntry, null, 2));

console.log(`✔ wrote ${events.length} events for ${PATIENT_NAME} (${PATIENT_ID})`);
console.log(`  → ${path.relative(ROOT, path.join(SEED, `${PATIENT_ID}.json`))}`);
console.log(`  → ${path.relative(ROOT, path.join(SEED, 'beds', `${BED_ID}.json`))}`);
