# Healther IPD 1.8 — Production-Readiness Plan

**Branch:** `healther-1.8`
**Goal:** turn the IPD bedside app from a working prototype into something we'd actually put on a tablet at a real bedside, with a hosted live-demo URL we can hand to anyone.
**Source-of-truth checklist:** [`IPD_PILOT_READINESS.md`](./IPD_PILOT_READINESS.md). This file sequences that checklist into actual work; the readiness doc explains *why* each item exists.

---

## Definition of done for 1.8

We're done with 1.8 when **all** of these are true:

1. The app is reachable at a stable HTTPS URL on the public internet (e.g. `https://healther.up.railway.app`) — anyone with the link can see the bedside shell.
2. That URL is gated by an auth wall — no auth, no patient data.
3. Recording starts only after the patient (or attendant) has explicitly given consent on-screen.
4. The system blocks a sign-off attempt that prescribes a medication the patient is documented allergic to.
5. A signed round can be amended (with audit trail) but **never overwritten**.
6. The server stays up: Sentry catches errors, an external uptime monitor catches outages, systemd/PM2 restarts the process if it dies.
7. A printed Hindi/English consent form exists and has been reviewed by counsel.
8. A 30-min onboarding video and a printed quick-reference card exist.
9. A discharge-summary print template exists (PDF, hospital letterhead-shaped).
10. `npm run smoke` passes the new IPD coverage we add along the way.

We do **not** need to ship: regional UI translation, voice-undo, multi-doctor handoff digests, drug-drug interaction checks, EHR export. Those are 1.9.

---

## Sequenced work plan (~12–14 working days)

The order matters: each chunk unblocks the next. We **don't** parallelise across chunks until the foundation (auth, HTTPS, hosting) is solid.

### Phase 0 — Hosting + HTTPS (Day 1)

**Why first:** without HTTPS the microphone is broken on every modern browser, so nothing else we build is testable on a tablet. And without a public URL there's no "demo" to hand to anyone.

- **0.1 Set up Railway project, link the GitHub repo to `healther-1.8`** [done in this branch via deploy guide].
- **0.2 Push secrets** (OpenAI / Anthropic / Deepgram / Medplum / `HEALTHER_DEFAULT_PATIENT_ID`) **into Railway env vars**. Do not commit `.env`.
- **0.3 Confirm public URL serves bedside shell over HTTPS**, microphone permission dialog appears in Chrome.
- **0.4 Lock CORS** to the Railway URL (replace the current `Access-Control-Allow-Origin: *` in `server/index.mjs`).
- **0.5 Add an `/api/v1/health` synthetic-monitor compatible response** (it exists; just verify it returns 200 with no auth).

**Demo deliverable:** clickable HTTPS URL, mic prompt works, all four AI providers green on `/api/v1/health`.

### Phase 1 — Auth wall (Days 2–3)

**Why now:** Phase 0 just exposed a public URL. Until we put auth on it, every patient's record is one Google search away.

- **1.1 Add an Express session (cookie-based) + login route.** Single shared password to start, stored as a hash in env.
- **1.2 Gate every route under `/api/v1/*` and every static HTML except `/login.html` and assets.** A 302 to login if not authed.
- **1.3 Persist the cookie 12h** (one shift) so clinicians don't re-login every recording.
- **1.4 Per-clinician auth (deferred to 1.9):** stub the schema (`Practitioner` resource + role) but ship the shared-password gate for 1.8.

**Demo deliverable:** opening the public URL shows a login page; correct password reveals the shell.

### Phase 2 — Patient consent + admit hardening (Days 4–5)

**Why:** recording bedside audio without consent is a non-starter, full stop.

- **2.1 Update the bed-admit flow** (`Admit Patient.html`) to require an on-screen "Patient consents to audio recording" toggle. Disabled until the toggle is on.
- **2.2 Persist consent as a FHIR `Consent` resource** linked to the Patient + Encounter. Provenance reads "Consent obtained on tablet at <bedside> by <practitioner>".
- **2.3 Block Live Capture from starting** if there is no active `Consent` for the bound patient. Show a clear error pointing back to the admit screen.
- **2.4 Print-ready consent PDF** (Hindi + English on one page) generated from a template — counsel-reviewed copy.

**Demo deliverable:** trying to record before consent → blocked with clear UI; admit flow toggles consent → recording starts; PDF prints.

### Phase 3 — Clinical-safety gates (Days 6–7)

**Why:** "AI helped doctor prescribe an allergen" is a headline we will not survive.

- **3.1 Server-side allergy collision check** in `POST /api/v1/record/sign-composition`. Cross-reference each `MedicationStatement.medicationCodeableConcept` (and the structured `name` field as a fallback) against `AllergyIntolerance` resources for the patient.
- **3.2 Hard-stop sign-off** with a confirmation modal showing the matched allergen and substance ("Patient allergic to penicillin · about to prescribe amoxicillin"). The clinician can override but the override is recorded.
- **3.3 Append-only signed compositions.** Audit the AI Review page: any edit to a signed composition must produce a new `Composition` linked via `relatesTo: replaces` instead of overwriting. UI lock + server-side enforcement.
- **3.4 IPD smoke tests** for both flows (`tests/ipd-smoke/allergy-collision.test.mjs`, `tests/ipd-smoke/append-only.test.mjs`). Block CI on red.

**Demo deliverable:** signing a round with amoxicillin for a penicillin-allergic patient triggers the safety modal; editing a signed round creates an amendment, not an overwrite.

### Phase 4 — Operational hardening (Days 8–9)

**Why:** the app needs to survive a multi-day pilot without us watching it 24/7.

- **4.1 Sentry SDK on Node** (`@sentry/node`), DSN in env. Capture uncaught exceptions + Express errors.
- **4.2 Sentry SDK in the bedside shell** (`@sentry/browser`), tagged with `bed=`, `tab=`, `practitioner=` so we can see which screen is failing.
- **4.3 Pino structured logger** replacing `console.warn` calls in `server/`. JSON output, shipped to Railway's log drain → Better Stack or Datadog.
- **4.4 Uptime monitor on `/api/v1/health`**, 1-min interval, page on red for >2 minutes.
- **4.5 Cost guardrails:** daily budget alarm on OpenAI ($25/day) and Deepgram ($10/day) — paged via Sentry.
- **4.6 Backup the local session-store mirror to S3 hourly during pilot.** Cron worker on Railway, 7-day retention.

**Demo deliverable:** intentionally throw a 500 → it shows up in Sentry within 30s. Kill the server → uptime monitor pings.

### Phase 5 — Discharge UX + paper artefacts (Days 10–11)

**Why:** the MR department won't accept a free-text JSON payload.

- **5.1 Discharge-summary PDF generator** (`pdfkit` is already a dependency). Templated layout: admission diagnosis, course in hospital, treatment, condition at discharge, follow-up advice. Hospital letterhead as a positional asset.
- **5.2 "Print discharge summary" button** on the End-Session modal, opens the PDF in a new tab for the tablet's AirPrint / Mopria flow.
- **5.3 Per-hospital template** lives at `prototypes/templates/discharge-{hospital}.json`, lets us tweak section ordering without touching code.
- **5.4 Onboarding video** (30 min, screen-record + voiceover): patient admit → recording → AI review → signing → end session. Hindi version for ward staff.
- **5.5 Quick-reference card** (printable, A5) — the seven flows on one page with screenshots.

**Demo deliverable:** end-session produces a printable PDF that looks like a real discharge summary.

### Phase 6 — Pilot dry-run (Days 12–14)

**Why:** the only way to know it works is to use it like a clinician would.

- **6.1 Tablet kiosk-mode SOP.** Pick the tablet (recommendation: iPad 9th gen + Rode Wireless GO + leather case + lock-screen wallpaper that says "Healther IPD"). Document Guided Access setup.
- **6.2 Ward acoustic test.** Run a mock round in an actual ward with the tablet at the actual bedside. Measure transcript word-error-rate. If it's > 15% on Hindi, we negotiate the mic placement.
- **6.3 End-to-end "happy round" smoke** that hits the live URL: admit → consent → record → review → sign → end-session → PDF. Add to `npm run smoke:ipd`.
- **6.4 Pilot SOP doc** for ward staff: who logs in, what to do when the tablet is offline, who to call. Lives at `IPD_PILOT_SOP.md`.
- **6.5 On-call WhatsApp number** for first 72h. One-press support button on the bedside shell topbar that opens WhatsApp with bed + practitioner pre-filled in the message.

**Demo deliverable:** a senior doctor and you do a live mock round end-to-end on the hosted URL, on a real tablet, with the actual consent form in hand. Time it. Measure: how many minutes from "patient walks in" to "discharge PDF in hand". That number is the metric we keep improving.

---

## Things we explicitly defer to 1.9+

- Drug-drug interaction checks (RxNav/Lexicomp)
- Critical-value SOS routing to nursing pager
- Hindi/regional UI translation (STT already handles Hindi)
- Voice-undo ("scratch that")
- Per-clinician credentials with TOTP
- Multi-doctor handoff digest
- Vital trend alerting (NEWS-2)
- ICD-10 / SNOMED auto-coding
- EHR export beyond PDF
- Data residency migration to AWS Mumbai (we run on Railway US-east for the pilot, with explicit cloud-processing language in the consent form)

These are tracked back in `IPD_PILOT_READINESS.md` under section D + E.

---

## Open questions (still need decisions, can't be solved in code)

1. **Pilot ward + duration.** Single bed × 2 days vs ward × 4 weeks completely changes the bar.
2. **Hospital MOU.** Is there one signed? The consent-form copy depends on the privacy commitments we've made there.
3. **Counsel review of consent form.** Who signs off — the hospital's legal team, an outside lawyer, or both?
4. **Tablet procurement.** Who buys & pre-configures the tablets — us or the hospital?
5. **Domain.** Are we OK with `healther.up.railway.app` for the pilot, or do we want `app.healther.io` from day one?

Please park answers to these in this doc as we go (`#open-question` comments are fine for now).

---

## How we work this branch

- One PR per phase, merged into `healther-1.8`. Don't squash phases together — when something breaks in production we want a clean revert per phase.
- Every phase ends with a smoke test that hits **the live Railway URL**, not localhost. If it doesn't pass against the deployed URL, the phase isn't done.
- Update `IPD_PILOT_READINESS.md` at the end of each phase to flip its checkboxes — that's the doc we hand to a stakeholder asking "are you ready?".

---

## Hosting

See [`DEPLOY_RAILWAY.md`](./DEPLOY_RAILWAY.md) for the exact 5-minute deploy guide.
