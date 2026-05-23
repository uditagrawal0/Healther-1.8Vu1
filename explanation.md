# Healther IPD — System explanation (backend, AI, Medplum)

This document describes **how the pieces fit together**: the HTML/React prototypes you already have, the **Node orchestration server**, **Medplum** as the FHIR system of record, and the **AI stack** (Deepgram STT, OpenAI extraction, Anthropic summarization) aligned with `PROJECT_CHARTER.md`.

---

## 1. Clarifications (wording)


| You might say          | In this project                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **STD**                | Likely **STT** (speech-to-text). We implement **Deepgram** for STT per charter.                                                                   |
| **“Backend”**          | The **Express** app in `server/` plus optional **Medplum Cloud** (or self-hosted Medplum) for FHIR storage.                                       |
| **“Everything works”** | End-to-end requires **API keys** in `.env`. Without keys, FHIR demo + routes still run; AI/STT return clear `503`/`422` with configuration hints. |


---

## 2. Layered architecture (who talks to whom)

```
┌─────────────────────────────────────────────────────────────────────────┐
│  BROWSER (your HTML prototypes — Live Capture, Timeline, etc.)          │
│  • Same-origin calls to http://localhost:<PORT>/…                       │
│  • Never holds Medplum client secret or raw cloud API keys for GPT/Claude│
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS / JSON + Browser WebSocket to Deepgram (with server-minted token)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  HEALTHER ORCHESTRATION SERVER (Node + Express) — `server/index.mjs`    │
│  • Serves static HTML/CSS                                                 │
│  • `/healther/v1/...` — demo + aggregated “context” for UI               │
│  • `/fhir/R4/...` — Medplum-compatible read/search (proxied or local)   │
│  • `/api/v1/...` — AI + STT (this server holds API keys)                 │
│  • PII redaction **before** text is sent to OpenAI / Anthropic           │
│  • Optional: writes `AuditEvent` / drafts to Medplum after AI steps      │
└───────────────┬───────────────────────────────┬─────────────────────────┘
                │                               │
                │ Client credentials             │ HTTPS + Bearer (from login)
                ▼                               ▼
┌───────────────────────────┐       ┌───────────────────────────────────────┐
│  MEDPLUM                  │       │  EXTERNAL AI SERVICES (keys on server) │
│  api.medplum.com/fhir/R4  │       │  • Deepgram — STT                      │
│  (or self-hosted)         │       │  • OpenAI — fast JSON extraction       │
│  • Patient, Encounter, …  │       │  • Anthropic — summaries / SOAP drafts │
│  • AuditEvent, Provenance │       └───────────────────────────────────────┘
│  • Future: Bots, Subscriptions
└───────────────────────────┘
```

**Why not call OpenAI/Deepgram directly from the browser?**  
Secrets would be exposed. The **orchestration server** is the trust boundary: it redacts PII, calls models, and logs to Medplum.

**Why Medplum?**  
It is the **clinical record shape** (FHIR), **access control**, **audit**, and **Provenance** for “AI generates → human verifies → system records” (`PROJECT_CHARTER.md` §3).

---

## 3. Data flows (main scenarios)

### 3.1 Bedside read-only (already wired)

1. Browser loads `/healther-config.js` → knows `HEALTHER_DEFAULT_PATIENT_ID` or `?patient=`.
2. Browser calls `GET /healther/v1/patient/{id}/context`.
3. Server returns FHIR slices + `timeline-events.json` merge (until timeline lives in FHIR).

### 3.2 Live capture → STT → extraction (target flow)

1. **Audio** is captured in the browser (mic).
2. **Streaming STT (implemented now, without exposing keys):**
  - Browser calls `GET /api/v1/stt/deepgram-token` to obtain a **30s JWT** minted server-side.
  - Browser opens a **native WebSocket** directly to Deepgram `wss://api.deepgram.com/v1/listen?...` using subprotocol `['bearer', <JWT>]`.
  - Browser streams mic chunks; Deepgram returns interim + final transcript messages.
   **Batch STT (also implemented):** browser/tool `POST /api/v1/stt/transcribe` with audio → server calls Deepgram prerecorded API → transcript + diarization fields.
3. **Transcript** (and optional speaker labels) → **PII redaction** → **OpenAI** structured extraction (symptoms, meds, vitals, plan chips JSON).
4. **Medplum:** create/update **draft** resources + `**AuditEvent`** (“AI suggestion generated”). Nothing is “final” until clinician signs (`**Provenance**`).

### 3.3 Summaries / handoff / SOAP (Claude)

1. After an encounter segment or end of shift, server sends **redacted** text to **Anthropic Claude** with a task-specific system prompt (event summary, daily summary, handoff, SOAP draft).
2. Output is shown as **AI draft** in the UI (amber). On approve, server writes **signed** `Composition` / note + `**Provenance`**.

### 3.4 OCR / uploads (charter)

- There is no “OpenAI Textract” product. The equivalent here is **OCR via OpenAI Vision**.
- Implemented endpoint: `POST /api/v1/ocr/openai` (multipart field `file`) → returns `{ text, fields, warnings }` (best-effort).

---

## 4. Medplum: what runs where


| Capability                                   | In this repo (now)                                | Typical production                     |
| -------------------------------------------- | ------------------------------------------------- | -------------------------------------- |
| FHIR read/search                             | Yes — via `MedplumClient` when `MEDPLUM_`* set    | Same                                   |
| Patient context bundle                       | Yes — `buildMedplumContext` + local timeline JSON | Bots assembling real timeline          |
| `AuditEvent` on AI call                      | Optional — `POST /api/v1/ai/...` can log          | Required for compliance                |
| Medplum **Bots** (TypeScript inside Medplum) | Not deployed here                                 | Move orchestration into Bots for scale |
| Subscriptions (real-time nurse dash)         | Not wired to HTML                                 | Medplum subscriptions                  |


---

## 5. AI routing (matches charter)


| Task                                         | Model                                                      | Rationale (charter)                        |
| -------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| Streaming / final **STT**                    | **Deepgram** (Nova family, `diarize=true`, multi-language) | Latency + Hindi/English code-switching     |
| **Structured extraction** from transcript    | **OpenAI** (e.g. GPT-4o / 4o-mini) JSON mode               | Fast, schema-shaped output                 |
| **Summaries**, handoff, SOAP, long reasoning | **Anthropic Claude**                                       | Conservative clinical prose + long context |
| **PII**                                      | **Redaction module** before any external LLM               | Charter §7 data handling                   |


Environment variables: see `.env.example` — `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPGRAM_API_KEY`, model overrides optional.

---

## 6. API surface (orchestration server)


| Method | Path                               | Purpose                                                 |
| ------ | ---------------------------------- | ------------------------------------------------------- |
| GET    | `/api/v1/health`                   | Which integrations are configured                       |
| POST   | `/api/v1/ai/extract`               | Transcript → structured JSON (OpenAI)                   |
| POST   | `/api/v1/ai/summarize`             | Text → summary / SOAP draft (Claude)                    |
| GET    | `/api/v1/stt/deepgram-token`       | Mint short-lived Deepgram JWT for browser streaming     |
| POST   | `/api/v1/stt/transcribe`           | Audio file → transcript (Deepgram prerecorded)          |
| POST   | `/api/v1/ocr/openai`               | OCR via OpenAI Vision (image → extracted text/fields)   |
| POST   | `/api/v1/ai/audit-suggestion`      | Log AI suggestion to Medplum as `AuditEvent` (optional) |
| POST   | `/api/v1/record/draft-composition` | Save AI draft as `Composition` (preliminary)            |
| POST   | `/api/v1/record/sign-composition`  | Clinician sign-off → `Composition.final` + `Provenance` |


FHIR + context (existing): `GET /fhir/R4/...`, `GET /healther/v1/patient/:id/context`.

---

## 7. Security notes (read before production)

1. **Never** put Medplum client secret or LLM keys in frontend code.
2. **Redaction** is best-effort regex + name lists; production needs hospital-approved de-ID pipeline.
3. **Consent** and retention policies (charter §8) are **product + legal** requirements; technical hooks are `AuditEvent` + policy flags on `Encounter`/`Consent` resources.
4. For **India data residency**, route Deepgram/OpenAI to approved regions or use on-prem models (charter roadmap).

---

## 8. Frontend hook (next step for Live Capture)

`Live Capture.html` now includes a minimal **Deepgram streaming** demo path (mic → Deepgram WebSocket) that accumulates **final** transcript segments.

1. Capture audio → `POST /api/v1/stt/transcribe` **or** WebSocket stream (future).
2. On transcript update → `POST /api/v1/ai/extract` → bind chips to response JSON.
3. On stop → `POST /api/v1/ai/summarize` for event summary → review screen.

## 10. Frontend folder

All UI entrypoints are now grouped under `frontend/` as launchers (no design changes):

- `GET /frontend/index.html` (launcher)
- `GET /prototypes/02-bedside-tablet/index.html` (canonical workspace shell)

This can be done incrementally without changing your design tokens.

---

## 9. File map (backend)


| Path                             | Role                                   |
| -------------------------------- | -------------------------------------- |
| `server/index.mjs`               | Express app, FHIR routes, static files |
| `server/medplum.mjs`             | Medplum client credentials login       |
| `server/healther-context.mjs`    | Patient “context” for timeline UI      |
| `server/pii/redact.mjs`          | Redact text before LLM                 |
| `server/ai/extract-openai.mjs`   | OpenAI extraction                      |
| `server/ai/summarize-claude.mjs` | Anthropic summarization                |
| `server/stt/deepgram.mjs`        | Deepgram prerecorded STT               |
| `server/medplum-audit.mjs`       | Optional `AuditEvent` writes           |
| `server/api-routes.mjs`          | `/api/v1/`* routes (AI + STT)          |


---

*This file is the living overview for engineers and stakeholders. Update it when you move logic into Medplum Bots or add OCR.*