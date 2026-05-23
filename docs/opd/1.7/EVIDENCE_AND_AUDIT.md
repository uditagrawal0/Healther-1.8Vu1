# Evidence And Audit

## Evidence Object

Each extracted fact should eventually support:

```json
{
  "field": "duration",
  "value": "5 days",
  "quote": "पिछले पाँच दिनों से है",
  "step": 2,
  "confidence": 0.86,
  "provenance": "organic"
}
```

## Provenance Labels

- `organic`: patient said it before any AI/clinic prompt.
- `agent_prompted`: patient answered a Tier 1 AI prompt.
- `protocol_prompted`: patient answered a Tier 2 protocol prompt.
- `agent_prompted_tier3`: patient answered a Tier 3 model-proposed prompt.
- `clinician_prompted`: future doctor/reception prompted input.
- `inferred`: AI inferred from multiple supported statements.
- `unsupported`: weak or missing evidence.

## Audit Object

The harness should record:

- harness version
- extraction mode
- selected tier
- model/call count
- estimated cost
- verifier warnings
- retry recommendations
- prompt safety decision
- clinical sense issues
- provenance counts
- unsupported facts dropped or marked
- follow-up suggestion shown, if any

## First Lab Behavior

The first lab returns evidence and audit in JSON. It does not write them to Medplum yet.

## Future Medplum Mapping

Evidence can live under `Composition.section[n]._payload._evidence` or a Healther extension. Audit summaries should be written as `AuditEvent` resources.
