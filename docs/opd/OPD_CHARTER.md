# Healther OPD — Project Charter

> **Master reference for OPD surface.** Sits alongside the IPD `PROJECT_CHARTER.md`. Same product, same codebase, same backend. New surface for outpatient flow.

---

## 1. Product Identity

**Name:** Healther OPD (Outpatient Department surface)
**Position:** The fifth surface in the Healther OPD product family. Bedside tablet, Doctor mobile, Nurse dashboard, Admin panel were the four IPD surfaces. **OPD adds patient-facing intake + doctor consult + patient portal as a connected new surface group.**
**One-line pitch:** Patients fill clinical intake from home on WhatsApp. Doctors see structured, AI-extracted history before the patient walks in. The consult itself is captured, prescriptions are written (digitally or by photo), and the entire visit becomes a signed clinical record the patient can access afterwards.

---

## 2. Why OPD as a separate surface, in the same codebase

OPD is to IPD what a clinic visit is to a hospital admission — different ceremony, same clinical bones. The decision (locked):

**One codebase. Two surface groups (IPD, OPD). Shared backend.**

Reuse from IPD (1:1, no changes):
- STT pipeline (Deepgram)
- AI extraction layer (GPT for structured, Claude for summaries)
- OCR (vision models for prescriptions, lab reports)
- Medplum backend, FHIR resource model, audit/provenance chain
- PII redaction
- Clinical dictionary
- Design system, components, design tokens

New in OPD:
- Patient-facing intake form (web, mobile, link-based)
- WhatsApp integration (Gupshup or AiSensy → Meta Cloud API)
- Doctor's OPD consult view
- Patient portal (post-visit read-only)
- Reception/queue surface (stubbed in v1)

**Non-negotiable constraint:** OPD must not break IPD. Feature flags, separate API namespace, separate FHIR profile fields where structures diverge, smoke tests on every deploy.

---

## 3. Core Principle (Reaffirmed + Extended)

The IPD core principle still applies:

> **AI generates → Human verifies → System records.**

OPD adds a second principle, equally non-negotiable:

> **The doctor's signed input is canonical. Everything else is supporting evidence.**

When information conflicts between patient intake, AI extraction, consult capture, and doctor's confirmed entry — the doctor wins. Always. The product makes this visible (small "Doctor's input takes precedence" chip when AI surfaces a conflict), but it never gets in the doctor's way.

---

## 4. The Two Halves of OPD

OPD is honestly two products sharing infrastructure. Treat them as cousins, not twins.

### Patient-facing half (consumer product)
- **Who:** the patient, on their own phone (or a reception tablet)
- **When:** before they arrive, or in the waiting room
- **Why:** capture history once, in the patient's own voice/language, so the doctor's 10-minute consult isn't 8 minutes of question-asking
- **Constraints:** anxious user, untrained, often elderly, sometimes barely literate, 4G connection, ambient noise, code-switching mid-sentence
- **Success metric:** completion rate (% of patients who finish intake before consult)

### Doctor-facing half (clinical productivity tool)
- **Who:** the OPD doctor
- **When:** during a 5–15 minute consult
- **Why:** review intake fast, capture the consult, write/photograph prescription, sign and move to next patient
- **Constraints:** time-pressured, habit-driven, paper-first muscle memory, skeptical of AI
- **Success metric:** time-to-prescription-signed + doctor NPS

The product earns its keep at the **handoff between these two halves**. The doctor consult screen must show, simultaneously and clearly: patient's own words, AI extraction, doctor's confirmed version.

---

## 5. Scope — V1 (OPD Pilot)

### In scope
- Patient intake via WhatsApp link (voice + text + form)
- Full medical history intake form (allergies, current meds, prior conditions, family hx, social hx)
- Partial completion is normal: form shows clearly what's filled and what's empty
- Tablet-at-reception fallback (same form, no link needed)
- Offline-first audio capture (local persistence, sync on connect)
- Resume-from-anywhere within 7-day window (magic link)
- AI extraction of intake into structured clinical form (AI-draft amber state, doctor reviews)
- Doctor OPD consult view (three layers: patient words / AI extraction / doctor's draft)
- Live consult capture (reuses IPD live-capture component)
- Photo-of-paper-prescription as a **first-class path** with OCR → digital prescription
- Digital prescription writer with AI suggestions based on intake + consult + history
- Doctor sign-off with Provenance trail
- Patient portal: post-visit summary + prescription PDF (read-only, link-delivered via WhatsApp)
- Patient can upload prior reports / future reports anytime (lab results, scans) → OCR adds to record
- Encounter state machine (DRAFT → IN_PROGRESS → SUBMITTED → READY → IN_CONSULT → PRESCRIBED → COMPLETED, plus ABANDONED/EXPIRED)
- "Doctor opened intake at HH:MM" trace (visible only to doctor + audit, never to patient)
- Conflict detection between intake claims and consult statements (surfaced as chips)

### Stubbed in V1, built later
- **Reception surface.** Stubbed: a basic queue page exists but no full clinic-admin workflows. Reception staff use the existing hospital system + our minimal queue.
- **SMS fallback.** WhatsApp-only for v1. SMS later.
- **Email delivery.** Not in v1.

### Explicitly out of scope (V1)
- Online appointment booking (we integrate with hospital's existing system or accept walk-ins)
- Payment / billing flows
- Pharmacy integration for prescription fulfillment
- Direct EMR write-back (V1 is FHIR-internal + PDF export)
- Telemedicine / video consult
- Multi-doctor consultations in a single OPD visit
- Specialty-specific intake forms (general intake for v1, specialty templates in v2)
- Real-time symptom triage / clinical decision support
- Family member proxy intake (patient does their own intake in v1)

### V2+ roadmap
- Reception clinic-admin full surface (queue management, walk-ins, link resend, intake-on-tablet)
- SMS + email channels
- Specialty intake templates (cardiology, derm, ortho, peds, OB-GYN)
- Symptom triage at intake time ("your symptoms suggest urgency — please go to ER")
- Pre-visit lab ordering ("we'd like you to get these tests done before your appointment")
- Patient longitudinal record view across all visits
- Family proxy intake (with consent)
- Integration with national digital health stack (ABDM, Ayushman Bharat Health ID)
- Pharmacy e-prescription handoff

---

## 6. The Three OPD Surfaces

| Surface | Device | Primary user | Core job |
|---|---|---|---|
| **Patient intake (web)** | Patient's mobile (or reception tablet) | The patient | Submit clinical history pre-visit, in own voice/language |
| **Doctor OPD consult** | Doctor's desktop/laptop or tablet in consult room | OPD doctor | Review intake, capture consult, write/photograph prescription, sign |
| **Patient portal (web)** | Patient's mobile, post-visit | The patient | Read visit summary, download prescription, upload prior reports |

**Stubbed:**
| Surface | Status |
|---|---|
| **Reception queue** | Minimal stub — see-only list of today's patients, "resend intake link" button |

---

## 7. Technical Architecture (OPD-specific additions)

OPD reuses the entire IPD stack (Medplum, Deepgram, GPT + Claude, AWS Mumbai). What's new:

### New backend orchestration modules
```
server/opd/
  intake.mjs            ← intake form submission, state transitions
  whatsapp-webhook.mjs  ← inbound from WhatsApp (Gupshup/AiSensy webhook)
  whatsapp-outbound.mjs ← outbound template messages
  consult.mjs           ← consult-time orchestration (intake context for doctor)
  prescription.mjs      ← prescription writing + OCR-of-paper handling
  patient-portal.mjs    ← patient-side read endpoints (magic-link auth)
  reception-queue.mjs   ← stub queue endpoints
  state-machine.mjs     ← Encounter state transitions, Provenance writes
```

### New API namespace
- `/api/v1/opd/*` — all OPD-specific routes
- `/api/v1/ipd/*` — existing IPD routes (untouched)
- `/api/v1/shared/*` — STT, AI extraction, OCR (already exist, now namespaced)

### New FHIR resource usage (additions to existing model)
| FHIR Resource | OPD usage |
|---|---|
| `Appointment` | OPD appointment slot (existed for IPD admit; primary use now in OPD) |
| `Encounter` | OPD visit. `class = AMB` (ambulatory), no `Location` bed reference |
| `QuestionnaireResponse` | Patient's intake form submission |
| `Composition` | Visit summary, prescription document |
| `MedicationRequest` | Prescription items (one per drug) |
| `DocumentReference` | Photo of paper prescription, uploaded reports |
| `Media` | Patient intake audio clips, consult audio |
| `Communication` | WhatsApp messages sent/received |
| `Consent` | Patient consent to recording + WhatsApp messaging |
| `Provenance` | Doctor signatures (every state transition) |
| `AuditEvent` | All AI actions, all link opens, all data access |

### WhatsApp integration choice
**Provider:** Gupshup or AiSensy (Indian providers, batteries-included for India). Final pick deferred but tracked as open question.

**Why not direct Meta Cloud API:** Cheaper but more operational overhead. Templates, opt-in compliance, retry logic — all easier through an Indian BSP that knows the local market. We can migrate later if cost matters.

**Templates needed (pre-approved by Meta):**
1. Intake link delivery: "Hi {{name}}, please share your medical history before your appointment with Dr. {{doctor}} tomorrow. Tap to start: {{link}}"
2. Intake reminder (12h before): "Reminder: your appointment is at {{time}} tomorrow. Please complete your intake: {{link}}"
3. Final reminder (2h before): "Your appointment with Dr. {{doctor}} is in 2 hours."
4. Visit summary delivery: "Your visit summary and prescription from today's appointment are ready: {{link}}"

### Offline-first audio capture (the spec you flagged as critical)
**Requirement:** A recording must never be lost due to network issues.

**Approach (full detail in `OPD_OFFLINE_SPEC.md`):**
1. Audio captured via browser MediaRecorder API → encoded chunks held in IndexedDB
2. Service Worker manages an upload queue with exponential backoff
3. Each chunk has a deterministic ID (session UUID + chunk index) so duplicates are idempotent server-side
4. UI shows "Saved locally, will upload when connected" — never an error state
5. On reconnect, queue drains automatically
6. On app close mid-recording, IndexedDB persists; on reopen with same session token, queue resumes
7. Server-side: chunks reassembled by session UUID, transcribed in order, AI extraction runs on assembled transcript

This applies to **both** patient intake and doctor consult capture.

---

## 8. The Encounter State Machine (Locked)

```
DRAFT          → Encounter created, intake link sent, patient hasn't tapped
IN_PROGRESS    → Patient opened link, has saved partial data
SUBMITTED      → Patient finished intake, AI extraction queued
READY          → AI extraction complete, awaiting doctor review/consult
IN_CONSULT     → Doctor opened encounter (consult started)
PRESCRIBED     → Doctor signed prescription, encounter finished from clinical side
COMPLETED      → Patient opened summary OR 24h elapsed silently
ABANDONED      → Patient never finished intake (7-day timeout from DRAFT)
EXPIRED        → Appointment time passed without intake (informational only)
```

Allowed transitions:
- `DRAFT → IN_PROGRESS → SUBMITTED → READY → IN_CONSULT → PRESCRIBED → COMPLETED`
- `DRAFT → ABANDONED` (after 7d)
- `DRAFT → EXPIRED` (appointment time passed)
- `IN_PROGRESS → ABANDONED` (7d from last activity)
- `READY → IN_CONSULT` requires doctor auth + role check
- `IN_CONSULT → PRESCRIBED` requires doctor signature (Provenance write)

Every transition is a `Provenance` resource. Every AI action within a state is an `AuditEvent`. Full detail in `OPD_STATE_MACHINE.md`.

---

## 9. Precedence Model (When Sources Conflict)

Information ranked by authority:

1. **Doctor's signed prescription / plan** — canonical, immutable except via formal amendment
2. **Doctor's confirmed consult findings** — signed in same session
3. **Doctor's edits to AI-extracted intake** — acknowledged, but not the prescription
4. **AI-extracted structured intake** — draft, never signed
5. **Patient's raw intake transcript / form** — evidence, never authoritative

UI marker: when an AI/intake conflict surfaces against a doctor's input, a small chip appears: `Doctor's input takes precedence`. Tappable to see the conflicting source. Never alarming, just informative. Added as a named pattern in the design system.

---

## 10. Compliance & Trust (OPD-specific additions)

### Consent (NEW for OPD)
Patient consent now happens **at intake initiation**, not at admission. Two distinct consents:
1. **Consent to recording** (voice intake, consult audio): explicit, mic-icon visible, can be revoked any time
2. **Consent to WhatsApp communication** (link delivery, reminders, summary delivery): explicit opt-in, required by DPDP

Both consents recorded as FHIR `Consent` resources, linked to the `Patient`.

### Data residency
Same as IPD: all data in AWS Mumbai region. WhatsApp message content via Indian BSP (Gupshup/AiSensy) stays in India by default.

### Patient access to own record
NEW in OPD: patient has read-only access to their own record via magic-link portal. They can:
- See their visit summary
- Download prescription PDF
- See their submitted intake (their own words + structured form)
- Upload additional reports

They cannot:
- See doctor's private notes (if any are marked private)
- See audit logs
- See other patients' data
- Modify the signed visit record

---

## 11. The 10 OPD Screens (Pilot Prototype Scope)

Mirrors the IPD 18-screen approach. OPD is smaller in v1 because the reception surface is stubbed.

### Patient surface (4 screens)
1. Intake landing / consent (mobile, opened from WhatsApp link)
2. Intake form — guided multi-step with voice option (mobile)
3. Intake review & submit (mobile)
4. Patient portal — visit summary + prescription + upload reports (mobile)

### Doctor OPD surface (4 screens)
5. Doctor OPD queue — today's patients with intake status
6. Doctor consult view — three-layer (intake / live capture / draft)
7. Prescription writer — digital prescription with AI suggestions
8. Photo-of-paper-prescription flow — capture → OCR → review → sign

### Reception surface (stubs, 2 screens)
9. Reception queue (stub) — see today's patients, "resend link" button
10. Tablet-at-reception intake — same form as patient mobile, no link needed

Full screen specs in `OPD_DESIGN_PROMPTS.md`.

---

## 12. Design Language

**No new design language.** Reuse "Calm Clinical" as-is.

**New named patterns** added to the design system:
- **Intake progress bar** — five-step horizontal indicator at top of intake flow, with empty-step vs filled-step states
- **"What we have / what we're missing" pattern** — for intake review and doctor's intake review panel: filled fields shown in normal style, empty/missing fields shown with a soft hairline border and "Not provided" label in `--text-tertiary`. No alarm color, just visual honesty.
- **"Doctor's input takes precedence" chip** — small informative chip, neutral styling, tappable for context
- **"Saved locally" indicator** — subtle inline state for offline-mode recording, never an error
- **Patient-side type scale** — same scale, but `--text-md` (18px) becomes the base (not minimum) because patients read on phones, sometimes elderly, sometimes anxious. Body never below 18px in patient flows.
- **Patient-side touch targets** — 52px primary actions (vs 48px on clinician surfaces) because patient phones are smaller and reach is harder.

---

## 13. Build Philosophy (OPD)

1. **Reuse aggressively for clinical surfaces.** Doctor consult view shares 70%+ of its component library with IPD live capture + AI review.
2. **Design fresh for patient surfaces.** Patient intake is a different cognitive product. Don't try to make it look like the bedside tablet.
3. **State machine before screens.** Lock the transitions, then design the UI to make state visible.
4. **FHIR shapes from day one.** Same as IPD — mock data is fine, but it's FHIR-shaped.
5. **Offline-first for all audio capture.** No exceptions.
6. **Feature-flag everything for IPD safety.** Every OPD route, every shared-code change, behind a flag. IPD must continue working on every commit.

---

## 14. Decision Log (OPD-specific)

| Date | Decision | Rationale |
|---|---|---|
| 2026-04-22 | One codebase, two surface groups (IPD + OPD) | Massive shared infra (AI, FHIR, audit, design system); separate repo would duplicate the hard parts |
| 2026-04-22 | OPD must not break IPD; feature flags + namespacing | IPD pilot value is real; cannot regress while shipping OPD |
| 2026-04-22 | Doctor's signed input is canonical (precedence rule) | Resolves all conflicts between intake / AI / consult / doctor input; legally and clinically correct stance |
| 2026-04-22 | Photo-of-paper-prescription is a first-class path, not fallback | Indian doctors write on paper habitually; respecting this is the only way to get adoption |
| 2026-04-22 | WhatsApp-only in v1, SMS later | Reduces v1 scope; WhatsApp covers vast majority of Indian smartphone users |
| 2026-04-22 | Full medical history intake form, partial completion is normal | Capture maximum useful info, show missing fields clearly to doctor; doctor decides what's important to ask |
| 2026-04-22 | Reception surface stubbed in v1 | Existing hospital systems handle most reception workflows; minimal queue is enough |
| 2026-04-22 | Hospital booking system primary, Healther OPD reception fallback | Most pilot hospitals already have appointment systems; we integrate, not replace |
| 2026-04-22 | Offline-first audio capture, IndexedDB + Service Worker queue | Recording loss is unacceptable; must survive bad networks gracefully |
| 2026-04-22 | Gupshup or AiSensy for WhatsApp (deferred final pick) | Indian BSPs reduce operational overhead vs direct Meta Cloud API |

---

## 15. Open Questions

- [ ] WhatsApp BSP final choice: Gupshup vs AiSensy vs Meta direct
- [ ] Pilot hospital identified for OPD? (may differ from IPD pilot hospital)
- [ ] Hospital booking system at pilot site — what's the integration shape (API? CSV? manual entry?)
- [ ] Specialty for OPD pilot — general medicine OPD, or another specialty?
- [ ] Volume expectation — patients/day, helps size infrastructure and AI cost estimates
- [ ] Doctor's preferred device for OPD consult — desktop with second monitor, single laptop, tablet?
- [ ] Prescription template format — does the pilot hospital have a required format / letterhead?
- [ ] Language support — Hindi + English at launch confirmed; any regional language needed (Marwari, given Jodhpur deployment)?
- [ ] Consent flow — DPDP requires explicit opt-in; what's the legal language we use, who reviews it?
- [ ] Magic link expiry policy — 7 days is current default, confirm
- [ ] Patient upload size limits — for prior reports, scans (image vs PDF, MB caps)
- [ ] Reception surface — when does it get built? V1.5 or V2?

---

## 16. Glossary (OPD additions)

- **OPD** — Outpatient Department (walk-in / scheduled clinic visits, not admitted patients).
- **BSP** — Business Solution Provider (for WhatsApp Business API; Gupshup, AiSensy, Twilio).
- **Intake** — Pre-visit clinical history submitted by the patient.
- **Consult** — The actual face-to-face encounter with the doctor.
- **Magic link** — Token-based authentication URL sent via WhatsApp; no password required.
- **AMB** — Ambulatory; FHIR `Encounter.class` code for outpatient visits.
- **ABDM** — Ayushman Bharat Digital Mission (India's national digital health framework).
- **QuestionnaireResponse** — FHIR resource for patient's submitted intake.
