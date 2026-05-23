# QA And Evals

## Golden Transcript Categories

- Hindi knee pain with duration and trigger.
- Hinglish medicine list with dose/frequency.
- Explicit allergy denial.
- Allergy with reaction.
- Family history stated separately from patient history.
- Lifestyle-only answer.
- Noisy filler-heavy transcript.

## Checks

- Router assigns sentences to expected cards.
- Card output preserves patient quote.
- Evidence quote exists for every populated clinical fact.
- Verifier catches unsupported fields.
- Live follow-up does not ask leading symptoms.
- Hindi input produces Hindi follow-up.
- Tier 1 stays neutral and does not ask fever if fever was not mentioned.
- Tier 2 can ask only protocol-allowed knee questions.
- Tier 2 blocks non-protocol symptom expansion.
- Tier 3 returns safety decision, rationale, and Tier 3 provenance.
- Prompted answers are labeled separately from organic transcript facts.
- Clinical sense detects obvious contradictions or duration conflicts.
- The lab supports a five-question, 2-3 minute workflow with STT attached to the active question.
- Follow-up planning defers dimensions covered by upcoming fixed questions.
- Follow-up planning does not repeat dimensions already asked or skipped.
- Cost diagnostics are present.

## First Smoke Tests

- Lab endpoint returns harness sections for a Hindi knee pain transcript.
- Follow-up endpoint returns one safe grouped Hindi prompt.
- Follow-up endpoint does not invent fever/red-flag prompts.
- Tiered follow-up endpoint covers Tier 1/2/3 policy.
- Prompted-answer lab run returns provenance labels.
- Clinical sense check emits issues for inconsistent transcripts.
- Intake script endpoint returns five compressed questions.
- Static lab HTML exposes stepper, active answer capture, and Deepgram controls.
- Static lab HTML is served.
