# Healther IPD — Tablet Pilot Readiness

**Status:** internal working doc.
**Scope:** what it takes to put this on a real tablet at a real bedside for a
managed pilot/demo. IPD focus only — OPD readiness is tracked separately under
`docs/opd/`.

This is a checklist, ordered by **what blocks a live demo today**. Items marked
**P0** must ship before any real-patient use; **P1** are needed within the
first week of the pilot; **P2** are improvements we'd do during/after.

---

## TL;DR — minimum viable pilot

For a **managed 1–3 day pilot** with hand-picked staff, two beds, written
consent, and a senior doctor co-piloting, the absolute minimum is:

1. HTTPS endpoint (mic permission requires it on Chrome/Safari).
2. A real authentication wall in front of the bedside shell (anything is
   better than nothing — even a single shared "ward staff" PIN).
3. Patient consent flow + DPDP-compliant data-handling notice.
4. Reliable hosting (cloud or on-prem) with backups.
5. A tablet that's been fitted with a directional mic — built-in mics
   pick up too much ward noise.

Everything else in the list below can be staged over the pilot's first
week if you accept the risk of operating without it.

---

## A. Hard blockers (P0) — cannot demo without these

### A1. HTTPS everywhere
- **Why:** Chrome and Safari refuse `getUserMedia()` (microphone) on plain
  HTTP origins other than `localhost`. The Live Capture screen is the
  whole product — without HTTPS it doesn't work.
- **Today:** server is plain HTTP on port 8787.
- **What to do:**
  - Cloud option: put the API behind Cloudflare or AWS ALB with a real
    cert (Let's Encrypt, ACM). Domain like `bedside.healther.app`.
  - On-prem option: nginx in front of node, with a self-signed cert
    pre-installed on every tablet (works but every new tablet is manual).
  - Either way, lock down `Access-Control-Allow-Origin: *` (currently
    `*` in `server/index.mjs:100`) to the actual tablet origin(s).

### A2. Authentication
- **Why:** today the bedside shell has zero auth. Anyone on the Wi-Fi
  with `https://bedside…/prototypes/02-bedside-tablet/index.html` sees
  every patient. This is unacceptable for a real ward — even DPDP-light
  pilots require it.
- **Today:** `Bedside Lock Screen.html` exists as a UX placeholder but
  the lock is only a client-side UI state — refreshing the page bypasses
  it. There's no session token, no user account.
- **What to do (in order of cost):**
  - **Day-1 floor:** ward-shared PIN gate at the topbar's "Lock"
    affordance, persisted server-side (Express session cookie). Single
    PIN per tablet, rotated weekly. This is bad but is the minimum.
  - **Week-1:** per-clinician credentials. The codebase already has a
    `PractitionerRole` concept in the doctor picker — wire that to a
    real `Practitioner` resource in Medplum + a magic-link or TOTP
    second factor.
  - **Production:** Medplum's built-in OAuth2/OIDC, scoped tokens, or
    SMART-on-FHIR if integrating with a hospital identity provider.

### A3. Patient consent capture
- **Why:** recording bedside audio of a doctor-patient conversation is a
  data-protection event. Under India's DPDP Act, you need
  (a) explicit consent before recording, (b) clear purpose statement,
  (c) ability to withdraw. Even a "demo" needs this.
- **Today:** none. Recording starts the moment Live Capture loads.
- **What to do:**
  - Add a consent step before Record can be tapped on a new admission.
    The bed-admit flow already exists (`Admit Patient.html`) — extend
    it with a consent toggle backed by `Consent` FHIR resource.
  - Print a one-page Hindi/English consent form for the patient or
    next-of-kin to sign before admission. This is non-negotiable for
    any pilot involving real audio.
  - Pause-on-sensitive: when the patient says "stop recording", the UI
    must obey — currently the only way is to tap pause. Add a voice
    keyword detector or a "panic stop" gesture.

### A4. Data residency + Medplum hosting
- **Why:** if Medplum is the source of truth and Medplum is hosted in
  US-east, every audio transcript and every signed round is leaving
  India. That's a DPDP no-go for production, and a reputational risk
  even in pilot.
- **Today:** `MEDPLUM_BASE_URL` defaults to `api.medplum.com`. Audio
  uploads land in `prototypes/data/uploads/audio/` on the server box
  (good, but only if that box is in India).
- **What to do:**
  - Decide: self-hosted Medplum on AWS Mumbai, or stay with managed
    Medplum and accept US data residency for the pilot only.
  - For a pilot with the hospital's IRB blessing and signed consent
    that explicitly mentions cloud processing, managed Medplum is OK.
  - For longer-term, the migration path is in the Medplum docs — same
    schema, just point `MEDPLUM_BASE_URL` at the new cluster.

### A5. Microphone hardware
- **Why:** every demo we've done has been on a laptop in a quiet room.
  A real ward has beeping monitors, family chatter, a fan, and the
  tablet's built-in mic is not built for it. Deepgram is good, but no
  ASR survives garbage input.
- **Today:** untested in ward acoustics.
- **What to do:**
  - Pick a tablet model and test it in the actual ward at the actual
    bedside. iPad with a Rode Wireless GO clipped to the doctor's coat
    is the safest bet; otherwise a powered USB lavalier.
  - Document the mic setup as part of the SOP. Without this, the demo
    will fail and people will blame the AI.

---

## B. Clinical-safety gaps (P0/P1) — cannot deliver clinician value without these

### B1. Allergy collision warnings (P0)
- **Why:** this is a clinical safety feature. If a doctor says "give him
  amoxicillin" and the patient has a documented penicillin allergy, the
  system MUST flag it before the round is signed.
- **Today:** the patient context pulls allergies from FHIR, but the AI
  Review page does not check medications against the allergy list before
  signing.
- **What to do:** add a server-side check in `/api/v1/record/sign-composition`
  that cross-references each `MedicationStatement.medicationCodeableConcept`
  against the patient's `AllergyIntolerance` resources. Block sign-off
  with a hard confirmation if there's a hit.

### B2. Drug-drug interaction checks (P1)
- **Why:** doctors will trust the system more if it catches obvious DDIs
  (warfarin + new antibiotic, for example). Indian hospital pharmacies
  often catch these — if our system silently approves them, we look bad.
- **Today:** none.
- **What to do:** wire `Medication.code` (RxNorm/SNOMED) to the
  open-source NIH RxNav DDI API for the pilot. For production, license
  First Databank or Lexicomp.

### B3. Critical value SOS routing (P1)
- **Why:** the upcoming dock has an "SOS" pill (Gelusil MPS line in
  your screenshot was one), but tapping it doesn't do anything urgent —
  it just opens the same medication popover. If a vital comes in
  flagged as critical, the system needs to actually escalate.
- **Today:** flagging exists; routing doesn't.
- **What to do:** define what "escalate" means at the pilot ward
  (page the on-call resident? buzz the nursing station?). Wire it to
  the existing critical-value path in `server/api-routes.mjs`.

### B4. Discharge summary completeness (P1)
- **Why:** the `End session` flow generates a discharge summary, but
  no hospital MR department will accept a free-text summary. They have
  templated formats (admission diagnosis, course in hospital, treatment,
  condition at discharge, follow-up advice).
- **Today:** the modal in `prototypes/02-bedside-tablet/index.html`
  asks for a free-text discharge note.
- **What to do:** map the AI-generated summary to the hospital's
  discharge template before it gets printed. Requires one-time work
  per hospital.

### B5. Append-only correction log (medico-legal) (P0)
- **Why:** a signed round must not be edit-able after the fact. Indian
  medical records law requires append-only audit trails.
- **Today:** signed compositions are stored on Medplum as immutable
  resources, and `Provenance` records get written on edits — good. But
  the AI Review page lets a clinician edit a signed round if they
  navigate back to it (UI doesn't lock). Verify and harden.
- **What to do:** confirm the UI gates edits behind "amend signed
  composition", which then writes a new `Composition` linked via
  `relatesTo: replaces` to the original. Don't ever overwrite.

---

## C. Operational readiness (P0/P1) — the boring stuff that kills pilots

### C1. Tablet kiosk mode (P0)
- **Today:** the tablet runs Chrome with the bedside URL. If a clinician
  swipes home, they hit the OS, the App Store, etc. — privacy fail.
- **What to do:**
  - iPad: enable Guided Access (single-app lock) in Settings →
    Accessibility. One-time per tablet.
  - Android: Kiosk mode via Scalefusion/Hexnode/Mobile Device
    Management, or Android Enterprise.
  - Document the lock-down checklist as part of the deployment SOP.

### C2. Tablet enrolment & ?bed= binding (P1)
- **Today:** the bedside shell is bound to a bed via `?bed=` in the URL,
  with `Patient` admitted onto that bed via the Admit screen. There is
  no enforcement — the URL is just a hint.
- **What to do:** when a tablet boots, it should fetch its bed binding
  from the server (based on a tablet UUID), not the URL. The URL stays
  as a local override for support purposes.

### C3. Wi-Fi reliability + offline buffer (P1)
- **Today:** if Wi-Fi drops, Deepgram streaming silently fails and the
  user keeps talking into a dead mic. The session-store mirror persists
  drafts to disk on the server, so signed rounds survive a server
  reboot — but the audio in flight is lost.
- **What to do:**
  - Add a client-side audio buffer (last 60s) so a brief drop doesn't
    lose the conversation.
  - Status indicator on the topbar that turns red when the WS is dead.
  - "Offline mode" graceful degrade: capture audio locally as `.webm`,
    upload + transcribe when connectivity returns. There's a stub for
    this in `BACKLOG.md` ("Background better-transcription pass").

### C4. Server hardening (P0)
- **Today:**
  - `Access-Control-Allow-Origin: *` (`server/index.mjs:100`).
  - No rate limiting.
  - `.env` secrets on disk in plain text.
  - Single-process, no PM2 / no systemd unit, dies on uncaught error.
- **What to do:**
  - Lock CORS to the tablet origin.
  - Add `express-rate-limit` on `/api/v1/*` (50 req/min/IP is fine for
    bedside use).
  - Move secrets to AWS Secrets Manager / Doppler / 1Password Connect.
  - Run under systemd or PM2 with restart policy + log rotation.
  - Ship Sentry SDK; you can't debug a pilot blind.

### C5. Backups + disaster recovery (P1)
- **Today:** Medplum is backed up by Medplum (their problem). The
  session-store mirror at `prototypes/data/sessions/*.json` is on the
  same disk as the server — if the server dies you lose drafts in
  flight.
- **What to do:**
  - Push session mirror to S3/GCS hourly during pilot.
  - Document the recovery runbook (server crash, Medplum outage,
    Deepgram outage, OpenAI rate-limit).

### C6. Health checks + monitoring (P1)
- **Today:** there's a `GET /api/v1/health` that returns AI provider
  flags, but no synthetic monitoring on it.
- **What to do:**
  - Uptime monitoring (Pingdom / UptimeRobot) hitting `/api/v1/health`
    every 30s, paging when red.
  - Server-side log shipping (Datadog, Better Stack) — `console.warn`
    on a tablet behind a hospital network is invisible.
  - Cost dashboard on OpenAI/Anthropic/Deepgram so a runaway loop
    doesn't burn ₹50,000 of API credit overnight.

### C7. Training (P1)
- **Why:** the product is good but it's new. A doctor who fights with
  the UI for 5 minutes will give up.
- **What to do:**
  - 30-min onboarding video covering: patient admit, recording,
    AI review, signing, end session. Hindi version.
  - Printed quick-reference card on the back of each tablet.
  - On-call WhatsApp number for the first 72 hours of the pilot —
    one-press support from the ward.

---

## D. Tech debt that will bite during the pilot (P1/P2)

### D1. Test coverage for IPD flows
- **Today:** OPD has extensive smoke tests (`tests/opd-smoke/*`). IPD
  has the round-record happy path covered, but nothing for:
  - Patient admit + bed re-bind
  - Discharge + cleanup
  - Multi-clinician edits to the same composition
  - Allergy clash on prescribing
- **What to do:** write at minimum a "happy round" + "discharge"
  smoke test that runs on every push. Block deploys on red.

### D2. Live extraction error budget
- **Today:** when OpenAI is slow or rate-limited, live extraction just
  silently stalls on the AI Review page. The user has no idea.
- **What to do:** show extraction status (queued / running / failed)
  on the AI panel. On failure, fall back to rule-based extraction (the
  heuristic regex extractors already exist) and label the result as
  "rule-based, needs verification".

### D3. Vital trend alerting
- **Today:** Trends tab shows graphs but doesn't alert. A 102°F fever
  spike doesn't ping anyone.
- **What to do:** define alert thresholds per vital (early-warning
  scores like NEWS-2 are well-known). Trigger a topbar banner + dock
  pill on threshold breach.

### D4. Multi-doctor handoff (P2)
- **Today:** the doctor picker can switch attending mid-round, but
  there's no "shift handover" view that summarises what changed since
  the last shift.
- **What to do:** ship a "since last handoff" digest on the bedside
  topbar — built from the same merged-timeline data the Context tab
  already uses.

### D5. Print / EHR export (P1)
- **Today:** discharge summary lives in Medplum. The hospital MR dept
  needs paper.
- **What to do:** add a "Print discharge summary" button that renders
  HTML→PDF (server-side, headless Chrome) using the hospital's letterhead.

---

## E. Nice-to-haves that aren't blockers (P2)

- Hindi/regional UI strings (the STT already does Hindi; the UI is
  English-only).
- Voice command undo ("scratch that").
- Bedside vs nurse-station role separation (today the same shell is
  used for both — it works but is conceptually muddled).
- Automated coding (ICD-10 / SNOMED) on conditions extracted from rounds.
- Photo-of-investigation OCR has a real path through `Upload and Capture.html`
  and the OCR pipeline; just verify the accuracy on real path/lab reports.

---

## What to do this week

If you want a viable demo on a tablet within ~5 working days, here's the
ordered plan. Each item is a half-day to a day of focused work:

1. **HTTPS + auth wall + CORS lockdown.** (1 day)
   Cloudflare in front, drop the `*` CORS, add a single shared-PIN gate.
2. **Consent flow on admit + printed Hindi/English form.** (½ day code,
   ½ day legal review)
3. **Allergy collision check on sign-composition.** (½ day)
4. **Append-only confirmation on signed compositions.** (½ day audit
   + UI lockdown)
5. **Mic + tablet smoke-test in the actual ward.** (½ day, on-site)
6. **Sentry + uptime monitoring + a real systemd service file.** (½ day)
7. **Onboarding video + quick-ref card.** (1 day)
8. **Discharge summary template per the pilot hospital.** (½ day)

That's ~5 days of focused work and gets to "I'm willing to put this in
front of a real patient with a senior doctor in the room and signed
consent."

Anything in section D and section E can wait until day 6+ of the pilot,
based on what hurts the most.

---

## Decisions still open

The following can't be decided by engineering alone — please confirm so
we can sequence the work:

1. **Cloud vs on-prem.** Materially changes what "HTTPS" and "auth"
   look like.
2. **Pilot ward & duration.** A 3-day demo with two patients is a very
   different bar from a 4-week pilot in a 12-bed ward.
3. **Hosting Medplum: managed (US-east) or self-hosted (AWS Mumbai).**
   Affects DPDP posture and ~3 days of devops work.
4. **Hospital partnership state.** Specifically: is there a signed MOU
   that lets us put a tablet on a bed, with what specific privacy
   commitments? The consent form copy depends on this.
