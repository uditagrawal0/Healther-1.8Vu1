# OPD 1.7 Agentic Live Mock STT Eval Report

## Purpose

This eval does not test Deepgram. It injects realistic post-STT text into the Agentic Live harness so we can measure what the current agent pipeline does with clean, garbled, Hindi, English, and Hinglish intake transcripts.

The eval runs each case through Tier 1, Tier 2, and Tier 3, then records follow-up behavior, safety decisions, extraction coverage, evidence/verifier state, clinical sense checks, provenance counts, estimated cost, and runtime.

## Execution Plan

1. Build patient-style transcript fixtures for the five fixed intake questions.
2. Include STT-like issues: filler, repeated words, mixed scripts, spoken numbers, medicine spelling drift, dropped punctuation, and contradiction.
3. Replay each case step by step through the follow-up planner.
4. Preserve `askedDimensions` so prompts are not repeated after asking or skipping.
5. Run the final accumulated transcript through `runAgentHarnessLab`.
6. Score expected card coverage, expected evidence text hits, deferral behavior, safety blocking, and clinical issues.
7. Show the results in the Agentic Live lab dashboard.

## Current Fixture Coverage

- Hindi knee pain with garbled STT.
- Hinglish BP follow-up with medicines and allergy.
- English cough/fever with dictation errors.
- Mixed abdominal pain with duration contradiction.
- Hindi elder patient with edema/breathlessness and long medicine list.
- Clean English baseline.
- Hindi caregiver reporting child fever/cough.
- English low back pain with spoken-number age/phone.
- Hinglish urinary burning/frequency.
- Hindi skin rash after food exposure.
- English asthma/wheeze with inhaler.
- Hinglish headache/migraine.
- Hindi menstrual cramps/anemia.
- English diabetes follow-up with foot tingling.
- Hinglish ankle injury/swelling.
- Hindi thyroid follow-up/fatigue.
- English anxiety/sleep/palpitations.
- Hindi ear pain/discharge.
- English acidity with medicine allergy.
- Hinglish post-surgery follow-up.
- Hindi dental pain with self-medication.

## Latest Deterministic Run

Command:

```bash
node --input-type=module -e "import { runAgentHarnessEval } from './server/opd/agent-harness/eval-runner.mjs'; console.log(await runAgentHarnessEval({ forceHeuristic: true }))"
```

Summary from the current heuristic-mode run:

| Metric | Result |
| --- | --- |
| Cases | 21 |
| Tier-runs | 63 |
| Total runtime | ~15-16 ms locally |
| Average score | 75% |
| Tier 1 average | 75% |
| Tier 2 average | 75% |
| Tier 3 average | 75% |
| Clean baseline score | 86% average |
| High-garble score | 69% average |

## Prioritized Findings

| Finding | Seen in tier-runs | Likely cause | Rectification |
| --- | ---: | --- | --- |
| Allergy status is not reliably captured. | 63 | Allergy negatives/reactions are often embedded inside medicine sentences and the fallback router chooses one card per sentence. | Split compound sentences and add explicit allergy-negative/reaction detection before card routing. |
| Chief complaint and HPI are not consistently separated. | 57 | The heuristic router has narrow symptom vocabulary and single-card sentence assignment. | Add multi-card routing and broader Hindi/Hinglish symptom lexicons; production should use LLM routing/extraction. |
| Personal details are incomplete. | 21 | Spoken numbers and terse forms like "Name Rohan" are weak. | Add transcript refinement for spoken-number normalization and more name/age/phone patterns. |
| Medication facts are incomplete. | 15 | Brand names, spoken doses, and medicine/allergy mixed sentences are brittle. | Normalize common drug/dose speech patterns and route medicine/allergy facts independently. |
| Lifestyle is missed in noisy Hindi/Hinglish. | 9 | Cues such as retired, night shift, dietary habits, sleep broken are under-covered. | Expand lifestyle cues and add a lifestyle post-pass over the transcript. |
| Duration contradictions are missed in some forms. | 3 | Clinical-sense only matches a small set of duration formats. | Normalize dates/durations and compare all duration mentions after refinement. |

## What Works

- Step-aware follow-up deferral works: Tier 1 defers pain details from question 1 to question 2 instead of interrupting the patient.
- Prompt repetition control works: already asked/skipped dimensions are tracked across the step replay.
- Tier 2 safety gating works: non-protocol symptom expansion is blocked when the transcript does not match the approved protocol.
- Tier 3 is more permissive but still blocked by the Prompt Safety Judge when proposed prompts are not justified.
- Provenance, cost, verifier, and clinical sense metrics are produced for every tier-run.
- Clean English and medium-garble common OPD cases are partially extractable in heuristic mode without model calls.
- The dashboard now exposes each five-question replay, so it is visible exactly what the patient "said", what was captured, what was missed, why it likely failed, and how to fix it.

## Current Weaknesses

- The heuristic router misses several noisy Hindi/Hinglish sections when cues are not in its narrow vocabulary.
- Spoken numbers are not normalized reliably. Example: "forty two" does not become `42`; spoken phone numbers are not parsed.
- Medicines with spoken or brand-like dose phrasing are weak. Example: "ecosprin seventy five" and "atorva 20" are not reliably preserved as medication evidence.
- Allergy negatives can be lost when medicine and allergy facts occur in the same sentence because the heuristic router assigns one card per sentence.
- Abdominal pain is treated as generic pain; body-site extraction depends on the model extractor or a refinement layer.
- Duration contradictions are detected only when duration forms match the current simple patterns.

## Dashboard

Open:

```text
http://localhost:8787/docs/opd/1.7/agent-lab.html
```

Use **Mock STT Transcript Eval** to run the fixture suite. By default it uses deterministic heuristic mode. Turning that off sends the same transcripts through configured model extraction.

## Next Improvements

- Add a text refinement layer before routing: normalize spoken numbers, common medicine dose phrasing, Hindi/Hinglish symptom spellings, and sentence boundaries.
- Allow multi-card routing for one sentence so "medicine + no allergy" can populate both cards.
- Expand Hindi/Hinglish cue dictionaries for lifestyle, allergy negatives, family history, and non-knee chief complaints.
- Add expected-output gold labels once the desired chart shape is finalized.
- Run the same eval with `forceHeuristic: false` to compare production LLM extraction against heuristic fallback.
