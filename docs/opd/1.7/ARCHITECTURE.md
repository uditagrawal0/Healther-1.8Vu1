# Architecture

```mermaid
flowchart TD
  Transcript["Patient transcript"] --> Split["Step-aware transcript builder"]
  Split --> Router["Router agent"]
  Router --> Cards["Card extraction agents"]
  Cards --> Evidence["Evidence linker"]
  Evidence --> Verifier["Verifier agent"]
  Verifier --> RetryDecision{"Weak card?"}
  RetryDecision -->|"yes"| Retry["Targeted retry"]
  Retry --> Evidence
  RetryDecision -->|"no"| Final["Final sections"]
  Transcript --> Followup["Agentic Live follow-up agent"]
  Final --> Review["Lab / Review output"]
  Review --> Later["Future Medplum write"]
```

## Modules

- `transcript.mjs`: normalize text and preserve step boundaries.
- `router.mjs`: classify sentences into OPD cards.
- `cards.mjs`: create card-shaped payloads.
- `evidence.mjs`: attach source quotes to card payloads.
- `verifier.mjs`: find unsupported, low-confidence, or missing information.
- `retry.mjs`: prepare targeted retry recommendations.
- `followups.mjs`: generate safe optional patient prompts.
- `cost.mjs`: estimate calls/tokens/cost.
- `audit.mjs`: summarize mode, version, calls, warnings, and decisions.
- `index.mjs`: orchestrate the lab run.

## First Integration

The first 1.7 integration is `/api/v1/opd/agent-harness/lab`. It accepts a transcript and returns the complete harness report. It does not write clinical data to Medplum.
