# Healther OPD — Demo guide

The OPD product is wired end-to-end. Here's how to drive it.

## 1. Start the server

```bash
FEATURE_OPD_ENABLED=1 npm run dev
```

Server starts on port 8787. (Feature flags default to ON; `FEATURE_OPD_*` only need to be set if you want to turn them OFF.)

## 2. Open the hub

```
http://localhost:8787/healther/opd/
```

The hub has three buttons that matter:
- **Run quick demo · ready** — seeds Suman Devi as a patient, advances her intake to `READY`, and lands you on the doctor's queue. Use this for a fast walkthrough.
- **Get fresh patient link** — creates a fresh appointment and gives you a magic link to walk through as the patient.
- **Create new patient** — opens the new-appointment form.

## 3. Diagnostic page (when something looks off)

```
http://localhost:8787/healther/opd/health
```

Shows:
- System status (uptime, memory, uploads writable)
- All 8 feature flags
- Which secrets are configured (`HAS_DEEPGRAM_KEY`, `HAS_OPENAI_KEY`, etc.)
- **Per-screen reachability** — green/red badge per canonical URL
- **Per-API health** — green/red badge per `/api/v1/opd/*` endpoint
- Last 20 encounters with state
- Recent errors

Two buttons: **Run smoke tests** (kicks `npm run smoke` inline) and **Reset demo data** (wipes data dirs + re-seeds Suman).

## 4. The 10 canonical screens

| # | Screen | URL |
|---|---|---|
| 1 | Intake Landing | `/healther/opd/intake?token=…` |
| 2 | Intake Form Step N | `/healther/opd/intake/step/1?token=…` |
| 3 | Intake Review | `/healther/opd/intake/review?token=…` |
| 4 | Patient Portal | `/healther/opd/portal?token=…` |
| 5 | Doctor Queue | `/healther/opd/doctor/queue` |
| 6 | Consult View (3-column, canonical) | `/healther/opd/doctor/consult/:id` |
| 6′ | Consult View Tablet (4-phase) | `/healther/opd/doctor/consult-tablet/:id` |
| 7 | Prescription Writer | `/healther/opd/doctor/consult/:id/prescription` |
| 8 | Photo Prescription Flow | `/healther/opd/doctor/consult/:id/paper` |
| 9 | Reception Queue | `/healther/opd/reception/queue` |
| 10 | Tablet-at-Reception | `/healther/opd/reception/tablet-intake/:id` |

Each URL serves the matching design-system mockup from `frontend/opd-design-system/` with a bootstrap script that injects real backend data via `window.__OPD_DATA__`.

## 5. End-to-end CLI demo

```bash
npm run demo:suman
```

Runs the full happy path:
1. Create appointment
2. Patient fills intake (5 steps)
3. Submit + AI extraction → `READY`
4. Doctor opens consult → `IN_CONSULT`
5. Doctor signs prescription → `PRESCRIBED`
6. Patient views portal + downloads PDF → `COMPLETED`

Prints the 8 canonical URLs at the end so you can click through.

## 6. Tests

```bash
npm run smoke        # all 84 tests (~40s)
npm run smoke:ipd    # IPD non-regression only
npm run smoke:opd    # OPD only
```

## 7. Architecture cheat sheet

```
frontend/opd-design-system/         ← UI source of truth (your mockups)
frontend/opd/hub.html                ← operator landing page
frontend/opd/health.html             ← diagnostic page
frontend/shared/opd-mockup-bridge.js ← reads window.__OPD_DATA__ → bridges to JSX consts
frontend/shared/opd-voice.js         ← streaming Deepgram + REST fallback STT client
frontend/shared/audio-capture.js     ← IndexedDB offline-first chunk storage

server/index.mjs                     ← serves mockups via sendMockup() with <base> tag injection
server/opd/router.mjs                ← /api/v1/opd/* router
server/opd/view-adapter.mjs          ← THE adapter — returns display-ready shapes
server/opd/state-machine.mjs         ← encounter lifecycle + Provenance
server/opd/diagnostic.mjs            ← /api/v1/opd/_health/* endpoints
server/shared/audio-routes.mjs       ← chunked + single-shot audio upload + transcribe
```

## 8. When things break

Open `/healther/opd/health`. Click "Run smoke tests". Click "Reset demo data". The diagnostic page tells you what's red and links to each failing URL.

Hardcoded path inside the bridge that the JSX consumes — `OPDBridge.pick('encounter.encounter.intake.allergies', fallback)` — corresponds to the shape returned by `GET /api/v1/opd/view/encounter/:id`. See `server/opd/view-adapter.mjs:shapeIntakeSections()` for the contract.
