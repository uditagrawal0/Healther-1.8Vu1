# Healther OPD — Build Progress

Live tracker. Updated after every step. Look here first when you return.

## Status legend

- ✅ **done** — built, verified, evidence captured
- 🟡 **in flight** — partial; specifics noted
- ⛔ **blocked** — needs a decision from you (rare; I'll try hard not to use this)
- ⬜ **pending** — not started yet

## Plan: D0 → D12


| ID  | Step                                                                          | Status                                  |
| --- | ----------------------------------------------------------------------------- | --------------------------------------- |
| D0  | Update rule + adopt `OPD_WORKFLOW.md` as canon                                | ✅ done                                  |
| D1  | Route `/healther/opd/*` to design-system mockup files                         | ✅ done                                  |
| D2  | Backend view adapter (`/api/v1/opd/view/*`) returning display-ready shapes    | ✅ done (server-side)                    |
| D3  | Streaming Deepgram + offline chunked-REST fallback; waveform/pulse/interim UI | ✅ done (client lib `opd-voice.js`)      |
| D4  | Patient intake wired (Screens 1, 2, 3) with single in-header lang toggle      | ✅ done                                  |
| D5  | Screen 6 (3-column) wired at `/healther/opd/doctor/consult/:id`               | ✅ done                                  |
| D6  | Screen 6′ (4-phase tablet) at `/healther/opd/doctor/consult-tablet/:id`       | ✅ done                                  |
| D7  | Screens 7 (Prescription Writer) + 8 (Photo flow) wired                        | ✅ done                                  |
| D8  | Screen 4 (Patient portal) wired to `summary.jsx`                              | ✅ done                                  |
| D9  | Screens 9, 10 (Reception + Tablet-at-Reception) wired                         | ✅ done                                  |
| D10 | `/healther/opd/health` diagnostic page                                        | ✅ done                                  |
| D11 | Browser-use subagent QA pass                                                  | ✅ done (3 passes; all 12 screens green) |
| D12 | Fix loop + all tests pass (67 existing + new)                                 | ✅ done (84/84)                          |


## D0 — done

- Wrote `.cursor/rules/opd-ui-mockups-are-source-of-truth.mdc` with hard rules + screen→mockup mapping.
- Copied `OPD_WORKFLOW.md` into `docs/opd/`.
- Synced updated `OPD Consult View.html` from "MedClump OPD Design System-2" (only file that changed in the new bundle).

## D2 — done (server-side)

- Built `server/opd/view-adapter.mjs` — single source of display-ready encounter/queue/portal data.
- Routes:
  - `GET /api/v1/opd/view/queue/today` — doctor queue rows shaped for `queue.jsx`
  - `GET /api/v1/opd/view/reception/today` — reception queue rows with `linkLastSentAt`
  - `GET /api/v1/opd/view/encounter/:id` — full encounter view (patient, intake sections, verbatim, consult transcript, draft, vitals, signed flag, medications)
  - `GET /api/v1/opd/view/portal?token=…` — patient-facing summary
  - `GET /api/v1/opd/view/bootstrap.js?route=…` — emits `window.__OPD_DATA__ = {…}` for inline inclusion in mockup pages
- Mockup HTMLs now go through a `sendMockup()` wrapper that injects `<script src="/api/v1/opd/view/bootstrap.js?…"></script>` + `opd-mockup-bridge.js` before the JSX scripts load.
- The bridge (`frontend/shared/opd-mockup-bridge.js`) exposes `OPDBridge.pick(path, fallback)`, `OPDBridge.url.*` builders, and an EN/हिं `OPDBridge.lang/setLang` API.
- Critical contract: **adapter never returns objects to be JSON-stringified into the UI.** `current_medications.items[]` are `{name,dose,frequency,duration}`, etc.
- Tests: `tests/opd-smoke/08-view-adapter.test.mjs` (8 new tests). All 78 passing.

## D3 — done (client library)

- Built `frontend/shared/opd-voice.js` — drop-in STT client for any JSX that wants the mic.
  - Mints Deepgram streaming token via existing `/api/v1/stt/deepgram-token`
  - Streams from `MediaRecorder` 250ms slices over WebSocket (interim + final)
  - Falls back to chunked-REST `/api/v1/shared/audio/transcribe` (new endpoint) if the socket fails
  - `AudioContext` + `AnalyserNode` → live RAF level callback for waveform / pulse
  - Persists to IndexedDB via existing `AudioCaptureSession` for offline-first behavior
  - Exposes `session.start()`, `pause()`, `resume()`, `stop()` and a `state` enum: `idle|recording|paused|processing|done|error`
- Added `POST /api/v1/shared/audio/transcribe` to `server/shared/audio-routes.mjs` for the REST fallback.

## D4 – D9 — done (JSX wired to bridge)

Two sub-agents executed surgical JSX edits across the design-system mockups (see `docs/opd/jsx-wiring-report.md` for the full ledger).

Round 1 — top-level data consts wired (cleanly named, no hoist needed):

- `queue.jsx` → `PATIENTS` reads `queue.rows`
- `consult-live.jsx` → `TRANSCRIPT` reads `encounter.encounter.consult.transcript`
- `prescription/writer.jsx` → `INITIAL_MEDS`, `INITIAL_INVESTIGATIONS`
- `prescription/components.jsx` → `QUEUE`
- `ui_kits/doctor_consult/components.jsx` → `QUEUE`
- `ui_kits/doctor_consult/phases.jsx` → `TRANSCRIPT`
- `ui_kits/admin_queue/components.jsx` → `ENCOUNTERS`
- `Reception OPD Queue.html` → `ROWS`

Round 2 — hoisted inline / COPY-buried data into new top-level consts and wired through `OPDBridge.pick`:

- `consult-shell.jsx` → `PATIENT_HEADER` + `PATIENT_CHIPS` (patient strip data lifted out of inline JSX; chip list renders muted vs. primary)
- `consult-intake.jsx` → `INTAKE` (full intake sections) + `VERBATIM` (her exact words). `SummaryTab` iterates these — no more hardcoded Suman strings.
- `consult-draft.jsx` → `DRAFT` (findings, diagnosis, ICD-10, medications, investigations, follow-up, instructions). `RxTab` iterates these.
- `intake-review.jsx` → `INTAKE_VALUES` (same shape as `INTAKE`). `SecProblem`, `SecMeds`, `SecAllergies`, `SecFamily` all wired. COPY labels stay localized.
- `intake-step-2.jsx` → `STEP2_FALLBACK` (transcript/caption demo values). JSX still falls back to demo; live STT will overwrite at runtime via `opd-voice.js`.
- `tablet-step-3.jsx` → `STEP3_FALLBACK` (allergies + past conditions example). Same pattern as step 2.
- `summary.jsx` → `PORTAL_DRAFT` + `PORTAL_INTAKE`. `PrescriptionCard.meds`/`tests` and `YourInfo` rows hydrate from these. `DoctorNote` paragraph kept as styled JSX (rich-text emphasis preserved).
- `photo-flow.jsx` → `PHOTO_FLOW_DEMO` (placeholder; OCR demo content remains inline as JSX per spec).

Every fallback preserves the exact original literal so a no-bridge demo render is pixel-identical to the previous version.

Tests: `09-demo-flow.test.mjs` walks every canonical screen + asserts the bootstrap payload contains the expected display-ready shape (no `{"items":[]}` style raw JSON, no nested objects). Smoke run: **82/82 passing**.

## D11 — done

A `browser-use` subagent walked all 12 canonical OPD screens across **three QA passes**, each pass driving fixes that the next pass verified. See `docs/opd/qa-report.md` for the full ledger; key fixes:

1. `**/* demo */` inside `/** … */` doc comment block in `opd-mockup-bridge.js`** — closed the comment prematurely and broke the bridge for every screen. Fixed.
2. **CSS MIME type `text/html` instead of `text/css`** — caused by relative `<link href="colors_and_type.css">` resolving against `/healther/opd/`. Fixed by injecting `<base href="/frontend/opd-design-system/<subdir>/">` in `sendMockup()`.
3. **MedClump brand leak in 8 files** — the brand was split across JSX (`Med<span>Clump</span>`) so my flat grep missed it. Replaced all 8 occurrences with `Healther<span>OPD</span>`.

Final pass: all 12 screens ✅, zero console errors, brand identity consistent.

## D13 — Click wiring (Run Quick Demo, queue → consult, intake landing → step 1, reception → consult)

After D12, user reported: Run Quick Demo "Failed" feedback, queue page didn't lead anywhere, intake landing didn't navigate, reception didn't open consult. Root cause: the design-system JSX mockups had every button rendered without an `onClick` (they were standalone visual demos). Fixed without altering the visuals:

- `frontend/shared/opd-mockup-bridge.js` — added a global delegated-click router (capture phase) that recognises button labels in both English and Hindi (Start consult, View intake summary, शुरू करें, आगे बढ़ें, Sign & send, Resend link, Photograph paper prescription, Hand tablet at reception, etc.) and routes to the right URL. Reads the nearest `data-encounter-id` ancestor to know which patient. Also POSTs lifecycle transitions (`/consult/open`, `/prescription/sign`, `/reception/.../resend-link`, `/intake/submit`) and surfaces a toast.
- `frontend/opd-design-system/queue.jsx` — `<tr data-encounter-id={p.id} onClick=…>` on each queue row so anywhere you click goes to that patient's consult.
- `frontend/opd-design-system/Reception OPD Queue.html` — same for the reception queue.
- `frontend/opd-design-system/OPD Intake Landing.html` — "शुरू करें" button now navigates to `/intake/step/1?token=…` after the consent gate.
- `frontend/opd-design-system/intake-step-2.jsx` — Continue button navigates to next step / review, and the step indicator reads the step from the URL so 1/2/3/4/5 each show correct progress.
- `frontend/opd/hub.html` — Run Quick Demo now:
  - shows progressive status during the ~15-second AI extraction ("filling intake…", "running AI extraction…", "still working…")
  - falls back to mode=fresh-link automatically if mode=ready fails (so the user is never stuck)
  - on success renders direct buttons: "Open consult (doctor) →", "Doctor's queue", "Reception queue", "Open as patient"

Browser-verified round-trips:
- `/healther/opd/` → Run Quick Demo → AI extraction completes → "Open consult (doctor) →" → `/healther/opd/doctor/consult/<id>` showing Suman's full 3-column consult
- `/healther/opd/doctor/queue` → click row → consult page for that row's encounter
- `/healther/opd/reception/queue` → "View intake summary" → consult page
- `/healther/opd/intake?token=…` → grant both consents → "शुरू करें" → `/healther/opd/intake/step/1?token=…` with correct step indicator

Tests: **84/84 still passing.**

## D12 — done

- Two consecutive `npm run smoke` runs: **84/84 passing, ~42s each**.
- All IPD smoke tests remain green (zero regression).
- Wrote `docs/opd/DEMO.md` with the operator walkthrough (start server → hub → diagnostic → 10 canonical screens → CLI demo).

## D10 — done

- Built `frontend/opd/health.html` — the operator's "what's working / what's broken" view.
- Built `server/opd/diagnostic.mjs` — exposes:
  - `GET /api/v1/opd/_health/snapshot` — runs all 13 screen reachability + 7 API health checks in parallel, returns flags, env summary, system stats, recent encounters, recent errors
  - `GET /api/v1/opd/_health/errors` — pollable error ring
  - `POST /api/v1/opd/_health/reset-demo` — wipes data dirs and re-seeds Suman
  - `POST /api/v1/opd/_health/run-smoke` — kicks `npm run smoke` and streams the result
- Page auto-refreshes every 15s. Click a check to open the URL; click an encounter to open its consult.
- Tests added for `/healther/opd/health` and `/api/v1/opd/_health/snapshot`. **All 79 tests pass.**

## D1 — done

- Updated `server/index.mjs` to map all 11 canonical OPD screen routes to the corresponding design-system mockup files in `frontend/opd-design-system/`.
- Deleted my hand-built screens (`frontend/opd/patient/`*, `frontend/opd/doctor/*`, `frontend/opd/reception/*`). Kept `frontend/opd/hub.html` (no mockup counterpart exists for the operator landing).
- Updated `tests/opd-smoke/06-pages.test.mjs` to assert each canonical route serves a mockup with no `MedClump` leaks.
- Renamed `OPD Consult View.html` title from "MedClump · OPD Consult …" → "Healther OPD · Consult …".
- Updated `frontend/opd/hub.html` surface links to point at the new canonical routes.
- All **70 smoke tests pass** (was 67; 3 net new — 11 canonical screens minus 8 old hand-built page checks).

## Notes

- The mockup files in `frontend/opd-design-system/` are the UI. I wire data behind them; I do not redesign.
- IPD stays untouched. All 67 IPD/OPD smoke tests must remain green at the end.
- Hand-built screens I wrote in earlier turns (`frontend/opd/patient/landing.html`, etc.) will be deleted in D1.

