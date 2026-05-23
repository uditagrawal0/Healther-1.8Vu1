# Healther OPD — Offline-First Audio Capture

> Spec for the "recording never lost" guarantee. Applies to patient intake audio and doctor consult audio. Cursor-feedable.

---

## The Promise

**No audio recording is ever lost due to network conditions.** Not a dropped wifi, not airplane mode, not a closed browser, not a crashed tab. The patient and doctor can trust that what they said will reach the system.

This is a product promise, not a nice-to-have. The product loses credibility on the first lost recording.

---

## Threat Model (What We're Defending Against)

1. **Patient's mobile data drops** while recording intake
2. **Hospital wifi flakes** while doctor records consult
3. **Patient closes browser** mid-recording (intentional or accidental)
4. **Patient's phone dies** mid-recording
5. **Patient opens link on a different device** (continues from another phone or tablet)
6. **Server is down** when client tries to upload
7. **Service worker fails** to register (older browser, private mode)
8. **Patient is offline the entire time** (form filled at home, no signal)
9. **Two clients try to upload the same chunk** (retry, reload, duplicate tab)
10. **Audio file too large** for a single upload

---

## Architecture

### Client-side (browser)

```
[MediaRecorder API]
        │ produces chunks every 5s (configurable)
        ▼
[IndexedDB: chunks queue]
        │ each chunk = {sessionId, index, blob, timestamp, status}
        │ status ∈ {pending, uploading, uploaded, failed}
        ▼
[Service Worker: upload queue]
        │ drains queue with exponential backoff
        │ retries indefinitely while user is on page
        │ persists across page reloads via SW lifecycle
        ▼
[Server: chunk receiver]
        │ idempotent by (sessionId, index)
        │ reassembles when SESSION_END received
        ▼
[Deepgram STT → AI extraction → FHIR Media + Composition]
```

### Server-side

```
POST /api/v1/shared/audio/chunk
  body: { sessionId, index, totalChunks?, blob }
  idempotency key: (sessionId, index)
  returns: { received: true, index, persistedAt }

POST /api/v1/shared/audio/session/end
  body: { sessionId, totalChunks, finalIndex }
  returns: { received: true, reassembling: true }

GET /api/v1/shared/audio/session/:sessionId/status
  returns: { state, chunksReceived, chunksMissing, reassembled, transcribed }

POST /api/v1/shared/audio/session/:sessionId/chunk/:index/retry
  ← server can request a specific chunk re-upload if it's missing
```

---

## Chunk Schema

Each audio chunk is a small WebM (or MP4 for iOS Safari) blob, typically 5 seconds of audio at the Deepgram-friendly sample rate. Schema:

```json
{
  "sessionId": "uuid-v4",
  "index": 0,
  "blob": "<binary>",
  "mimeType": "audio/webm;codecs=opus",
  "durationMs": 5000,
  "createdAt": "2026-04-22T11:23:45.123Z",
  "status": "pending" | "uploading" | "uploaded" | "failed",
  "uploadAttempts": 0,
  "lastError": null,
  "uploadedAt": null
}
```

**`sessionId`** is created once at recording start, persisted in IndexedDB and in a server-side `RecordingSession` resource. It's bound to:
- Magic-link token (for patient intake)
- Doctor session (for consult capture)
- A specific `Encounter`

**`index`** increments per chunk. Server-side idempotency uses `(sessionId, index)` as the dedup key. Re-upload of a chunk that's already received is a 200 OK, not a duplicate.

---

## Client State Machine for a Chunk

```
[created] ──▶ [queued in IndexedDB]
                    │
                    ▼
            [SW picks it up]
                    │
                    ▼
              [uploading]
                    │
        ┌───────────┴───────────┐
        │                       │
   [success]                [network error]
        │                       │
        ▼                       ▼
   [uploaded]            [back to queued]
   (purge after 24h)     │
                         ▼
                  [retry with backoff]
                  (1s, 2s, 4s, 8s, 16s, 30s, 60s, ...)
                         │
                         │ retries indefinitely while online
                         │
                         ▼
               (once max attempts → status `failed`,
                user notified, manual retry button shown)
```

**Backoff schedule:** 1s, 2s, 4s, 8s, 16s, 30s, 60s, then every 60s indefinitely while user is on the page or app.

**On reload of the page** with the same session token: Service Worker checks IndexedDB for `pending` or `failed` chunks and resumes uploads automatically. User sees a small "Uploading saved recordings..." indicator.

---

## UI States (Patient-facing)

The user **never** sees an error during recording. They see:

| Condition | UI |
|---|---|
| Online, uploading normally | Small ✓ icon next to recording indicator |
| Brief upload delay | "Saving..." with subtle spinner |
| Persistent network issue | "Saved on your phone — will upload when connected" with a small cloud-with-arrow icon |
| Recording successfully uploaded | "Saved" with checkmark, no fanfare |
| Truly stuck after 10 min of retries | "Some recordings haven't uploaded yet. Tap to retry." — manual retry button, but not alarming |

The phrase **"Error"** is forbidden in patient-facing copy during recording. Recordings are never "lost" in the UI; they are either "saved" or "saving."

## UI States (Doctor-facing)

Doctors get slightly more technical disclosure since they understand the system:

| Condition | UI |
|---|---|
| Normal upload | Subtle "Live" indicator, green dot |
| Offline | "Offline — recording continues, will sync" with cloud icon |
| Reconnected after offline period | "Synced 47s of audio" toast, dismissible |
| Failed chunks (rare) | Inline warning in consult view: "3 audio segments pending upload" with retry button |

---

## Server-side Reassembly

When `POST /audio/session/end` is received:
1. Verify all chunks `(sessionId, 0..finalIndex)` are present
2. If any missing, respond `409 Conflict` with `missingChunks: [...]`; client re-uploads them
3. Once complete, concatenate chunks in index order (order matters — chunks can arrive out of order due to network)
4. Resulting WebM file is the source for Deepgram transcription
5. Original chunks retained in S3 for 30 days for debugging, then garbage-collected

**Why client tells server `totalChunks` at session end, not start:** the client may not know the total at start (it's a function of duration), and recording may end abruptly. The end signal carries the final index, the server validates.

---

## Edge Case Behaviors

1. **Patient closes tab mid-recording.** IndexedDB persists. Service Worker may not have a chance to upload remaining queued chunks. On reopen with same session, SW resumes drain. Recording reconstruction is best-effort; if patient never reopens, abandoned session is detected after 24h and chunks-so-far are transcribed and saved as partial intake.

2. **Patient runs out of phone storage.** Browser IndexedDB has a soft quota (typically ~10% of free disk). MediaRecorder may stop. Detect via `MediaRecorder.onerror` and `quota exceeded` events; gracefully end the current session, attempt to upload what's there, prompt patient: "Phone is out of space, your recording so far has been saved."

3. **Patient is offline the whole time.** MediaRecorder still works, chunks pile up in IndexedDB. When connectivity returns (Service Worker `online` event), drain begins automatically. Patient may have already submitted the form (text fields submitted via standard form, audio uploads continue in background after form submit).

4. **Doctor's recording extends beyond 30 minutes.** No fixed cap, but chunks are uploaded continuously so server has near-live transcript. UI shows current duration.

5. **Service worker not supported (private mode, older browser).** Fall back to direct upload from main thread. Slower drain, no background uploads when tab is backgrounded, but recordings still survive page-reload (via IndexedDB which works without SW).

6. **Two browser tabs with the same magic link, both recording.** Soft-lock via BroadcastChannel API: second tab shows "Recording is active in another tab." Active session continues uninterrupted.

7. **Chunk corrupted in transit.** Server checksum mismatch → respond `422` → client re-uploads that index. Indefinite retries.

8. **Session metadata loss server-side.** If the `RecordingSession` resource is somehow lost, chunks still arrive but have no parent. Server fallback: create a `RecordingSession` lazily on first chunk for a sessionId, with `recoveredFromChunks: true` flag for auditing.

---

## Privacy & Security

- **Chunks encrypted in transit** (TLS).
- **Chunks encrypted at rest** in IndexedDB using Web Crypto API with a session-derived key (so even if device is compromised, chunks aren't readable without the magic-link token).
- **Chunks deleted from IndexedDB** after server confirms upload (status `uploaded`).
- **Chunks deleted from server S3** 30 days after session, or when the patient revokes consent.
- **PII redaction** runs server-side before chunks are sent to Deepgram/LLM providers, using the existing redaction layer.
- **No chunks ever leave the patient's device unencrypted.** Even temporary previews stay client-only.

---

## Observability

For each session, track:
- `chunksCreated`, `chunksUploaded`, `chunksFailed`
- `uploadLatencyP50`, `uploadLatencyP99`
- `retryCount`
- `offlineDurationTotal` (sum of all offline periods during the session)
- `sessionDurationTotal`
- `clientPlatform`, `browserVersion`

These metrics feed the admin compliance dashboard so the team can see if any pilot site has systematic upload issues.

---

## Test Plan (For Phase 3)

A recording is considered robust when it survives all of these without losing audio:

1. **Airplane mode toggled mid-session** — recording continues, chunks queue, drain on reconnect
2. **Browser tab closed mid-recording, reopened within 5 min** — session resumes, queued chunks finish upload
3. **Mobile signal lost for 5 minutes mid-recording** — chunks queue locally, all upload after signal returns
4. **Patient on 2G/Edge throughout** — slow but successful upload; UI never shows error
5. **Service Worker disabled in browser settings** — falls back to main-thread upload, still works
6. **Two tabs open with same session** — soft-lock, no duplicate recordings
7. **Server intentionally returns 500 for first 3 attempts on each chunk** — client retries, all chunks eventually land
8. **Patient submits intake form before audio uploads complete** — form goes through, audio continues uploading in background, intake state is `SUBMITTED` once both form data and all chunks are server-confirmed
9. **Doctor records for 45 min straight** — no chunk loss, transcription stays near-live
10. **Patient phone goes to sleep mid-recording** — recording pauses (MediaRecorder behavior), resumes when phone wakes, audio is continuous from patient's perspective (gap covered by transcription noting silence)

**Acceptance criterion for the offline spec:** all 10 test cases pass. Until then, the feature is not done.
