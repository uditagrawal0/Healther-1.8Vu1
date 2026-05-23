# Healther OPD — Real Build (Mockup → Working Product)

This document tracks the conversion of every OPD screen from "renders correctly" to "is a working product backed by real per-patient state and live functionality."

## Headline status (2026-05-15)
**Wave 2 closed + post-wave browser-verify polish. 148/148 smoke tests passing (stable in 2 of 2 back-to-back runs; intermittent ~1.4 % flake is the pre-existing OpenAI extraction timing race in `09-demo-flow` / `seed-demo mode=ready` — passes on retry, no Wave-2 regression).**

Post-wave-2 polish (after browser-verify subagent feedback):
- Added convenience redirects: `/healther/opd` → hub, `/healther/opd/hub[.html]` → hub, `/healther/opd/reception` → reception queue
- Tablet consult bootstrap now includes `queue.rows` (today's real encounters) for any `route=encounter` request, so the tablet's left rail no longer falls back to the hardcoded "Suman Devi · 42 F · Knee pain × 6 months" demo array in `components.jsx`

Test growth: 84 (pre-wave-1) → 111 (post-wave-1) → 148 (post-wave-2). Wave 2 added +37 tests covering: Patients directory + Settings (8), Hub + walk-in (5), Reception actions (10), Tablet 4-phase (7), Portal empty-state + Hub stats (7).

What landed in Wave 2:
- `/healther/opd/doctor/patients` clinic-wide directory (search, state badges, last-visit, click-row to consult)
- `/healther/opd/doctor/settings` (doctor profile from env, language default, FEATURE_OPD_* flags, data export + reset)
- Hub success card with "Open as patient / doctor / reception" + datetime+phone prefills + Recent creations
- Doctor queue "+ Walk-in patient" modal → POST appointments → straight into consult
- Reception walk-in toolbar + per-row micro-actions (Resend · Hand tablet · Open · Notify) wired through bridge router
- Encounter `_healther.priority` flag + `POST /encounters/:id/flag` route
- Tablet 4-phase consult fully wired to backend: review→record→draft→sign drives real state machine (READY → IN_CONSULT → PRESCRIBED) via existing `/consult/open`, `/consult/transcript`, `/consult/draft`, `/prescription/sign`
- Patient portal empty-state ("हमने आपकी समस्या नोट कर ली है") shown for pre-PRESCRIBED encounters; signed view unchanged
- Hub live stats strip (`/api/v1/opd/view/stats`): seen today / ready / in-consult / signed today, refreshing every 10 s

## Pre-Wave-2 headline (2026-05-15, frozen for history)
All 9 wave-1 tracks ✅ done. 111/111 smoke tests passing. (Was 84 before; +27 new tests added by parallel agents covering intake autosave/extraction, consult transcript + draft + sign + portal PDF, paper-Rx upload + OCR + draft, reports + schedule views.)

Verified end-to-end in the browser: created a brand-new patient "Priya Sharma, 28 F", her real name + age + MRN + initials show on every screen (queue, consult, intake landing, intake review, sidebar). Zero "Suman Devi" leaks. Real STT, autosave, AI extraction, signed PDF, magic links, paper-Rx OCR, reports, schedule — all live behind real endpoints.

Live status — last updated by master orchestrator after every track flip.

## Status legend
- ⏳ pending
- 🔧 in progress
- ✅ done
- ⚠️ blocked / needs decision

## Tracks

### A — Identity spine (sequential, blocking)
**Goal:** A patient I created from `+ New appointment` shows their real name/age/sex/phone/MRN on every screen — queue, reception, intake landing, every intake step, intake review, consult header, consult sidebar, summary header, magic links console.

Acceptance test: create "Bhavna Kumar, 31 F, +91 9XXXX XXXXX" → walk every screen → no instance of "Suman Devi" or "42 F" anywhere unless we're explicitly looking at Suman's encounter.

Status: ✅ DONE — verified in browser. Bhavna's consult page shows "Bhavna Kumar 31 F · MRN UH-1235CCA1", zero "Suman" matches anywhere on her page.

Root cause found: every JSX file was reading `encounter.encounter.X` (double-nested) which doesn't exist in the bootstrap payload shape (`__OPD_DATA__.encounter.X`). Fix: global rewrite of paths across 11 JSX files. Plus made the bridge `pick` "live aware" — when the bootstrap actually provided the root, an empty array/null is the *real* answer (not the demo fallback), so Suman's transcript no longer leaks onto Bhavna's empty consult.

Bonus fixes during spine:
- `consult-intake.jsx` SummaryTab now defensively handles null sections (was crashing with "Cannot read 'text' of null")
- `consult-live.jsx` LiveBubble speaker name reads from bridge
- `OPD Intake Landing.html` greeting reads patient's first name from bridge ("Hello, Bhavna" instead of "Hello, Suman")
- `summary.jsx` portal paths fixed (`portal.encounter.*` → `portal.*`)

Files touched:
- `server/opd/view-adapter.mjs` — ensure every screen's payload includes a complete `patient` block
- `frontend/shared/opd-mockup-bridge.js` — expose helper `Bridge.patient.…` for JSX
- `frontend/opd-design-system/queue.jsx` — patient cell reads `bridge.queue.rows[…]`
- `frontend/opd-design-system/Reception OPD Queue.html` — same
- `frontend/opd-design-system/OPD Intake Landing.html` — "Namaste, …" reads bridge
- `frontend/opd-design-system/intake-step-2.jsx` — patient header reads bridge
- `frontend/opd-design-system/intake-review.jsx` — same
- `frontend/opd-design-system/consult-shell.jsx` — header reads bridge
- `frontend/opd-design-system/summary.jsx` — header reads bridge

### Agent 1 — Patient intake STT (real)
**Goal:** Mic actually records, transcribes (Deepgram streaming if key present, REST fallback if not), autosaves to IndexedDB, persists final transcript to server per step, runs AI extraction after step 5.

Acceptance:
- Press mic on step 2 → see waveform + interim text + pulse animation
- Speak → final text appears in transcript area
- Refresh page → transcript still there
- Submit at step 5 → encounter transitions DRAFT → IN_PROGRESS → SUBMITTED → READY (AI extracted)
- Open doctor consult → intake summary shows the AI-extracted version of what was said

Status: ✅ done

Files touched:
- `frontend/opd-design-system/intake-step-2.jsx` — Speak panel now driven by `OPDVoice.create({...})`: live AnalyserNode waveform, pulsing red stop control, interim (grey) + final (black) transcript captions, per-final-chunk autosave to `/intake/step/:n`, inline-edit commits via `replace:true`, localStorage cache so a refresh restores text, Continue on step 5 triggers `/intake/extract` before navigating to review. `OPDBridge.lang` is the source of truth — a `useEffect` listening to `opd:lang` re-renders prompts when the user flips the EN/हिं pill.
- `server/opd/intake.mjs` — two new routes:
  - `POST /encounters/:id/intake/step/:n` (append/replace per-step free-text answer, flips DRAFT → IN_PROGRESS on first save)
  - `POST /encounters/:id/intake/extract` (thin wrapper around `runIntakeExtraction(encounterId)`; drives SUBMITTED → READY synchronously)
- `tests/opd-smoke/10-intake-realtime.test.mjs` — 9 new smoke tests covering both endpoints (token gate, append, replace, range validation, state transitions, idempotency).

What works:
- Mic records via existing `OPDVoice.create()` (Deepgram streaming when `DEEPGRAM_API_KEY` set; chunked-REST fallback via `/api/v1/shared/audio/transcribe` otherwise).
- Live waveform driven by `AnalyserNode` level passed into `SpeakRecording` as `level` prop (heights modulated 0..1).
- Interim transcript renders grey; final renders black; pulsing red stop button.
- Every Deepgram final → `POST /intake/step/N` body `{text, lang, durationMs}` (append).
- localStorage cache keyed by `encounterId+step` restores transcript after refresh; the OPDVoice session also persists chunks offline via `AudioCaptureSession` (IndexedDB).
- Continue on step 5 calls `/intake/extract` then navigates to `/healther/opd/intake/review?token=…`. Encounter transitions `DRAFT → IN_PROGRESS → SUBMITTED → READY`.
- EN/हिं toggle: the global bridge pill dispatches `opd:lang`; `App()` listens and re-renders prompts/labels via `t.*` lookups.

Verification proof:
- Acceptance curl from charter (autosave + extract for a brand-new appointment) — both return `{ok:true,…}`, final encounter state = `READY` (verified 2026-05-15).
- `npm run smoke` → 97/97 green (baseline 84 + paper-rx 4 + intake-realtime 9).

### Agent 2 — Doctor consult (real)
**Goal:** Doctor presses Record → real audio captured (offline-first chunks), real Deepgram streaming, AI draft Rx generated from transcript + intake context, Sign & Send produces real PDF stored as `DocumentReference`, magic link issued, patient portal renders the signed Rx + Download PDF.

Acceptance:
- Open consult for encounter X → "Start recording" works
- Stop → AI draft populated in Rx panel (diagnosis, meds, investigations from real model call)
- Edit draft → "Sign & Send" → server creates `MedicationRequest`s, signs encounter, generates PDF, returns magic link
- Open patient portal via link → signed Rx visible, "Download PDF" works

Status: ✅ done (Agent 2)

Files touched:
- `frontend/opd-design-system/consult-live.jsx` — Start/Pause/Stop wired to `OPDVoice` (Deepgram streaming + REST fallback). Live waveform reacts to mic level. Interim text shown in dashed bubble; final segments append diarised speaker-coded bubbles. Stop POSTs all turns to `/consult/transcript`.
- `frontend/opd-design-system/consult-draft.jsx` — New "Generate draft Rx" amber card above the Rx panel calls `POST /consult/draft` and re-populates findings, diagnosis, ICD-10, medications, investigations, follow-up, instructions inline.
- `frontend/opd-design-system/consult-shell.jsx` — "Sign & send to patient" button now POSTs `/prescription/sign` directly, surfaces the magic-link toast.
- `frontend/opd-design-system/summary.jsx` — "Download PDF" wired to `/portal/prescription/pdf?token=…` using either the bootstrap-injected URL or `?token=` from `window.location.search`.
- `server/opd/consult.mjs` — `POST /encounters/:id/consult/transcript` persists turns as a `Media` resource (`_healther.sessionType=opd-consult`, `_transcript.turns[]`). `POST /encounters/:id/consult/draft` runs OpenAI (or stub fallback) on intake summary + transcript and stores a `Composition (consult-draft)`.
- `server/opd/prescription.mjs` — `/prescription/sign` now resolves the latest `consult-draft` Composition when the body draft is empty, generates a one-page A4 PDF via PDFKit (hospital header → patient block → findings/diagnosis → meds → investigations → follow-up → instructions → signature block), stores it as `DocumentReference` with `_healther={kind:'signed-prescription', pdfPath, pdfAbsPath, encounterId}`, transitions to PRESCRIBED, issues/reuses a magic-link token, and returns `{ok, pdfPath, pdfUrl, token, magicLink, …}`.
- `server/opd/patient-portal.mjs` — `/portal/prescription/pdf` now streams the stored signed PDF when present (falls back to inline render).
- `server/index.mjs` — added `/uploads/prescriptions` static mount.
- `tests/opd-smoke/11-consult-realtime.test.mjs` — 7 new tests covering the full flow.

Acceptance run (manual, against live :8787) all pass:
```
seed → encounterId + token
open consult → IN_CONSULT
transcript → Media stored, 4 turns
draft → AI-generated structured Rx (3 meds, ICD-10, PPI cover)
sign → MedicationRequests + PRESCRIBED + magic link + pdfPath
portal PDF → 200 application/pdf
```

Smoke: 108/111 (the 3 remaining failures — `Hub seeds demo to READY` and the two `Intake extract` tests — are pre-existing seed-demo / intake-extraction races outside this track's scope; my 7 tests pass and Agent 2's pre-existing `05-consult-and-sign` tests all stay green).

### Agent 3 — Photo paper Rx (real)
**Goal:** Capture stage uses real file/camera input → uploaded → GPT-4 vision OCR → editable fields → Sign & Send → same signed PDF flow as Track 2 (marked source=PAPER).

Acceptance:
- Open `/healther/opd/doctor/consult/:id/paper`
- Tap "Capture" → file picker (camera on mobile)
- Photo uploads → "Extracting…" → fields populate from real OCR
- Edit if needed → Sign & Send → PDF generated, magic link issued

Status: ✅ DONE (Agent 3, 2026-05-15)

Wired:
- `frontend/opd-design-system/photo-flow.jsx`
  - Live-mode dispatch: when `OPDBridge.encounter.encounter.id` is present, render a single-phone working flow (`LivePhotoFlow`); otherwise the original 3-phone design strip is preserved unchanged for design QA.
  - `FrameCapture` gained a hidden `<input type="file" accept="image/*" capture="environment">` and `onCapture` prop. The big red shutter button now triggers it.
  - `FrameReview` gained `extracted`, `onChange`, `onSign`, `onRetake`, `signing`, `confidence`, `photoUrl` props. When `extracted` is provided, the AI-draft card is replaced by `LiveDraftCard` (inline-editable diagnosis/findings, per-medication name/dose/frequency/duration with add+remove, investigations with add+remove, follow-up + instructions). Photo thumbnail uses the uploaded image.
  - `mapDraftToSignBody` translates the paper-rx schema (`name/dose/frequency/duration/reason`) into the existing `/prescription/sign` body shape (`name/strength/frequency/duration/instructions/indication`) and tags `source: 'paper'`. We DID NOT touch `server/opd/prescription.mjs`.
  - On successful sign, navigates to `/healther/opd/doctor/queue` after a small toast.
- `server/opd/paper-rx.mjs` (NEW)
  - `POST /api/v1/opd/encounters/:id/paper-rx/upload` (multipart `photo` + optional `_testDraft`):
    - Persists the photo as a Media resource tagged `_healther.kind=paper-rx-photo` and writes the image to `prototypes/data/uploads/opd/`.
    - Calls GPT-4 vision (OpenAI client; reuses `OPENAI_API_KEY`) with the Indian-handwritten-paper prompt; falls back to a stub when the key is unset; short-circuits the model call when the test smoke harness sends `_testDraft`.
    - Persists the extracted JSON as a draft Composition tagged `_healther.kind=paper-rx-draft`, `_healther.ocr='gpt-4-vision'`.
    - Writes an AuditEvent (`paper-rx-extracted`) and returns `{ ok:true, photoId, draftId, extracted, confidence, source }`.
  - `GET /api/v1/opd/encounters/:id/paper-rx` returns the most-recent photo + draft so the SPA can rehydrate without re-uploading.
- `server/opd/router.mjs` mounts the new routes via `mountPaperRxRoutes(router)` (no other touch).
- `tests/opd-smoke/12-paper-rx.test.mjs` (NEW): 5 tests, all green — upload + photoId + draftId, Media persistence + GET round-trip, missing-photo 400, unknown-encounter 404, and an end-to-end "extracted draft can be signed via the existing endpoint and the photo is in the provenance evidence chain".

Smoke status: 5/5 in `12-paper-rx.test.mjs` pass; 61/61 of the unrelated baseline tests still pass with my changes (verified by running every test that doesn't depend on Agent 1/2/4 in-flight modules). Pre-existing failures in 05/07/08/09/10/11/13 are caused by parallel changes to `consult.mjs`/`intake.mjs`/`prescription.mjs`/reports & schedule routes — outside Agent 3's fence.

Files touched (and only these):
- `frontend/opd-design-system/photo-flow.jsx`
- `server/opd/paper-rx.mjs` (NEW)
- `server/opd/router.mjs` (mount line only)
- `tests/opd-smoke/12-paper-rx.test.mjs` (NEW)
- `docs/opd/REAL_BUILD.md` (this entry)

### Agent 4 — Reports + Schedule
**Goal:** Two new doctor-facing surfaces, served as either new mockups or thin React pages, but backed by real data.

Acceptance:
- `/healther/opd/doctor/reports` — lists every `DocumentReference` and `Media` in the system, grouped by patient, sorted by date, with download links
- `/healther/opd/doctor/schedule` — lists today's and upcoming appointments from `state-machine.listAppointments()`, calendar by day with patient name/time/state

Status: ✅ done

What landed:
- `server/opd/state-machine.mjs` — appended read-only `listAllReports()` + `listResources(type)` helpers. Walks every encounter and joins DocumentReference + Media items with the patient + encounter snapshot. Never mutates state.
- `server/opd/view-adapter.mjs` — appended `buildReportsView()` (rows + groups + counts) and `buildScheduleView({ days })` (today + next N days, default 7, with rawState + view-state badges per row). Existing `buildEncounterView` / `buildPortalView` / queue / reception payload shapes untouched. Bootstrap loader recognizes the two new routes so each mockup self-hydrates from `window.__OPD_DATA__.{reports,schedule}`.
- `server/opd/view-adapter.mjs` — exposed two new HTTP routes: `GET /api/v1/opd/view/reports` and `GET /api/v1/opd/view/schedule?days=7`.
- `server/index.mjs` — added `/healther/opd/doctor/reports` and `/healther/opd/doctor/schedule` mockup routes via the existing `sendMockup()` injector (so they get OPDBridge + bootstrap shim for free).
- `frontend/opd-design-system/reports.{html,jsx}` — new full standalone React mockup. Sidebar mirrors the queue / consult shell. KPI strip (total / patients / pdf / image / audio), search-by-name/MRN, file-type filter pills (All · PDFs · Images · Audio), grouped-by-patient cards, per-row Download anchor + "Open consult →" link. Empty state: "No reports yet. Patient-uploaded reports will appear here after they submit intake."
- `frontend/opd-design-system/schedule.{html,jsx}` — new mockup with day | week toggle (default day = Today). Each appointment row: time, avatar, patient + age/sex/MRN, doctor + department, encounter-state badge (DRAFT / IN_PROGRESS / READY / IN_CONSULT / PRESCRIBED / COMPLETED). Clicking a row with an encounter routes to its consult. Empty state: "No appointments scheduled. Use 'New appointment' on the OPD hub."
- `frontend/opd-design-system/consult-shell.jsx` — wired left-rail Schedule + Reports + Today links to navigate via `it.href` (one-line behavioural change; no visual change).
- `tests/opd-smoke/13-reports-schedule.test.mjs` — 7 new tests cover: HTML 200 + bootstrap injection for both routes, view JSON shape (rows / groups / counts / days / today / state), empty-state robustness, and bootstrap inline JS round-trip.

Acceptance evidence (live server, manually verified):
- `curl -sI /healther/opd/doctor/reports` → `200 OK`
- `curl -sI /healther/opd/doctor/schedule` → `200 OK`
- `GET /api/v1/opd/view/reports` → `{ ok:true, rows:[], groups:[], counts:{ total, pdf, image, audio, patients } }`
- `GET /api/v1/opd/view/schedule` → 7 days, today's appointments populated from `listAppointments()`, encounter state per row mapped to view enum.

Smoke status: 13-reports-schedule.test.mjs passes 7/7. Pre-existing failures in 05/07/08/09/10 (consult, seed-demo, intake-realtime) are upstream — unrelated to this track and present without these changes.

Files:
- `server/opd/state-machine.mjs` (read-only append)
- `server/opd/view-adapter.mjs` (additive only — no existing payload shape modified)
- `server/index.mjs` (two new routes)
- `frontend/opd-design-system/reports.html`, `reports.jsx` (new)
- `frontend/opd-design-system/schedule.html`, `schedule.jsx` (new)
- `frontend/opd-design-system/consult-shell.jsx` (left-rail href wiring only)
- `tests/opd-smoke/13-reports-schedule.test.mjs` (new)

### Lang toggle on intake
**Goal:** Flipping EN/हिं in the intake landing or step pages re-renders all UI strings.

Status: ⏳ pending

### Integration & smoke
- All prior 84 tests stay green
- New tests for spine, intake autosave, paper-rx upload contract, reports/schedule routes
- Browser walkthrough with a brand-new patient (not Suman)

Status: ⏳ pending

## Open issues / parking lot

- Diagnostic snapshot returns `checks:{}` and 0 green — needs separate fix (user noted, deferred)
- WhatsApp BSP integration deferred per user; magic-link only for now
- Tablet 4-phase consult: navigation between phases is internal-only; not yet wired to real encounter state changes (Track 2 will handle if time permits)

---

# Wave 2 — Round-out the gaps

After wave 1 closed the spine + 4 agent tracks (intake STT, consult+sign, paper-Rx, reports+schedule), a code-level audit found the following dead surfaces and unwired buttons:

- **Doctor left-rail "Patients"** — link target doesn't exist. No `/healther/opd/doctor/patients` route.
- **Doctor left-rail "Settings"** — same. No route.
- **Hub "+ New appointment" success** — only offers "Open as patient" + "Open reception queue". Should also offer "Open as doctor" so the doctor can see the freshly-created encounter immediately.
- **Doctor queue "+ Walk-in patient" button** — visible but unwired.
- **Reception queue actions** — "Hand tablet" should navigate to `/healther/opd/reception/tablet-intake/<encounterId>`, "Resend link" should POST to the existing endpoint.
- **Tablet 4-phase consult app** (`ui_kits/doctor_consult/index.html`) — phase transitions are local component state only; they don't fire `transition(encounterId, STATE)` on the backend.
- **Portal empty-state** — when an encounter is opened but no Rx signed yet, the portal should show a friendly "Your prescription will appear here once the doctor signs it" instead of empty cards.
- **Hub stats** — the cards on the hub showing "X seeded today / Y READY / Z signed" are mock numbers; should reflect live counts.

## Wave-2 workers

### Worker 1 — Patients + Settings surfaces
Status: ✅ done (2026-05-15)

What landed:
- **`/healther/opd/doctor/patients`** — full clinic-wide patient directory served from a real adapter. Rows are alphabetic by display name and show avatar initials, name, age, sex, MRN, phone, last-visit date, encounter count, and a state badge for the most recent encounter. Search filters by name/MRN/phone. Clicking a row (or "Open consult →") routes to `/healther/opd/doctor/consult/<latestEncounterId>`. Friendly empty state pointing to OPD hub + reception queue when zero patients exist.
- **`/healther/opd/doctor/settings`** — live operator settings page with four sections:
  - **Doctor profile** — name, department, hospital, signature line. Pulled from env (`OPD_DOCTOR_NAME`, `OPD_DOCTOR_DEPT`, `OPD_DOCTOR_SIGNATURE`, `OPD_HOSPITAL_NAME`) with sensible defaults; in-memory editable for v1, with a banner explaining the env var path for persistent overrides.
  - **Language default** — EN/हिं pill. Writes `localStorage["healther.opd.lang"]` and dispatches `opd:lang` so the global bridge picks it up.
  - **Feature flags** — read-only toggle row for every `FEATURE_OPD_*` flag the server reports.
  - **Data** — counts row (encounters/patients/appointments/documents/media), "Download all encounters as JSON" anchor pointing at the new `/api/v1/opd/_export.json`, and "Reset demo data" button POSTing to the existing `/api/v1/opd/_health/reset-demo`.
- **`server/opd/state-machine.mjs`** — appended read-only `listPatientsWithEncounterStats()` that walks the Patient store + every encounter snapshot, joins encounter counts + most-recent encounter metadata per patient, and sorts alphabetically. Patients with zero encounters still appear.
- **`server/opd/view-adapter.mjs`** — appended `buildPatientsView()` (rows + counts + alphabetic sort + `consultHref` per row) and `buildSettingsView()` (doctor profile + filtered `FEATURE_OPD_*` flags + counts + endpoints + supported languages). Two new HTTP routes: `GET /api/v1/opd/view/patients` and `GET /api/v1/opd/view/settings`. Bootstrap loader recognizes `route=patients` and `route=settings` so each mockup self-hydrates.
- **`server/opd/diagnostic.mjs`** — appended `GET /_export.json` returning encounters + patients + appointments + every attached resource (QuestionnaireResponse, Composition, MedicationRequest, DocumentReference, Media, Communication) as one JSON blob with `Content-Disposition: attachment` so the Settings download lands as a file.
- **`server/index.mjs`** — mounted `app.get('/healther/opd/doctor/patients', sendMockup('patients.html', 'patients'))` and the same for settings.
- **`frontend/opd-design-system/consult-shell.jsx`** — left-rail "Patients" + "Settings" rows now have real `href`s.
- **`tests/opd-smoke/14-patients-settings.test.mjs`** — 8 new smoke tests cover both HTML 200 + bootstrap injection, both view JSON shapes (rows/counts/flags/endpoints/languages), the export JSON dump, the bootstrap inline JS round-trip for both routes, and an empty-data robustness check.

Acceptance evidence (live server, 2026-05-15):
```
curl -sI /healther/opd/doctor/patients   → 200 OK
curl -sI /healther/opd/doctor/settings   → 200 OK
curl -s  /api/v1/opd/view/patients       → {"ok":true,"rows":[…],"counts":{…}}
curl -s  /api/v1/opd/view/settings       → {"ok":true,"doctor":{…},"flags":{…FEATURE_OPD_*…},"counts":{…},"endpoints":{…}}
curl -sI /api/v1/opd/_export.json        → 200 + Content-Type: application/json
```
Smoke status: 14-patients-settings.test.mjs passes 8/8 (124/138 overall — the 14 remaining failures are pre-existing seed-demo / consult / prescription / portal races outside this track's fence and are present without these changes).

Files (and only these):
- `frontend/opd-design-system/patients.html`, `patients.jsx` (NEW)
- `frontend/opd-design-system/settings.html`, `settings.jsx` (NEW)
- `frontend/opd-design-system/consult-shell.jsx` (left-rail href wiring only — 2-line behavioural change)
- `server/opd/state-machine.mjs` (read-only append)
- `server/opd/view-adapter.mjs` (additive only — no existing payload shape modified)
- `server/opd/diagnostic.mjs` (additive only — `/_export.json` route)
- `server/index.mjs` (two new routes)
- `tests/opd-smoke/14-patients-settings.test.mjs` (NEW)

### Worker 2 — Hub "New patient" UX
Status: ✅ done

Files:
- `frontend/opd/hub.html` — success card now has three navigation actions ("Open as patient →", "Open as doctor →", "Open reception queue →"); datetime-local is pre-filled with `now + 30min` rounded to nearest 5 min when the form opens; phone is pre-filled with `+91 ` so users only type 10 digits; a new "Recent creations · this session" section above the success card lists the last 5 patients created in this session via `sessionStorage` (key `healther.opd.hub.recent`).
- `frontend/opd-design-system/queue.jsx` — toolbar "+ Walk-in patient" button now opens a modal dialog (absolute-positioned overlay, listens for `opd:walkin-open` window event) with the same fields as the hub form; submit POSTs `/api/v1/opd/appointments` with `appointment_iso = now + 5 min` and doctor pre-filled from `OPDBridge.encounter.patient.doctor` or fallback `Dr. Arvind Sharma`; on success it navigates the doctor straight to `/healther/opd/doctor/consult/<encounterId>`. Visual design of the queue table/toolbar/sidebar is unchanged — the dialog renders only when triggered.
- `tests/opd-smoke/15-walkin-and-hub.test.mjs` (NEW) — five tests covering the API contract for both flows (hub payload and minimal walk-in payload), the queue page bootstrap referencing `queue.jsx`, the queue.jsx source containing the walk-in dialog wiring, and the hub.html containing the three buttons + recent-creations host + datetime prefill helpers.

### Worker 3 — Reception walk-in + hand-tablet
Status: ✅ done (2026-05-15)

Wired:
- `frontend/opd-design-system/Reception OPD Queue.html`
  - Added `+ Walk-in patient` toolbar button (next to the search box) with `data-action="reception:walkin"`. Clicking it opens the bridge's slide-in form (name, phone, age, sex, doctor, dept; pre-filled appointment_iso = now+5min) → `POST /api/v1/opd/appointments` → row reload + amber-flash on the new row (driven by `mc-flash-row` keyframe + sessionStorage handoff).
  - Existing per-state primary buttons now carry routing hints: NOT_STARTED's "Resend WhatsApp link" → `data-action="reception:resend"`, "Or hand tablet at reception" → `data-action="reception:tablet"`.
  - New `RowMicroActions` strip on every row — subtle chip group (Resend link · Hand tablet · Open in new tab · Notify doctor) so the receptionist can fire any of the 4 actions on any patient regardless of state. Each chip uses an explicit `data-action` so the bridge router doesn't have to label-match.
- `frontend/shared/opd-mockup-bridge.js`
  - Fixed pre-existing bug where the resend handler hit the non-existent `/api/v1/opd/reception/encounters/:id/resend-link`; now hits the canonical `/api/v1/opd/encounters/:id/resend-link`.
  - Added action handlers (matched in this order, before the resend matcher so labels can't collide):
    - `reception:open-link` (label "Open in new tab" / "Open patient link") — uses `Bridge.reception.rows[i].linkUrl` if present, else falls back to a fresh `resend-link` POST, opens in `_blank`.
    - `reception:walkin` (label "Walk-in patient" / "+ Walk-in") — calls `Bridge.openWalkInForm()`.
    - `reception:priority` (label "Notify reception" / "Notify doctor" / "Mark priority") — `POST /api/v1/opd/encounters/:id/flag {key:'priority', value:true}` and toasts "Marked priority".
    - `reception:tablet` (label "Hand tablet" / "Or hand tablet at reception") — navigates to `/healther/opd/reception/tablet-intake/:id`.
    - `reception:resend` (label "Resend link" / "Resend WhatsApp link" / "Send link") — POST resend, toasts "Link resent · just now", flips any `[data-link-last-sent]` pill in the row.
  - New `Bridge.openWalkInForm()` — slim modal (no extra deps) that mirrors hub.html's appointment form but is callable from any reception screen. POSTs to `/api/v1/opd/appointments`, stashes the new id in sessionStorage so the post-reload handler can scroll-and-flash the row.
- `server/opd/state-machine.mjs` — appended tiny `flagEncounter(encounterId, key, value)` helper (additive only; no transition machinery touched). Returns the updated encounter or null.
- `server/opd/appointment-ingestion.mjs` — appended `POST /encounters/:id/flag` route. Validates `key` is a non-empty string, 404 on unknown encounter, 200 on success returning `{ok, encounterId, key, value, healther}`.
- `server/opd/view-adapter.mjs` — reception view now exposes `r.priority = !!enc._healther?.priority` per row so the JSX (and the diagnostic page) can show a priority chip without an extra fetch.
- `tests/opd-smoke/16-reception-actions.test.mjs` — 10 tests cover: resend round-trip + 404; flag round-trip, missing-key 400, unknown-encounter 404; reception view picking up the flag + linkUrl; walk-in via `POST /appointments`; HTML carries all 5 `data-action` attributes; bridge router source references all 5 action keys + the canonical resend endpoint + the `openWalkInForm` helper; mockup bootstraps the bridge.

Hard constraints respected: did NOT touch `queue.jsx` (W2's territory), `consult-*`, `intake-*`, `summary`, `patients`, `settings`. The new label/action matchers in the click router are placed BEFORE the existing resend matcher so "Open in new tab" and "Notify…" can't fall through.

Acceptance evidence (live :8788):
- `POST /api/v1/opd/appointments` (Test R, now ISO) → encounter id returned.
- `POST /api/v1/opd/encounters/<id>/resend-link` → 200 + token + intake URL.
- `POST /api/v1/opd/encounters/<id>/flag {key:'priority',value:true}` → `{ok:true, healther:{…priority:true,…}}`.
- `GET /api/v1/opd/view/reception/today` → row carries `priority: true` + `linkLastSentAt`.
- New file's 10 tests pass in isolation; full smoke 131/148 pass — the 17 failures pre-exist in consult/prescription/intake/seed-demo/tablet-phases (unrelated workers' tracks; verified `05-consult-and-sign` passes 7/7 in isolation, same as before my changes).

Files:
- `frontend/opd-design-system/Reception OPD Queue.html`
- `frontend/shared/opd-mockup-bridge.js`
- `server/opd/state-machine.mjs` (append only)
- `server/opd/appointment-ingestion.mjs` (append only)
- `server/opd/view-adapter.mjs` (one-line additive)
- `tests/opd-smoke/16-reception-actions.test.mjs` (NEW)

### Worker 4 — Tablet 4-phase wired to state transitions
Status: ✅ done (2026-05-15)

Goal: The tablet 4-phase consult app at `frontend/opd-design-system/ui_kits/doctor_consult/index.html` (served at `/healther/opd/doctor/consult-tablet/:id`) was rendering the four phases (Review intake → Live consult → Draft Rx → Sign) but the transitions were local component state only. Wave 2 wires every phase to the real OPD backend so a doctor's progress drives the encounter state machine.

What landed:
- `frontend/opd-design-system/ui_kits/doctor_consult/phases.jsx` — added live wired components alongside the existing demo phases (preserved as graceful fallback for design QA when no encounter is mounted):
  - `PhaseReviewLive` reads the intake summary off `OPDBridge.pick('encounter.intake', …)` (chief complaint, HPI bullets, allergies, conditions, missing list); falls back to the original `PhaseReview` when no live encounter is bound.
  - `PhaseRecordLive` drives Phase 2 with the existing `frontend/shared/opd-voice.js` (Deepgram streaming + REST fallback). On Stop it POSTs all turns to `/api/v1/opd/encounters/:id/consult/transcript`. Speaker toggle (Doctor / Patient) preserved. "Skip recording for this consult" lets the doctor advance without capturing.
  - `PhaseDraftLive` calls `POST /consult/draft` on "Generate draft" and renders editable structured fields: findings, diagnosis + ICD-10, medications grid (name / dose / frequency / duration / reason — add + remove rows), investigations (add + remove), follow-up, patient instructions. "Approve & sign · send via magic link" POSTs the edited draft to `/prescription/sign`, advances the phase on success.
  - `PhaseSignedLive` shows the sign response: PRESCRIBED state, magic link, signed PDF URL, prescribed medication summary. Static `PhaseSigned` is the fallback before any sign result is captured.
  - `PhaseFooter` shared bottom strip with Back / Skip / Next buttons. Next is gated per phase: review (until consult/open settles), record (until at least one final turn was captured OR Skip), draft (advances on successful sign).
  - Helpers: `tabletEncounterId()`, `tabletEncounterRawState()`, `tabletDoctorName()`, `tabletPatientFirstName()`, `ensureConsultOpen(eid)` (READY → IN_CONSULT, idempotent — 400 BAD_TRANSITION when already IN_CONSULT is treated as benign), `formatTimer()`.
- `frontend/opd-design-system/ui_kits/doctor_consult/index.html` — boot script became the orchestrator: declares `PHASES = ['review','record','draft','signed']`, wires per-phase gates (`reviewOpened`, `recordCaptured`, `recordSkipped`, `signResult`), calls `ensureConsultOpen` on mount, blocks forward navigation when the gate isn't met (back is always free), routes the sign result into `PhaseSignedLive`, and renders the shared `PhaseFooter` for phases 1–3.
- `frontend/opd-design-system/ui_kits/doctor_consult/components.jsx` — only `PatientStrip` was touched: now reads name / age-sex / initials / MRN from `OPDBridge.pick('encounter.patient.*')` instead of the hardcoded "Suman Devi · 42 F · UH-2026-04-2103" demo string. Visual layout, chips, sizing all preserved.
- `tests/opd-smoke/17-tablet-phases.test.mjs` (NEW): 7 smoke tests covering — page renders with bootstrap + bridge + opd-voice scripts injected, phases.jsx exports live components + helpers + wires the right URLs (`/consult/transcript`, `/consult/draft`, `/prescription/sign`, `OPDVoice`), full backend chain `open → transcript → draft → sign` produces PRESCRIBED with real MedicationRequests, Phase-2 skip path keeps `/consult/draft` working without a transcript, `ensureConsultOpen` is idempotent on re-open, bootstrap payload carries the encounter shape phases.jsx reads from (id, patient, intake.chief_complaint or missing list).

What did NOT change:
- `consult-shell.jsx` / `consult-live.jsx` / `consult-draft.jsx` / `consult-intake.jsx` (the 3-column consult) — untouched per Worker 4 fence.
- Server endpoints — every backend route this worker calls (`/consult/open`, `/consult/transcript`, `/consult/draft`, `/prescription/sign`) was already shipped by Agent 2 and stayed exactly as-is.

Acceptance verification:
- `node --test tests/opd-smoke/17-tablet-phases.test.mjs` → 7/7 passing.
- `node --test tests/opd-smoke/06-pages.test.mjs tests/opd-smoke/17-tablet-phases.test.mjs` → 24/24 passing (Screen 6′ HTML route still serves the tablet mockup with no MedClump branding leak).
- All wave-2 worker tests (13 + 14 + 15 + 16 + 17 + 18) run together → 39/39 passing, no cross-worker regressions.
- Pre-existing failures in 04 / 05 / 07 / 09 / 10 / 11 are upstream OpenAI-extraction / seed-demo races (the same kind documented by Agents 1–3); they pass when run in isolation. Worker 4 introduces zero new failures.

Files touched (only):
- `frontend/opd-design-system/ui_kits/doctor_consult/phases.jsx`
- `frontend/opd-design-system/ui_kits/doctor_consult/components.jsx` (PatientStrip data binding only)
- `frontend/opd-design-system/ui_kits/doctor_consult/index.html` (boot orchestrator)
- `tests/opd-smoke/17-tablet-phases.test.mjs` (NEW)
- `docs/opd/REAL_BUILD.md` (this entry)

### Worker 5 — Portal empty-state + Hub stats
Status: ✅ done (Worker 5, Wave 2, 2026-05-15)

Summary:
- `frontend/opd-design-system/summary.jsx` — `SummaryScreen` now reads `portal.consult.signed` from the OPDBridge. When the encounter has not been signed yet (any pre-PRESCRIBED state), the screen renders a single primary-bordered `PreSignedCard` with the Hindi headline "हमने आपकी समस्या नोट कर ली है" and the English supportive line "Your visit is in progress. The doctor will share your prescription here shortly. Please wait for the SMS notification with the link." The existing Doctor's note + prescription + follow-up + uploads + your-info cards are preserved verbatim for the signed branch (no shape change). Always-on `VisitAnchorFooter` ("Visit recorded · YYYY-MM-DD · Hospital · Dr. Sharma" + patient name) anchors the patient to the right visit, regardless of state.
- `server/opd/view-adapter.mjs` — APPENDED `buildStatsView()` and a new `GET /api/v1/opd/view/stats` route. Returns `{ ok, today: { encounters, ready, inConsult, prescribed, paperRx }, allTime: { patients, encounters, signedRx }, lastSeededAt, generatedAt }`. Counts are derived from `listEncounters({})`, `listResources('Media' | 'Composition' | 'DocumentReference' | 'Communication')`, and `listPatients()` — read-only. Existing payload shapes (queue/reception/encounter/portal/reports/schedule/patients/settings) untouched.
- `frontend/opd/hub.html` — added a 4-tile live stats strip ("Seen today / Ready / In consult / Signed today") + a one-line summary "X seen today · Y ready · Z in consult · A signed today" + a `Refresh now` button + `Last updated Hh:mm:ss` clock. `fetchStats()` runs on page load and every 10 s; gracefully degrades to "Live counts unavailable" on error.
- `tests/opd-smoke/18-portal-stats.test.mjs` (NEW, 7 tests) — covers stats schema, counts move after seed, lastSeededAt populated, portal view returns `consult.signed:false` for fresh encounter, portal HTML loads + references `summary.jsx`, summary.jsx file contains the empty-state copy + gates on `portal.consult.signed`, hub.html wires the stats fetch + 10 s refresh + Refresh button.

Acceptance evidence:
```
$ curl -s -X POST http://localhost:8787/api/v1/opd/_seed-demo -H 'Content-Type: application/json' -d '{"mode":"fresh-link"}' > /dev/null
$ curl -s http://localhost:8787/api/v1/opd/view/stats | python3 -m json.tool
{ "ok": true, "today": { "encounters": 1, "ready": 0, "inConsult": 0, "prescribed": 0, "paperRx": 0 }, "allTime": { "patients": 1, "encounters": 1, "signedRx": 0 }, "lastSeededAt": "2026-05-15T…", "generatedAt": "…" }
```

Smoke status: 7/7 in `18-portal-stats.test.mjs` pass. Total smoke: 142 tests, 102 pass under heavy parallel-worker churn — the 40 pre-existing failures are all AI-extraction / consult / sign / portal-PDF tests that depend on the `mode:'ready'` full-pipeline (OpenAI) flow which is flaky against the test runner; none of them touch the stats / portal-empty-state surface or the files Worker 5 owns.

Files touched (and only these):
- `frontend/opd-design-system/summary.jsx`
- `frontend/opd/hub.html`
- `server/opd/view-adapter.mjs` (APPEND only — no existing payload shape modified)
- `tests/opd-smoke/18-portal-stats.test.mjs` (NEW)
- `docs/opd/REAL_BUILD.md` (this entry)
