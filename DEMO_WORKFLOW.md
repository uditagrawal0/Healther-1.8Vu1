# Healther IPD — Demo Walkthrough

> **Read this first.** This is the walkthrough document for non-engineer reviewers (clinicians, hospital ops, investors). It explains *what happens, why it matters, and where the AI is doing the work* — without code.
>
> Engineers should still read `WORKFLOW.md` and `PIPELINE.md` for the canonical contract; those remain unchanged.

---

## 1. The 30-second pitch

A doctor walks up to a hospital bed. They tap a tablet, the patient's chart wakes up. They speak the round in normal English-and-Hindi like they always do. By the time they finish, the AI has already produced a structured draft of every fact they mentioned — vitals, symptoms, medication changes, plan items — and every piece is editable. The doctor scans it, fixes anything wrong, and signs once. The chart updates everywhere it needs to.

That's the whole product. Everything else is in service of that loop.

**Four non-negotiables, baked into every screen:**

1. **AI never writes to the record.** It produces a *draft*. A clinician must sign before anything becomes part of the chart.
2. **The chart is FHIR.** Every signed event becomes a real `Composition` + `Provenance` + per-fact `Observation` / `MedicationStatement` / `CarePlan` — not a Healther-proprietary blob.
3. **The capture-anywhere principle.** Any way a clinician naturally records information — talking, photographing a prescription, uploading a scan — produces the same draft, reviewed in the same place.
4. **Visible AI provenance.** Amber border = AI draft. Green check = signed. The two states never bleed into each other.

---

## 2. The end-to-end demo, in pictures

```mermaid
flowchart LR
    subgraph Bedside["🛌 Bedside tablet"]
        Lock["Lock screen<br/>(unlock with badge tap)"]
        Workspace["Workspace shell<br/>(top tabs: Capture · Views)"]
    end

    subgraph Capture["🎙️ Capture surfaces"]
        Live["Live recording<br/>browser ↔ Deepgram WebSocket"]
        Upload["Upload / photo<br/>image or PDF"]
    end

    subgraph AI["✨ AI pipeline"]
        STT["Deepgram STT<br/>Hindi + English<br/>+ speaker labels"]
        OCR["OpenAI Vision<br/>OCR + classify"]
        Extract["OpenAI extract<br/>symptoms · vitals · meds · plan"]
        Translate["OpenAI translate<br/>(if non-Latin > 20 chars)"]
        Summarize["Anthropic / OpenAI<br/>event summary"]
    end

    Review["🟡 AI Review<br/>amber draft<br/>(everything editable)"]
    Sign["✅ Sign<br/>composition + provenance + per-fact fan-out"]

    subgraph Record["📋 The record"]
        Timeline["Patient Timeline"]
        Daily["Daily Handoff<br/>(4 sections)"]
        Trends["Trends<br/>(sparklines)"]
        Audit["Audit feed<br/>(admin)"]
    end

    Lock --> Workspace
    Workspace --> Live & Upload
    Live --> STT --> Extract
    Upload --> OCR --> Translate --> Extract
    Extract --> Review
    Live -.summary.-> Summarize --> Review
    Review --> Sign
    Sign --> Timeline & Daily & Trends & Audit
```



If a single thing in this whole picture should *land* with the reviewer, it's that **the green box on the right is FHIR**, not an internal toy schema. Anyone who later wants to plug Healther into their HIS does it the day they want to.

---

## 3. The five slices — what to look at, in order

Each slice maps to one screen (or one server boundary). Open them in this order if you're driving the demo live.

### Slice 1 · Live capture

> *"Doctor walks to the bed and starts talking."*

```mermaid
sequenceDiagram
    autonumber
    participant Dr as Doctor
    participant LC as Live Capture (browser)
    participant DG as Deepgram (WSS)
    participant API as Healther API
    participant LLM as OpenAI extract

    Dr->>LC: Tap red button
    LC->>API: GET /api/v1/stt/deepgram-token
    API-->>LC: short-lived JWT + clinical keyterms
    LC->>DG: open WebSocket (bearer JWT)
    Dr->>LC: speaks "BP one-twenty over eighty…"
    DG-->>LC: interim transcript (italic)
    DG-->>LC: is_final segments + speaker labels
    LC-->>LC: every 6s: extract draft chips
    LC->>API: POST /api/v1/ai/extract { transcript }
    API->>LLM: redact PII → JSON-schema extract
    LLM-->>API: { symptoms, vitals, medications, plan }
    API-->>LC: structured chips
    Dr->>LC: Tap stop
    LC->>LC: flush buffer, fresh extract pass
    LC->>Workspace: postMessage capture-ready
    Workspace->>AI Review: open with payload
```



**What to point out on screen:**

- The *italic caret* on the live bubble is the Deepgram interim. The committed grey/blue/green bubbles are `is_final` segments. This is real diarization — three speakers (doctor, patient, nurse) get different avatar colours.
- The orange chips on the right populate **as the doctor speaks**, not after stop. That's the "sense of progress" bar.
- The pencil next to a speaker bubble actually changes who said the line. (This was a placeholder before — now it cycles doctor → patient → nurse so on-the-spot corrections stick.)
- **Pause is real.** Pressing pause now mutes the mic and stops shipping audio to Deepgram, instead of just stopping the clock while still recording. Critical for the consent banner saying what's actually happening.
- The confidence chip in the recording banner is the running average Deepgram confidence over finalised phrases. It tells the doctor whether the room was loud, the speech was unclear, etc.

### Slice 2 · Upload & OCR

> *"There's a paper prescription on the bedside table."*

```mermaid
sequenceDiagram
    autonumber
    participant Dr as Clinician
    participant UP as Upload screen
    participant API as Healther API
    participant MED as Medplum (FHIR)
    participant Vision as OpenAI Vision
    participant LLM as OpenAI extract

    Dr->>UP: drop PDF / take photo
    UP->>UP: pre-flight (mime + 30 MB limit)
    UP->>API: POST /api/v1/upload/binary
    API->>MED: create Binary + DocumentReference
    API-->>UP: { url, documentReferenceId }
    UP->>API: POST /api/v1/ocr/openai
    API->>Vision: image_url, hint, patient PII hints
    Vision-->>API: { text, fields, warnings }
    API->>API: redact patient name + MRN in returned text
    API-->>UP: OCR result + classification chip
    UP->>API: POST /api/v1/ai/translate (if non-Latin)
    UP->>API: POST /api/v1/ai/extract
    UP->>Workspace: capture-ready (preserves any in-flight live recording)
```



**What to point out on screen:**

- **The size + type chips on each row.** Rejection happens *before* the upload starts now — a 200 MB file gets a clear "30 MB limit" message instead of a silent server 413 with HTML body.
- **"Looks like · prescription / report / chart"** appears as soon as OCR returns. That's a lightweight content classifier we run on the OCR'd text — no extra LLM round trip — so the row tells you what kind of document it is at a glance.
- **PII is redacted on the OCR'd text before it leaves the API.** The patient's printed name and MRN get tokenized to `[NAME]` / `[MRN]`. The same redactor catches +91 phone numbers, Aadhaar numbers, and emails.

### Slice 3 · AI Review (the heart of the product)

> *"Everything the AI thinks happened — confirm or fix."*

```mermaid
flowchart TB
    Open["Open with capture-ready payload"]
    Trans{"Transcript<br/>has > 20 non-Latin chars?"}
    Translate["/ai/translate<br/>swap text, keep raw under details"]
    Extract["/ai/extract<br/>final pass merged into editable chips<br/>(clinician edits never get clobbered)"]
    Summary["/ai/summarize<br/>provider = SUMMARY_PROVIDER<br/>(can fall back)"]
    Edit["✏️ User edits anything<br/>· tap chip to edit value<br/>· cycle plan due-in chip<br/>· per-field 🎙 mic add"]
    Save["Save draft<br/>creates preliminary Composition"]
    Sign["Sign · two-phase commit"]

    Open --> Trans
    Trans -- yes --> Translate --> Extract
    Trans -- no --> Extract
    Open --> Summary
    Extract --> Edit
    Summary --> Edit
    Edit --> Save --> Sign

    subgraph SignPath["What 'Sign' actually does"]
        S1["1. Re-save draft so Medplum<br/>narrative reflects latest edits"]
        S2["2. PUT Composition.status = final<br/>+ section[0].text = signed narrative"]
        S3["3. Per-fact fan-out:<br/>Observation, MedicationStatement,<br/>CarePlan"]
        S4["4. Provenance with<br/>practitioner reference + targets"]
        S5["5. AuditEvent (or fallback journal<br/>if Medplum is offline)"]
        S6["6. Verify Composition.status<br/>round-trips as 'final'"]
    end

    Sign --> S1 --> S2 --> S3 --> S4 --> S5 --> S6
```



**What to point out on screen:**

- The **amber → green** transition. Before sign, every card has the amber AI border. After sign, the locked banner appears, the Composition exists in FHIR, and the timeline updates within 30s (or instantly via the postMessage refresh).
- **Save before sign is automatic and non-negotiable now.** Earlier we had a subtle race where Save could write text A, then the user edits to text B, and Sign sealed text A into Provenance. Sign now always re-saves first, so what the doctor approves is what gets locked.
- **Failure honesty.** If Provenance fails for any reason, the success banner tells you `N items did not save to Medplum (provenance, …)`. The Composition still goes final (we can't un-sign once status is flipped without losing the narrative we just wrote), but we never lie about partial state.
- **Editable everything.** Every chip is an `<input>`. The "due in" picker for plan items always reflects the free-text, so the chip and the text field can never disagree. Click on a vital row → change BP from 130/85 to 140/90 — the new value wins on next AI extract pass; the model never overwrites your edit.
- **Voice-add-to-field.** The little 🎙 next to "Symptoms" / "Vitals" / "Meds" / "Plan" opens a modal that records ~5–10 seconds, runs a per-field extraction prompt, and lets you accept the proposed items. Same Deepgram WebSocket; just a tighter prompt.

### Slice 4 · Views (timeline, daily, trends)

> *"Everyone else looks at the chart."*

```mermaid
flowchart LR
    Sign["Sign event"] --> Bus["Workspace shell broadcasts<br/>healther:record-updated"]
    Bus --> Refresh["Each open iframe re-fetches<br/>healther/v1/patient/.../context"]
    Refresh --> TL["Timeline · adds row at top"]
    Refresh --> DH["Daily Handoff · 4 sections"]
    Refresh --> TR["Trends · new vital point on sparkline"]
    Refresh --> NU["Nurse dashboard · bed flag flips out of 'approval pending'"]
```



**What to point out on screen:**

- **The Timeline isn't just session-state.** Every row is one of: a Medplum Composition / Observation / MedicationStatement / CarePlan / DocumentReference. The dedupe layer collapses local-mirror rows once Medplum's search index catches up.
- **Demo seeds disappear once a real round is signed.** The 3-day demo seed history (Day 1 admit, Day 2 evening round, …) only shows when neither Medplum nor the session store has any verified rows for the patient. The moment you sign a Day 3 round, the chart switches to *real* data and the demo seeds step aside — no double-counting.
- **Daily Handoff is now 4 sections** (Symptoms · Events · Vitals · Plan), matching the original product charter, instead of just a flat "Today" list. The right-hand AI handoff draft is generated from the same content.
- **Trends shows real time on the X axis.** Compound titles like "Temp 37.8 °C · BP 128/82 · HR 84 · SpO₂ 96 %" parse into four points; BP shows both systolic and diastolic on the same chart instead of dropping diastolic; spacing is honest (a vital captured 4 hours later sits 4 hours along the axis, not "next index").
- **The Trajectory mini-card on the timeline is wired.** It computes from the patient's actual vitals (earliest → latest delta), with a tasteful "needs at least two readings" placeholder when there isn't enough data. No more hardcoded "Fever 39.2 → 37.8" for every patient.

### Slice 5 · The companion surfaces (nurse, admin, doctor mobile)

> *"And the rest of the hospital is also looking."*

```mermaid
flowchart TB
    Sign["Round signed"]
    NurseUpdate["Nurse station<br/>bed flag re-derived from live activity:<br/>pendingCompositions > 0 ⇒ approval"]
    AdminUpdate["Admin panel<br/>audit feed merges: Medplum AuditEvents +<br/>session events + fallback journal"]
    DocMobile["Doctor mobile<br/>pendingApprovals row count<br/>opens canonical workspace shell"]

    Sign --> NurseUpdate
    Sign --> AdminUpdate
    Sign --> DocMobile
```



**What to point out on screen:**

- **The nurse dashboard updates instantly now.** Before, bed flags were a static field in `ward-mock.json` — flagged "approval pending" meant whatever the JSON said at boot. Now the flag is derived from session activity (`pendingCompositions > 0`), and the dashboard listens to `healther:record-updated` so the bed re-evaluates the moment the doctor signs.
- **The admin audit feed shows three sources together.** Medplum `AuditEvent` resources, our session-store events, and the fallback journal (rows captured when Medplum was unreachable). You can see the difference visually — every row carries a `source` chip — so an auditor can tell exactly which mode the system was in when the event happened.
- **Doctor mobile bypasses no shell.** Tapping a patient on Patient List now opens the canonical workspace shell at `?tab=timeline`. Previously it dropped into the raw Timeline iframe so the doctor lost access to Capture / Review without going back. One workspace, one entry.

---

## 4. Four "wow" callouts you can use mid-demo

These are the moments you say out loud, not just point at.

### Callout 1 — *"Watch the chip appear before he finishes the sentence."*

When the doctor says "BP one twenty over eighty, pulse ninety-two, sat ninety-six on room air", the four vital chips show up on the right *while he's still talking*. That's because Deepgram is streaming `is_final` segments in real time and we're running an extraction pass every 6 seconds (or whenever the transcript grew by 60+ chars). The doctor never stops his round to look at a screen.

### Callout 2 — *"The amber-to-green transition is the entire compliance story."*

There is no in-between state. Every screen draws AI-authored content with an amber left border. Every screen draws clinician-signed content with a green border and a lock icon. There is no row, anywhere, that mixes the two. That's how you can tell, at a glance, what's been verified vs what's pending — and that's also why every signed event creates a `Provenance` resource that points back at the agent who approved it.

### Callout 3 — *"Type a Hindi prescription into the demo. It auto-translates, then auto-extracts."*

The pipeline detects ≥ 20 non-Latin characters and routes the text through `/ai/translate` first, then re-runs extraction on the English version. The original text stays attached as a `<details>` block under the transcript so the trail is preserved. Same logic kicks in for Devanagari / Tamil / any other non-Latin script in OCR'd documents.

### Callout 4 — *"It works without Medplum, and the chart is honest about it."*

If Medplum is unreachable, `Sign` still produces a structured local record, the timeline still updates, and AuditEvents go to a JSONL journal on disk. The signed banner says "Record updated · visible on timeline (local)" — never lies about source. When Medplum comes back, the journal is replayable. This means a 4G network blip in a Tier-2 hospital ward never blocks the doctor from signing.

---

## 5. What we deliberately punted to V2 (this is the side-bar)

> **Why include this?** Reviewers always ask "but does it…?". The honest answer is: *here's what V1 doesn't do, on purpose, and here's the file that tracks each one.*

Every item below has a corresponding entry in `BACKLOG.md`. Each one was descoped with a deliberate trade-off, not by accident.


| What V1 doesn't do                                          | Why                                                                                                                                                       | Where it's tracked                                      |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Real auth / role / sign-in                                  | Demo runs as a single shared session. Practitioner identity is name-based, not OAuth.                                                                     | `BACKLOG.md` §9                                         |
| Full diff UI between AI extract and clinician edits         | We show amber → green; we don't yet show "the AI said 130/85, you typed 140/90".                                                                          | `BACKLOG.md` §1                                         |
| Image PII redaction (pixel-level)                           | OCR text is redacted on the way back; pixels are not. PHI on a printed prescription header is captured by the Vision model as text first, then tokenized. | `BACKLOG.md` §1                                         |
| PDF rasterization for multi-page reports                    | Vision reliably parses page 1 of a PDF; multi-page lab reports surface a structured warning telling the user to upload page images.                       | `BACKLOG.md` §1                                         |
| MedicationRequest (orders) vs MedicationStatement (capture) | V1 records "what the patient is on" via `MedicationStatement`. Pharmacy ordering needs `MedicationRequest`, which requires real prescriber auth.          | `PROJECT_CHARTER.md` §FHIR data model · `BACKLOG.md` §9 |
| Replay of fallback journal into Medplum on reconnect        | Journal exists; replay job is V2.                                                                                                                         | `BACKLOG.md` §1                                         |
| Batch re-transcription of stored audio                      | Streaming is canonical for V1. The batch endpoint exists but is dev-only.                                                                                 | `BACKLOG.md` §1 · `server/api-routes.mjs` JSDoc         |
| Real-time multi-doctor conflict resolution                  | One clinician at a time on a bed. Concurrent rounds aren't merged.                                                                                        | `BACKLOG.md` §9                                         |
| Automated test infrastructure                               | Manual demo walk-through is the V1 acceptance gate.                                                                                                       | `BACKLOG.md` §10                                        |


If a reviewer's "but does it…" question lands on this list, the answer is: *not in V1, here's the file, here's the trade-off*. That's a lot more credible than "we'll get to it".

---

## 6. Running the demo locally (for the technical reviewer in the room)

```bash
# from repo root
npm install
cp .env.example .env   # then add OPENAI_API_KEY, DEEPGRAM_API_KEY, optionally ANTHROPIC + MEDPLUM
npm run dev
# open http://localhost:3000 — that's the launcher
```

**Healthcheck endpoint:** `GET /api/v1/health` returns `{ openai, anthropic, deepgram, medplumConnected, summaryProvider }`. If any AI key is missing, the corresponding screen surfaces a "not configured — edit manually" affordance and the rest of the loop still works. There is no key combo that breaks the demo.

**The five demo URLs:**


| URL                                                                                  | What it is                         |
| ------------------------------------------------------------------------------------ | ---------------------------------- |
| `/`                                                                                  | Launcher — pick a surface          |
| `/prototypes/02-bedside-tablet/index.html?patient=ramesh-kumar-sharma&tab=record`    | Doctor at bedside, ready to record |
| `/prototypes/02-bedside-tablet/index.html?patient=ramesh-kumar-sharma&tab=ai-review` | The amber-draft review screen      |
| `/nurse-dashboard.html`                                                              | Ward 3B at the nurse station       |
| `/admin-panel.html`                                                                  | Audit + adoption dashboard         |


---

## 7. Where to read more, depending on the audience

- **Clinician reviewer** → just this file. Go in screen-by-screen, slice by slice.
- **Hospital ops / IT** → `PROJECT_CHARTER.md` (architecture + FHIR resources) plus `WORKFLOW.md` §13 (lock / workspace model).
- **AI / ML reviewer** → `PIPELINE.md` (model choices, redaction boundary, structured-output schemas).
- **Engineer joining the team** → `BUILD_PLAN.md` first, then `WORKFLOW.md`, then `PIPELINE.md`. Skim `BACKLOG.md` to understand what's intentionally V2.

---

*Healther IPD · V1 demo · This document was last refreshed alongside the polish-pass bug fixes; see git log for the exact set of changes that landed.*