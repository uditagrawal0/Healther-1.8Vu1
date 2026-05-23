# Healther OPD — State Machine

> Definitive spec for the OPD `Encounter` lifecycle. Every state, every transition, every Provenance write. Cursor-feedable.

---

## States

| State | Meaning | Who is acting |
|---|---|---|
| `DRAFT` | Encounter created, link sent, patient hasn't started | System |
| `IN_PROGRESS` | Patient opened link, partial data saved | Patient |
| `SUBMITTED` | Patient finished intake, AI extraction queued | Patient → System |
| `READY` | AI extraction complete, awaiting doctor | System |
| `IN_CONSULT` | Doctor opened the encounter | Doctor |
| `PRESCRIBED` | Doctor signed prescription | Doctor |
| `COMPLETED` | Patient opened summary or 24h elapsed | Patient (or system timeout) |
| `ABANDONED` | Patient never finished intake (7d timeout) | System |
| `EXPIRED` | Appointment time passed without intake | System (informational) |

---

## Transition Diagram

```
                    ┌───────────────────────────────┐
                    │                               │
                    │  (no intake but appointment   │
                    │   time passed)                │
                    │                               ▼
[CREATE]──▶ DRAFT ─────▶ IN_PROGRESS ──▶ SUBMITTED ──▶ READY ──▶ IN_CONSULT ──▶ PRESCRIBED ──▶ COMPLETED
              │             │                                         ▲
              │             │                                         │
              │             └─────────────┐                           │
              │             (7d inactive) │                           │
              │                           ▼                           │
              │                       ABANDONED                       │
              │                                                       │
              └─────────────▶ EXPIRED ────────────────────────────────┘
                (no intake AND appt time
                 passed; doctor can still
                 consult with empty intake)
```

**Note:** EXPIRED is a soft state. A doctor can still pull an EXPIRED encounter into IN_CONSULT (transitioning back into the active flow) if the patient shows up without having completed intake. The state captures "intake didn't happen pre-visit" for analytics, but doesn't block consult.

---

## Transition Table

| From | To | Trigger | Actor | Required | Provenance written |
|---|---|---|---|---|---|
| (nothing) | `DRAFT` | Appointment created (from hospital system or manual) | System | Patient + Appointment FHIR resources exist | Yes — `Encounter` creation |
| `DRAFT` | `IN_PROGRESS` | Patient taps intake link, opens form | Patient (magic link auth) | Valid token, consent given | Yes — patient as actor |
| `IN_PROGRESS` | `SUBMITTED` | Patient taps "Submit intake" | Patient | At least one field filled (even just chief complaint) | Yes — patient as actor |
| `SUBMITTED` | `READY` | AI extraction completes | System | Extraction succeeded (or failed gracefully) | Yes — system + AI as actors |
| `READY` | `IN_CONSULT` | Doctor opens encounter from queue | Doctor | Doctor auth, role check | Yes — doctor as actor, with timestamp |
| `EXPIRED` | `IN_CONSULT` | Doctor opens encounter despite no intake | Doctor | Doctor auth, role check | Yes — doctor as actor, "no intake" flag |
| `IN_CONSULT` | `PRESCRIBED` | Doctor signs prescription (digital or paper-OCR) | Doctor | Signed prescription exists, allergy check passed | Yes — **the canonical signing event** |
| `PRESCRIBED` | `COMPLETED` | Patient opens visit summary OR 24h elapses | Patient or system | — | Yes — patient acknowledgment OR system auto-close |
| `DRAFT` | `ABANDONED` | 7 days since DRAFT created with no patient activity | System | Timer | Yes |
| `IN_PROGRESS` | `ABANDONED` | 7 days since last activity | System | Timer | Yes |
| `DRAFT` | `EXPIRED` | Appointment time passed, no intake started | System | Timer | Yes |
| `IN_PROGRESS` | `EXPIRED` | Appointment time passed, intake partial | System | Timer | Yes — partial data preserved |

---

## Disallowed Transitions

- Cannot skip from `DRAFT` to `IN_CONSULT` (doctor never sees an encounter the patient hasn't opened, **unless** EXPIRED).
- Cannot skip from `READY` to `PRESCRIBED` (must enter `IN_CONSULT` first — defensible audit trail).
- Cannot revert `PRESCRIBED` → `IN_CONSULT` (a signed prescription is final; amendments create a new Provenance, not a state revert).
- Cannot revert `COMPLETED` → anything.
- `ABANDONED` and `EXPIRED` are terminal except via doctor-initiated `EXPIRED → IN_CONSULT`.

---

## FHIR Mapping per State

| State | `Encounter.status` | Other resources written |
|---|---|---|
| `DRAFT` | `planned` | `Appointment` linked |
| `IN_PROGRESS` | `planned` | `QuestionnaireResponse` (partial, status `in-progress`) |
| `SUBMITTED` | `planned` | `QuestionnaireResponse.status = completed`; `Media` (audio clips); `AuditEvent` (AI queued) |
| `READY` | `planned` | `Composition` (AI-extracted intake summary, draft); `AuditEvent` (AI completed) |
| `IN_CONSULT` | `in-progress` | `Provenance` (doctor opened); optional `Media` (consult audio) |
| `PRESCRIBED` | `finished` | `MedicationRequest` (one per drug); `Composition` (visit summary, signed); `Provenance` (signing event) |
| `COMPLETED` | `finished` | `AuditEvent` (patient viewed summary) |
| `ABANDONED` | `cancelled` | `AuditEvent` (system timeout) |
| `EXPIRED` | `cancelled` (or `planned` if doctor reopens) | `AuditEvent` (appointment passed) |

---

## Provenance Contract

Every state transition produces a `Provenance` FHIR resource with:
- `target` — the `Encounter` being transitioned
- `recorded` — ISO timestamp
- `agent.who` — `Patient`, `Practitioner`, or `Device` (for system actions)
- `agent.type` — `author` / `verifier` / `assembler`
- `activity` — coded transition type (e.g., `INTAKE_SUBMITTED`, `PRESCRIPTION_SIGNED`)
- `reason` — free-text explanation when relevant
- `entity` — any source documents (intake response, consult audio, paper photo)

For the **prescription signing** transition specifically:
- `agent.type` = `verifier` (the doctor is verifying everything beneath)
- `entity` includes: intake `QuestionnaireResponse`, consult `Media` (if any), paper photo `DocumentReference` (if any), AI-draft `Composition`
- This is the canonical "who signed off on what evidence" record

---

## AuditEvent Contract

Every AI action within a state produces an `AuditEvent` with:
- `type` — AI action category (`extract`, `summarize`, `ocr`, `translate`, `classify`)
- `recorded` — ISO timestamp
- `agent.who` — `Device` reference identifying the AI provider (`GPT-4o`, `Claude-3.5`, `Deepgram-Nova`, etc.)
- `entity.what` — the resource the AI acted on
- `outcome` — `0` success / `4` minor failure / `8` serious failure / `12` major failure
- `outcomeDesc` — human-readable description

The AuditEvent is **not** a Provenance. AuditEvent = "this system event happened." Provenance = "this human or system authored / verified / assembled this resource."

---

## State Persistence & Recovery

**State is stored in two places:**
1. **`Encounter.status`** + a custom extension `opd-state` for the finer-grained state (Encounter.status only has `planned/in-progress/finished/cancelled` — not enough granularity).
2. **State transition log** — every Provenance write is a transition record. Replay-safe.

**Recovery:** if the application crashes mid-transition, the next request can:
1. Read `Encounter.status` + extension
2. Read the latest `Provenance` for this encounter
3. Determine if the transition completed or rolled back
4. Resume from the last good state

This makes the system idempotent: re-submitting an intake doesn't double-process; re-signing a prescription doesn't create two prescriptions.

---

## Timers (System-driven Transitions)

| Trigger | Condition | Action |
|---|---|---|
| Reminder 1 | 12h before appointment, `state IN {DRAFT, IN_PROGRESS}` | Send WhatsApp reminder template |
| Reminder 2 | 2h before appointment, `state IN {DRAFT, IN_PROGRESS}` | Send WhatsApp final reminder template |
| Expiry timer | Appointment time + 1h passes, `state IN {DRAFT, IN_PROGRESS}` | Transition to `EXPIRED` |
| Abandonment timer | 7 days since DRAFT created with no activity | Transition to `ABANDONED` |
| Auto-complete timer | 24h since `PRESCRIBED`, patient hasn't opened summary | Transition to `COMPLETED` |

All timers run as scheduled jobs (e.g., AWS EventBridge + Lambda, or Medplum Bots on cron).

---

## API Endpoints That Drive Transitions

```
POST /api/v1/opd/encounters
  ← creates Encounter in DRAFT, returns magic link

GET  /api/v1/opd/encounters/:id
  ← reads encounter state (auth required)

POST /api/v1/opd/encounters/:id/consent
  ← records Consent resource; transitions DRAFT → IN_PROGRESS

PATCH /api/v1/opd/encounters/:id/intake
  ← updates QuestionnaireResponse (partial), stays in IN_PROGRESS

POST /api/v1/opd/encounters/:id/intake/submit
  ← finalizes intake; transitions IN_PROGRESS → SUBMITTED, queues AI

POST /api/v1/opd/encounters/:id/consult/open
  ← doctor opens encounter; transitions READY (or EXPIRED) → IN_CONSULT

PATCH /api/v1/opd/encounters/:id/consult
  ← updates consult notes / live capture; stays in IN_CONSULT

POST /api/v1/opd/encounters/:id/prescription
  ← creates draft prescription, stays in IN_CONSULT

POST /api/v1/opd/encounters/:id/prescription/sign
  ← signs prescription; transitions IN_CONSULT → PRESCRIBED
  ← writes canonical Provenance with all evidence references

GET  /api/v1/opd/encounters/:id/summary
  ← patient reads visit summary; on first read, transitions PRESCRIBED → COMPLETED
```

All transition endpoints are idempotent. Re-calling a transition that's already happened returns 200 with the current state, not an error.

---

## Edge Cases

1. **Patient submits intake, then realizes they forgot something.** Allowed: while state is `SUBMITTED` or `READY` (before doctor opens), patient can reopen intake via the same magic link → state moves back to `IN_PROGRESS`. Once doctor opens (`IN_CONSULT`), intake is locked from patient edits.

2. **Doctor accidentally opens wrong patient.** Doctor can close consult; state returns from `IN_CONSULT` to `READY` only if no consult capture started. If capture started, state stays `IN_CONSULT` (audit trail must reflect the open).

3. **Doctor signs, then realizes a mistake.** Cannot revert. Must create an amended `MedicationRequest` with `status = entered-in-error` on the original, and a new signed one. This is FHIR-standard practice and legally cleaner than reverting.

4. **Patient never came to appointment, then arrives next day.** EXPIRED encounter can be reopened by reception or doctor as walk-in. New `Appointment` created, encounter re-linked, state → `IN_CONSULT` directly (skipping intake) or back to `IN_PROGRESS` if patient has time to fill.

5. **Magic link clicked from a new device.** Same token works on any device within 7-day window. Session state stored server-side, not in browser, so resume works cross-device.

6. **Two doctors try to open the same encounter.** Soft lock — second doctor sees "Dr. X is currently in consult with this patient. Continue anyway?" Both opens are audited.

7. **Patient's WhatsApp number changed.** Reception updates Patient resource; resend link. Old link still valid until expiry but the new one is preferred.
