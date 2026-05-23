# Calm Clinical — IPD + OPD Design Spec (verbatim)

> This is the user-supplied spec the design system is built from.

---

## 1. Design Principles

1. **Quiet until it matters.** Hospitals are loud and stressful. The UI is calm by default and only raises its voice for real clinical concerns.
2. **Readable at arm's length, with gloves, at 3am.** Large type, high contrast, generous touch targets, no hover-dependent interactions.
3. **AI state is always visible.** A doctor should never have to wonder "is this machine-generated or human-signed?" The answer is visual, instant, consistent.
4. **Progressive disclosure.** Summary first, drill-down on tap. Never dump raw data.
5. **One system, four surfaces.** Same tokens, same components, contextual layouts.

## OPD additions

- Patient surfaces use **18px** as the BASE body size, not 16px. Patients read on phones, sometimes elderly, sometimes anxious. Body text never below 18px.
- Patient-side primary touch targets: **52px** (not 48px). Phone reach is harder than tablet reach.

### Named patterns

1. **INTAKE PROGRESS BAR** — 5-step horizontal pill indicator. States: filled (`--primary-600` solid), current (`--primary-600` border, `--primary-50` bg, `--primary-700` text), empty (`--border-default` border, `--bg-canvas` bg, `--text-tertiary` text). Connecting lines in `--border-subtle`.

2. **"WHAT WE HAVE / WHAT WE'RE MISSING"** — filled fields normal; missing fields with dashed hairline border (`--border-default` 1 px dashed), `--bg-canvas` background, label "Not provided" in `--text-tertiary` italic. No alarm color.

3. **"DOCTOR'S INPUT TAKES PRECEDENCE"** chip — `--bg-subtle` bg, `--border-default` border, info-circle in `--text-tertiary`, text 13 px in `--text-secondary`. Tappable popover shows the conflicting source.

4. **"SAVED LOCALLY"** indicator — small cloud-arrow icon in `--text-tertiary`, text 13 px in `--text-secondary`, `--bg-subtle` pill, `--radius-full`. Inline next to recording indicator.

5. **OPD ENCOUNTER STATE BADGE** —
   - DRAFT: gray, "Not started"
   - IN_PROGRESS: amber, "In progress"
   - SUBMITTED: blue, "Submitted"
   - READY: green, "Ready" with ✓
   - IN_CONSULT: primary, "In consult" with pulsing dot
   - PRESCRIBED: verified-green, "Prescribed"
   - COMPLETED: tertiary, "Completed"
   - ABANDONED: tertiary, "Abandoned"
   - EXPIRED: tertiary, "Expired"

## Demo patient

- Name: Suman Devi · 42 F · MRN UH-2026-04-2103
- Phone +91 98XXX XX9847
- Appointment: Tomorrow 10:30 AM · Dr. Arvind Sharma · General Medicine OPD
- CC: "Knee pain for 6 months, getting worse" — *"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"*
- History: family h/o diabetes (mother), occasional acid reflux, HTN on Telmisartan 40 mg OD, BMI 27.5
- Allergies: NKA. Lives in Jodhpur. Class 10, comfortable in Hindi + basic English.

## Clinical content realism

- Hindi-English code-switching in patient intake examples: *doctor sahab, ghutne mein, bukhaar, chakkar aana*.
- Realistic Indian OPD medications: Tab. Diclofenac 50 mg BD × 5 days, Tab. Pantoprazole 40 mg OD, Tab. Calcium + Vit D3 1-OD.
- Lab investigations: CBC, RFT, LFT, ESR, CRP, X-ray Bilateral Knees AP/Lat, Vitamin D, HbA1c.
- Realistic Indian doctor names: Dr. Arvind Sharma, Dr. Meera Singh, Dr. Rajeev Kapoor, Dr. Priya Mishra.

## WhatsApp context

- Patient messages come via WhatsApp (BSP: Gupshup or AiSensy).
- Intake link expires in 7 days.
- Magic-link auth (no password).
- Patient sees a WhatsApp message → taps link → lands on intake landing.
