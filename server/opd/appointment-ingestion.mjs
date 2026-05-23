/**
 * Appointment ingestion for Healther OPD.
 *
 * Adapters:
 *   - ManualEntryAdapter — admin/reception POST one at a time (default).
 *   - CSVImportAdapter   — daily CSV upload, columns:
 *        name,phone,age,sex,language,appointment_iso,doctor_id,doctor_name,department,mrn
 *
 * Each ingestion:
 *   1. find/create Patient
 *   2. create Appointment
 *   3. create OPD Encounter in DRAFT
 *   4. issue magic-link token (7-day TTL)
 *   5. write a Communication FHIR resource (medium = whatsapp, status =
 *      preparation) — WhatsApp BSP send is deferred to a later phase, but the
 *      Communication row is the audit trail of the intent.
 */

import { randomUUID } from 'crypto';
import multer from 'multer';
import {
  upsertPatient, upsertAppointment, createEncounter, storeResource,
  listAppointments, getEncounter, getAppointment, getPatient,
  listEncounters, flagEncounter,
} from './state-machine.mjs';
import { issueToken } from './magic-link.mjs';

const upload = multer();

function buildMagicLinkRow({ encounter, patient, appointment, baseUrl }) {
  const token = issueToken({ encounterId: encounter.id, patientId: patient.id });
  const link = `${baseUrl}/healther/opd/intake?token=${token}`;
  const comm = {
    resourceType: 'Communication',
    status: 'preparation',
    medium: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationMode', code: 'WRITTEN', display: 'whatsapp' }] }],
    subject: { reference: `Patient/${patient.id}` },
    encounter: { reference: `Encounter/${encounter.id}` },
    payload: [{ contentString: link }],
    sent: new Date().toISOString(),
    _healther: { kind: 'intake_invitation', token, link, deferred: true },
  };
  return { token, link, comm };
}

async function ingestOne(body, baseUrl) {
  const patient = upsertPatient({
    displayName: body.name,
    phone: body.phone,
    age: body.age != null ? Number(body.age) : null,
    sex: body.sex,
    language: body.language || 'hi',
    mrn: body.mrn,
  });
  const appointment = upsertAppointment({
    start: body.appointment_iso || body.start,
    doctorId: body.doctor_id,
    doctorDisplay: body.doctor_name,
    department: body.department,
    patientId: patient.id,
  });
  const encounter = await createEncounter({
    patient: {
      id: patient.id,
      displayName: patient.name[0].text,
      phone: patient.telecom?.[0]?.value,
      age: patient._healther?.age,
      sex: patient.gender === 'female' ? 'F' : 'M',
    },
    appointment: {
      id: appointment.id,
      start: appointment.start,
      doctorId: body.doctor_id,
      doctorDisplay: body.doctor_name,
      department: body.department,
    },
  });
  const { token, link, comm } = buildMagicLinkRow({ encounter, patient, appointment, baseUrl });
  const stored = await storeResource('Communication', comm);
  return { patient, appointment, encounter, communication: stored, token, link };
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const headers = lines.shift().split(',').map((s) => s.trim());
  return lines.map((line) => {
    const cols = line.split(',').map((s) => s.trim());
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i]; });
    return obj;
  });
}

export function mountAppointmentRoutes(router) {
  router.post('/appointments', async (req, res) => {
    try {
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const result = await ingestOne(req.body || {}, baseUrl);
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/appointments/import-csv', upload.single('file'), async (req, res) => {
    try {
      const text = req.file ? req.file.buffer.toString('utf8') : (req.body?.csv || '');
      const rows = parseCsv(text);
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const results = [];
      for (const row of rows) {
        try {
          results.push({ ok: true, ...(await ingestOne(row, baseUrl)) });
        } catch (e) {
          results.push({ ok: false, error: e.message, row });
        }
      }
      res.json({ processed: results.length, results });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/appointments/today', (req, res) => {
    const date = (req.query.date || new Date().toISOString().slice(0, 10));
    const appts = listAppointments({ date });
    const encs = listEncounters({ date });
    const rows = encs.map((enc) => {
      const patientId = enc.subject?.reference?.split('/')[1];
      const patient = patientId ? getPatient(patientId) : null;
      const apptRef = enc.appointment?.[0]?.reference?.split('/')[1];
      const appt = apptRef ? getAppointment(apptRef) : null;
      return {
        encounterId: enc.id,
        state: enc._state,
        start: enc.period?.start,
        patient: patient && {
          id: patient.id,
          name: patient.name?.[0]?.text,
          phone: patient.telecom?.[0]?.value,
          age: patient._healther?.age,
          sex: patient.gender === 'female' ? 'F' : 'M',
        },
        doctor: enc._healther?.appointmentSnapshot?.doctorDisplay,
        department: enc._healther?.department,
      };
    });
    res.json({ date, appointments: appts, rows });
  });

  router.post('/encounters/:id/flag', (req, res) => {
    try {
      const { key, value } = req.body || {};
      if (!key || typeof key !== 'string') {
        return res.status(400).json({ error: 'key (string) required' });
      }
      const enc = flagEncounter(req.params.id, key, value);
      if (!enc) return res.status(404).json({ error: 'encounter not found' });
      res.json({ ok: true, encounterId: enc.id, key, value, healther: enc._healther });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/encounters/:id/resend-link', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter not found' });
      const patientId = enc.subject?.reference?.split('/')[1];
      const patient = getPatient(patientId);
      const apptRef = enc.appointment?.[0]?.reference?.split('/')[1];
      const appt = apptRef ? getAppointment(apptRef) : null;
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const { token, link, comm } = buildMagicLinkRow({ encounter: enc, patient, appointment: appt, baseUrl });
      const stored = await storeResource('Communication', comm);
      res.json({ token, link, communication: stored });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
