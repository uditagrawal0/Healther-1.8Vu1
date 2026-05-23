# Healther IPD — Project Charter

> **Master reference document.** Single source of truth for product vision, scope, architecture, and decisions. Update this file whenever a significant decision is made.

---

## 1. Product Identity

**Name:** Healther IPD (Inpatient Department wedge)
**Tagline:** AI Bedside Clinical Memory — for every bed, every shift, every patient.
**Form factor:** Mounted Android tablet per hospital bed + companion apps for doctors, nurses, and admins.

**One-line pitch:** Every hospital bed gets a tablet that listens, sees, and remembers — turning rounds, reports, and handoffs into a continuously updated clinical record that doctors review and sign in seconds.

---

## 2. The Problem We're Solving

Inpatient medicine runs on institutional memory that doesn't exist on paper. Between shift changes, rounds, specialist consults, and family conversations, critical information is lost or repeated. Doctors spend 30–40% of their time on documentation that happens *after* the clinical moment, often from memory, often incomplete. Nurses carry what happened on their shift in their heads. Families get inconsistent updates.

**The gap:** there is no persistent, structured, real-time memory of what happens to a patient between their admission and their discharge.

**What we build:** a bedside device that captures the clinical moments as they happen, structures them with AI, and lets clinicians verify and sign off — producing a living record that any authorized clinician can trust.

---

## 3. Core Principle (Non-negotiable)

> **AI generates → Human verifies → System records.**

Nothing enters the patient record without clinician sign-off. The AI drafts; the clinician signs. This is the ethical, legal, and clinical spine of the product.

Every UI pattern, every data flow, every workflow must reinforce this principle. It is also what makes the product defensible with regulators, insurers, and litigators.

---

## 4. Target Users & Deployment

**Primary users (pilot):**
1. **Doctors** — review AI drafts, approve/edit, generate notes, handoff summaries.
2. **Nurses** — capture events, flag concerns, monitor multiple beds.
3. **Hospital admins** — oversight, audit, compliance, usage analytics.

**Deployment context:**
- **Geography:** India (starting).
- **Language:** Hindi + English. Speech-to-text must handle code-switching ("Hinglish") common in Indian clinical settings.
- **Pilot ward:** General medicine (default). Expandable to ICU, post-surgical in V2.
- **Scale:** One tablet per bed. Typical ward = 20–40 beds.
- **Network:** Must work offline; sync when connected.

---

## 5. Scope — V1 (Pilot)

### In scope
- Patient assignment to bed
- Audio capture with live transcription (Hindi + English)
- AI extraction: symptoms, vitals (spoken), medications, plans, referrals
- Photo capture (wounds, charts, prescriptions)
- PDF/image upload for reports
- AI-generated event summaries, daily summaries, doctor note drafts
- Doctor review + sign-off workflow
- Chronological timeline per patient
- Filter timeline by meds / symptoms / tests / procedures
- Daily handoff view (what changed, active problems, pending tasks, next steps)
- Trend view (vitals over time with AI narration)
- Four surfaces: bedside tablet, doctor mobile, nurse station dashboard, admin web panel
- Role-based access (doctor / nurse / admin)
- Consent capture indicator (recording active banner)
- Offline mode with sync-on-connect

### Explicitly out of scope (V1)
- Always-on passive camera monitoring (V2)
- Specialty-specific templates beyond general medicine (V2)
- Direct EMR write-back (V1 is copy-to-clipboard + PDF export)
- Billing / insurance workflows
- Patient-facing views
- Pharmacy integration
- Lab system integration (uploads only in V1)
- Multi-hospital tenant management (single-hospital pilot only)

### V2+ roadmap (documented, not built now)
- Passive monitoring toggle (fall detection, seizure detection)
- Specialty templates (ICU scoring, post-op checklists)
- Direct FHIR interoperability with hospital EMR
- Family-facing summary view (with consent)
- Clinical decision support hooks
- Multi-language expansion (Tamil, Telugu, Marathi, Bengali)

---

## 6. The Four Surfaces (Product Architecture)

The product is **one system with four views**. Same data, same design language, different contexts.

| Surface | Device | Primary user | Core job |
|---|---|---|---|
| **Bedside tablet** | Mounted 10" Android tablet | Any clinician at bedside | Capture, review, sign |
| **Doctor mobile** | Phone (Android/iOS) | Doctors on rounds | Glance, approve, draft notes |
| **Nurse station dashboard** | Desktop/large tablet | Nurse in charge, shift lead | Multi-bed oversight, flags |
| **Admin web panel** | Desktop browser | Hospital admin, compliance | Usage, audit, devices, reports |

**Shared across all surfaces:**
- Design system (colors, typography, components)
- Patient context header
- AI-draft / approved visual language
- FHIR data model
- Auth and permissions

---

## 7. Technical Architecture (High Level)

```
┌──────────────────────────────────────────────────────────┐
│                    CLIENT LAYER                          │
│  Bedside Tablet │ Doctor Mobile │ Nurse Dash │ Admin Web │
│              (React / React Native)                      │
└────────────────────────┬─────────────────────────────────┘
                         │  FHIR REST / WebSocket
┌────────────────────────▼─────────────────────────────────┐
│                    AI LAYER                              │
│   Deepgram API     → streaming STT (Hindi/English)       │
│                      speaker diarization                 │
│   GPT (OpenAI)     → real-time structured extraction     │
│                      symptoms, meds, vitals, plan items  │
│   Claude (Anthropic) → event/daily/handoff summaries     │
│                      SOAP note drafts, clinical prose    │
│   Textract + vision → OCR (reports, prescriptions)       │
│   PII redaction layer between clients and LLMs           │
└────────────────────────┬─────────────────────────────────┘
                         │
┌────────────────────────▼─────────────────────────────────┐
│              MEDPLUM (Backend)                           │
│   FHIR-native Clinical Data Repository                   │
│   Auth (OAuth2, SMART-on-FHIR, role-based)               │
│   Bots (server-side logic, TypeScript)                   │
│   Subscriptions (real-time updates to nurse dash)        │
│   AuditEvent logs (every AI suggestion + approval)       │
│   Provenance resources (who signed what, when)           │
│   PostgreSQL + Redis + S3 (binary storage)               │
└──────────────────────────────────────────────────────────┘
```

### Why Medplum
- **Open source (Apache 2.0)** — no vendor lock-in, forkable, self-hostable.
- **FHIR-native** — every piece of data has a standard shape from day one.
- **Audit + Provenance built in** — directly supports our "AI generates → human verifies → system records" principle with legal-grade trails.
- **Self-hostable on Indian cloud** — critical for data localization.
- **Subscriptions for real-time** — nurse dashboard updates without custom plumbing.
- **Bots for server-side AI orchestration** — TypeScript, no separate backend.
- **UI component library** — speeds up admin panel build.

### Key FHIR resources we'll use
| FHIR Resource | Our usage |
|---|---|
| `Patient` | The admitted patient |
| `Encounter` | The admission itself |
| `Location` | Bed, ward |
| `Practitioner` | Doctors, nurses |
| `Observation` | Extracted symptoms, vitals |
| `MedicationStatement` | Captured medication usage (what the patient is on, per the round). V1 records "stated" use; explicit ordering via `MedicationRequest` is V2 once we wire pharmacy. |
| `CarePlan` | Active plan, next-step plan |
| `Condition` | Active problems, diagnoses |
| `DocumentReference` | Uploaded reports, photos |
| `Media` | Audio recordings, wound photos |
| `Communication` | Round conversations (pre-extraction) |
| `Provenance` | **The signature/approval chain** |
| `AuditEvent` | **Every AI action + human verification** |
| `Task` | Pending actions, pending approvals |
| `Composition` | Daily summary, handoff note, discharge summary |

### AI layer — confirmed stack

- **Speech-to-text: Deepgram API.**
  - Chosen for low-latency streaming, real-time partial results (critical for the "live extraction" UX), and strong multi-language / code-switching support. Deepgram's Nova models handle Hindi + English code-switching in Indian clinical speech better than most alternatives, and its streaming WebSocket API pairs cleanly with our bedside capture flow.
  - Used in two modes: (a) **streaming** during live round capture for real-time transcription + extraction, (b) **batch** for any uploaded audio or re-processing.
  - Speaker diarization enabled by default to produce Doctor / Patient / Nurse labels.
  - Deepgram calls will be routed to Indian-regional endpoints where available, with de-identification of patient-identifying speech before transmission for hospitals that require strict data residency.

- **LLM for clinical extraction, summarization, and note generation: GPT + Claude (dual-model strategy).**
  - **Claude (Anthropic)** for tasks requiring careful clinical reasoning, long-context synthesis, and SOAP note drafting — Claude's performance on structured medical summarization and its conservative default behavior on uncertainty make it well-suited for the "AI generates → human verifies" principle. Used for: event summaries, daily summaries, handoff notes, doctor note drafts.
  - **GPT (OpenAI)** for fast structured extraction tasks where latency matters and the output shape is well-defined — extracting symptoms, medications, vitals, and plan items from transcripts in near-real-time during recording. GPT-4o-class models are optimized for this latency envelope.
  - **Routing logic:** streaming extraction during capture → GPT (fast, structured JSON output); post-event summaries and notes → Claude (careful prose + reasoning). A small router inside the Medplum Bot layer picks the model per task type.
  - **Why both, not one:** different strengths at different tasks. Also provides fallback redundancy — if one provider degrades or rate-limits, the other can cover. And running evals against both lets us migrate tasks between them as models improve.
  - **Data handling:** all LLM calls go through a PII-redaction pre-processor that replaces patient identifiers with tokens before the prompt leaves our infrastructure. For hospitals with stricter policies (no cloud LLM calls at all), V2 roadmap includes a self-hosted open-weight fallback (Llama or similar medical fine-tune) running inside the hospital network.

- **Vision / OCR:** For prescriptions (often handwritten) and lab reports. AWS Textract + Comprehend Medical is the Medplum-recommended path; evaluate during pilot. GPT's and Claude's vision capabilities are also candidates for simpler cases (typed reports, lab PDFs) where we can skip a dedicated OCR service.

---

## 8. Compliance & Trust Framework

### Consent
- Patient consent captured at admission (digital signature on tablet, or nurse-mediated).
- Recording is opt-in; patient and family can revoke at any time.
- "Recording active" banner must be visible whenever mic/camera is live — not negotiable.
- Audio retention policy: default 30 days post-discharge, configurable per hospital.

### Data residency
- All data at rest in Indian data centers (or hospital on-prem).
- No patient data leaves India by default.
- LLM calls that go to international APIs must be either (a) de-identified first, or (b) routed to in-region endpoints.

### Audit
- Every AI suggestion logged as FHIR `AuditEvent`.
- Every human approval logged as FHIR `Provenance`.
- Audit trail is immutable and exportable.

### Regulations to track
- **India:** DPDP Act 2023 (data protection), NDHM / ABDM framework (health ID integration later), MCI / NMC guidelines on clinical documentation.
- **If export later:** HIPAA (US), GDPR (EU) — Medplum covers much of this.

---

## 9. The 18-Screen Prototype Scope

### Bedside Tablet (8 screens)
1. Lock / bed-idle screen
2. Patient context (the header that persists everywhere)
3. Live capture (the hero — recording + live transcription + live extraction)
4. AI event summary review (amber draft → green approved)
5. Upload / capture media (photos, PDFs, reports)
6. Timeline (filterable chronological feed)
7. Daily summary / handoff
8. Trends view (vitals, meds, symptoms over time)

### Doctor Mobile (4 screens)
9. Patient list (all assigned beds, sorted by attention-needed)
10. Per-patient glance card (today's changes, pending, next steps)
11. Pending approvals inbox (drafts awaiting sign-off from all patients)
12. Quick approve / edit flow (mobile-optimized review)

### Nurse Station Dashboard (3 screens)
13. Multi-bed grid view (status per bed, flags, alerts)
14. Bed detail drill-in (same patient view, nurse lens)
15. Shift handoff view (what needs to transfer to next shift)

### Admin Web Panel (3 screens)
16. Usage analytics (adoption, approval rates, time saved)
17. Audit log (searchable, exportable)
18. Device & compliance status (tablets online, consent captured, audit health)

---

## 10. Design Language Summary ("Calm Clinical")

Full spec lives in `DESIGN_SYSTEM.md`. Short version:

- **Tone:** quiet, confident, notebook-like. Not a dashboard.
- **Primary color:** deep teal `#0F6D8C`.
- **AI state:** amber left border + "✨ AI draft" chip + soft tint.
- **Approved state:** green left border + signature/timestamp + lock icon.
- **Typography:** Inter, 16px min on tablet, 18px preferred.
- **Touch targets:** 44px minimum (works with gloves).
- **Motion:** minimal, never bouncy. Recording pulses gently.

---

## 11. Build Philosophy

1. **Documentation first** (this document). Decisions locked before pixels.
2. **Design system before screens.** Tokens and components once, reuse everywhere.
3. **Hero flow first.** The bedside capture → approve → timeline demo spine is what sells the pilot. Build that to 100% before moving on.
4. **FHIR shapes from day one.** Mock data is fine for prototype, but it's shaped as FHIR resources so production migration is zero-schema-change.
5. **Real patient data.** Realistic Indian names, realistic presentations, realistic meds and dosages. A pilot demo with fake-sounding data dies in the first meeting.
6. **Each surface is a standalone HTML file.** You can show the bedside on a real tablet, the mobile on a phone, the dashboards on a laptop. That's the point of HTML over Figma for pilot selling.

---

## 12. Decision Log

Track every significant decision here with date and rationale.

| Date | Decision | Rationale |
|---|---|---|
| 2026-04-18 | Use Medplum as backend foundation | Open source, FHIR-native, audit/provenance built in, self-hostable in India, Apache 2.0 |
| 2026-04-18 | India deployment, Hindi + English | Pilot market, language reality of Indian wards |
| 2026-04-18 | General medicine ward for pilot | Safest default, widest applicability, easier to generalize from |
| 2026-04-18 | Both clickable HTML and mockup deck outputs | HTML for field demos, mockups for pitch decks |
| 2026-04-18 | "Calm Clinical" design language | Avoid dashboard aesthetic; clinicians want a notebook, not a cockpit |
| 2026-04-20 | Deepgram API for STT | Low-latency streaming, strong Hindi/English code-switching, built-in speaker diarization, pairs cleanly with live-capture UX |
| 2026-04-20 | Dual-model LLM strategy: GPT + Claude | GPT for fast structured extraction during live capture; Claude for careful summary/note generation. Redundancy + different strengths at different tasks |

---

## 13. Open Questions (to close during build)

- [x] ~~STT engine choice~~ — **Resolved: Deepgram API**
- [x] ~~LLM choice for extraction~~ — **Resolved: GPT for real-time extraction, Claude for summaries/notes**
- [ ] Consent capture UX — digital signature vs physical form + digital confirmation
- [ ] Pilot hospital identified? (affects branding, specific workflow tweaks)
- [ ] Tablet hardware — specific Android model and mount
- [ ] Budget envelope for pilot (device cost × bed count + cloud + build)
- [ ] Regulatory pathway — is Healther registering with CDSCO as a medical device, or positioning as clinical documentation software?
- [ ] PII redaction approach — which fields get tokenized before LLM calls, and how do we handle re-identification on return
- [ ] Deepgram region routing — confirm availability of India-region endpoints or fallback plan
- [ ] LLM cost modeling — per-bed per-day estimate for GPT + Claude usage to size pilot budget

---

## 14. Glossary

- **IPD** — Inpatient Department (admitted patients, not outpatient/OPD).
- **FHIR** — Fast Healthcare Interoperability Resources. The healthcare data standard Medplum is built on.
- **SOAP** — Subjective, Objective, Assessment, Plan. Standard clinical note structure.
- **STT** — Speech to Text.
- **OCR** — Optical Character Recognition.
- **Deepgram** — Third-party speech-to-text API. Our STT provider.
- **GPT** — OpenAI's LLM family. Used for fast real-time structured extraction.
- **Claude** — Anthropic's LLM family. Used for summary and note generation.
- **Diarization** — Identifying which speaker said what in an audio recording.
- **PII redaction** — Replacing patient identifiers with tokens before sending data to external LLMs.
- **Provenance** — FHIR resource that records who signed/approved what, when.
- **AuditEvent** — FHIR resource that logs system actions (including AI actions).
- **Handoff** — Shift-change transfer of patient care responsibility.
- **Rounds** — Doctors' scheduled bedside patient visits (usually morning).
