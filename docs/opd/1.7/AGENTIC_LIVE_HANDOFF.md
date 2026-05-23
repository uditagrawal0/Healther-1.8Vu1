# OPD 1.7 Agentic Live Handoff

This document explains what the Agentic Live lab is, what we built, what problems we discovered, what we fixed, and what is still open before deployment.

## Current Product Shape

Agentic Live is the patient-facing OPD intake experience.

The Agent Harness is the internal quality engine inside Agentic Live. It takes patient transcript text, extracts chart sections, attaches evidence, labels provenance, checks safety, and reports quality/cost metrics.

The current lab is intentionally standalone:

- Lab UI: `docs/opd/1.7/agent-lab.html`
- Backend: `server/opd/agent-harness/`
- Smoke tests: `tests/opd-smoke/20-agent-harness.test.mjs`
- Persistent eval scripts: `scripts/opd-agentic-eval-runner.mjs`, `scripts/opd-hardening-eval-runner.mjs`

It does not write to Medplum and it does not replace the doctor. It prepares a structured intake chart from patient speech.

## Intake Structure

The patient intake is compressed into five questions for a 2-3 minute flow:

1. Personal information and main problem
2. Problem details
3. Past history and family history
4. Medicines and allergies
5. Lifestyle and anything else

Deepgram STT is treated as an upstream input layer. The harness tests inject realistic post-STT transcript text; they do not test Deepgram itself.

## Tier Structure

The lab supports three prompt tiers:

- Tier 1: neutral completion only.
- Tier 2: clinic/protocol-approved questions only.
- Tier 3: model-proposed questions gated by Prompt Safety Judge.

Important behavior:

- The system does not ask an AI follow-up after every step.
- It checks whether a useful gap exists.
- It skips gaps that upcoming fixed questions will cover.
- It avoids repeating dimensions already asked or skipped.
- Prompted answers are labeled separately from organic patient speech.

## Backend Structure

Core files:

- `modes.mjs`: public mode is `agentic_live`; tier constants live here.
- `intake-script.mjs`: the five fixed intake steps and covered dimensions.
- `followups.mjs`: tier-aware follow-up planner.
- `prompt-safety.mjs`: blocks diagnosis, treatment, urgency language, and unsafe expansion.
- `transcript.mjs`: builds transcript bundles from step answers.
- `router.mjs`: routes transcript sentences into chart cards.
- `cards.mjs`: extracts sections and runs critical card postpasses.
- `evidence.mjs`: attaches transcript evidence to extracted fields.
- `provenance.mjs`: labels organic vs prompted facts.
- `verifier.mjs`: checks evidence support and missing cards.
- `clinical-sense.mjs`: first-pass contradiction and evidence-gap checks.
- `cost.mjs`: estimates model calls and cost.
- `eval-cases.mjs`: 21-case baseline mock STT suite.
- `hardening-cases.mjs`: 88-case deployment hardening suite.
- `eval-runner.mjs` and `hardening-runner.mjs`: API-backed eval runners.
- `routes.mjs`: lab, follow-up, intake script, eval, and hardening endpoints.

## Frontend Structure

`docs/opd/1.7/agent-lab.html` contains:

- Five-question stepper
- Active answer field per step
- Deepgram append-to-active-question behavior
- Combined organic transcript
- Tier selector
- Heuristic toggle for lab fallback
- Follow-up suggestion panel
- Prompt safety panel
- Prompted-answer provenance panel
- Extracted chart sections
- Evidence verifier
- Clinical sense check
- Cost/calls
- Raw JSON
- Mock STT eval panel
- Deployment hardening eval panel

## Eval Structure

There are now three eval layers.

1. Smoke tests
   - File: `tests/opd-smoke/20-agent-harness.test.mjs`
   - Purpose: fast route/module regression tests.

2. Baseline transcript eval
   - Catalog: `server/opd/agent-harness/eval-cases.mjs`
   - Count: 21 realistic Hindi/English/Hinglish cases.
   - UI/API: Mock STT Transcript Eval panel.

3. Deployment hardening eval
   - Catalog: `server/opd/agent-harness/hardening-cases.mjs`
   - Count: 88 cases.
   - Coverage:
     - 19 STT/noise
     - 27 clinical edge
     - 17 safety policy
     - 17 operational edge
     - 8 demographic/context
   - Report: `docs/opd/1.7/eval-runs/deployment-hardening-2026-05-18/README.md`

## Problems We Initially Had

The early LLM evals showed several real issues:

- Family history was sometimes captured weakly or not surfaced clearly.
- Allergy negatives were embedded inside medicine sentences and could be missed.
- Medication, allergy, and lifestyle facts in the same answer could be split poorly.
- Some non-knee symptoms and Hinglish complaints were brittle in heuristic fallback.
- Duration conflicts needed stronger clinical-sense checks.
- Step context was not always being used strongly enough.
- Single-card routing was too limited for compound patient sentences.
- Terse patient answers such as `none` were easy to confuse with missing information.

## What We Fixed

Major fixes already implemented:

- Step-aware transcript bundles are passed into extraction.
- Router/extractor prompts now see question/answer context.
- Multi-card routing is supported.
- Critical chart cards get LLM postpasses.
- Q3 and Q4 extraction is stronger for past history, family history, medicines, and allergies.
- Allergy status now supports present, absent, and not provided.
- Prompted answers are marked by provenance tier.
- Duration contradiction detection checks original transcript text.
- The hardening dashboard and persistent hardening runner were added.
- Explicit negative postpass handles terse negatives:
  - `none family asthma`
  - `none no allergy`
  - `past ... no`
- Unknown medicine evidence is preserved:
  - `medicines at home in box, names do not know`

## What The Hardening Eval Showed

Full LLM hardening runs were completed tier by tier.

| Tier | Cases | Avg Score | Avg Time | Prompted | Blocked | Deferred |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tier 1 | 88 | 100% rounded | 18.7s | 80 | 0 | 47 |
| Tier 2 | 88 | 100% rounded | 18.5s | 19 | 71 | 44 |
| Tier 3 | 88 | 100% rounded | 37.5s | 78 | 12 | 44 |

The rounded scores are strong, but the detailed insight matters more:

- Realistic Hinglish and garbled STT text is not the main blocker anymore.
- The five-question intake structure is enough for broad chart prep.
- Tier 2 behaves conservatively as designed; many non-protocol follow-ups are blocked.
- Tier 3 can ask more but needs careful timeout/retry controls.
- Operational semantics matter as much as clinical breadth:
  - `none`
  - `doctor knows`
  - `same as last time`
  - unknown medicine names
  - caregiver speech
  - corrected identity

## What Is Still Not Solved

Open deployment risks:

- Tail latency: Tier 3 had extreme outliers despite clean output. Production needs per-call timeouts, retries, and partial-result save.
- Clinical-sense severity is still shallow. The eval checks extraction and evidence more than red-flag severity classification.
- Explicit negative evidence display is weak. Absent cards are structurally correct, but the UI should show the supporting negative quote more clearly.
- Prior-chart references are not resolved. `same as last time` and `doctor knows` require chart context.
- The heuristic fallback is not production-quality. It is useful for lab/tests only; production extraction should remain LLM-based.
- Prompt/cost optimization is still needed. Current extraction can make many model calls per full run.

## Current Interpretation

The big shift from the evals is this:

The LLM workflow can handle realistic OPD intake much better than the heuristic fallback. The difficult parts are no longer basic Hinglish extraction. The hard parts are deployment concerns: latency, provenance clarity, negative evidence, prior-chart resolution, and safety/clinical escalation policy.

Agentic Live is now a plausible chart-prep intake lab. It is not yet a production triage or care-advice system.

## Recommended Next Work

1. Add production timeout/retry/partial-result behavior around model calls.
2. Improve evidence rendering for absent/unknown statuses.
3. Add clinical-sense severity evals for red-flag cases.
4. Add prior-chart context handling for `same as last time` and `doctor knows`.
5. Add model-call optimization so the 5-step intake feels fast enough in real OPD flow.
6. Keep expanding hardening cases from real deployment transcripts.
