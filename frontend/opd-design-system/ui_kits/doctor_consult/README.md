# UI Kit · Doctor OPD Consult (tablet)

The doctor's workspace for an OPD consult, designed for a 10" landscape tablet at 1280×800. A single page with persistent **queue rail** + **patient context strip**, and a four-phase main workspace.

## Phases (top-bar nav)

1. **Pre-consult review** — patient's chief complaint in their own words, AI synthesis paragraph in the amber AI-draft card, structured history snapshot, vitals strip, and a "What we're missing" panel with dashed hairline tiles.
2. **Record consult** — recording banner with pulsing red left edge, live Hindi/English transcript bubbles with speaker color coding, side panel of AI-extracted structured fields growing in real time.
3. **AI draft Rx** — assessment, prescription (with one flagged conflict), investigations, plan & advice. The "Doctor's input takes precedence" chip surfaces the AI/intake disagreement. The big primary CTA is **Approve & sign**.
4. **Signed** — the amber card transforms green, locked. WhatsApp summary confirmation, encounter summary, "Next patient" CTA.

## Files

| File | What's inside |
|---|---|
| `index.html` | Bootstrap + tiny phase state machine + screen layout |
| `components.jsx` | `T` token map, `Icon` set, `StateBadge`, `QueueRail`, `TopBar`, `PatientStrip`, `Section`, `Pill`, `Btn`, plus the 7-patient demo queue |
| `phases.jsx` | The four workspace compositions: `PhaseReview`, `PhaseRecord`, `PhaseDraft`, `PhaseSigned` |

## Demo data

The active patient throughout is **Suman Devi** (the design system's canonical demo patient). The queue contains six other realistic patients to populate `StateBadge` variants across the rail.
