# Healther OPD — Build Plan

> Phased roadmap for OPD. Mirrors `BUILD_PLAN.md` (IPD). Read `OPD_CHARTER.md` first.

---

## Guiding Principles

1. **IPD never breaks.** Every commit is verified against IPD smoke tests before merge.
2. **Patient surface first.** Patient intake is the riskiest screen for adoption. Build, test, and stress-test it before the doctor surfaces.
3. **State machine before UI.** Lock transitions, then design the UI to reveal state.
4. **Offline-first from day one.** Don't bolt offline on later — it's architectural.
5. **Photo-of-paper is hero, not fallback.** Build it with the same care as the digital prescription writer.

---

## Phase 0 — Documentation (this set) ✅

**Deliverables:**
- [x] `OPD_CHARTER.md`
- [x] `OPD_BUILD_PLAN.md` (this file)
- [x] `OPD_STATE_MACHINE.md`
- [x] `OPD_OFFLINE_SPEC.md`
- [x] `OPD_NON_REGRESSION.md`
- [x] `OPD_DESIGN_PROMPTS.md`
- [x] `OPD_PRDS.md` — feature-by-feature PRDs ready to paste into Cursor

---

## Phase 1 — Foundation & Safety Rails

**Goal:** Set up the codebase so OPD can be developed without endangering IPD.

**Deliverables:**
- Feature flag system (env-driven, per-route)
- API namespace split: `/api/v1/ipd/*`, `/api/v1/opd/*`, `/api/v1/shared/*`
- Folder structure split (`server/opd/`, `frontend/opd/`, `frontend/shared/`)
- Shared design system extraction (move inline tokens to `frontend/shared/design-system.css`)
- Shared components extracted (`HIcon`, `Chip`, `IconBtn`, AI-draft card, etc.)
- IPD smoke test suite (automated checks of critical IPD flows)
- CI gate: OPD code cannot merge if IPD smoke tests fail

**Done when:** OPD branch can be deployed and IPD continues to function identically.

---

## Phase 2 — State Machine + FHIR Wiring

**Goal:** Backend skeleton for OPD encounters. No UI yet.

**Deliverables:**
- `Encounter.class = AMB` creation on appointment ingestion
- State machine module (`server/opd/state-machine.mjs`)
- Provenance writes on every state transition
- AuditEvent writes on every AI action
- `QuestionnaireResponse` schema for intake form
- Mock appointment ingestion (no hospital booking integration yet — manual create)
- API endpoints: `POST /api/v1/opd/encounters`, `PATCH /api/v1/opd/encounters/:id/state`, `GET /api/v1/opd/encounters/:id`
- Demo OPD patient: Suman Devi, 42F, presenting with chronic knee pain + family hx of diabetes (richer than Ramesh's intake so we exercise the full form)

**Done when:** an encounter can be created via API, transitions through all states, every transition is auditable.

---

## Phase 3 — Offline-First Audio Capture (Shared Module)

**Goal:** The recording-never-lost guarantee. Built as a shared module so both intake and consult use it.

**Deliverables:**
- `frontend/shared/audio-capture.js` — MediaRecorder wrapper with IndexedDB chunking
- Service Worker upload queue with exponential backoff
- Chunk ID schema (session UUID + index, idempotent server-side)
- Server-side chunk assembly + Deepgram pipeline integration
- UI components: recording indicator (with "Saved locally" state), pause/resume/redo, language indicator
- Test plan: airplane-mode test, network-flap test, browser-close-during-recording test, multi-tab test

**Done when:** a 5-minute recording survives airplane mode toggled mid-session, browser close, and reopen on the same magic-link session, without losing a single chunk.

---

## Phase 4 — WhatsApp Integration

**Goal:** Patient receives intake link via WhatsApp, completes it, receives summary post-visit.

**Deliverables:**
- BSP integration (Gupshup or AiSensy — TBD)
- Outbound message templates (4 templates, pre-approved by Meta)
- Inbound webhook (`POST /api/v1/opd/whatsapp/webhook`)
- Magic-link token issuance + 7-day expiry
- Consent capture (WhatsApp communication consent recorded as FHIR `Consent`)
- Reminder scheduling (12h, 2h pre-appointment)
- Visit summary delivery post-PRESCRIBED state

**Done when:** an admin can manually trigger an appointment, the patient receives a WhatsApp message, taps the link, and lands on the intake landing page authenticated.

---

## Phase 5 — Patient Intake Surface (3 screens)

**Goal:** The patient-facing intake flow. Riskiest screen group; built carefully.

### 5.1 Intake landing / consent (screen 1)
- Mobile-optimized landing page
- Two explicit consents (recording + WhatsApp)
- Language toggle (Hindi / English, both supported throughout)
- Trust copy: who will see this, why it helps, how long it takes
- Resume detection (returning patient sees "Continue where you left off")

### 5.2 Intake form (screen 2) — THE HERO
- Five-step progress bar at top
- Guided prompts (not free-form)
- Each step supports: voice input, text input, skip
- Voice input shows live transcript, editable
- "What we have" preview after each step
- Code-switching tolerated (transcript shows actual language used)
- Offline-first capture using shared module
- Save-and-resume any time

### 5.3 Intake review & submit (screen 3)
- Full intake shown as filled fields + empty fields
- "Not provided" indicators in subtle style, never alarming
- Patient can edit any field before submit
- Add prior reports (photo/PDF upload, optional)
- Submit → AI extraction queues → state → SUBMITTED

**Done when:** a real patient (recruit a friend, not a developer) can complete intake in under 8 minutes on a phone, including at least 2 voice-recorded sections.

---

## Phase 6 — Doctor OPD Consult Surface (3 screens)

### 6.1 Doctor OPD queue (screen 5)
- Today's appointments, ordered by appointment time
- Per-row: patient name, age/sex, appointment time, intake status (Ready / In-progress / Not started / Missing), wait status
- One-tap to open consult
- Visual flag if intake has missing critical fields

### 6.2 Consult view (screen 6) — THE HERO for doctor
- Three layers visible:
  - **Top section:** AI-extracted intake summary (amber draft state) with "What we have / what we're missing" pattern
  - **Middle section:** Live consult capture (reuses IPD live-capture component)
  - **Bottom section:** Doctor's working notes + prescription draft
- Toggle to reveal patient's raw words (collapsible)
- Conflict chip surfaces when AI/intake conflicts with what doctor is typing
- "Doctor opened intake at HH:MM" tracker visible only to doctor

### 6.3 Prescription writer (screen 7)
- Digital prescription tool
- AI suggestions based on intake + consult + history
- Med name, dose, frequency, duration, instructions per item
- Allergy check against intake
- Drug interaction check
- Save as draft, sign to finalize

**Done when:** doctor can complete a 10-minute consult from queue-tap to signed prescription, with intake fully reviewed.

---

## Phase 7 — Photo-of-Paper-Prescription Flow

**Goal:** First-class path for doctors who write on paper. Same outcome as digital prescription, less friction.

### 7.1 Photo capture flow (screen 8)
- Camera button prominent on consult view
- Capture → preview → OCR runs
- OCR results shown as parsed prescription items (structured)
- Doctor reviews, edits if OCR mis-read anything
- Sign → same outcome as digital prescription writer

**Done when:** doctor can photograph a paper prescription, review OCR output, sign, and complete the encounter in under 90 seconds.

---

## Phase 8 — Patient Portal (1 screen)

### 8.1 Patient portal (screen 4)
- Post-visit summary
- Prescription (digital or photographed, with structured items)
- Download PDF
- Section to upload prior/future reports
- Visit history (this visit + any prior Healther OPD visits)
- Re-access via WhatsApp link any time within 30 days post-visit

**Done when:** patient can open WhatsApp link post-visit, view summary, download prescription as PDF, and upload an additional report.

---

## Phase 9 — Reception Stubs

### 9.1 Reception queue (screen 9)
- Today's patients (read-only list)
- Status visible per patient
- "Resend intake link" button (sends new WhatsApp message)
- No appointment management, no walk-in flows (deferred to v2)

### 9.2 Tablet-at-reception intake (screen 10)
- Same intake form, no link needed
- Reception staff opens it on a tablet, hands to patient
- Session auto-bound to today's appointment for that patient

**Done when:** reception can resend an intake link without engineering help, and a walk-in patient can complete intake on a tablet handed to them.

---

## Phase 10 — Integration & Polish

**Goal:** Pull all surfaces into one coherent flow. Polish for pilot readiness.

**Deliverables:**
- End-to-end flow test: appointment → intake → consult → prescription → portal → upload
- Hospital booking system integration (start of, may continue post-pilot)
- Doctor onboarding flow (first-time doctor sees a short tour)
- Patient empty-states and error states polished
- Loading states and skeleton screens
- "What we have / what we're missing" pattern applied consistently
- Final precedence-conflict chip styling and copy

---

## Phase 11 — Demo Assets

- Demo script: a single patient (Suman Devi) walking through the full flow across all surfaces
- Mockup deck PDFs
- One-page product sheet for OPD
- Hospital pilot pitch deck

---

## Phase 12 — Pilot Production Build (Post-prototype)

Same shape as IPD Phase 6: infrastructure deployment, app builds, compliance review, pilot agreement, pilot launch with one hospital.

---

## Timeline (rough)

| Phase | Time | Output |
|---|---|---|
| 0. Docs | 1 day | ✅ This documentation set |
| 1. Foundation & safety rails | 2 days | Feature flags, namespacing, smoke tests |
| 2. State machine + FHIR | 2 days | Backend skeleton with audit trail |
| 3. Offline audio capture | 2-3 days | Shared module, survives all network failures |
| 4. WhatsApp integration | 2-3 days | End-to-end message + link flow |
| 5. Patient intake (3 screens) | 4-5 days | The hero surface |
| 6. Doctor consult (3 screens) | 3-4 days | Clinical productivity tool |
| 7. Photo-of-paper flow | 1-2 days | First-class paper path |
| 8. Patient portal | 1-2 days | Post-visit access |
| 9. Reception stubs | 1 day | Minimal queue |
| 10. Integration & polish | 2-3 days | E2E coherent flow |
| 11. Demo assets | 1 day | Script, deck, one-pager |
| **Prototype total** | **~22-30 days** | **Full OPD prototype + integration** |
| 12. Pilot build | 6-10 weeks | Deployed pilot |

---

## Success Criteria for the OPD Prototype

1. **A patient (non-developer, ideally non-technical) can complete intake on their phone in under 8 minutes.**
2. **A doctor can complete a 10-minute consult from queue to signed prescription, including intake review.**
3. **Photo-of-paper-prescription works in under 90 seconds end to end.**
4. **A recording survives airplane mode toggled mid-session.** (Critical, you flagged this.)
5. **The intake completion rate in user testing is above 50%.** If it's lower, the intake form is wrong.
6. **IPD smoke tests pass on every commit during OPD development.**
7. **All ten OPD screens use the same design tokens, fonts, and components as IPD.**
8. **Every state transition writes a Provenance. Every AI action writes an AuditEvent.** Compliance story is fully wired.

---

## What We Build Next

Immediate next step: **Phase 1 — Foundation & Safety Rails.** Feature flags, API namespace, folder split, IPD smoke tests. This is the cheapest insurance against breaking what works.
