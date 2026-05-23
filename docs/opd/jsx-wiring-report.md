# OPD JSX → Backend wiring report

This report records the surgical pass that wired the design-system JSX files in
`frontend/opd-design-system/` to read real backend data via
`window.OPDBridge.pick(path, fallback)` (see `frontend/shared/opd-mockup-bridge.js`).

All edits follow the same shape:

```jsx
const NAME = ((window.OPDBridge && OPDBridge.pick)
  ? OPDBridge.pick('<path>', /* inline demo */ [...])
  : [...]);
```

This preserves the inline demo as a fallback so each file still renders when
opened directly during design QA (no bridge present).

Hard rules followed:

- No JSX layout, component structure, tags, styling, animations, or icons changed.
- No components added or removed; no functions renamed.
- Only top-level data `const` right-hand sides were replaced.
- Inline demo data preserved verbatim as the bridge fallback.
- Read → edit → re-read sanity pass performed for each file.

---

## Wired files

### 1. `queue.jsx`

- `**PATIENTS**` → `queue.rows` ✅
- Top-level const, shape: array of `{id, time, name, age, sex, intake, state, preview, highlight?}`.
- Inline 8-patient demo preserved as fallback.

### 2. `consult-shell.jsx` — **no data const**

- File contains only `T` (design tokens), `Icon` (icon atoms), and component
functions (`Sidebar`, `PatientHeader`, `BottomBar`, `FieldLabel`, `ColumnFrame`,
`ColumnHeader`, `NextRow`, `ContextChip`).
- The "Suman Devi", chips, MRN, and timestamps inside `PatientHeader` are
hardcoded **inside JSX**, not in a top-level data const. Per hard rule 3
("ONLY replace the RIGHT-HAND SIDE of top-level data const declarations"),
these were left untouched.
- The "Up next" rows inside `Sidebar` are also inlined JSX, not a const.
- **Status: no data const to wire — left untouched.**

### 3. `consult-intake.jsx` — **no top-level data const**

- The hardcoded chief complaint, history points, allergies, family history,
lifestyle, past conditions etc. are all rendered as inline JSX inside the
`SummaryTab()` function (`<Filled>Telmisartan 40 mg…</Filled>`, etc.), not
via a top-level data const.
- The "Her exact words" `lines` array is declared **inside** `WordsTab()`, not
at the top level. Per hard rules, function-scoped consts were not rewritten.
- **Status: no top-level data const to wire — left untouched.**
Recommendation for a future pass: hoist these to top-level consts (e.g.
`INTAKE_SECTIONS`, `VERBATIM`) so they become wireable.

### 4. `consult-live.jsx`

- `**TRANSCRIPT`** → `encounter.encounter.consult.transcript` ✅
- Top-level const, array of `{sp, role, t, txt}` bubbles.
- Inline 7-bubble Suman demo preserved as fallback.

### 5. `consult-draft.jsx` — **no top-level data const**

- Findings, diagnosis text, medications (3 × `<RxItem name=… dose=…/>`),
investigations, follow-up, and patient instructions are all inlined as JSX
props inside the `RxTab()` component, not stored in a top-level data const.
- **Status: no top-level data const to wire — left untouched.**
Recommendation: hoist the meds/investigations/findings/etc. into top-level
`INITIAL_FINDINGS`, `INITIAL_MEDS`, `INITIAL_INVESTIGATIONS`, etc., so they
become wireable. Note that `prescription/writer.jsx` already does this —
see #11.

### 6. `intake-review.jsx` — **no top-level data const**

- This screen is built on a `COPY` i18n object (hi + en). All values like
`chiefValue: 'Knee pain, 6 months'`, `fhMotherValue: 'Diabetes'`, etc. are
embedded inside `COPY.hi` / `COPY.en` along with label/button copy, then
read via `t.chiefValue` in JSX.
- `COPY` is a UI-i18n dictionary, not a data const. Replacing parts of it
would require splitting i18n from data and editing JSX references — out of
scope for this surgical pass.
- `TWEAK_DEFAULTS` is a dev-panel state seed, not data.
- **Status: data is interleaved with i18n copy; left untouched.**
Recommendation: introduce a separate top-level `INTAKE_DATA` const keyed by
section so the backend can supply values while `COPY` keeps the labels.

### 7. `intake-step-2.jsx` — **no top-level data const (fallback-only as spec)**

- Same pattern as #6 — example transcript text lives inside `COPY.hi`/`COPY.en`
(`transcriptText`, `liveCaption`).
- Spec said "Anything referencing example transcripts or auto-fill demo →
keep as fallback only" — i.e. no wiring required.
- **Status: left untouched per spec.**

### 8. `tablet-step-3.jsx` — **no top-level data const (fallback-only as spec)**

- Same pattern — example field values (`field1Value`, `field2Value`) live
inside the `COPY` i18n object. `TWEAK_DEFAULTS` is dev-panel state.
- Spec said "examples become fallbacks; real data from
`encounter.encounter.intake`" — but there is no top-level data const to
swap.
- **Status: left untouched per spec.**
Recommendation: hoist `INTAKE_VALUES` into a separate top-level const that
`COPY` references, so the bridge can override it without editing JSX.

### 9. `summary.jsx` — **no top-level data const**

- The `meds` array (`Tab. Diclofenac 50 mg`, etc.) and `tests` array are
declared **inside** `PrescriptionCard()`, not at the top level.
- "Aapne kya share kiya tha?" rows are inlined inside `YourInfo()`.
- Doctor's note paragraph is hardcoded inside `DoctorNote()`.
- Patient name, MRN, timestamps are inlined in headers.
- **Status: no top-level data const to wire — left untouched.**
Recommendation: hoist `meds`, `tests`, and the InfoRow values to top-level
consts so they become wireable to `portal.encounter.consult.draft.medications`
and `portal.encounter.consult.draft.investigations`.

### 10. `photo-flow.jsx` — **no data const (fallback-only as spec)**

- OCR demo content (handwritten paper, extracted med rows, confidence labels,
warning banner, "Cap. ??? 500mg" low-confidence row) is fully inlined as
static JSX inside `FrameCapture`, `FrameReview`, and `FrameSigned`.
- No top-level data const. Spec said "OCR demo → keep as fallback" — no
wiring required.
- **Status: left untouched per spec.**

### 11. `prescription/writer.jsx`

- `**INITIAL_MEDS`** → `encounter.encounter.consult.draft.medications` ✅
- `**INITIAL_INVESTIGATIONS**` → `encounter.encounter.consult.draft.investigations` ✅
- `**AI_SUGGESTIONS**` — left untouched. This is an AI-suggestions block
("Glucosamine + Chondroitin", "Topical Diclofenac gel") presented as a
separate "Also consider" recommendation card, not part of the doctor's
draft prescription. No matching backend path was specified.
- Other state lives inside `PrescriptionWriter()` (e.g. `findings`,
`followupDate`, `instructions` strings) and was not in scope (not top-level
consts; spec only called out "Demo draft rows").

### 11b. `prescription/components.jsx`

- `**QUEUE**` → `queue.rows` ✅
- Top-level const used by the queue rail in the prescription writer screen.
- `STATE_STYLE` left untouched — it is a style atom (state → color/label
presentation), not data.

### 12. `ui_kits/doctor_consult/components.jsx`

- `**QUEUE**` → `queue.rows` ✅
- The spec mentioned the const as `PATIENTS` but it is named `QUEUE` here.
Wiring it to `queue.rows` is the correct mapping (7-row tablet queue rail).
- `STATE_STYLE` left untouched — style atom, not data.
- Patient strip ("Suman Devi", "42 F · MRN UH-2026-04-2103…", chips like
"HTN · Telmisartan 40 OD") is fully inlined in `PatientStrip()` — no
top-level data const, left untouched.

### 12b. `ui_kits/doctor_consult/phases.jsx`

- `**TRANSCRIPT**` → `encounter.encounter.consult.transcript` ✅
- 6-line Suman demo transcript preserved as fallback.
- All other content in the four phase components (assessment text,
prescription rows, investigations, signed-Rx rows, vitals, history snapshot)
is inlined JSX inside `PhaseReview`, `PhaseRecord`, `PhaseDraft`,
`PhaseSigned` — no top-level data consts to wire, left untouched.

### 13. `ui_kits/admin_queue/components.jsx`

- `**ENCOUNTERS**` → `reception.rows` ✅
- Spec mentioned the const as `PATIENTS` but it is named `ENCOUNTERS` here.
Same role (admin/reception 12-row queue), wired to `reception.rows`.
- 12-row inline demo preserved as fallback.
- `STATE_STYLE` left untouched — style atom, not data.

### 14. `Reception OPD Queue.html`

- `**ROWS**` (in inline `<script type="text/babel">`) → `reception.rows` ✅
- 12-row inline demo preserved as fallback.
- Patient detail drawer JSX (deeper in the file) uses inlined Suman context
— no extra top-level data const found.

---

## Anomalies & notes

- **Inline-JSX vs top-level-const pattern divergence.** The mockups fall into
two camps:
  1. **List-style screens** (queue, reception, transcript) cleanly expose a
    top-level array (`PATIENTS`, `QUEUE`, `ENCOUNTERS`, `ROWS`, `TRANSCRIPT`,
     `INITIAL_MEDS`, `INITIAL_INVESTIGATIONS`) — these were wired.
  2. **Detail-style screens** (consult-shell, consult-intake, consult-draft,
    intake-review, intake-step-2, tablet-step-3, summary, photo-flow) inline
     individual field values into JSX or stash them inside an i18n `COPY`
     object. No top-level data const exists. These were left untouched per the
     hard rules.
  To get the detail screens wired to the bridge, a follow-up refactor needs
  to hoist these values into a top-level const (e.g. `INTAKE_SECTIONS`,
  `VERBATIM`, `DRAFT_FIELDS`, `PORTAL_SUMMARY`, `PATIENT_HEADER`). That is
  a structural change and was out of scope for this surgical pass.
- **Naming differences.** The spec used `PATIENTS` for queue rails everywhere,
but the actual const names vary: `PATIENTS` (queue.jsx), `QUEUE`
(doctor_consult kit and prescription/components.jsx), `ENCOUNTERS`
(admin_queue kit), `ROWS` (Reception HTML). All are wired to the correct
bridge path; the original const names were preserved as required.
- `**prescription/components.jsx`.** The user instruction said "Do NOT change
`components.jsx` icon definitions or atom components." The `QUEUE` const in
this file is data (queue rail rows), not an icon or atom component, so it
was wired. The `Icon`, `T`, `StateBadge`, `Pill`, `Btn` definitions were
left strictly untouched.
- `**STATE_STYLE` left untouched** in all three files where it appears
(queue.jsx as `STATE`, doctor_consult components, admin_queue components,
prescription/components.jsx). It maps state names → color + label and is a
style atom, not backend data.
- `**AI_SUGGESTIONS` in `prescription/writer.jsx`** was deliberately not
wired. It represents AI-recommended add-ons (not the doctor's draft) and
the spec did not call out a corresponding backend path. Leaving it inline
keeps the AI-suggestions card behaving identically.
- `**consult-shell.jsx` `PatientHeader**` still hardcodes "Suman Devi", "42 F",
"MRN UH-2026-04-2103", encounter ID, and context chips ("Telmisartan 40 mg
· current", "No known allergies", "Family h/o · diabetes (mother)", "BMI
27.5", "Jodhpur · Hindi preferred"). To wire these, a follow-up pass needs
to introduce a top-level `PATIENT` / `CHIPS` const and reference it from
the JSX.
- `**Doctor OPD Queue.html`, `OPD Consult View.html`, etc.** — these top-level
HTML mockup files were not in the wiring target list. Most are shells that
load the JSX files; the data wiring lives in the JSX. `Reception OPD Queue.html` was the only HTML target because it contains its own inline
`const ROWS = […]` script block.

---

## Files modified

```
frontend/opd-design-system/queue.jsx
frontend/opd-design-system/consult-live.jsx
frontend/opd-design-system/prescription/writer.jsx
frontend/opd-design-system/prescription/components.jsx
frontend/opd-design-system/ui_kits/doctor_consult/components.jsx
frontend/opd-design-system/ui_kits/doctor_consult/phases.jsx
frontend/opd-design-system/ui_kits/admin_queue/components.jsx
frontend/opd-design-system/Reception OPD Queue.html
```

## Files inspected but left untouched (no top-level data const, or per spec)

```
frontend/opd-design-system/consult-shell.jsx        — patient header inlined
frontend/opd-design-system/consult-intake.jsx       — intake sections inlined / function-scoped
frontend/opd-design-system/consult-draft.jsx        — draft fields inlined
frontend/opd-design-system/intake-review.jsx        — values inside COPY i18n
frontend/opd-design-system/intake-step-2.jsx        — fallback-only per spec
frontend/opd-design-system/tablet-step-3.jsx        — fallback-only per spec
frontend/opd-design-system/summary.jsx              — meds/tests function-scoped
frontend/opd-design-system/photo-flow.jsx           — fallback-only per spec
```

---

## Round 2 — hoisted detail screens

Round 2 picks up the 7 detail-style screens that Round 1 left untouched. For
each file, inline JSX literals (or i18n-buried values) were lifted into a
top-level `const`, then wired through `window.OPDBridge.pick(path, fallback)`.
Fallbacks copy the exact original literals, so a no-bridge render is
pixel-identical to the previous demo.

Hard rules followed (same as Round 1):

- No layout, component structure, JSX tags, styling, animations, icons, or
color tokens changed.
- No functions renamed; only new top-level data `const`s introduced.
- For every value: the EXACT original literal is preserved as the fallback.
- COPY i18n labels/CTAs left intact; only DATA values were hoisted out.
- Read → edit → re-read sanity pass performed for each file.

### 1. `consult-shell.jsx`

- `**PATIENT_HEADER**` → `encounter.encounter.patient` ✅
  - Fields: `displayName`, `age`, `sex`, `mrn`, `department`, `doctor`,
  `initials`, `language`.
  - Doctor fallback preserved as `'Dr. Arvind Sharma'` (the literal in the
  Sidebar today). The spec example showed `'Dr. Anjali Sharma'`; we kept the
  on-screen literal to honor pixel-identical-first-render.
- `**PATIENT_CHIPS**` → `encounter.encounter.chips` ✅
  - Heterogeneous array of strings + `{ text, muted: true }` for the muted
  “Jodhpur · Hindi preferred” chip. `PatientHeader()` maps over it,
  switching between primary and muted `ContextChip` styles based on entry
  shape.
- `PatientHeader()` rewired to interpolate `PATIENT_HEADER.initials`,
`.displayName`, `.age`, `.sex`, `.mrn`, and to render chips from
`PATIENT_CHIPS.map(...)`.
- `Sidebar()` IN-CONSULT card / Up-next rows and the bottom "Dr. Arvind
Sharma" footer are still inlined in JSX — they were not in scope for this
task ("update `PatientHeader()` to use…").

### 2. `consult-intake.jsx`

- `**INTAKE**` → `encounter.encounter.intake` ✅
  - Shape: `chief_complaint{text,verbatim}`, `history_present_illness{bullets}`,
  `allergies{items,status}`, `current_medications{items[{name,dose,frequency,duration}]}`,
  `past_conditions{items}`, `family_history{items[{relation,condition}], missing[]}`,
  `lifestyle{bullets}`.
- `**VERBATIM**` → `encounter.encounter.verbatim` ✅
  - The 5-line Hindi verbatim transcript previously declared inside
  `WordsTab()` is now a top-level array.
- `SummaryTab()` rewired:
  - Chief complaint reads `INTAKE.chief_complaint.{text,verbatim}`.
  - "History · N points" label now uses
  `INTAKE.history_present_illness.bullets.length` — with the demo data
  length 4, this still renders "History · 4 points" exactly.
  - Current medications, family history, lifestyle, past conditions all
  iterate over `INTAKE.<section>` arrays.
  - Allergies status field: when `items.length === 0` or `status === 'absent'`,
  the JSX falls back to the literal `<Filled>None known</Filled>` so the
  pixel render is preserved.
  - Lifestyle and Past conditions render `MissingFull` when items are empty
  (matches today's render), and switch to `BulletList`/`Filled` rows when
  populated.
- `WordsTab()` maps over the top-level `VERBATIM` const.

### 3. `consult-draft.jsx`

- `**DRAFT**` → `encounter.encounter.consult.draft` ✅
  - Fields: `findings`, `diagnosis`, `icd10`, `medications[]`,
  `investigations[]`, `followup`, `nextSlot`, `instructions`.
  - Medication shape matches the existing `RxItem` props
  (`{name,dose,schedule,timing,duration,reason}`) since we MUST NOT rename
  functions or change component contracts. The user spec example
  (`strength/route/frequency/instructions/confidence`) was adapted to the
  actual `RxItem` API to keep the JSX unchanged.
  - Investigation shape matches the existing `InvItem` props (`{t, sub}`).
- `RxTab()` rewired:
  - Findings `<TextArea value=…>` → `value={DRAFT.findings}`.
  - Diagnosis `<SingleInput value=…>` → `value={DRAFT.diagnosis}`.
  - ICD-10 line → `{DRAFT.icd10}`.
  - 3 hardcoded `<RxItem …/>` rows → `DRAFT.medications.map(...)`.
  - 4 hardcoded `<InvItem …/>` rows → `DRAFT.investigations.map(...)`.
  - Follow-up / Next slot / Patient instructions all read from `DRAFT`.

### 4. `intake-review.jsx`

- `**INTAKE_VALUES**` → `encounter.encounter.intake` ✅
  - Same shape as `consult-intake.jsx`'s `INTAKE` (chief_complaint,
  history_present_illness, allergies, past_conditions,
  current_medications, family_history, lifestyle), so the bridge can serve
  the same payload to both screens.
  - Fallback defaults to the **English** values from `COPY.en` per the spec
  ("DATA is the same across languages; labels still come from COPY").
- `SecProblem()` reads `INTAKE_VALUES.chief_complaint.text/.pain` and
`INTAKE_VALUES.history_present_illness.text` instead of `t.chiefValue` /
`t.painChip` / `t.historyValue`.
- `SecMeds()` reads `INTAKE_VALUES.current_medications.items[0]` (with a
fallback to `{name: t.medName, sub: t.medSub}` so the cell is never empty).
- `SecAllergies()` shows `INTAKE_VALUES.allergies.text` when items are absent
(or joins items otherwise), falling back to `t.allergiesValue` if data is
missing.
- `SecFamily()` now builds the `rows[]` from `INTAKE_VALUES.family_history`
(filled items + a `missing[]` array of unfilled relations). A tiny
`labelFor(relation)` helper maps English relation names back to the
localized COPY labels (`t.fhMother` / `t.fhFather` / `t.fhSiblings`),
preserving Hindi label rendering.
- `t.notProvided`, `t.fhMissingValue`, `t.pastHelp`, etc. (label-only copy)
remain in COPY and are still read directly.
- COPY still contains the original `chiefValue` / `historyValue` /
`fhMotherValue` / `allergiesValue` entries — left in place as dead but
safe (per spec: "leaving them keeps the file safer").
- **Visual delta (intentional, per spec).** When the bridge serves data, the
patient values render in English regardless of `lang`. The first-time
no-bridge demo render with `lang === 'en'` is pixel-identical; the
`lang === 'hi'` demo render now shows English data + Hindi labels. The
spec explicitly accepted this trade-off ("the patient-facing review
screen now shows the Hindi/English text via COPY labels but the DATA is
the same across languages").

### 5. `intake-step-2.jsx`

- `**STEP2_FALLBACK`** → `encounter.encounter.consult.transcript` (fallback-only) ✅
  - Holds `transcriptHi`, `transcriptEn`, `duration`, `liveCaptionHi`,
  `liveCaptionEn` — the demo transcript / live caption values that
  currently live inside `COPY.hi` / `COPY.en`.
  - Per the spec, the in-component JSX is **not** rewired — the real STT
  runs at runtime via `frontend/shared/opd-voice.js`, which will overwrite
  these values when the mic is active.
  - Added `// TODO: hook OPDVoice.create({...}) to drive the mic states; see frontend/shared/opd-voice.js` at the top of the file.
- The const lives at module scope (still top-level, despite the file's
unusual 4-space top-level indent — Babel-standalone parses it fine).

### 6. `tablet-step-3.jsx`

- `**STEP3_FALLBACK`** → `encounter.encounter.intake` (fallback-only) ✅
  - Holds `allergiesValue` and `pastConditionsValue` — the example field
  values currently in `COPY.hi.field1Value` / `COPY.en.field1Value` /
  `field2Value`.
  - Same TODO comment as #5 added at the top.
  - No JSX rewiring (per spec).

### 7. `summary.jsx`

- `**PORTAL_DRAFT**` → `portal.encounter.consult.draft` ✅
  - Fields: `medications[]`, `investigations[]`, `followup`, `instructions`,
  `findings`.
  - Medication shape preserves the original demo keys
  (`{name, dose, reason, reasonEn}`) so the JSX doesn't need to be
  restructured.
  - Investigations are plain strings, matching the original `tests` array.
- `**PORTAL_INTAKE**` → `portal.encounter.intake` ✅
  - Fields: `chief_complaint{verbatim}`, `duration`, `painAtIntake`,
  `aggravating`, `existingCondition`, `allergies`. These are the strings
  rendered inside the collapsible "Aapne kya share kiya tha?" InfoRows.
- `PrescriptionCard()` rewired:
  - The `meds` and `tests` arrays previously declared inside the function
  now point at `PORTAL_DRAFT.medications` and `PORTAL_DRAFT.investigations`
  respectively. The surrounding map/render JSX is untouched.
- `YourInfo()` rewired: the 6 `<InfoRow>` rows read their values from
`PORTAL_INTAKE.*`. Labels stay hardcoded (they're not patient data).
- `DoctorNote()` paragraph **left intact**. The "Aaj kya hua" findings
paragraph mixes plain text with inline `<em>`/`<span>`/`<strong>` styling
for accent words ("hala sa swelling aur tenderness", "5 din ke liye",
"5 din baad follow-up ke liye aana hai"). Hoisting it as a plain string
would lose the typographic emphasis — explicitly out of scope per the
user note: "If the file structure makes this awkward (e.g., the rows
include JSX icons + structure), keep the rows hardcoded in JSX." The
`PORTAL_DRAFT.findings` field is still exposed in the const so a future
pass can wire it once the rich-text representation is decided.

### 8. `photo-flow.jsx`

- `**PHOTO_FLOW_DEMO`** → `encounter.encounter.consult.paperRx`
(fallback-only, empty object) ✅
- Added `// TODO: hook OPDVoice.create({...}) / OCR pipeline here once available; for now this file is fallback-only (OCR demo content lives inline as JSX).` at the top.
- No JSX rewiring (per spec). The OCR demo content (handwritten paper,
extracted med rows, "Cap. ??? 500mg" low-confidence row, etc.) stays
inlined.

---

## Round 2 — anomalies & notes

- `**consult-shell.jsx` doctor fallback divergence.** The spec example
fallback had `doctor: 'Dr. Anjali Sharma'` but the literal in the Sidebar
reads "Dr. Arvind Sharma". To honor pixel-identical first-render, we kept
the on-screen literal. If the backend payload sets `patient.doctor`, the
bridge value wins, so this only affects the no-bridge demo case.
- `**consult-intake.jsx` `Block label="History · N points"`.** The original
literal was "History · 4 points". We now compute it as
`History · ${INTAKE.history_present_illness.bullets.length} points`. With
the demo data (4 bullets), the output is identical. If a backend payload
ships a different bullet count, the label updates accordingly — a small
behavior improvement that doesn't break the pixel-identical guarantee.
- `**consult-intake.jsx` allergies/lifestyle/past-conditions empty-state
handling.** When `INTAKE.allergies.items.length === 0` /
`INTAKE.allergies.status === 'absent'`, JSX falls back to literal
`<Filled>None known</Filled>` so the demo render is preserved. Similarly,
empty `lifestyle.bullets` and empty `past_conditions.items` fall through
to `<MissingFull title="Not provided" subtitle="…"/>` — the original demo
literals.
- `**consult-draft.jsx` prop shape adapter.** Spec asked for medication
props `{name, strength, route, frequency, duration, instructions, confidence, indication}` but the existing `RxItem` consumes
`{name, dose, schedule, timing, duration, reason}`. Per the hard rule
"do not rename existing functions / change contracts", we kept `RxItem`'s
signature and shaped `DRAFT.medications` to match. Same approach for
`InvItem` (`{t, sub}`). Backend integrations should target this canonical
shape until/unless `RxItem` is refactored in a future round.
- `**intake-review.jsx` Hindi-data trade-off.** Hoisting patient values out
of COPY means the bridge-served data is now language-agnostic (one source
of truth). The Hindi no-bridge demo now shows English data + Hindi labels,
which is the explicit user-accepted behavior change ("data is the same
across languages"). For an all-Hindi no-bridge demo, the COPY entries
(`chiefValue`, etc.) are still present — a follow-up could switch the
fallback to be language-aware by reading `OPDBridge.lang`.
- `**intake-review.jsx` SecFamily relation labels.** The `family_history.items`
array stores English relation names (`Mother` / `Father` / `Siblings`).
A small `labelFor(relation)` helper inside `SecFamily()` maps them back
to the localized COPY labels so the row label still respects `lang`.
- `**intake-step-2.jsx` indentation.** The file uses an unusual 4-space
indent for top-level declarations (`COPY`, `I`, `TWEAK_DEFAULTS`). The
new `STEP2_FALLBACK` const adopts the same indentation. Babel-standalone
parses it as top-level regardless — JS doesn't care about leading
whitespace.
- `**summary.jsx` DoctorNote left untouched.** See above; the findings
paragraph mixes prose with inline JSX styling. `PORTAL_DRAFT.findings`
exposes a plain-text version of the paragraph for future wiring, but the
actual `DoctorNote()` JSX still renders the original demo paragraph with
its styled accent runs intact.
- `**photo-flow.jsx`.** Treated as fully fallback-only per spec; only a
placeholder const + TODO comment were added. OCR rows, confidence
chips, and the "Cap. ??? 500mg" low-confidence row all remain as inline
JSX so the design QA renders identically.

---

## Round 2 — smoke test

`npm run smoke` after the wiring pass:

- **Result:** 81 passed, 1 failed (exit code 1).
- **Failing test:** `tests/opd-smoke/09-demo-flow.test.mjs` —
"Bootstrap payload for seeded encounter contains shaped intake data".
Fails with `500 !== 200` on `POST /api/v1/opd/_seed-demo` with
`mode: 'ready'`.
- **Provenance:** the same test fails identically with the JSX changes
stashed out (verified by running `git stash push -- frontend/opd-design-system/`
then re-running the test). It is a **pre-existing server-side seed-demo
failure**, not caused by this wiring pass. The failing test file is also
untracked in git, suggesting it was added alongside the Round-2 source
changes for a separate ongoing fix.
- All other JSX-touched tests (Screen 1–10 page render tests, view-adapter
tests, doctor queue tests, mockup-injection tests) **passed**.

Last 20 lines of the smoke output:

```
✔ Bootstrap JS: encounter route returns built view when encounter exists
✔ Mockup HTML at /healther/opd/intake injects bootstrap + bridge scripts
✔ Mockup HTML at /healther/opd/doctor/consult/:id injects route=encounter
✔ Mockup HTML at /healther/opd/doctor/consult-tablet/:id loads ui_kits index
✔ Seed → walk every canonical screen via the seeded encounter
✖ Bootstrap payload for seeded encounter contains shaped intake data
✔ Doctor queue view rows contain seeded patient
ℹ tests 82
ℹ pass 81
ℹ fail 1
ℹ duration_ms 40293.6
✖ failing tests:
test at tests/opd-smoke/09-demo-flow.test.mjs:50:1
✖ Bootstrap payload for seeded encounter contains shaped intake data
  AssertionError: 500 !== 200
```

---

## Round 2 — files modified

```
frontend/opd-design-system/consult-shell.jsx
frontend/opd-design-system/consult-intake.jsx
frontend/opd-design-system/consult-draft.jsx
frontend/opd-design-system/intake-review.jsx
frontend/opd-design-system/intake-step-2.jsx
frontend/opd-design-system/tablet-step-3.jsx
frontend/opd-design-system/summary.jsx
frontend/opd-design-system/photo-flow.jsx
```

