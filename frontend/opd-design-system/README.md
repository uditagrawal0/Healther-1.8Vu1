# Healther OPD Design System

> **"Calm Clinical"** — visual language for Healther OPD's Outpatient Department (OPD) surface.
> Same tokens and components as the IPD (inpatient) system, with OPD-specific patterns layered on top.

## What this is

Healther OPD is a clinical-workflow product for Indian hospitals. The OPD surface covers four touch-points:

1. **Patient intake** (phone, WhatsApp-initiated) — a magic-link landing where outpatients fill in their chief complaint, history, and symptoms before their appointment.
2. **Doctor's OPD consult** (tablet) — the doctor's pre-consult review, live recording during consultation, and AI-drafted prescription / plan that they approve & sign.
3. **Admin OPD queue** (desktop) — front-desk view of the day's appointments, encounter states, intake completion.
4. **Patient post-visit summary** (phone) — read-back of what happened and what to do next.

## Source materials provided

The user supplied a complete written spec in chat — included verbatim as `spec/Calm-Clinical.md`. **No codebase, Figma, or asset files were attached.** Everything visual in this design system is built from that written spec.

Substitutions flagged for the user to confirm:
- **Fonts** — spec calls for Inter + Noto Sans Devanagari; both are linked from Google Fonts CDN, not bundled as `.ttf` files.
- **Icons** — spec calls for Lucide; linked from `unpkg` CDN. No custom icon set was provided.
- **Logo / brand mark** — none provided. A neutral wordmark + clinical glyph placeholder is used everywhere a logo would go. Please supply a real mark when available.
- **Photography / illustration** — none provided. Photo slots use the neutral placeholder treatment from the spec ("Not provided" with hairline dashed border).

## Index

| File / Folder | What's in it |
|---|---|
| `colors_and_type.css` | All color, type, spacing, radii, shadow tokens as CSS custom properties + semantic base styles |
| `spec/Calm-Clinical.md` | Verbatim copy of the design spec the user provided |
| `preview/` | Small HTML cards used by the Design System tab — palettes, type specimens, components |
| `ui_kits/patient_intake/` | Mobile UI kit for the WhatsApp-initiated patient intake flow (`index.html`, `components.jsx`, `screens.jsx`, `ios-frame.jsx`) |
| `ui_kits/doctor_consult/` | Tablet UI kit for the doctor's OPD consult (`index.html`, `components.jsx`, `phases.jsx`) — 4 phases: review → record → draft → signed |
| `ui_kits/admin_queue/` | Desktop UI kit for the front-desk OPD queue (`index.html`, `components.jsx`) — sidebar + KPIs + 12-row table + detail drawer |
| `SKILL.md` | Agent-skill manifest so this folder can be reused as a Claude Skill |
| `screenshots/` | Reference captures of every UI kit screen |

## Demo patient (use consistently across screens)

| Field | Value |
|---|---|
| Name | Suman Devi |
| Age / Sex | 42, Female |
| MRN | UH-2026-04-2103 |
| Phone | +91 98XXX XX9847 |
| Appointment | Tomorrow 10:30 AM · Dr. Arvind Sharma · General Medicine OPD |
| Chief complaint | "Knee pain for 6 months, getting worse" — *"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"* |
| Relevant history | Family h/o diabetes (mother); occasional acid reflux; HTN on Telmisartan 40mg OD; BMI 27.5 |
| Allergies | None known |
| Location | Jodhpur, Rajasthan |
| Education | Class 10; comfortable in Hindi, basic English |

---

## Content fundamentals

### Voice & tone

- **Direct, not cute.** "Approve & sign" — never "Looks good! ✨".
- **Clinical but human.** "Fever trending down since Day 3" — not "Pyrexia resolving".
- **Respectful of clinician time.** Short labels. No jargon-as-branding. No marketing flourishes inside the product.
- **Never apologize for AI.** State what it is: *"AI draft — review required."* The AI is a colleague that drafts; the doctor signs.
- **Visual honesty, not visual scolding.** When a patient hasn't filled a field, we show "Not provided" in tertiary italic with a hairline dashed border. No red, no warning icon, no nag.

### Casing & punctuation

- **Sentence case** everywhere except for proper nouns and the patient's name in the header (which is rendered as-typed). Buttons: "Approve & sign", not "APPROVE & SIGN" or "Approve & Sign".
- Use the **ampersand** (`&`) inside short button labels: "Approve & sign", "Edit & resend".
- Use **·** (middle dot) to separate metadata: `Dr. Sharma · 09:42 · 4 min`.
- Use **em-dash** for AI states: `AI draft — review required`.
- Numbers: digits, not spelled out. `Day 3`, `6 months`, `40 mg OD`.

### Pronouns

- **"You" for the patient** in patient-facing copy: *"You can also record a voice note in Hindi."*
- **No "we" marketing voice.** Use **"Healther OPD"** by name once on the first landing, then drop the pronoun entirely — switch to action-led copy: *"Tap to start recording"*, not *"We'd love it if you'd record..."*.
- For doctors, the UI **avoids** addressing them at all — labels are nouns and verbs: *"Today's queue"*, *"Approve & sign"*, *"Recording — tap to stop"*.

### Hindi / English code-switching

- **UI chrome is one language at a time.** The user picks a language at intake and the entire chrome stays in it.
- **Content can code-switch.** Patient-typed text is preserved verbatim — *"ghutne mein dard 6 mahine se hai"* is a valid value for chief complaint. AI summaries render in the chrome language, but quoted patient text is never translated in-place; it stays in the patient's words with an optional `Translate` action.
- **Useful Hindi phrases that show up in real intake:** *doctor sahab, ghutne mein, bukhaar, chakkar aana, kamzori, ulti, dast*.

### Emoji & ornamental marks

- **No emoji in chrome.** No 🎉, no 👍, no ✨ as a marketing flourish.
- **One exception:** the `✨` (sparkles) icon paired with "AI draft" — it's a signal, not decoration. It always appears with the words "AI draft" next to it. Even this is preferred as the Lucide `sparkles` icon SVG; emoji is fallback.
- The recording dot is rendered as an animated CSS circle, **not** as 🔴.
- Indian-context characters are fine where natural: `+91`, `₹`, but the system avoids emoji-style country flags.

### Examples of in-product copy

| Context | Good | Bad |
|---|---|---|
| Patient intake landing | "Suman, Dr. Sharma will see you tomorrow at 10:30 AM. A few questions before your visit." | "Hi Suman! 👋 We're so excited to see you tomorrow!" |
| Missing field | "Not provided" (tertiary italic) | "⚠️ Please fill this in!" |
| Recording active | "Recording — tap to stop" | "🔴 We're recording now!" |
| AI draft header | "AI draft · Generated 09:42" | "AI suggestions for you ✨" |
| Sign-off button | "Approve & sign" | "Looks good!" |
| Offline | "Saved on your phone — will upload when connected" | "Couldn't reach the server 😬" |
| Critical | "Penicillin allergy on file — review prescription" | "Heads up!" |

---

## Visual foundations

### Palette philosophy

Two greys do most of the work — `--bg-canvas` (#FAFBFC, off-white) and `--bg-surface` (#FFFFFF). Everything else is **earned** by a clinical state:

- **Teal-cyan primary** (`#0F6D8C`) — calm, medical without being "hospital blue". Used for CTAs and active states. Never for decoration.
- **Amber** is reserved for **AI-generated content** (`--ai-border #E8A13D`). It's the most distinctive signal in the product — if it's amber, a human hasn't signed it yet.
- **Green** is reserved for **signed / approved** content (`--verified-border #2E9D6B`). The amber→green transition on sign-off is a core narrative moment.
- **Red** is reserved for **recording** (`#D93025`) and **critical clinical alerts** (`#C8342B`). They look distinct on purpose: recording pulses; critical doesn't.

The rule: **a color in this UI is a clinical claim**. Never colorize for decoration.

### Backgrounds & imagery

- No gradient backgrounds anywhere in the chrome. The lone "gradient" is the amber→green sign-off transition, animated.
- No full-bleed photography. No hand-drawn illustrations. No textures or patterns.
- Photo slots (patient avatars, referring document scans) are explicit, framed, and labeled.
- Empty states use **sparse linear illustrations** (one line weight, no fills). These are placeholders in this kit — please supply real ones.

### Type

- **Inter** is the system font. **Noto Sans Devanagari** ships alongside for Hindi.
- Patient-side base is **18 px** (`--text-md`). Doctor / admin base is **16 px** (`--text-base`).
- **Headings** are tight (`letter-spacing: -0.01em` on 2xl+) and use **semibold (600)** by default; **bold (700)** is reserved for the patient-name header in the patient context block, and for critical alert titles.
- **Numbers in clinical data are tabular** — set `font-variant-numeric: tabular-nums` on vitals, doses, times so columns align.

### Spacing

- Strict **8-px grid**. The only sub-8 token is `--space-1` (4 px) for icon-to-text gaps.
- Card padding is `--space-5` (20 px) by default. Hero patient header gets `--space-6` (24 px).
- Vertical rhythm between stacked cards is `--space-4` (16 px) on mobile, `--space-6` (24 px) on tablet+.

### Corner radii

- Inputs and most cards: **10 px** (`--radius-md`).
- Modals, hero cards, the record button container: **14–20 px**.
- Chips and the record button itself: **fully round** (`--radius-full`).
- No hard 90° corners except on full-bleed table cells.

### Borders

- Hairline (`--border-subtle #E3E8ED`) is the default divider.
- A **1-px solid** border at `--border-default` only when contrast against the surface needs help (rare).
- The **left-border accent** pattern is reserved for AI / verified cards. Do not use it elsewhere — it's a clinical signal, not a decorative motif.

### Shadows

- **Three layers** total. `--shadow-sm` for resting cards. `--shadow-md` for popovers / modals. `--shadow-lg` for the record button when active.
- Shadow color is **always** `rgba(15, 31, 44, 0.06–0.12)` — a single navy ink, never grey or black. This keeps elevation feeling like the same "ink" pooling.

### Hover & press

- **Hover** is muted: buttons darken by one shade (`--primary-600` → `--primary-700`), secondaries shift to `--bg-subtle`. No glows, no scale-up.
- **Press** uses `transform: translateY(1px)` — tactile but quiet.
- **Focus** is a `--shadow-focus` ring (`0 0 0 3px rgba(15, 109, 140, 0.25)`). Required everywhere, especially admin.
- **No hover-dependent interactions** — everything must work on a tablet with gloves on.

### Motion

- **Easing:** all transitions are `120ms ease` (short) or `200ms cubic-bezier(0.2, 0, 0, 1)` (medium). Nothing bouncy.
- **Reduced motion respected** — `@media (prefers-reduced-motion: reduce)` collapses the recording pulse to a static dot, and disables all non-essential transitions.
- **Card state transitions** (AI → Verified) animate the left-border color over 320 ms. The chip swaps with a brief crossfade.
- **No skeleton shimmers** with a glossy moving highlight. Use a calm `--bg-subtle` block instead.

### Transparency & blur

- Used **only** for the modal backdrop: `rgba(15, 31, 44, 0.45)` with `backdrop-filter: blur(2px)`. Nowhere else.
- The "Doctor's input takes precedence" popover does **not** blur — it's a small surface card.

### Layout rules

- **Fixed elements:** patient context header (sticky-top on mobile / persistent rail on tablet), record button (floating on tablet bottom-right), recording active banner (top-bar across all surfaces while recording).
- **No floating action button** on patient surfaces. The intake flow uses an explicit "Continue" CTA at the bottom of the visible viewport.

---

## Iconography

- **Lucide** is the icon system. Linked from `https://unpkg.com/lucide@latest` CDN — no custom icon set was provided in source materials. **Flagged** for the user to confirm or supply alternatives.
- All icons are **outlined, 1.5-px stroke**, current-color. They inherit `color` from their parent.
- **Icon-with-label** is the rule for primary actions; icon-only is allowed for secondary actions (close, expand, more) and must carry an `aria-label`.
- **Default size 20 px** for buttons / inline; **24 px** for navigation / hero affordances; **16 px** inside chips.
- **Emoji is not used** as iconography. The amber sparkle next to "AI draft" is the Lucide `sparkles` SVG; the recording dot is a CSS circle; the lock on signed cards is Lucide `lock`.
- **No company logo provided** — every place a logo would sit, this kit renders a wordmark placeholder ("**Healther OPD**" in semibold) with a small clinical glyph. Swap for the real mark when supplied.

## Tweaks & extensions for OPD

The OPD surface adds **5 named patterns** on top of the IPD base (full details in `spec/Calm-Clinical.md`):

1. **Intake progress bar** — 5-step pill indicator at top of patient intake.
2. **"What we have / what we're missing"** — filled vs. empty fields, dashed hairline for empty.
3. **"Doctor's input takes precedence"** chip — when AI / intake conflicts with the doctor's typed input.
4. **"Saved locally"** indicator — offline-mode recording state, never alarming.
5. **OPD encounter state badge** — DRAFT / IN_PROGRESS / SUBMITTED / READY / IN_CONSULT / PRESCRIBED / COMPLETED / ABANDONED / EXPIRED.

These are rendered as live previews in `preview/` and used inside the UI kits.
