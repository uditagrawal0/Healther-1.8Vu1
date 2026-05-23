# Healther IPD — AI Pipeline

This doc describes **which models** are used at each step and **how** transcription, translation, and analysis work in the IPD (inpatient) product. The production stack is **Deepgram + OpenAI**; Anthropic Claude is supported as an optional swap-in for the summarization stage only.

Unlike a pure OPD scribe that ends in "download JSON", this project ends in **a signed FHIR `Composition` + `Provenance` in Medplum** (with a local session-store fallback when Medplum is offline). Every AI call runs through a PII-redaction pass before leaving the server.

---

## 0. Mental model

```mermaid
flowchart TD
    Mic([Microphone]) --> DG["Deepgram Nova 3<br/>direct browser WS<br/>GET /api/v1/stt/deepgram-token"]
    Upload([File or Photo]) --> Bin[POST /api/v1/upload/binary]
    Upload --> OCR["OCR · OpenAI Vision<br/>POST /api/v1/ocr/openai"]
    DG --> LiveExtract["Live extract every ~6s<br/>POST /api/v1/ai/extract (OpenAI)"]
    LiveExtract --> RightPanel[Right-hand chip preview]
    DG --> Stop[User taps Stop]
    Stop --> PendingCapture[(sessionStorage: pendingCapture)]
    OCR --> PendingCapture
    PendingCapture --> AIReview[AI Review opens]
    AIReview --> Detect{"Non-Latin > 20 chars?"}
    Detect -- yes --> Translate["POST /api/v1/ai/translate (OpenAI)"]
    Detect -- no --> FinalExtract
    Translate --> FinalExtract["POST /api/v1/ai/extract final pass"]
    FinalExtract --> Summarize["POST /api/v1/ai/summarize<br/>SUMMARY_PROVIDER = openai | anthropic"]
    Summarize --> ReviewUI[Editable facts + summary]
    ReviewUI --> UserAction{User action}
    UserAction -- "Approve & sign" --> Sign["POST /api/v1/record/sign-composition<br/>fan-out to Medplum + session store"]
    UserAction -- "Download JSON" --> JSON[Local JSON export]
    Sign --> Views[Timeline / Daily / Trends auto-refresh]
    Sign --> Fan[Per-fact fan-out: Observation, MedicationStatement, CarePlan]
```

---

## 1. Transcription (Audio → Text)

| Provider | Model / API | When used |
|----------|-------------|-----------|
| **Deepgram** | `nova-3` | Always, when `DEEPGRAM_API_KEY` is set. Real-time streaming via a server-minted short-lived JWT; the browser opens a direct WebSocket to Deepgram so audio never transits our server. |

- **Config:** `model=nova-3`, `language=multi` (English + Hindi code-switching), `diarize=true`, `smart_format=true`, `interim_results=true`.
- **Token endpoint:** `GET /api/v1/stt/deepgram-token?ttl=30` returns `{ access_token, expires_in }` using `POST https://api.deepgram.com/v1/auth/grant` server-side.
- **Speaker labels:** Deepgram speaker indices are mapped in the client to `doctor / patient / nurse` for the bubble palette. Clinicians can correct labels inline.
- **Confidence:** each final transcript alternative carries a `confidence` in [0,1]. The Live Capture banner surfaces a running average as **High / Medium / Low** so clinicians can tell when the mic environment is bad.
- **Fallback:** if `DEEPGRAM_API_KEY` is missing, the Live Capture screen disables the red button and prompts the clinician to type into AI Review directly.

> Whisper (`/api/transcribe`) is *not* wired. We rely on Deepgram's multi-language model for ward audio; it handles Hindi/English code-switching better for live use.

---

## 2. Translation (Text → English, only when needed)

Runs **only** when the transcript or OCR text contains more than 20 non-Latin characters (Devanagari, Tamil, Bengali, Telugu, etc.). Triggered automatically by AI Review on mount and by Upload after OCR.

| Provider | Model | Env var |
|----------|--------|---------|
| **OpenAI** | `gpt-4o-mini` (default) | `OPENAI_TRANSLATE_MODEL` |

- **Endpoint:** `POST /api/v1/ai/translate` with `{ text }` → `{ text, sourceLangHint, model }`.
- **System prompt:** "Translate to clinical English. Preserve numbers, units, drug names, dosages, and abbreviations verbatim. Do not summarize or add commentary."
- **Zero-trust on output:** the returned English text replaces `transcript` in the UI, but the original is preserved under `rawTranscript` and shown in a collapsed `<details>` block for audit.

If `OPENAI_API_KEY` is missing, translate returns 503 and AI Review shows the raw transcript with a banner offering manual translation.

---

## 3. Analysis / Extract (English text → Structured facts)

This is **categorization-only** — no ICD-10 / CPT / LOINC / RxNorm inference. The extraction returns buckets of editable facts that the clinician reviews and signs off on.

| Provider | Model | Env var |
|----------|--------|---------|
| **OpenAI** | `gpt-4o` (default) | `OPENAI_EXTRACT_MODEL` (falls back to `OPENAI_MODEL`) |

- **Endpoint:** `POST /api/v1/ai/extract` with `{ transcript, patientId?, displayName?, mrn?, encounterId?, audit? }` → `{ extraction: { vitals, symptoms, medications, plan }, model }`.
- **JSON mode:** `response_format: { type: 'json_object' }`, strict schema enforced by the prompt.
- **Runs twice** in a normal record flow:
  - **Live preview** every ~6 seconds during recording, against the growing transcript. Fills the right-hand chip panel so the doctor can see what's being caught.
  - **Final pass** on the full transcript when AI Review opens. Results are merged into the editable facts without clobbering any edits the clinician already made (item-level equality check by `name` / `label`).
- **Audit:** when `audit: true` and `patientId` is provided, each call logs an `AuditEvent` in Medplum with the model name, token count, and truncated payload digest — no raw text.

---

## 4. Summarization (Structured facts + transcript → Prose note)

The summary is what goes into the signed `Composition.section[0].text`. It is a short clinical narrative, not a verbatim transcript.

| Provider | Model | Env vars |
|----------|--------|----------|
| **OpenAI** (default) | `gpt-4o` | `SUMMARY_PROVIDER=openai`, `OPENAI_SUMMARY_MODEL` |
| **Anthropic Claude** (optional) | `claude-3-5-sonnet-20241022` | `SUMMARY_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` |

- **Endpoint:** `POST /api/v1/ai/summarize` with `{ text, task }` where `task ∈ { event_summary, daily_summary, handoff, soap_draft, trend_narration }`.
- **Provider dispatch:** the route reads `SUMMARY_PROVIDER`. When it's `anthropic` but `ANTHROPIC_API_KEY` is missing, the server falls back to OpenAI and sets `x-healther-summary-fallback: openai` on the response; the UI shows a small "Fell back to OpenAI" chip.
- **Task prompts** are shared across providers so output shape is stable regardless of backend.

---

## 5. OCR (Image/PDF → Text)

| Provider | Model | Env var |
|----------|--------|---------|
| **OpenAI Vision** | `gpt-4o-mini` (default) | `OPENAI_OCR_MODEL` |

- **Endpoint:** `POST /api/v1/ocr/openai` (multipart, field `file`) → `{ text, fields, warnings, redactedText, model }`.
- **Use:** the Upload screen sends any image or PDF here. The returned `text` then flows through the same translate → extract → review → sign pipeline as a voice transcript.
- **Binary persistence is separate:** `POST /api/v1/upload/binary` writes `Binary` + `DocumentReference` in Medplum (or falls back to local `/uploads/`). This happens **immediately** on file drop, before OCR — so raw evidence is preserved even if OCR fails.

---

## 6. Persistence — Approve & Sign (replaces "Download JSON")

When the clinician taps **Approve & sign** in AI Review:

1. `POST /api/v1/record/draft-composition` creates a preliminary `Composition` in Medplum (or a `local-...` id if Medplum is offline).
2. `POST /api/v1/record/sign-composition` with `{ compositionId, patientId, practitionerDisplay, title, type, text, extraction }` then:
   - flips the `Composition.status` to `final`,
   - creates a `Provenance` referencing that composition,
   - **fans out** the extraction into per-fact session-store records (`observation`, `symptom`, `medication`, `plan`) so Timeline / Daily / Trends reflect the new data immediately,
   - writes `AuditEvent` entries,
   - returns `appendedEventIds` for client reconciliation.

The `healther:record-updated` message is then broadcast to all open views, which refetch `/healther/v1/patient/:id/events` and re-render.

A parallel **Download JSON** button is available for users who want an export for a clipboard workflow. The payload mirrors what is sent to `/record/sign-composition`, minus the Medplum IDs.

---

## 7. End-to-end examples

### A. English round recording
1. Mic → Deepgram Nova 3 multi-language → live bubbles.
2. Every ~6 s, live extract → right-hand chip preview.
3. Clinician taps Stop → workspace shell moves to AI Review with `pendingCapture = { transcript, extraction }` in `sessionStorage`.
4. AI Review detects Latin-only → skip translate → final `/ai/extract` pass → `/ai/summarize` (OpenAI).
5. Clinician edits facts → Approve & sign → Medplum Composition + Provenance + session fan-out → Timeline auto-refreshes.

### B. Hindi / code-switched round
1. Same as above until Stop.
2. AI Review detects ≥20 Devanagari characters → `/ai/translate` runs first, swapping `transcript` for English; the Hindi original stays under a collapsed toggle.
3. Final `/ai/extract` runs on the English text (better recall than running it on mixed-script input).
4. `/ai/summarize` produces an English note.
5. Sign → same as A.

### C. Upload flow (prescription photo)
1. File drop → `/upload/binary` persists to Medplum (`Binary` + `DocumentReference`) or local `/uploads/` fallback.
2. `/ocr/openai` returns text.
3. If the text is non-Latin → `/ai/translate`.
4. `/ai/extract` structures the OCR text.
5. "Send to AI Review" → shell broadcasts `healther:capture-ready` → AI Review opens with the OCR-derived capture pending.
6. Sign → same as A.

---

## 8. Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `DEEPGRAM_API_KEY` | Streaming STT | — (disables Record if missing) |
| `OPENAI_API_KEY` | Extract, translate, OCR, summarize | — (enables the AI pipeline) |
| `OPENAI_EXTRACT_MODEL` | Structured extraction | `gpt-4o` |
| `OPENAI_TRANSLATE_MODEL` | Translate to English | `gpt-4o-mini` |
| `OPENAI_SUMMARY_MODEL` | Summaries when `SUMMARY_PROVIDER=openai` | `gpt-4o` |
| `OPENAI_OCR_MODEL` | OCR image → text | `gpt-4o-mini` |
| `SUMMARY_PROVIDER` | `openai` or `anthropic` | `openai` |
| `ANTHROPIC_API_KEY` | Only when `SUMMARY_PROVIDER=anthropic` | — |
| `ANTHROPIC_MODEL` | Claude model when above is set | `claude-3-5-sonnet-20241022` |
| `MEDPLUM_BASE_URL` | FHIR server | `https://api.medplum.com` |
| `MEDPLUM_CLIENT_ID` / `MEDPLUM_CLIENT_SECRET` | Medplum auth | — (falls back to local session store if missing) |
| `HEALTHER_DEFAULT_PATIENT_ID` | Default patient for demo | `ramesh-kumar-sharma` |

---

## 9. API endpoints

### Tokens
- `GET /api/v1/stt/deepgram-token` — short-lived JWT for browser → Deepgram WS.

### STT / OCR
- `POST /api/v1/stt/transcribe` (multipart `file`) — batch Deepgram, for non-streaming clients.
- `POST /api/v1/ocr/openai` (multipart `file`) — OpenAI Vision.

### AI
- `POST /api/v1/ai/translate` — OpenAI, text → English.
- `POST /api/v1/ai/extract` — OpenAI, transcript → structured facts.
- `POST /api/v1/ai/summarize` — provider dispatch (OpenAI or Claude) with fallback header.

### Persistence
- `POST /api/v1/upload/binary` (multipart `file`) — Binary + DocumentReference (or local fallback).
- `POST /api/v1/record/draft-composition` — preliminary Composition.
- `POST /api/v1/record/sign-composition` — flip to final, Provenance, fan-out.

### Context / Reads
- `GET /api/v1/health` — reports `{ medplumConnected, openai, anthropic, deepgram, summaryProvider }`.
- `GET /healther/v1/patient/:id/context` — header + allergy + timeline (mock + Medplum + session).
- `GET /healther/v1/patient/:id/events` — timeline events + vitals series.

---

## 10. Differences from the reference OPD pipeline

- **No "Approve & Download JSON" as the end state** — we sign a FHIR Composition + Provenance. Download JSON is an optional escape hatch.
- **No Sarvam / Saarika / Saaras / Mayura** — scope is Deepgram + OpenAI. The analysis stage has a provider switch for Anthropic because Claude's long-context handoff summaries are meaningfully better for inpatient handoff, but it is optional.
- **No templates / no ICD-10 codes** — per the project charter (`defer-codes`).
- **Views persist** — Timeline / Daily / Trends are always available and auto-refresh; there is no "session ends" state like the OPD reference.
- **Uploads persist immediately** — before OCR. Even if OCR fails the file is safely on record.
