# Implementation Plan

## Phase 1: Lab

- Add standalone `agent-lab.html`.
- Add backend lab endpoint.
- Return harness output without Medplum writes.

## Phase 2: Harness Core

- Build transcript, routing, card, evidence, verifier, retry, follow-up, cost, and audit modules.
- Reuse current intake prompt code where safe.
- Provide heuristic fallback so lab works without OpenAI.

## Phase 3: Safety

- Enforce Live-agent do-no-harm constraints in follow-up generation.
- Add tests for no leading symptoms.
- Add multilingual follow-up tests.

## Phase 4: Compare Modes

- Display end-only, agent harness, and agentic-live differences in the lab.
- Log call counts and estimated cost.

## Phase 5: Future Wiring

- Add extraction-mode toggle to Step 1.
- Gate live extraction by mode.
- Let review page display evidence/low-confidence markers in test mode.
