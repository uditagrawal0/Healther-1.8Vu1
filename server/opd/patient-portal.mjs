/**
 * Patient portal: read visit summary, download prescription PDF, upload reports.
 * Auth: magic-link token tied to the encounter.
 */

import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import PDFDocument from 'pdfkit';
import {
  getEncounter, listResourcesByEncounter, storeResource, transition, STATES,
  getPatient, writeAuditEvent,
} from './state-machine.mjs';
import { requireMagicLink } from './magic-link.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, '..', '..', 'prototypes', 'data', 'uploads', 'opd');
fs.mkdirSync(UPLOADS, { recursive: true });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

function visitPayload(encounterId) {
  const enc = getEncounter(encounterId);
  if (!enc) return null;
  const patientId = enc.subject?.reference?.split('/')[1];
  const patient = patientId ? getPatient(patientId) : null;
  const visit = listResourcesByEncounter('Composition', encounterId).filter((c) => c.type?.coding?.[0]?.code === 'visit-summary').slice(-1)[0] || null;
  const meds = listResourcesByEncounter('MedicationRequest', encounterId);
  const paper = listResourcesByEncounter('DocumentReference', encounterId);
  return { encounter: enc, patient, visit, medications: meds, paperPrescription: paper.slice(-1)[0] || null };
}

export function mountPortalRoutes(router) {
  router.get('/portal/visit', requireMagicLink, async (req, res) => {
    let payload = visitPayload(req.opdAuth.encounterId);
    if (!payload) return res.status(404).json({ error: 'not-found' });
    const state = (payload.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
    if (state === STATES.PRESCRIBED) {
      try { await transition(req.opdAuth.encounterId, STATES.COMPLETED, { actor: 'Patient', activity: 'SUMMARY_VIEWED' }); } catch (_) {}
      payload = visitPayload(req.opdAuth.encounterId);
    }
    res.json(payload);
  });

  router.get('/portal/prescription/pdf', requireMagicLink, async (req, res) => {
    const payload = visitPayload(req.opdAuth.encounterId);
    if (!payload) return res.status(404).json({ error: 'not-found' });

    // Prefer the signed DocumentReference if present — that's the canonical
    // copy produced at sign time and stored on disk.
    const allDocs = listResourcesByEncounter('DocumentReference', req.opdAuth.encounterId) || [];
    const signed = allDocs.filter((d) => d._healther?.kind === 'signed-prescription').slice(-1)[0];
    if (signed?._healther?.pdfAbsPath && fs.existsSync(signed._healther.pdfAbsPath)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="prescription-${req.opdAuth.encounterId}.pdf"`);
      return fs.createReadStream(signed._healther.pdfAbsPath).pipe(res);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="prescription-${req.opdAuth.encounterId}.pdf"`);
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    doc.pipe(res);
    doc.fontSize(18).font('Helvetica-Bold').text('Healther OPD — Visit Summary', { align: 'left' });
    doc.moveDown(0.2);
    doc.fontSize(10).font('Helvetica').fillColor('#4A5968').text('City Hospital, Jodhpur · OPD');
    doc.moveDown(0.8);
    doc.fillColor('#0F1F2C').fontSize(12).font('Helvetica-Bold').text(payload.patient?.name?.[0]?.text || 'Patient');
    doc.font('Helvetica').fontSize(10).text(`Age/Sex: ${payload.patient?._healther?.age || '—'} / ${payload.patient?.gender || '—'}    MRN: ${payload.patient?.identifier?.[0]?.value || '—'}`);
    doc.text(`Visit: ${(payload.encounter.period?.start || '').slice(0, 10)}    Encounter: ${payload.encounter.id}`);
    doc.moveDown(0.8).strokeColor('#E3E8ED').moveTo(48, doc.y).lineTo(547, doc.y).stroke();

    doc.moveDown(0.6).fontSize(13).font('Helvetica-Bold').fillColor('#0F1F2C').text('Findings / Diagnosis');
    doc.fontSize(11).font('Helvetica').text(payload.visit?._draft?.findings_diagnosis || payload.visit?._draft?.diagnosis || '—');

    doc.moveDown(0.6).fontSize(13).font('Helvetica-Bold').text('Medications');
    doc.fontSize(11).font('Helvetica');
    if (!payload.medications?.length) doc.text('—');
    payload.medications.forEach((m, i) => {
      const text = m.medicationCodeableConcept?.text || 'Medication';
      const dose = m.dosageInstruction?.[0]?.text || '';
      doc.text(`${i + 1}. ${text}${dose ? '  ·  ' + dose : ''}`);
    });

    doc.moveDown(0.6).fontSize(13).font('Helvetica-Bold').text('Investigations');
    doc.fontSize(11).font('Helvetica').text((payload.visit?._draft?.investigations || []).map((x) => '· ' + (x.name || x)).join('\n') || '—');

    doc.moveDown(0.6).fontSize(13).font('Helvetica-Bold').text('Follow-up');
    doc.fontSize(11).font('Helvetica').text(payload.visit?._draft?.followup || '—');

    doc.moveDown(0.6).fontSize(13).font('Helvetica-Bold').text('Patient instructions');
    doc.fontSize(11).font('Helvetica').text(payload.visit?._draft?.patient_instructions || '—');

    doc.moveDown(1.2).fontSize(10).fillColor('#7A8896').text(`Generated ${new Date().toLocaleString('en-IN')} · Healther OPD`, { align: 'right' });
    doc.end();
  });

  router.post('/portal/upload', requireMagicLink, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'file required' });
      const filename = `upload-${req.opdAuth.encounterId}-${Date.now()}-${randomUUID().slice(0, 6)}`;
      const ext = (req.file.originalname.match(/\.[a-z0-9]+$/i) || [''])[0] || (req.file.mimetype.includes('pdf') ? '.pdf' : '.jpg');
      const abs = path.join(UPLOADS, filename + ext);
      fs.writeFileSync(abs, req.file.buffer);
      const docRef = await storeResource('DocumentReference', {
        resourceType: 'DocumentReference',
        status: 'current',
        type: { coding: [{ code: 'patient-upload' }] },
        encounter: { reference: `Encounter/${req.opdAuth.encounterId}` },
        _encounterId: req.opdAuth.encounterId,
        content: [{ attachment: {
          contentType: req.file.mimetype, url: `/uploads/opd/${filename + ext}`,
          title: req.file.originalname || 'Patient upload',
        }}],
      });
      await writeAuditEvent({ encounterId: req.opdAuth.encounterId, type: 'patient-upload', agent: 'Patient', outcome: '0' });
      res.json({ documentReference: docRef });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/portal/history', requireMagicLink, (req, res) => {
    // V1: just this visit.
    const payload = visitPayload(req.opdAuth.encounterId);
    res.json({ visits: payload ? [payload] : [] });
  });
}
