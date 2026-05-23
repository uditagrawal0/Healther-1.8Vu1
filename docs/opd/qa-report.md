# Healther OPD — Browser QA Report (Final)

Generated: Thursday, May 14, 2026 (3 passes)
Server: http://localhost:8787
Seeded encounter: opd-417eca95-6049-4862-9dbb-adc099ed6b7f (Suman Devi)

## Summary

Three QA passes were run by a `browser-use` subagent walking every canonical OPD screen. Each pass triggered fixes that were verified by the next pass. Final state: **all blocking issues fixed; all screens render properly**.

Total screens walked across the three passes: 12 unique URLs.

Pass 1 (initial walk):
- 9 screens broken (blank gray pages)
- 1 screen with branding leak
- 2 screens passing

Pass 2 (after bridge syntax + CSS MIME fixes):
- All 10 previously-broken screens RENDERED
- Branding leak found in 7 additional JSX files (different from pass 1)

Pass 3 (after brand replacement across 8 files):
- All checked screens ✅ pass
- Brand mark reads "Healther**OPD**" everywhere
- No console errors (only standard dev-mode notices)

## Issues found and fixed

| # | Issue | Location | Fix |
|---|---|---|---|
| 1 | `SyntaxError: Unexpected token ']'` at opd-mockup-bridge.js:10 — blocked all JSX loading | `frontend/shared/opd-mockup-bridge.js` line 10 had `/* demo */` inside a `/** … */` doc block, prematurely closing the comment | Rewrote header as `//` line comments |
| 2 | CSS `colors_and_type.css` rejected — MIME type `text/html` instead of `text/css` | Relative `<link href="colors_and_type.css">` in mockup files resolved against `/healther/opd/` instead of `/frontend/opd-design-system/` | Inject `<base href="/frontend/opd-design-system/<subdir>/">` at top of `<head>` in `sendMockup()` |
| 3 | "MedClump" brand leak on multiple screens | 8 files: `queue.jsx`, `consult-shell.jsx`, `components.jsx`, `ui_kits/admin_queue/components.jsx`, `ui_kits/doctor_consult/components.jsx`, `ui_kits/patient_intake/components.jsx`, `prescription/components.jsx`, `Reception OPD Queue.html` (split as `Med<span>Clump</span>` so flat grep missed it) | Replaced with `Healther<span>OPD</span>` keeping the existing accent-color styling |
| 4 | Babel "Unexpected token (1:0) parsing <!doctype html>" | Cascading from issue #1 — when the bridge failed to load, the JSX loader fell through to parse the HTML response of the missing CSS as JSX | Resolved transitively by issues #1 and #2 |

## Per-screen status

After Pass 3:

| # | Screen | URL | Status | Notes |
|---|---|---|---|---|
| Hub | Hub | `/healther/opd/` | ✅ pass | All navigation cards visible; demo seed works |
| Diag | Diagnostic | `/healther/opd/health` | ✅ pass | All checks load; reset/run-tests buttons function |
| 1 | Intake Landing | `/healther/opd/intake?token=…` | ✅ pass | Hindi/EN greeting; "शुरू करें" CTA |
| 2 | Intake Step 1 | `/healther/opd/intake/step/1?token=…` | ✅ pass | Step badge, mic UI, live caption ready |
| 3 | Intake Review | `/healther/opd/intake/review?token=…` | ✅ pass | "What we have" + "What we're missing" sections render |
| 4 | Patient Portal | `/healther/opd/portal?token=…` | ✅ pass | Visit summary, meds, tests, PDF download |
| 5 | Doctor Queue | `/healther/opd/doctor/queue` | ✅ pass | HealtherOPD brand; Dr. Sharma context; EN/हिं toggle |
| 6 | Consult View (3-col) | `/healther/opd/doctor/consult/<id>` | ✅ pass | Hospital context, navigation, patient initials |
| 6′ | Consult View Tablet | `/healther/opd/doctor/consult-tablet/<id>` | ✅ pass | Today's queue header; search; EN/हिं |
| 7 | Prescription Writer | `/healther/opd/doctor/consult/<id>/prescription` | ✅ pass | Renders |
| 8 | Photo Prescription | `/healther/opd/doctor/consult/<id>/paper` | ✅ pass | Renders |
| 9 | Reception Queue | `/healther/opd/reception/queue` | ✅ pass | HealtherOPD brand; staff info; search |
| 10 | Tablet-at-Reception | `/healther/opd/reception/tablet-intake/<id>` | ✅ pass | Renders |

## Console errors

After fixes:
- Zero application errors
- Standard dev-mode notices: React DevTools suggestion, Babel-standalone in-browser warning (expected since we use Babel-standalone for mockup loading)
- CursorBrowser test harness messages (benign)

## Remaining cosmetic notes (non-blocking)

- The floating EN/हिं pill from the bridge appears on screens that don't have their own in-header lang toggle (intake-step-2, intake-review, tablet-step-3). Per the design rule, these screens use `TWEAK_DEFAULTS.lang` driven by a dev panel — not a user-facing toggle. The floating pill is the user-facing fallback and respects body `data-opd-langtoggle="off"` for screens that wire their own (e.g., `summary.jsx`).
- `intake-review.jsx` Hindi-mode shows English patient data with Hindi labels (per the design choice during JSX hoist; documented in `docs/opd/jsx-wiring-report.md`).

## Test coverage

84 / 84 smoke tests passing after all fixes:
- 22 IPD non-regression tests
- 50 OPD smoke tests covering state machine, appointments, intake, consult, prescription, portal, reception, hub, seed-demo, voice-extract, view-adapter, demo-flow
- 11 per-screen reachability tests
- 1 diagnostic snapshot test

## Files modified during QA loop

- `frontend/shared/opd-mockup-bridge.js` — comment-block fix
- `server/index.mjs` — `sendMockup()` injects `<base href>` tag
- `frontend/opd-design-system/{queue,consult-shell,components}.jsx` — brand
- `frontend/opd-design-system/ui_kits/{admin_queue,doctor_consult,patient_intake}/components.jsx` — brand
- `frontend/opd-design-system/prescription/components.jsx` — brand
- `frontend/opd-design-system/Reception OPD Queue.html` — brand
- `frontend/opd-design-system/preview/brand-logo.html` — brand (preview-only)

## Conclusion

All 12 canonical OPD screens load and render correctly. Brand identity is consistent across the application. No console errors. No raw JSON in the UI. The build is in a demonstrable state.

Open `/healther/opd/health` first when reviewing — it's the operator's single-pane view of system status.
