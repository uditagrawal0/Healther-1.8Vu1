# Healther OPD — QA checklist (per screen)

Used by the browser-use QA subagent. Each canonical screen has a list of "must see" items + "must not see" items. The agent navigates, screenshots, and reports.

Reference shots: `frontend/opd-design-system/screenshots/`

---

## Screen 1 — Intake Landing  ·  `/healther/opd/intake?token=<token>`

**Mockup:** `frontend/opd-design-system/OPD Intake Landing.html`

Must see:
- Big "Namaste" / hospital greeting in serif/display type
- Doctor name + time slot
- Trust copy in Hindi by default (with EN/हिं toggle inside the header)
- Two consent checkboxes (recording + WhatsApp)
- Single primary CTA: "Shuru karein" / "Start" depending on lang
- No layout shift on language toggle

Must NOT see:
- Raw JSON or `{"items":[...]}` anywhere
- A floating EN/हिं pill on top of the header chrome (must be inline in header)
- Any "MedClump" branding
- Console errors in DevTools

---

## Screen 2 — Intake Form Step N  ·  `/healther/opd/intake/step/1?token=<token>`

**Mockup:** `frontend/opd-design-system/OPD Intake Step 2.html`

Must see:
- Step badge "Step N of 5"
- Question prompt in big text
- Voice mic button center-stage (large, friendly, AnimatedRecording / Idle states)
- "Or type" link
- Skip + Save & exit secondary actions
- Live caption appearing under the mic while recording (interim → final)
- A pulsing red ring around the mic while recording
- A waveform of bars while recording

Must NOT see:
- Mic that doesn't respond to clicks
- No visible state change on click (recording must be obvious)
- Caption that never updates

---

## Screen 3 — Intake Review  ·  `/healther/opd/intake/review?token=<token>`

**Mockup:** `OPD Intake Review.html`

Must see:
- "What we have" sections with structured rows (chief complaint, history, allergies, etc.)
- "What's missing" with dashed-border cards
- Optional report upload section
- Big "Submit" CTA at bottom

Must NOT see:
- Raw JSON in any "what we have" row
- Empty arrays rendered as `[]`
- A row that says `{"items":[]}`

---

## Screen 4 — Patient Portal  ·  `/healther/opd/portal?token=<token>`

**Mockup:** `Patient Summary.html`

Must see:
- "Aapki visit ka summary" (Hindi default)
- Doctor's note paragraph
- Prescription medications as structured rows (name, dose, timing, duration)
- Tests/investigations list
- Follow-up date
- PDF download button
- Optional report upload area

Must NOT see:
- Edit buttons on clinical content (read-only)
- A 404 or "Token expired" page when token is valid

---

## Screen 5 — Doctor Queue  ·  `/healther/opd/doctor/queue`

**Mockup:** `Doctor OPD Queue.html` (renders `queue.jsx`)

Must see:
- Today's date in header
- List of patient rows: time, avatar, name, age/sex, state badge (DRAFT/IN_PROGRESS/READY/IN_CONSULT/COMPLETED)
- For READY rows: "Start consult" CTA
- For DRAFT rows: "Resend link" or similar
- Preview lines under each name (chief complaint snippets)

Must NOT see:
- Empty page (must show seeded patients)
- Rows where the state badge doesn't match the action button

---

## Screen 6 — Consult View (canonical, 3-column)  ·  `/healther/opd/doctor/consult/<encounterId>`

**Mockup:** `OPD Consult View.html` (renders consult-shell + consult-intake + consult-live + consult-draft + consult-app)

Must see:
- Sidebar with up-next patients
- Patient header strip with name, age/sex, MRN, encounter ID, context chips (Telmisartan, no allergies, family h/o, BMI, locality)
- Three columns: AI Intake Summary | Live Capture | Doctor's Draft
- Bottom bar with mic + sign actions
- Sign button "Sign & send to patient"

Must NOT see:
- Raw `{"items":[]}` anywhere in the intake column
- The language pill overlapping "General Medicine" chip
- A 4-phase top bar (that's Screen 6′)
- A draft column showing no medications

---

## Screen 6′ — Consult View Tablet (4-phase)  ·  `/healther/opd/doctor/consult-tablet/<encounterId>`

**Mockup:** `ui_kits/doctor_consult/index.html`

Must see:
- 4-phase top stepper: Pre-consult review · Record consult · AI draft Rx · Signed
- Queue rail on left
- Patient strip at top
- Main workspace changes per phase

Must NOT see:
- The 3-column layout
- A "this is screen 6" duplicate

---

## Screen 7 — Prescription Writer  ·  `/healther/opd/doctor/consult/<id>/prescription`

**Mockup:** `Prescription Writer.html`

Must see:
- Focused full-screen prescription canvas
- Medication search with autocomplete
- Dosage builder
- Allergy / interaction check panel on right
- Approve & sign CTA

Must NOT see:
- Mic in this view (mic stays on Screen 6)
- A "back to consult" button that's broken

---

## Screen 8 — Photo Prescription Flow  ·  `/healther/opd/doctor/consult/<id>/paper`

**Mockup:** `Photo Prescription Flow.html`

Must see:
- 3 sub-frames: Capture → OCR Review → Signed
- Camera viewfinder placeholder in Capture
- Low-confidence highlights in OCR Review

Must NOT see:
- A broken camera permission flow

---

## Screen 9 — Reception Queue  ·  `/healther/opd/reception/queue`

**Mockup:** `Reception OPD Queue.html`

Must see:
- Read-only list of today's patients
- "Resend WhatsApp link" buttons per row
- "Send tablet at reception" affordance
- Status badges matching the state

Must NOT see:
- Edit buttons on appointment fields (read-only)
- Empty page when seeded

---

## Screen 10 — Tablet-at-Reception  ·  `/healther/opd/reception/tablet-intake/<encounterId>`

**Mockup:** `Tablet Intake Step 3.html`

Must see:
- Same intake form, larger touch targets
- "Hand back to reception when done" prompt

Must NOT see:
- A small-phone layout (must be tablet-sized)

---

## Bonus — Diagnostic page  ·  `/healther/opd/health`

Must see:
- "Healther OPD · Diagnostic" header
- System, Feature Flags, Env, Screen reachability, API health, Recent encounters, Recent errors sections
- Green/red badges for each check
- A "Run smoke tests" button
- A "Reset demo data" button

Must NOT see:
- All checks red (means seeding is broken)
- The page never refreshing
