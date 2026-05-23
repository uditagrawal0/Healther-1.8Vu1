#!/usr/bin/env node
/**
 * scripts/demo-suman.mjs — end-to-end Healther OPD demo run.
 *
 * Requires the server to be running locally (or set HEALTHER_BASE_URL).
 * Walks Suman Devi through: appointment → magic-link intake → AI extraction
 * → doctor consult → prescription sign → patient portal view + PDF.
 *
 * Usage:
 *   FEATURE_OPD_ENABLED=1 npm run dev   # in a separate terminal
 *   npm run demo:suman
 */

const BASE = process.env.HEALTHER_BASE_URL || 'http://localhost:8787';

async function api(path, opts = {}) {
  const r = await fetch(BASE + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text; }
  if (!r.ok) throw new Error(`${opts.method || 'GET'} ${path} → ${r.status}: ${text}`);
  return body;
}

const log = (s) => console.log(`\n▸ ${s}`);

async function main() {
  log('1/8 · Reception creates Suman Devi appointment');
  const appt = await api('/api/v1/opd/appointments', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Suman Devi', phone: '+91 98XXX 98470', age: 42, sex: 'F', language: 'hi',
      appointment_iso: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. Arvind Sharma', department: 'General Medicine',
      mrn: 'UH-2026-04-2103',
    }),
  });
  console.log(`   patient=${appt.patient.id}  encounter=${appt.encounter.id}`);
  console.log(`   magic link: ${appt.link}`);
  const { token } = appt;
  const encounterId = appt.encounter.id;

  log('2/8 · Patient opens link, fills intake');
  await api(`/api/v1/opd/encounters/${encounterId}/intake?token=${encodeURIComponent(token)}`, {
    method: 'PATCH',
    body: JSON.stringify({ item: [
      { linkId: 'step1', item: [{ linkId: 'step1.text', answer: [{ valueString: 'ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai' }] }] },
      { linkId: 'step2', item: [{ linkId: 'step2.text', answer: [{ valueString: 'Started 6 months ago. Worse on stairs. No swelling.' }] }] },
      { linkId: 'step3', item: [{ linkId: 'step3.text', answer: [{ valueString: 'No known drug allergies. Acid reflux on and off.' }] }] },
      { linkId: 'step4', item: [{ linkId: 'step4.text', answer: [{ valueString: 'Telma 40 OD for HTN. Mother has diabetes.' }] }] },
      { linkId: 'step5', item: [{ linkId: 'step5.text', answer: [{ valueString: 'Non-smoker. No alcohol. Sedentary. Mixed Indian diet.' }] }] },
    ]}),
  });

  log('3/8 · Patient submits intake');
  await api(`/api/v1/opd/encounters/${encounterId}/intake/submit?token=${encodeURIComponent(token)}`, {
    method: 'POST', body: '{}',
  });

  log('4/8 · Wait for AI extraction → READY');
  const deadline = Date.now() + 30000;
  let state = 'SUBMITTED';
  while (Date.now() < deadline && state !== 'READY') {
    await new Promise((r) => setTimeout(r, 500));
    const e = await api(`/api/v1/opd/encounters/${encounterId}`);
    state = (e.encounter.extension || []).find((x) => x.url.endsWith('opd-state'))?.valueString;
    process.stdout.write('.');
  }
  console.log(`\n   state = ${state}`);

  log('5/8 · Doctor opens consult');
  await api(`/api/v1/opd/encounters/${encounterId}/consult/open`, {
    method: 'POST', body: JSON.stringify({ doctor: 'Dr. Sharma' }),
  });
  const consult = await api(`/api/v1/opd/encounters/${encounterId}/consult`);
  console.log(`   AI extraction has ${consult.extraction?.section?.length || 0} sections.`);

  log('6/8 · Doctor confirms chief complaint');
  await api(`/api/v1/opd/encounters/${encounterId}/intake/verify`, {
    method: 'POST', body: JSON.stringify({ sectionCode: 'chief_complaint', action: 'confirm', doctor: 'Dr. Sharma' }),
  });

  log('7/8 · Doctor signs prescription');
  const sign = await api(`/api/v1/opd/encounters/${encounterId}/prescription/sign`, {
    method: 'POST',
    body: JSON.stringify({
      doctor: 'Dr. Arvind Sharma',
      draft: {
        findings_diagnosis: 'Osteoarthritis of knees · Hypertension well controlled',
        medications: [
          { name: 'Paracetamol', strength: '650 mg', frequency: 'TDS', duration: '5 days', instructions: 'After meals' },
          { name: 'Glucosamine + Chondroitin', strength: '500/400 mg', frequency: 'OD', duration: '30 days' },
          { name: 'Telma', strength: '40 mg', frequency: 'OD', duration: 'continue', indication: 'HTN' },
        ],
        investigations: [{ name: 'X-ray both knees AP/lateral' }, { name: 'Fasting blood sugar' }, { name: 'HbA1c' }],
        followup: '2 weeks; sooner if pain worsens',
        patient_instructions: 'Daily 20 min walk on flat ground. Avoid stairs and squatting. Ice 15 min ×3/day.',
      },
    }),
  });
  console.log(`   ${sign.medicationRequests.length} MedicationRequests · evidence chain: ${sign.evidence.length} items`);

  log('8/8 · Patient views summary + downloads PDF');
  const visit = await api(`/api/v1/opd/portal/visit?token=${encodeURIComponent(token)}`);
  const finalState = (visit.encounter.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
  const pdfR = await fetch(`${BASE}/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(token)}`);
  const pdfBytes = (await pdfR.arrayBuffer()).byteLength;

  console.log('\n✓ Demo complete.');
  console.log(`  encounterId   : ${encounterId}`);
  console.log(`  final state   : ${finalState}`);
  console.log(`  medications   : ${visit.medications.length}`);
  console.log(`  PDF size      : ${pdfBytes} bytes`);
  console.log(`\nOpen any of these in your browser:`);
  console.log(`  ${BASE}/healther/opd/                              (hub — start here)`);
  console.log(`  ${BASE}/healther/opd/health                        (diagnostic — what's working)`);
  console.log(`  ${BASE}/healther/opd/intake?token=${token}      (Screen 1 — patient intake landing)`);
  console.log(`  ${BASE}/healther/opd/doctor/queue                  (Screen 5 — doctor queue)`);
  console.log(`  ${BASE}/healther/opd/doctor/consult/${encounterId} (Screen 6 — consult, 3-col)`);
  console.log(`  ${BASE}/healther/opd/doctor/consult-tablet/${encounterId} (Screen 6′ — consult, 4-phase tablet)`);
  console.log(`  ${BASE}/healther/opd/reception/queue               (Screen 9 — reception)`);
  console.log(`  ${BASE}/healther/opd/portal?token=${token}      (Screen 4 — patient post-visit)`);
}

main().catch((e) => { console.error('\n✗', e.message); process.exit(1); });
