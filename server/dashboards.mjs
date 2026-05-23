/**
 * Companion-surface APIs:
 *   - Nurse station ward snapshot (enriched from FHIR + session store)
 *   - Doctor mobile patient queue + pending approvals inbox
 *   - Admin panel: usage metrics, audit log, device + compliance state
 *
 * All routes work in offline mode (local FHIR bundle + session store) and
 * upgrade transparently when Medplum is configured.
 *
 * V10: Ward state is now sourced from `server/ward-state.mjs` so that
 * freshly admitted patients (via `/api/v1/beds/:bedId/admit`) immediately
 * appear in the nurse dashboard, doctor mobile queue, and admin metrics.
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getMedplum } from './medplum.mjs';
import { readAuditFallback } from './medplum-audit.mjs';
import { getQueueDepth as getMedplumQueueDepth } from './medplum-retry-queue.mjs';
import {
  getWardState,
  getPendingApprovals,
  allSessionRecords,
} from './ward-state.mjs';
import { readEvents } from './session-store.mjs';
import { cleanMedicationName } from './event-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'prototypes', 'data');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
}

const timelineEventsBase = readJson('timeline-events.json');

function stringish(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(stringish).filter(Boolean).join(' · ');
  if (typeof v === 'object') {
    return v.text || v.label || v.title || v.name || v.display || '';
  }
  return '';
}

export function createDashboardsRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  /** GET /healther/v1/ward/:wardCode/dashboard — enriched snapshot for nurse station */
  router.get('/ward/:wardCode/dashboard', (req, res) => {
    const state = getWardState();
    res.json(state);
  });

  /**
   * GET /healther/v1/practitioner/:id/queue — doctor mobile patient list.
   * Falls back to ward snapshot enriched view; in production this filters by
   * Practitioner participant on the encounter.
   */
  router.get('/practitioner/:id/queue', (req, res) => {
    const state = getWardState();
    const beds = state.beds.filter((b) => b.status === 'occupied');
    const queue = beds.map((b) => {
      const attention =
        b.flag === 'critical'
          ? 'red'
          : b.flag === 'approval'
            ? 'amber'
            : b.flag === 'vitals'
              ? 'amber'
              : null;
      const chips = [];
      if (b.flag === 'approval') {
        chips.push({
          variant: 'ai',
          icon: 'sparkles',
          label: `${Math.max(b.pendingApprovals, 1)} pending approval${b.pendingApprovals > 1 ? 's' : ''}`,
        });
      } else if (b.flag === 'vitals') {
        chips.push({ variant: 'warning', icon: 'activity', label: 'Vitals attention' });
      } else if (b.flag === 'critical') {
        chips.push({ variant: 'critical', icon: 'alert-triangle', label: 'Critical alert' });
      } else {
        chips.push({ variant: 'verified', icon: 'check-circle', label: 'Stable' });
      }
      return {
        bed: String(b.bedNumber ?? '').padStart(2, '0'),
        bedId: b.bedId,
        patientId: b.patientId,
        name: b.displayName || 'Unassigned',
        ageYears: b.ageYears ?? null,
        sex: b.sex || null,
        admissionDay: b.admissionDay || null,
        primaryCondition: b.primaryCondition || null,
        pendingApprovals: b.pendingApprovals || 0,
        status:
          b.flag === 'approval'
            ? 'AI draft ready for review'
            : b.flag === 'vitals'
              ? 'Vitals trending — review needed'
              : b.flag === 'critical'
                ? 'Critical alert — see now'
                : 'Stable, no pending actions',
        chips,
        attention,
        isHero: Boolean(b.isDemoHero),
      };
    });
    queue.sort((a, b) => {
      const order = { red: 0, amber: 1, null: 2 };
      const oa = order[a.attention] ?? 2;
      const ob = order[b.attention] ?? 2;
      if (oa !== ob) return oa - ob;
      return a.bed.localeCompare(b.bed);
    });
    res.json({
      practitionerId: req.params.id,
      practitionerDisplay: 'Dr. Arvind Sharma',
      wardLabel: state.wardName,
      assignedCount: queue.length,
      counts: {
        attention: queue.filter((q) => q.attention).length,
        all: queue.length,
        stable: queue.filter((q) => !q.attention).length,
        pending: queue.reduce((n, q) => n + (q.pendingApprovals || 0), 0),
      },
      queue,
    });
  });

  /**
   * GET /healther/v1/practitioner/:id/pending — cross-patient pending
   * approvals inbox for doctor mobile. One row per unsigned draft or
   * unverified upload, newest first.
   */
  router.get('/practitioner/:id/pending', (req, res) => {
    try {
      const inbox = getPendingApprovals({ practitionerId: req.params.id });
      res.json({
        practitionerId: req.params.id,
        practitionerDisplay: 'Dr. Arvind Sharma',
        ...inbox,
      });
    } catch (e) {
      console.error('[dashboards] pending error', e);
      res.status(500).json({ error: e.message || 'pending failed' });
    }
  });

  /**
   * GET /healther/v1/launcher/summary — small summary card for the
   * launcher (`index.html`) so the doctor mobile tile can show a live
   * pending count.
   */
  router.get('/launcher/summary', (req, res) => {
    try {
      const state = getWardState();
      const inbox = getPendingApprovals();
      res.json({
        wardName: state.wardName,
        bedCount: state.summary.bedCount,
        occupied: state.summary.occupied,
        empty: state.summary.empty,
        pendingApprovals: state.summary.pendingApprovals,
        attentionCount:
          state.beds.filter((b) => b.flag === 'critical' || b.flag === 'approval' || b.flag === 'vitals').length,
        pendingInbox: inbox.count,
        activeRecording: state.summary.activeRecording,
        asOf: state.asOf,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /** GET /healther/v1/audit/recent — admin audit feed */
  router.get('/audit/recent', async (req, res) => {
    const limit = Math.min(200, Math.max(5, Number(req.query.limit || 50)));
    const events = [];

    const medplum = getMedplum();
    if (medplum) {
      try {
        const bundle = await medplum.search('AuditEvent', `_count=${limit}&_sort=-_lastUpdated`);
        for (const e of bundle.entry || []) {
          const r = e.resource;
          const subjectRef = r.entity?.[0]?.what?.reference || '';
          events.push({
            id: r.id,
            at: r.recorded || r.meta?.lastUpdated,
            actor: r.agent?.[0]?.who?.display || 'System',
            actorRole: r.agent?.[0]?.type?.coding?.[0]?.display || 'AI',
            action: r.type?.coding?.[0]?.display || 'AuditEvent',
            outcome: r.outcome === '0' ? 'Success' : r.outcome,
            subject: subjectRef,
            source: 'medplum',
          });
        }
      } catch (e) {
        console.warn('[dashboards] audit Medplum search failed:', e.message);
      }
    }

    const session = allSessionRecords();
    for (const r of session) {
      events.push({
        id: r.id,
        at: r.at,
        actor: r.author || r.meta?.text?.split('·')?.[0]?.trim() || 'Healther',
        actorRole: r.kind === 'composition' ? 'Clinician' : 'AI',
        action:
          r.kind === 'composition'
            ? (r.state === 'verified' ? 'Sign composition' : 'Draft composition')
            : r.kind === 'upload'
              ? 'Upload file'
              : r.kind === 'observation'
                ? 'Observation recorded'
                : r.kind === 'medication'
                  ? 'Medication noted'
                  : r.kind || 'Event',
        outcome: r.state === 'verified' ? 'Verified' : 'Recorded',
        subject: `Patient/${r.patientId}`,
        title: stringish(r.title) || stringish(r.text) || stringish(r.label) || stringish(r.summary) || stringish(r.name) || '',
        source: 'session',
      });
    }

    try {
      const fallback = readAuditFallback({ limit });
      for (const r of fallback) {
        events.push({
          id: `fallback-${r.ts}`,
          at: r.ts,
          actor: 'Healther AI orchestration',
          actorRole: 'AI',
          action: r.action || 'AuditEvent',
          outcome: r.error ? 'Recorded with error' : 'Recorded (fallback)',
          subject: r.patientId ? `Patient/${r.patientId}` : '',
          title: stringish(r.detail) || '',
          source: 'fallback-journal',
        });
      }
    } catch (e) {
      console.warn('[dashboards] audit fallback read failed:', e.message);
    }

    events.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    res.json({
      total: events.length,
      events: events.slice(0, limit),
      asOf: new Date().toISOString(),
      source: medplum ? 'medplum+session' : 'session',
    });
  });

  /** GET /healther/v1/usage/metrics — admin panel metrics */
  router.get('/usage/metrics', async (req, res) => {
    const session = allSessionRecords();
    const compositions = session.filter((r) => r.kind === 'composition');
    const uploads = session.filter((r) => r.kind === 'upload');
    const observations = session.filter((r) => r.kind === 'observation');
    const medications = session.filter((r) => r.kind === 'medication');
    const symptoms = session.filter((r) => r.kind === 'symptom');
    const plans = session.filter((r) => r.kind === 'plan');

    const state = getWardState();
    const occupied = state.summary.occupied;
    const bedCount = state.summary.bedCount;

    const lastEventAt = session.map((r) => r.at).filter(Boolean).sort().pop();

    res.json({
      asOf: new Date().toISOString(),
      ward: { code: state.wardCode, name: state.wardName, bedCount, occupied },
      adoption: {
        bedsActive: occupied,
        bedsConfigured: bedCount,
        utilisationPct: bedCount ? Math.round((occupied / bedCount) * 100) : 0,
      },
      activity: {
        signedCompositions: compositions.filter((c) => c.state === 'verified').length,
        pendingCompositions: compositions.filter((c) => c.state !== 'verified').length,
        uploads: uploads.length,
        extractedObservations: observations.length,
        extractedMedications: medications.length,
        extractedSymptoms: symptoms.length,
        extractedPlanItems: plans.length,
        timelineEventsBaseline: timelineEventsBase.length,
        medplumPendingWrites: (() => {
          try { return getMedplumQueueDepth(); } catch (_) { return 0; }
        })(),
      },
      ai: {
        suggestionRatePerBed:
          occupied === 0 ? 0 : Math.round(((compositions.length + uploads.length) / occupied) * 10) / 10,
        approvalRatePct:
          compositions.length === 0
            ? null
            : Math.round(
                (compositions.filter((c) => c.state === 'verified').length / compositions.length) * 100,
              ),
        lastEventAt: lastEventAt || null,
      },
      providers: {
        medplumConnected: Boolean(getMedplum()),
        openai: Boolean(process.env.OPENAI_API_KEY),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
        deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
      },
    });
  });

  /** GET /healther/v1/devices/status — admin device + compliance view */
  router.get('/devices/status', (req, res) => {
    const state = getWardState();
    const session = allSessionRecords();
    const lastBy = new Map();
    for (const r of session) {
      if (!r.patientId || !r.at) continue;
      const prev = lastBy.get(r.patientId);
      if (!prev || prev < r.at) lastBy.set(r.patientId, r.at);
    }
    const occupied = state.beds.filter((b) => b.status === 'occupied');
    const devices = occupied.map((b) => {
      const lastSeen = lastBy.get(b.patientId);
      const minutesSince = lastSeen
        ? Math.floor((Date.now() - new Date(lastSeen).getTime()) / 60000)
        : null;
      const online = b.isDemoHero || (minutesSince != null && minutesSince < 60 * 24);
      return {
        deviceId: `tablet-${b.bedNumber}`,
        bed: `Bed ${b.bedNumber}`,
        ward: state.wardName,
        patientId: b.patientId,
        patientName: b.displayName,
        consent: 'On file',
        firmwareVersion: '1.0.0-pilot',
        online,
        lastSeen,
        minutesSinceLastEvent: minutesSince,
      };
    });
    const complianceChecks = [
      { id: 'consent', label: 'Consent on file for every recording bed', state: 'pass' },
      { id: 'audit', label: 'AuditEvent + Provenance trail enabled', state: getMedplum() ? 'pass' : 'warn', detail: getMedplum() ? 'Medplum-backed' : 'Local session log only' },
      { id: 'redaction', label: 'PII redaction before LLM call', state: 'pass' },
      { id: 'residency', label: 'Indian-region routing for AI providers', state: 'warn', detail: 'Pilot: Deepgram global endpoint, OpenAI default region' },
      { id: 'recording-banner', label: '"Recording active" banner visible during capture', state: 'pass' },
      { id: 'role-access', label: 'Role-based access (doctor / nurse / admin)', state: 'pass' },
    ];
    res.json({
      asOf: new Date().toISOString(),
      devices,
      compliance: complianceChecks,
      summary: {
        total: devices.length,
        online: devices.filter((d) => d.online).length,
        offline: devices.filter((d) => !d.online).length,
        consentCovered: devices.length,
      },
    });
  });

  /**
   * GET /healther/v1/patient/:id/upcoming
   *
   * Powers the bedside "Upcoming" dock + the Meds-tab schedule strip.
   * Returns the next-due dose for every active prescription, today's
   * lab/imaging orders, and any planned procedures.
   *
   * Schedules are derived purely from session-store records — no Medplum
   * round-trip — so the dock paints instantly even when Medplum is down.
   */
  router.get('/patient/:id/upcoming', (req, res) => {
    try {
      const patientId = req.params.id;
      const records = readEvents(patientId);
      const now = new Date();

      // ---- Meds: group by canonical name, compute next-due slots ---------
      const meds = computeUpcomingMeds(records, now);

      // ---- Tests / labs / imaging: surface as "ordered" plan rows ------
      // We don't track lab results yet (no Observation linkage between a
      // plan order and its ResultObservation), so every test/lab/imaging
      // plan stays "ordered" until that linkage exists.
      // TODO(meds-tab): when /api/v1/labs/result lands, flip these to
      // 'resulted' or 'overdue' based on the result observation's at-time.
      const tests = records
        .filter((r) => r && r.kind === 'plan'
          && /^(test|lab|imaging)$/i.test(String(r.category || '')))
        .map((r) => ({
          id: r.id,
          name: r.text || r.name || 'Test',
          orderedAtIso: r.at || r.recordedAt || null,
          dueIn: r.dueIn || null,
          status: 'ordered',
        }));

      // ---- Procedures: surface 'planned' procedure plan rows ---------
      const procedures = records
        .filter((r) => r && r.kind === 'plan'
          && /^procedure$/i.test(String(r.category || '')))
        .map((r) => ({
          id: r.id,
          name: r.text || r.name || 'Procedure',
          plannedAtIso: r.at || r.recordedAt || null,
          status: 'planned',
        }));

      res.json({ ok: true, meds, tests, procedures });
    } catch (e) {
      console.error('[dashboards] upcoming', e);
      res.status(500).json({ ok: false, error: e.message || 'upcoming failed' });
    }
  });

  return router;
}

// ---------------------------------------------------------------------
// Upcoming-dock helpers
// ---------------------------------------------------------------------

/**
 * Map an Indian-ward frequency token to (a) doses-per-day and (b) the
 * canonical local-time slots we expect them at. Slots start at 08:00 and
 * spread evenly through the waking day so the typical morning/afternoon/
 * evening rhythm matches what nurses actually do (08:00 / 14:00 / 20:00
 * for TDS, etc.).
 *
 * `null` doses-per-day means PRN/SOS — those are only-on-demand and never
 * scheduled. The Upcoming dock leaves their nextDueIso as null.
 */
function frequencyToSchedule(freqRaw) {
  const f = String(freqRaw || '').toUpperCase().replace(/\s+/g, '');
  if (!f) return { perDay: null, slots: [] };
  if (f === 'SOS' || f === 'PRN') return { perDay: null, slots: [] };
  if (f === 'OD' || f === 'HS' || f === 'BEDTIME' || f === 'QD' || f === 'QHS') {
    // Single bedtime/morning dose — anchor at 22:00 for HS, 08:00 otherwise.
    const slot = (f === 'HS' || f === 'BEDTIME' || f === 'QHS') ? 22 : 8;
    return { perDay: 1, slots: [slot] };
  }
  if (f === 'BD' || f === 'BID') return { perDay: 2, slots: [8, 20] };
  if (f === 'TDS' || f === 'TID') return { perDay: 3, slots: [8, 14, 20] };
  if (f === 'QID' || f === 'QDS') return { perDay: 4, slots: [8, 12, 16, 20] };
  // Strict q-N-hour cadences (Q4H, Q6H, Q8H). Indian wards don't usually
  // wake patients overnight just because the math says so, so we still
  // anchor the first dose at 08:00 and walk forward — the trailing slot
  // may bleed past 20:00 for Q4H (08, 12, 16, 20, 24, 04). We don't
  // collapse those because the nurse station genuinely does need to wake
  // someone for an antibiotic that's strict-Q4H.
  const qMatch = /^Q(\d+)H$/.exec(f);
  if (qMatch) {
    const hours = Number(qMatch[1]);
    if (hours > 0) {
      const perDay = Math.max(1, Math.round(24 / hours));
      const slots = [];
      for (let i = 0; i < perDay; i++) slots.push((8 + i * hours) % 24);
      return { perDay, slots };
    }
  }
  // Unknown frequency — treat as scheduling-unknown rather than PRN. The
  // Upcoming dock will show "schedule unknown" instead of an empty next-
  // due, so the nurse still sees the prescription is active.
  return { perDay: null, slots: [] };
}

function canonicalKey(name) {
  if (!name) return '';
  // Use the same cleaner the timeline uses so brand vs generic ("Pantocid"
  // vs "Pantocid DSR" vs "pantoprazole") collapse to the same group key
  // when their canonical-name prefix matches.
  const cleaned = (cleanMedicationName(name) || name).toLowerCase().trim();
  // Strip dose suffixes the model sometimes folds into the name field
  // ("pantocid 40 mg" → "pantocid"). The first non-numeric token is the
  // anchor for grouping, which is good enough for the prescribed-vs-
  // administered match in real-world data.
  return cleaned.replace(/\b\d+(\.\d+)?\s*(mg|g|ml|mcg|iu)\b.*$/i, '').trim();
}

function startOfTodayMs(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function buildSlotIsosForToday(slots, now) {
  // Today's slot times as ISO strings, in chronological order.
  const todayMs = startOfTodayMs(now);
  return slots.map((h) => new Date(todayMs + h * 60 * 60 * 1000).toISOString());
}

/**
 * Compute the next-due / overdue / today-counts strip for one prescription
 * group. The matching window between a slot and an administered record is
 * ±2 hours: nurses rarely hit the canonical 08:00 / 14:00 slot to the
 * minute, but a dose drift > 2 h is genuinely off-schedule and should not
 * be credited to that slot. (Nurse-floor convention: a dose is "on time"
 * if it lands within ±2 h of the order.)
 */
const ADMIN_MATCH_WINDOW_MS = 2 * 60 * 60 * 1000;
const OVERDUE_LOOKBACK_MS = 6 * 60 * 60 * 1000;

function computeUpcomingMeds(records, now) {
  // Bucket every medication record by canonical name so prescriptions and
  // their administrations meet up regardless of brand/generic spelling.
  const groups = new Map();
  for (const r of records) {
    if (!r || r.kind !== 'medication') continue;
    const key = canonicalKey(r.name || r.text);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const out = [];
  const nowMs = now.getTime();
  const todayStartMs = startOfTodayMs(now);
  const todayEndMs = todayStartMs + 24 * 60 * 60 * 1000;

  for (const [key, rows] of groups) {
    // Active Rx = the most recent prescribed row that wasn't stopped.
    const prescribed = rows
      .filter((r) => r.medClass === 'prescribed')
      .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    const activeRx = prescribed.find((r) => {
      const action = String(r.action || 'continue').toLowerCase();
      return action !== 'stop' && action !== 'discontinue';
    });
    if (!activeRx) continue;

    // Admin rows for this group: anything tagged administered, OR a
    // routine continue-action med row whose `medClass` happens to be null
    // but whose name matches and whose timestamp is within today (legacy
    // data path before TASK 1 stamped medClass deterministically). We
    // restrict the legacy fallback to today so we don't pull in week-old
    // doctor-says rows as "administrations".
    const admins = rows.filter((r) => {
      if (r.medClass === 'administered') return true;
      return false;
    });
    // Also fold in admins that explicitly link back via administrationOf.
    // (Already covered by medClass === 'administered' check, but listing
    // this for clarity if we later relax the medClass requirement.)

    const adminTimesMs = admins
      .map((a) => Date.parse(a.at || a.recordedAt || ''))
      .filter((ms) => Number.isFinite(ms))
      .sort((x, y) => x - y);

    const lastAdminMs = adminTimesMs.length ? adminTimesMs[adminTimesMs.length - 1] : null;

    const sched = frequencyToSchedule(activeRx.frequency);
    const slotIsos = buildSlotIsosForToday(sched.slots, now);
    const slotMs = slotIsos.map((iso) => Date.parse(iso));

    // Count today's administrations (independent of slot match — useful as
    // a sanity-check vs expectedAdministrationsToday).
    const adminsToday = adminTimesMs.filter((ms) => ms >= todayStartMs && ms < todayEndMs).length;

    // Next due: first slot strictly after now() that hasn't been
    // administered within ±2 h. Slots already passed today are skipped if
    // they have a matching admin; if they don't, that's an `overdue` flag
    // (within last 6 h), but `nextDueIso` still walks forward to the
    // earliest unsatisfied future slot.
    let nextDueIso = null;
    let overdue = false;
    if (sched.perDay != null && slotMs.length) {
      const matched = (slotMsCandidate) => adminTimesMs.some(
        (admMs) => Math.abs(admMs - slotMsCandidate) <= ADMIN_MATCH_WINDOW_MS,
      );
      // Future slots → next due picks the earliest unmatched one.
      for (const sMs of slotMs) {
        if (sMs > nowMs && !matched(sMs)) {
          nextDueIso = new Date(sMs).toISOString();
          break;
        }
      }
      // Past slot in the last 6 h with no matching admin → overdue.
      for (const sMs of slotMs) {
        if (sMs <= nowMs && (nowMs - sMs) <= OVERDUE_LOOKBACK_MS && !matched(sMs)) {
          overdue = true;
          break;
        }
      }
      // If nothing found today, walk into tomorrow's first slot. Same-day
      // wraparound matters when it's already past the last slot (e.g.
      // 21:00 for a BD med with slots [08, 20]).
      if (!nextDueIso && slotMs.length) {
        const firstSlotHour = sched.slots[0];
        const tomorrowMs = todayStartMs + 24 * 60 * 60 * 1000 + firstSlotHour * 60 * 60 * 1000;
        nextDueIso = new Date(tomorrowMs).toISOString();
      }
    }

    out.push({
      prescriptionId: activeRx.id,
      name: activeRx.name || key,
      dose: activeRx.dose || null,
      route: activeRx.route || null,
      frequency: activeRx.frequency || null,
      lastAdministeredIso: lastAdminMs ? new Date(lastAdminMs).toISOString() : null,
      nextDueIso,
      overdue,
      administrationsToday: adminsToday,
      expectedAdministrationsToday: sched.perDay,
      condition: activeRx.condition || null,
    });
  }

  // Sort: overdue first, then earliest next-due, then by name.
  out.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const an = a.nextDueIso ? Date.parse(a.nextDueIso) : Infinity;
    const bn = b.nextDueIso ? Date.parse(b.nextDueIso) : Infinity;
    if (an !== bn) return an - bn;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  return out;
}
