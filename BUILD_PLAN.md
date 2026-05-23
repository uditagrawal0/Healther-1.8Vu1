# Healther IPD — Build Plan

> Sequenced roadmap from documentation → clickable prototype → pilot deployment. Read `PROJECT_CHARTER.md` and `DESIGN_SYSTEM.md` first.

---

## Phase 0 — Documentation & Foundation ✅ IN PROGRESS

**Deliverables:**
- [x] `PROJECT_CHARTER.md` — product vision, scope, architecture, decisions
- [x] `DESIGN_SYSTEM.md` — visual language, tokens, components
- [x] `BUILD_PLAN.md` — this document
- [ ] `FHIR_DATA_MODEL.md` — resource shapes we'll use (created in Phase 2)
- [ ] `DEMO_SCRIPT.md` — 3-minute scripted walkthrough for pilot pitches (created in Phase 5)

**Done when:** team can read these and answer "what are we building and why" without asking questions.

---

## Phase 1 — Design System Tile

**Goal:** One HTML page that shows every component in every state. This is the visual contract before we multiply it across 18 screens.

**What's in it:**
- Color swatches with tokens
- Typography ramp
- All button states (primary, secondary, tertiary, disabled)
- AI draft card, approved card, critical alert, warning banner
- Patient context header (expanded + collapsed)
- Record button (idle, recording, paused)
- Timeline event item
- Chips (filter, status, action)
- Inputs (default, focused, error, disabled)
- Empty state
- Loading states

**Output:** `prototypes/01-design-system.html`

**Done when:** you can point at any visual element in the full prototype and find its origin in this file.

---

## Phase 2 — FHIR Data Model + Mock Data

**Goal:** Define the exact FHIR resource shapes we'll use, and create a realistic mock patient dataset.

**Deliverables:**
- `docs/FHIR_DATA_MODEL.md` — annotated FHIR resources we use
- `prototypes/data/patient-ramesh.json` — realistic demo patient (Indian name, general medicine admission, 3 days of events)
- `prototypes/data/ward-mock.json` — 24-bed ward snapshot for nurse dashboard

**Demo patient specification:**
- Name: Ramesh Kumar Sharma (or similar — realistic Indian name)
- Age: 58, Male
- Admission: Day 3 of a 5-day expected stay
- Presentation: fever + productive cough, suspected community-acquired pneumonia
- Meds: IV ceftriaxone, paracetamol PRN, nebulizations
- Trajectory: improving (fever trending down, oxygen needs reducing)
- Events captured so far: admission note, 2 morning rounds, 1 nurse interaction, 1 uploaded chest X-ray report, 1 wound-check photo

This gives us enough texture for a multi-screen demo without being implausibly complex.

**Done when:** mock JSON loads into the prototype and renders the demo patient's full state across all screens.

---

## Phase 3 — Hero Flow (Bedside Tablet, 8 screens)

**Build order within the phase — optimized for demo impact:**

### 3.1 Patient context + timeline (screens 2, 6)
Start here because these are the "resting state" of the tablet — what a clinician sees when they walk up. If these don't look right, nothing else matters.

### 3.2 Live capture (screen 3) — THE HERO
This is the single most important screen in the entire product. Build this to 100% before anything else in Phase 3.
- Simulated live transcription (pre-scripted, plays out as if real)
- Live extraction panel on the right (chips appearing as AI "extracts")
- Speaker diarization visible
- Record button full cycle (idle → recording → pause → stop)
- "Recording active" banner behavior

### 3.3 AI summary review (screen 4)
The approve-and-sign transformation. Amber → green. This is the second "wow" moment.

### 3.4 Daily summary / handoff (screen 7)
What a doctor opens at end of shift. Four sections: What changed, Active problems, Pending tasks, Next-step plan. Shareable.

### 3.5 Upload / capture media (screen 5)
Camera simulation, PDF upload, auto-classification preview.

### 3.6 Trends view (screen 8)
Simple charts with AI narration.

### 3.7 Lock / bed-idle (screen 1)
The "wake up" screen. Built last because it's mostly scene-setting.

**Output:** `prototypes/02-bedside-tablet/` — one HTML file with in-page navigation between all 8 screens, sized for 10" tablet landscape (1280×800).

**Done when:** you can hand a tablet to a doctor and they can walk through a full morning-round scenario without guidance.

---

## Phase 4 — Companion Surfaces

### 4.1 Doctor mobile (4 screens) — `prototypes/03-doctor-mobile/`
- Patient list (sortable, flagged)
- Per-patient glance
- Pending approvals inbox
- Quick approve / edit flow

Built for iPhone/Android viewport (390×844). This is the doctor's "between rounds" companion.

### 4.2 Nurse station dashboard (3 screens) — `prototypes/04-nurse-dashboard/`
- Multi-bed grid (24 beds visible)
- Bed detail drill-in
- Shift handoff view

Built for desktop (1440×900) because it's a wall-mounted or desk-mounted screen.

### 4.3 Admin web panel (3 screens) — `prototypes/05-admin-panel/`
- Usage analytics
- Audit log
- Device + compliance status

Built for desktop. Lower visual fidelity than clinical screens is OK here — admins want data density, not beauty.

---

## Phase 5 — Demo Assets

### 5.1 Demo script (`docs/DEMO_SCRIPT.md`)
A 3-minute scripted walkthrough that moves through all four surfaces, telling one patient's story:
- 08:00 — Nurse sees Bed 12 flagged on dashboard
- 09:30 — Doctor does rounds at bedside, recording captures everything
- 09:35 — AI draft appears, doctor reviews on tablet, approves
- 09:40 — Doctor leaves, opens mobile on way to Bed 13, sees updated list
- 14:00 — Admin checks audit log, sees approval chain, exports compliance report
- 20:00 — Night nurse opens handoff view, sees everything that changed today

### 5.2 Pitch mockup deck
Static high-fidelity renders of the key screens, annotated for use in pitch decks. PDF export.

### 5.3 One-page product sheet
For hospital buyers. Features, benefits, pilot plan, pricing model.

---

## Phase 6 — Pilot Production Build (Post-prototype)

This is beyond the prototype but documented here so we don't lose the thread.

### 6.1 Infrastructure
- Medplum self-hosted on Indian AWS (Mumbai region) or a hospital's private cloud
- PostgreSQL + Redis per Medplum's stack
- S3 (or Indian equivalent) for audio/image storage

### 6.2 Client apps
- React Native app for bedside tablet (Android kiosk mode)
- React Native for doctor mobile (Android + iOS)
- React web for nurse dashboard + admin panel

### 6.3 AI services
- STT: finalize Whisper vs Bhashini vs commercial
- LLM extraction: Claude API (Sonnet) with PII redaction layer OR self-hosted for restricted hospitals
- OCR: Textract + Comprehend Medical, or Google Document AI

### 6.4 Integrations (Phase 6+, not pilot)
- HL7 v2 feed from hospital ADT (admission/discharge/transfer)
- FHIR write-back to hospital EMR (if they support it)
- ABDM (Ayushman Bharat Digital Mission) integration for patient health ID

### 6.5 Compliance readiness
- DPDP Act compliance review
- Data Protection Impact Assessment (DPIA)
- Hospital-specific BAA equivalent agreements
- Clinical Safety Case (per IEC 62304 principles)

### 6.6 Pilot
- 1 hospital, 1 ward, 10-20 beds, 6-8 weeks
- Success metrics: adoption rate, approval rate, time-to-note reduction, clinician NPS
- Weekly clinician interviews, iterative UI tweaks

---

## Timeline (rough)

| Phase | Time | Output |
|---|---|---|
| 0. Docs | 1 day | ✅ This documentation set |
| 1. Design system tile | 1 day | HTML component gallery |
| 2. Data model | 0.5 day | FHIR spec + mock data |
| 3. Hero flow (bedside) | 3-4 days | 8-screen clickable prototype |
| 4. Companion surfaces | 3-4 days | 10 more screens across 3 surfaces |
| 5. Demo assets | 1 day | Script, mockup deck, one-pager |
| **Prototype total** | **~10 days** | **Full 18-screen clickable prototype** |
| 6. Pilot build | 8-12 weeks | Actual deployed pilot |

---

## Success Criteria for the Prototype

1. **A doctor picks up the tablet and "gets it" in under 30 seconds.** No explanation needed.
2. **A hospital admin sees the audit log and understands the compliance story immediately.**
3. **The live capture + approve flow generates an audible "oh wow" from the first viewer.**
4. **Every AI-generated element is visually distinguishable from every human-approved element.** At every layer. No exceptions.
5. **The prototype can be shown on the actual target devices** — bedside on a 10" tablet, mobile on a phone, dashboards on a laptop.
6. **Zero placeholder text.** Every name, every med, every vital is realistic.
7. **The prototype survives "what about X?" questions from clinicians** because the scope document is specific about what's V1 vs V2.

---

## What We Build Next

Immediate next step: **Phase 1 — Design System Tile.** I'll build that as soon as you confirm this plan. Once the tile is approved, Phase 2 (data model) and Phase 3 (hero flow) follow.

---

## Backlog Note — Deepgram clinical keyterm boost

**Status**: scaffolded, OFF by default. Turn on after the curated list is reviewed by a clinician.

**Why we want it.** Deepgram's `keyterm=` parameter (nova-3 only) raises the model's prior on specific named entities. For Indian inpatient rounds the highest-leverage terms are:

- **Drugs** — paracetamol, amoxicillin, metformin, atorvastatin, pantoprazole, azithromycin, ondansetron, insulin (regular / NPH), enoxaparin, ceftriaxone, ramipril, telmisartan, etc.
- **Vitals & signs** — SpO2, tachycardia, bradycardia, crepitations, rhonchi, oedema, jaundice, cyanosis, GCS, pallor.
- **Conditions / departments** — pneumonia, sepsis, COPD, CKD, MI, ICU, NICU, ward, discharge, OT.
- **Hindi-script transliterations** for the same terms when they appear that way in dictation (e.g., *bukhar* for fever, *saans* for breath, *kamzori* for weakness).

**How it's wired.**

- Server batch path: `server/stt/deepgram.mjs` — reads `process.env.DEEPGRAM_KEYTERMS` (comma-separated), passes as `options.keyterm = [...]`. Currently commented out.
- Browser streaming path: `Live Capture.html` — append `&keyterm=…` per term to the WebSocket URL. Currently commented out.
- `.env` ships a sample `DEEPGRAM_KEYTERMS=…` line (commented).

**When to enable.**

1. After Phase 3 hero flow is stable on a real device, run a real round through both batch + streaming paths and capture the baseline transcripts.
2. Have the attending clinician redline the transcripts. Pull every misrecognised drug / sign / department into a single curated list (target: 80–150 terms; longer lists hit Deepgram's per-request limit).
3. Store the canonical list in `server/stt/deepgram-keyterms.json`, source `DEEPGRAM_KEYTERMS` from it at boot, and turn on the streaming variant by uncommenting the loop in `Live Capture.html`.
4. Re-run the same round, diff the transcripts, log the WER delta on the curated terms.
5. Promote to default once the win is reproducible across at least 2 doctors and 2 wards.

**Owner**: clinical lead + STT engineer. **Blocker for V1?** No — V1 ships with `multi`+`nova-3`+diarization+numerals, which is already significantly above baseline. Keyterm boost is a Phase 6 (pilot production) lever to push accuracy on the long tail of medication names.
