# Healther OPD — Feature PRDs

> Cursor-feedable PRDs, one per feature. Each can be pasted as a standalone feature spec into Cursor's chat for scaffolding. Reference the IPD codebase patterns and the docs in this folder.

---

## PRD 1 — OPD Encounter State Machine

**Feature:** Backend state machine for OPD encounters.

**Why:** Locked state transitions are the audit-trail backbone of OPD. Every transition produces a `Provenance` resource. Every state knows what's allowed next.

**Inputs:**
- `Patient` resource (existing or created)
- `Appointment` resource (from hospital booking system or manually created)
- `Practitioner` (doctor) reference

**Outputs:**
- `Encounter` resource in correct state
- `Provenance` resources on every transition
- `AuditEvent` resources on every AI action

**Requirements:**
1. New module `server/opd/state-machine.mjs` exporting:
   - `createEncounter(patientId, appointmentId)` → returns encounter in DRAFT
   - `transition(encounterId, toState, actor, context)` → validates allowed transitions, writes Provenance, returns updated encounter
   - `currentState(encounterId)` → reads Encounter.status + custom extension
2. Custom extension `opd-state` on Encounter resource to hold fine-grained state (since `Encounter.status` only has 4 values).
3. State validation: throw if transition not in the allowed table.
4. Idempotency: re-calling a transition that's already happened returns current state, not error.
5. Recovery: on app crash mid-transition, the next read reconciles using the latest Provenance.

**Allowed transitions:** see `OPD_STATE_MACHINE.md`.

**API endpoints:**
- `POST /api/v1/opd/encounters` — create in DRAFT
- `GET /api/v1/opd/encounters/:id` — read with state
- `POST /api/v1/opd/encounters/:id/state/:target` — explicit transition
- `GET /api/v1/opd/encounters/:id/history` — Provenance chain

**Tests:**
- Each allowed transition produces correct Provenance
- Disallowed transitions throw with clear error
- Idempotency: same transition twice = single Provenance
- Audit: every state read is logged as AuditEvent

**Dependencies:**
- Medplum client (existing)
- AuditEvent + Provenance helpers (existing in IPD code)

---

## PRD 2 — WhatsApp Integration (Outbound)

**Feature:** Send WhatsApp messages to patients for intake link, reminders, and visit summary delivery.

**Why:** WhatsApp is the patient's primary communication channel. Reliable, templated, opt-in messaging is the unlock.

**Provider:** Gupshup or AiSensy (final choice TBD — implement adapter pattern so we can swap).

**Templates (must be pre-approved in Meta BSP dashboard):**
1. `intake_invitation` — initial link delivery
2. `intake_reminder_12h` — 12h before appointment
3. `intake_reminder_2h` — 2h before appointment
4. `visit_summary` — post-consult summary link

**Module:** `server/opd/whatsapp-outbound.mjs`

**API:**
- `sendIntakeInvitation(patient, appointment, magicLink)` → sends template 1
- `sendReminder(patient, appointment, magicLink, type)` → sends template 2 or 3
- `sendVisitSummary(patient, visitLink)` → sends template 4

**Implementation:**
- Adapter pattern with `WhatsAppProvider` interface
- Concrete adapters: `GupshupProvider`, `AiSensyProvider`, `MetaCloudProvider`
- Env var `WHATSAPP_PROVIDER` selects the active adapter
- Each send writes a `Communication` FHIR resource with status `completed` (or `entered-in-error` on failure)

**Retry logic:**
- 3 retries with exponential backoff
- After 3 failures, mark Communication as `entered-in-error`, log to error monitoring
- Surface to reception queue as "WhatsApp delivery failed — resend?"

**Compliance:**
- Patient `Consent.category = whatsapp-communication` must exist and be active before any send
- Opt-out keyword detection (STOP, बंद करो) → mark consent inactive, log

**Tests:**
- Mock provider returns success → Communication resource written
- Mock provider fails 3 times → entered-in-error written, error logged
- No consent → throws ConsentRequiredError

---

## PRD 3 — WhatsApp Integration (Inbound Webhook)

**Feature:** Receive incoming WhatsApp messages and events from the BSP.

**Why:** Patients may reply to messages, opt out, send media. We need to handle these.

**Module:** `server/opd/whatsapp-webhook.mjs`

**Endpoint:** `POST /api/v1/opd/whatsapp/webhook`

**Auth:** webhook signature verification per BSP spec.

**Handled events:**
1. `message_received` — patient sent a message (text, voice note, image)
2. `message_status` — delivery/read status update
3. `opt_in` — patient confirmed opt-in
4. `opt_out` — patient said STOP

**Logic:**
- For text messages: log to `Communication` resource, no automated response in v1 (route to reception view for manual handling)
- For voice notes from patient: rare case, but treat as "patient is trying to reach us"; log + flag for reception
- For images: same as voice notes
- For opt-out: mark Consent inactive, halt all outbound to this patient
- For status updates: update existing Communication.status

**Tests:**
- Signature verification rejects unsigned payloads
- Each event type writes correct FHIR resource
- Opt-out halts subsequent outbound sends

---

## PRD 4 — Patient Intake Form Backend

**Feature:** Backend APIs for the patient intake form (5-step guided intake).

**Module:** `server/opd/intake.mjs`

**FHIR resource:** `QuestionnaireResponse` linked to the Encounter.

**Form structure:**
1. Step 1 — Chief complaint
2. Step 2 — History of present illness (when, where, how, what makes it better/worse)
3. Step 3 — Allergies + past medical conditions
4. Step 4 — Current medications + family history
5. Step 5 — Lifestyle (smoking, alcohol, exercise, diet)

Each step is **optional** (any subset can be submitted). Empty fields are valid.

**API:**
- `GET /api/v1/opd/encounters/:id/intake` — current state of intake
- `PATCH /api/v1/opd/encounters/:id/intake` — partial update (auto-saves)
- `POST /api/v1/opd/encounters/:id/intake/submit` — finalizes, triggers AI extraction, transitions to SUBMITTED
- `POST /api/v1/opd/encounters/:id/intake/reopen` — patient wants to add more, only allowed while state is SUBMITTED or READY (not IN_CONSULT or later)

**Validation:**
- No required fields — partial intake is valid
- Free-text fields max 5000 chars each
- Audio references via `Media` resource IDs (audio is uploaded separately via shared audio capture module)

**AI extraction trigger:**
- On submit, enqueue extraction job:
  1. Send text fields + audio transcripts to GPT for structured extraction
  2. Output: structured `Composition` with sections matching the 5 steps
  3. AI annotates each section with confidence + "what we have / what we're missing"
  4. Composition saved with status `preliminary` (AI draft state)
  5. Transition Encounter to READY

**Tests:**
- Submit with all fields → Composition created with 5 sections
- Submit with only chief complaint → Composition created with 4 "missing" sections + 1 filled
- Submit with audio refs → audio fetched, transcribed, included in extraction input
- Re-submission after edits → new Composition version, prior version preserved

---

## PRD 5 — Offline-First Audio Capture (Shared Module)

**Feature:** Shared client-side audio capture with offline survival. Used by both IPD bedside and OPD intake/consult.

**Why:** No recording must be lost due to network conditions. Full spec in `OPD_OFFLINE_SPEC.md`.

**Module:** `frontend/shared/audio-capture.js`

**Public API:**
```js
const session = new AudioCaptureSession({
  sessionId: 'uuid',
  encounterId: 'encounter-uuid',
  sessionType: 'opd-intake' | 'opd-consult' | 'ipd-bedside',
  chunkDurationMs: 5000,
  onChunkUploaded: (index) => {},
  onAllUploaded: () => {},
  onStateChange: (state) => {},
});

await session.start();
session.pause();
session.resume();
const result = await session.stop(); // returns { totalChunks, lastUploadedIndex, durationMs }
```

**State:**
- `idle` → `recording` → `paused` → `recording` → `stopped`
- `uploading` (background, doesn't block recording state)

**Storage:**
- IndexedDB database `healther-audio-queue`
- Object store `chunks` with composite key `(sessionId, index)`
- Object store `sessions` with `sessionId` as key for metadata

**Service Worker:**
- Registered separately as `audio-upload-sw.js`
- Listens on `BackgroundSync` API for queue drain
- Fallback: main-thread drain if SW unavailable

**Server endpoints used:**
- `POST /api/v1/shared/audio/chunk` (upload)
- `POST /api/v1/shared/audio/session/end` (signal completion)
- `GET /api/v1/shared/audio/session/:id/status` (check status)

**Encryption:**
- Chunks encrypted with Web Crypto API before write to IndexedDB
- Key derived from magic-link token (so device-only access without auth fails)
- Transit encryption via TLS (standard)

**Tests:** See test plan in `OPD_OFFLINE_SPEC.md` — all 10 must pass.

---

## PRD 6 — AI Intake Extraction Pipeline

**Feature:** Convert patient's submitted intake (form fields + audio transcripts) into structured AI-draft `Composition`.

**Module:** `server/opd/intake-extraction.mjs` (uses existing `server/ai/extract-openai.mjs`)

**Flow:**
1. Triggered on Encounter transition to SUBMITTED
2. Fetch QuestionnaireResponse + linked audio Media (transcripts already done by Deepgram during upload)
3. Construct GPT prompt:
   - System: "You are a clinical intake assistant. Extract structured information from the patient's input."
   - User: form fields + audio transcripts
   - Output schema: structured JSON with sections matching intake form
4. Receive GPT response, validate against schema
5. For each section, generate confidence score
6. Create `Composition` with type `intake-summary`, status `preliminary`, sections populated
7. Write `AuditEvent` for each AI action
8. Transition Encounter to READY

**Output schema (Composition sections):**
- `chief_complaint` — { text, confidence }
- `history_present_illness` — { text, structured: {onset, character, location, modifiers}, confidence }
- `allergies` — { items: [{ name, reaction }], confidence }
- `past_conditions` — { items: [{ condition, since, status }], confidence }
- `current_medications` — { items: [{ name, dose, frequency, indication }], confidence }
- `family_history` — { items: [{ relation, condition }], confidence }
- `lifestyle` — { smoking, alcohol, exercise, diet, confidence }

Each section can be `not_provided` if patient didn't fill — that's the "what we're missing" signal.

**Tests:**
- Sample intake with all fields → Composition with all sections populated
- Sample intake with missing sections → Composition with `not_provided` markers
- Sample intake in Hindi → extraction works correctly in Hindi (extracted entities in English standard names, but raw transcript preserved)
- AI confidence below threshold → flagged for doctor attention

---

## PRD 7 — Doctor OPD Consult View

**Feature:** The three-layer consult screen (intake / live capture / doctor's draft).

**Module:** `frontend/opd/doctor-consult.html` (or `.jsx` if using a build step)

**Sub-features:**

### 7a. Intake panel (left column)
- Read AI-draft Composition for this Encounter
- Render with "What we have / what we're missing" pattern
- Tabs: Summary | Her exact words
- Listen-to-recording button (plays audio chunks via Media resources)
- "Confirm" / "Correct" / "Dismiss" chips on each extracted item — doctor's input updates the Composition with `Provenance` recording the doctor's verification

### 7b. Live capture (middle column)
- Reuse IPD live-capture component
- Same shared audio capture module (with `sessionType: 'opd-consult'`)
- Live transcript with speaker diarization
- AI extracts in real-time, suggestions appear in right column

### 7c. Doctor's draft (right column)
- Three tabs: Notes | Prescription | Investigations
- AI-suggested content marked clearly with ✨ chip
- Editable inline
- Auto-saves every 5s as draft
- Conflict detection: surfaces "Doctor's input takes precedence" chip when typed input contradicts AI suggestion

**State transitions triggered:**
- On screen open: state → IN_CONSULT
- On "Save draft": no transition, just persists
- On "Sign & send": state → PRESCRIBED, triggers visit summary generation + WhatsApp send

**Tests:**
- All three columns render with Suman demo data
- Recording starts/stops correctly
- Sign action triggers prescription Provenance + visit summary generation + WhatsApp send (mocked)
- Conflict chip appears when AI says X and doctor types Y

---

## PRD 8 — Photo-of-Paper-Prescription Flow

**Feature:** Camera capture → OCR → structured prescription review → sign.

**Module:** `frontend/opd/paper-prescription.html` + `server/opd/prescription.mjs`

**Flow:**
1. Doctor taps "Photograph paper prescription" from consult view
2. Camera interface (browser MediaDevices API)
3. Capture photo, preview, retake-or-use
4. Photo uploaded as `DocumentReference` with `category = paper-prescription`
5. OCR runs (existing `server/ocr/openai-vision.mjs`, prompted for prescription structure)
6. OCR output: structured prescription JSON (same shape as digital prescription writer)
7. Doctor reviews — fields with low confidence flagged in amber
8. Edit any field inline
9. Sign → creates `MedicationRequest` resources + visit `Composition` + Provenance with photo as evidence

**OCR prompt (for the AI vision service):**
> "Extract a clinical prescription from this image. Return structured JSON with: findings_diagnosis, medications (array of {name, strength, frequency, duration, instructions, indication}), investigations (array), followup, patient_instructions. For each field, include a confidence score 0-1. Use standard Indian clinical conventions (BD, TDS, SOS, OD)."

**Server endpoints:**
- `POST /api/v1/opd/encounters/:id/paper-prescription` — upload photo, returns OCR result
- `POST /api/v1/opd/encounters/:id/prescription/sign` — sign (works for both digital and paper paths, evidence references differ)

**Tests:**
- Clear photo → high-confidence OCR for all fields
- Blurry photo → low-confidence flags surfaced
- Sign creates MedicationRequest + Provenance with DocumentReference (photo) in evidence chain
- Visit summary generated includes both the photo and the structured extraction

---

## PRD 9 — Patient Portal

**Feature:** Read-only post-visit portal for patient.

**Module:** `frontend/opd/patient-portal.html` + `server/opd/patient-portal.mjs`

**Auth:** magic-link token (same as intake). 30-day post-visit access.

**Endpoints:**
- `GET /api/v1/opd/portal/:token/visit` — current visit summary + prescription
- `GET /api/v1/opd/portal/:token/prescription/pdf` — generate PDF
- `POST /api/v1/opd/portal/:token/upload` — patient uploads a report
- `GET /api/v1/opd/portal/:token/history` — list of patient's Healther OPD visits (read-only)

**PDF generation:**
- Server-side PDF rendering of prescription
- Includes: hospital letterhead, patient info, diagnosis, medications, investigations, follow-up, doctor's signature stamp, generation timestamp
- For paper-prescription path: PDF contains the photo + a structured restatement below
- Hindi support: PDF font must support Devanagari (Noto Sans Devanagari)

**Upload handling:**
- Patient uploads image/PDF → DocumentReference created
- OCR runs in background, classifies (lab report, prescription, scan, other)
- Classification surfaces in patient's record + doctor's record on next visit
- Patient sees confirmation "Report received — Dr. Sharma will see it on your next visit"

**Tests:**
- Magic link expired → 401 with friendly message
- Active session → returns visit summary + prescription
- PDF generation correctly renders all sections in both languages
- Upload of lab report → DocumentReference + OCR classification

---

## PRD 10 — Reception Queue (Stub)

**Feature:** Minimal read-only queue with "resend WhatsApp link" action.

**Module:** `frontend/opd/reception-queue.html` + `server/opd/reception-queue.mjs`

**Endpoints:**
- `GET /api/v1/opd/reception/today` — today's appointments + intake status per patient
- `POST /api/v1/opd/reception/encounters/:id/resend-link` — re-sends intake invitation

**UI:**
- Table of today's appointments
- Status per patient (DRAFT, IN_PROGRESS, READY, etc.)
- Action buttons depending on state
- Read-only — no appointment creation, no modification

**Auth:** reception staff role (different from doctor role)

**Tests:**
- Fetch today's appointments returns correct list
- Resend link writes new Communication resource + Provenance
- Reception role cannot trigger state transitions other than `resend-link`

---

## PRD 11 — Feature Flag System

**Feature:** Env-driven feature flags for OPD rollout.

**Module:** `server/shared/feature-flags.mjs` + `frontend/shared/feature-flags.js`

**Flags:**
- `FEATURE_OPD_ENABLED` — master switch
- `FEATURE_OPD_WHATSAPP`
- `FEATURE_OPD_PATIENT_INTAKE`
- `FEATURE_OPD_CONSULT`
- `FEATURE_OPD_PORTAL`
- `FEATURE_OPD_RECEPTION`

**Backend usage:**
```js
import { isEnabled } from './feature-flags.mjs';

router.post('/api/v1/opd/encounters', (req, res) => {
  if (!isEnabled('FEATURE_OPD_ENABLED', req)) {
    return res.status(404).end();
  }
  // ... handler
});
```

**Frontend usage:**
```js
if (window.featureFlags.OPD_PATIENT_INTAKE) {
  // render intake UI
}
```

**Multi-tenant (future):** flags can be set per hospital via Medplum `Organization` extension.

**Tests:**
- Disabled flag → 404 from backend route
- Disabled flag → UI section not rendered
- Flag flip mid-session → next request reflects new state

---

## PRD 12 — IPD Smoke Test Suite

**Feature:** Automated tests that verify IPD critical paths on every commit.

**Module:** `tests/ipd-smoke/`

**Scope:** See `OPD_NON_REGRESSION.md` for full list. Implement at minimum:

Backend (using Vitest or Jest + supertest):
- Create IPD encounter
- Upload audio chunk
- Trigger AI extraction (mocked)
- Generate daily summary
- Doctor sign-off creates Provenance

Frontend (using Playwright or Cypress):
- IPD bedside live capture screen renders all key elements
- IPD AI summary review screen has functional Approve button
- IPD timeline filter chips work
- IPD nurse dashboard renders multi-bed grid

Visual regression (using Percy or similar):
- Screenshot diff on each of the 18 IPD screens

**CI integration:**
- Runs on every push and PR
- Blocks merge if any test fails
- Reports posted to PR

**Tests for the test suite itself:**
- Suite catches an intentional IPD breakage (test the test)
- Suite runs in <5 minutes

---

## PRD 13 — Hospital Booking System Integration (Phase 1)

**Feature:** Ingest appointments from the pilot hospital's existing booking system.

**Why:** Hospital appointments are the trigger for the entire OPD flow.

**Module:** `server/opd/appointment-ingestion.mjs`

**Approach:** Adapter pattern. Different hospitals will have different systems (HL7, REST API, CSV exports, manual).

**V1 implementation:**
- `ManualEntryAdapter` — admin/reception can create appointments manually via API or simple form
- `CSVImportAdapter` — daily CSV upload from hospital system, parsed and ingested
- (Future) `HL7Adapter`, `RESTAdapter` for hospital-specific integrations

**Endpoints:**
- `POST /api/v1/opd/appointments` — create one
- `POST /api/v1/opd/appointments/import-csv` — bulk import
- `GET /api/v1/opd/appointments/today` — today's appointments

**Each appointment ingestion:**
1. Find or create `Patient` resource (match by phone + DOB or hospital MRN)
2. Create `Appointment` resource
3. Create `Encounter` in DRAFT
4. Generate magic link
5. Queue WhatsApp invitation

**Tests:**
- Manual creation → all 4 resources written
- CSV import with 50 rows → all processed, errors logged per-row
- Duplicate (same patient + appointment time) → idempotent, no duplicate Encounter

---

## How To Use These PRDs in Cursor

1. **Start a new Cursor chat** for each PRD (don't combine — context bloat reduces quality).
2. **Paste the PRD**, then add: "Reference the IPD codebase patterns. Read OPD_CHARTER.md and OPD_STATE_MACHINE.md before writing code."
3. **Let Cursor scaffold**, then iterate on specifics.
4. **Test against the test section** of each PRD.
5. **Run IPD smoke tests before merging anything.**

---

## Build Order Recommendation

Don't try to build all 13 in parallel. Recommended order:

1. PRD 11 — Feature flags (safety first)
2. PRD 12 — IPD smoke tests (safety second)
3. PRD 1 — State machine (foundation)
4. PRD 5 — Offline audio capture (shared, needed by everything)
5. PRD 4 — Intake form backend
6. PRD 6 — AI intake extraction
7. PRD 2 — WhatsApp outbound
8. PRD 3 — WhatsApp inbound webhook
9. PRD 13 — Appointment ingestion
10. Patient surface (intake landing, form, review screens)
11. PRD 7 — Doctor consult view
12. PRD 8 — Paper prescription flow
13. PRD 9 — Patient portal
14. PRD 10 — Reception stub
15. Integration & polish

This way, every later piece sits on a stable foundation. State machine and feature flags are built before anything that depends on them. Offline audio is built before any intake or consult feature that uses it.
