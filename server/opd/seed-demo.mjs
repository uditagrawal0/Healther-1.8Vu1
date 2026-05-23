/**
 * /api/v1/opd/_seed-demo — one-click "demo data" seeder used by the OPD hub.
 *
 * Modes:
 *   - 'ready'      : create Suman, walk through intake → AI extraction → READY.
 *                    Returns the encounter + token + magic-link.
 *   - 'fresh-link' : just create Suman's appointment + magic-link (no intake).
 *                    Use this to demo the patient-facing intake from scratch.
 *
 * Idempotent within the day: re-running with mode=ready re-uses the existing
 * Suman demo encounter if one already exists.
 */

import {
  createEncounter, upsertPatient, upsertAppointment, storeResource,
  listEncounters, getEncounter, transition, STATES,
} from './state-machine.mjs';
import { issueToken } from './magic-link.mjs';
import { runIntakeExtraction } from './intake-extraction.mjs';

const SUMAN_PATIENT = {
  id: 'pat-suman-demo',
  displayName: 'Suman Devi',
  phone: '+91 98XXX 98470',
  age: 42,
  sex: 'F',
  language: 'hi',
  mrn: 'UH-2026-04-2103',
};

const SUMAN_INTAKE_ITEMS = [
  { linkId: 'step1', text: 'Chief complaint', item: [{ linkId: 'step1.text', text: 'Answer', answer: [{ valueString: 'ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai. Subah uthi toh akadan lagti hai.' }] }] },
  { linkId: 'step2', text: 'History of present illness', item: [{ linkId: 'step2.text', text: 'Answer', answer: [{ valueString: 'Right knee predominantly. Started 6 months ago. Morning stiffness eases with movement. Occasional swelling. Worse on stairs.' }] }] },
  { linkId: 'step3', text: 'Allergies + past conditions', item: [{ linkId: 'step3.text', text: 'Answer', answer: [{ valueString: 'No known drug allergies. Mild acid reflux off and on. No surgeries.' }] }] },
  { linkId: 'step4', text: 'Current meds + family history', item: [{ linkId: 'step4.text', text: 'Answer', answer: [{ valueString: 'Telmisartan 40 OD for HTN since 4 years. Mother diabetes, father HTN.' }] }] },
  { linkId: 'step5', text: 'Lifestyle', item: [{ linkId: 'step5.text', text: 'Answer', answer: [{ valueString: 'Non-smoker. No alcohol. Mostly sedentary. Mixed Indian veg diet.' }] }] },
];

function findExistingSumanReady() {
  const today = new Date().toISOString().slice(0, 10);
  const encs = listEncounters({ date: today });
  return encs.find((e) => e.subject?.reference === `Patient/${SUMAN_PATIENT.id}` && e._healther?._demoSeed === true && e._state === STATES.READY);
}

async function buildAppointment(baseUrl, startISO) {
  const patient = upsertPatient(SUMAN_PATIENT);
  const appointment = upsertAppointment({
    id: 'appt-suman-demo-' + Date.now(),
    start: startISO || new Date(Date.now() + 25 * 60 * 1000).toISOString(),
    doctorId: 'sharma',
    doctorDisplay: 'Dr. Arvind Sharma',
    department: 'General Medicine',
    patientId: patient.id,
  });
  const encounter = await createEncounter({
    patient: { id: patient.id, displayName: patient.name[0].text, phone: patient.telecom?.[0]?.value, age: patient._healther?.age, sex: 'F' },
    appointment: {
      id: appointment.id, start: appointment.start, doctorId: 'sharma',
      doctorDisplay: 'Dr. Arvind Sharma', department: 'General Medicine',
    },
  });
  // Mark this as a demo-seeded encounter so we can find it later.
  encounter._healther = encounter._healther || {};
  encounter._healther._demoSeed = true;
  const token = issueToken({ encounterId: encounter.id, patientId: patient.id });
  const link = `${baseUrl}/healther/opd/intake?token=${token}`;
  await storeResource('Communication', {
    resourceType: 'Communication', status: 'preparation',
    medium: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationMode', code: 'WRITTEN', display: 'whatsapp' }] }],
    subject: { reference: `Patient/${patient.id}` },
    encounter: { reference: `Encounter/${encounter.id}` },
    payload: [{ contentString: link }],
    sent: new Date().toISOString(),
    _healther: { kind: 'intake_invitation', token, link, deferred: true },
  });
  return { patient, appointment, encounter, token, link };
}

async function walkToReady(encounterId) {
  await transition(encounterId, STATES.IN_PROGRESS, { actor: 'DemoSeed', activity: 'INTAKE_OPENED' });
  const qr = {
    resourceType: 'QuestionnaireResponse',
    status: 'completed',
    encounter: { reference: `Encounter/${encounterId}` },
    _encounterId: encounterId,
    authored: new Date().toISOString(),
    item: SUMAN_INTAKE_ITEMS,
  };
  await storeResource('QuestionnaireResponse', qr);
  await transition(encounterId, STATES.SUBMITTED, { actor: 'DemoSeed', activity: 'INTAKE_SUBMITTED' });
  await runIntakeExtraction(encounterId);
}

export function mountSeedRoutes(router) {
  router.post('/_seed-demo', async (req, res) => {
    try {
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const mode = (req.body && req.body.mode) || 'ready';

      if (mode === 'ready') {
        const existing = findExistingSumanReady();
        if (existing) {
          // Re-issue a token so the demo link is fresh.
          const token = issueToken({ encounterId: existing.id, patientId: SUMAN_PATIENT.id });
          const link = `${baseUrl}/healther/opd/intake?token=${token}`;
          return res.json({ reused: true, encounterId: existing.id, token, link, state: existing._state });
        }
        const seeded = await buildAppointment(baseUrl);
        await walkToReady(seeded.encounter.id);
        const final = getEncounter(seeded.encounter.id);
        const finalState = (final.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
        return res.json({
          reused: false,
          encounterId: seeded.encounter.id,
          token: seeded.token,
          link: seeded.link,
          patient: seeded.patient,
          state: finalState,
        });
      }

      if (mode === 'fresh-link') {
        const seeded = await buildAppointment(baseUrl);
        return res.json({
          reused: false,
          encounterId: seeded.encounter.id,
          token: seeded.token,
          link: seeded.link,
          patient: seeded.patient,
          state: STATES.DRAFT,
        });
      }

      res.status(400).json({ error: 'unknown mode' });
    } catch (e) {
      res.status(500).json({ error: e.message, stack: e.stack });
    }
  });
}
