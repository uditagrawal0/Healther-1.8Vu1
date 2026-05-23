/**
 * API layer: offline demo JSON + optional live Medplum FHIR (https://www.medplum.com/docs/api).
 * MedplumClient: https://www.medplum.com/docs/sdk/core.medplumclient
 * Client credentials: https://www.medplum.com/docs/auth/client-credentials
 */

import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initMedplum, getMedplum } from './medplum.mjs';
import { buildMedplumContext, FILTER_COUNTS } from './healther-context.mjs';
import { createApiRouter } from './api-routes.mjs';
import { createDashboardsRouter } from './dashboards.mjs';
import { createOpdRouter } from './opd/router.mjs';
import { createSharedRouter } from './shared/router.mjs';
import { createAuthLayer } from './auth.mjs';
import rateLimit from 'express-rate-limit';
import { log, httpLogger } from './log.mjs';
import { mountHealthRoutes, recordError } from './health.mjs';
import {
  sessionEventsForTimeline,
  readEvents,
  vitalsSeries,
  uploadsAbsPath,
  getAttendingPractitioner,
  patientSummary,
} from './session-store.mjs';
import { fetchMedplumTimeline, mergeTimelines } from './medplum-timeline.mjs';
import { bedForPatient } from './bed-management.mjs';
import { isPatientKnownMissing, markPatientMissing } from './patient-context-cache.mjs';
import { startReplayer as startMedplumReplayer } from './medplum-retry-queue.mjs';
import { hydrateSeeds } from './seed-hydrator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });
const DATA = path.join(ROOT, 'prototypes', 'data');

function readJson(name) {
  const p = path.join(DATA, name);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

const patientBundle = readJson('patient-ramesh.json');
const timelineEvents = readJson('timeline-events.json');
const wardMock = readJson('ward-mock.json');

/** @type {Map<string, object>} */
const resourcesByKey = new Map();

function indexBundle(bundle) {
  for (const e of bundle.entry || []) {
    const r = e.resource;
    if (r?.resourceType && r?.id) {
      resourcesByKey.set(`${r.resourceType}/${r.id}`, r);
    }
  }
}

function ageFromBirthDate(birthDate) {
  if (!birthDate || typeof birthDate !== 'string') return null;
  const [y, mo, d] = birthDate.split('-').map(Number);
  const t = new Date();
  let age = t.getFullYear() - y;
  if (t.getMonth() + 1 < mo || (t.getMonth() + 1 === mo && t.getDate() < d)) age--;
  return age;
}

indexBundle(patientBundle);

function patientById(id) {
  return resourcesByKey.get(`Patient/${id}`) || null;
}

function searchBundle(resourceType, matches) {
  const out = [];
  for (const [, r] of resourcesByKey) {
    if (r.resourceType === resourceType && matches(r)) out.push(r);
  }
  return {
    resourceType: 'Bundle',
    type: 'searchset',
    total: out.length,
    link: [
      {
        relation: 'self',
        url: `/fhir/R4/${resourceType}?_count=${out.length}`,
      },
    ],
    entry: out.map((resource) => ({
      fullUrl: `${resource.resourceType}/${resource.id}`,
      search: { mode: 'match' },
      resource,
    })),
  };
}

const app = express();
app.disable('x-powered-by');
// Trust the first proxy hop so req.ip / rate-limiting reflect the real
// client when we're behind Railway / a load balancer. Safe even in dev.
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Phase 4 of healther-1.8 — operational hardening.
//
// 1) Structured request log: one JSON line per response, with method,
//    path, status, duration, and an obfuscated session id.
// 2) Mount the verbose /api/v1/health/full BEFORE the auth wall (it is
//    already in the public-paths list, but mounting it on `app` keeps it
//    visible without /api/v1/ipd/* aliasing).
// 3) Rate-limiter on /api/v1/auth/login to slow brute-force attempts.
// 4) Tail Express error middleware records 5xx in the recent-errors
//    ring buffer that /health/full exposes.
app.use(httpLogger());

// CORS: in production lock to a single origin via ALLOWED_ORIGIN; in dev
// fall back to '*' so localhost iframe origins keep working. Phase 0.4 of
// IPD_1.8_PLAN.md will tighten this once the Railway URL is live.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Rate-limit the login endpoint specifically — 10 attempts / minute per
// IP. Healthy use never hits this; brute-forcers do. We mount this BEFORE
// the auth layer so failed attempts also count toward the limit.
//
// `app.use('/api/v1/auth/login', limiter)` matches both the exact path and
// any sub-path. Since /api/v1/auth/login has no sub-paths, that's exactly
// what we want — no skip filter needed.
const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    log.auth.warn({ ip: req.ip, path: req.originalUrl }, 'login rate-limit hit');
    res.status(429).json({
      error: 'too_many_attempts',
      hint: 'Wait a minute and try again, or contact your ward lead.',
    });
  },
});
app.use('/api/v1/auth/login', loginLimiter);

// Auth layer — mounted BEFORE any IPD route so the gate runs on every request.
// When IPD_AUTH_PASSWORD / IPD_AUTH_PASSWORD_HASH is unset the layer no-ops,
// so local dev is unchanged. See server/auth.mjs for the policy.
const auth = createAuthLayer();
auth.apply(app);
if (auth.enabled) {
  log.auth.info({ enabled: true }, 'IPD auth wall enabled (shared password)');
} else {
  log.auth.warn(
    { enabled: false },
    'IPD auth wall DISABLED — set IPD_AUTH_PASSWORD before pilot',
  );
}

// Verbose health (gated by OPS_HEALTH_KEY). The simple /api/v1/health
// already exists inside the IPD router; we only mount /full here.
const opsRouter = express.Router();
opsRouter.get('/health/full', async (req, res) => {
  const expected = process.env.OPS_HEALTH_KEY || process.env.SESSION_SECRET || null;
  if (expected) {
    const provided = req.query?.key || req.headers['x-ops-key'] || null;
    if (provided !== expected) return res.status(401).json({ error: 'unauthorized' });
  }
  try {
    const { buildFullHealth } = await import('./health.mjs');
    res.json(await buildFullHealth());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.use('/api/v1', opsRouter);

// Existing IPD routes — unchanged. We also mount them under /api/v1/ipd/* so
// the new namespace works for callers who use the prefixed form, while the
// flat /api/v1/* alias keeps every existing IPD HTML working.
app.use('/api/v1', createApiRouter());
app.use('/api/v1/ipd', createApiRouter());

// New: OPD + shared routers.
app.use('/api/v1/opd', createOpdRouter());
app.use('/api/v1/shared', createSharedRouter());

app.use('/healther/v1', createDashboardsRouter());

app.get('/uploads/:filename', (req, res) => {
  const abs = uploadsAbsPath(req.params.filename);
  if (!fs.existsSync(abs)) return res.status(404).json({ error: 'not found' });
  res.sendFile(abs);
});

// OPD uploads (paper prescriptions, patient uploads).
app.use('/uploads/opd', express.static(path.join(ROOT, 'prototypes', 'data', 'uploads', 'opd')));
// Signed prescription PDFs (rendered at /prescription/sign time).
app.use('/uploads/prescriptions', express.static(path.join(ROOT, 'prototypes', 'data', 'uploads', 'prescriptions')));
// Audio chunks (debug only).
app.use('/uploads/audio', express.static(path.join(ROOT, 'prototypes', 'data', 'uploads', 'audio')));

// ─────────────────────────────────────────────────────────────
// OPD screen routes — each canonical URL serves the corresponding
// design-system mockup file. The mockups self-bootstrap by reading
// window.location.search (token/encounterId). See
// docs/opd/OPD_WORKFLOW.md for the 10-screen map, and
// .cursor/rules/opd-ui-mockups-are-source-of-truth.mdc for the rule.
// ─────────────────────────────────────────────────────────────
const OPD_DS_DIR = path.join(ROOT, 'frontend', 'opd-design-system');

/**
 * Serve a design-system mockup file with a one-line bootstrap shim injected
 * just before the JSX scripts load. The shim sets `window.__OPD_DATA__` from
 * `/api/v1/opd/view/bootstrap.js?…` so every JSX file in the page can read
 * real backend data instead of its hardcoded `PATIENTS`/`TRANSCRIPT` const.
 *
 * The injection is *additive*: it doesn't change a byte of the mockup file
 * on disk. If you ship a new mockup, drop it in and this still works.
 */
function sendMockup(file, route) {
  return async (req, res) => {
    const filePath = path.join(OPD_DS_DIR, file);
    let html;
    try {
      html = await fs.promises.readFile(filePath, 'utf-8');
    } catch (e) {
      return res.status(404).send(`Mockup not found: ${file}`);
    }
    const qs = new URLSearchParams({
      route,
      id: req.params.id || req.params.encounterId || '',
      token: typeof req.query.token === 'string' ? req.query.token : '',
      step: req.params.n || '',
      lang: typeof req.query.lang === 'string' ? req.query.lang : 'en',
    }).toString();
    // Compute the base directory the mockup file lives in (used for resolving
    // its relative <link> / <script src> references). Files like
    // `OPD Consult View.html` sit at the top of `frontend/opd-design-system/`;
    // files like `ui_kits/doctor_consult/index.html` sit deeper.
    const baseDir = path.posix.join('/frontend/opd-design-system', path.posix.dirname(file).replace(/\\/g, '/'));
    const baseHref = baseDir === '/frontend/opd-design-system/.' ? '/frontend/opd-design-system/' : (baseDir.endsWith('/') ? baseDir : baseDir + '/');
    // The <base> tag is the lightest-touch fix: every relative URL inside the
    // mockup resolves against `/frontend/opd-design-system/<subdir>/`, which
    // is statically served. We MUST inject this BEFORE any other <link> /
    // <script>, so the very first thing inside <head>.
    const baseTag = `<base href="${baseHref}">\n`;
    const shim = `<script src="/api/v1/opd/view/bootstrap.js?${qs}"></script>\n` +
                 `<script src="/frontend/shared/opd-mockup-bridge.js"></script>\n` +
                 `<script src="/frontend/shared/audio-capture.js"></script>\n` +
                 `<script src="/frontend/shared/opd-voice.js"></script>\n`;
    // Insert <base> immediately after <head> (so it's the first child), then
    // shim scripts before </head>.
    let injected = html;
    if (/<head[^>]*>/i.test(injected)) {
      injected = injected.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}`);
    } else {
      injected = baseTag + injected;
    }
    if (/<\/head>/i.test(injected)) injected = injected.replace(/<\/head>/i, `${shim}</head>`);
    else if (/<script/i.test(injected)) injected = injected.replace(/<script/i, `${shim}<script`);
    else injected = shim + injected;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(injected);
  };
}

// Hub (operator landing, lists every screen and a demo seed button).
app.get('/healther/opd/', (req, res) => {
  res.sendFile(path.join(ROOT, 'frontend', 'opd', 'hub.html'));
});
// Convenience: /healther/opd (no trailing slash) and /healther/opd/hub[.html] route to the hub.
app.get('/healther/opd', (req, res) => res.redirect('/healther/opd/'));
app.get(['/healther/opd/hub', '/healther/opd/hub.html'], (req, res) => res.redirect('/healther/opd/'));
// Convenience: /healther/opd/reception → reception queue
app.get('/healther/opd/reception', (req, res) => res.redirect('/healther/opd/reception/queue'));

// Diagnostic page — "what's working / what's broken" view for the operator.
app.get('/healther/opd/health', (req, res) => {
  res.sendFile(path.join(ROOT, 'frontend', 'opd', 'health.html'));
});

// IPD mobile-bedside — phone-shaped sibling of the bedside tablet.
// Convenience URLs so NFC tags can be programmed with a short clean path:
//   /healther/ipd/nfc?bed=BED-15  → opens the NFC entry, resolves the bed,
//                                   redirects to the mobile SPA pinned to
//                                   that patient + bed.
//   /healther/ipd/mobile          → opens the mobile SPA directly. Honors
//                                   ?patient= and ?bed= so existing bedside
//                                   links work as-is.
app.get(['/healther/ipd/nfc', '/healther/ipd/nfc/'], (req, res) => {
  res.sendFile(path.join(ROOT, 'frontend', 'mobile-bedside', 'nfc.html'));
});
app.get(['/healther/ipd/mobile', '/healther/ipd/mobile/'], (req, res) => {
  res.sendFile(path.join(ROOT, 'frontend', 'mobile-bedside', 'index.html'));
});

// Screen 1 — Intake Landing
app.get('/healther/opd/intake', sendMockup('OPD Intake Landing.html', 'intake'));
// Screen 2 — Intake Form (5 steps; the JSX adapts via step state from the URL).
app.get('/healther/opd/intake/step/:n', sendMockup('OPD Intake Step 2.html', 'intake'));
// Screen 3 — Intake Review
app.get('/healther/opd/intake/review', sendMockup('OPD Intake Review.html', 'intake'));
// Screen 4 — Patient Portal
app.get('/healther/opd/portal', sendMockup('Patient Summary.html', 'portal'));
// Legacy alias kept so old magic-link summary URLs keep working.
app.get('/healther/opd/summary', (req, res) => res.redirect('/healther/opd/portal' + (req.url.replace(/^[^?]*/, ''))));

// Screen 5 — Doctor Queue
app.get('/healther/opd/doctor/queue', sendMockup('Doctor OPD Queue.html', 'queue'));
// Screen 6 — Consult View (canonical, 3-column)
app.get('/healther/opd/doctor/consult/:id', sendMockup('OPD Consult View.html', 'encounter'));
// Screen 6′ — Consult View (tablet, 4-phase). Same backend as Screen 6.
app.get('/healther/opd/doctor/consult-tablet/:id', sendMockup('ui_kits/doctor_consult/index.html', 'encounter'));
// Screen 7 — Prescription Writer
app.get('/healther/opd/doctor/consult/:id/prescription', sendMockup('Prescription Writer.html', 'encounter'));
// Screen 8 — Photo Prescription Flow
app.get('/healther/opd/doctor/consult/:id/paper', sendMockup('Photo Prescription Flow.html', 'encounter'));

// New doctor surfaces — Reports and Schedule. Both are full standalone
// React mockups in frontend/opd-design-system/, served via the same
// sendMockup() bootstrap injector so they get OPDBridge + live data.
app.get('/healther/opd/doctor/reports', sendMockup('reports.html', 'reports'));
app.get('/healther/opd/doctor/schedule', sendMockup('schedule.html', 'schedule'));
app.get('/healther/opd/doctor/patients', sendMockup('patients.html', 'patients'));
app.get('/healther/opd/doctor/settings', sendMockup('settings.html', 'settings'));

// Screen 9 — Reception Queue
app.get('/healther/opd/reception/queue', sendMockup('Reception OPD Queue.html', 'reception'));
// Screen 10 — Tablet-at-Reception (same Step 3 mockup, reception-launched).
app.get('/healther/opd/reception/tablet-intake/:encounterId', sendMockup('Tablet Intake Step 3.html', 'encounter'));

/** Sets window.__HEALTHER_PATIENT_ID__ from HEALTHER_DEFAULT_PATIENT_ID or ?patient= override */
app.get('/healther-config.js', (req, res) => {
  const defaultId = process.env.HEALTHER_DEFAULT_PATIENT_ID || 'ramesh-kumar-sharma';
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(`(function(){
  var q=null;
  try{ q=new URLSearchParams(window.location.search).get('patient'); }catch(e){}
  window.__HEALTHER_PATIENT_ID__=q||${JSON.stringify(defaultId)};
  if(typeof window.__HEALTHER_FHIR_BASE__==='undefined') window.__HEALTHER_FHIR_BASE__='';
})();`);
});

// B5.1: redirect the old orphan shell URL to the canonical one so any
// bookmark / docs link still works after the de-duplication.
app.get('/frontend/prototypes/02-bedside-tablet*', (req, res) => {
  const tail = req.originalUrl.replace(/^\/frontend/, '');
  res.redirect(301, tail);
});
// Dev/pilot mode: serve every static asset with no-store so iterating on the
// bedside HTMLs doesn't require manual hard-refreshes on each tablet. We can
// flip this to a real Cache-Control with revalidation once the demo is stable.
app.use(express.static(ROOT, {
  setHeaders: (res, filePath) => {
    if (/\.(html?|js|mjs|css|json)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));

const localCapabilityStatement = {
  resourceType: 'CapabilityStatement',
  status: 'active',
  date: new Date().toISOString(),
  kind: 'instance',
  fhirVersion: '4.0.1',
  format: ['json'],
  rest: [
    {
      mode: 'server',
      resource: [
        { type: 'Patient', interaction: [{ code: 'read' }, { code: 'search-type' }] },
        { type: 'Encounter', interaction: [{ code: 'read' }, { code: 'search-type' }] },
        { type: 'Location', interaction: [{ code: 'read' }, { code: 'search-type' }] },
        { type: 'Condition', interaction: [{ code: 'search-type' }] },
        { type: 'AllergyIntolerance', interaction: [{ code: 'search-type' }] },
        { type: 'Bundle', interaction: [{ code: 'read' }] },
      ],
    },
  ],
};

app.get('/fhir/R4/metadata', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const meta = await medplum.get(medplum.fhirUrl('metadata'));
      return res.json(meta);
    } catch (e) {
      console.warn('[medplum] metadata', e.message);
    }
  }
  res.json(localCapabilityStatement);
});

app.get('/fhir/R4/:type/:id', async (req, res) => {
  const { type, id } = req.params;
  const medplum = getMedplum();
  if (medplum) {
    try {
      const r = await medplum.readResource(type, id);
      return res.json(r);
    } catch (e) {
      if (!String(e?.message || '').includes('404') && e?.status !== 404) {
        console.warn('[medplum] read', type, id, e.message);
      }
    }
  }
  const key = `${type}/${id}`;
  const r = resourcesByKey.get(key);
  if (!r) {
    return res.status(404).json({
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code: 'not-found', diagnostics: `Unknown resource ${key}` }],
    });
  }
  res.json(r);
});

function localPatientSearch(req, res) {
  const { _id, identifier } = req.query;
  if (_id) {
    const p = patientById(String(_id));
    if (!p) {
      return res.json({ resourceType: 'Bundle', type: 'searchset', total: 0, entry: [] });
    }
    return res.json(searchBundle('Patient', (r) => r.id === _id));
  }
  if (identifier) {
    const [system, value] = String(identifier).split('|');
    return res.json(
      searchBundle(
        'Patient',
        (r) =>
          (r.identifier || []).some(
            (i) =>
              (!value || i.value === value) && (!system || i.system === system || !system)
          )
      )
    );
  }
  res.json(searchBundle('Patient', () => true));
}

app.get('/fhir/R4/Patient', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const qs = new URLSearchParams(req.query).toString();
      const bundle = await medplum.search('Patient', qs || '_count=50');
      return res.json(bundle);
    } catch (e) {
      console.warn('[medplum] Patient search', e.message);
    }
  }
  localPatientSearch(req, res);
});

app.get('/fhir/R4/Encounter', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const qs = new URLSearchParams(req.query).toString();
      const bundle = await medplum.search('Encounter', qs || '_count=50');
      return res.json(bundle);
    } catch (e) {
      console.warn('[medplum] Encounter search', e.message);
    }
  }
  const patientRef = req.query.patient;
  if (!patientRef) {
    return res.json(searchBundle('Encounter', () => true));
  }
  const id = String(patientRef).replace(/^Patient\//, '');
  res.json(searchBundle('Encounter', (e) => e.subject?.reference === `Patient/${id}`));
});

app.get('/fhir/R4/Location', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const qs = new URLSearchParams(req.query).toString();
      const bundle = await medplum.search('Location', qs || '_count=100');
      return res.json(bundle);
    } catch (e) {
      console.warn('[medplum] Location search', e.message);
    }
  }
  res.json(searchBundle('Location', () => true));
});

app.get('/fhir/R4/AllergyIntolerance', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const qs = new URLSearchParams(req.query).toString();
      const bundle = await medplum.search('AllergyIntolerance', qs || '_count=50');
      return res.json(bundle);
    } catch (e) {
      console.warn('[medplum] AllergyIntolerance search', e.message);
    }
  }
  const patientRef = req.query.patient;
  if (!patientRef) {
    return res.json(searchBundle('AllergyIntolerance', () => true));
  }
  const id = String(patientRef).replace(/^Patient\//, '');
  res.json(searchBundle('AllergyIntolerance', (a) => a.patient?.reference === `Patient/${id}`));
});

app.get('/fhir/R4/Condition', async (req, res) => {
  const medplum = getMedplum();
  if (medplum) {
    try {
      const qs = new URLSearchParams(req.query).toString();
      const bundle = await medplum.search('Condition', qs || '_count=50');
      return res.json(bundle);
    } catch (e) {
      console.warn('[medplum] Condition search', e.message);
    }
  }
  res.json({ resourceType: 'Bundle', type: 'searchset', total: 0, entry: [] });
});

app.get('/fhir/R4/Bundle/bundle-ramesh-demo', (req, res) => {
  res.json(patientBundle);
});

async function mergedTimelineEvents(patientId) {
  const r = await mergedTimelineResult(patientId);
  return r.events;
}

/**
 * Returns both the merged timeline rows and the sidecar `linkedUploads`
 * array (uploads suppressed by Composition dedupe — needed by the
 * Uploads tab on the client to render every file regardless).
 */
async function mergedTimelineResult(patientId) {
  const session = sessionEventsForTimeline(patientId);
  const medplum = getMedplum();
  let medplumEvents = [];
  if (medplum) {
    try {
      medplumEvents = await fetchMedplumTimeline(medplum, patientId);
    } catch (e) {
      console.warn('[timeline] Medplum fetch failed for', patientId, e?.message || e);
    }
  }
  const merged = mergeTimelines({ medplumEvents, sessionEvents: session });
  const live = merged.events;
  const linkedUploads = merged.linkedUploads;
  // B4.8: only attach demo seed events when there is no canonical history
  // for this patient. The seeds exist so an offline demo (no Medplum, no
  // captured rounds) still shows a 3-day journey. Once Medplum has signed
  // events, OR the session store has any verified row, mixing seeds back in
  // creates duplicate rounds that don't match Medplum.
  const hasRealHistory = medplumEvents.length > 0
    || session.some((ev) => ev && ev.state === 'verified');
  if (hasRealHistory) {
    return { events: live, linkedUploads };
  }
  const verifiedSeed = (Array.isArray(timelineEvents) ? timelineEvents : [])
    .filter((ev) => ev && ev.state !== 'ai' && ev.state !== 'draft');
  return { events: [...live, ...verifiedSeed], linkedUploads };
}

/**
 * Build a minimal but functional context payload for an unknown patientId.
 * Used when neither Medplum nor the local FHIR bundle knows about the patient
 * (e.g. the user typed a new id into the portal picker). Whatever session
 * events the local store has for this id still surface on the timeline.
 */
async function synthesizedContextAsync(patientId) {
  const { events: merged, linkedUploads } = await mergedTimelineResult(patientId);
  // If this patient is bound to a bed in the local registry (i.e. they were
  // admitted via the new bed-centric flow), merge those signboard fields into
  // the synthesized header so the bedside topbar shows real data instead of
  // placeholders.
  const bed = bedForPatient(patientId);
  const display = bed?.patient?.displayName || humanizePatientId(patientId);
  // B4.7: build the summary from the *merged* timeline so Medplum-canonical
  // Observations/MedicationStatements still surface in the bedside header,
  // even when the local session store has nothing for this patient.
  const summary = summaryFromMerged(patientId, merged);
  return {
    patientId,
    patient: null,
    encounter: null,
    location: { bed: null, ward: null },
    allergy: null,
    timelineEvents: merged,
    linkedUploads,
    filterCounts: computeFilterCounts(merged),
    summary,
    synthesized: true,
    bed: bed || null,
    header: {
      displayName: display,
      initials: initialsOf(display),
      ageYears: bed?.patient?.ageYears ?? null,
      sex: bed?.patient?.sex || null,
      mrn: bed?.patient?.mrn || patientId,
      bedLabel: bed?.bedLabel || 'Bed —',
      wardLabel: bed?.ward || 'Unassigned ward',
      department: bed?.department || 'General Medicine',
      admissionDay: bed?.admissionDay || 1,
      admissionDateLabel: bed?.admissionDateLabel
        || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      primaryCondition: bed?.patient?.primaryCondition || 'Not yet recorded',
      attending: bed?.patient?.attendingDisplay || null,
      allergyLabel: bed?.patient?.allergyLabel || '—',
    },
  };
}

/**
 * Build a Patient Context summary from the merged timeline (B4.7).
 *
 * `patientSummary(patientId)` reads only the session-store mirror, so a
 * patient whose record lives entirely in Medplum gets zero vitals / meds
 * in the bedside header. Here we layer the merged-event-derived facts on
 * top: latest vital per kind, currently-active medications, and the
 * count of plan/symptoms items today.
 */
function summaryFromMerged(patientId, merged) {
  const base = patientSummary(patientId);
  const todayMs = new Date(); todayMs.setHours(0, 0, 0, 0);
  // Latest vital per kind, parsed from the merged timeline titles. Prefer
  // session-store values when both exist (those are pre-structured).
  const latestVitals = { ...(base.latestVitals || {}) };
  for (const ev of merged) {
    if (ev.category !== 'vitals' || !ev.at) continue;
    const parsed = parseVitalsFromTitle(ev.title || '');
    for (const v of parsed) {
      const cur = latestVitals[v.kind];
      if (!cur || (cur.at || '') < (ev.at || '')) {
        latestVitals[v.kind] = {
          at: ev.at,
          label: v.kind,
          value: v.valueDiastolic != null ? `${v.value}/${v.valueDiastolic}` : v.value,
          unit: v.unit,
        };
      }
    }
  }
  // Currently-active meds (best-effort: any medication-category event whose
  // title doesn't start with "Stop"). De-dupe by drug name.
  const activeMeds = Array.isArray(base.activeMedications) ? base.activeMedications.slice() : [];
  const knownMedNames = new Set(activeMeds.map((m) => String(m.name || m.label || '').toLowerCase()));
  for (const ev of merged) {
    if (ev.category !== 'meds') continue;
    const title = String(ev.title || '');
    if (/^stop|^discontinue/i.test(title)) continue;
    const name = title.split(/[·,]/)[0].trim();
    if (!name) continue;
    if (knownMedNames.has(name.toLowerCase())) continue;
    knownMedNames.add(name.toLowerCase());
    activeMeds.push({ name, source: 'merged-timeline' });
  }
  return { ...base, latestVitals, activeMedications: activeMeds };
}

function humanizePatientId(id) {
  if (!id) return 'Patient';
  return String(id)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim() || 'Patient';
}

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'PT';
}

async function sendLocalContext(req, res, patientId) {
  const patient = patientById(patientId);
  if (!patient) {
    // Unknown patientId: serve a synthesized header derived from the patientId
    // string + whatever session events we have. This makes the bedside shell
    // resilient when the user types a new patient id into the portal picker
    // (otherwise their recordings vanish into a 404 black hole).
    const synth = await synthesizedContextAsync(patientId);
    return res.json(synth);
  }
  const encounter = searchBundle(
    'Encounter',
    (e) => e.subject?.reference === `Patient/${patientId}`
  ).entry?.[0]?.resource;
  const locations = searchBundle('Location', () => true).entry?.map((e) => e.resource) || [];
  const bed = locations.find((l) => l.id === 'bed-12');
  const ward = locations.find((l) => l.id === 'ward-3b');
  const allergy = searchBundle(
    'AllergyIntolerance',
    (a) => a.patient?.reference === `Patient/${patientId}`
  ).entry?.[0]?.resource;

  const ext = (url) =>
    (patient.extension || []).find((e) => e.url === url)?.valueString ||
    (patient.extension || []).find((e) => e.url === url)?.valueInteger;

  const { events: merged, linkedUploads } = await mergedTimelineResult(patientId);
  const filterCounts = computeFilterCounts(merged);
  const summary = patientSummary(patientId);
  const payload = {
    patientId,
    patient,
    encounter: encounter || null,
    location: { bed: bed || null, ward: ward || null },
    allergy: allergy || null,
    timelineEvents: merged,
    linkedUploads,
    filterCounts,
    summary,
    header: {
      displayName: patient.name?.[0]?.text || 'Patient',
      initials: 'RS',
      ageYears: ageFromBirthDate(patient.birthDate) ?? 58,
      sex: patient.gender === 'male' ? 'M' : 'F',
      mrn:
        (patient.identifier || []).find((i) => i.value?.startsWith('UH-'))?.value ||
        patient.identifier?.[0]?.value,
      bedLabel: bed ? `Bed ${bed.name?.replace('Bed ', '') || '12'}` : 'Bed 12',
      wardLabel: ward?.name || 'Ward 3B · General Medicine',
      department: 'General Medicine',
      admissionDay: ext('http://healther.io/fhir/StructureDefinition/admission-day') || 3,
      admissionDateLabel: '16 Apr 2026',
      primaryCondition: ext('http://healther.io/fhir/StructureDefinition/primary-condition-summary'),
      attending: ext('http://healther.io/fhir/StructureDefinition/attending-practitioner-name'),
      allergyLabel: allergy?.code?.coding?.[0]?.display || 'Penicillin',
    },
  };
  overlayAttending(payload, patientId);
  res.json(payload);
}

app.get('/healther/v1/patient/:patientId/context', async (req, res) => {
  const { patientId } = req.params;
  const medplum = getMedplum();
  // Negative-cache shortcut: every iframe (Timeline, Context, Daily, Trends,
  // AI Review) polls /context every 30 s. If Medplum recently reported this
  // patient as 404, don't burn another round-trip just to log the same
  // warning four times a minute. The cache is invalidated explicitly when
  // /api/v1/patient/ensure or /api/v1/beds/:bedId/admit creates the Patient.
  if (medplum && !isPatientKnownMissing(patientId)) {
    try {
      const ctx = await buildMedplumContext(medplum, patientId, timelineEvents);
      const { events: merged, linkedUploads } = await mergedTimelineResult(patientId);
      ctx.timelineEvents = merged;
      ctx.linkedUploads = linkedUploads;
      ctx.filterCounts = computeFilterCounts(merged);
      ctx.summary = patientSummary(patientId);
      overlayAttending(ctx, patientId);
      return res.json(ctx);
    } catch (e) {
      const msg = String(e?.message || '');
      const isNotFound = /not\s*found/i.test(msg) || msg.includes('404');
      if (isNotFound) {
        // Quietly remember this for 5 minutes so subsequent polls don't
        // re-spam the log. console.debug stays out of the default ops view.
        markPatientMissing(patientId);
        console.debug('[medplum] context', patientId, 'not found (cached)');
      } else {
        // Real connectivity / auth / 5xx — keep this loud so ops sees it.
        console.warn('[medplum] context', patientId, msg);
      }
      // Even if Medplum doesn't have this patient, fall back to local. If the
      // local bundle doesn't have them either, sendLocalContext will synthesize
      // a minimal header so any captured session events still surface.
      return await sendLocalContext(req, res, patientId);
    }
  }
  await sendLocalContext(req, res, patientId);
});

function overlayAttending(ctx, patientId) {
  try {
    const att = getAttendingPractitioner(patientId);
    if (att && ctx?.header) {
      ctx.header.attending = att.displayName;
      ctx.header.attendingRole = att.role;
      ctx.header.attendingId = att.id;
    }
  } catch (_) {}
}

app.get('/healther/v1/patient/:patientId/events', async (req, res) => {
  const { patientId } = req.params;
  const { events: merged, linkedUploads } = await mergedTimelineResult(patientId);
  const sessionRecords = readEvents(patientId);
  // Build the trends series from the local mirror (fast path) PLUS every
  // vital row that came back from Medplum via the merged timeline. This way
  // Trends keeps updating even after the local session file is cleared
  // (e.g. after discharge) — Medplum is canonical.
  const series = vitalsSeriesFromMerged(patientId, merged);
  const summary = patientSummary(patientId);
  res.json({
    patientId,
    timelineEvents: merged,
    linkedUploads,
    sessionRecords,
    vitals: series,
    filterCounts: computeFilterCounts(merged),
    summary,
  });
});

/**
 * Combine the local-mirror vitals series with FHIR-side vitals fetched in
 * the merged timeline. We re-parse vital titles from merged events
 * (they were produced by `medplum-timeline::observationToEvent`) so the chart
 * sees both sources.
 */
function vitalsSeriesFromMerged(patientId, merged) {
  const series = vitalsSeries(patientId);
  // Build a quick set of (kind, ms, value) keys already present so we don't
  // double-count points the merge already deduped.
  const seen = new Set();
  for (const k of Object.keys(series)) {
    for (const p of series[k]) seen.add(`${k}:${new Date(p.at).getTime()}:${p.value}`);
  }

  for (const ev of merged) {
    if (ev.category !== 'vitals') continue;
    // Skip events without a real timestamp (e.g. seed JSON rows that only
    // carry day+time but no `at`). Putting all those points at "now" would
    // collapse the trend onto a single instant.
    if (!ev.at) continue;
    // B4.2: parse compound vital titles too (e.g.
    // "Temp 37.8 °C · BP 128/82 · HR 84 · SpO₂ 96 %") — these come from
    // demo seed JSON and from session-store rows where multiple vitals
    // were captured in one round chip.
    const parsedAll = parseVitalsFromTitle(ev.title || '');
    if (!parsedAll.length) continue;
    const at = ev.at;
    const ms = new Date(at).getTime();
    if (!Number.isFinite(ms)) continue;
    for (const parsed of parsedAll) {
      const key = `${parsed.kind}:${ms}:${parsed.value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const point = {
        at, value: parsed.value, unit: parsed.unit, raw: ev.title,
      };
      // B4.3: keep diastolic alongside systolic so the Trends chart can
      // show both lines instead of dropping half the BP signal.
      if (parsed.valueDiastolic != null) point.valueDiastolic = parsed.valueDiastolic;
      (series[parsed.kind] = series[parsed.kind] || []).push(point);
    }
  }
  for (const k of Object.keys(series)) {
    series[k].sort((a, b) => (a.at < b.at ? -1 : 1));
  }
  return series;
}

// Single-vital fragment patterns. Each `parse(match)` returns a parsed
// result object. We try each fragment-pattern against each "·"- or
// "/"-bounded segment of the title so compound titles like
// "Temp 37.8 °C · BP 128/82 · HR 84 · SpO₂ 96 %" yield 4 points.
const VITAL_FRAGMENT_PATTERNS = [
  // BP — "BP 128/82" or "BP 130/85 mmHg" — captures both numbers.
  { re: /(?:^|\b)bp[\s:]*(\d{2,3})\/(\d{2,3})(?:\s*mmhg)?\b/i,
    kind: 'blood_pressure', unit: 'mmHg',
    parse: (m) => ({ value: Number(m[1]), valueDiastolic: Number(m[2]), unit: 'mmHg' }) },
  // Heart rate variants: "HR 84", "HR: 92 bpm", "Heart rate: 92"
  { re: /(?:heart\s*rate|hr)[:\s]+(\d+(?:\.\d+)?)\s*(bpm)?/i,
    kind: 'heart_rate', unit: 'bpm',
    parse: (m) => ({ value: Number(m[1]), unit: m[2] || 'bpm' }) },
  // Temperature: "Temp 37.8 °C", "Temperature: 99.4 F" — display always
  // in °F. Decision is made on value range alone (30-45 °C vs 90-110 °F)
  // because unit tags from the LLM are unreliable.
  { re: /(?:temperature|temp)[:\s]+(\d+(?:\.\d+)?)\s*(?:°\s*)?([cf])?/i,
    kind: 'temperature_c', unit: '°F',
    parse: (m) => {
      const raw = Number(m[1]);
      const f = (raw >= 30 && raw <= 45) ? Math.round(((raw * 9 / 5) + 32) * 10) / 10 : raw;
      return { value: f, unit: '°F' };
    } },
  // SpO₂ / SpO2 / O2 sat
  { re: /sp[oO][₂2][:\s]+(\d+(?:\.\d+)?)\s*%?/i,
    kind: 'spo2', unit: '%',
    parse: (m) => ({ value: Number(m[1]), unit: '%' }) },
  // Respiratory rate
  { re: /(?:respiratory\s*rate|rr)[:\s]+(\d+(?:\.\d+)?)\s*(?:\/min)?/i,
    kind: 'respiratory_rate', unit: '/min',
    parse: (m) => ({ value: Number(m[1]), unit: '/min' }) },
  // Glucose
  { re: /glucose[:\s]+(\d+(?:\.\d+)?)\s*(mg\/dl|mmol\/l)?/i,
    kind: 'glucose', unit: 'mg/dL',
    parse: (m) => ({ value: Number(m[1]), unit: m[2] || 'mg/dL' }) },
  // Pain score
  { re: /pain[:\s]+(\d+(?:\.\d+)?)/i,
    kind: 'pain', unit: 'score',
    parse: (m) => ({ value: Number(m[1]), unit: 'score' }) },
];

/**
 * Parse one or more vital readings from a single title. Splits the title
 * on common separators (·, ·, |, ;, comma, slash-not-inside-BP) and runs
 * each fragment through every pattern. Returns an array of
 * { kind, value, unit, valueDiastolic? } objects.
 */
function parseVitalsFromTitle(title) {
  const t = String(title || '').trim();
  if (!t) return [];
  // Don't split on "/" because BP uses "120/80". Split on bullets, pipes,
  // semicolons, commas, and the middle-dot variants.
  const segments = t.split(/[·•|;,]+/).map((s) => s.trim()).filter(Boolean);
  // Always include the whole title as a fallback so single-fragment
  // titles still parse when there are no separators.
  const candidates = segments.length > 1 ? [t, ...segments] : [t];
  const out = [];
  const seen = new Set();
  for (const seg of candidates) {
    for (const p of VITAL_FRAGMENT_PATTERNS) {
      const m = seg.match(p.re);
      if (!m) continue;
      const parsed = p.parse(m);
      const value = Number(parsed.value);
      if (!Number.isFinite(value)) continue;
      const key = `${p.kind}:${value}:${parsed.valueDiastolic ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        kind: p.kind,
        value,
        unit: parsed.unit || p.unit,
        ...(parsed.valueDiastolic != null ? { valueDiastolic: parsed.valueDiastolic } : {}),
      });
    }
  }
  return out;
}

// Backwards-compatible single-vital parser kept for any external caller.
function parseVitalEventTitle(title) {
  const all = parseVitalsFromTitle(title);
  return all[0] || null;
}

app.get('/healther/v1/patient/:patientId/summary', (req, res) => {
  const { patientId } = req.params;
  res.json({ patientId, ...patientSummary(patientId) });
});

/**
 * Per-tab filter counts shown above the timeline.
 *
 * The naive "count rows by category" was misleading: a single round
 * Composition has `category='rounds'`, but it carries N medications, M
 * vitals, K symptoms and J plan items folded into its chip strip
 * (`details.meds[]`, `details.vitals[]`, etc.). With the naive counter
 * the Meds / Vitals / Symptoms tabs read 0 even though every signed
 * round contains those facts — they just aren't standalone rows because
 * the timeline groups them under their parent round to keep the "All"
 * view scannable.
 *
 * Fix: include the folded items in the per-category counts so the tabs
 * reflect what's actually in the chart. The "rounds" count still counts
 * round rows once (not once per fact), so it stays meaningful too.
 */
const TEST_KEYWORD_RE = /\b(cbc|hb|haemoglobin|hemoglobin|lft|kft|rft|electrolytes|sodium|potassium|creatinine|urea|sugar|fbs|rbs|ppbs|hba1c|tsh|t3|t4|crp|esr|wbc|platelets|coag|inr|ptt|ecg|ekg|x[- ]?ray|chest x|ct|mri|usg|ultrasound|scan|abg|urine|stool|culture|biopsy|panel|lab|test|investigation)\b/i;

function computeFilterCounts(events) {
  const counts = { all: events.length };
  for (const e of events) {
    if (e.category) {
      counts[e.category] = (counts[e.category] || 0) + 1;
    }
    const d = e.details;
    if (d && typeof d === 'object') {
      // Each per-fact array under details counts toward its tab. We do
      // NOT subtract these from the rounds count — rounds is a tab about
      // signed-round rows, not a tab about per-fact rows.
      if (Array.isArray(d.meds))     counts.meds     = (counts.meds || 0)     + d.meds.length;
      if (Array.isArray(d.vitals))   counts.vitals   = (counts.vitals || 0)   + d.vitals.length;
      if (Array.isArray(d.symptoms)) counts.symptoms = (counts.symptoms || 0) + d.symptoms.length;
      if (Array.isArray(d.plan))     counts.plan     = (counts.plan || 0)     + d.plan.length;
      // Tests = plan items that mention recognisable lab/imaging orders.
      if (Array.isArray(d.plan)) {
        for (const it of d.plan) {
          const txt = `${it?.label || ''} ${it?.sub || ''} ${it?.structured?.text || ''}`;
          if (TEST_KEYWORD_RE.test(txt)) counts.tests = (counts.tests || 0) + 1;
        }
      }
    }
  }
  return counts;
}

app.get('/healther/v1/ward/:wardCode/snapshot', (req, res) => {
  res.json(wardMock);
});

const PORT = Number(process.env.PORT) || 8787;

// Tail error middleware — must come AFTER every other route. Records 5xx
// in the recent-errors ring buffer that /health/full exposes, and emits
// a structured error log line. Returns a clean JSON body so the client
// never sees an HTML stack trace in production.
//
// Express recognises this as the error handler because it has 4 args.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    log.app.error({
      err: { message: err.message, stack: err.stack?.split('\n').slice(0, 6).join('\n') },
      method: req.method,
      path: req.path,
      status,
    }, 'unhandled server error');
    try { recordError(err, req); } catch (_) {}
  }
  if (res.headersSent) return;
  res.status(status).json({
    error: status >= 500 ? 'internal_error' : (err.code || 'error'),
    message: process.env.NODE_ENV === 'production'
      ? 'Something went wrong. Please retry.'
      : (err.message || String(err)),
  });
});

async function main() {
  hydrateSeeds();
  await initMedplum();
  // Drain disk-backed pending FHIR writes every 30 s. Failed Observations /
  // MedicationStatements / CarePlans land here whenever a per-fact write is
  // rejected (e.g. dangling subject reference for an unknown Patient) so
  // the data is never lost — once the underlying issue clears, the queue
  // catches up automatically.
  startMedplumReplayer(getMedplum, 30_000);
  // Bind explicitly to 0.0.0.0 so the server is reachable on a managed
  // host (Railway, Render, Fly) where the platform routes traffic to the
  // container's external interface. Defaults work locally too.
  const HOST = process.env.HOST || '0.0.0.0';
  const server = app.listen(PORT, HOST, () => {
    const mode = getMedplum() ? 'Medplum + demo timeline JSON' : 'Local FHIR bundle only';
    log.app.info({
      port: PORT, host: HOST, mode,
    }, `Healther API listening on http://${HOST}:${PORT}`);
    if (!getMedplum()) {
      log.app.warn('Medplum not configured — running with local FHIR bundle only');
    }
  });

  // Graceful shutdown: stop accepting new connections, let in-flight
  // requests finish (with a 10s ceiling), then exit cleanly. Managed
  // hosts send SIGTERM before forced kill; we want the cookie store and
  // any FHIR writes mid-flight to land before we go down.
  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    log.app.info({ signal }, 'graceful shutdown initiated');
    const timeout = setTimeout(() => {
      log.app.error('forced exit after 10s shutdown timeout');
      process.exit(1);
    }, 10_000);
    server.close((err) => {
      clearTimeout(timeout);
      if (err) {
        log.app.error({ err }, 'server close error');
        process.exit(1);
      }
      log.app.info('server closed cleanly');
      process.exit(0);
    });
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  // Last-resort safety nets so a single rogue exception doesn't crash
  // the box silently. We log and keep running; if something goes truly
  // sideways the next /health/full will show the recent-errors ring.
  process.on('uncaughtException', (err) => {
    log.app.error({ err: { message: err.message, stack: err.stack } }, 'uncaughtException');
    try { recordError(err, null); } catch (_) {}
  });
  process.on('unhandledRejection', (reason) => {
    log.app.error({ reason: String(reason) }, 'unhandledRejection');
  });
}

if (process.env.HEALTHER_TEST_MODE !== '1') {
  main().catch((e) => {
    log.app.error({ err: { message: e.message, stack: e.stack } }, 'fatal startup error');
    process.exit(1);
  });
}

export { app };

