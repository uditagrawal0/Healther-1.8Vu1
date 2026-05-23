# Healther IPD — Backlog

> Things we discussed and explicitly *deferred* from the V9 roadmap. Each item
> includes enough context that we can pick it up cold later without re-litigating
> the design conversation.
>
> See `WORKFLOW.md` for what is actually implemented.

---

## 1. Background batch re-transcription pipeline

**Status:** deferred (V9+ MVP does not include this).

**Goal.** Live STT (Deepgram streaming) is the interactive draft — the doctor sees text appear and reacts. After round-end, run a second pass through a **higher-quality batch transcription + translation + extraction** path and store the result as **audit-quality material** alongside the live record. Medplum is the source of truth — the batch output is persisted there too, not just locally.

**Trigger choice (revisit when implementing).**
- Trigger on **explicit round-end / sign**, NOT on silence inside a round. Silence-driven processing duplicates work and creates churn. Decided in plan brainstorm.
- 20 s of silence as an *interim hint* (live extractor refresh) is fine — but the heavy batch pipeline only fires on round-close.

**Storage shape.**
- Raw audio uploaded to server during/after capture. Persist as FHIR `Media` (preferred) or `Binary` referenced by a `DocumentReference` whose `category = audit-quality-audio`.
- Batch transcript stored as a separate `DocumentReference` with `category = audit-quality-transcript`, linked back to the round `Composition` via `relatesTo`.
- The signed `Composition` is **never overwritten**. If batch extraction differs, surface it as an `Amendment` Composition pointing at the original via `relatesTo: { code: 'amends' }`.

**Open UX questions to resolve when implementing.**
- If the doctor is still in AI Review when the batch pass finishes, show a non-destructive banner: "Better extraction available — apply?" Their explicit acceptance is the audit event.
- Diff UI for clinical text is its own non-trivial UI engineering project. v1: side-by-side. v2: highlighted deltas.
- If the doctor signed before batch finishes, store batch as audit-quality only — no automatic amendment.

**Roll-out shape (when we do this).**
- **MVP**: store audio, run a single batch re-transcription on round-end, attach as audit material. No diff UI yet. ≈ 1 week.
- **V1**: re-extraction + "better extraction available" banner. ≈ 2 weeks.
- **V2**: amendment Composition with diff UI. ≈ 3+ weeks.

**Why deferred.** Asynchronous improvement layer. The rest of the roadmap should not block on this.

---

## 2. Diff UI for amended Compositions

**Status:** deferred (depends on §1 V2).

When the batch extraction differs from the live one, we need to surface the *diff* to the clinician — not just two versions side-by-side. Highlights:
- Drug name changes (e.g. live extracted "Pentacid", batch extracted "Pantocid").
- Dose / route changes.
- Vitals added or removed.
- Plan items rewritten.

Acceptable v1: side-by-side panels with copy-from-batch buttons. Production v2: inline diff with red/green strikethrough. Treat this as a separate UI epic, not part of the audio pipeline work.

---

## 3. Clinical dictionary expansion

**Status:** seeded in V9 with ~30 ward-round drugs in `server/clinical-dictionary.json`. Long-tail expansion deferred.

**Next steps when revisiting.**
- Pull the CDSCO published-brands list (Indian regulator) and trim to the top 200–500 ward-round drugs by usage frequency.
- Curate brand-family aliasing (Telma family, Crocin family, etc.) so fuzzy-snap stays inside families and never crosses (`Telmisartan` should never snap to `Telma` if both exist as valid distinct entries).
- Add procedure / symptom aliases (e.g. "shortness of breath" ≡ "SOB" ≡ "dyspnea").
- Source: WHO essential drug list cross-referenced with Indian generics.

**Why the manual curation matters.** Pure Levenshtein snapping causes "Telmisartan → Telma" or "Augmentin → Aspirin" cross-snaps. The dictionary must be curated by family, not character distance.

---

## 4. Multi-tablet / multi-encounter realism

**Status:** out of MVP scope.

**Multi-tablet on same bed.** A night nurse on her phone + the bedside tablet should converge on the same Encounter. FHIR-as-source-of-truth makes this work *if* both clients always read live. The local mirror cache adds skew. When this becomes a real problem: switch to subscription / push from Medplum, not periodic polling.

**Re-admission of the same patient.** When the same MRN re-admits, we should reuse the existing `Patient` resource and start a new `Encounter`. V9 admit screen looks up by MRN; out-of-scope: cross-MRN deduplication, nominal matching for emergency cases, address-based merging.

---

## 5. Inactivity-driven processing (silence triggers)

**Status:** considered, not implementing.

**Idea.** When live STT detects 20 s+ of silence mid-round, run an interim extraction pass on what's been said so far.

**Why we said no for now.** Adds compute churn (pause = re-extract = wasted tokens). The live extractor already runs every few seconds during streaming. Wait for round-end and run batch once.

**Reopen if:** users complain that they want a "checkpoint" save during long rounds and feel the streaming refresh isn't enough.

---

## 6. Provincial language packs

**Status:** out of scope, mentioned for completeness.

Today the system handles Hindi-English code-switching well via Deepgram's `multi`. Tamil, Telugu, Bengali, Marathi support is largely a Deepgram model question — we'd need to keyterm-boost regional pharmacy brand names per state. Defer until there's a paying ward in a non-Hindi belt.

---

## 7. AuditEvent search optimization

**Status:** known problem.

`logAiSuggestionAudit` writes an `AuditEvent` for every extract / sign / discharge / quick-note. This volume will hurt search performance on Medplum once we have hundreds of patients. Mitigation: configurable sampling (`AUDIT_LOG_SAMPLING=0.1` env var) for bulk events, full audit retained for sign / discharge.

---

## 8. Live extraction → AI Review handoff polish

**Status:** working but rough.

The "Add by voice" flow re-opens recording on top of an existing transcript. There's no UI affordance yet for "edit this specific chip with my voice" — it's all-or-nothing. Tighten the per-chip voice-edit UX in a future pass.

---

## 9. Permission / role model

**Status:** not started.

Today every API call attributes to a generic "Clinician" or to whatever string is passed as `practitionerDisplay`. There's no real auth gate — Medplum would accept whatever client-credentials the server is configured with. For production we need:
- Practitioner login (Medplum already supports this via SMART-on-FHIR).
- Role-based authority (junior resident can draft, attending must sign).
- Provenance.agent.who pointing at a real `Practitioner` resource, not a free-text display.

This is its own milestone.

---

## 10. Conditional med trigger refinement

**Status:** v1 implemented in V9 chunk 2 (free-text `condition` field). Improvements:
- Map free-text triggers to `Condition` codes ("for fever" → `SNOMED 386661006 Fever`).
- Trigger thresholds ("if BP > 160" → structured `Observation` reference rule).
- Auto-suggest when adjacent vitals violate the trigger ("temp 38.5 logged → patient is now eligible for the PRN paracetamol").

Out of MVP scope.

---

## 11. Testing infrastructure

**Status:** ad hoc.

Smoke tests live in `/tmp/smoke-*.py` files I generate during development. They're not committed and don't run in CI. Worth a follow-up PR to:
- Move smokes to `test/smoke/*.mjs` checked in.
- Wire into npm scripts: `npm run smoke:v9`.
- Add a fake-Medplum harness so smokes can run against a local stub when there's no FHIR connectivity.

---

## 12. Role-based medication model (prescribed vs administered)

**Status:** not started — explicitly requested by stakeholder, deferred for scope.

Today the data model conflates the two roles in `MedicationStatement`:

- A doctor saying "Start paracetamol 500 mg PO BD" (a **prescription**) and
- A nurse saying "Gave 500 mg paracetamol now" (an **administration**)

both produce the same `MedicationStatement` with the same chip, same icon, same row. The two are clinically different — prescription is an *order*, administration is a *fact about what was given*. They live on different FHIR resources (`MedicationRequest` vs `MedicationAdministration`) and on different chart sections in real EMRs.

**Plan when we pick this up:**

1. **Schema extension.** Add a `roleEvent` enum to the medication and vital extraction schema in `server/ai/extract-openai.mjs`:
   ```
   roleEvent: 'prescribed' | 'administered' | 'noted' | 'recorded'
   ```
   The existing `text` field continues to hold the verbatim natural-language phrase.

2. **Speaker correlation.** Thread Deepgram's diarisation `speaker` label into the extraction prompt as a hint:
   - speaker tagged "doctor" → bias `roleEvent` to `prescribed`
   - speaker tagged "nurse" → bias to `administered`
   - speaker tagged "patient" → bias to `noted`
   The model can override; the hint is not a hard constraint.

3. **FHIR mapping** (in `server/fhir-extraction-writer.mjs`):
   - `roleEvent: 'prescribed'` → `MedicationRequest { intent: 'order', requester: <speaker Practitioner> }`
   - `roleEvent: 'administered'` → `MedicationAdministration { status: 'completed', performer: <speaker Practitioner> }`
   - `roleEvent: 'noted'` → `MedicationStatement { status: 'active' }` (current default behaviour)
   The PROJECT_CHARTER table needs an update to reflect these resources.

4. **AI Review UI.** Add an editable `Role` chip selector to each medication card in AI Review (`AI Event Summary Review.html`) — clinicians pre-fill from speaker hint, can correct if the AI mis-classified.

5. **Timeline render.** Each medication row gets a role badge ("PRESCRIBED" / "ADMINISTERED" / "NOTED") next to the type label. The `r.text` (natural language) becomes the title; the structured fields (Drug, Dose, Route, Frequency, Indication) render as a small sub-table.

**Why deferred.** This is a model change with FHIR-side write impact (new resources). It also touches the speaker-diarisation pipeline. Best done as its own focused PR after the data-loss + idempotency + spam fixes settle.

---

## 13. Tests ordered vs received (DiagnosticReport thread)

**Status:** not started — same shape gap as item 12.

Today a plan item `"Repeat CBC"` lives only as a `CarePlan.activity`. There's no link to:

- The **order** itself (`ServiceRequest`)
- The eventual **result** (`DiagnosticReport` + `Observation`s)
- The **status** transition (ordered → in-progress → received → reviewed)

Stakeholder request: distinguish "tests handed [ordered]" from "tests received [resulted]" in the timeline.

**Plan when we pick this up:**

1. **Plan extraction stays the same** but the writer creates BOTH:
   - `CarePlan.activity` (so the plan tab still groups under the parent round)
   - `ServiceRequest { status: 'active', intent: 'order', code: <CBC LOINC> }` (so the order is a first-class FHIR resource)

2. **Result ingestion path** (new):
   - `POST /api/v1/test-result { patientId, serviceRequestId?, type, valueText, valueQuantity?, attachments[] }` to attach a result.
   - Writer creates `DiagnosticReport { basedOn: ServiceRequest/{id}, status: 'final' }` with embedded Observations.
   - Lab uploads (PDF) attach as `DiagnosticReport.presentedForm` (Binary) instead of standalone `DocumentReference`.

3. **Timeline render.** Each test row shows two states:
   - When ordered: `Test ordered · CBC · pending` (info chip)
   - When received: collapsed under the same logical thread, with a `received at HH:MM` sub-row, and the order chip flips to `complete`.
   The thread-grouping reads `DiagnosticReport.basedOn` to know which order each result belongs to.

4. **Search-time grouping.** `medplum-timeline.mjs::groupDerivedByComposition` already groups by parent Composition. Add a parallel `groupByServiceRequest` for the ordered/received pair so the timeline can render one expandable row instead of two separate ones.

**Why deferred.** Same reason as 12 — model change with multiple FHIR resources, plus an upload-flow rewrite for lab PDFs. Worth doing alongside 12 since both are "split a single chip into ordered/produced halves."

---

## 14. Same-time event lumping for non-Composition rows

**Status:** partially implemented.

Round Compositions already lump their derived facts (Observations / MedicationStatements / CarePlan activities) under the parent row via `derivedFrom` / `supportingInfo`. What does NOT lump:

- A standalone vital captured outside a round.
- A "Add by voice" snippet that doesn't tie to a Composition.
- An upload (lab PDF) that arrives while a round is ongoing.
- Plan items written without a parent round.

These currently render as separate timeline rows even when they happened in the same minute as a round.

**Plan when we pick this up:**

1. **Time-window grouping in `mergeTimelines`**: after dedupe, scan rows in chronological order and any *fact* row within ±2 minutes of a *Composition* row gets folded into that Composition's `details` strip. Configurable threshold per category (uploads default to ±5 min because OCR latency means the upload often arrives after the round signed).

2. **Standalone fact rows** (no nearby Composition) stay as their own rows, but with an explicit `typeLabel` distinguishing them ("Vital captured", "Lab attached") so the timeline isn't confusing.

**Why deferred.** Layout-only change with subtle UX trade-offs — needs design review. Independent of items 12/13.

---

## 15. Doctor mobile push notifications

**Status:** not started.

The doctor mobile inbox (`Pending Approvals.html`) currently polls `/healther/v1/practitioner/:id/pending` every 20 s. Acceptable for a pilot demo on a phone that's already on the page, but a doctor with the app backgrounded won't get a heads-up when a nurse drops a new draft.

**Plan when we pick this up:**

1. Add a Web Push subscription endpoint (`POST /api/v1/push/subscribe { practitionerId, subscription }`).
2. Fan out from the existing `record/draft-composition` path: after the durable draft is written, look up the patient's attending practitioner via `readPractitioners(patientId)` and trigger a push to that practitioner's subscriptions.
3. Stash subscriptions in `prototypes/data/session/push.<practitionerId>.json`.
4. Native iOS / Android Web Push works on iOS Safari 16.4+ once the user adds the doctor mobile site to their home screen. That's a separate polish item.

**Why deferred.** Polling is fine for the pilot demo and avoids the iOS PWA install dance.

---

## 16. Multi-doctor practitioner queue filtering

**Status:** not started.

`/healther/v1/practitioner/:id/queue` and `/pending` currently return every occupied bed regardless of the `:id` value. The pilot ward assumes a single attending (`arvind-sharma`).

**Plan:**

1. Each admit / signboard edit sets `attendingPractitionerId` on the bed registry entry (already partially there as `attendingDisplay`).
2. `getOccupiedBeds()` filters by `attendingPractitionerId === :id`.
3. The launcher / mobile login picks the practitioner from a small registry (`server/session-store.mjs::DEFAULT_PRACTITIONERS` already has the seed).
4. Admin panel gets a "by practitioner" pivot for usage metrics.

**Why deferred.** Pilot has one attending; adding multi-attending also needs the auth model from item 9.

---

## 17. Doctor mobile glance section depth

**Status:** v1 implemented in V11; richer per-section views deferred.

`Patient Glance.html` currently shows pending drafts, today's verified events, four vital tiles, active meds, recent verified rail. Future iterations:

- "Tests" section (depends on item 13's DiagnosticReport thread).
- "Plan" section grouped by category (active vs deferred, with target dates).
- Allergy + condition list with severity sort.
- Attachments (lab PDFs) as a small carousel instead of a row in "Recent".

**Why deferred.** The current screen is enough to drive the pilot demo and the Quick Approve flow; richer drill-ins come once items 12 / 13 land their data shapes.
