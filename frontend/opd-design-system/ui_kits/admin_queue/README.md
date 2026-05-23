# UI Kit · Admin OPD Queue (desktop)

Front-desk operations view for the day's OPD. Designed for desktop at 1440×900.

## Layout

- **240 px left sidebar** — nav with counts (Today · Schedule · Patients · Reports · Settings), user identity at the bottom.
- **Top toolbar** — today's date headline + summary line, segmented filter (All / Awaiting intake / Ready / In consult / Completed), search by name or MRN, "Walk-in patient" primary CTA.
- **Stats strip** — 8 KPIs in a row: Scheduled, Intake done, In progress, In consult (pulsing dot), Prescribed, Abandoned, Avg wait, Avg consult.
- **Main table** — 12 sample encounters with time, patient (avatar + age + MRN + phone), doctor + dept, chief complaint, intake-completion bar, state badge.
- **Right drawer (360 px)** — click any row to see full detail: chief complaint, doctor, intake %, contact, magic-link status, audit trail, "Resend link" + "Mark arrived" CTAs.

## Files

| File | What's inside |
|---|---|
| `index.html` | Bootstrap + filter/search state + the layout composition |
| `components.jsx` | `Sidebar`, `Toolbar`, `StatsStrip`, `QueueTable`, `DetailDrawer`, plus tokens, icons, the 12-encounter demo data, and `StateBadge` |

## What's deliberately small

This is a kit, not a real ops console — no live updates, no real auth, no print/export flow, no doctor-level grouping. The patterns shown are the ones the design system needs to demonstrate: the state-badge taxonomy, intake completion as a real workflow signal, and a single-row drawer for drilldown.
