/**
 * Reception stub — read today's appointments + resend-link (handled in
 * appointment-ingestion.mjs). This file mounts a simple demo "links console"
 * route so the demo flow can show every magic link in one place while
 * WhatsApp delivery is deferred.
 */

import {
  listEncounters, getEncounter, getPatient,
} from './state-machine.mjs';
import { listLinksForEncounter } from './magic-link.mjs';

export function mountReceptionRoutes(router) {
  router.get('/reception/today', (req, res) => {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const encs = listEncounters({ date });
    const rows = encs.map((enc) => {
      const patientId = enc.subject?.reference?.split('/')[1];
      const patient = patientId ? getPatient(patientId) : null;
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
        links: listLinksForEncounter(enc.id),
      };
    });
    res.json({ date, rows });
  });

  router.get('/demo/links', (req, res) => {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const encs = listEncounters({ date });
    const rows = encs.map((enc) => {
      const patientId = enc.subject?.reference?.split('/')[1];
      const patient = patientId ? getPatient(patientId) : null;
      return {
        encounterId: enc.id,
        state: enc._state,
        patient: patient?.name?.[0]?.text || patientId,
        links: listLinksForEncounter(enc.id),
      };
    });
    res.json({ date, rows });
  });
}
