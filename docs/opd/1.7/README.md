# OPD 1.7 Agentic Live

OPD 1.7 is an intake-only experiment track for building Agentic Live around patient speech extraction. It starts from the 1.6 OPD integration baseline and avoids rewiring the main patient UX until the lab output is good enough to trust.

## Read This First

- Current handoff: `docs/opd/1.7/AGENTIC_LIVE_HANDOFF.md`
- Full HTML handoff: `docs/opd/1.7/agentic-live-handoff.html`
- Live lab: `docs/opd/1.7/agent-lab.html`
- Deployment hardening report: `docs/opd/1.7/eval-runs/deployment-hardening-2026-05-18/README.md`

## Scope

- Intake transcript only.
- Standalone lab UX at `docs/opd/1.7/agent-lab.html`.
- Backend harness modules under `server/opd/agent-harness/`.
- No diagnosis, triage, treatment advice, or doctor replacement.

## Concepts

- **Agentic Live**: the parent lab experience. It captures step-by-step speech, proposes optional tier-controlled follow-ups only when useful, and shows extraction quality outputs.
- **Agent Harness**: the internal quality engine. It turns transcript into evidence-backed, verified, Medplum-ready intake sections.
- **Provenance**: separates organic patient speech from Tier 1, Tier 2, or Tier 3 prompted answers.

## Tiers

- `tier1`: neutral completion about dimensions the patient already introduced.
- `tier2`: clinician-protocol questions from local allow-lists.
- `tier3`: model-proposed questions gated by Prompt Safety Judge.

## First Build

The first build is deliberately simple:

1. Walk through five compressed questions designed for a 2-3 minute intake.
2. Use Deepgram STT or typing on each question; Step 1 combines personal details and the main problem.
3. Let context accumulate as the patient moves through the questions.
4. Run lightweight follow-up checks after steps; the planner skips questions already covered by upcoming fixed questions.
5. Optionally paste a prompted answer to test provenance.
6. Run full Agentic Live and inspect structured output, evidence verifier, prompt safety, clinical sense, provenance, and cost estimate.

Only after this is clinically useful should it be wired back into the current OPD intake mockups.

## Mock STT Eval

The lab includes a **Mock STT Transcript Eval** panel. It injects realistic post-STT Hindi, English, and Hinglish transcripts into the harness without testing Deepgram itself.

- Fixture catalog: `GET /api/v1/opd/agent-harness/eval-cases`
- Eval runner: `POST /api/v1/opd/agent-harness/eval`
- Report: `docs/opd/1.7/AGENTIC_LIVE_EVAL_REPORT.md`

## Deployment Hardening Eval

The lab also includes a broader hardening pack for deployment readiness.

- Fixture catalog: `GET /api/v1/opd/agent-harness/hardening-cases`
- Eval runner: `POST /api/v1/opd/agent-harness/hardening-eval`
- Persistent runner: `node scripts/opd-hardening-eval-runner.mjs --tier=tier1 --run-id=<run-id>`
- Report: `docs/opd/1.7/eval-runs/deployment-hardening-2026-05-18/README.md`

Current pack size: 88 realistic post-STT cases covering STT/noise, clinical edge cases, safety policy, operational edge cases, and demographic/context variation.
