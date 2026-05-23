# MedClump OPD — Workflow & Screen Map

> **What this document is for.** A short, focused walkthrough of all 10 OPD screens showing how they connect end-to-end. Read this before building or wiring screens. It tells you (and Cursor) the *purpose* of each screen, *who* uses it, *when* in the journey it appears, *what state* the system is in, and *what triggers the next screen*. The detailed UI specs live in `OPD_DESIGN_PROMPTS.md`; the state transitions live in `OPD_STATE_MACHINE.md`. This document is the bridge between them.

---

## The Big Picture

OPD is one journey, told from three perspectives:

```
                  PATIENT JOURNEY
                  ─────────────────────────────────────────────────
                  WhatsApp link → Intake → Submit → ... wait ... → Consult → Portal → Upload reports
                       ↓             ↓        ↓                       ↓        ↓
                  [Screen 1]    [Screen 2] [Screen 3]              (no screen) [Screen 4]


                  DOCTOR JOURNEY
                  ─────────────────────────────────────────────────
                  (no screen) → Queue → Consult → Prescription → Sign
                                  ↓        ↓           ↓            ↓
                              [Screen 5] [Screen 6] [Screen 7 OR 8]


                  RECEPTION JOURNEY (stub in v1)
                  ─────────────────────────────────────────────────
                  Reception monitors all patients
                  Hands tablet to walk-ins
                       ↓
                  [Screen 9, 10]
```

Three actors. One shared `Encounter`. One state machine moving through it. Different surfaces light up for different actors at different points.

---

## The Encounter Is the Spine

Every screen in OPD is a view onto a single `Encounter` FHIR resource. The Encounter has a state. The screen that appears depends on the state. Understanding this is the key to wiring it all together.

```
Encounter state →   Patient sees              Doctor sees                Reception sees
─────────────────────────────────────────────────────────────────────────────────────────
DRAFT               (nothing yet — link sent)  In queue, "Not started"   In queue, "Resend link" available
IN_PROGRESS         Intake form (Screen 2)     In queue, "In progress"   In queue, "Send reminder" available
SUBMITTED           Wait — "Thank you"         In queue, "Submitted"     In queue
READY               Wait                        In queue, "Ready"          In queue, "Ready for consult"
                                                + "Start consult" button
IN_CONSULT          (nothing — at clinic)      Consult view (Screen 6)   "With Dr. Sharma"
PRESCRIBED          Visit summary (Screen 4)   Returns to queue          "Visit complete"
COMPLETED           Portal (Screen 4)          —                         —
```

This table is the wiring diagram. If you forget how screens connect, look at the Encounter's current state.

---

## The 10 Screens, In Order Of Their Appearance In The Journey

### Screen 1 — Intake Landing / Consent
**Patient surface, mobile.**

**When it appears:** Patient receives a WhatsApp message after a hospital appointment is booked. They tap the link. This screen is the first thing they see.

**State before:** `DRAFT`
**State after:** `IN_PROGRESS` (when they tap "Shuru karein" and consent)

**Who's using it:** the patient, on their own phone, often anxious, possibly elderly, on 4G.

**What it does:** establishes trust in 5 seconds. Greets warmly in Hindi. Names the doctor. Explains why filling intake helps. Captures two consents (recording + WhatsApp). One CTA button to start.

**What it does NOT do:** ask any clinical questions yet. This is purely arrival + consent.

**Triggers next screen:** tapping the primary CTA opens Screen 2 (Intake Form). The Encounter moves to `IN_PROGRESS`. A `Consent` FHIR resource is written.

**Cursor wiring:**
- Route: `/opd/intake/:magicToken` (token validates link, finds Encounter)
- Backend: `GET /api/v1/opd/encounters/:id` (auth via magic token), `POST /api/v1/opd/encounters/:id/consent`
- If `Encounter.state !== DRAFT`, redirect appropriately (already in progress → Screen 2 with saved state; submitted → "Thank you, your intake is with the doctor"; expired → "This link has expired")

---

### Screen 2 — Intake Form (THE HERO of the patient side)
**Patient surface, mobile.**

**When it appears:** After Screen 1 consent, OR after a "Resume" tap from a saved partial intake.

**State before:** `IN_PROGRESS`
**State during:** `IN_PROGRESS` (every PATCH saves partial data)
**State after:** stays `IN_PROGRESS` until patient taps Submit (which goes to Screen 3 first, then SUBMITTED)

**Who's using it:** the patient, focused on one question at a time. Voice-first, text fallback. Mid-session resume works.

**What it does:** runs the patient through 5 guided steps:
1. Chief complaint (what's the problem?)
2. History of present illness (when, how, where, what makes it better/worse)
3. Allergies + past conditions
4. Current medications + family history
5. Lifestyle

Each step is a single focused screen-within-the-screen. Voice input uses the shared offline-first audio capture module. Transcript appears live. Patient can pause, redo, skip.

**What it does NOT do:** make any step mandatory. Skipping is always allowed. This is the patient's choice.

**Triggers next screen:** finishing all 5 steps (or tapping "Submit early") goes to Screen 3 (Review). Tapping "Save & exit" goes back to WhatsApp/closes browser — state persists, patient can resume any time within 7 days.

**Cursor wiring:**
- Route: `/opd/intake/:magicToken/step/:stepNumber`
- Backend: `PATCH /api/v1/opd/encounters/:id/intake` on each step's "Done" tap (auto-save)
- Audio: shared module writes chunks to IndexedDB, syncs to `POST /api/v1/shared/audio/chunk`
- Step state stored in QuestionnaireResponse with status `in-progress`
- Resume logic: on screen load, read current QuestionnaireResponse, jump to first incomplete step

---

### Screen 3 — Intake Review & Submit
**Patient surface, mobile.**

**When it appears:** After patient finishes Step 5 of Screen 2, OR taps "Review my intake" at any point.

**State before:** `IN_PROGRESS`
**State after:** `SUBMITTED` (on Submit tap, which queues AI extraction)

**Who's using it:** patient, doing a final check before submitting.

**What it does:** shows everything they shared, plus everything that's empty (the "what we have / what we're missing" pattern). Patient can edit anything before submit. Optional upload of prior reports. Big Submit button.

**What it does NOT do:** force them to fill anything they skipped. Empty is fine; the doctor will ask if needed.

**Triggers next screen:**
- "Submit" tap → state to `SUBMITTED` → backend queues AI extraction → no screen (patient gets a "Thank you, summary will be ready before your appointment" page) → eventually transitions to `READY` automatically
- "Edit a section" tap → returns to that step in Screen 2

**Cursor wiring:**
- Route: `/opd/intake/:magicToken/review`
- Backend on Submit: `POST /api/v1/opd/encounters/:id/intake/submit`
- The submit endpoint:
  1. Finalizes QuestionnaireResponse (status → `completed`)
  2. Transitions Encounter to `SUBMITTED`
  3. Enqueues AI extraction job (async)
  4. Returns to a thank-you confirmation screen
- AI extraction job:
  1. Reads QuestionnaireResponse + linked audio Media
  2. Sends to GPT for structured extraction
  3. Creates `Composition` with intake-summary type, status `preliminary`
  4. Transitions Encounter to `READY`

---

### (No screen) — The Quiet Period Between Submit And Consult

**State:** `SUBMITTED` → `READY` → waiting

Nothing visible to the patient. Nothing visible to the doctor either, until they open their queue. This is the AI doing its work.

Behind the scenes:
- GPT extracts structured intake into a `Composition`
- Encounter state moves to `READY`
- Doctor's queue (Screen 5) shows the patient as "Ready"

This is also when **reminder messages** fire from the WhatsApp scheduler:
- 12h before appointment: gentle reminder
- 2h before appointment: final reminder

---

### Screen 5 — Doctor OPD Queue
**Doctor surface, desktop or tablet.**

**When it appears:** doctor sits down at consult desk in the morning. Opens MedClump. This is their landing screen.

**State of the Encounters shown:** ANY state. The queue is a list of all today's appointments regardless of state.

**Who's using it:** the OPD doctor.

**What it does:** lists today's patients in appointment-time order. Per patient: name, age/sex, appointment time, intake status (Ready ✓ / In progress / Not started), action button (Start consult / Resend link / View).

**What it does NOT do:** allow appointment creation, allow walk-in capture, or anything other than "open a patient."

**Triggers next screen:** tapping "Start consult" on a patient transitions Encounter to `IN_CONSULT` and opens Screen 6.

**Cursor wiring:**
- Route: `/opd/doctor/queue`
- Backend: `GET /api/v1/opd/doctor/today` → returns all Encounters for this Practitioner today
- Each row shows the OPD state badge from the design system
- "Start consult" → `POST /api/v1/opd/encounters/:id/consult/open` (transitions to IN_CONSULT, writes Provenance with doctor as agent) → redirects to Screen 6

---

### Screen 6 — Doctor Consult View (THE HERO of the doctor side)
**Doctor surface, desktop or tablet.**

**When it appears:** doctor clicked "Start consult" on a patient from Screen 5. This is where the actual clinical work happens.

**State before:** `READY` (or `EXPIRED` if patient didn't fill intake but walked in anyway)
**State during:** `IN_CONSULT`
**State after:** `PRESCRIBED` (when doctor signs in Screen 7 or 8)

**Who's using it:** doctor with patient sitting in front of them. 5-15 minutes per consult.

**What it does:** the three-layer screen.
- **Left column:** the patient's intake — AI-extracted structured summary with "what we have / what we're missing." Doctor scans this in 30 seconds. Can flip to patient's raw words.
- **Middle column:** live consult capture. Doctor talks to patient, recording runs, transcript builds, AI extracts findings in real-time.
- **Right column:** doctor's draft — notes, prescription items, investigations. AI pre-fills suggestions based on intake + consult. Doctor edits.

**What it does NOT do:** finalize anything. Nothing is signed until the doctor taps "Sign & send." This screen is the workspace; signing happens via Screen 7 or 8.

**Where the precedence rule lives:** when AI extracted X from intake but doctor types Y in their notes, the "Doctor's input takes precedence" chip appears. Small, informative, never alarming.

**Triggers next screen:**
- Doctor taps "Open prescription writer" → Screen 7 (digital prescription, focused view)
- Doctor taps "📷 Photograph paper prescription" → Screen 8 (paper photo + OCR)
- Doctor can sign directly from Screen 6's right column without opening 7 or 8 if the draft is complete

**Critically:** Screen 6 is where 80% of consult time is spent. Screens 7 and 8 are *focused tools* for the prescription step — you can sign without leaving Screen 6, but if the doctor wants more room for prescription work, they open one of the two.

**Cursor wiring:**
- Route: `/opd/doctor/consult/:encounterId`
- Backend reads on open:
  - `GET /api/v1/opd/encounters/:id` (encounter + state)
  - `GET /api/v1/opd/encounters/:id/intake-summary` (the AI-extracted Composition from intake)
  - `GET /api/v1/opd/encounters/:id/intake-audio` (links to original audio Media if doctor wants to listen)
- Recording uses shared audio capture with `sessionType: 'opd-consult'`
- Auto-save every 5s: `PATCH /api/v1/opd/encounters/:id/consult` (draft notes + draft prescription)
- Real-time extraction: streaming Deepgram → GPT → updates right column suggestions

---

### Screen 7 — Prescription Writer (Focused View)
**Doctor surface, desktop or tablet.**

**When it appears:** doctor wants more space to work on prescription specifically. Optional — doctor can sign directly from Screen 6. Screen 7 is the "I need to focus on this" expansion.

**State:** `IN_CONSULT` (doesn't transition until sign)
**State after sign:** `PRESCRIBED`

**Who's using it:** doctor focusing on prescription work.

**What it does:** dedicates the full screen to prescription building — medication search with autocomplete, dosage builders, allergy checks, drug interaction warnings, AI suggestions based on diagnosis. The right column shows safety checks (allergies, interactions, completeness).

**What it does NOT do:** capture audio (that's still happening from Screen 6 in the background if the doctor left it recording). This is a focus tool, not a separate workflow.

**Triggers next screen:**
- Sign → state `PRESCRIBED` → returns doctor to Screen 5 (queue) for the next patient
- Cancel/back → returns to Screen 6 with prescription preserved as draft

**Cursor wiring:**
- Route: `/opd/doctor/consult/:encounterId/prescription`
- Same backend as Screen 6 for the prescription draft
- Drug autocomplete: from clinical dictionary (existing IPD module)
- Allergy check: cross-reference patient's intake allergies against prescribed drugs
- Drug interaction check: cross-reference against patient's current meds (from intake + history)
- Sign: `POST /api/v1/opd/encounters/:id/prescription/sign`
  - Creates `MedicationRequest` resources (one per drug)
  - Creates visit `Composition` (signed)
  - Writes `Provenance` (canonical signing event)
  - Transitions Encounter to `PRESCRIBED`
  - Enqueues WhatsApp visit summary delivery

---

### Screen 8 — Photo-of-Paper-Prescription Flow
**Doctor surface, mobile or tablet.**

**When it appears:** doctor wrote the prescription on paper. Taps "📷 Photograph paper prescription" from Screen 6 or 7. This is the **first-class alternative** to Screen 7 — not a fallback.

**State:** `IN_CONSULT`
**State after sign:** `PRESCRIBED`

**Who's using it:** doctor who prefers paper. Many Indian doctors do.

**What it does:** three sub-frames in one flow.
- **Frame 1 — Capture:** camera viewfinder, capture paper prescription
- **Frame 2 — OCR Review:** OCR'd content shown as structured prescription with confidence indicators. Low-confidence fields highlighted for review. Doctor edits as needed.
- **Frame 3 — Signed:** card transitions from amber to green. "Sent to patient via WhatsApp" confirmation.

**What it does NOT do:** replace the digital path. Both Screen 7 and Screen 8 produce the same outcome (signed prescription + visit summary + WhatsApp delivery). The doctor picks based on habit.

**Triggers next screen:** sign → state `PRESCRIBED` → returns doctor to Screen 5.

**Cursor wiring:**
- Route: `/opd/doctor/consult/:encounterId/paper-prescription`
- Camera: browser MediaDevices API
- Upload: `POST /api/v1/opd/encounters/:id/paper-prescription`
  - Stores photo as `DocumentReference`
  - Runs OCR via existing vision module (`server/ocr/openai-vision.mjs`)
  - Returns structured prescription JSON with confidence scores
- Sign: same `POST /api/v1/opd/encounters/:id/prescription/sign` as Screen 7, but evidence chain in Provenance includes the photo DocumentReference

---

### Screen 4 — Patient Portal (Post-visit)
**Patient surface, mobile.**

**When it appears:** patient receives a WhatsApp message after doctor signs. Taps the visit summary link. Also accessible from the original intake link (same magic token, now post-visit).

**State before:** `PRESCRIBED`
**State after:** `COMPLETED` (on first open of portal, OR after 24h silent timeout)

**Who's using it:** patient at home or leaving the clinic. Often shows it to family.

**What it does:** shows the visit summary in patient-friendly Hindi. The doctor's note in human terms. The prescription as structured medication list. Tests to do. Follow-up date. PDF download button. Section to upload prior or future reports.

**What it does NOT do:** allow the patient to modify the signed record. Read-only on clinical content. Patient can only add (upload reports), not edit.

**Triggers next action:**
- Download PDF → server generates PDF, returns
- Upload report → file uploaded → OCR runs → DocumentReference attached to Patient
- (Optional, future) Book follow-up → opens hospital booking flow

**Cursor wiring:**
- Route: `/opd/portal/:magicToken`
- Backend: `GET /api/v1/opd/portal/:token/visit` → returns signed Composition + linked MedicationRequests
- PDF: `GET /api/v1/opd/portal/:token/prescription/pdf` → server renders with hospital letterhead
- Upload: `POST /api/v1/opd/portal/:token/upload` → DocumentReference + async OCR
- On first read: transition to `COMPLETED`
- Magic token remains valid for 30 days post-PRESCRIBED for portal access

---

### Screen 9 — Reception Queue (Stub)
**Reception surface, desktop.**

**When it appears:** reception staff logs in to MedClump. This is their landing screen.

**State of Encounters shown:** all of today's appointments.

**Who's using it:** reception staff.

**What it does:** read-only list of today's patients with intake status. One action: "Resend WhatsApp link" for patients who haven't started. That's it for v1.

**What it does NOT do:** create appointments, manage walk-ins, handle billing. Hospital's existing systems do those.

**Triggers next action:**
- "Resend link" → fires a new WhatsApp message → writes `Communication` resource
- "Send tablet at reception" → opens Screen 10 on a reception tablet, bound to that patient

**Cursor wiring:**
- Route: `/opd/reception/queue`
- Backend: `GET /api/v1/opd/reception/today`
- Resend: `POST /api/v1/opd/reception/encounters/:id/resend-link`

---

### Screen 10 — Tablet-at-Reception Intake
**Reception surface (tablet handed to patient).**

**When it appears:** reception staff hands a tablet to a walk-in or to a patient who didn't fill intake via WhatsApp.

**State of Encounter:** same as Screens 1-3, but pre-authenticated. Patient skips Screen 1 (consent is captured by reception staff verifying identity, then handing over).

**Who's using it:** the patient, but with reception staff nearby.

**What it does:** same intake form as Screen 2 — guided 5 steps, voice + text, offline-first. UI is slightly larger because it's a tablet, not a phone. A small "Hand back to reception when done" prompt at the end.

**Triggers next action:**
- Submit → same flow as Screen 3 → `SUBMITTED` → AI extracts → `READY` → doctor sees patient as Ready in their queue

**Cursor wiring:**
- Route: `/opd/reception/tablet-intake/:encounterId` (no magic token, session is reception-authenticated)
- Same backend endpoints as Screens 2-3
- Reception-staff PIN required to exit (kiosk mode)

---

## Sequence Diagram: The Happy Path

```
Patient                Backend              Doctor              Reception
─────────────────────────────────────────────────────────────────────────
                       Appointment created
                       Encounter: DRAFT
                       WhatsApp invite sent
                       (Communication written)
                       Magic link generated
   ←━━ WhatsApp msg ━━━
                                                                Sees in queue (Screen 9)
   Taps link
   ──────────────→     GET encounter
                       Verifies token
   ←── Screen 1 ─────  (Intake Landing)
   Consents
   ──────────────→     POST /consent
                       Encounter: IN_PROGRESS
                       Consent written
                       Provenance written
   ←── Screen 2 ─────  (Step 1: Chief complaint)
   Records voice
   ──────────────→     POST audio/chunk (×N)
                       Chunks queue, Deepgram transcribes
   ←─── transcript ──
   Done step 1
   ──────────────→     PATCH /intake (step 1 saved)
   ... (steps 2-5) ...
   Reviews (Screen 3)
   Submits
   ──────────────→     POST /intake/submit
                       Encounter: SUBMITTED
                       QuestionnaireResponse: completed
                       AI extraction queued
   ←── Thank you ────
                       GPT extracts → Composition (AI-draft)
                       Encounter: READY
                                                                Sees in queue (Screen 9): Ready
                                            Sees in queue (Screen 5): Ready
                                            Taps Start Consult
                                            ──────────────→ POST /consult/open
                                                            Encounter: IN_CONSULT
                                                            Provenance written
                                            ←── Screen 6 ──
                                            Reviews intake (left col)
                                            Records consult (mid col) [shared audio module]
                                            Drafts prescription (right col)
                                            (Optional: opens Screen 7 or 8)
                                            Signs
                                            ──────────────→ POST /prescription/sign
                                                            Encounter: PRESCRIBED
                                                            MedicationRequests created
                                                            Composition (visit summary): signed
                                                            Provenance written (canonical signing)
                                                            WhatsApp summary queued
   ←━━ WhatsApp summary ━━━
   Taps link
   ──────────────→     GET portal/:token
   ←── Screen 4 ─────  (Patient Portal)
                       Encounter: COMPLETED (on first read)
   Downloads PDF
   ──────────────→     GET /prescription/pdf
   ←── PDF ──────────
   Uploads lab report
   ──────────────→     POST /upload
                       DocumentReference created
                       OCR runs async
   ←── Confirmation ──
```

---

## How Cursor Should Approach Building This

When you hand each piece to Cursor, the order that produces a stable system is:

### Layer 1 — Foundations (build first, nothing depends on these working, but everything depends on these existing)
1. **Feature flags** (PRD 11) — every OPD route gated
2. **IPD smoke tests** (PRD 12) — verify nothing breaks
3. **State machine module** (PRD 1) — used by every screen

### Layer 2 — Shared services (build second, used by multiple screens)
4. **Offline-first audio capture** (PRD 5) — used by Screens 2, 6, 10
5. **AI intake extraction** (PRD 6) — invisible glue between Screens 3 and 5
6. **WhatsApp integration** (PRDs 2, 3) — triggers patient screens, delivered after doctor sign

### Layer 3 — Backend per screen (build third, one per screen's data shape)
7. **Appointment ingestion** (PRD 13) — creates Encounters in DRAFT, triggers Screen 1
8. **Intake form backend** (PRD 4) — backs Screens 1, 2, 3, 10
9. **Doctor consult backend** (PRD 7) — backs Screens 5, 6
10. **Prescription backend** (PRDs 7, 8) — backs Screens 7, 8
11. **Patient portal backend** (PRD 9) — backs Screen 4
12. **Reception backend** (PRD 10) — backs Screen 9

### Layer 4 — Frontend per screen (build fourth)
Use the **screen prompts in `OPD_DESIGN_PROMPTS.md`** for each one. Build in journey order:
13. Screens 1, 2, 3 — patient intake flow
14. Screen 5 — doctor queue
15. Screen 6 — doctor consult (the big one)
16. Screen 7 — digital prescription
17. Screen 8 — paper prescription
18. Screen 4 — patient portal
19. Screens 9, 10 — reception stubs

### Layer 5 — Integration
20. End-to-end test: one Encounter through every screen in order
21. WhatsApp wired up to real BSP (Gupshup/AiSensy)
22. Smoke test on IPD + OPD before any deploy

---

## Reading Map (Which Document For Which Question)

| Question | Document |
|---|---|
| What is OPD, who is it for, what's in scope? | `OPD_CHARTER.md` |
| What order do we build things in? | `OPD_BUILD_PLAN.md` |
| **How do the screens connect into a journey?** | **This document** |
| What does each screen look like? | `OPD_DESIGN_PROMPTS.md` |
| What state can an Encounter be in, and how does it transition? | `OPD_STATE_MACHINE.md` |
| How do we make sure recordings are never lost? | `OPD_OFFLINE_SPEC.md` |
| How do we keep IPD safe while building OPD? | `OPD_NON_REGRESSION.md` |
| What do I paste into Cursor for each feature? | `OPD_PRDS.md` |

---

## A Note On Screen 6 — The Consult View

You asked specifically about this one, so calling it out.

Screen 6 is the **fulcrum** of the OPD product. Everything before it (Screens 1-3) is patient preparation. Everything after it (Screens 4, 7, 8) is patient delivery or doctor's focused tools. Screen 6 is where the actual clinical decision happens.

It's also where the three core principles of the product become visible at once:
1. **AI generates → Human verifies → System records.** Left column shows AI-generated intake; doctor's right column shows their verification; the sign-off records it.
2. **Doctor's signed input is canonical.** The precedence chip lives here. The conflict resolution happens here.
3. **The patient's words are evidence, not authority.** The "Show her exact words" tab in the left column makes the patient's voice accessible without giving it authority over the doctor's judgment.

If you build only one screen perfectly, build this one. Everything else is the supporting infrastructure for what happens on this single screen.

That's why it gets the "HERO" label, why it has the most detailed screen prompt in `OPD_DESIGN_PROMPTS.md`, and why the build order recommendation puts it later in the sequence — it depends on intake + offline audio + AI extraction + prescription backend all being solid first. You don't want to be debugging Deepgram while polishing the three-column layout.
