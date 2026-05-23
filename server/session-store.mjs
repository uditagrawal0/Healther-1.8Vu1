/**
 * File-backed per-patient event store.
 * Used as a local source of truth when Medplum is not configured,
 * and as a staging buffer even when Medplum is connected so the UI
 * can reflect newly-signed events without waiting for search indexing.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  vitalIconForKind,
  symptomIconForName,
  cleanMedicationName,
  medicationDisplayText as canonicalMedDisplay,
  formatMedicationPhrase,
  medicationActionIcon,
  medicationActionVariant,
} from './event-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'prototypes', 'data', 'session');
const UPLOAD_DIR = path.join(ROOT, 'prototypes', 'data', 'uploads');

function ensureDirs() {
  fs.mkdirSync(DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
ensureDirs();

function storePath(patientId) {
  const safe = String(patientId || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(DIR, `${safe}.json`);
}

export function readEvents(patientId) {
  const p = storePath(patientId);
  if (!fs.existsSync(p)) return [];
  try {
    const raw = fs.readFileSync(p, 'utf8');
    const j = JSON.parse(raw);
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

export function writeEvents(patientId, events) {
  const p = storePath(patientId);
  fs.writeFileSync(p, JSON.stringify(events, null, 2), 'utf8');
}

export function appendEvents(patientId, newEvents) {
  const current = readEvents(patientId);
  // Every record gets a `recordedAt` stamp the moment it lands in the
  // session store, distinct from `at` (which is the *effective* clinical
  // timestamp — when the fact actually happened in the real world). When
  // the caller already supplied recordedAt (e.g. for resyncs), keep it.
  // For brand-new records the two will match for live voice rounds; for
  // uploaded prescriptions or "log this med two hours ago" voice corrections
  // they'll diverge, which is exactly what the timeline sort toggle uses
  // to decide where to slot the row.
  const nowIso = new Date().toISOString();
  const stamped = newEvents.map((ev) => ({
    ...ev,
    recordedAt: ev.recordedAt || nowIso,
  }));
  const appended = [...current, ...stamped];
  writeEvents(patientId, appended);
  return appended;
}

/**
 * Remove any prior `kind: 'composition'` rows for this patient that match
 * the given compositionId AND are still in `state: 'draft'`. Called from
 * the sign path so the verified row written by sign-composition replaces
 * the durable draft created at draft-composition time, instead of showing
 * both in the timeline / pending inbox.
 */
export function removeDraftCompositions(patientId, compositionId) {
  if (!compositionId) return;
  const current = readEvents(patientId);
  const filtered = current.filter((e) =>
    !(e && e.kind === 'composition' && e.state === 'draft' && e.compositionId === compositionId)
  );
  if (filtered.length !== current.length) writeEvents(patientId, filtered);
}

/**
 * Remove every record (composition + every fact row) tied to this
 * compositionId that is still in `state: 'draft'`. Called by sign-composition
 * after a draft (most often from /upload/auto-draft) is being promoted to
 * verified — the sign path will append fresh verified rows from the same
 * extraction, so the draft fan-out must go to avoid double rendering.
 */
export function removeDraftRecordsForComposition(patientId, compositionId) {
  if (!compositionId) return;
  const current = readEvents(patientId);
  const filtered = current.filter((e) =>
    !(e && e.state === 'draft' && e.compositionId === compositionId)
  );
  if (filtered.length !== current.length) writeEvents(patientId, filtered);
}

export function clearEvents(patientId) {
  const p = storePath(patientId);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

export function saveUpload(buffer, mimetype, originalname) {
  ensureDirs();
  const ext =
    (originalname && path.extname(originalname)) ||
    (mimetype === 'image/png' ? '.png' : mimetype === 'image/jpeg' ? '.jpg' : '.bin');
  const id = crypto.randomUUID();
  const fname = `${id}${ext}`;
  const abs = path.join(UPLOAD_DIR, fname);
  fs.writeFileSync(abs, buffer);
  return { id, filename: fname, url: `/uploads/${fname}`, bytes: buffer.length };
}

export function uploadsAbsPath(filename) {
  return path.join(UPLOAD_DIR, path.basename(filename));
}

/* ----------------- Practitioner registry (per patient) -----------------
 * Tiny file-backed store so the bedside workspace can switch attending
 * doctors and add new ones without depending on Medplum being connected.
 * Persisted to prototypes/data/session/practitioners.<patientId>.json
 */
function practitionersPath(patientId) {
  const safe = String(patientId || 'default').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(DIR, `practitioners.${safe}.json`);
}

const DEFAULT_PRACTITIONERS = [
  { id: 'arvind-sharma', displayName: 'Dr. Arvind Sharma', role: 'Attending · General Medicine' },
  { id: 'meera-iyer',    displayName: 'Dr. Meera Iyer',    role: 'Pulmonology consult' },
  { id: 'rohan-mehta',   displayName: 'Dr. Rohan Mehta',   role: 'Junior resident' },
];

export function readPractitioners(patientId) {
  const p = practitionersPath(patientId);
  if (!fs.existsSync(p)) {
    const seed = { attendingId: DEFAULT_PRACTITIONERS[0].id, list: DEFAULT_PRACTITIONERS };
    fs.writeFileSync(p, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!Array.isArray(j.list)) j.list = DEFAULT_PRACTITIONERS;
    if (!j.attendingId) j.attendingId = j.list[0]?.id || DEFAULT_PRACTITIONERS[0].id;
    return j;
  } catch {
    return { attendingId: DEFAULT_PRACTITIONERS[0].id, list: DEFAULT_PRACTITIONERS };
  }
}

export function writePractitioners(patientId, data) {
  const p = practitionersPath(patientId);
  fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

export function getAttendingPractitioner(patientId) {
  const reg = readPractitioners(patientId);
  return reg.list.find((p) => p.id === reg.attendingId) || reg.list[0] || null;
}

function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40);
}

export function upsertPractitioner(patientId, body) {
  const reg = readPractitioners(patientId);
  const out = { attendingId: reg.attendingId, list: [...reg.list] };

  if (body && body.add && (body.add.displayName || '').trim()) {
    const name = body.add.displayName.trim();
    const role = (body.add.role || 'Doctor').trim();
    const id = body.add.id || `${slugify(name)}-${crypto.randomUUID().slice(0,4)}`;
    if (!out.list.some((p) => p.id === id)) {
      out.list.push({ id, displayName: name, role });
    }
    if (body.attendingId === undefined) out.attendingId = id; // newly added → become attending unless told otherwise
  }

  if (body && Array.isArray(body.list)) {
    out.list = body.list
      .filter((p) => p && (p.displayName || '').trim())
      .map((p) => ({
        id: p.id || slugify(p.displayName),
        displayName: p.displayName.trim(),
        role: (p.role || 'Doctor').trim(),
      }));
  }

  if (body && body.attendingId) {
    if (out.list.some((p) => p.id === body.attendingId)) {
      out.attendingId = body.attendingId;
    }
  }

  if (!out.list.some((p) => p.id === out.attendingId)) {
    out.attendingId = out.list[0]?.id || DEFAULT_PRACTITIONERS[0].id;
  }

  writePractitioners(patientId, out);
  return out;
}

/** Build human-friendly timeline event entries from session records. */
/**
 * Threshold for "retroactive" facts. A vital/med/symptom whose effective time
 * is more than this far from the round's signing time is considered to have
 * happened earlier (e.g. "fever was 99 two hours ago"). It gets surfaced as a
 * standalone timeline row at the historical time, with a "logged at <round
 * time>" annotation. Within-threshold facts are folded into the Composition
 * row's chips/details — never both, so the timeline never double-counts.
 */
const RETRO_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export function sessionEventsForTimeline(patientId) {
  const records = readEvents(patientId);
  // Pre-build a map of compositionId → signing timestamp (ms). Fact records
  // (observation/medication/symptom) belonging to a Composition use this to
  // decide whether they should appear as a standalone timeline row (only when
  // the fact happened far from the signing time, i.e. retroactively logged).
  const compAtMs = new Map();
  for (const r of records) {
    if (r.kind === 'composition' && r.compositionId && r.at) {
      compAtMs.set(r.compositionId, new Date(r.at).getTime());
    }
  }

  const out = [];
  for (const r of records) {
    const ev = toTimelineEvent(r);
    if (!ev) continue;
    const isFact = r.kind === 'observation' || r.kind === 'medication' || r.kind === 'symptom';
    if (isFact && r.compositionId && compAtMs.has(r.compositionId)) {
      const compMs = compAtMs.get(r.compositionId);
      const factMs = new Date(r.at || 0).getTime();
      const drift = Math.abs(factMs - compMs);
      // Suppression rule (revised):
      //   Suppress this local-mirror fact row ONLY when the fact was
      //   *confirmed* in Medplum AND it falls inside the same round.
      //   "Confirmed" = the writer stamped a Medplum-side id onto the
      //   record (observationId / medicationStatementId / carePlanId).
      //   When Medplum rejected the write — most commonly because the
      //   patient's `subject` reference doesn't resolve — the local
      //   mirror is the only copy of the fact in the system, so we MUST
      //   keep emitting it. Otherwise the timeline tabs read zero meds /
      //   symptoms / vitals even though the data was extracted and signed.
      const medplumConfirmed = (r.kind === 'observation' && !!r.observationId)
        || (r.kind === 'medication' && !!r.medicationStatementId)
        || (r.kind === 'symptom' && !!r.observationId);
      // Keep emitting the local mirror when the record carries structured
      // metadata that the bare-bones Medplum resource doesn't (e.g.
      // medClass/actor on medications). mergeTimelines dedupes by FHIR id
      // so the row never doubles up — we just enrich the canonical
      // Medplum copy with the local-only fields.
      const localHasExtra = r.kind === 'medication' && (r.medClass || r.actor);
      if (medplumConfirmed && drift < RETRO_THRESHOLD_MS && !localHasExtra) {
        continue;
      }
      // Otherwise: keep the row. If the fact was retroactive (drift >=
      // threshold), tag it so the UI can render a "Logged retroactively"
      // badge regardless of whether Medplum confirmed.
      if (drift >= RETRO_THRESHOLD_MS) {
        ev.retroactive = true;
        ev.retroactiveAt = new Date(compMs).toISOString();
        ev.retroactiveAtLabel = formatTimeMs(compMs);
      }
      // For non-confirmed within-round facts, mark them so the UI can
      // distinguish "captured but not yet synced to Medplum" if it cares.
      if (!medplumConfirmed) {
        ev.medplumPending = true;
      }
    }
    out.push(ev);
  }
  return out;
}

function formatTimeMs(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function toTimelineEvent(r) {
  const at = r.at || new Date().toISOString();
  const recordedAt = r.recordedAt || at;
  const dt = new Date(at);
  const timeLabel = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  const recordedDt = new Date(recordedAt);
  const recordedTimeLabel = `${String(recordedDt.getHours()).padStart(2, '0')}:${String(recordedDt.getMinutes()).padStart(2, '0')}`;
  const base = {
    id: r.id,
    at,
    recordedAt,
    time: timeLabel,
    recordedTime: recordedTimeLabel,
    recordedDay: isToday(recordedDt) ? 'Today' : recordedDt.toDateString(),
    recordedDayEmphasis: isToday(recordedDt),
    day: isToday(dt) ? 'Today' : dt.toDateString(),
    dayEmphasis: isToday(dt),
    dayKey: 'day3',
    state: r.state || 'verified',
    sourceType: 'session',
    // Passthrough FHIR ids so the Medplum-timeline merger can dedupe a row
    // that exists in both the session JSON and Medplum.
    compositionId: r.compositionId,
    observationId: r.observationId,
    medicationStatementId: r.medicationStatementId,
    documentReferenceId: r.documentReferenceId,
    carePlanId: r.carePlanId,
    carePlanActivityIndex: r.carePlanActivityIndex,
    // mergeTimelines uses sessionEventFhirId(ev) which prefers
    // ev.fhirResourceType + ev.fhirId. Stamping these from the record
    // (when present) lets the merger collapse a local mirror against
    // its Medplum-side counterpart deterministically — instead of relying
    // on the legacy compositionId/observationId branches, which break for
    // local-fallback ids that don't exist in Medplum.
    fhirResourceType: r.fhirResourceType,
    fhirId: r.fhirId,
    // Source attachment metadata (filename, mimetype, blob URL,
    // DocumentReference id) — set when the record came from /upload/auto-draft
    // or a sign that carried sourceFile through. Surfaced as a small chip
    // on the timeline / glance / AI Review fact rows.
    sourceFile: r.sourceFile || null,
  };
  if (r.kind === 'composition') {
    return {
      ...base,
      category: r.category || 'rounds',
      typeLabel: r.typeLabel || 'Signed event',
      typeIcon: r.typeIcon || 'stethoscope',
      title: r.title || 'Clinician event',
      summary: r.summary || r.text || '',
      chips: r.chips || [],
      details: r.details || null,
      meta: r.meta || { text: r.author || 'Clinician' },
    };
  }
  if (r.kind === 'upload') {
    return {
      ...base,
      kind: 'upload',
      category: 'uploads',
      typeLabel: r.label || 'Uploaded file',
      typeIcon: 'file-text',
      title: r.label || r.originalname || 'Uploaded file',
      summary: r.ocrSummary || '',
      chips: [{ label: r.mimetype || 'file', icon: 'paperclip', variant: 'neutral' }],
      meta: { text: `Uploaded · ${r.bytes ? formatBytes(r.bytes) : 'file'}` },
      // Preserve the binary URL + DocumentReference id on the timeline
      // event so mergeTimelines() can dedupe a bare upload row against
      // the rich Composition row that points at the same file. Without
      // these, every uploaded file shows TWICE on the timeline.
      url: r.url || null,
      documentReferenceId: r.documentReferenceId || null,
      mimetype: r.mimetype || null,
      bytes: r.bytes || null,
    };
  }
  if (r.kind === 'observation') {
    const bpSuffix = r.vitalKind === 'bp' && r.valueDiastolic != null
      ? `/${r.valueDiastolic}` : '';
    const fallback = `${r.label || 'Vital'}: ${r.value ?? ''}${bpSuffix}${r.unit ? ' ' + r.unit : ''}`.trim();
    const vIcon = vitalIconForKind(r.vitalKind);
    return {
      ...base,
      category: 'vitals',
      typeLabel: 'Vital recorded',
      typeIcon: vIcon,
      title: r.text || fallback,
      summary: '',
      chips: [{ label: r.kindHint || 'Vital', icon: vIcon, variant: 'verified' }],
    };
  }
  if (r.kind === 'medication') {
    const cleaned = cleanMedicationName(r.name) || r.name;
    // Prefer the speaker's natural phrasing ("Given him Pantocid 40 mg IV BD")
    // when it survived the extraction. Fall back to the canonical phrase.
    const canonical = r.canonicalText
      || canonicalMedDisplay({ name: cleaned, dose: r.dose, route: r.route, frequency: r.frequency })
      || cleaned;
    const baseDisplay = (r.text && r.text.trim()) ? r.text : canonical;
    // Conditional/PRN trigger lives next to the title so the doctor sees it
    // inline ("Pantocid 40 mg IV BD · for fever") and as a "PRN" chip.
    const trigger = (r.condition && String(r.condition).trim()) ? String(r.condition).trim() : '';
    const display = trigger ? `${baseDisplay} · ${trigger}` : baseDisplay;
    const action = String(r.action || 'continue').toLowerCase();
    const actionIcon = medicationActionIcon(action);
    const variant = medicationActionVariant(action);
    const medClass = r.medClass || null;
    // For administration events, prefer an "Administered" chip label so the
    // Meds tab + Upcoming dock can distinguish "we gave it" rows from the
    // doctor's order rows without scraping the structured payload.
    const chipLabel = medClass === 'administered'
      ? 'Administered'
      : (action === 'continue' ? 'Med' : capitalize(action));
    const chips = [{ label: chipLabel, icon: actionIcon, variant }];
    if (trigger) chips.push({ label: 'PRN', icon: 'alert-triangle', variant: 'warning' });
    return {
      ...base,
      category: 'meds',
      typeLabel: medClass === 'administered'
        ? 'Medication administered'
        : action === 'start' ? 'Medication started'
        : action === 'stop' ? 'Medication stopped'
        : action === 'change' ? 'Medication changed'
        : action === 'review' ? 'Medication review'
        : 'Medication',
      typeIcon: actionIcon,
      title: display,
      summary: r.instruction || '',
      chips,
      // Top-level convenience copies so consumers (Meds tab, Upcoming dock)
      // don't have to peek into `structured` to filter administration rows
      // or join an admin back to its parent prescription.
      medClass,
      administrationOf: r.administrationOf || null,
      // Surface the structured payload to the timeline UI so the Meds tab
      // can render the prescribed-vs-administered asymmetric card layout
      // and the structured breakdown strip on standalone med rows too —
      // not just on items expanded from inside a round/note.
      structured: {
        name: cleaned,
        dose: r.dose || null,
        route: r.route || null,
        frequency: r.frequency || null,
        action,
        condition: trigger || null,
        medClass,
        actor: r.actor || null,
        when: r.effectiveAt || null,
        natural: r.text || null,
        administrationOf: r.administrationOf || null,
      },
    };
  }
  if (r.kind === 'symptom') {
    const sevChip = Number.isFinite(Number(r.severity))
      ? [{ label: `Severity ${r.severity}/10`, icon: 'activity',
          variant: r.severity >= 7 ? 'warning' : (r.severity >= 4 ? 'neutral' : 'verified') }]
      : [{ label: 'Symptom', icon: 'activity', variant: 'neutral' }];
    const sName = r.text || r.name;
    return {
      ...base,
      category: 'symptoms',
      typeLabel: 'Symptom',
      typeIcon: symptomIconForName(sName),
      title: sName,
      chips: sevChip,
    };
  }
  if (r.kind === 'plan') {
    const dueChip = r.dueIn ? [{ label: `Due ${r.dueIn}`, icon: 'clock', variant: 'info' }] : [];
    const planCat = String(r.category || '').toLowerCase();
    let uiCategory = 'notes';
    let typeLabel = 'Plan';
    let typeIcon = 'clipboard';
    let chipLabel = 'Plan';
    let chipIcon = 'clipboard';
    if (/^(test|lab|imaging)$/i.test(planCat)) {
      uiCategory = 'tests';
      typeLabel = planCat === 'imaging' ? 'Imaging order' : 'Test ordered';
      typeIcon = 'microscope';
      chipLabel = planCat === 'imaging' ? 'Imaging' : 'Test';
      chipIcon = 'microscope';
    } else if (/^(procedure|surgery|intervention)$/i.test(planCat)) {
      uiCategory = 'procedures';
      typeLabel = 'Procedure planned';
      typeIcon = 'scissors';
      chipLabel = 'Procedure';
      chipIcon = 'scissors';
    } else if (/^med/i.test(planCat)) {
      uiCategory = 'meds';
      typeLabel = 'Med plan';
      typeIcon = 'pill';
      chipLabel = 'Med plan';
      chipIcon = 'pill';
    }
    return {
      ...base,
      category: uiCategory,
      typeLabel,
      typeIcon,
      title: r.text,
      chips: [{ label: chipLabel, icon: chipIcon, variant: 'info' }, ...dueChip],
    };
  }
  if (r.kind === 'note') {
    return {
      ...base,
      category: 'notes',
      typeLabel: r.label || 'Quick note',
      typeIcon: 'sticky-note',
      title: r.title || (r.text ? r.text.split(/[.\n]/)[0].slice(0, 80) : 'Quick note'),
      summary: r.text || '',
      chips: r.chips || [{ label: 'Note', icon: 'sticky-note', variant: 'neutral' }],
      // Surfacing the per-fact details so the Meds / Vitals / Symptoms
      // / Plan filter tabs can expand quick-note items the same way they
      // expand round items. Without this the chip says "2 meds" but the
      // Meds tab is empty when filtered.
      details: r.details || null,
      meta: r.meta || (r.author ? { text: r.author, avatar: initialsFromName(r.author) } : undefined),
    };
  }
  return null;
}

function initialsFromName(name) {
  if (!name) return '';
  const parts = String(name).replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
}

function isToday(d) {
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// String coercion that NEVER produces "[object Object]" — collapses common
// shapes (string, number, plain dict with text/name/label/value) into a
// human-readable label.
function flat(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(flat).filter(Boolean).join(', ');
  if (typeof v === 'object') {
    return v.text || v.name || v.label || v.value || v.display || '';
  }
  return '';
}

const VITAL_LABELS = {
  bp: 'Blood pressure', hr: 'Heart rate', temp: 'Temperature',
  spo2: 'SpO₂', rr: 'Respiratory rate', glucose: 'Glucose',
  pain: 'Pain', weight: 'Weight', other: 'Vital',
};
const VITAL_UNITS = {
  bp: 'mmHg', hr: 'bpm', temp: '°C', spo2: '%', rr: '/min',
  glucose: 'mg/dL', pain: 'score', weight: 'kg', other: '',
};

/** Map a free-text vital label to a canonical kind (legacy v1 fallback). */
function inferVitalKind(label) {
  const s = String(label || '').toLowerCase();
  if (s.includes('bp') || s.includes('blood pressure')) return 'bp';
  if (s.includes('hr') || s.includes('heart') || s.includes('pulse')) return 'hr';
  if (s.includes('temp')) return 'temp';
  if (s.includes('spo') || s.includes('o2') || s.includes('oxygen')) return 'spo2';
  if (s.includes('resp') || s.includes('rr')) return 'rr';
  if (s.includes('glucose') || s.includes('sugar')) return 'glucose';
  if (s.includes('pain')) return 'pain';
  if (s.includes('weight')) return 'weight';
  return 'other';
}

function vitalDisplayText(v) {
  if (v.text) return v.text;
  const label = VITAL_LABELS[v.kind] || 'Vital';
  if (v.kind === 'bp' && v.valueDiastolic != null) {
    return `${label}: ${v.value}/${v.valueDiastolic} ${v.unit || 'mmHg'}`.trim();
  }
  return `${label}: ${v.value ?? ''}${v.unit ? ' ' + v.unit : ''}`.trim();
}

function medicationDisplayText(m) {
  if (m.text) return m.text;
  const parts = [m.name, m.dose, m.route, m.frequency].filter(Boolean);
  const s = parts.join(' · ');
  return m.action && m.action !== 'continue' ? `${s} (${m.action})` : s;
}

/**
 * Given an extraction payload produced by /api/v1/ai/extract, produce
 * session records to append after a successful sign-off. Accepts both the
 * v2 structured shape (docs/AI_REVIEW_BUILDOUT.md §2) and legacy v1 `{text}`
 * shapes — coerces v1 into reasonable defaults for the FHIR mapping later.
 */
export function extractionToRecords({ patientId, compositionId, extraction, at }) {
  const out = [];
  const now = at || new Date().toISOString();
  const base = { compositionId, at: now };
  const pickArr = (x) => (Array.isArray(x) ? x : []);

  for (const raw of pickArr(extraction?.vitals)) {
    const v = normalizeVital(raw);
    // Relative-time aware: if the model resolved an `effectiveAt` (e.g. "fever
    // was 99 two hours ago"), use that for the timeline timestamp instead of
    // the round signing time so the Trends curve shows the reading at the
    // right moment.
    const at = v.effectiveAt || base.at;
    out.push({
      id: crypto.randomUUID(),
      kind: 'observation',
      vitalKind: v.kind,
      kindHint: VITAL_LABELS[v.kind] || 'Vital',
      label: VITAL_LABELS[v.kind] || 'Vital',
      value: v.value,
      valueDiastolic: v.valueDiastolic,
      unit: v.unit,
      text: vitalDisplayText(v),
      effectiveAt: v.effectiveAt,
      compositionId: base.compositionId,
      at,
    });
  }

  for (const raw of pickArr(extraction?.symptoms)) {
    const s = normalizeSymptom(raw);
    const at = s.effectiveAt || base.at;
    out.push({
      id: crypto.randomUUID(),
      kind: 'symptom',
      name: s.name,
      severity: s.severity,
      onset: s.onset,
      text: s.text,
      effectiveAt: s.effectiveAt,
      compositionId: base.compositionId,
      at,
    });
  }

  for (const raw of pickArr(extraction?.medications)) {
    const m = normalizeMedication(raw);
    // `name` is canonical (used as Medplum CodeableConcept text + chip label).
    const cleanedName = cleanMedicationName(m.name) || m.name;
    const cleanedM = { ...m, name: cleanedName };
    // `text` keeps the speaker's natural phrasing — verb included — but with
    // the drug name capitalised and route/frequency tokens uppercased
    // ("given him pentacid 40 mg iv bd" → "Given him Pantocid 40 mg IV BD").
    // Falls back to a canonical "<Name> <dose> <ROUTE> <FREQ>" phrase if the
    // model didn't return a free-text version.
    const naturalPhrase = formatMedicationPhrase(m.text);
    const canonicalPhrase = canonicalMedDisplay(cleanedM) || medicationDisplayText(cleanedM);
    const displayText = naturalPhrase
      // Only use the natural phrase if it actually contains the drug name; this
      // protects us when the model echoed back something nonsensical.
      && new RegExp(`\\b${escapeReg(cleanedName.split(/\s+/)[0])}`, 'i').test(naturalPhrase)
      ? naturalPhrase
      : canonicalPhrase;
    // For administration events the timeline timestamp is the moment the
    // dose was given, not the moment the round was signed. We don't have a
    // recordedAt yet here (appendEvents stamps that downstream), so fall
    // through to base.at — the /record/log-administration path passes the
    // explicit administeredAtIso and short-circuits this branch entirely.
    const at = cleanedM.effectiveAt || base.at;
    out.push({
      id: crypto.randomUUID(),
      kind: 'medication',
      name: cleanedName,
      dose: cleanedM.dose,
      route: cleanedM.route,
      frequency: cleanedM.frequency,
      action: cleanedM.action,
      condition: cleanedM.condition,
      // Doctor-prescribed vs nurse-administered (Indian-ward clinical
      // distinction). Drives the asymmetric Meds tab card layout in
      // Patient Timeline (prescribed → right side, administered → left).
      medClass: cleanedM.medClass || null,
      actor: cleanedM.actor || null,
      // When an admin event references its parent Rx (e.g. the LLM said
      // "administered the Pantocid we prescribed this morning"), keep the
      // link. Routine round captures will leave this null and the Upcoming
      // dock will fall back to name-matching.
      administrationOf: cleanedM.administrationOf || null,
      instruction: [cleanedM.dose, cleanedM.route, cleanedM.frequency].filter(Boolean).join(' · '),
      text: displayText,
      canonicalText: canonicalPhrase,
      effectiveAt: cleanedM.effectiveAt,
      compositionId: base.compositionId,
      at,
    });
  }

  for (const raw of pickArr(extraction?.plan)) {
    const p = normalizePlan(raw);
    out.push({
      id: crypto.randomUUID(),
      kind: 'plan',
      text: p.text,
      dueIn: p.dueIn,
      category: p.category,
      compositionId: base.compositionId,
      at: base.at,
    });
  }

  return out;
}

/**
 * Coerce any incoming vital (v2 or legacy v1) into the canonical shape:
 *   { kind, value, valueDiastolic, unit, text }
 */
export function normalizeVital(v) {
  if (typeof v === 'string') {
    return { kind: 'other', value: null, valueDiastolic: null, unit: '', text: v, effectiveAt: null };
  }
  if (!v || typeof v !== 'object') {
    return { kind: 'other', value: null, valueDiastolic: null, unit: '', text: flat(v), effectiveAt: null };
  }
  const kind = v.kind || inferVitalKind(v.label || v.name || v.text || '');
  let value = v.value != null ? Number(v.value) : null;
  let valueDiastolic = v.valueDiastolic != null ? Number(v.valueDiastolic) : null;
  if (kind === 'bp' && valueDiastolic == null && typeof v.text === 'string') {
    const m = v.text.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
    if (m) { value = value ?? Number(m[1]); valueDiastolic = Number(m[2]); }
  }
  return {
    kind,
    value: Number.isFinite(value) ? value : null,
    valueDiastolic: Number.isFinite(valueDiastolic) ? valueDiastolic : null,
    unit: v.unit || VITAL_UNITS[kind] || '',
    text: v.text || '',
    effectiveAt: validIsoOrNull(v.effectiveAt),
  };
}

export function normalizeSymptom(s) {
  if (typeof s === 'string') {
    return { name: s, severity: 5, onset: null, text: s, effectiveAt: null };
  }
  if (!s || typeof s !== 'object') return { name: flat(s), severity: 5, onset: null, text: flat(s), effectiveAt: null };
  const name = s.name || s.text || flat(s);
  const severity = Number.isFinite(Number(s.severity)) ? clamp(Number(s.severity), 0, 10) : 5;
  return {
    name,
    severity,
    onset: s.onset ?? null,
    text: s.text || name,
    effectiveAt: validIsoOrNull(s.effectiveAt),
  };
}

/**
 * Infer prescribed vs administered when the LLM left `medClass` null.
 *
 * Heuristic order:
 *  1. Past-tense administering verbs ("gave", "given", "administered",
 *     "injected", "took") → administered
 *  2. Future-tense ordering verbs ("start", "starting", "prescribe",
 *     "continue", "stop", "review", "change") → prescribed
 *  3. Imperative "give X" / "give him X" → prescribed (doctor instructing)
 *  4. Action !== 'continue' → prescribed
 *  5. Default → prescribed (a doctor's round usually contains orders)
 *
 * Always returns one of the two classes — the Meds tab UI requires it
 * to render the asymmetric prescribed-vs-administered card layout.
 */
function inferMedClass(m, action) {
  if (m && (m.medClass === 'prescribed' || m.medClass === 'administered')) return m.medClass;
  const text = String(m?.text || '').toLowerCase();
  if (/\b(gave|given|administer(ed|ing)?|injected|received|took the|just gave|took it)\b/.test(text)) {
    return 'administered';
  }
  // Nurse-floor phrasings that imply an admin event already happened, even
  // without an explicit verb: "just gave the pantop", "administered now",
  // "dose at 9.30" → these are administration log lines, not orders. The
  // numeric-time variant (\d{1,2}[:.]?\d{0,2}) catches "dose at 9", "dose
  // at 9:30", "dose at 9.30" without false-firing on a doctor saying
  // "give two doses at six-hour intervals".
  if (/\b(just gave|now gave|administered now|dose at \d{1,2}[:.]?\d{0,2})/i.test(text)) {
    return 'administered';
  }
  if (/\b(prescrib(ed|ing|e)|order(ed|ing)?|starting|started on|put (her|him|the patient) on|continue|continuing|stop|stopping|review|change|changed)\b/.test(text)) {
    return 'prescribed';
  }
  if (/^\s*(give|please give|start)\b/.test(text)) return 'prescribed';
  if (action && action !== 'continue') return 'prescribed';
  return 'prescribed';
}

export function normalizeMedication(m) {
  if (typeof m === 'string') {
    return { name: m, dose: null, route: null, frequency: null, action: 'continue', text: m, effectiveAt: null, condition: null, medClass: 'prescribed', actor: null };
  }
  if (!m || typeof m !== 'object') {
    return { name: flat(m), dose: null, route: null, frequency: null, action: 'continue', text: flat(m), effectiveAt: null, condition: null, medClass: 'prescribed', actor: null };
  }
  const allowed = ['start', 'continue', 'stop', 'change', 'review'];
  const action = allowed.includes(m.action) ? m.action : 'continue';
  const cond = m.condition;
  const medClass = inferMedClass(m, action);
  const actor = typeof m.actor === 'string' && m.actor.trim() ? m.actor.trim() : null;
  return {
    name: m.name || m.drug || m.text || flat(m),
    dose: m.dose ?? null,
    route: m.route ?? null,
    frequency: m.frequency ?? m.freq ?? null,
    action,
    text: m.text || '',
    effectiveAt: validIsoOrNull(m.effectiveAt),
    condition: typeof cond === 'string' && cond.trim() ? cond.trim() : null,
    medClass,
    actor,
    administrationOf: typeof m.administrationOf === 'string' && m.administrationOf.trim()
      ? m.administrationOf.trim()
      : null,
  };
}

function validIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function normalizePlan(p) {
  if (typeof p === 'string') return { text: p, dueIn: null, category: null };
  if (!p || typeof p !== 'object') return { text: flat(p), dueIn: null, category: null };
  return {
    text: p.text || p.item || flat(p),
    dueIn: p.dueIn ?? null,
    category: p.category ?? null,
  };
}

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

function capitalize(s) {
  const t = String(s || '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function escapeReg(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Vitals series shaped for Trends view. */
export function vitalsSeries(patientId) {
  const events = readEvents(patientId).filter((e) => e.kind === 'observation');
  const by = {};
  for (const e of events) {
    const key = normalizeVitalKey(e.label);
    if (!key) continue;
    let value = Number(e.value);
    let unit = e.unit || '';
    // Normalise body temperature to °F (Indian-ward convention). The
    // ONLY signal we trust is the value's range — unit tags are
    // unreliable (LLM sometimes labels 37.2 with unit '°F' even though
    // the speaker meant Celsius). Body temp values are always either in
    // the 30-45 °C band or the 90-110 °F band — there is no overlap, so
    // a value-range check is unambiguous.
    if (key === 'temperature_c' && Number.isFinite(value)) {
      if (value >= 30 && value <= 45) {
        value = Math.round(((value * 9 / 5) + 32) * 10) / 10;
      }
      unit = '°F';
    }
    (by[key] = by[key] || []).push({
      at: e.at,
      value,
      unit,
      raw: e.text,
    });
  }
  for (const k of Object.keys(by)) by[k].sort((a, b) => (a.at < b.at ? -1 : 1));
  return by;
}

/**
 * Patient summary derived purely from session-store records.
 * Used by Patient Context to show what the AI/clinician has actually
 * captured in this session (latest vitals per kind, active meds, current
 * symptoms, today's plan items + counts).
 */
export function patientSummary(patientId) {
  const recs = readEvents(patientId);
  const latestVitals = {};
  for (const e of recs) {
    if (e.kind !== 'observation') continue;
    const k = normalizeVitalKey(e.label);
    if (!k) continue;
    const cur = latestVitals[k];
    if (!cur || (e.at || '') > (cur.at || '')) {
      latestVitals[k] = {
        at: e.at,
        label: e.label || k,
        value: e.value,
        valueDiastolic: e.valueDiastolic ?? null,
        unit: e.unit || '',
        text: e.text || '',
      };
    }
  }

  const medsByName = new Map();
  for (const e of recs) {
    if (e.kind !== 'medication') continue;
    const key = String(e.name || e.text || '').toLowerCase().trim();
    if (!key) continue;
    const prev = medsByName.get(key);
    if (!prev || (e.at || '') > (prev.at || '')) {
      medsByName.set(key, {
        at: e.at, name: e.name, dose: e.dose, route: e.route,
        frequency: e.frequency, action: e.action, text: e.text,
      });
    }
  }
  const activeMeds = [...medsByName.values()]
    .filter((m) => (m.action || 'continue') !== 'stop')
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const symptomsByName = new Map();
  for (const e of recs) {
    if (e.kind !== 'symptom') continue;
    const key = String(e.name || e.text || '').toLowerCase().trim();
    if (!key) continue;
    const prev = symptomsByName.get(key);
    if (!prev || (e.at || '') > (prev.at || '')) {
      symptomsByName.set(key, {
        at: e.at, name: e.name, severity: e.severity ?? null,
        onset: e.onset ?? null, text: e.text,
      });
    }
  }
  const activeSymptoms = [...symptomsByName.values()]
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const planItems = recs.filter((e) => e.kind === 'plan')
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 12);

  const recentNotes = recs.filter((e) => e.kind === 'note')
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 5)
    .map((e) => ({ at: e.at, author: e.author, title: e.title, text: e.text }));

  const recentRounds = recs.filter((e) => e.kind === 'composition')
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 5)
    .map((e) => ({
      at: e.at, title: e.title, summary: e.summary,
      meta: e.meta?.text, compositionId: e.compositionId,
    }));

  const counts = {
    rounds: recs.filter((e) => e.kind === 'composition').length,
    vitals: recs.filter((e) => e.kind === 'observation').length,
    meds: medsByName.size,
    symptoms: symptomsByName.size,
    plan: planItems.length,
    notes: recs.filter((e) => e.kind === 'note').length,
    uploads: recs.filter((e) => e.kind === 'upload').length,
  };

  return { latestVitals, activeMeds, activeSymptoms, planItems, recentNotes, recentRounds, counts };
}

function normalizeVitalKey(label) {
  if (!label) return null;
  const s = String(label).toLowerCase();
  if (s.includes('temp')) return 'temperature_c';
  if (s.includes('hr') || s.includes('heart') || s.includes('pulse')) return 'heart_rate';
  if (s.includes('bp') || s.includes('blood pressure')) return 'blood_pressure';
  if (s.includes('spo') || s.includes('o2') || s.includes('oxygen')) return 'spo2';
  if (s.includes('resp') || s.includes('rr')) return 'respiratory_rate';
  if (s.includes('glucose') || s.includes('sugar')) return 'glucose';
  if (s.includes('weight')) return 'weight';
  if (s.includes('pain')) return 'pain';
  return s.replace(/[^a-z0-9]+/g, '_');
}
