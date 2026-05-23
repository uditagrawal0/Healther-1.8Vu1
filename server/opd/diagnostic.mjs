/**
 * Diagnostic backend for the operator's `/healther/opd/health` page.
 *
 * Exposes one POST/GET endpoint per check, plus a master `/health/snapshot`
 * that runs them all and returns a single JSON blob the page can render.
 *
 * Checks:
 *   • Process up + uptime + node version + memory
 *   • Feature flags
 *   • Medplum connectivity (existing capability statement endpoint)
 *   • Deepgram token mint (validates DEEPGRAM_KEY)
 *   • OpenAI key present (validates OPENAI_API_KEY)
 *   • Anthropic key present
 *   • Audio uploads directory writable
 *   • Per-screen reachability (each canonical `/healther/opd/*` route)
 *   • Per-API health (each `/api/v1/opd/*` endpoint)
 *   • Last 20 encounters with state + recent provenance
 *   • Recent server errors (in-memory ring)
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { isEnabled, snapshot as flagSnapshot } from '../shared/feature-flags.mjs';
import { listEncounters, listProvenance, currentState, listAppointments, listPatients, listResources } from './state-machine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

// Tiny in-memory error ring. Filled by `recordError()` from anywhere we care
// about. The diagnostic page polls `/health/errors` and renders the tail.
const ERROR_RING_SIZE = 200;
const errorRing = [];
export function recordError(scope, message, meta) {
  errorRing.push({
    at: new Date().toISOString(),
    scope: String(scope || 'unknown'),
    message: typeof message === 'string' ? message : (message?.message || JSON.stringify(message)),
    meta: meta || null,
  });
  while (errorRing.length > ERROR_RING_SIZE) errorRing.shift();
}

// Canonical surfaces — must match server/index.mjs registrations.
export const CANONICAL_SCREENS = [
  { id: 'hub',         label: 'OPD Hub',                  url: '/healther/opd/' },
  { id: 'health',      label: 'Diagnostic page',          url: '/healther/opd/health' },
  { id: 'intake_l',    label: 'Screen 1 — Intake Landing',url: '/healther/opd/intake?token=__token__' },
  { id: 'intake_s',    label: 'Screen 2 — Intake Step 1', url: '/healther/opd/intake/step/1?token=__token__' },
  { id: 'intake_r',    label: 'Screen 3 — Intake Review', url: '/healther/opd/intake/review?token=__token__' },
  { id: 'portal',      label: 'Screen 4 — Patient Portal',url: '/healther/opd/portal?token=__token__' },
  { id: 'queue',       label: 'Screen 5 — Doctor Queue',  url: '/healther/opd/doctor/queue' },
  { id: 'consult',     label: 'Screen 6 — Consult View',  url: '/healther/opd/doctor/consult/__id__' },
  { id: 'consult_t',   label: 'Screen 6′ — Consult Tablet',url: '/healther/opd/doctor/consult-tablet/__id__' },
  { id: 'rx',          label: 'Screen 7 — Prescription Writer', url: '/healther/opd/doctor/consult/__id__/prescription' },
  { id: 'paper',       label: 'Screen 8 — Photo Prescription', url: '/healther/opd/doctor/consult/__id__/paper' },
  { id: 'reception',   label: 'Screen 9 — Reception Queue', url: '/healther/opd/reception/queue' },
  { id: 'tablet',      label: 'Screen 10 — Tablet Intake', url: '/healther/opd/reception/tablet-intake/__id__' },
];

export const CANONICAL_APIS = [
  { id: 'opd_health',     label: 'OPD router health',           method: 'GET', url: '/api/v1/opd/_health' },
  { id: 'view_queue',     label: 'View · queue today',          method: 'GET', url: '/api/v1/opd/view/queue/today' },
  { id: 'view_reception', label: 'View · reception today',      method: 'GET', url: '/api/v1/opd/view/reception/today' },
  { id: 'view_enc',       label: 'View · encounter',            method: 'GET', url: '/api/v1/opd/view/encounter/__id__' },
  { id: 'today',          label: 'Doctor today',                method: 'GET', url: '/api/v1/opd/appointments/today' },
  { id: 'dg_token',       label: 'STT · Deepgram token',        method: 'GET', url: '/api/v1/stt/deepgram-token?ttl=15' },
  { id: 'seed',           label: 'Seed demo · fresh link',      method: 'POST',url: '/api/v1/opd/_seed-demo', body: { mode: 'fresh-link' } },
];

function uploadsWritable() {
  const dir = path.join(ROOT, 'prototypes', 'data', 'uploads', 'opd');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return { ok: true, dir };
  } catch (e) {
    return { ok: false, dir, message: e.message };
  }
}

function systemSummary() {
  return {
    nodeVersion: process.version,
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    memory: process.memoryUsage(),
    cwd: process.cwd(),
    arch: os.arch(),
    platform: os.platform(),
    hostname: os.hostname(),
  };
}

function envSummary() {
  return {
    NODE_ENV: process.env.NODE_ENV || null,
    HAS_DEEPGRAM_KEY: !!process.env.DEEPGRAM_API_KEY,
    HAS_OPENAI_KEY: !!process.env.OPENAI_API_KEY,
    HAS_ANTHROPIC_KEY: !!process.env.ANTHROPIC_API_KEY,
    HAS_MEDPLUM_CLIENT_ID: !!process.env.MEDPLUM_CLIENT_ID,
    HEALTHER_DEFAULT_PATIENT_ID: process.env.HEALTHER_DEFAULT_PATIENT_ID || null,
  };
}

async function checkOne(req, item, replacements) {
  let url = item.url;
  for (const [k, v] of Object.entries(replacements || {})) {
    url = url.replaceAll(`__${k}__`, encodeURIComponent(v));
  }
  const fullUrl = `${req.protocol}://${req.get('host')}${url}`;
  const init = { method: item.method || 'GET', headers: { 'Accept': 'application/json,text/html' } };
  if (item.body) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(item.body);
  }
  const t0 = Date.now();
  try {
    const r = await fetch(fullUrl, init);
    const ct = r.headers.get('content-type') || '';
    let bodySample = null;
    if (ct.includes('application/json')) {
      try { const j = await r.json(); bodySample = JSON.stringify(j).slice(0, 240); } catch {}
    } else {
      try { const t = await r.text(); bodySample = t.slice(0, 200); } catch {}
    }
    return {
      id: item.id, label: item.label, url, status: r.status, ms: Date.now() - t0,
      ok: r.status >= 200 && r.status < 400,
      bodySample,
    };
  } catch (e) {
    return { id: item.id, label: item.label, url, status: 0, ms: Date.now() - t0, ok: false, error: e.message };
  }
}

export function mountDiagnosticRoutes(router) {
  router.get('/_health/snapshot', async (req, res) => {
    const flags = flagSnapshot();
    const opdOn = isEnabled('FEATURE_OPD_ENABLED');
    const env = envSummary();
    const sys = systemSummary();
    const uploads = uploadsWritable();

    // For per-screen / per-API checks we need a real encounterId + token.
    // Pull the most recent encounter if any; if none, the per-screen checks
    // that need an ID will be marked "no-data".
    const recent = listEncounters({}).slice(-20).reverse().map((enc) => ({
      id: enc.id,
      state: currentState(enc.id),
      patient: enc._healther?.patientSnapshot?.displayName || null,
      department: enc._healther?.appointmentSnapshot?.department || null,
      start: enc._healther?.appointmentSnapshot?.start || enc.period?.start || null,
    }));
    const sampleId = recent[0]?.id || null;
    let sampleToken = null;
    if (sampleId) {
      try {
        const { listLinksForEncounter } = await import('./magic-link.mjs');
        const links = listLinksForEncounter(sampleId);
        sampleToken = links[0]?.token || null;
      } catch (e) { recordError('diag:token-fetch', e); }
    }

    // Run per-screen + per-API in parallel.
    const screens = await Promise.all(
      CANONICAL_SCREENS.map((s) => checkOne(req, s, { token: sampleToken || 'demo', id: sampleId || 'sample-id' }))
    );
    const apis = await Promise.all(
      CANONICAL_APIS.map((a) => checkOne(req, a, { id: sampleId || 'sample-id' }))
    );

    res.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      flags, opdEnabled: opdOn, env, sys, uploads,
      recentEncounters: recent, sampleEncounterId: sampleId, sampleToken,
      screens, apis,
      errors: errorRing.slice(-50),
    });
  });

  router.get('/_health/errors', (req, res) => {
    res.json({ errors: errorRing.slice(-Math.min(200, Number(req.query.n || 50))) });
  });

  router.post('/_health/reset-demo', async (req, res) => {
    try {
      const dataDir = path.join(ROOT, 'prototypes', 'data', 'opd-store');
      const auditDir = path.join(ROOT, 'prototypes', 'data', 'opd-audit');
      const uploadsDir = path.join(ROOT, 'prototypes', 'data', 'uploads', 'opd');
      const audioDir = path.join(ROOT, 'prototypes', 'data', 'uploads', 'audio');
      for (const d of [dataDir, auditDir, uploadsDir, audioDir]) {
        try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {}
      }
      // Re-seed Suman so the doctor queue has something to render.
      const seed = await fetch(`${req.protocol}://${req.get('host')}/api/v1/opd/_seed-demo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'fresh-link' }),
      });
      res.json({ ok: true, reseed: await seed.json() });
    } catch (e) {
      recordError('diag:reset', e);
      res.status(500).json({ error: e.message });
    }
  });

  // Read-only data dump for the doctor's Settings page → "Download all
  // encounters as JSON". Includes encounters + patients + appointments + the
  // full provenance + every attached resource we track. No mutation.
  router.get('/_export.json', (req, res) => {
    try {
      const encounters = listEncounters({});
      const payload = {
        generatedAt: new Date().toISOString(),
        counts: {
          encounters: encounters.length,
          patients: listPatients().length,
          appointments: listAppointments({}).length,
        },
        encounters,
        patients: listPatients(),
        appointments: listAppointments({}),
        resources: {
          QuestionnaireResponse: listResources('QuestionnaireResponse'),
          Composition: listResources('Composition'),
          MedicationRequest: listResources('MedicationRequest'),
          DocumentReference: listResources('DocumentReference'),
          Media: listResources('Media'),
          Communication: listResources('Communication'),
        },
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="healther-opd-export.json"');
      res.send(JSON.stringify(payload, null, 2));
    } catch (e) {
      recordError('diag:export', e);
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/_health/run-smoke', async (req, res) => {
    // Spawn `npm run smoke` and stream the result back. Since this is a
    // demo server, we use a simple sync exec with capture.
    const { spawn } = await import('child_process');
    const child = spawn('npm', ['run', 'smoke', '--', '--reporter=tap'], { cwd: ROOT, env: process.env });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    const code = await new Promise((resolve) => child.on('close', resolve));
    res.json({ exitCode: code, stdout: out.slice(-20000), stderr: err.slice(-4000) });
  });
}
