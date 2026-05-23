# AI Review build-out — symptoms, vitals, medications, plan

> The bedside flow is **STT → AI extract → Human review & edit → Sign → FHIR**. STT is now solid (`docs/STT_BATCH_VS_STREAMING.md`). This doc covers the four blocks after STT: data shape, the voice-edit UX, persistence, and exactly how the structured facts land in Medplum.

---

## 1. Pipeline (after STT)

```
Live Capture / Upload
        │  transcript (string)
        ▼
/api/v1/ai/translate    (only if non-Latin > 20 chars)
        │
        ▼
/api/v1/ai/extract      ← OpenAI Structured Outputs (json_schema, strict)
        │  { symptoms[], vitals[], medications[], plan[], concerns[], confidence }
        ▼
AI Event Summary Review.html
   ├── editable list per category
   ├── sliders for numeric fields (severity, vitals)
   ├── per-row delete (✕)
   ├── "Add by voice" mic per category  ──▶ /api/v1/ai/extract-snippet
   └── Save draft → Approve & sign
        │
        ▼
/api/v1/record/sign-composition
   ├── Composition (status: final)
   ├── Provenance (signer)
   ├── Observation × N (vitals + symptoms)
   ├── MedicationStatement × N
   ├── CarePlan (plan items as activities)
   └── AuditEvent (sign action)
```

---

## 2. Canonical extraction shape

**Versioned**: `extraction.version = 2`. All clients must accept either `version: 2` (new) or no version (legacy v1 — `{text}` only). The merge logic in `mergeFacts()` handles both.

### `symptoms[]`
| Field | Type | Notes |
|---|---|---|
| `name` | string | Short noun phrase: "cough", "chest pain", "shortness of breath". |
| `severity` | int 0–10 | Slider value. 0 = absent, 10 = worst. Default 5 if model didn't pick. |
| `onset` | string \| null | Free text: "since 2 days", "this morning". |
| `text` | string | Human-readable summary; falls back to `name`. |

### `vitals[]`
| Field | Type | Notes |
|---|---|---|
| `kind` | enum | `bp` \| `hr` \| `temp` \| `spo2` \| `rr` \| `glucose` \| `pain` \| `weight` \| `other` |
| `value` | number | Primary value. For BP this is **systolic**. |
| `valueDiastolic` | number \| null | Only for `bp`. |
| `unit` | string | mmHg \| bpm \| °C \| % \| /min \| mg/dL \| kg \| score. Defaulted from `kind`. |
| `text` | string | Optional human label, e.g. "BP 130/85 mmHg". |

### `medications[]`
| Field | Type | Notes |
|---|---|---|
| `name` | string | Drug name as spoken: "paracetamol", "amoxicillin". |
| `dose` | string \| null | "500 mg", "1 g". |
| `route` | string \| null | "oral", "iv", "im", "sc", "inh", "topical". |
| `frequency` | string \| null | "BD", "TDS", "QID", "stat", "PRN", "8 hourly". |
| `action` | enum | `start` \| `continue` \| `stop` \| `change` \| `review`. Default `continue`. |
| `text` | string | Combined display string. |

### `plan[]`
| Field | Type | Notes |
|---|---|---|
| `text` | string | Single sentence: "Repeat CBC in 6 hours". |
| `dueIn` | string \| null | Free text: "6 h", "tomorrow morning". |
| `category` | string \| null | Optional: "test", "imaging", "consult", "discharge", "med-change". |

### `concerns[]`
Array of strings (red-flag findings the model wants the clinician to notice). Renders above the editor as warning banners. Not persisted — purely a UX nudge.

### `confidence`
`high | medium | low`. Surfaces as a chip in the header so the clinician knows how sceptically to read the draft.

---

## 3. Per-field voice add ("Add by voice")

Each category editor has a mic button next to its **+ Add** button.

**Flow**

1. User taps mic on, say, the Vitals card.
2. The page opens a small modal that opens a Deepgram WebSocket (same `nova-3 + multi + diarize + numerals` settings as Live Capture).
3. User speaks just the snippet: *"BP one twenty over eighty, pulse ninety two, sat ninety six on room air"*.
4. On stop, the page POSTs the snippet text to `POST /api/v1/ai/extract-snippet` with `{ snippet, field: 'vitals' }`.
5. Server runs a **focused, smaller-model** extraction (`gpt-4o-mini`) against a schema scoped only to that field, returns `{ items: [...] }`.
6. The page **merges** items into the existing list (same `mergeFacts` rules — user edits stay, only genuinely new items append).
7. Modal closes; the new rows show with a brief AI-shimmer highlight so the clinician can spot them.

**Why a separate endpoint?**

- Faster + cheaper than re-running the full extraction prompt.
- Lower hallucination risk — one category, one schema, one task.
- Works even when there's no full transcript yet (for ad-hoc additions).

---

## 4. Sliders & cross buttons

| Field | Control | Range / behaviour |
|---|---|---|
| Symptom severity | Slider (0–10) + numeric tick | Colour: 0–3 green, 4–6 amber, 7–10 red. Click the number to type directly. |
| Vital `bp` | Two number inputs side-by-side: systolic / diastolic | Range 50–250 / 30–150. |
| Vital `hr` | Slider 30–220 bpm | Amber outside 60–100. |
| Vital `temp` | Slider 35.0–42.0 °C, step 0.1 | Amber outside 36.0–37.5. |
| Vital `spo2` | Slider 70–100 % | Amber <94, red <90. |
| Vital `rr` | Slider 8–40 /min | Amber outside 12–20. |
| Vital `glucose` | Number input mg/dL | No slider (range too wide). |
| Vital `pain` | Slider 0–10 | Same colour ramp as symptom severity. |
| Vital `weight` | Number kg | No slider. |
| Medication `route`, `frequency`, `action` | Pill-pickers (chips) | Click cycles or dropdown. |
| Plan `dueIn` | Text input + quick-pick chips ("now", "1 h", "6 h", "tomorrow") | Free text accepted. |

Every row has a circular **✕** in the top-right that removes it. Holding shift + ✕ removes without confirmation; otherwise tap-tap.

---

## 5. Persistence — local session store

`extractionToRecords()` in `server/session-store.mjs` converts the structured extraction into per-fact records keyed by `kind`. New shape mapping:

| Extraction field | Session record `kind` | Notes |
|---|---|---|
| `symptoms[]` → 1 record each | `symptom` | Stores `name`, `severity`, `onset`, `text`. |
| `vitals[]` of kind `bp` → 1 record | `observation` | Stores both systolic and diastolic in `components`. |
| `vitals[]` of any other kind → 1 record | `observation` | `label`, `value`, `unit`, plus the kind. |
| `medications[]` → 1 record each | `medication` | `name`, `dose`, `route`, `frequency`, `action`. |
| `plan[]` → 1 record each | `plan` | `text`, `dueIn`, `category`. |

All records carry `compositionId` so the timeline can group facts back to the round they came from.

---

## 6. Persistence — Medplum FHIR mapping

When Medplum is connected, the **sign endpoint** writes proper FHIR resources alongside the Composition + Provenance. Each clinical fact links back to the Composition via `derivedFrom` so the audit chain is intact.

### Symptoms → `Observation`

```json
{
  "resourceType": "Observation",
  "status": "final",
  "category": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "exam", "display": "Exam" }] }],
  "code": { "text": "Cough" },
  "subject": { "reference": "Patient/{id}" },
  "encounter": { "reference": "Encounter/{id}" },
  "effectiveDateTime": "2026-04-25T11:30:00Z",
  "valueInteger": 6,
  "note": [{ "text": "Severity 6/10 · since 2 days" }],
  "derivedFrom": [{ "reference": "Composition/{id}" }]
}
```

> Symptom code text is what the clinician spoke; coding to SNOMED CT can be a Phase 6 enhancement via Medplum's `$translate` operation or a Claude-driven post-process.

### Vitals → `Observation` with LOINC

| Vital `kind` | LOINC | Component shape |
|---|---|---|
| `bp` | **85354-9** "Blood pressure panel" | Two `component[]` entries — systolic 8480-6 (mmHg), diastolic 8462-4 (mmHg). |
| `hr` | **8867-4** "Heart rate" | `valueQuantity` bpm. |
| `temp` | **8310-5** "Body temperature" | `valueQuantity` °C. |
| `spo2` | **59408-5** "Oxygen saturation" | `valueQuantity` %. |
| `rr` | **9279-1** "Respiratory rate" | `valueQuantity` /min. |
| `glucose` | **2345-7** "Glucose" | `valueQuantity` mg/dL. |
| `weight` | **29463-7** "Body weight" | `valueQuantity` kg. |
| `pain` | **38208-5** "Pain severity score" | `valueInteger` 0–10. |
| `other` | (no LOINC) | `code.text` = `vital.text`, `valueQuantity` if numeric. |

Category is `vital-signs` for hr/bp/temp/spo2/rr/weight; `survey` for pain; `exam` for "other".

### Medications → `MedicationStatement`

```json
{
  "resourceType": "MedicationStatement",
  "status": "active",
  "medicationCodeableConcept": { "text": "Paracetamol 500 mg" },
  "subject": { "reference": "Patient/{id}" },
  "context": { "reference": "Encounter/{id}" },
  "effectiveDateTime": "2026-04-25T11:30:00Z",
  "dosage": [{
    "text": "500 mg oral TDS",
    "route": { "text": "oral" },
    "timing": { "code": { "text": "TDS" } }
  }],
  "note": [{ "text": "Action: continue" }],
  "derivedFrom": [{ "reference": "Composition/{id}" }]
}
```

> If `action` is `stop`, status becomes `stopped`. If `change`, status stays `active` and `note` records the change.

### Plan → `CarePlan`

A single `CarePlan` per signed event with one `activity` per plan item:

```json
{
  "resourceType": "CarePlan",
  "status": "active",
  "intent": "plan",
  "subject": { "reference": "Patient/{id}" },
  "encounter": { "reference": "Encounter/{id}" },
  "period": { "start": "2026-04-25T11:30:00Z" },
  "activity": [
    { "detail": { "status": "scheduled", "description": "Repeat CBC in 6 h", "scheduledTiming": { "code": { "text": "6 h" } } } },
    { "detail": { "status": "scheduled", "description": "Chest X-ray PA view" } }
  ],
  "supportingInfo": [{ "reference": "Composition/{id}" }]
}
```

### Composition link-back

After all child resources are created, the server PATCHes the Composition with an `entry[]` section listing every created Observation / MedicationStatement / CarePlan. This makes Composition the navigable root of the round.

### Failure mode

If Medplum write fails for any individual resource, that resource is logged and skipped — the Composition is still signed and the local session store still gets the fact. The signed `AuditEvent` records the partial-write outcome so admin panel sees it.

---

## 7. Models & prompts

| Stage | Model | Why |
|---|---|---|
| Translation (Hindi → English) | `gpt-4o-mini` | Fast, accurate enough for code-switched ward dialogue. |
| Full extraction | **`gpt-4o`** (default) — overridable via `OPENAI_EXTRACT_MODEL` | Larger context handles long rounds; structured outputs make schema strict. |
| Per-field snippet extraction | `gpt-4o-mini` | Single category, short input — cheaper + faster. |
| Event summary / handoff / SOAP draft | `gpt-4o` (or Claude when `SUMMARY_PROVIDER=anthropic`) | Reasoning + writing style. |

All prompts live in `server/ai/*.mjs`. Strict JSON schema (Structured Outputs) means we no longer need to defensive-parse — the SDK guarantees the response matches the schema.

---

## 8. Rollout order

1. Backend schema upgrade + snippet endpoint.
2. Session-store mapping for the new shape.
3. Sign-composition writes the FHIR fact resources + Composition entry link.
4. Frontend: shared `Slider`, `MicButton`, `MicSnippetModal`.
5. Frontend: per-category editors replacing `EditableList`.
6. Smoke-test the round trip on `ramesh-kumar-sharma`.
7. Once green, enable on the other demo patients.

Backwards compatibility: legacy `{text}` items continue to round-trip (the sign endpoint coerces them into reasonable defaults — symptoms become `severity=5`, vitals become `kind=other`, meds become `action=continue`). No data loss.
