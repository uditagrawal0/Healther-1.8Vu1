# MedClump IPD — AI Bedside Clinical Memory

> An AI-powered bedside device that captures, structures, and remembers everything that happens to an admitted patient — so doctors spend less time documenting and more time caring.

---

## Start Here

Read these in order:

1. **[PROJECT_CHARTER.md](docs/PROJECT_CHARTER.md)** — What we're building, for whom, why, and what's in scope.
2. **[DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)** — Visual language, tokens, components.
3. **[BUILD_PLAN.md](docs/BUILD_PLAN.md)** — Phased roadmap from documentation → prototype → pilot.

---

## Core Principle

> **AI generates → Human verifies → System records.**

Nothing enters the patient record without clinician sign-off.

---

## Product Surfaces

| Surface | Device | Primary user |
|---|---|---|
| Bedside tablet | 10" Android tablet, wall-mounted | Any clinician at bedside |
| Doctor mobile | Phone | Doctors on rounds |
| Nurse station dashboard | Desktop | Nurse in charge, shift lead |
| Admin web panel | Desktop browser | Hospital admin, compliance |

---

## Tech Stack

- **Frontend:** React / React Native
- **Backend:** [Medplum](https://www.medplum.com/) — open-source, FHIR-native, self-hostable healthcare platform
- **AI layer:** Speech-to-text (Hindi + English), LLM for clinical extraction, OCR for reports
- **Database:** PostgreSQL (via Medplum) + Redis + S3

---

## Project Structure

```
medclump-ipd/
├── README.md                          ← You are here
├── docs/
│   ├── PROJECT_CHARTER.md             ← Master reference
│   ├── DESIGN_SYSTEM.md               ← Visual language
│   ├── BUILD_PLAN.md                  ← Roadmap
│   ├── FHIR_DATA_MODEL.md             ← (Phase 2)
│   └── DEMO_SCRIPT.md                 ← (Phase 5)
└── prototypes/
    ├── 01-design-system.html          ← (Phase 1 — next)
    ├── 02-bedside-tablet/             ← (Phase 3)
    ├── 03-doctor-mobile/              ← (Phase 4)
    ├── 04-nurse-dashboard/            ← (Phase 4)
    ├── 05-admin-panel/                ← (Phase 4)
    └── data/                          ← Mock FHIR data
```

---

## Current Phase

**Phase 0 — Documentation** ✅ Complete
**Phase 1 — Design System Tile** ⏭ Up next

---

## Pilot Target

- **Geography:** India (starting)
- **Language:** Hindi + English
- **Ward:** General medicine (expandable to ICU, post-surgical)
- **Scale:** 1 hospital, 1 ward, 10–20 beds, 6–8 weeks
