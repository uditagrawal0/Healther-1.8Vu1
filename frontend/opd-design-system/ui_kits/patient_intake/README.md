# UI Kit · Patient Intake (mobile, WhatsApp-initiated)

Hi-fi recreation of the OPD patient intake flow that begins with a WhatsApp magic-link.

## Screens

1. **Landing** — appointment greeting (gradient teal hero), explanation of what's coming, "Start" CTA.
2. **Intake form** — chief complaint, duration, 0–10 pain scale, multi-select aggravating factors, voice note. Progress bar at top. "Saved on your phone" inline state.
3. **Review** — "What we have" (filled fields) and "We're missing" (dashed hairline + tertiary italic) patterns side-by-side. Closing AI-draft note explaining what the doctor will see.
4. **Submitted** — quiet confirmation with the appointment block re-stated.

## Files

| File | What's inside |
|---|---|
| `index.html` | Entry — bootstraps React, wires the 4-screen state machine, draws the iOS device frame and a top-right screen switcher |
| `ios-frame.jsx` | iOS 26 device frame starter |
| `components.jsx` | Primitives: `Wordmark`, `Button`, `Chip`, `Field`, `ProgressBar`, `PatientGreeting`, `FilledField`, `MissingField`, `Icon`, plus the `T` token map |
| `screens.jsx` | 4 screen compositions: `LandingScreen`, `IntakeFormScreen`, `ReviewScreen`, `SubmittedScreen` |

## What this is **not**

These are cosmetic recreations against the design spec. No real auth, no real form persistence, no WhatsApp BSP integration — just enough to demonstrate visual + interaction patterns for the design system.
