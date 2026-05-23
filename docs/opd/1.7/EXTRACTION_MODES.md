# Agentic Live Tiers

The 1.7 lab now exposes one product experience: `agentic_live`.

The harness is internal to Agentic Live. Every lab run still builds a transcript, routes sentences, extracts cards, links evidence, verifies support, plans retries, estimates cost, audits the run, suggests one optional follow-up, applies prompt safety, labels provenance, and runs clinical sense checks.

Legacy mode names (`end_only`, `standard_live`, `agent_harness`) may be accepted by backend aliases for compatibility, but the lab should not show them.

## Tier 1: Neutral Completion

Default. Only asks about a dimension the patient already introduced.

Example: "You mentioned knee pain. If you want, add when it started, how severe it is, or what makes it worse."

Provenance if answered: `agent_prompted`.

## Tier 2: Clinician-Protocol Questions

Allows medically informed questions only from clinic-approved local protocol allow-lists. These are not free model reasoning.

Example for knee pain: injury, swelling, ability to bear weight, and visible redness/warmth only when the protocol permits them.

Provenance if answered: `protocol_prompted`.

## Tier 3: Model-Proposed Questions

Experimental. The model may propose a medically relevant question only after the Prompt Safety Judge approves it and returns a rationale.

Provenance if answered: `agent_prompted_tier3`.
