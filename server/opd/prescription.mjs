/**
 * Prescription writer + paper-photo OCR flow.
 *
 * Both paths terminate at /prescription/sign which creates:
 *   - one MedicationRequest per drug
 *   - one Composition (visit-summary, signed)
 *   - one canonical Provenance with intake + audio + photo (if any) referenced
 *   - encounter transition IN_CONSULT → PRESCRIBED
 */

import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import OpenAI from 'openai';
import PDFDocument from 'pdfkit';
import {
  storeResource, listResourcesByEncounter, transition, STATES,
  writeProvenance, getEncounter, getPatient,
} from './state-machine.mjs';
import { issueToken, listLinksForEncounter } from './magic-link.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dirname, '..', '..', 'prototypes', 'data', 'uploads', 'opd');
const SIGNED_PDFS = path.join(__dirname, '..', '..', 'prototypes', 'data', 'uploads', 'prescriptions');
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(SIGNED_PDFS, { recursive: true });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

const PRESCRIPTION_OCR_PROMPT = `Extract a clinical prescription from this image. Return strict JSON:
{
  "findings_diagnosis": string|null,
  "medications": [{"name": string, "strength": string|null, "frequency": string|null, "duration": string|null, "instructions": string|null, "indication": string|null, "confidence": number}],
  "investigations": [{"name": string, "instructions": string|null}],
  "followup": string|null,
  "patient_instructions": string|null,
  "overall_confidence": number
}
Use standard Indian clinical conventions (BD, TDS, SOS, OD). Preserve drug names exactly as written. Output JSON only.`;

async function ocrPaperPrescription(buffer, mimeType) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return {
      findings_diagnosis: '(OCR unavailable — set OPENAI_API_KEY)',
      medications: [],
      investigations: [], followup: null, patient_instructions: null, overall_confidence: 0,
      _stub: true,
    };
  }
  const client = new OpenAI({ apiKey: key });
  const dataUrl = `data:${mimeType || 'image/jpeg'};base64,${buffer.toString('base64')}`;
  const r = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: PRESCRIPTION_OCR_PROMPT },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    }],
    temperature: 0.1,
  });
  try { return JSON.parse(r.choices?.[0]?.message?.content || '{}'); } catch { return {}; }
}

export function mountPrescriptionRoutes(router) {
  router.post('/encounters/:id/paper-prescription', upload.single('file'), async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      if (!req.file) return res.status(400).json({ error: 'file required' });

      const filename = `opd-${req.params.id}-${Date.now()}-${randomUUID().slice(0, 6)}.jpg`;
      const abs = path.join(UPLOADS, filename);
      fs.writeFileSync(abs, req.file.buffer);

      const docRef = await storeResource('DocumentReference', {
        resourceType: 'DocumentReference',
        status: 'current',
        type: { coding: [{ code: 'paper-prescription' }] },
        subject: enc.subject,
        context: { encounter: [{ reference: `Encounter/${req.params.id}` }] },
        _encounterId: req.params.id,
        content: [{ attachment: {
          contentType: req.file.mimetype, url: `/uploads/opd/${filename}`,
          title: 'Photographed paper prescription',
        }}],
      });

      const parsed = await ocrPaperPrescription(req.file.buffer, req.file.mimetype);
      res.json({ documentReference: docRef, ocr: parsed });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/encounters/:id/prescription', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const existing = listResourcesByEncounter('Composition', req.params.id).filter((c) => c.type?.coding?.[0]?.code === 'prescription-draft').slice(-1)[0];
      const draft = {
        ...(existing || {}),
        resourceType: 'Composition',
        status: 'preliminary',
        type: { coding: [{ code: 'prescription-draft' }] },
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        date: new Date().toISOString(),
        title: 'Prescription draft',
        _draft: req.body?.draft || existing?._draft || {},
      };
      const stored = await storeResource('Composition', draft);
      res.json({ draft: stored });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/encounters/:id/prescription/sign', async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const { doctor = 'Dr. Sharma', evidence = [] } = req.body || {};

      // Resolve the draft: prefer body.draft if it carries medications,
      // else look up the most recent consult-draft / prescription-draft
      // Composition for this encounter. This way the bridge "Sign & send"
      // (which posts {doctor} only) still produces a populated prescription.
      let draft = req.body?.draft;
      if (!draft || !Array.isArray(draft.medications) || !draft.medications.length) {
        const allComps = listResourcesByEncounter('Composition', req.params.id);
        const consultDraft = allComps
          .filter((c) => c.type?.coding?.[0]?.code === 'consult-draft')
          .slice(-1)[0];
        const rxDraft = allComps
          .filter((c) => c.type?.coding?.[0]?.code === 'prescription-draft')
          .slice(-1)[0];
        const fromComp = (consultDraft || rxDraft)?._draft;
        if (fromComp && Array.isArray(fromComp.medications) && fromComp.medications.length) {
          draft = fromComp;
        } else if (draft && typeof draft === 'object') {
          // keep whatever user passed; medications may legitimately be empty
        } else {
          draft = fromComp || {};
        }
      }
      const meds = Array.isArray(draft?.medications) ? draft.medications : [];
      const medRequests = [];
      for (const m of meds) {
        const mr = await storeResource('MedicationRequest', {
          resourceType: 'MedicationRequest',
          status: 'active', intent: 'order',
          medicationCodeableConcept: { text: m.name },
          subject: enc.subject,
          encounter: { reference: `Encounter/${req.params.id}` },
          _encounterId: req.params.id,
          dosageInstruction: [{
            text: [m.strength || m.dose, m.frequency, m.duration, m.instructions].filter(Boolean).join(' · '),
            timing: m.frequency ? { code: { text: m.frequency } } : undefined,
            patientInstruction: m.instructions || null,
          }],
          reasonCode: (m.indication || m.reason) ? [{ text: m.indication || m.reason }] : undefined,
          requester: { display: doctor },
        });
        medRequests.push(mr);
      }
      const visit = await storeResource('Composition', {
        resourceType: 'Composition',
        status: 'final',
        type: { coding: [{ code: 'visit-summary' }] },
        encounter: { reference: `Encounter/${req.params.id}` },
        _encounterId: req.params.id,
        date: new Date().toISOString(),
        title: 'Visit summary & prescription',
        author: [{ display: doctor }],
        _draft: draft || {},
      });

      // Generate a one-page PDF and store it on disk + as a DocumentReference.
      const patientId = enc.subject?.reference?.split('/')[1];
      const patient = patientId ? getPatient(patientId) : null;
      const pdfFilename = `signed-${req.params.id}-${Date.now()}.pdf`;
      const pdfAbs = path.join(SIGNED_PDFS, pdfFilename);
      try {
        await renderPrescriptionPdf({ encounter: enc, patient, doctor, draft, medications: medRequests }, pdfAbs);
      } catch (e) {
        // Non-fatal — sign continues; patient PDF endpoint will re-render.
      }
      const pdfPath = `/uploads/prescriptions/${pdfFilename}`;

      const docRef = await storeResource('DocumentReference', {
        resourceType: 'DocumentReference',
        status: 'current',
        type: { coding: [{ code: 'signed-prescription' }] },
        subject: enc.subject,
        author: [{ display: doctor }],
        date: new Date().toISOString(),
        context: { encounter: [{ reference: `Encounter/${req.params.id}` }] },
        _encounterId: req.params.id,
        content: [{ attachment: {
          contentType: 'application/pdf',
          url: pdfPath,
          title: 'Signed prescription',
        }}],
        _healther: {
          kind: 'signed-prescription',
          pdfPath,
          pdfAbsPath: pdfAbs,
          encounterId: req.params.id,
          visitCompositionId: visit.id,
        },
      });

      // Build canonical Provenance with the full evidence chain.
      const intake = listResourcesByEncounter('QuestionnaireResponse', req.params.id).slice(-1)[0];
      const audio = listResourcesByEncounter('Media', req.params.id);
      const paper = listResourcesByEncounter('DocumentReference', req.params.id)
        .filter((d) => d.id !== docRef.id);
      const allEvidence = [
        ...(intake ? [{ reference: `QuestionnaireResponse/${intake.id}` }] : []),
        ...audio.map((m) => ({ reference: `Media/${m.id}` })),
        ...paper.map((d) => ({ reference: `DocumentReference/${d.id}` })),
        { reference: `DocumentReference/${docRef.id}` },
        { reference: `Composition/${visit.id}` },
        ...(Array.isArray(evidence) ? evidence : []),
      ];

      await writeProvenance({
        encounterId: req.params.id,
        fromState: STATES.IN_CONSULT, toState: STATES.PRESCRIBED,
        actor: doctor, activity: 'PRESCRIPTION_SIGNED',
        entity: allEvidence,
      });
      const result = await transition(req.params.id, STATES.PRESCRIBED, { actor: doctor, activity: 'PRESCRIPTION_SIGNED', entity: allEvidence });

      // Issue / re-use a magic-link token so the patient can open the portal.
      const existingLinks = listLinksForEncounter(req.params.id);
      let token = existingLinks[existingLinks.length - 1]?.token || null;
      if (!token) {
        token = issueToken({ encounterId: req.params.id, patientId });
      }
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const magicLink = `${baseUrl}/healther/opd/portal?token=${token}`;
      const pdfUrl = `${baseUrl}/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(token)}`;

      res.json({
        ok: true,
        medicationRequests: medRequests,
        visitSummary: visit,
        documentReference: docRef,
        pdfPath,
        pdfUrl,
        token,
        magicLink,
        state: result.encounter,
        evidence: allEvidence,
      });
    } catch (e) {
      if (e.code === 'BAD_TRANSITION') return res.status(400).json({ error: e.message });
      res.status(500).json({ error: e.message, stack: e.stack });
    }
  });

  router.get('/encounters/:id/prescription', (req, res) => {
    const draft = listResourcesByEncounter('Composition', req.params.id).filter((c) => c.type?.coding?.[0]?.code === 'prescription-draft').slice(-1)[0] || null;
    const signed = listResourcesByEncounter('Composition', req.params.id).filter((c) => c.type?.coding?.[0]?.code === 'visit-summary').slice(-1)[0] || null;
    const meds = listResourcesByEncounter('MedicationRequest', req.params.id);
    res.json({ draft, signed, medications: meds });
  });
}

/**
 * Render a clean one-page A4 prescription PDF to `outAbsPath`.
 * Resolves once the file is fully flushed.
 */
export async function renderPrescriptionPdf({ encounter, patient, doctor, draft, medications }, outAbsPath) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 42 });
      const ws = fs.createWriteStream(outAbsPath);
      ws.on('finish', () => resolve(outAbsPath));
      ws.on('error', reject);
      doc.pipe(ws);

      const ps = encounter._healther?.patientSnapshot || {};
      const ap = encounter._healther?.appointmentSnapshot || {};
      const today = new Date();
      const dateLabel = today.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

      // Hospital header
      doc.fillColor('#0F1F2C').font('Helvetica-Bold').fontSize(18)
        .text('Uttara Hospital', { continued: false });
      doc.font('Helvetica').fontSize(10).fillColor('#4A5968')
        .text('OPD · General Medicine · Jodhpur, Rajasthan')
        .text('+91 291 247 9847 · opd@uttara.healther.in');
      doc.moveDown(0.4);
      doc.strokeColor('#1689AE').lineWidth(1.5)
        .moveTo(42, doc.y).lineTo(553, doc.y).stroke();
      doc.moveDown(0.6);

      // Patient block
      const name = patient?.name?.[0]?.text || ps.displayName || 'Patient';
      const age = patient?._healther?.age || ps.age || '—';
      const sex = patient?.gender === 'female' ? 'F' : (patient?.gender === 'male' ? 'M' : (ps.sex || '—'));
      const mrn = patient?.identifier?.[0]?.value || ps.mrn || encounter.id;
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#0F1F2C').text(name, { continued: true })
        .font('Helvetica').fontSize(11).fillColor('#4A5968').text(`   ${age} ${sex}`);
      doc.font('Helvetica').fontSize(10).fillColor('#4A5968')
        .text(`MRN ${mrn}`, { continued: true })
        .text(`     Date: ${dateLabel}`, { align: 'left' });
      doc.text(`Doctor: ${doctor || ap.doctorDisplay || 'Dr. Sharma'}    Encounter: ${encounter.id}`);
      doc.moveDown(0.6);
      doc.strokeColor('#E3E8ED').lineWidth(1).moveTo(42, doc.y).lineTo(553, doc.y).stroke();

      function section(title) {
        doc.moveDown(0.6);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F6D8C').text(title.toUpperCase(), { characterSpacing: 1 });
        doc.moveDown(0.15);
      }
      function body(text) {
        doc.font('Helvetica').fontSize(10.5).fillColor('#0F1F2C').text(text || '—', { paragraphGap: 2 });
      }

      if (draft?.findings) { section('Findings'); body(draft.findings); }
      if (draft?.diagnosis) {
        section('Diagnosis');
        body(`${draft.diagnosis}${draft.icd10 ? `   (ICD-10: ${draft.icd10})` : ''}`);
      }

      section('Medications');
      const meds = Array.isArray(draft?.medications) ? draft.medications : [];
      if (!meds.length && Array.isArray(medications) && medications.length) {
        medications.forEach((m, i) => {
          const text = m.medicationCodeableConcept?.text || 'Medication';
          const dose = m.dosageInstruction?.[0]?.text || '';
          doc.font('Helvetica').fontSize(10.5).fillColor('#0F1F2C')
            .text(`${i + 1}. ${text}${dose ? '  ·  ' + dose : ''}`);
        });
      } else if (meds.length) {
        meds.forEach((m, i) => {
          doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F1F2C')
            .text(`${i + 1}. ${m.name}${m.dose ? `  ${m.dose}` : ''}`);
          const line = [m.frequency, m.duration, m.timing, m.instructions].filter(Boolean).join(' · ');
          if (line) doc.font('Helvetica').fontSize(10).fillColor('#4A5968').text(`   ${line}`);
          if (m.reason) doc.font('Helvetica-Oblique').fontSize(9.5).fillColor('#7A8896').text(`   ${m.reason}`);
          doc.moveDown(0.15);
        });
      } else {
        body('—');
      }

      const investigations = Array.isArray(draft?.investigations) ? draft.investigations : [];
      if (investigations.length) {
        section('Investigations');
        investigations.forEach((iv) => {
          const name = typeof iv === 'string' ? iv : (iv.name || '');
          const reason = typeof iv === 'string' ? '' : (iv.reason || iv.why || '');
          doc.font('Helvetica').fontSize(10.5).fillColor('#0F1F2C').text(`· ${name}${reason ? '  — ' + reason : ''}`);
        });
      }

      if (draft?.followup) { section('Follow-up'); body(draft.followup); }
      if (draft?.instructions) { section('Patient instructions'); body(draft.instructions); }

      // Signature block
      doc.moveDown(2);
      const sigY = doc.y;
      doc.strokeColor('#0F1F2C').lineWidth(0.6).moveTo(360, sigY + 28).lineTo(553, sigY + 28).stroke();
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F1F2C').text(doctor || 'Dr. Arvind Sharma', 360, sigY + 32);
      doc.font('Helvetica').fontSize(9).fillColor('#4A5968').text('General Medicine · Reg. No. RMC-XXXXX', 360, sigY + 47);
      doc.text(`Signed ${today.toLocaleString('en-IN')}`, 360, sigY + 60);

      // Footer
      doc.font('Helvetica').fontSize(8).fillColor('#7A8896')
        .text('Healther OPD · digitally generated · valid for 30 days · share PDF on WhatsApp', 42, 800, { width: 511, align: 'center' });

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}
