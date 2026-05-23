# Prompt Strategy

## Translation Policy

Translate only when needed for doctor-facing summaries. Preserve patient verbatim in the original language/script.

## Router

Classifies patient sentences into cards. It should not summarize. Its output is routing metadata only.

## Card Extraction

Focused prompts per card remain the right direction for 1.7. Card prompts enforce different schemas and hard rules:

- Chief complaint: doctor line + patient quote.
- HPI: OPQRST-style structured fields.
- Medicines: no fabricated drug names.
- Allergies: allergy denial is explicit and must not be inferred.

## Evidence

Evidence should be deterministic where possible: source sentence matching before LLM judgment. A fact with no supporting quote is low confidence.

## Verifier

Verifier checks:

- Unsupported claims.
- Contradictions.
- Missing obvious dimensions.
- Low evidence coverage.
- Unsafe invented clinical detail.

## Follow-Up

Follow-up prompts are tier-aware:

- Tier 1: neutral completion only, about an already introduced dimension.
- Tier 2: clinic-approved protocol allow-list only.
- Tier 3: model-proposed prompts only after Prompt Safety Judge approval and rationale.

Hard forbidden prompt style:

- “Do you also have fever?”
- “Could this be arthritis?”
- “Is it infection?”

Allowed prompt style:

- “You mentioned knee pain. If you want, add when it started, how severe it is, or what makes it worse.”

## Prompt Safety Judge

Every proposed follow-up is reviewed before it reaches the patient. The judge blocks unmentioned symptom suggestions, diagnostic implications, urgency/treatment language, open-ended organ-system review, and any protocol/tier violation.

For Tier 2, the judge validates the prompt against a local protocol allow-list. For Tier 3, it must return `allowed` plus a safety rationale before the prompt is shown.
