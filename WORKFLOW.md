# Healther IPD — Workflow Specification

> **Purpose.** This document defines how the Healther bedside tablet actually works as a product: how the user moves through it, what data is captured where, which API does what, and what ends up in Medplum. Code changes must match this spec.
>
> **Updated model (2026-04-20):** the product is **not** a linear 8-step wizard. It is a **lock gate** + a **workspace** with two capture actions (Record, Upload) that both funnel into **AI Review**, plus three always-on views (Timeline, Trends, Daily Summary) that auto-refresh when new signed data lands.

---

## 1. The mental model

```
                         ┌───────────────────┐
                         │   1. LOCK SCREEN  │   gate, not a step
                         │   "Start round"   │
                         └─────────┬─────────┘
                                   │ unlock
                                   ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │                     PATIENT CONTEXT HEADER                       │
   │     (persistent on every screen below — name, bed, allergy)      │
   └──────────────────────────────────────────────────────────────────┘
   │                                                                  │
   │  Top / side bar (always available):                              │
   │   [ Record ]  [ Upload ]  [ AI Review ]  ·  [ Timeline ]         │
   │                                              [ Daily ]           │
   │                                              [ Trends ]          │
   │                                                                  │
   └──────────────────────────────────────────────────────────────────┘
        │                     │                     ▲
        │                     │                     │
        ▼                     ▼                     │
   ┌────────────┐        ┌──────────┐               │
   │ 2a RECORD  │        │ 2b UPLOAD│               │
   │ (Live STT) │        │(OCR file)│               │
   └─────┬──────┘        └────┬─────┘               │
         │ transcript +       │ OCR text +          │
         │ extraction         │ extraction          │
         ▼                    ▼                     │
   ┌──────────────────────────────────────┐         │
   │            3. AI REVIEW              │         │
   │  editable facts → clinician signs    │         │
   │   Composition preliminary → final    │         │
   │   + Provenance  + AuditEvent         │         │
   └──────────────┬───────────────────────┘         │
                  │ signed resources                │
                  ▼                                 │
          ┌────────────────┐                        │
          │    MEDPLUM     │────────────────────────┘
          │  (source of    │  Timeline / Daily / Trends all
          │   truth)       │  read from Medplum and re-render
          └────────────────┘  when new data lands.
```

**Key implications:**
1. The user can enter capture from Record **or** Upload, in any order, as many times as needed during a shift.
2. AI Review is the **funnel** — nothing reaches Medplum without passing through it.
3. Timeline / Trends / Daily are **views on Medplum**. They are not steps. They never create data; they refresh when data changes.
4. Every capture contributes to the same patient's record, so the three views reflect cumulative state.

---

## 2. Surfaces and what each one is for

### Bedside tablet (in-room workspace)

| Surface | HTML file | Kind | Purpose | Writes to Medplum |
|---|---|---|---|---|
| Lock | `Bedside Lock Screen.html` | Gate | Authenticate / start round | no |
| Context header | (shared component, inside every workspace screen) | Header | Who is in the bed | no |
| Record | `Live Capture.html` | Capture action | Streaming STT + live extraction | only `AuditEvent` |
| Upload | `Upload and Capture.html` | Capture action | Photos / PDFs → OCR + classification | only `AuditEvent` |
| AI Review | `AI Event Summary Review.html` | Sign-off | Clinician reviews, edits, **signs** | `Composition`, `Provenance`, `AuditEvent`, per-fact resources |
| Timeline | `Patient Timeline.html` | View | Chronological feed, filterable | no |
| Daily | `Daily Summary Handoff.html` | View | Today's summary / handoff | no (unless user signs a draft — then `Composition` + `Provenance`) |
| Trends | `Trends.html` | View | Vitals over time with AI narration | no |

**Rule of thumb:** Capture actions + AI Review are where *doing* happens. Timeline / Trends / Daily are where *reading* happens.

### Doctor mobile (between rounds, phone-first 390 × 844)

| Surface | HTML file | Endpoint | Purpose | Writes |
|---|---|---|---|---|
| Patient queue | `Patient List.html` | `GET /healther/v1/practitioner/:id/queue` | All assigned beds, attention-sorted | no |
| Patient glance | `Patient Glance.html` | `GET /healther/v1/patient/:id/context` | Per-patient pending + today + vitals + meds | no |
| Pending approvals inbox | `Pending Approvals.html` | `GET /healther/v1/practitioner/:id/pending` | Cross-patient unsigned drafts, newest first | no |
| Quick approve | `Quick Approve.html` | `POST /api/v1/record/sign-composition` | Mobile-optimised review/edit/sign | `Composition` (final), `Provenance`, `AuditEvent` |

The four mobile screens share the same in-page phone frame (`frame` + `notch`) and on a real phone the `@media (max-width: 480px)` rule fills the viewport. Tapping a patient card in `Patient List.html` opens `Patient Glance.html`; tapping the Pending bottom tab opens `Pending Approvals.html`; tapping any draft opens `Quick Approve.html?patient=…&compositionId=…`.

### Nurse station and admin

| Surface | HTML file | Source | Purpose |
|---|---|---|---|
| Nurse dashboard | `nurse-dashboard.html` | `GET /healther/v1/ward/:wardCode/dashboard` | 24-bed ward grid, drill-in, "Recording active" pill, Admit shortcut |
| Admit patient | `Admit Patient.html` | `POST /api/v1/beds/:bedId/admit` | Bed-bound enrolment with post-admit confirmation card |
| Admin panel | `admin-panel.html` | `GET /healther/v1/usage/metrics`, `/audit/recent`, `/devices/status` | Usage, audit, devices, compliance |

---

## 3. Workspace shell (frontend)

File: `prototypes/02-bedside-tablet/index.html` (canonical workspace shell, the only one that the launcher and the bed-board entry points open).

**Responsibilities:**
- After lock is unlocked, render the persistent **top bar** (or side bar) with two groups:
  - **Capture:** `Record`, `Upload`, `AI Review`
  - **Views:** `Timeline`, `Daily`, `Trends`
- Host one screen in an `<iframe allow="microphone; camera; autoplay">` so `getUserMedia` and file pickers work.
- Preserve `?patient=` across navigations (already done).
- Listen for `postMessage` events from the iframe to:
  - Switch tabs programmatically (`healther:goto`).
  - Store handoff data between Record/Upload → AI Review (`healther:capture-ready`).
  - Refresh views after sign-off (`healther:record-updated`).

**postMessage contract (from iframe → shell):**

```json
// Capture finished, route the clinician into AI Review with this payload
{ "type": "healther:capture-ready",
  "from": "record" | "upload",
  "payload": {
    "transcript": "...",             // record path
    "ocrText":    "...",             // upload path
    "extraction": { ... },           // GPT structured output
    "encounterId": "...",
    "sourceRefs": [ "Media/...", "DocumentReference/..." ]
  }
}

// Jump to any workspace tab
{ "type": "healther:goto",
  "tab": "record" | "upload" | "ai-review" | "timeline" | "daily" | "trends" }

// A sign-off succeeded — shell tells all open views to refetch
{ "type": "healther:record-updated",
  "patientId": "...",
  "changed": ["Composition","Provenance","Observation","MedicationRequest"] }

// Exit workspace back to lock
{ "type": "healther:lock" }
```

**Shell behavior on each event:**
- `capture-ready` → stash `payload` in `sessionStorage.healther.pendingCapture`, switch tab to `ai-review`.
- `goto` → switch tab.
- `record-updated` → broadcast back into the iframe (`iframe.contentWindow.postMessage({ type: 'healther:refresh' }, '*')`) so the active view refetches. Timeline / Daily / Trends listen for `healther:refresh` and call `GET /healther/v1/patient/:id/context` (or targeted FHIR searches).
- `lock` → replace iframe with `Bedside Lock Screen.html`.

---

## 4. Data flow by action

### 4.1 Lock (gate)

- **Shows:** bed id, time, "Start round" CTA.
- **Network:** none required (future: auth via Medplum).
- **Exit:** unlock → shell mounts workspace, default tab = `record`.

### 4.2 Capture — Record (`Live Capture.html`)

Two parallel pipelines:

**A. Streaming STT (browser ↔ Deepgram, direct)**

1. `GET /api/v1/stt/deepgram-token?ttl=30` → `{ access_token, expires_in }` (server mints JWT using `DEEPGRAM_API_KEY`).
2. `new WebSocket("wss://api.deepgram.com/v1/listen?model=nova-2&language=multi&diarize=true&interim_results=true&...", ["bearer", access_token])`.
3. `navigator.mediaDevices.getUserMedia({ audio: true })` → `MediaRecorder` → `ws.send(chunk)` every 250 ms.
4. Deepgram frames → render diarized bubbles (Doctor / Patient / Nurse).
5. Stop → send `{"type":"Finalize"}` → `ws.close()`.

**B. Periodic GPT extraction (browser ↔ our server ↔ OpenAI)**

- Debounced every ~5–8 s (or on utterance final):
  - `POST /api/v1/ai/extract` body: `{ transcript, patientId, displayName, mrn, encounterId, audit: true }`.
  - Server: `redactForLlm` → `extractClinicalStructured` (OpenAI JSON mode) → returns `{ extraction, redactionApplied: true }`, logs `AuditEvent`.
- Extraction shape (contract): `{ symptoms: [...], vitals: [...], medications: [...], plan: [...], speakers: [...] }`.

**What gets persisted at this point:** only `AuditEvent`. Transcript + extraction live in browser memory and will be handed to AI Review.

**Exit:** user taps Stop → `postMessage({ type: 'healther:capture-ready', from: 'record', payload: { transcript, extraction, encounterId } })`.

### 4.3 Capture — Upload (`Upload and Capture.html`)

1. User selects PDF / image / takes a photo.
2. `POST /api/v1/ocr/openai` (multipart `file`) → `ocrWithOpenAI` sends base64 to OpenAI Vision (`OPENAI_OCR_MODEL`, default `gpt-4o-mini`, `response_format: json_object`). Returns `{ text, fields, warnings, redactedText, model }`.
3. Binary is also uploaded to Medplum:
   - `POST /fhir/R4/Binary` with raw bytes → returns `Binary/:id`.
   - `POST /fhir/R4/DocumentReference` referencing that `Binary` (`content.attachment.url = Binary/:id`, `type` set from OCR classification, `subject = Patient/:id`).
   - For wound photos: `POST /fhir/R4/Media` instead.
   - Each write logged as `AuditEvent`.
4. OCR text + extraction are passed to AI Review for sign-off of any derived facts.

**What gets persisted at this point:** `Binary`, `DocumentReference` (or `Media`), `AuditEvent`. The *raw upload* is first-class data. Any clinical facts extracted from it still require sign-off in AI Review before they become `Observation` / `MedicationRequest` / etc.

**Exit:** `postMessage({ type: 'healther:capture-ready', from: 'upload', payload: { ocrText, extraction, sourceRefs: ['DocumentReference/<id>'], encounterId } })`.

### 4.4 AI Review (`AI Event Summary Review.html`)

This is the **only write path for clinical facts**.

**Inputs:** `sessionStorage.healther.pendingCapture` produced by Record or Upload.

**Actions:**
1. **Generate summary draft:** `POST /api/v1/ai/summarize` with `{ text: transcript|ocrText, task: 'event_summary', patientId, encounterId, audit: true }` → Claude returns `{ text, model }`.
2. **Show editable facts:** vitals / meds / symptoms / plan chips, each editable.
3. **Save draft:** `POST /api/v1/record/draft-composition` with `{ patientId, encounterId, title, text, type }` → `Composition.status = 'preliminary'` + `AuditEvent`.
4. **Approve & sign:** `POST /api/v1/record/sign-composition` with `{ compositionId, patientId, practitionerDisplay }`.
   - Server: `Composition.status → 'final'`, creates `Provenance { target: Composition/..., agent[].type = Authorizer }`, logs `AuditEvent`.
   - **Fan-out (V1.1):** server also creates per-fact resources from the extraction:
     - vitals → `Observation` (category `vital-signs`, `effectiveDateTime`, `subject`).
     - symptoms → `Observation` (category `clinical-finding`).
     - meds → `MedicationRequest`.
     - problems → `Condition`.
     - plan items → `CarePlan`.
     - Each linked back to the `Composition` via `derivedFrom` / `supportingInfo`.

**On sign success:** `postMessage({ type: 'healther:record-updated', patientId, changed: [...] })`. The shell broadcasts `healther:refresh` so Timeline / Daily / Trends repopulate next time they're opened (or immediately if open).

### 4.5 View — Timeline (`Patient Timeline.html`)

- **Reads:** `GET /healther/v1/patient/:id/context` for header + denormalized timeline. In production, the server composes the timeline by searching Medplum: `Observation`, `MedicationRequest`, `Condition`, `DocumentReference`, `Composition` for the patient, merged and sorted by effective date.
- **Filters:** client-side chips — Vitals / Meds / Symptoms / Tests / Photos / Notes.
- **Auto-refresh:** on `healther:refresh` message, refetch.
- **Writes:** none.

### 4.6 View — Daily summary (`Daily Summary Handoff.html`)

- **Reads:** same context endpoint, filtered to today.
- **Optional generate:** `POST /api/v1/ai/summarize` with `task: 'daily_summary'` → Claude.
- **Optional sign:** the daily summary can itself be saved as a `Composition` (type = daily-summary) via the same draft/sign endpoints. This does write to Medplum when the user chooses to sign.
- **Auto-refresh:** on `healther:refresh`.

### 4.7 View — Trends (`Trends.html`)

- **Reads:** `GET /fhir/R4/Observation?patient=Patient/:id&category=vital-signs&_sort=-date&_count=200`.
- **Optional narration:** `POST /api/v1/ai/summarize` with a compact digest of the series.
- **Auto-refresh:** on `healther:refresh`.
- **Writes:** none.

---

## 5. Persistence map (what lives where)

| Artifact | Produced by | Written immediately? | FHIR resource |
|---|---|---|---|
| Consent / "round started" | Lock unlock | no (V1) | future `Consent` |
| Raw audio chunks | Record | no — held in memory | (optional V2) `Media` (audio) |
| Live transcript | Record via Deepgram | no — handed to AI Review | ends up inside signed `Composition.section` |
| GPT extraction (facts) | `/api/v1/ai/extract` | no (just `AuditEvent`) | turns into `Observation` / `MedicationRequest` / `Condition` / `CarePlan` on sign |
| Uploaded file bytes | Upload | **yes** | `Binary` + `DocumentReference` (or `Media`) |
| OCR text + fields | `/api/v1/ocr/openai` | no (just `AuditEvent`) | attached to `DocumentReference.extension` on sign; extracted facts become `Observation` etc. on sign |
| Event summary draft | Claude | on "Save draft" | `Composition.status=preliminary` |
| Event summary final | Clinician sign | **yes** | `Composition.status=final` + `Provenance` + fan-out resources |
| Daily summary | Claude | only on sign | `Composition` (type=daily-summary) + `Provenance` |
| Every AI call | Server | **yes** | `AuditEvent` |
| Every human approval | Server | **yes** | `Provenance` + `AuditEvent` |

---

## 6. API surface (authoritative)

Under `server/api-routes.mjs` unless noted. Everything behind this server; keys never leave.

| Method | Path | Purpose | Medplum writes |
|---|---|---|---|
| GET  | `/api/v1/health` | Provider flags | no |
| GET  | `/api/v1/stt/deepgram-token` | Short-lived JWT for browser → Deepgram WS | no |
| POST | `/api/v1/stt/transcribe` | Batch STT of an uploaded audio file | no |
| POST | `/api/v1/ai/extract` | GPT JSON extraction | `AuditEvent` |
| POST | `/api/v1/ai/summarize` | Claude summary/handoff/SOAP | `AuditEvent` |
| POST | `/api/v1/ocr/openai` | OpenAI Vision OCR | no (file upload is a separate call) |
| POST | `/api/v1/record/draft-composition` | Create `Composition` preliminary | `Composition`, `AuditEvent` |
| POST | `/api/v1/record/sign-composition` | Finalize + Provenance (+ fan-out in V1.1) | `Composition`, `Provenance`, per-fact resources, `AuditEvent` |
| POST | `/api/v1/upload/binary` *(to add)* | Upload a file → `Binary` + `DocumentReference` | `Binary`, `DocumentReference`, `AuditEvent` |
| POST | `/api/v1/ai/audit-suggestion` | Manual audit hook | `AuditEvent` |
| GET  | `/healther/v1/patient/:id/context` | Roll-up used by Context / Timeline / Daily | no |
| GET  | `/healther/v1/ward/:code/snapshot` | Ward grid snapshot | no |
| GET  | `/healther-config.js` | Injects `window.__HEALTHER_PATIENT_ID__` | no |
| GET  | `/fhir/R4/metadata` | CapabilityStatement | no |
| GET  | `/fhir/R4/Patient[?_id\|identifier]` | Read / search | no |
| GET  | `/fhir/R4/Encounter?patient=...` | Search | no |
| GET  | `/fhir/R4/Location` | Search | no |
| GET  | `/fhir/R4/AllergyIntolerance?patient=...` | Search | no |
| GET  | `/fhir/R4/Condition?...` | Search | no |
| GET  | `/fhir/R4/Observation?patient=...&category=vital-signs&...` | Trends data | no |
| GET  | `/fhir/R4/Bundle/bundle-ramesh-demo` | Demo bundle | no |

The one new endpoint compared to today is `/api/v1/upload/binary` — currently files live only on the client until AI Review; we want them persisted the moment the user uploads, independent of sign-off.

---

## 7. Shell layout (visual)

```
┌──────────────────────────────────────────────────────────────────────┐
│  Context header  — RS  · 58 M · Bed 12 · Ward 3B · CAP · Allergy     │
├──────────────────────────────────────────────────────────────────────┤
│  Capture    ▢ Record   ▢ Upload   ▢ AI Review        ─┐              │
│  Views      ▢ Timeline ▢ Daily    ▢ Trends            │   right-side │
│                                                       │   status:     │
│                                                       │   • Recording │
│                                                       │     banner    │
│                                                       │   • "Draft    │
│                                                       │     waiting"  │
│                                                       │   • Last sync │
│                                                       ─┘              │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│                         active screen iframe                         │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

- **Capture group** is the action set; **Views group** is the reading set.
- The right-side status is computed by the shell from `sessionStorage` + the last `healther:*` event:
  - "Recording" ⇢ while Record tab is active and `isRecording`.
  - "Draft waiting for review" ⇢ when `sessionStorage.healther.pendingCapture` is present and the user isn't on AI Review.
  - "Last updated 14:32" ⇢ last time a `healther:record-updated` was received.

---

## 8. Security / compliance (non-negotiable)

1. API keys (`DEEPGRAM_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MEDPLUM_CLIENT_SECRET`) exist **only** on the server. Browser gets a short-lived Deepgram JWT.
2. PII redaction (`redactForLlm`) runs on every extract/summarize call before the prompt leaves our infra.
3. Every AI call writes a FHIR `AuditEvent`. Every human sign writes a FHIR `Provenance`.
4. Clinical facts only become part of the patient record after **AI Review → sign**. Raw uploads (files) are allowed to persist immediately because they are evidence, not claims.
5. Recording banner is visible whenever mic is live.

---

## 9. Environment

`.env` (loaded by `server/index.mjs` via `dotenv`):

```
PORT=8787
HEALTHER_DEFAULT_PATIENT_ID=ramesh-kumar-sharma
MEDPLUM_BASE_URL=https://api.medplum.com/
MEDPLUM_CLIENT_ID=...
MEDPLUM_CLIENT_SECRET=...
DEEPGRAM_API_KEY=...
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4o-mini
OPENAI_OCR_MODEL=gpt-4o-mini
ANTHROPIC_API_KEY=...
ANTHROPIC_MODEL=claude-3-5-sonnet-latest
```

`curl http://localhost:8787/api/v1/health` must return all four provider flags `true` once keys are set.

---

## 10. Known issues / fixes queued (in priority order)

These are the exact changes we'll make *after* you sign off on §1–§7:

1. **"Lock page comes up when I start recording."**
   - Iframe hosting Live Capture is missing `allow="microphone; camera; autoplay"`; `getUserMedia` throws and a catch-all re-mounts the shell at index 0 (Lock). Fix: add `allow` to the iframe + replace the top-level crash path with an inline "Microphone blocked" banner and a retry button.
2. **Replace the linear Next/Previous wizard with the workspace shell** described in §3 and §7:
   - Lock becomes a gate (renders a different layout than the workspace).
   - After unlock the shell shows the `Capture` + `Views` tab bars, not an ordered list.
   - Implement the `postMessage` contract in §3.
3. **Persist uploads immediately** — add `POST /api/v1/upload/binary` that creates `Binary` + `DocumentReference` (or `Media`) as soon as the user uploads, so the file exists in Medplum even before sign-off.
4. **Fan-out at sign-off** — on `sign-composition`, use the stashed extraction to create `Observation` / `MedicationRequest` / `Condition` / `CarePlan`, each referencing the `Composition`.
5. **Auto-refresh views** — Timeline / Daily / Trends listen for `healther:refresh` and refetch.
6. **Right-side status indicator** — show "Recording", "Draft waiting", "Last synced" consistently.

---

## 11. Acceptance check

You (product owner) should agree with all of these before any more code lands:

- [ ] The **lock-as-gate + workspace-with-tabs** model in §1 is correct.
- [ ] Capture actions are **Record** and **Upload**; they both funnel into **AI Review**.
- [ ] Timeline / Daily / Trends are **views**, not steps, and auto-refresh after sign-off.
- [ ] Uploads persist to Medplum **immediately** (as `Binary` + `DocumentReference`), and extracted facts only persist on sign-off.
- [ ] The `postMessage` contract in §3 is acceptable for wiring this up.
- [ ] The fix priority in §10 is the right order.

Once this list has check marks next to it, the next two PRs are already pre-scoped:

- **PR 1:** iframe `allow` + recording error paths → kills the "lock page pops up" bug.
- **PR 2:** workspace shell + `postMessage` contract + view auto-refresh → turns the prototype into an actual product workflow.

---

## 12. Execution plan — "make every page driven by user input" (one pass)

Goal: replace every piece of hardcoded UI data on the capture + review + view screens with data that flows from what the user actually did (spoke, uploaded, signed). At the end you can walk into the lock screen, hit Record, talk, stop, sign, and see the content you just created on Timeline + Daily + Trends.

**Execution order (strict — each step depends on the previous):**

### 12.1 Server: session event store + upload persistence
- `server/session-store.mjs`
  - In-memory array per `patientId` with `{ id, kind, at, ... }` records. Persisted to `prototypes/data/session-events.<patientId>.json` so it survives restart and is visible to reads.
  - `appendEvents(patientId, events)`, `readEvents(patientId)`.
- Add `POST /api/v1/upload/binary` (multipart `file`)
  - If Medplum connected: create `Binary` + `DocumentReference` (or `Media` for images tagged as wound-photo), return `{ binaryId, documentReferenceId }`.
  - Else: save file to `prototypes/data/uploads/<uuid>.<ext>`, write an event `{ kind: 'upload', url, mimetype, label }` to session store.
- Extend `POST /api/v1/record/sign-composition` to fan-out:
  - Accepts `{ compositionId, patientId, practitionerDisplay, extraction }`.
  - On success, for each extracted fact, append a session-store event with a synthetic FHIR-shaped resource:
    - vitals → `Observation` (vital-signs) — plus write to Medplum if connected.
    - symptoms → `Observation` (clinical-finding).
    - meds → `MedicationRequest`.
    - problems → `Condition`.
    - plan → `CarePlan`.
  - Returns the list of created event ids so the client can reconcile.
- New `GET /healther/v1/patient/:id/events`
  - Returns `{ patientId, events: [...], vitals: [...], medications: [...], problems: [...], uploads: [...], compositions: [...] }`.
  - Merges:
    1. baseline mock timeline (`prototypes/data/timeline-events.json`),
    2. Medplum search results (if connected),
    3. session store events (always).

### 12.2 Shell rewrite — workspace with tabs
- `prototypes/02-bedside-tablet/index.html` becomes:
  - **Mode = lock:** full-bleed iframe of `Bedside Lock Screen.html` with no tab bar.
  - **Mode = workspace:** `<Context header>` + `<TabBar Capture | Views>` + `<iframe allow="microphone; camera; autoplay">`.
  - Listens for `postMessage` events: `healther:unlock`, `healther:lock`, `healther:goto`, `healther:capture-ready`, `healther:record-updated`.
  - Stashes `pendingCapture` in `sessionStorage`.
  - Broadcasts `healther:refresh` to iframe whenever a `record-updated` arrives.

### 12.3 Lock screen — emit unlock
- `Bedside Lock Screen.html`: wire the primary CTA to `window.parent.postMessage({ type: 'healther:unlock' }, '*')`.
- Also expose a key listener (Enter / tap anywhere) for demo ergonomics.

### 12.4 Live Capture — real mic + debounced extract
- Fix iframe mic perms (via §12.2 `allow`).
- Hard error paths: Deepgram token 503 / ws error / mic denied → show an inline banner, no redirect.
- While recording:
  - Render diarized partial transcripts.
  - Every 6 s (if transcript has grown by ≥60 chars) call `POST /api/v1/ai/extract` and merge new facts into the right-hand chip panel.
- Stop: emit `healther:capture-ready` with `{ transcript, extraction, encounterId }`.

### 12.5 AI Review — consume capture + sign
- On mount, read `sessionStorage.healther.pendingCapture`.
- If transcript present → `POST /api/v1/ai/summarize` (task=event_summary) and show the returned prose in the amber card. Otherwise keep a placeholder.
- Render chips for each extracted fact (vitals/meds/symptoms/plan). Each chip is editable (click → text field → save).
- "Save draft" → `POST /api/v1/record/draft-composition` → show draft id.
- "Approve & sign" → `POST /api/v1/record/sign-composition` with `{ compositionId, patientId, practitionerDisplay, extraction }`. On 200:
  - `postMessage({ type: 'healther:record-updated', patientId, ... })`.
  - Switch to Timeline.

### 12.6 Upload — OCR + persist + handoff
- `Upload and Capture.html`: file picker + drag-drop (use real `<input type="file">`, not mock).
- On file:
  - `POST /api/v1/upload/binary` → get `{ binaryId?, documentReferenceId?, sessionId? }`.
  - `POST /api/v1/ocr/openai` → `{ text, fields }`.
  - Optional: call `/api/v1/ai/extract` with the OCR text to get structured facts.
  - Append local upload card to a "Uploads in this session" list.
  - "Send to AI Review" → `postMessage(healther:capture-ready)`.

### 12.7 Timeline / Daily / Trends — dynamic
- **Timeline:** fetch `/healther/v1/patient/:id/events` on mount and on `healther:refresh`. Map events into the existing visual list. Filters work on the union set.
- **Daily:** same fetch, filter `at >= today 00:00`. Button "Generate daily summary" calls `/api/v1/ai/summarize` with `task=daily_summary` and the filtered events. Optional sign with `/record/draft-composition + /record/sign-composition`.
- **Trends:** fetch the same endpoint, take `vitals`, bucket by type (HR/BP/SpO2/Temp), render line charts (inline SVG — no chart lib). Narration via `/api/v1/ai/summarize`.

### 12.8 Smoke test
- `npm run dev`. Open `http://localhost:8787/frontend/`.
- Confirm: unlock → record (speak for 20 s) → stop → AI Review shows real summary + chips → sign → Timeline includes the new event → Daily includes it → Trends shows a vital if one was captured.

**What is intentionally out of scope for this pass:** wound-photo specific UI, consent capture screen, multi-user auth, offline cache. These are all documented in the charter for V2.

**Fallback behavior when keys missing:**
- No Deepgram key → Live Capture shows a banner explaining streaming is disabled and offers a "type the transcript" textarea as a manual path.
- No OpenAI key → Extract returns 503; AI Review shows a manual-facts-entry form.
- No Anthropic key → Summary step skipped; clinician writes a one-liner.
- No Medplum → session store becomes the source of truth; everything still works end-to-end on a single machine.

This keeps the demo robust: even with zero external creds, the whole flow is navigable with manual inputs, and any subset of creds progressively turns on more AI.

---

## 13. V3 changes (2026-04-25) — make the workspace feel like a product

This batch addresses the post-pilot product feedback: transcript repetition, lost in-progress capture, AI Review opening empty, the wrong default tab, missing time/date, and missing multi-doctor + quick-note ergonomics.

### 13.1 The bedside workspace shell is the only entry into the bedside surface

Historically there were two shells in the tree — the orphan `frontend/prototypes/02-bedside-tablet/index.html` (the original "good" one with `postMessage` wiring) and `prototypes/02-bedside-tablet/index.html` (the launcher target). The orphan was deleted as part of the V1 polish pass; only the canonical shell at `prototypes/02-bedside-tablet/index.html` remains.

**Canonical shell:** `prototypes/02-bedside-tablet/index.html` is the only workspace shell. The launcher (`index.html`) and bed-board entry points all point at it. Key differences from the previous "good" shell:

- **Default tab = `timeline`** (the "log page"). The lock screen is opt-in via the lock button on the tab bar.
- **All tab iframes are kept mounted** (using `display: none/block`) so switching to Live Capture and back does **not** lose in-progress transcripts or extractions. Recording state survives navigation away.
- **Top right shows live time + date** in `HH:MM · D MMM YYYY` form, plus a status pill for the workspace state (`Ready` / `Recording 02:14` / `Draft waiting` / `Last synced 14:03`).
- **Patient + attending dropdown** in the top bar lets the clinician switch the active demo patient and the attending doctor on the spot. The list of practitioners comes from `GET /api/v1/patient/:id/practitioners` and is mutated via `PUT` (see §13.5).
- **`healther:capture-ready` → AI Review** as before, but the shell now also serializes the payload to `localStorage` under `healther.pendingCapture.<patientId>` so the AI Review iframe can recover even after a hard reload.

### 13.2 Deepgram streaming — only commit on `speech_final`

The repetition the user reported is Deepgram's segmentation: with `interim_results: true` and `endpointing: 200`, Deepgram emits multiple `is_final: true` chunks per utterance, each of which we naively pushed as a new bubble. When endpointing splits an utterance and then re-merges nearby audio, the visible transcript looks doubled.

**Resolution in `Live Capture.html`:**

- `is_final: false` → render as the live partial (italic caret).
- `is_final: true && !speech_final` → push into a "current utterance" buffer (still rendered as one growing bubble), do **not** commit a new line.
- `speech_final: true` → commit the buffer as a finalised line, reset the buffer.
- `UtteranceEnd` events also flush the buffer.

This matches Deepgram's recommended pattern for natural turn segmentation and eliminates the "everything I said is repeated" feeling.

### 13.3 In-progress capture survives tab switching

`Live Capture.html` now persists its working state to `localStorage` under `healther.liveCapture.<patientId>` on every change:

```ts
{
  patientId, displayName, mrn, encounterId,
  lines: [{ who, t, text }, ...],          // committed bubbles
  pendingUtterance: '',                     // un-committed buffer
  extraction: { symptoms, vitals, medications, plan },
  durationSec: 137,
  isRecording: false,                       // never re-armed automatically
  updatedAt: ISO,
}
```

On mount it restores `lines` + `extraction` (never auto-restarts the mic). The same key is **cleared** when the user signs the Composition (`healther:record-updated`) or explicitly discards the draft. AI Review reads `sessionStorage.healther.pendingCapture` first, then falls back to `localStorage.healther.liveCapture.<patientId>` so the page is never empty if a capture is in flight.

### 13.4 Patient Timeline = "log page"

- **Default landing tab** for the bedside workspace.
- **Quick capture FAB** in the bottom-right with two actions:
  - **Record** → `postMessage({ type: 'healther:goto', tab: 'record' })`
  - **Take photo / Upload** → `postMessage({ type: 'healther:goto', tab: 'upload' })`
- **Quick note composer** (top of the timeline) → `POST /api/v1/quick-note` with `{ patientId, text, who }` → server appends a `note` event to the session store *and* (if Medplum is connected) creates a small `Composition.status='final'` with that text. The timeline auto-refreshes via `healther:record-updated`.
- **Top-right of the screen**: time/date pill that updates every minute, in addition to the workspace status pill in the shell.
- **Auto-refresh**: timeline refetches `/healther/v1/patient/:id/context` (which composes events from session store + Medplum) on every `healther:refresh`.

### 13.5 Multi-doctor / attending picker

New endpoints (file-backed, work fully offline):

- `GET /api/v1/patient/:id/practitioners` → `{ patientId, attending: { id, displayName, role }, list: [{ id, displayName, role }] }`
- `PUT /api/v1/patient/:id/practitioners` → body `{ attending?, list? }`. Persisted to `prototypes/data/session/practitioners.<patientId>.json`.

The shell top-bar exposes a dropdown of `list`, with "Add doctor…" affordance that prompts for name + role and stores it. The `attending` is what `Patient Context` and the AI Review's "signed by" default to.

### 13.6 Upload + capture flow — already in place

`Upload and Capture.html` already does:
- File picker AND `<input capture="environment">` for live camera.
- Persists the binary via `/api/v1/upload/binary` immediately.
- Runs `/api/v1/ocr/openai` (OpenAI Vision) → text + fields.
- Translates if non-Latin script ≥20 chars, then runs `/api/v1/ai/extract` so the user sees structured facts before sign-off.
- Sends `healther:capture-ready` with the OCR text + extraction to the shell, which routes into AI Review.

V3 only fixes the navigation pivots from Timeline (see §13.4) so that "Capture photo" and "Upload report" both land in the same Upload screen.

### 13.7 Acceptance check (V3)

- [ ] Opening the bedside workspace lands on **Timeline**, not Lock.
- [ ] Tab bar shows current **time/date** in the top right and updates every minute.
- [ ] Tapping **Record** on Timeline opens Live Capture.
- [ ] Speaking the same sentence twice produces two bubbles, **not four**.
- [ ] Switching to Timeline mid-recording and back **preserves** the transcript and the extraction column.
- [ ] Stopping recording lands the clinician in **AI Review** with all extracted facts pre-filled.
- [ ] Hard-reloading the AI Review tab still shows the pending facts (recovered from localStorage).
- [ ] The attending doctor in the top bar is editable and persists across reloads.
- [ ] A quick note typed on Timeline appears in the timeline within 1 s and survives a server restart.

---

## 14. V4 changes (2026-04-25 PM) — every tab updates from one source of truth

### 14.1 The problem we just fixed

Even after V3, the user could only "see" two categories update on the Timeline (rounds + notes). Vitals, meds, symptoms, plan items, tests, procedures and uploads were being **persisted** by the server (verified via `prototypes/data/session/<patientId>.json`), but:

1. The **filter chip counts** on Patient Timeline were hardcoded (`{ vitals: 9, meds: 12, ... }`) so they never reflected reality.
2. **Plan items** were always categorised as `notes` — so even when the AI extracted `category: "test"` or `category: "imaging"` on a plan, the **Tests** filter stayed empty.
3. **Patient Context** was a static page — no live vitals, no active meds, no symptoms, no refresh listener.
4. **Tab focus** did not refresh sibling tabs — switching from Live Capture into Timeline could miss a record-updated event broadcast that happened while the iframe was hidden.

### 14.2 Single canonical patient-summary endpoint

`server/session-store.mjs` now exports `patientSummary(patientId)` which derives, from the same `<patientId>.json` event log:

- `latestVitals[<key>]` — the most recent observation per kind (BP, HR, SpO2, temperature, RR, glucose, pain, weight). Each has `{ at, value, valueDiastolic?, unit, text }`.
- `activeMeds[]` — newest record per drug name with the latest action; `stop` records are filtered out.
- `activeSymptoms[]` — newest record per symptom name with severity + onset.
- `planItems[]` — last 12 plan items.
- `recentNotes[]`, `recentRounds[]`, `counts{}`.

Exposed at:

- `GET /healther/v1/patient/:id/summary` — JSON of the above.
- Embedded as `summary` inside `GET /healther/v1/patient/:id/context` and `GET /healther/v1/patient/:id/events`.

### 14.3 Plan items are routed to the right filter

In `server/session-store.mjs::toTimelineEvent` the `plan` kind now branches on `category`:

| `category` from the AI | UI category | typeLabel       | typeIcon     |
| ---------------------- | ----------- | --------------- | ------------ |
| `test` / `lab`         | `tests`     | "Test ordered"  | `microscope` |
| `imaging`              | `tests`     | "Imaging order" | `microscope` |
| `procedure` / `surgery`| `procedures`| "Procedure planned" | `scissors` |
| `med`                  | `meds`      | "Med plan"      | `pill`       |
| anything else / null   | `notes`     | "Plan"          | `clipboard`  |

So the very next sign-off populates **Tests** / **Procedures** / **Meds** / **Notes** correctly.

### 14.4 Patient Timeline filter chips show real counts

`Patient Timeline.html` derives counts from the events array it has plus `filterCounts` from the server. The hardcoded `{ vitals: 9, meds: 12 }` is gone.

### 14.5 Patient Context is live

`Patient Context.html` is rebuilt as a live dashboard. Sections (each with a count badge):

- **Latest vitals** (grid of cards: BP, HR, SpO₂, Temp, RR, glucose, pain, weight — each with value, unit, "5m ago").
- **Active medications** (newest action per drug — start / continue / change / review).
- **Symptoms** (severity dot 0–10).
- **Plan** (with category + due-in chip).
- Right rail: **Active problem**, **Location**, **Care team** (uses live attending picker), **This admission counts**.

Refreshes on `healther:refresh`, on `healther:record-updated`, on tab focus, on `visibilitychange`, and every 30 s as a safety net.

### 14.6 Cross-tab refresh hardening

Trends, Daily Summary, Patient Timeline and Patient Context all now listen to:

1. `window.message` for `healther:refresh` / `healther:record-updated` (broadcast by the shell).
2. `window.focus` (re-enter the iframe).
3. `document.visibilitychange` (tab becomes visible).
4. A 30 s polling safety net.

The bedside shell additionally sends a `healther:refresh` to the just-shown iframe in `show(tab)` so re-entering a tab guarantees fresh data even if no message was missed.

### 14.7 Where every piece of data lives

| Data                                  | Lives in                                                                                | Lifetime                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------- |
| Patient demographics, encounter, allergy, condition, location | **Medplum** (or `prototypes/data/patient-ramesh.json` offline)                | permanent (FHIR)                          |
| Signed event Compositions             | **Medplum** `Composition` AND `prototypes/data/session/<patientId>.json` (mirror) | permanent                                 |
| Extracted vitals after sign-off       | **Medplum** `Observation` AND session-store record `kind: 'observation'`               | permanent                                 |
| Extracted meds after sign-off         | **Medplum** `MedicationStatement` AND session-store `kind: 'medication'`                | permanent                                 |
| Extracted symptoms after sign-off     | Session-store `kind: 'symptom'` (FHIR mapping is `Observation` / `Condition` — TBD)     | permanent                                 |
| Extracted plan items after sign-off   | **Medplum** `CarePlan` activities AND session-store `kind: 'plan'`                      | permanent                                 |
| Quick notes from the timeline         | **Medplum** `Composition` (final) AND session-store `kind: 'note'`                      | permanent                                 |
| Uploaded files (binary)               | **Medplum** `Binary` + `DocumentReference` AND `prototypes/data/uploads/<id>.<ext>`     | permanent                                 |
| Practitioners list (per-patient)      | `prototypes/data/session/practitioners.<patientId>.json`                                | permanent (file-backed)                   |
| Attending selection                   | `practitioners.<patientId>.json::attendingId`                                           | permanent (file-backed)                   |
| Provenance of each signature          | **Medplum** `Provenance` linking the Composition + emitted Observations / Meds          | permanent                                 |
| AI suggestion audit trail             | **Medplum** `AuditEvent` (or local audit log if no Medplum)                             | permanent                                 |
| In-flight transcript / extraction (live capture) | Browser `localStorage.healther.liveCapture.<patientId>`                       | until sign-off / discard                  |
| Pending capture handed to AI Review   | Browser `sessionStorage.healther.pendingCapture` + `localStorage.healther.pendingCapture.<patientId>` | until sign-off / discard |
| Last-used filter on the Timeline      | Browser `localStorage.healther_timeline_filter`                                          | until cleared                             |
| Live recording state pill in shell    | In-memory in the shell (`recordingState`)                                                | tab lifetime                              |

That means: **as long as you stay on the same patient, everything you say survives navigation between tabs, even a hard reload.** Once you sign off, the canonical store is Medplum (FHIR), and the session-store JSON is just a fast local mirror so the UI doesn't have to wait for FHIR search indexing to surface what you just signed.

### 14.8 Acceptance check (V4)

- [ ] After signing one round mentioning BP 120/80 and "start amoxicillin", the **Vitals** filter on Timeline shows ≥1 entry and **Meds** shows ≥1 entry.
- [ ] After signing a round with `plan: [{ text: 'CXR PA', category: 'imaging' }]`, the **Tests** filter on Timeline shows that line.
- [ ] After signing a round with `plan: [{ text: 'Chest tube insertion', category: 'procedure' }]`, the **Procedures** filter shows that line.
- [ ] Patient Context shows the latest BP / HR / SpO₂ within ~1 s of sign-off, with "just now" timestamp.
- [ ] Patient Context lists all currently active meds (no duplicates) and reflects an action change (start → stop) immediately.
- [ ] Trends shows a line in the BP / HR / SpO₂ panel after a single signed round mentioning vitals.
- [ ] Switching tabs in the shell triggers a refresh of the newly-shown tab without manual reload.
- [ ] Filter chip counts on Patient Timeline match the actual event count per category.

---

## 15. V5 changes (2026-04-26) — Medplum is the source of truth, JSON is a cache

The user-visible problem this fixes:

> "Why isn't everything getting added to my timeline? Why shouldn't the timeline update from Medplum?"

Before V5, `/healther/v1/patient/:id/events` and `/context` only returned events from the **session-store JSON**. If you cleared `prototypes/data/session/<patientId>.json` (or restarted the server with a fresh checkout), the timeline disappeared even though Medplum still had every Composition / Observation / MedicationStatement / CarePlan / DocumentReference. That made the user (correctly) feel the system wasn't really backed by Medplum.

### 15.1 New module: `server/medplum-timeline.mjs`

For every patient request, runs **five FHIR searches in parallel** and projects each result into the same row shape the Timeline UI already expects:

| FHIR resource          | Search                                                        | Becomes                                          |
| ---------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| `Composition`          | `subject=Patient/<id>&_count=80&_sort=-date`                  | `category: 'rounds'` or `'notes'` (quick notes)  |
| `Observation`          | `subject=Patient/<id>&_count=200&_sort=-date`                 | `category: 'vitals'` (LOINC) or `'symptoms'`     |
| `MedicationStatement`  | `subject=Patient/<id>&_count=80`                              | `category: 'meds'` (chip = action)               |
| `CarePlan`             | `subject=Patient/<id>&_count=40`                              | `category: 'tests' / 'procedures' / 'notes'` (per activity description) |
| `DocumentReference`    | `subject=Patient/<id>&_count=80&_sort=-date`                  | `category: 'uploads'`                            |

Result is cached **in-memory for 30 s per patient**. The cache is invalidated immediately whenever the server writes a new event (sign-composition, quick-note, upload), so the just-signed event shows up without waiting 30 s.

### 15.2 Dedupe rules (`mergeTimelines`)

For each event we compute a stable id (`Composition/<uuid>`, `Observation/<uuid>`, …). When the same id is present in both Medplum and the session-store mirror:

- **`age < 5 s`:** the local copy wins. Medplum's search index has up to a few seconds of indexer lag; if the user just signed a round, we want the row to appear *now* without flickering.
- **`age ≥ 5 s`:** the Medplum copy wins. Medplum is canonical; the JSON is just a cache.

Local-only events (no FHIR id) are always included — that covers raw transcript captures, AI extractions still in flight, and anything we haven't yet mapped to FHIR.

Demo-day seed events from `bootstrapData()` keep their stable hand-written ids and never collide with Medplum ids, so they continue to populate Day 1 / Day 2 history in the offline demo.

### 15.3 Endpoints that now read Medplum first

- `GET /healther/v1/patient/:id/context` — returns merged timeline, filter counts, and live patient summary.
- `GET /healther/v1/patient/:id/events` — same merge, plus session records and vitals series.

Practical consequence: **delete `prototypes/data/session/<patientId>.json` and the timeline still works**, because Medplum is now actually consulted.

### 15.4 Visible Medplum write failures

`POST /api/v1/record/sign-composition` already returned `fhirFailures: [{ kind, message }]`. Until V5, the AI Review UI ignored that field, so silent FHIR write failures looked like a successful sign-off. Now AI Review shows a critical-coloured banner under "Record updated" listing the failed kinds (`vitals`, `medications`, `plan`, …) so the clinician knows the local mirror has the data but Medplum is missing some pieces.

### 15.5 Upload page → live refresh

`Upload and Capture.html` now posts `healther:record-updated { from: 'upload', kind: 'upload' }` to the parent shell as soon as `POST /upload/binary` returns. The shell broadcasts a refresh to every iframe, but — unlike sign-off — it **does not** clear the in-flight live capture or pending review state, because the user may still be mid-recording. Result: a photo uploaded while a capture is running shows up on the Timeline immediately without disturbing the recording flow.

### 15.6 Cache invalidation hooks

The in-memory Medplum-timeline cache is cleared in `server/api-routes.mjs` after every write that produces a clinically-visible row:

- `POST /api/v1/record/sign-composition` (after `appendEvents`).
- `POST /api/v1/record/quick-note` (after `appendEvents`).
- `POST /api/v1/upload/binary` (after `appendEvents`).

Reads after that get fresh FHIR results.

### 15.7 What the user has to remember

| Question                                           | Answer                                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Where is data really saved?                        | **Medplum.** Every signed event is `Composition` + (Observation \| MedicationStatement \| CarePlan) + Provenance. Quick notes are `Composition`. Uploads are `Binary` + `DocumentReference`. |
| Why is there still a JSON file then?               | It's a **cache + offline fallback**. Useful for demos without Medplum credentials, and to bridge Medplum's ~few-second search-indexing lag for the just-signed event. |
| Will the timeline still work if I wipe the JSON?   | Yes. The next read repopulates from Medplum's five searches.                            |
| Will the timeline still work if Medplum is down?   | Yes. The merge falls back to whatever the JSON has.                                     |
| Where do I see if a Medplum write failed?          | The "Record updated" banner in AI Review now shows the failed kinds in red.             |

### 15.8 Acceptance check (V5)

- [ ] Sign a round, then **delete** `prototypes/data/session/<patientId>.json`, then reload the bedside shell. The signed Composition still shows up on the Timeline.
- [ ] Stop the server, edit `prototypes/data/session/<patientId>.json` to remove a record, restart. The timeline still shows that record (because Medplum has it).
- [ ] Sign a round and immediately switch tabs. The new event is visible within <1 s on Timeline, Trends, Daily, Context.
- [ ] Force a Medplum write to fail (e.g. revoke credentials mid-session). AI Review shows the red "did not save to Medplum" banner.
- [ ] While Live Capture is recording, complete an upload from a separate flow. The Timeline updates without clearing the live capture transcript.

## 16. Per-bed session lifecycle (V6)

The bedside tablet is **one-patient-at-a-time**. The operator picks a patient on
the portal, walks up to the bed, captures rounds / vitals / notes / uploads, and
explicitly **ends the session** before moving to the next patient. There is no
silent patient switch.

### 16.1 The lifecycle

```
Portal picker  ──►  Bedside (locked to PATIENT_ID)  ──►  End & discharge  ──►  Portal picker
   ▲                       │                                    │                    │
   │                       ├─ record / upload / note ──────────►│                    │
   │                       └─ Medplum writes happen continuously                     │
   └──────────────────────────────────────────────────────────────────────────────────┘
                              ?ended=<patientId> banner
```

### 16.2 Patient binding rules (`prototypes/02-bedside-tablet/index.html`)

The shell resolves `PATIENT_ID` in this order, **never** falling through to a stale localStorage value:

1. `?patient=…` query parameter — canonical, set by the portal.
2. `sessionStorage['healther:tabPatientId']` — survives a soft reload **of this tab only**.
3. Demo fallback `ramesh-kumar-sharma`.

This means a stale id from a previous bedside tab cannot silently rebind a fresh session to the wrong patient. The bedside also paints a topbar **patient pill** (`<displayName> · <patientId>`) so the bound patient is visible from every screen.

### 16.3 The "End session" button

Two new pieces of UI:

- A red `⏏ End session` button next to the existing Lock button on the topbar.
- A confirmation modal that shows: `rounds`, `vitals`, `meds`, `notes`, `uploads`, `plan items` captured during this session, plus an optional free-text discharge note.

Confirming hits **`POST /api/v1/patient/:id/discharge`** (see §16.4), then:

1. Wipes per-patient `localStorage` keys: `healther.liveCapture.<id>`, `healther.pendingCapture.<id>`.
2. Wipes the in-flight `sessionStorage` capture key.
3. Clears the cross-tab `healther:patientId` default if it pointed at the discharged patient.
4. Replaces the URL with `../../index.html?ended=<patientId>` so the portal renders the success banner.

### 16.4 `POST /api/v1/patient/:id/discharge`

Implemented in `server/api-routes.mjs`. Side-effects:

- **Medplum** (best-effort, individual failures captured in `fhirFailures[]`):
  - `Composition` of `type.text = 'Discharge summary'`, `status = 'final'`, `subject = Patient/<id>`, `author = [{ display: <practitioner> }]`, with `section[0]` carrying the discharge note text and an optional `section[1]` for disposition.
  - `Provenance` linking the signing practitioner to that Composition.
  - Active `Encounter` for the patient flipped to `status = 'finished'` with `period.end = now` (best-effort — skipped silently if no open encounter is found).
- **Local mirror**: appends a `kind = 'composition'` row of `category = 'rounds'` with `typeLabel = 'Discharge summary'` so the timeline still shows the bookend even if Medplum is offline.
- **Audit**: emits an `AuditEvent` of action `'discharge'` carrying the `compositionId`, `provenanceId`, `encounterUpdated` flags.
- **Cache**: invalidates the Medplum-timeline cache for that patient so the next read pulls fresh data.

Response shape:

```json
{
  "ok": true,
  "patientId": "ramesh-kumar-sharma",
  "compositionId": "<uuid>",
  "provenanceId": "<uuid>",
  "encounterUpdated": true,
  "source": "medplum",
  "fhirFailures": [],
  "summary": "<discharge note text>",
  "endedAt": "2026-04-26T22:31:07.028Z"
}
```

When Medplum is down or rejects the write, `compositionId` becomes `local-<uuid>` and `source = 'local'`; the local mirror row still appears on the timeline.

`clearLocal: true` in the request body additionally wipes `prototypes/data/session/<id>.json`. The shell does **not** pass this by default — keeping the JSON cached makes the discharged patient's timeline still browsable from another tab — but admins can call the endpoint with `clearLocal: true` to scrub the demo data.

### 16.5 Portal: arrival from end-session (`index.html`)

When the portal sees `?ended=<id>`:

- Renders a green `✓ Session ended for "<id>". Pick the next patient below…` banner.
- Removes `localStorage['healther:patientId']` if it equals the ended id, plus the per-patient capture keys.
- Strips both `?ended=` and `?patient=` from the URL via `history.replaceState`, so a refresh does not re-fire the banner or re-bind to the discharged patient.
- Selects + focuses the picker input so the operator can type the next patient and hit Enter.

### 16.6 What a complete session looks like end-to-end

1. Operator opens `index.html`, types `bhaskar-test`, clicks **Apply** then the bedside card.
2. Bedside opens at `?patient=bhaskar-test`. The topbar pill shows `Bhaskar Test · bhaskar-test`.
3. Operator records rounds, uploads a report, signs a quick note. Every event lands in Medplum (`Composition` + `Observation`/`MedicationStatement`/`CarePlan` + `DocumentReference`) and mirrors locally.
4. Operator clicks `⏏ End session`, reviews the captured-event counts, optionally types `Stable, discharged home`, clicks **End & discharge**.
5. Shell `POST`s the discharge. Medplum receives Composition + Provenance, the open Encounter flips to finished. The local timeline row is appended. AuditEvent fires.
6. Operator lands back on the portal with the green banner. Picker is empty. They type the next patient and walk to the next bed.

## 17. Timeline polish (V7)

Four small but high-leverage refinements layered on top of V6.

### 17.1 Drafts no longer pollute the timeline

`Composition.status = 'preliminary'` (and any local mirror row whose `state !== 'verified'`) is now filtered out of the merged timeline at three layers:

- `server/medplum-timeline.mjs::compositionToEvent` returns `null` for any `Composition.status` not in `{ 'final', 'amended' }`.
- `fetchMedplumTimeline` filters out `state !== 'verified'` rows after projection.
- `mergeTimelines` filters the merged set again so rogue `state === 'ai'` rows from the local mirror or the demo seed bundle are dropped.
- `server/index.mjs::mergedTimelineEvents` filters the appended demo seed events too.

Result: AI drafts are still pickable from AI Review (so the clinician can sign them), but they do not appear as "Event Chambrie · AI draft pending approval" rows on the verified record.

### 17.2 Click-to-expand summary chips on round events

Each round Composition record persisted by `POST /api/v1/record/sign-composition` now carries two new fields:

```js
{
  chips: [
    { label: '3 vitals',   icon: 'gauge',       variant: 'verified', category: 'vitals'   },
    { label: '1 med',      icon: 'pill',        variant: 'warning',  category: 'meds'     },
    { label: '3 symptoms', icon: 'thermometer', variant: 'neutral',  category: 'symptoms' },
    { label: '1 plan item',icon: 'clipboard',   variant: 'info',     category: 'plan'     },
  ],
  details: {
    vitals:   [{ icon, label, sub?, variant }, ...],
    meds:     [{ icon, label, sub?, variant }, ...],
    symptoms: [{ icon, label, sub?, variant }, ...],
    plan:     [{ icon, label, sub?, variant }, ...],
  },
}
```

The Patient Timeline `EventCard` (`Patient Timeline.html`) checks each chip for `category` + matching `details[category]`. Tappable chips render as a button with a chevron, and on click slide a `bg-sunken` strip down inline (180 ms `healtherSlideDown` keyframe). No nav, no modal — same design language as the rest of the timeline. Untappable chips (no matching details) keep the read-only Chip render.

The `mergeTimelines` dedupe was extended so when the Medplum copy of a round wins (event older than the 5 s race window), the locally-stitched `details` and `chips` are still preserved on the merged row — Medplum doesn't store them, but they're free to keep on top of the FHIR-canonical event.

### 17.3 Medication name refinement

Three layers of belt-and-braces cleanup:

1. **OpenAI extraction prompt** (`server/ai/extract-openai.mjs`): the `name` field must be the canonical drug name only — strip filler ("given him", "started on", "tab", "syrup", "inj"); fix common Indian-pharmacy transliterations ("pentacid" → Pantocid, "asprin" → Aspirin, "paracet"/"pcm" → Paracetamol, "ompra" → Omeprazole). The `text` field reads as a clean prescription phrase: `"<Name> <dose> <ROUTE> <FREQ>"`.
2. **Server-side fallback** (`server/event-icons.mjs::cleanMedicationName`): even if the model leaks filler, the writer applies a regex pass that strips leading verbs and runs the same transliteration table before persisting. Numbers, units, and short uppercase tokens (IV, BD, ORS) are preserved as-is.
3. **FHIR write hygiene** (`server/fhir-extraction-writer.mjs`): `MedicationStatement.medicationCodeableConcept.text` now stores **only the canonical drug name**. Dose / route / frequency live exclusively in `dosage[0]`. This stops the timeline from showing redundant `"Pantocid 40 mg · 40 mg"` titles.

Net effect on the timeline: `"given him pentacid 40 mg iv bd"` → `Pantocid 40 mg IV BD` with a `start` action chip.

### 17.4 Distinct vital + symptom icons

`server/event-icons.mjs` exposes two lookup helpers used by both the Medplum-side projector (`server/medplum-timeline.mjs`) and the local mirror projector (`server/session-store.mjs`):

| Domain    | Helper                  | Mapping                                                                                       |
| --------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| Vitals    | `vitalIconForKind(kind)`| `bp → gauge`, `hr → heart-pulse`, `temp → thermometer`, `spo2 → droplets`, `rr → wind`, `pain → target`, `glucose → flask-conical`, `weight → scale`, fallback `activity` |
| Symptoms  | `symptomIconForName(s)` | regex table over the symptom name: fever → thermometer, cough → wind, breathlessness → cloud-fog, chest pain → heart-crack, headache → brain, dizziness → rotate-3d, nausea → frown, diarrhoea → droplet, rash → flame, fatigue → battery-low, edema → circle-dot, palpitations → heart-pulse, abdominal pain → donut, joint/back pain → bone, generic pain → target |

The helpers are wired into:

- `medplum-timeline.mjs::observationToEvent` — both the symptom branch (sets `typeIcon`) and the vital branch (sets `typeIcon` and the leading chip icon).
- `session-store.mjs::toTimelineEvent` — same fields for the mirror.
- `api-routes.mjs::buildDetailsFromExtraction` — uses the helpers to populate the per-item rows inside `details.vitals[].icon` and `details.symptoms[].icon`.

Result: the timeline no longer renders four identical thermometer stamps for "Fever / Cough / Chest pain / Pain". Each row gets a glyph that visually maps to what it actually is.

### 17.5 Acceptance check (V7)

- [ ] Sign a round whose extraction has 3 vitals (BP, HR, Temp), 2 meds (one starting, one continuing), 4 symptoms (cough, fever, chest pain, headache), 1 plan item. Each row appears on the timeline with a unique icon (`gauge`, `heart-pulse`, `thermometer`; `wind`, `thermometer`, `heart-crack`, `brain`).
- [ ] The round summary card on the Timeline shows tappable chips `3 vitals · 2 meds · 4 symptoms · 1 plan item`. Click each chip → strip slides down listing the specific items with their kind-specific icons and severity / dose chips. Click again → it collapses.
- [ ] Speak "Started him on pentacid 40 mg IV BD" → AI Review's medication chip and the timeline both show `Pantocid 40 mg IV BD` with action `start`.
- [ ] An unsigned draft Composition exists on Medplum (e.g. you opened AI Review and started but didn't sign). It is reachable from AI Review but does NOT appear on the Patient Timeline.

### 16.7 Acceptance check (V6)

- [ ] Bedside topbar shows the bound patient name + id at all times. Refreshing the tab keeps the same patient. Opening a new tab without `?patient=` falls back to the demo patient (not the previous tab's patient).
- [ ] Clicking `End session` shows accurate counts in the modal (rounds / vitals / meds / notes / uploads / plan).
- [ ] Confirming the modal `POST`s to `/api/v1/patient/:id/discharge` and returns 200 with a `compositionId`.
- [ ] After discharge, the patient's timeline shows a "Discharge summary" event at the top.
- [ ] Browser is redirected to the portal with `?ended=<id>` → banner is visible, picker has no preselected patient, focus is on the input.
- [ ] Refreshing the portal does not re-show the banner or re-bind to the discharged patient.
- [ ] Opening the bedside again with a different `?patient=` starts a clean session — no leftover transcripts, no leftover pending captures from the previous patient.

---

## 18. Timeline polish — round two (V8)

Layered on top of V7. Five tightly-scoped fixes the user surfaced after living with V7:

### 18.1 Every round expands, not just the last one

Previously only rounds signed in the *current* session had `details` (those were stitched at sign time). Older rounds — fetched from Medplum — had empty chips and no expansion. Fix: `server/medplum-timeline.mjs::fetchMedplumTimeline` now groups every co-fetched `Observation`, `MedicationStatement`, and `CarePlan` activity under its parent `Composition` (via `derivedFrom` / `supportingInfo`), and `compositionToEvent` re-builds the `chips[]` (with `category`) and the `details` payload for **every** Composition row on the timeline.

That makes the click-to-expand strip work the same on a round signed five minutes ago as on one signed five days ago.

### 18.2 Medication phrasing keeps the speaker's verb

V7 stripped "given him" and rendered just `Pantocid 40 mg IV BD`. The user wanted the speaker's natural phrasing preserved — only the drug spelling and route/freq tokens normalised.

`server/event-icons.mjs` now exposes two helpers:

- `cleanMedicationName(raw)` — strict canonical name (`"Pantocid"`); used for `MedicationStatement.medicationCodeableConcept.text` and details-strip chip labels.
- `formatMedicationPhrase(raw)` — *natural* phrase normalisation: keeps verbs, fixes drug spelling, capitalises sentence start, uppercases `IV / IM / SC / PO / BD / TDS / QID / PRN / OD / HS / SOS`. So `"given him pentacid 40 mg iv bd"` → `"Given him Pantocid 40 mg IV BD"`.

The OpenAI extraction prompt (and the `medications` snippet prompt) was updated to emit a natural `text` field and a canonical `name` field — the writers now persist both. `medications[].text` is the timeline title; `medications[].name` is the canonical key for FHIR.

### 18.3 "93 beats per minute" → vital, with belt-and-braces

Two layers:

1. **Prompt** — `server/ai/extract-openai.mjs` was extended with explicit phrasings for HR / BP / temp / SpO2 / RR / pain (e.g. `"92 beats per minute" → kind=hr, unit=bpm`). The snippet prompt for vitals got the same examples.
2. **Heuristic fallback** — a new `extractVitalsHeuristic(transcript)` regex extractor (in the same file) scans the transcript for these phrasings independently of the model. `mergeHeuristicVitals(extraction, transcript)` adds anything the model missed (deduped by `kind:value:valueDiastolic`). The `/api/v1/ai/extract` and `/api/v1/ai/extract-snippet` (vitals) routes invoke it before responding. This guarantees that simple HR / BP utterances always become a vital row, even if the model is having a bad day.

### 18.4 Trends sees Medplum-only vitals

`vitalsSeries(patientId)` previously read only the local session-store mirror, so Trends went blank if the local file was cleared (e.g. after discharge or a server restart). The `/healther/v1/patient/:id/events` endpoint now builds the series from **the merged timeline**: it parses every `Observation`-sourced vital row into `{ kind, value, unit, at }` and merges those points into the local-mirror series, deduping by `(kind, ms, value)`. Result: Trends keeps drawing the heart-rate / temperature / SpO2 sparklines as long as Medplum has the data, regardless of local cache state.

### 18.5 Distinct icons per medication action

`server/event-icons.mjs` now also exposes `medicationActionIcon(action)` and `medicationActionVariant(action)`:

| Action     | Icon          | Variant   |
| ---------- | ------------- | --------- |
| `start`    | `circle-play` | verified  |
| `stop`     | `circle-stop` | critical  |
| `change`   | `repeat`      | warning   |
| `review`   | `eye`         | warning   |
| `continue` | `pill`        | neutral   |

These are wired into both projectors (`session-store.mjs::toTimelineEvent` and `medplum-timeline.mjs::medicationStatementToEvent`) for the per-row icon + chip, and into `api-routes.mjs::buildDetailsFromExtraction` and `medplum-timeline.mjs::buildDetailsFromDerived` for the details-strip rows.

### 18.6 Acceptance check (V8)

- [ ] Sign two separate rounds in one session. Switch to the Timeline. Both round cards show tappable summary chips, and each can independently expand its own details strip.
- [ ] Refresh the page (so all rounds come from Medplum, none from the local mirror). Both rounds still expand identically — chips and details are reconstructed from the FHIR derived resources.
- [ ] Speak "given him pentacid 40 mg IV BD" during a round. AI Review's med chip and the Timeline both show `Given him Pantocid 40 mg IV BD` with a `start` action chip rendered using the `circle-play` icon.
- [ ] Speak "heart rate is 93 beats per minute". The vitals chip in AI Review shows `HR 93 bpm`. After signing, the Timeline shows a `Heart rate: 93 bpm` row with the `heart-pulse` icon, and the Trends tab adds a new point to the HR sparkline.
- [ ] Speak each of "started Aspirin", "continue Pantocid", "stop Heparin", "change Lasix dose", "review Telma" across rounds. Each med row on the Timeline shows a different icon (`circle-play`, `pill`, `circle-stop`, `repeat`, `eye`).

---

## 19. Bed-centric enrolment, dictionary boost, relative time, PRN meds (V9)

V9 reshapes the workflow around **the bed**, not the patient slug. The bedside tablet is anchored to a stable bed identity (e.g. `GM-3B-12`); patients are admitted to the bed, captured against, and discharged. Plus three orthogonal STT/extraction upgrades: a curated drug dictionary boosting Deepgram + post-snapping medication names, relative-time resolution on vitals/symptoms/meds, and PRN/conditional medications with inline triggers.

> See `BACKLOG.md` for items we explicitly **deferred** from this milestone (background batch re-transcription, diff UI for amendments, dictionary expansion, role-based auth, etc.).

### 19.1 Bed admit screen + portal launcher (chunk 3)

The portal `index.html` now opens with a **Beds** strip above the four-card workspace deck:

- Each occupied bed is a tile showing `bed label · ward`, the patient name, primary condition and admission day. Tapping it opens the bedside tablet bound to that patient and bed (`?patient=…&bed=…`).
- Each empty bed is a dashed tile that links to `Admit Patient.html?bed=<bedId>`.
- A `+ New bed admission` link creates a fresh bed binding from scratch.
- The four-card "demo workspace" deck (Bedside / Mobile / Nurse / Admin) stays underneath as the **showcase / demo** path so the design surfaces are still browsable with the canonical Ramesh demo patient. Backed by a clear "Demo workspace" banner so it doesn't get confused with real admits.

`Admit Patient.html` is a single-screen form that captures the **signboard** in one shot: bed identity (id, label, ward, department), patient identity (display name, MRN, sex, age/DOB) and signboard fields (primary condition, allergies, attending doctor, admission day). On submit it POSTs `/api/v1/beds/:bedId/admit`, stores the resolved patientId in `localStorage`, and redirects to the bedside.

### 19.2 What the admit endpoint does

`POST /api/v1/beds/:bedId/admit` — implemented in `server/bed-management.mjs`. The flow:

1. **`ensureBedLocation`** — find or create a FHIR `Location` keyed by `identifier=https://healther.io/bed|<bedId>`, `physicalType.coding.code=bd`. Idempotent across re-admits.
2. **`findOrCreatePatient`** — lookup by `identifier=https://healther.io/mrn|<MRN>`. If not found, create a new `Patient` with `name.text`, `gender`, `birthDate`, MRN identifier, and three extensions (`primary-condition-summary`, `attending-practitioner-name`, `admission-day`).
3. **`openEncounter`** — create a new `Encounter` (status=in-progress, class=IMP) with `subject → Patient`, `period.start = now`, `location[0].location → bed Location`.
4. **Use the Medplum-assigned Patient UUID as the canonical `patientId`** in the bed registry and the redirect URL. Without this, downstream FHIR writes would aim at a Patient resource that doesn't exist (silent failures). Falls back to a sluggified id only when Medplum is offline.
5. **Persist the bed registry** to `prototypes/data/session/beds/<bedId>.json` so the portal launcher and the synthesized-context fallback can read the signboard fields even without Medplum.

### 19.3 End of stay: discharge + bed release

The existing `POST /api/v1/patient/:id/discharge` (writes the discharge `Composition`, flips Encounter `status=finished`) is unchanged. New: the bedside shell now calls **`POST /api/v1/beds/:bedId/release`** immediately after discharge succeeds. Release marks the bed empty in the registry while preserving the patient's clinical history in Medplum and the local mirror.

The portal launcher then shows the bed back as **Empty — admit a patient**, ready for the next admit.

### 19.4 Translation prompt is ward-round-aware

`server/ai/translate-openai.mjs` was rewritten with explicit context: this is a **doctor-patient conversation during inpatient ward rounds in India**. The prompt:
- Preserves numeric values, units, drug names, and dose tokens verbatim.
- Handles Hindi/English code-switching by rendering the result entirely in clinical English.
- Keeps clinical idioms ("nil orally", "PRN", "BD") in the canonical short form.
- Refuses to invent data — empty conversation ⇒ empty translation.

### 19.5 Clinical drug dictionary + Deepgram keyterm boost + fuzzy-snap

A curated drug dictionary lives at `server/clinical-dictionary.json` — a small first cut (~30 ward-round drugs: Pantocid, Crocin, Dolo 650, Augmentin, Aspirin, etc.) with each entry containing `name`, `generic`, `aliases[]` (common misspellings + brand siblings).

`server/clinical-dictionary.mjs` exposes:
- `getKeyterms()` — array of canonical names, fed to Deepgram via `keyterm=…` query params on both batch (`server/stt/deepgram.mjs`) and streaming (consumed by `Live Capture.html` and the AI Review mic snippet via `/api/v1/stt/deepgram-token`).
- `snapDrugName(token)` — fuzzy-snap a single token to a dictionary entry (Levenshtein ≤2, whole-word match on canonical name or alias).
- `snapPhraseDrugs(phrase)` — walks a phrase token-by-token and snaps drug-like words.

Both `/api/v1/ai/extract` and `/api/v1/ai/extract-snippet` apply `snapDrugName` to `medication.name` and `snapPhraseDrugs` to `medication.text` after extraction. `server/fhir-extraction-writer.mjs::medicationToStatement` does the same before writing to Medplum, so a mistranscribed `pentacid` in either the canonical name or the natural phrase becomes `Pantocid` end-to-end.

### 19.6 Relative-time resolution on vitals / symptoms / meds

> "He had a fever of 99 one hour ago. Now BP is 140 over 90."

The extraction schema gained an `effectiveAt` field on `vitals[]`, `symptoms[]`, and `medications[]` (nullable ISO-8601 datetime). The OpenAI prompt is given a "Now" anchor (passed by the route handler as the current ISO time) and the rule: **resolve any relative-time phrase against this anchor; emit one row per timestamp** (so `"99 one hour ago, 101 now"` → two vital rows).

Writers thread this through:
- `server/session-store.mjs::extractionToRecords` uses `v.effectiveAt || base.at` for the row timestamp instead of always using sign time.
- `server/fhir-extraction-writer.mjs` uses `v.effectiveAt || at` for `Observation.effectiveDateTime`, `MedicationStatement.effectiveDateTime`.

Net effect: the **Trends** tab plots vitals at the time the doctor *said they happened*, not the time the round was signed.

### 19.7 PRN / conditional medications with inline trigger

The `medications[]` schema gained a free-text `condition` field. Prompts capture phrases like *"only when there is a fever"*, *"if BP > 160"*, *"as needed for pain"* and emit them on the conditional med row.

Persistence:
- **Medplum** — `MedicationStatement.dosage[0].asNeededBoolean = true` and `dosage[0].asNeededCodeableConcept.text = condition`. Plus a `Trigger: <condition>` line appended to `MedicationStatement.note[]` so the condition survives even on minimal FHIR readers.
- **Local mirror** — `record.condition` carried forward through `normalizeMedication`.

Display:
- Timeline / details strip: title becomes `Paracetamol 500 mg PO — only when there is a fever` and a `PRN` chip is added next to the action chip. Implemented in `session-store.mjs::toTimelineEvent`, `medplum-timeline.mjs::buildDetailsFromDerived` + `medicationStatementToEvent`, and `api-routes.mjs::buildDetailsFromExtraction`.
- AI Review (`AI Event Summary Review.html`) — the `MedicationRow` now shows an editable **Condition / trigger** input. Doctors can correct or add the trigger before signing. The `medicationKey` includes `condition` so two rows with the same drug + dose but different triggers are kept separate.

### 19.8 Auto-supersede on `change` / `stop`

When a new `MedicationStatement` is written with `action ∈ {change, stop}`, `server/fhir-extraction-writer.mjs::supersedePriorActive` searches Medplum for any other `MedicationStatement` on the same patient with `status=active` and a case-insensitive name match, and flips its `status` to `completed` (for `change`) or `stopped` (for `stop`). It also adds a `Superseded by MedicationStatement/<newId> (<action>) at <when>` note and closes the old `effectivePeriod`. Best-effort — failures don't block the new statement.

This stops the chart from simultaneously showing `Paracetamol 1 g IV BD` (the original active order) and `Paracetamol 500 mg PO PRN for fever` (the new PRN change) both as active.

### 19.9 Acceptance check (V9)

- [ ] Open the portal. The Beds strip lists every bed in the registry with the right occupied/empty state. Tapping an empty bed opens the Admit screen pre-filled with the bed id.
- [ ] Submit the Admit form for a brand-new bed. The portal returns to the bedside tablet with the patient's name, MRN, bed label, primary condition and attending all visible in the topbar.
- [ ] Speak `"He had a fever of 99 one hour ago, 101 now."` during a round. AI Review shows two separate temperature rows; the Trends tab plots both at their actual effective times.
- [ ] Speak `"Reduce paracetamol to 500 mg, only when there is a fever."` AI Review shows a medication row with an editable `Condition` field pre-filled with the trigger and a `PRN` chip on the row.
- [ ] After signing the round, the Medplum `MedicationStatement` has `dosage[0].asNeededBoolean = true` and the trigger text on `asNeededCodeableConcept.text`.
- [ ] Sign a follow-up round with `"Stop the paracetamol."` The earlier `MedicationStatement` flips to `status=stopped` automatically; the new one is the only active row.
- [ ] Speak `"Pentacid 40 mg IV BD"` (mistranscribed). The medication chip and the FHIR `MedicationStatement.medicationCodeableConcept.text` both read `Pantocid`.
- [ ] End session. The bed pill on the portal flips back to `Empty` and the next admit opens cleanly with no leftover state from the previous patient.

---

## 20. V10 — AI Review polish + retroactive-fact dedupe

This section covers three follow-ups on top of V9.

### 20.1 Canonical drug name on the AI Review row

`AI Event Summary Review.html` previously fell back to the speaker's natural phrase (`m.text`) when the model didn't return a canonical `name`. That meant rows could show `"Given him Pantocid 40 mg IV BD"` in the name input, which the doctor then had to manually rewrite.

The new `coerceMedication`:
- Prefers `m.name` (canonical, set by the server's fuzzy-snap step).
- Falls back to `m.drug`.
- As a last resort, runs `deriveDrugNameFromText(m.text)` against the curated drug dictionary fetched from `/api/v1/stt/deepgram-token` (the same `keyterms` Deepgram boosts) to recover the canonical name. Conservative — only matches the dictionary, never invents a name.
- Never falls back to the full `text` for the name field.

`MedicationRow` was restyled so the canonical name is visually prominent (bold, primary-coloured pill) and a warning badge appears when no canonical drug name was identified (`⚠ No canonical drug name detected — please type the actual medicine.`). The doctor sees at a glance what the AI thinks the drug is, distinct from the editable natural phrase.

### 20.2 Larger AI summary + transcript area

The AI summary textarea on the Review screen used to be `minHeight: 140`, with the transcript collapsed inside a `<details>` block (`minHeight: 160`). Lots of empty vertical space when the page rendered.

Changes:
- AI summary `minHeight` → `280`, padding bumped, font 14 → 14.5.
- Transcript `<details>` opens by default, `minHeight` → `240`, padding bumped.
- Two-column grid template `1.25fr 1fr` → `1.6fr 1fr` so the summary side gets the extra width too.

### 20.3 Retroactive fact dedupe on the timeline

When a doctor says *"his temperature was 99 two hours ago, it's 101 now"*, the model emits two vital entries: one with `effectiveAt = 2h ago`, one with `effectiveAt = null` (i.e. now). Previously **both** appeared on the timeline AND were also counted in the Composition row's `2 vitals` chip — so the historical vital showed up twice (once as a standalone row at its historical time, once inside the round's chip strip).

New rule, threshold-based (5 min):

- A fact with `|effectiveAt − roundSignedAt| < 5 min` is folded into the Composition row's chip and details strip. It does **not** appear as a standalone timeline row.
- A fact with `|effectiveAt − roundSignedAt| ≥ 5 min` is considered "retroactively logged". It appears as a **single** standalone timeline row at its historical time, tagged with a dashed `Logged retroactively · HH:MM` badge that points back to the round it was captured during. It is **excluded** from the Composition's chip count.
- The Composition gains a `n retroactive` chip when at least one fact was pulled out for retroactive treatment, so the doctor still sees that the round produced more than what's listed in `n vitals / n meds / n symptoms`.

Implementation:
- `RETRO_THRESHOLD_MS = 5 * 60 * 1000` is the shared constant. Defined in `server/api-routes.mjs`, `server/session-store.mjs`, and `server/medplum-timeline.mjs` to keep the three projection paths consistent.
- `api-routes.mjs::buildChipsFromExtraction(extraction, signedAt)` and `buildDetailsFromExtraction(extraction, signedAt)` — exclude items where `effectiveAt` is far from `signedAt` and append the retroactive count chip.
- `session-store.mjs::sessionEventsForTimeline` — builds a `compositionId → signedAt` map, suppresses non-retroactive fact rows that already belong to a Composition, and tags retroactive ones with `retroactive: true` + `retroactiveAtLabel`.
- `medplum-timeline.mjs::observationToEvent`/`medicationStatementToEvent` — same logic on the FHIR side, using each resource's `derivedFrom Composition/X` reference and the Composition's `date` to compute drift. `groupDerivedByComposition` also skips retroactive resources so they don't double-count in the Composition row's chips.
- `Patient Timeline.html::EventCard` — renders the `Logged retroactively · HH:MM` badge next to the type label when `event.retroactive === true`.

### 20.4 Acceptance check (V10)

- [ ] Speak `"Vitals from two hours ago were 99 degrees, right now 101 and heart rate 88."` Sign the round.
- [ ] Open the timeline. Exactly **one** row exists for the historical 99 °F (at the actual −2h time) with a dashed `Logged retroactively · HH:MM` badge; the live 101 °F + HR 88 do **not** appear as standalone rows — they're inside the round's `2 vitals` chip.
- [ ] The round chip strip also shows `1 retroactive`. Tapping `2 vitals` expands and lists only the two live vitals (no duplicate of the 99 °F).
- [ ] Open the AI Review screen. Each medication row shows the canonical drug name in bold colour at the top; the natural phrase still appears in the chip text. If the canonical name is missing, a warning banner asks the doctor to type the drug.
- [ ] The AI summary card and transcript card both render noticeably taller than before, with no large empty area below them when the screen first loads.

---

## 21. V11 — Doctor mobile, unified ward state, durable drafts

This section covers the work to make the dashboard, doctor mobile, and nurse panel feel like one product without changing the existing visual language.

### 21.1 Unified ward state (`server/ward-state.mjs`)

Single helper `getWardState({ wardCode })` merges three inputs:

1. `prototypes/data/ward-mock.json` — the static seed (stable bed numbering, demo patients including the Ramesh hero).
2. `prototypes/data/session/beds/*.json` — the local bed registry written by `admitPatientToBed`. Registry rows win for any bed they cover, and registry-only beds (admitted to a brand-new bedId) are appended.
3. Per-patient session events from `prototypes/data/session/<patientId>.json` — used to derive `flag`, `pendingApprovals`, `lastEventAt`, `sessionEventCount`.

`server/dashboards.mjs` now reads from this single helper for:

- `GET /healther/v1/ward/:wardCode/dashboard` (nurse station)
- `GET /healther/v1/practitioner/:id/queue` (doctor mobile)
- `GET /healther/v1/practitioner/:id/pending` (doctor mobile inbox, new)
- `GET /healther/v1/launcher/summary` (launcher card, new)
- `GET /healther/v1/usage/metrics` (admin)
- `GET /healther/v1/devices/status` (admin)

A patient admitted via `Admit Patient.html` now appears in nurse dashboard, doctor queue, launcher beds grid, and admin metrics on the next refresh — no static-mock drift.

### 21.2 Durable AI drafts

`POST /api/v1/record/draft-composition` now appends a session-store event of shape:

```json
{
  "kind": "composition",
  "state": "draft",
  "compositionId": "...",
  "title": "...",
  "summary": "...",
  "typeIcon": "sparkles"
}
```

Re-saving the same draft replaces the prior row (`removeDraftCompositions`). On `POST /api/v1/record/sign-composition`, the matching draft row is removed and the verified composition row takes its place. This means:

- Pending counts on every dashboard are real and move the moment a draft is saved or signed.
- The doctor mobile pending inbox lists exactly the unsigned drafts.
- The bedside timeline never shows the same composition twice (draft + verified).

### 21.3 Doctor mobile screens

Four mobile HTML files, all phone-framed (390 × 844 with notch on desktop, full-viewport on real phones via `@media (max-width: 480px)`):

- `Patient List.html` — live queue, attention sort, bottom-tab Pending badge wired to `counts.pending`. Tap = `Patient Glance.html?patient=…&bed=…`.
- `Patient Glance.html` — pending drafts for this patient, today's verified events, latest vitals (HR/BP/Temp/SpO₂ tiles), active meds, recent verified rail. Sticky bottom: `Quick approve` (green) + `Open bedside`.
- `Pending Approvals.html` — cross-patient inbox via `/practitioner/:id/pending`. Empty state: green check + "All caught up". Tap = `Quick Approve.html?patient=…&compositionId=…`.
- `Quick Approve.html` — loads the draft via `/healther/v1/patient/:id/context`, presents the AI draft text in an editable textarea with the amber AI-draft treatment, signs via `/api/v1/record/sign-composition`, shows a green confirmation card.

### 21.4 Nurse dashboard polish

- Empty bed cards now route directly to `Admit Patient.html?bed=<bedId>` on tap.
- Header gained an "Admit" CTA (primary teal) next to the recording pill.
- "Recording active" pill is now data-driven (`summary.activeRecording > 0`); shows the bed number when one bed is live, falls back to "No active recording".
- "Open bedside" button now routes via the canonical workspace shell (`prototypes/02-bedside-tablet/index.html?patient=…&bed=…&tab=record`) instead of opening a raw screen.

### 21.5 Streamlined admit

`Admit Patient.html` keeps the same visual sections (Bed / Patient / Signboard) and the same colors_and_type tokens. Behavioural changes only:

- Either Full name OR MRN is now sufficient (the form requires one of the two; helper text makes this explicit).
- Successful admit shows an inline `verified-bg` confirmation card with three buttons: **Open bedside**, **Add another patient**, **Back to ward**. No more silent redirect.

### 21.6 Acceptance check (V11)

- [ ] Open `Admit Patient.html?bed=GM-3B-30`, fill in MRN only (no name), submit. Confirmation card appears; the bed shows up in `nurse-dashboard.html`, in `index.html` bed grid, and in `Patient List.html` doctor queue without any restart.
- [ ] Drive the demo Ramesh patient to a saved AI draft via `AI Event Summary Review.html`. The Pending tab badge in `Patient List.html` increments; `Pending Approvals.html` lists exactly one row; `Patient Glance.html?patient=ramesh-kumar-sharma` shows it under "Pending sign-off".
- [ ] In `Quick Approve.html`, edit the text, tap "Approve & sign". Verified state appears; the row disappears from `Pending Approvals.html`; nurse dashboard pending count drops by one.
- [ ] On a real phone (or browser viewport ≤ 480 px), all four mobile screens fill the viewport with the same chip / button / colour treatments as the rest of the product.

