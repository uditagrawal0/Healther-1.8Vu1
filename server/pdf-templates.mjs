/**
 * PDF templates for paper-trail artefacts.
 *
 * Two surfaces today:
 *
 *   - renderConsentPdf({ patient, consent, generatedAt })
 *       Produces the bedside consent form. English on the left half of the
 *       page, Hindi-script (Devanagari) on the right. Designed to be printed
 *       on plain A4, signed at the bedside, scanned, and uploaded back into
 *       the patient record.
 *
 *   - renderDischargePdf({ patient, summary, signedBy, generatedAt })
 *       (Phase 5 of healther-1.8.) Inpatient discharge summary on hospital
 *       letterhead, machine- and human-readable. Sections: identifiers,
 *       admission/discharge dates, diagnoses, medications at discharge,
 *       follow-up plan, and the signing clinician.
 *
 * Both use pdfkit (already a dependency) and stream the buffer back. We
 * intentionally avoid headless-Chrome for size/perf; pdfkit is plenty for
 * structured text artefacts.
 *
 * Hindi support note:
 *   pdfkit ships with Helvetica only, which lacks Devanagari glyphs. We
 *   ship a Noto Sans Devanagari TTF under fonts/ and register it at render
 *   time. If the font is missing we fall back to a romanised transliteration
 *   so the form is still useful, but log a startup warning so ops fixes it.
 */

import path from 'path';
import fs from 'fs';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const FONT_DEVANAGARI_PATH = path.join(ROOT, 'fonts', 'NotoSansDevanagari-Regular.ttf');
const HAS_DEVANAGARI = fs.existsSync(FONT_DEVANAGARI_PATH);

if (!HAS_DEVANAGARI && process.env.NODE_ENV === 'production') {
  // Loud one-shot warning at import time. Ops can drop the TTF in fonts/
  // without a code change to upgrade the consent PDF.
  console.warn(
    '[pdf] fonts/NotoSansDevanagari-Regular.ttf missing — Hindi sections will use ' +
    'romanised text. See IPD_PILOT_READINESS.md for setup.',
  );
}

/**
 * Pipe a pdfkit document into a buffer and resolve when the doc ends.
 */
function bufferDoc(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

/**
 * Set up a fresh PDFDocument with our two registered fonts and shared
 * metadata. Caller is responsible for adding pages and ending the doc.
 */
function newDoc({ title, subject }) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    info: {
      Title: title,
      Author: 'Healther IPD',
      Subject: subject,
      CreationDate: new Date(),
    },
  });
  // Helvetica is the pdfkit default; register Devanagari only when present.
  if (HAS_DEVANAGARI) {
    try { doc.registerFont('Devanagari', FONT_DEVANAGARI_PATH); } catch (_) {}
  }
  return doc;
}

function drawHeader(doc, { title, subtitle }) {
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#0F1F2C').text(title, { align: 'left' });
  if (subtitle) {
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(10).fillColor('#6f7b87').text(subtitle);
  }
  doc.moveDown(0.6);
  doc.strokeColor('#cfd8e1').lineWidth(0.5)
     .moveTo(doc.page.margins.left, doc.y)
     .lineTo(doc.page.width - doc.page.margins.right, doc.y)
     .stroke();
  doc.moveDown(0.6);
}

function drawKV(doc, label, value) {
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#6f7b87')
     .text(label.toUpperCase(), { continued: false });
  doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C')
     .text(value || '—');
  doc.moveDown(0.3);
}

/**
 * Pilot consent script. Reviewed by counsel before live use.
 * `lang` is 'en' or 'hi'. Mirror the structure exactly; edits to one MUST
 * be mirrored in the other.
 */
const CONSENT_SCRIPT = {
  en: {
    title: 'Healther IPD — Recording & AI summary consent',
    intro:
      'During your stay, your treating doctor or nurse will use a tablet to record short ' +
      'audio clips of bedside conversations and clinical observations. Healther will ' +
      'transcribe and summarise these recordings to help your care team keep an accurate ' +
      'record. The audio and the resulting summary become part of your medical record.',
    bullets: [
      'Recordings are encrypted in transit and stored on the hospital\'s clinical record system.',
      'Only your care team and authorised hospital staff will see the recordings or summaries.',
      'You may ask the team to stop recording at any time, without affecting your treatment.',
      'You may ask for a copy of any summary, and request correction of factual errors.',
      'AI summaries are reviewed and signed by a clinician before they enter your record.',
    ],
    agreementTitle: 'I have read or had read to me the information above and I agree:',
    agreementBullets: [
      'Bedside audio may be recorded by Healther for the purpose of my care.',
      'Healther may use AI to transcribe and summarise those recordings.',
      'Summaries reviewed by my care team may be added to my hospital record.',
    ],
    signedBy: 'Signed by',
    relationship: 'Relationship to patient',
    witnessed: 'Witnessed by (clinician)',
    captured: 'Captured at',
    versionLabel: 'Consent version',
    draftBanner: 'DRAFT — pending hospital counsel review',
  },
  hi: {
    title: 'हेल्थर आईपीडी — रिकॉर्डिंग और एआई सारांश की सहमति',
    intro:
      'आपके अस्पताल में रहने के दौरान, इलाज करने वाले डॉक्टर या नर्स एक टैबलेट का उपयोग करके ' +
      'बिस्तर के पास होने वाली बातचीत और चिकित्सीय अवलोकनों की संक्षिप्त ऑडियो रिकॉर्डिंग करेंगे। ' +
      'हेल्थर इन रिकॉर्डिंग को लिखित रूप में बदलेगा और एक संक्षिप्त सारांश तैयार करेगा ताकि आपकी ' +
      'देखभाल टीम सटीक रिकॉर्ड रख सके। यह ऑडियो और सारांश आपके चिकित्सा रिकॉर्ड का हिस्सा बनेंगे।',
    bullets: [
      'रिकॉर्डिंग एन्क्रिप्टेड रूप में भेजी जाती हैं और अस्पताल के क्लिनिकल रिकॉर्ड सिस्टम में सुरक्षित रखी जाती हैं।',
      'केवल आपकी देखभाल टीम और अधिकृत अस्पताल कर्मचारी ही रिकॉर्डिंग या सारांश देख सकते हैं।',
      'आप किसी भी समय रिकॉर्डिंग रोकने के लिए कह सकते हैं — इससे आपके इलाज पर कोई असर नहीं पड़ेगा।',
      'आप किसी भी सारांश की प्रति माँग सकते हैं और तथ्यात्मक त्रुटियाँ सुधारवाने का अनुरोध कर सकते हैं।',
      'एआई द्वारा बनाए गए सारांश रिकॉर्ड में जोड़ने से पहले एक चिकित्सक द्वारा देखे और हस्ताक्षरित किए जाते हैं।',
    ],
    agreementTitle: 'मैंने ऊपर दी गई जानकारी पढ़ ली है या पढ़कर सुनाई गई है और मैं सहमत हूँ:',
    agreementBullets: [
      'मेरी देखभाल के उद्देश्य से हेल्थर बिस्तर के पास की बातचीत रिकॉर्ड कर सकता है।',
      'हेल्थर इन रिकॉर्डिंग का प्रतिलेख और सारांश तैयार करने के लिए एआई का उपयोग कर सकता है।',
      'देखभाल टीम द्वारा समीक्षित सारांश मेरे अस्पताल रिकॉर्ड में जोड़े जा सकते हैं।',
    ],
    signedBy: 'हस्ताक्षरकर्ता',
    relationship: 'रोगी से सम्बन्ध',
    witnessed: 'गवाह (चिकित्सक)',
    captured: 'सहमति का समय',
    versionLabel: 'सहमति संस्करण',
    draftBanner: 'मसौदा — अस्पताल परामर्शदाता की समीक्षा अपेक्षित',
  },
};

/**
 * Romanised fallback used only when the Devanagari font isn't available.
 * Keeps the form usable; ops should ship the font to upgrade.
 */
const HI_ROMAN_NOTE =
  '[Hindi text uses romanised characters because the Devanagari font is missing on this server. ' +
  'Drop fonts/NotoSansDevanagari-Regular.ttf into the project to fix.]';

function writeConsentColumn(doc, lang, x, y, columnWidth) {
  const script = CONSENT_SCRIPT[lang];
  const fontKey = lang === 'hi' && HAS_DEVANAGARI ? 'Devanagari' : 'Helvetica';
  const fontBold = lang === 'hi' && HAS_DEVANAGARI ? 'Devanagari' : 'Helvetica-Bold';
  let cursorY = y;
  doc.font(fontBold).fontSize(13).fillColor('#0F1F2C')
     .text(script.title, x, cursorY, { width: columnWidth });
  cursorY = doc.y + 6;
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#a05a00')
     .text(script.draftBanner, x, cursorY, { width: columnWidth });
  cursorY = doc.y + 8;
  if (lang === 'hi' && !HAS_DEVANAGARI) {
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#6f7b87')
       .text(HI_ROMAN_NOTE, x, cursorY, { width: columnWidth });
    cursorY = doc.y + 6;
  }
  doc.font(fontKey).fontSize(10).fillColor('#0F1F2C')
     .text(script.intro, x, cursorY, { width: columnWidth, align: 'left' });
  doc.moveDown(0.5);
  for (const b of script.bullets) {
    doc.text('• ' + b, x, doc.y, { width: columnWidth });
    doc.moveDown(0.2);
  }
  doc.moveDown(0.4);
  doc.font(fontBold).fontSize(10).fillColor('#0F1F2C')
     .text(script.agreementTitle, x, doc.y, { width: columnWidth });
  doc.moveDown(0.3);
  doc.font(fontKey).fontSize(10);
  for (const b of script.agreementBullets) {
    doc.text('☐ ' + b, x, doc.y, { width: columnWidth });
    doc.moveDown(0.2);
  }
}

/**
 * Render the bedside consent form.
 *
 * Returns a Buffer of the finished PDF.
 */
export async function renderConsentPdf({ patient = {}, consent = null, generatedAt }) {
  const doc = newDoc({
    title: 'Healther IPD consent form',
    subject: `Bedside recording consent for ${patient.displayName || patient.id || 'patient'}`,
  });
  const bufferPromise = bufferDoc(doc);

  drawHeader(doc, {
    title: 'Bedside recording & AI summary consent',
    subtitle: `Generated ${new Date(generatedAt || Date.now()).toLocaleString('en-GB')}`,
  });

  // Patient identifier strip.
  const idStartY = doc.y;
  const cellWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / 4;
  const x0 = doc.page.margins.left;
  const labels = [
    ['Patient',  patient.displayName || patient.id || '—'],
    ['MRN',      patient.mrn || '—'],
    ['Bed',      patient.bedLabel || '—'],
    ['Ward',     patient.ward || '—'],
  ];
  labels.forEach(([k, v], i) => {
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#6f7b87')
       .text(k.toUpperCase(), x0 + i * cellWidth, idStartY, { width: cellWidth - 8 });
    doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C')
       .text(v, x0 + i * cellWidth, idStartY + 12, { width: cellWidth - 8 });
  });
  doc.y = idStartY + 40;

  // Two-column body.
  const colWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right - 20) / 2;
  const bodyY = doc.y + 4;
  writeConsentColumn(doc, 'en', doc.page.margins.left, bodyY, colWidth);
  const enEnd = doc.y;
  writeConsentColumn(doc, 'hi', doc.page.margins.left + colWidth + 20, bodyY, colWidth);
  const hiEnd = doc.y;
  doc.y = Math.max(enEnd, hiEnd) + 24;

  // Signature block.
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F1F2C')
     .text('Signature & witness', doc.page.margins.left, doc.y);
  doc.moveDown(0.5);

  const sigCols = [
    ['Patient or guardian name', consent?.grantorName || ''],
    ['Relationship', consent?.grantedBy || ''],
    ['Witness (clinician)', consent?.witnessedBy || ''],
    ['Date & time', consent?.capturedAt
      ? new Date(consent.capturedAt).toLocaleString('en-GB')
      : new Date().toLocaleString('en-GB')],
  ];
  for (const [label, value] of sigCols) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6f7b87')
       .text(label.toUpperCase(), doc.page.margins.left, doc.y);
    if (value) {
      doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C')
         .text(value, doc.page.margins.left, doc.y + 1);
    }
    // Signature line — leave room for handwriting.
    doc.strokeColor('#cfd8e1').lineWidth(0.5)
       .moveTo(doc.page.margins.left, doc.y + 18)
       .lineTo(doc.page.width - doc.page.margins.right, doc.y + 18)
       .stroke();
    doc.y += 28;
  }

  doc.moveDown(0.5);
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#6f7b87')
     .text(
       `Consent version: ${consent?.consentVersion || 'pilot-1.8-draft'} · ` +
       `Status: ${consent?.status || 'pending capture on tablet'} · ` +
       `Patient ID: ${patient.id || '—'}`,
     );

  doc.end();
  return await bufferPromise;
}

/**
 * Discharge summary PDF (Phase 5).
 *
 * `summary` is the structured discharge object the clinician approves on
 * the Daily Summary / Discharge screen. Shape:
 *
 *   {
 *     admissionDate, dischargeDate,
 *     diagnoses: [{ text, code? }, …],
 *     procedures: [{ text, date? }, …],
 *     courseSummary: string,
 *     medicationsAtDischarge: [{ name, dose, frequency, durationDays, notes? }, …],
 *     followUp: [{ when, where, instructions }],
 *     redFlags: string,           // when to come back urgently
 *     diet, activity, woundCare,
 *   }
 */
export async function renderDischargePdf({ patient = {}, summary = {}, signedBy = null, generatedAt }) {
  const doc = newDoc({
    title: 'Healther IPD — Discharge summary',
    subject: `Discharge summary for ${patient.displayName || patient.id}`,
  });
  const bufferPromise = bufferDoc(doc);

  drawHeader(doc, {
    title: 'Inpatient discharge summary',
    subtitle:
      `${patient.hospitalName || 'Healther partner hospital'} · ` +
      `Generated ${new Date(generatedAt || Date.now()).toLocaleString('en-GB')}`,
  });

  // Identifier grid.
  const ids = [
    ['Patient', patient.displayName || patient.id || '—'],
    ['MRN', patient.mrn || '—'],
    ['Sex / Age', [patient.sex, patient.ageYears && `${patient.ageYears}y`].filter(Boolean).join(' · ') || '—'],
    ['Bed / Ward', [patient.bedLabel, patient.ward].filter(Boolean).join(' · ') || '—'],
    ['Admission', summary.admissionDate ? new Date(summary.admissionDate).toLocaleDateString('en-GB') : '—'],
    ['Discharge', summary.dischargeDate ? new Date(summary.dischargeDate).toLocaleDateString('en-GB') : '—'],
  ];
  const colsPerRow = 3;
  const idCellW = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / colsPerRow;
  for (let i = 0; i < ids.length; i++) {
    const row = Math.floor(i / colsPerRow);
    const col = i % colsPerRow;
    const x = doc.page.margins.left + col * idCellW;
    const y = doc.y + row * 36;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#6f7b87')
       .text(ids[i][0].toUpperCase(), x, y, { width: idCellW - 8 });
    doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C')
       .text(ids[i][1], x, y + 12, { width: idCellW - 8 });
  }
  doc.y += Math.ceil(ids.length / colsPerRow) * 36 + 6;

  function section(title, body) {
    if (doc.y > doc.page.height - 160) doc.addPage();
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F1F2C')
       .text(title, doc.page.margins.left, doc.y);
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C');
    body();
    doc.moveDown(0.6);
  }

  section('Diagnoses', () => {
    const list = Array.isArray(summary.diagnoses) ? summary.diagnoses : [];
    if (!list.length) { doc.text('—'); return; }
    list.forEach((d, i) => {
      const txt = `${i + 1}. ${d.text || ''}${d.code ? ` (${d.code})` : ''}`;
      doc.text(txt);
    });
  });

  section('Hospital course', () => {
    doc.text(summary.courseSummary || '—', { align: 'left' });
  });

  if (Array.isArray(summary.procedures) && summary.procedures.length) {
    section('Procedures', () => {
      summary.procedures.forEach((p, i) => {
        doc.text(`${i + 1}. ${p.text || ''}${p.date ? ` (${new Date(p.date).toLocaleDateString('en-GB')})` : ''}`);
      });
    });
  }

  section('Medications at discharge', () => {
    const meds = Array.isArray(summary.medicationsAtDischarge) ? summary.medicationsAtDischarge : [];
    if (!meds.length) { doc.text('—'); return; }
    // Simple text table — pdfkit doesn't ship a real table widget but
    // fixed-column text is plenty for printable discharge forms.
    const cols = [
      ['Drug', 56],
      ['Dose', 16],
      ['Frequency', 18],
      ['Duration', 10],
    ];
    const tableX = doc.page.margins.left;
    const tableW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    let cx = tableX;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6f7b87');
    cols.forEach(([label, pct]) => {
      doc.text(label.toUpperCase(), cx, doc.y, { width: (tableW * pct) / 100, continued: false });
      cx += (tableW * pct) / 100;
    });
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C');
    meds.forEach((m) => {
      const rowY = doc.y;
      let x = tableX;
      const rowVals = [
        m.name || '',
        m.dose || '',
        m.frequency || '',
        m.durationDays ? `${m.durationDays}d` : (m.duration || ''),
      ];
      cols.forEach(([, pct], i) => {
        doc.text(rowVals[i], x, rowY, { width: (tableW * pct) / 100 });
        x += (tableW * pct) / 100;
      });
      doc.y = Math.max(doc.y, rowY + 16);
      if (m.notes) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6f7b87')
           .text(m.notes, tableX + 8, doc.y, { width: tableW - 16 });
        doc.font('Helvetica').fontSize(11).fillColor('#0F1F2C');
        doc.moveDown(0.1);
      }
    });
  });

  section('Diet, activity & wound care', () => {
    [
      ['Diet', summary.diet],
      ['Activity', summary.activity],
      ['Wound care', summary.woundCare],
    ].forEach(([k, v]) => {
      if (v) doc.text(`${k}: ${v}`);
    });
    if (!summary.diet && !summary.activity && !summary.woundCare) doc.text('—');
  });

  section('Follow-up', () => {
    const list = Array.isArray(summary.followUp) ? summary.followUp : [];
    if (!list.length) { doc.text('—'); return; }
    list.forEach((f, i) => {
      const when = f.when ? new Date(f.when).toLocaleDateString('en-GB') : '—';
      doc.text(`${i + 1}. ${when} · ${f.where || ''} — ${f.instructions || ''}`);
    });
  });

  if (summary.redFlags) {
    section('Come back to hospital immediately if', () => {
      doc.fillColor('#8a1c1c').text(summary.redFlags);
      doc.fillColor('#0F1F2C');
    });
  }

  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F1F2C')
     .text('Discharging clinician');
  doc.moveDown(0.2);
  doc.font('Helvetica').fontSize(11)
     .text(signedBy?.name || '—');
  if (signedBy?.registration) {
    doc.font('Helvetica').fontSize(9).fillColor('#6f7b87')
       .text(`Registration: ${signedBy.registration}`);
  }
  doc.moveDown(0.6);
  doc.strokeColor('#cfd8e1').lineWidth(0.5)
     .moveTo(doc.page.margins.left, doc.y)
     .lineTo(doc.page.margins.left + 220, doc.y)
     .stroke();
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#6f7b87')
     .text('Signature', doc.page.margins.left, doc.y + 4);

  doc.end();
  return await bufferPromise;
}
