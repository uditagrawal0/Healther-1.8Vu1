# Healther IPD — Tablet Kiosk SOP

Operating manual for the bedside tablet during the pilot. Print one copy
per ward, tape it inside the locker that holds the spare tablet, and
walk every nurse through it once before go-live.

> **Pilot scope.** This SOP assumes one ward, one tablet per bed, the
> auth wall enabled (`IPD_AUTH_PASSWORD` set on the server), and a
> single ward-level Wi-Fi SSID with internet egress to Medplum + the
> AI providers (Deepgram, OpenAI, Anthropic). Anything outside that
> footprint needs an addendum before go-live.

---

## 1. Tablet hardware (one-time setup)

Per tablet:

- iPad (10th gen or later) **or** Lenovo Tab P11 / Samsung Tab S9.
- Charging dock at the bed, fixed cable management.
- Screen lock: **Guided Access** (iPad) or **Kiosk Mode** (Android),
  pinned to the Healther URL. No other apps reachable.
- Microphone: prefer the built-in array; if the ward is noisy
  (>65 dB ambient), pair a clip-on lapel mic with the attending.
- Wi-Fi profile: WPA2-Enterprise with the ward SSID; backup
  carrier-SIM eSIM provisioned for the day-1 connectivity test.
- Brightness: auto, but never below 35%. Always-on display in
  ward hours so the topbar pill is always visible.
- Auto-update: **off** during the pilot. We update via MDM after
  every approved release; spontaneous OS updates have caused
  Deepgram tokens to mis-renew on iPadOS 17 betas.

Label every tablet with `Bed-<id>` masking-tape on the back-cover
corner so a misplaced tablet finds its way home.

## 2. Daily start-of-shift checklist (5 min)

Performed by the lead nurse at shift change.

- [ ] All tablets show the lock screen with the on-call WhatsApp
      button visible. (If not, the auth wall logged them out — sign
      back in with the ward password.)
- [ ] Topbar shows the current bed pill (`Bed ICU-3` etc.) and the
      current patient name on every occupied bed. If a bed is empty,
      the topbar shows `Admit patient`.
- [ ] Battery > 30%. If lower, swap with the spare from the locker.
- [ ] Microphone test: tap **Live capture → Test mic**. The waveform
      should animate when you speak. (When idle the bars are grey;
      this is correct behaviour.)
- [ ] Network: tap the WiFi icon in the system status bar — should
      show ward SSID, full bars. If degraded, escalate to IT.

## 3. Admitting a patient

1. Tap **Admit patient** on the topbar (or scan the QR code from
   the bed's chart binder).
2. Fill in name + MRN, primary condition, allergies, attending
   doctor.
3. **Read the consent script aloud in the patient's preferred
   language.** Use the Print preview link to show the form to the
   patient if they ask. Tick the recording-consent box ONLY after
   the patient (or guardian) verbally agrees. If the patient
   refuses, do not admit — call the resident.
4. Tap **Admit & open bedside**. The tablet snaps to the live
   timeline.

## 4. Recording a round

Recording is gated by consent — if the consent box wasn't ticked at
admit, the **Record** button is disabled and the topbar shows a
yellow "Consent required" pill. Re-capture consent on the
**Patient Context → Consent** card before continuing.

1. Tap **Record**.
2. Speak naturally; the keyterm vocabulary handles common Indian
   drug names and abbreviations. The waveform animates while
   recording, freezes (grey) when paused.
3. Tap **Stop**. The transcript flows into **AI Review**.
4. Edit any obviously wrong rows in the AI Review screen.
5. Tap **Sign**.
   - If a recorded medication collides with the patient's allergy,
     the tablet shows a red banner with the collision details. Do
     NOT auto-acknowledge — call the prescriber. Only the
     prescriber may tap "Acknowledge & sign through". The
     acknowledgement is logged.

## 5. End of shift / handing the tablet over

1. Tap **Lock** on the topbar.
2. The tablet returns to the login screen and clears the session
   cookie.
3. Place the tablet on its charging dock.
4. Sign the ward register: `Bed-<id> · <your name> · time · OK`.

## 6. End of stay (discharge)

1. Open **Daily summary** for the patient.
2. Edit the auto-generated handoff text into a discharge summary —
   list diagnoses, hospital course, medications at discharge, diet,
   follow-up date, red flags.
3. Tap **Discharge & print**. The PDF opens; print on the ward
   printer or share via the patient's WhatsApp at their request.
4. The encounter is automatically closed and the bed is freed for
   the next admit.

## 7. When something goes wrong

| Symptom                                  | First action                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| Tablet won't unlock with the password    | Tap **Lock** then re-login. If still failing, tap **On-call** on lock screen |
| Mic shows no audio                       | Reseat the lapel mic; restart the Live Capture page                          |
| Recording shows "Consent required"       | Open Patient Context → Consent card, re-capture                              |
| Allergy collision banner blocks the sign | Verify with prescriber. Document override in the round notes                 |
| AI Review shows "Service unavailable"    | Sign manually with text only; raise on-call                                  |
| "Wi-Fi unreachable" on the topbar        | Open ward Wi-Fi settings; switch to backup SSID                              |
| Tablet is unresponsive                   | Hold power+volume-down for 10 s to reset, then sign in                       |
| Battery dies mid-round                   | Swap with locker spare; the round resumes from the AI Review draft           |

## 8. On-call escalation

The lock screen has an **On-call clinician** button that opens
WhatsApp with a pre-filled message. Use it whenever:

- AI Review is unavailable for > 5 minutes.
- An allergy collision needs prescriber sign-off and the prescriber
  is off-site.
- A patient revokes consent mid-stay.
- The tablet itself is malfunctioning.

The on-call number is rotated weekly; the lead nurse keeps the roster.

## 9. Pre-go-live dry-run

Before opening the ward to live patients, run this end-to-end:

1. Admit a "test patient" (use MRN `PILOT-DRYRUN-001`).
2. Capture a 60-second recording with two medications, one
   colliding with the recorded allergy.
3. Confirm the collision banner blocks the sign.
4. Acknowledge as the on-call resident; confirm the override is in
   the audit log (`/api/v1/health/full?key=...` shows
   `recentErrors: []` and the discharge log row).
5. Discharge the patient; confirm the PDF prints with the right
   diagnosis, medications, and follow-up.
6. Wipe the test patient's bed.

If any of those six steps fail, do NOT open the ward. Raise on-call
and re-test.

---

**Document owner:** Healther IPD pilot lead.
**Last reviewed:** before go-live; review again after the first 7
days of live use, then quarterly.
