---
name: healther-opd-design
description: Use this skill to generate well-branded interfaces and assets for Healther OPD, either for production or throwaway prototypes/mocks/etc. Contains the "Calm Clinical" design guidelines, color & type tokens, fonts, and OPD-specific UI kit components (patient intake, doctor consult, admin queue) for prototyping.
user-invocable: true
---

# Healther OPD — "Calm Clinical"

Read the **README.md** for context, content fundamentals, visual foundations, iconography, and a manifest of every file in the system. Read **spec/Calm-Clinical.md** for the verbatim source spec, including OPD-specific named patterns. Tokens live in **colors_and_type.css**.

## When building visual artifacts

Copy `colors_and_type.css` into the artifact (or `@import` it). Load Inter + Noto Sans Devanagari from Google Fonts. Use the `preview/` HTML cards as reference for how individual components should look. The three UI kits in `ui_kits/` show full screen compositions you can lift components from:

- `ui_kits/patient_intake/` — mobile, WhatsApp-initiated, 18 px base, 52 px touch targets
- `ui_kits/doctor_consult/` — tablet, 4-phase consult workspace
- `ui_kits/admin_queue/` — desktop, front-desk operations

## When working on production code

Pull tokens from `colors_and_type.css` directly. Match the iconography rules (Lucide, 1.5 px stroke, labels with primary actions). Follow the voice & tone guide in README.md — every word should pass the *"direct, not cute"* test.

## When the user invokes this without other guidance

Ask them what they want to build (a patient screen? a doctor view? a single component?), gather a few clarifying details (which surface, which encounter state, which language), then act as the expert designer.

## Non-negotiables

1. **AI state is always visible** — amber border + amber chip on machine-drafted content; green border + green chip on signed content.
2. **Touch targets** — 48 px minimum on tablet, 52 px on phone.
3. **No emoji as iconography** — the `sparkles` glyph on AI chips is the only allowable mark, and it should render as the Lucide SVG, not as ✨.
4. **Color is a clinical claim** — never colorize for decoration. Don't introduce new hues outside `colors_and_type.css`.
5. **Hindi-English code-switching is normal in content** — UI chrome stays in one language at a time, but patient-typed text is preserved verbatim.

## Asset substitutions flagged

- Real brand mark not supplied — wordmark placeholder is in use everywhere.
- Real photography / illustration not supplied — placeholder treatments in use.
- Confirm Lucide is the desired icon family, or substitute.
