/**
 * View adapter — returns display-ready data shapes for each design-system
 * mockup. The JSX files in `frontend/opd-design-system/` consume:
 *
 *   window.__OPD_DATA__.queue     — list of patient rows for queue.jsx
 *   window.__OPD_DATA__.reception — same shape for the reception queue
 *   window.__OPD_DATA__.encounter — full encounter for OPD Consult View
 *   window.__OPD_DATA__.intake    — intake landing / step / review data
 *   window.__OPD_DATA__.portal    — patient summary data
 *   window.__OPD_DATA__.meta      — { route, encounterId, token, lang, now }
 *
 * Every value is pre-formatted for display. The JSX must never JSON-stringify
 * an object into the UI — see the `current_medications` bug. Lists are arrays
 * of objects with named primitive fields. Empty fields are explicit nulls.
 *
 * Routes:
 *
 *   GET /api/v1/opd/view/queue/today
 *   GET /api/v1/opd/view/reception/today
 *   GET /api/v1/opd/view/encounter/:id
 *   GET /api/v1/opd/view/portal?token=…
 *
 * Plus a bootstrap script:
 *
 *   GET /api/v1/opd/view/bootstrap.js?route=…&id=…&token=…
 *     Returns: window.__OPD_DATA__ = { … }; dispatched as JS for inlining.
 */

import {
  listEncounters, getEncounter, listResourcesByEncounter,
  fetchEncounter, fetchEncountersForDay, fetchResourcesByEncounter,
  getPatient, listAllReports, listAppointments, STATES,
  listPatientsWithEncounterStats, listResources, listPatients,
} from './state-machine.mjs';
import { verifyToken } from './magic-link.mjs';
import { snapshot as flagSnapshot } from '../shared/feature-flags.mjs';
import { getQueueDepth as getMedplumQueueDepth, readPending as readMedplumPending } from '../medplum-retry-queue.mjs';
import { getMedplum } from '../medplum.mjs';

// ─────────────────────────────────────────────────────────────
// Helpers: turn FHIR/internal shapes into the JSX's display contract.
// ─────────────────────────────────────────────────────────────

function getEncounterState(enc) {
  if (!enc) return null;
  return (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString || null;
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch { return ''; }
}

function fmtDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
}

// Map internal state → the JSX's expected enum.
const STATE_TO_VIEW = {
  [STATES.DRAFT]:       'DRAFT',
  [STATES.IN_PROGRESS]: 'IN_PROGRESS',
  [STATES.SUBMITTED]:   'IN_PROGRESS',
  [STATES.READY]:       'READY',
  [STATES.IN_CONSULT]:  'IN_CONSULT',
  [STATES.PRESCRIBED]:  'COMPLETED',
  [STATES.COMPLETED]:   'COMPLETED',
  [STATES.ABANDONED]:   'DRAFT',
  [STATES.EXPIRED]:     'DRAFT',
};

const INTAKE_KIND = {
  [STATES.DRAFT]: 'not_started',
  [STATES.IN_PROGRESS]: 'in_progress',
  [STATES.SUBMITTED]: 'in_progress',
  [STATES.READY]: 'ready',
  [STATES.IN_CONSULT]: 'ready',
  [STATES.PRESCRIBED]: 'ready',
  [STATES.COMPLETED]: 'ready',
  [STATES.ABANDONED]: 'not_started',
  [STATES.EXPIRED]: 'not_started',
};

// ─────────────────────────────────────────────────────────────
// Intake extraction → display-ready sections.
// ─────────────────────────────────────────────────────────────

/**
 * Take a Composition (intake-summary) and produce the shape consult-intake.jsx
 * + intake-review.jsx expect.
 *
 *   {
 *     chief_complaint: { text, verbatim },
 *     history_present_illness: { bullets: [str] },
 *     allergies: { items: [{ name }], status: 'present'|'absent'|'unknown' },
 *     past_conditions: { items: [{ condition, since, status }] },
 *     current_medications: { items: [{ name, dose, frequency, duration }] },
 *     family_history: { items: [{ relation, condition }] },
 *     lifestyle: { bullets: [str] },
 *     missing: [str]
 *   }
 *
 * NO raw objects. NO JSON stringification. Every value is render-ready.
 */
function qrStepText(qr, n) {
  const step = qr?.item?.find((it) => it.linkId === `step${n}`);
  return step?.item?.[0]?.answer?.[0]?.valueString || '';
}

function shapeIntakeSections(composition, qr, patientSnap = {}) {
  // We deliberately do NOT fall back to patientSnap.displayName / age / sex
  // here. That snapshot is filled at appointment-creation time with whatever
  // the reception desk typed (or seeded demo values), and it used to leak
  // through to the review page as "real" patient info — the user saw the
  // seeded `Suman · 42 years · F · Jodhpur` line even after speaking their
  // own name. Personal info now comes ONLY from what the patient actually
  // said on step 1 (live-extracted facts or the verbatim transcript).
  const step1 = qrStepText(qr, 1);
  const step2 = qrStepText(qr, 2);
  const step3 = qrStepText(qr, 3);
  const step4 = qrStepText(qr, 4);
  const step5 = qrStepText(qr, 5);
  const healthBackgroundText = [step3, step4].filter(Boolean).join(' ');
  const verbatim = { step1, step2, step3, step4, step5 };
  const empty = {
    personal_information: { text: step1 || '', structured: null, verbatim: step1 || '' },
    chief_complaint: null,
    history_present_illness: { bullets: [], verbatim: step2 || '' },
    allergies: { items: [], status: 'unknown', verbatim: step4 || '' },
    past_conditions: { items: [], verbatim: step3 || '' },
    current_medications: { items: [], verbatim: step4 || '' },
    family_history: { items: [], verbatim: step3 || '' },
    lifestyle: { bullets: [], verbatim: step5 || '' },
    additional_information: { items: [] },
    health_background: { text: healthBackgroundText },
    verbatim,
    missing: [],
  };
  // Also collect any persisted live AI facts from the QR (written by
  // /intake/live-extract). These exist even before the final extraction has
  // run, so the review page can show structured facts while the patient is
  // still talking.
  const liveFacts = [];
  for (const it of qr?.item || []) {
    for (const sub of (it.item || [])) {
      if (sub?.linkId?.endsWith('.facts') && Array.isArray(sub._facts)) {
        for (const f of sub._facts) if (f?.label && f?.value) liveFacts.push(f);
      }
    }
  }
  function liveFactsAsLifestyle() {
    const bullets = [];
    const map = { smoking: ['smok', 'धूम्रपान'], alcohol: ['alcohol', 'drink', 'दारू', 'शराब'], exercise: ['exercise', 'walk', 'व्यायाम'], sleep: ['sleep', 'नींद'], work: ['work', 'job', 'काम'], diet: ['diet', 'खाना', 'food'] };
    for (const [key, hints] of Object.entries(map)) {
      const f = liveFacts.find((x) => hints.some((h) => String(x.label || '').toLowerCase().includes(h)));
      if (f) bullets.push(`${key.charAt(0).toUpperCase() + key.slice(1)}: ${f.value}`);
    }
    return bullets;
  }
  function liveFactsAsAdditional() {
    const known = ['name', 'age', 'sex', 'gender', 'phone', 'locality', 'address', 'smok', 'alcohol', 'drink', 'exercise', 'walk', 'sleep', 'work', 'diet', 'chief complaint', 'onset', 'severity', 'location', 'allergy', 'allergies', 'current medicine', 'medication', 'family'];
    return liveFacts
      .filter((f) => !known.some((h) => String(f.label || '').toLowerCase().includes(h)))
      .map((f) => ({ label: f.label, value: f.value }));
  }
  function liveFactsAsPersonal() {
    const map = { name: ['name', 'नाम'], age: ['age', 'उम्र'], sex: ['sex', 'gender', 'लिंग'], phone: ['phone', 'फ़ोन', 'फोन', 'mobile'], locality: ['locality', 'address', 'city', 'पता', 'शहर'] };
    const s = {};
    for (const [key, hints] of Object.entries(map)) {
      const f = liveFacts.find((x) => hints.some((h) => String(x.label || '').toLowerCase().includes(h)));
      if (f) s[key] = f.value;
    }
    return Object.keys(s).length ? s : null;
  }

  if (!composition?.section) {
    // No composition yet (intake not submitted or not extracted yet).
    // Return the empty shape with the *full* missing list so the doctor's
    // intake column shows "What we're missing" cards for every section.
    const personalStruct = liveFactsAsPersonal();
    const lifestyleBullets = liveFactsAsLifestyle();
    const fallback = {
      ...empty,
      personal_information: {
        text: personalStruct
          ? [personalStruct.name, personalStruct.age, personalStruct.sex, personalStruct.phone, personalStruct.locality].filter(Boolean).join(' · ')
          : empty.personal_information.text,
        structured: personalStruct,
        verbatim: step1 || '',
      },
      chief_complaint: step1 ? { text: step1, verbatim: step1 } : null,
      history_present_illness: { bullets: step2 ? [step2] : [], verbatim: step2 || '' },
      allergies: step4 ? { items: [], status: 'unknown', text: step4, verbatim: step4 } : empty.allergies,
      past_conditions: step3 ? { items: [{ condition: step3, since: null, status: null }], verbatim: step3 } : empty.past_conditions,
      family_history: step3 ? { items: [], verbatim: step3 } : empty.family_history,
      lifestyle: { bullets: lifestyleBullets.length ? lifestyleBullets : (step5 ? [step5] : []), verbatim: step5 || '' },
      additional_information: { items: liveFactsAsAdditional() },
    };
    const missing = [];
    if (!fallback.personal_information.text) missing.push('Personal information');
    if (!fallback.chief_complaint) missing.push('Chief complaint');
    if (!fallback.history_present_illness.bullets.length) missing.push('History of present illness');
    if (!step4) missing.push('Allergies');
    if (!step3) missing.push('Past conditions');
    if (!step4) missing.push('Current medications');
    if (!step3) missing.push('Family history');
    if (!fallback.lifestyle.bullets.length) missing.push('Lifestyle');
    return {
      ...fallback,
      missing,
    };
  }
  const out = { ...empty };
  for (const s of composition.section) {
    const code = s.code?.coding?.[0]?.code;
    const p = s._payload || {};
    switch (code) {
      case 'personal_information': {
        const structured = (p.name || p.age || p.sex || p.phone || p.locality)
          ? { name: p.name || null, age: p.age || null, sex: p.sex || null, phone: p.phone || null, locality: p.locality || null }
          : null;
        // Personal info text comes ONLY from what the patient said. We no
        // longer fall back to the appointment-time patient snapshot (which
        // was the seed-demo leak the user kept seeing).
        const text = p.text
          || (structured ? [structured.name, structured.age, structured.sex, structured.phone, structured.locality].filter(Boolean).join(' · ') : '')
          || step1
          || '';
        out.personal_information = { text, structured, verbatim: step1 || '' };
        break;
      }
      case 'chief_complaint':
        // The card now carries two clinical strings written by the
        // chief-complaint prompt: `doctor` (SOAP-style one-liner) +
        // `patient` (cleaned-up verbatim). We surface BOTH so the
        // review page can show the doctor line big and the patient
        // line small/grey underneath. `text` stays for legacy callers
        // (older view code that hadn't been updated yet).
        out.chief_complaint = {
          text: p.doctor || p.text || '',
          doctor: p.doctor || p.text || '',
          patient: p.patient || step1 || p.verbatim || '',
          verbatim: step1 || p.verbatim || '',
        };
        break;
      case 'history_present_illness': {
        const bullets = Array.isArray(p.items)
          ? p.items.map((i) => (typeof i === 'string' ? i : (i.text || i.point || JSON.stringify(i))))
          : (p.text ? [p.text] : []);
        out.history_present_illness = { bullets, verbatim: step2 || '' };
        break;
      }
      case 'allergies': {
        const items = Array.isArray(p.items)
          ? p.items.map((i) => ({ name: i.name || i.allergen || (typeof i === 'string' ? i : 'Allergy') }))
          : [];
        let status = 'unknown';
        if (p.status === 'present' || items.length) status = 'present';
        else if (p.status === 'absent' || p.text === 'None known' || p.text === 'No known allergies') status = 'absent';
        out.allergies = { items, status, text: p.text || '' };
        break;
      }
      case 'past_conditions': {
        const items = Array.isArray(p.items)
          ? p.items.map((i) => ({
              condition: i.condition || i.name || (typeof i === 'string' ? i : 'Condition'),
              since: i.since || null,
              status: i.status || null,
            }))
          : (p.text ? [{ condition: p.text, since: null, status: null }] : []);
        out.past_conditions = { items, verbatim: step3 || '' };
        break;
      }
      case 'current_medications': {
        const items = Array.isArray(p.items)
          ? p.items.map((i) => ({
              name: i.name || (typeof i === 'string' ? i : 'Medication'),
              dose: i.dose || i.strength || '',
              frequency: i.frequency || i.freq || '',
              duration: i.duration || i.since || '',
            }))
          : (p.text ? [{ name: p.text, dose: '', frequency: '', duration: '' }] : []);
        out.current_medications = { items, verbatim: step4 || '' };
        break;
      }
      case 'family_history': {
        const items = Array.isArray(p.items)
          ? p.items.map((i) => ({ relation: i.relation || 'family member', condition: i.condition || (typeof i === 'string' ? i : 'condition') }))
          : (p.text ? [{ relation: 'Family', condition: p.text }] : []);
        out.family_history = { items, verbatim: step3 || '' };
        break;
      }
      case 'lifestyle': {
        const bullets = [];
        if (p.smoking) bullets.push(`Smoking: ${p.smoking}`);
        if (p.alcohol) bullets.push(`Alcohol: ${p.alcohol}`);
        if (p.exercise) bullets.push(`Exercise: ${p.exercise}`);
        if (p.sleep) bullets.push(`Sleep: ${p.sleep}`);
        if (p.work) bullets.push(`Work: ${p.work}`);
        if (p.diet) bullets.push(`Diet: ${p.diet}`);
        if (!bullets.length && p.text) bullets.push(p.text);
        out.lifestyle = { bullets, verbatim: step5 || '' };
        break;
      }
      case 'additional_information': {
        const items = Array.isArray(p.items)
          ? p.items.map((i) => ({ label: i.label || i.title || '', value: i.value || i.text || (typeof i === 'string' ? i : '') })).filter((i) => i.label && i.value)
          : [];
        out.additional_information = { items };
        break;
      }
      default:
        break;
    }
  }
  // Always backfill with live-extracted facts (they were persisted on the QR).
  if (!out.additional_information.items.length) {
    out.additional_information = { items: liveFactsAsAdditional() };
  }
  if (!out.personal_information.structured) {
    out.personal_information.structured = liveFactsAsPersonal();
  }
  if (!out.lifestyle.bullets.length) {
    const lb = liveFactsAsLifestyle();
    if (lb.length) out.lifestyle = { bullets: lb, verbatim: step5 || '' };
  }
  // Compute "missing" sections — the design system uses these to render dashed cards.
  const missing = [];
  if (!out.personal_information.text) missing.push('Personal information');
  if (!out.chief_complaint) missing.push('Chief complaint');
  if (!out.history_present_illness.bullets.length) missing.push('History of present illness');
  if (out.allergies.status === 'unknown' && !step4) missing.push('Allergies');
  if (!out.past_conditions.items.length && !step3) missing.push('Past conditions');
  if (!out.current_medications.items.length && !step4) missing.push('Current medications');
  if (!out.family_history.items.length && !step3) missing.push('Family history');
  if (!out.lifestyle.bullets.length) missing.push('Lifestyle');
  out.missing = missing;
  return out;
}

// Persisted live facts grouped by step → exposed to the review page so it can
// render section-level toggles (AI extraction vs verbatim) and an Additional
// information card. Returned as a flat array; the JSX groups it.
function shapeIntakeLiveFacts(qr) {
  const out = [];
  for (const it of qr?.item || []) {
    for (const sub of (it.item || [])) {
      if (sub?.linkId?.endsWith('.facts') && Array.isArray(sub._facts)) {
        for (const f of sub._facts) {
          if (!f?.label || !f?.value) continue;
          out.push({ ...f, step: f.step || Number(String(it.linkId || '').replace(/[^0-9]/g, '')) || null });
        }
      }
    }
  }
  return out;
}

// Intake QuestionnaireResponse → "her exact words" per-step quotes.
function shapeIntakeVerbatim(qr) {
  if (!qr?.item) return [];
  return qr.item.map((step) => {
    const text = step.item?.[0]?.answer?.[0]?.valueString || '';
    return { stepId: step.linkId, label: step.text || step.linkId, text };
  }).filter((x) => x.text);
}

// Consult Media + draft → transcript bubbles + draft fields.
function shapeConsultDraft(rxComp) {
  const draft = rxComp?._draft || {};
  return {
    findings: draft.findings || draft.findings_diagnosis || '',
    diagnosis: draft.diagnosis || draft.provisional_diagnosis || '',
    icd10: draft.icd10 || null,
    medications: (draft.medications || []).map((m) => ({
      name: m.name || '',
      strength: m.strength || m.dose || '',
      route: m.route || 'PO',
      frequency: m.frequency || m.freq || '',
      duration: m.duration || '',
      instructions: m.instructions || '',
      indication: m.indication || '',
      confidence: typeof m.confidence === 'number' ? m.confidence : 1,
    })),
    investigations: (draft.investigations || []).map((x) => typeof x === 'string' ? { name: x, why: '' } : { name: x.name || '', why: x.why || x.reason || '' }),
    followup: draft.followup || '',
    instructions: draft.patient_instructions || draft.instructions || '',
  };
}

function shapeConsultTranscript(mediaList) {
  // mediaList = Media resources for this encounter, latest last.
  if (!Array.isArray(mediaList) || !mediaList.length) return [];
  const bubbles = [];
  let elapsed = 0;
  for (const m of mediaList) {
    if (m._healther?.sessionType !== 'opd-consult') continue;
    const t = m._transcript?.transcript;
    if (!t) continue;
    bubbles.push({
      speaker: m._healther?.speaker || 'Patient',
      role: m._healther?.role || 'patient',
      timestamp: fmtTime(m._healther?.recordedAt),
      elapsed,
      text: t,
    });
    elapsed += Math.max(1, Math.floor((m._transcript?.durationMs || 8000) / 1000));
  }
  return bubbles;
}

// Patient header chips for the consult view.
function shapeContextChips(intake, patientSnap) {
  const chips = [];
  if (intake.current_medications.items[0]) {
    const m = intake.current_medications.items[0];
    chips.push(`${m.name}${m.dose ? ' ' + m.dose : ''}${m.frequency ? ' · ' + m.frequency : ''}`.trim());
  }
  if (intake.allergies.status === 'absent') chips.push('No known allergies');
  else if (intake.allergies.items.length) chips.push('Allergies: ' + intake.allergies.items.map((a) => a.name).join(', '));
  if (intake.family_history.items.length) {
    const fh = intake.family_history.items.slice(0, 2).map((f) => `${f.condition} (${f.relation})`).join(', ');
    chips.push('Family h/o · ' + fh);
  }
  if (patientSnap?.bmi) chips.push(`BMI ${patientSnap.bmi}`);
  if (patientSnap?.locality || patientSnap?.language) {
    const tail = [patientSnap.locality, patientSnap.language === 'hi' ? 'Hindi preferred' : null].filter(Boolean).join(' · ');
    if (tail) chips.push({ text: tail, muted: true });
  }
  return chips;
}

// ─────────────────────────────────────────────────────────────
// Queue rows — for queue.jsx + reception queue.
// ─────────────────────────────────────────────────────────────

function shapeQueueRow(enc) {
  const state = getEncounterState(enc);
  const ps = enc._healther?.patientSnapshot || {};
  const ap = enc._healther?.appointmentSnapshot || {};
  return {
    id: enc.id,
    encounterId: enc.id,
    time: fmtTime(ap.start || enc.period?.start),
    name: ps.displayName || 'Patient',
    age: ps.age || null,
    sex: ps.sex || '',
    initials: initials(ps.displayName),
    phone: ps.phone || '',
    department: ap.department || 'General Medicine',
    doctor: ap.doctorDisplay || '',
    state: STATE_TO_VIEW[state] || 'DRAFT',
    rawState: state,
    intake: INTAKE_KIND[state] || 'not_started',
    preview: shapePreview(enc),
    highlight: state === STATES.READY,
  };
}

function shapePreview(enc) {
  // Pull the patient-snapshot age + a recent intake chief-complaint hint
  // so the queue row shows a couple of useful lines without re-fetching.
  const summary = enc._healther?.intakeSummary;
  if (Array.isArray(summary?.preview)) return summary.preview;
  const ps = enc._healther?.patientSnapshot || {};
  if (ps.chiefComplaint) return [ps.chiefComplaint];
  return [];
}

function todayEncounters() {
  const today = new Date().toISOString().slice(0, 10);
  const all = listEncounters({ date: today });
  return all.sort((a, b) => String(a._healther?.appointmentSnapshot?.start || '').localeCompare(String(b._healther?.appointmentSnapshot?.start || '')));
}

/**
 * Medplum-first version. The store fetches today's Encounters from Medplum
 * (returning [] when offline) and merges with the local disk shadow so any
 * encounter that hasn't yet synced is still shown to the reception desk.
 */
async function todayEncountersAsync() {
  const today = new Date().toISOString().slice(0, 10);
  const all = await fetchEncountersForDay(today);
  return (all || []).sort((a, b) => String(a._healther?.appointmentSnapshot?.start || a.period?.start || '')
    .localeCompare(String(b._healther?.appointmentSnapshot?.start || b.period?.start || '')));
}

// ─────────────────────────────────────────────────────────────
// Public route handlers
// ─────────────────────────────────────────────────────────────

export function mountViewAdapter(router) {
  router.get('/view/queue/today', async (req, res) => {
    try {
      const encs = await todayEncountersAsync();
      const rows = encs.map(shapeQueueRow);
      res.json({ ok: true, date: new Date().toISOString().slice(0, 10), rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/reception/today', async (req, res) => {
    try {
      const encs = await todayEncountersAsync();
      const rows = await Promise.all(encs.map(async (enc) => {
        const r = shapeQueueRow(enc);
        // Reception also wants the magic link last-resend timestamp. The
        // store-backed lookup resolves through Medplum first, so a link
        // re-sent from another reception desk reflects immediately.
        const comms = (await fetchResourcesByEncounter('Communication', enc.id)) || [];
        const last = comms.filter((c) => c._healther?.kind === 'intake_invitation').slice(-1)[0];
        r.linkLastSentAt = last?.sent || null;
        r.linkUrl = last?._healther?.link || null;
        r.priority = !!enc._healther?.priority;
        return r;
      }));
      res.json({ ok: true, date: new Date().toISOString().slice(0, 10), rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/encounter/:id', async (req, res) => {
    try {
      const enc = (await fetchEncounter(req.params.id)) || getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      const payload = await buildEncounterView(enc);
      res.json({ ok: true, ...payload });
    } catch (e) { res.status(500).json({ error: e.message, stack: e.stack }); }
  });

  router.get('/view/portal', async (req, res) => {
    try {
      const r = verifyToken(req.query.token);
      if (!r.ok) return res.status(401).json({ error: 'invalid-token', reason: r.reason });
      const enc = (await fetchEncounter(r.payload.encounterId)) || getEncounter(r.payload.encounterId);
      if (!enc) return res.status(404).json({ error: 'not-found' });
      res.json({ ok: true, ...(await buildPortalView(enc, r.payload)) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/reports', (req, res) => {
    try {
      res.json({ ok: true, ...buildReportsView() });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/schedule', (req, res) => {
    try {
      const days = Math.max(1, Math.min(14, Number(req.query.days || 7)));
      res.json({ ok: true, ...buildScheduleView({ days }) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/stats', (req, res) => {
    try {
      res.json({ ok: true, ...buildStatsView() });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/patients', (req, res) => {
    try { res.json({ ok: true, ...buildPatientsView() }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/settings', (req, res) => {
    try { res.json({ ok: true, ...buildSettingsView() }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.get('/view/bootstrap.js', async (req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const route = req.query.route || '';
    const id = req.query.id || '';
    const token = req.query.token || '';
    const lang = req.query.lang || 'en';
    try {
      const data = await buildBootstrapPayload({ route, id, token, lang, host: `${req.protocol}://${req.get('host')}` });
      res.send(`window.__OPD_DATA__ = ${JSON.stringify(data)};`);
    } catch (e) {
      res.send(`window.__OPD_DATA__ = { error: ${JSON.stringify(e.message)} };`);
    }
  });
}

async function buildEncounterView(enc) {
  const ps = enc._healther?.patientSnapshot || {};
  const ap = enc._healther?.appointmentSnapshot || {};
  const state = getEncounterState(enc);
  // Medplum-first reads. Store falls back to disk on transport failure and
  // merges any local-only rows that haven't synced yet, so the view is
  // always consistent regardless of network state.
  const qrs = await fetchResourcesByEncounter('QuestionnaireResponse', enc.id);
  const qr = (qrs || []).slice(-1)[0];
  const comps = await fetchResourcesByEncounter('Composition', enc.id);
  // An encounter can accumulate multiple intake Compositions over its life:
  //   • one written by /intake/extract on first submit
  //   • another every time the patient re-submits (review-page rerun)
  //   • one from `_seed-demo` when the demo encounter was reused
  // We always want the freshest one so the review page reflects what the
  // patient just said, not the seeded placeholder. Sort by `date` (set on
  // every write in intake-extraction.mjs) and `meta.lastUpdated` as a
  // tiebreaker.
  const intakeComps = (comps || []).filter((c) =>
    c._healther?.kind === 'intake-summary' || c.type?.coding?.[0]?.code === 'intake-summary');
  intakeComps.sort((a, b) => {
    const ad = a.date || a.meta?.lastUpdated || '';
    const bd = b.date || b.meta?.lastUpdated || '';
    return String(bd).localeCompare(String(ad));
  });
  const composition = intakeComps[0];
  // Same logic for prescription Compositions — newest wins.
  const rxComps = (comps || []).filter((c) =>
    c._healther?.kind === 'prescription' || c.type?.coding?.[0]?.code === 'prescription');
  rxComps.sort((a, b) => {
    const ad = a.date || a.meta?.lastUpdated || '';
    const bd = b.date || b.meta?.lastUpdated || '';
    return String(bd).localeCompare(String(ad));
  });
  const rxComp = rxComps[0];
  const meds = await fetchResourcesByEncounter('MedicationRequest', enc.id);
  const media = await fetchResourcesByEncounter('Media', enc.id);
  const intake = shapeIntakeSections(composition, qr, ps);
  const verbatim = shapeIntakeVerbatim(qr);
  const liveFacts = shapeIntakeLiveFacts(qr);
  const draft = shapeConsultDraft(rxComp);
  const transcript = shapeConsultTranscript(media);
  const chips = shapeContextChips(intake, ps);
  return {
    encounter: {
      id: enc.id,
      state: STATE_TO_VIEW[state] || 'DRAFT',
      rawState: state,
      mrn: ps.mrn || ('UH-' + enc.id.slice(-8).toUpperCase()),
      openedAt: enc.period?.start || ap.start,
    },
    patient: {
      displayName: ps.displayName || 'Patient',
      initials: initials(ps.displayName),
      age: ps.age || null,
      sex: ps.sex || '',
      phone: ps.phone || '',
      language: ps.language || 'en',
      department: ap.department || '',
      doctor: ap.doctorDisplay || '',
    },
    chips,
    intake,
    verbatim,
    liveFacts,
    intakeAudio: media.filter((m) => m._healther?.sessionType === 'opd-intake').map((m) => ({
      sessionId: m._healther?.sessionId,
      durationSec: Math.max(0, Math.floor((m._transcript?.durationMs || 0) / 1000)),
      transcript: m._transcript?.transcript || '',
      url: m._healther?.audioUrl || null,
    })),
    consult: {
      transcript,
      draft,
      signed: state === STATES.PRESCRIBED || state === STATES.COMPLETED,
    },
    medications: meds.map((m) => ({
      name: m.medicationCodeableConcept?.text || 'Medication',
      dose: m.dosageInstruction?.[0]?.text || '',
      reason: m.reasonCode?.[0]?.text || '',
    })),
  };
}

async function buildPortalView(enc, tokenPayload) {
  const view = await buildEncounterView(enc);
  return {
    ...view,
    portal: {
      tokenExp: tokenPayload.exp,
      pdfUrl: `/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(tokenPayload.raw || '')}`,
    },
  };
}

async function buildBootstrapPayload({ route, id, token, lang, host }) {
  const meta = { route, encounterId: id || null, token: token || null, lang, now: new Date().toISOString(), host };
  const payload = { meta };

  if (route === 'queue' || route === 'reception') {
    const encs = await todayEncountersAsync();
    const rows = encs.map(shapeQueueRow);
    if (route === 'reception') payload.reception = { rows, date: meta.now.slice(0, 10) };
    else payload.queue = { rows, date: meta.now.slice(0, 10) };
    return payload;
  }
  if (route === 'encounter' && id) {
    const enc = (await fetchEncounter(id)) || getEncounter(id);
    if (enc) payload.encounter = await buildEncounterView(enc);
    // Also include today's queue so the tablet consult's left rail (and any
    // other surface that mirrors the doctor's queue) shows REAL patients
    // instead of falling back to the hardcoded "Suman Devi · 42 F" demo array
    // embedded in components.jsx.
    try {
      const encs = await todayEncountersAsync();
      payload.queue = { rows: encs.map(shapeQueueRow), date: meta.now.slice(0, 10) };
    } catch (_) {}
    return payload;
  }
  if (route === 'intake' && token) {
    const r = verifyToken(token);
    if (r.ok) {
      const enc = (await fetchEncounter(r.payload.encounterId)) || getEncounter(r.payload.encounterId);
      if (enc) {
        payload.encounter = await buildEncounterView(enc);
        payload.intake = { encounterId: enc.id, token, lang };
        // Surface the verified encounter id on `meta` so the client doesn't
        // have to dig through nested keys to find it. The intake-review
        // page reads `meta.encounterId` first when refetching fresh data.
        payload.meta.encounterId = enc.id;
      }
    }
    return payload;
  }
  if (route === 'portal' && token) {
    const r = verifyToken(token);
    if (r.ok) {
      const enc = (await fetchEncounter(r.payload.encounterId)) || getEncounter(r.payload.encounterId);
      if (enc) payload.portal = await buildPortalView(enc, { ...r.payload, raw: token });
    }
    return payload;
  }
  if (route === 'reports') {
    payload.reports = buildReportsView();
    return payload;
  }
  if (route === 'schedule') {
    payload.schedule = buildScheduleView({ days: 7 });
    return payload;
  }
  if (route === 'patients') {
    payload.patients = buildPatientsView();
    return payload;
  }
  if (route === 'settings') {
    payload.settings = buildSettingsView();
    return payload;
  }
  return payload;
}

// ─────────────────────────────────────────────────────────────
// Reports view — every DocumentReference + Media in the system
// joined with patient + encounter context. Read-only.
// ─────────────────────────────────────────────────────────────
function buildReportsView() {
  const rows = listAllReports().map((r) => ({
    id: r.id,
    encounterId: r.encounter?.id || null,
    encounterState: STATE_TO_VIEW[r.encounter?.state] || (r.encounter?.state || null),
    patientName: r.patient?.displayName || 'Patient',
    patientInitials: initials(r.patient?.displayName),
    mrn: r.patient?.mrn || '',
    age: r.patient?.age || null,
    sex: r.patient?.sex || '',
    fileType: r.fileType,           // 'pdf' | 'image' | 'audio' | 'video' | 'file'
    docType: r.docType,             // 'paper-prescription' | 'patient-upload' | 'audio' | …
    title: r.title || r.docType || 'File',
    url: r.url || null,
    contentType: r.contentType || '',
    uploadedAt: r.uploadedAt || null,
    uploadedAtLabel: r.uploadedAt ? `${fmtDate(r.uploadedAt)} · ${fmtTime(r.uploadedAt)}` : '',
  }));
  // Group by patient for the JSX (which still gets the flat rows too).
  const byPatient = new Map();
  for (const r of rows) {
    const key = r.mrn || r.patientName;
    if (!byPatient.has(key)) byPatient.set(key, {
      key, patientName: r.patientName, mrn: r.mrn, initials: r.patientInitials,
      age: r.age, sex: r.sex, rows: [],
    });
    byPatient.get(key).rows.push(r);
  }
  const groups = Array.from(byPatient.values()).sort((a, b) =>
    String(b.rows[0]?.uploadedAt || '').localeCompare(String(a.rows[0]?.uploadedAt || '')));
  return {
    rows,
    groups,
    counts: {
      total: rows.length,
      pdf: rows.filter((r) => r.fileType === 'pdf').length,
      image: rows.filter((r) => r.fileType === 'image').length,
      audio: rows.filter((r) => r.fileType === 'audio').length,
      patients: groups.length,
    },
    generatedAt: new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// Schedule view — today + next N days, grouped by date.
// ─────────────────────────────────────────────────────────────
function buildScheduleView({ days = 7 } = {}) {
  const now = new Date();
  const startKey = now.toISOString().slice(0, 10);
  const dayKeys = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    dayKeys.push(d.toISOString().slice(0, 10));
  }
  // Build a quick lookup: encounter by appointment.id (if linked).
  const allEncs = listEncounters({});
  const byAppt = new Map();
  for (const e of allEncs) {
    const ap = e._healther?.appointmentSnapshot;
    if (ap?.id) byAppt.set(ap.id, e);
    // fallback: also key by start+patient if no id
  }
  const appts = listAppointments({}).slice().sort((a, b) =>
    String(a.start || '').localeCompare(String(b.start || '')));

  function dayLabel(key) {
    try {
      const d = new Date(key + 'T00:00:00');
      const today = startKey;
      const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
      const tomorrowKey = tomorrow.toISOString().slice(0, 10);
      if (key === today) return 'Today';
      if (key === tomorrowKey) return 'Tomorrow';
      return d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });
    } catch { return key; }
  }

  const dayMap = new Map(dayKeys.map((k) => [k, { date: k, label: dayLabel(k), rows: [] }]));

  for (const ap of appts) {
    const dayKey = (ap.start || '').slice(0, 10);
    if (!dayMap.has(dayKey)) continue;
    const enc = byAppt.get(ap.id) || allEncs.find((e) =>
      e._healther?.appointmentSnapshot?.start === ap.start
      && e.subject?.reference === (ap.participant?.find((p) => p.actor?.reference?.startsWith('Patient/'))?.actor?.reference));
    const ps = enc?._healther?.patientSnapshot || {};
    const state = enc ? getEncounterState(enc) : null;
    const doctorParticipant = (ap.participant || []).find((p) => p.actor?.reference?.startsWith('Practitioner/'));
    const patientRef = (ap.participant || []).find((p) => p.actor?.reference?.startsWith('Patient/'))?.actor?.reference;
    const patientId = patientRef?.replace(/^Patient\//, '') || null;
    const fallbackPatient = patientId ? getPatient(patientId) : null;
    const displayName = ps.displayName
      || fallbackPatient?.name?.[0]?.text
      || patientRef?.split('/').pop()
      || 'Patient';
    dayMap.get(dayKey).rows.push({
      id: ap.id,
      appointmentId: ap.id,
      encounterId: enc?.id || null,
      time: fmtTime(ap.start),
      timeIso: ap.start,
      patientName: displayName,
      patientInitials: initials(displayName),
      mrn: ps.mrn || (enc ? 'UH-' + String(enc.id).slice(-8).toUpperCase() : ''),
      age: ps.age || fallbackPatient?._healther?.age || null,
      sex: ps.sex || (fallbackPatient?.gender === 'female' ? 'F' : fallbackPatient?.gender === 'male' ? 'M' : ''),
      doctor: doctorParticipant?.actor?.display || enc?._healther?.appointmentSnapshot?.doctorDisplay || '',
      doctorId: doctorParticipant?.actor?.reference?.replace(/^Practitioner\//, '') || '',
      department: ap.serviceCategory?.[0]?.text || enc?._healther?.appointmentSnapshot?.department || '',
      state: STATE_TO_VIEW[state] || (state || 'DRAFT'),
      rawState: state,
    });
  }

  for (const day of dayMap.values()) {
    day.rows.sort((a, b) => String(a.timeIso || '').localeCompare(String(b.timeIso || '')));
  }
  const days_ = Array.from(dayMap.values());
  const totalAppointments = days_.reduce((n, d) => n + d.rows.length, 0);
  return {
    today: startKey,
    days: days_,
    totalAppointments,
    generatedAt: new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// Patients view — every Patient (alphabetic) with encounter stats.
// Powers /healther/opd/doctor/patients.
// ─────────────────────────────────────────────────────────────
function buildPatientsView() {
  const rawRows = listPatientsWithEncounterStats();
  const rows = rawRows.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    initials: initials(p.displayName),
    age: p.age,
    sex: p.sex,
    phone: p.phone,
    language: p.language,
    mrn: p.mrn,
    encounterCount: p.encounterCount || 0,
    lastEncounterId: p.lastEncounterId,
    lastEncounterState: p.lastEncounterState,
    lastEncounterStateView: STATE_TO_VIEW[p.lastEncounterState] || (p.lastEncounterState || null),
    lastEncounterAt: p.lastEncounterAt,
    lastEncounterAtLabel: p.lastEncounterAt ? fmtDate(p.lastEncounterAt) : '',
    lastEncounterDoctor: p.lastEncounterDoctor,
    lastEncounterDepartment: p.lastEncounterDepartment,
    consultHref: p.lastEncounterId ? `/healther/opd/doctor/consult/${encodeURIComponent(p.lastEncounterId)}` : null,
  }));
  return {
    rows,
    counts: {
      total: rows.length,
      withEncounters: rows.filter((r) => r.encounterCount > 0).length,
      withoutEncounters: rows.filter((r) => r.encounterCount === 0).length,
    },
    generatedAt: new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// Settings view — doctor profile + feature flags + lang default + counts.
// Powers /healther/opd/doctor/settings.
// ─────────────────────────────────────────────────────────────
function buildSettingsView() {
  const flags = flagSnapshot();
  const opdFlags = {};
  for (const [k, v] of Object.entries(flags || {})) {
    if (k.startsWith('FEATURE_OPD_')) opdFlags[k] = !!v;
  }
  const counts = {
    encounters: listEncounters({}).length,
    patients: listPatientsWithEncounterStats().length,
    appointments: listAppointments({}).length,
    documents: (listResources('DocumentReference') || []).length,
    media: (listResources('Media') || []).length,
  };
  return {
    doctor: {
      name: process.env.OPD_DOCTOR_NAME || 'Dr. Arvind Sharma',
      department: process.env.OPD_DOCTOR_DEPT || 'General Medicine',
      signatureLine: process.env.OPD_DOCTOR_SIGNATURE || 'Dr. Arvind Sharma, MBBS, MD (Gen Med) · Reg. UH/2014/00214',
      hospital: process.env.OPD_HOSPITAL_NAME || 'Uttara Hospital',
    },
    flags: opdFlags,
    counts,
    endpoints: {
      exportJson: '/api/v1/opd/_export.json',
      resetDemo: '/api/v1/opd/_health/reset-demo',
      health: '/api/v1/health',
    },
    languages: [
      { code: 'en', label: 'English', native: 'English' },
      { code: 'hi', label: 'Hindi', native: 'हिंदी' },
    ],
    generatedAt: new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// Stats view — live counts for the OPD hub tiles.
// Powers GET /api/v1/opd/view/stats and the hub.html refresh loop.
// All counts are derived from the on-disk encounter / patient / media stores;
// no other view payload is touched.
// ─────────────────────────────────────────────────────────────
function buildStatsView() {
  const todayKey = new Date().toISOString().slice(0, 10);
  const allEncs = listEncounters({});
  const todayEncs = allEncs.filter((e) => (e.period?.start || e._healther?.appointmentSnapshot?.start || '').slice(0, 10) === todayKey);

  function stateOf(e) { return getEncounterState(e); }

  function tally(encs) {
    const t = { encounters: encs.length, ready: 0, inConsult: 0, prescribed: 0, paperRx: 0 };
    for (const e of encs) {
      const s = stateOf(e);
      if (s === STATES.READY) t.ready += 1;
      if (s === STATES.IN_CONSULT) t.inConsult += 1;
      if (s === STATES.PRESCRIBED || s === STATES.COMPLETED) t.prescribed += 1;
    }
    return t;
  }

  const today = tally(todayEncs);
  const allTimeBase = tally(allEncs);

  // Paper-Rx encounters (today): any encounter that has a Media with
  // _healther.kind === 'paper-rx-photo' OR a Composition with kind === 'paper-rx-draft'.
  const allMedia = listResources('Media') || [];
  const allComp = listResources('Composition') || [];
  const paperEncIds = new Set();
  for (const m of allMedia) {
    if (m._healther?.kind === 'paper-rx-photo' && m._encounterId) paperEncIds.add(m._encounterId);
  }
  for (const c of allComp) {
    if (c._healther?.kind === 'paper-rx-draft' && c._encounterId) paperEncIds.add(c._encounterId);
  }
  for (const e of todayEncs) if (paperEncIds.has(e.id)) today.paperRx += 1;

  // All-time signed prescriptions: DocumentReference rows tagged signed-prescription.
  const allDocs = listResources('DocumentReference') || [];
  const signedRx = allDocs.filter((d) => d._healther?.kind === 'signed-prescription').length;

  const patients = (listPatients() || []).length;

  // Last seed-demo run: latest Communication with kind=intake_invitation that
  // was deferred (the seed-demo path tags those with deferred:true).
  const allComm = listResources('Communication') || [];
  let lastSeededAt = null;
  for (const c of allComm) {
    if (c._healther?.kind !== 'intake_invitation') continue;
    if (!c._healther?.deferred) continue;
    if (!lastSeededAt || String(c.sent || '') > lastSeededAt) lastSeededAt = c.sent || null;
  }

  let medplumPending = 0;
  let medplumPendingSample = [];
  try {
    medplumPending = getMedplumQueueDepth();
    medplumPendingSample = readMedplumPending(5);
  } catch (_) {}

  return {
    today: {
      encounters: today.encounters,
      ready: today.ready,
      inConsult: today.inConsult,
      prescribed: today.prescribed,
      paperRx: today.paperRx,
    },
    allTime: {
      patients,
      encounters: allTimeBase.encounters,
      signedRx,
    },
    medplum: {
      connected: Boolean(getMedplum()),
      pending: medplumPending,
      pendingSample: medplumPendingSample,
    },
    lastSeededAt,
    generatedAt: new Date().toISOString(),
  };
}

export { buildEncounterView, buildPortalView, buildBootstrapPayload, shapeQueueRow, buildReportsView, buildScheduleView, buildPatientsView, buildSettingsView, buildStatsView };
