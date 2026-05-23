# Cost Model

Pricing assumptions used for planning:

- GPT-4o-mini: about $0.15 / 1M input tokens and $0.60 / 1M output tokens.
- GPT-4o: about $2.50 / 1M input tokens and $10.00 / 1M output tokens.

These are planning numbers. The 1.7 harness should log actual provider token usage when available.

## Expected Envelopes

| Agentic Live tier | Typical behavior | Estimated cost per patient |
|---|---|---|
| `tier1` | harness + neutral completion prompt safety | $0.06-$0.14 |
| `tier2` | harness + protocol allow-list safety | $0.07-$0.16 |
| `tier3` | harness + model-proposed prompt safety rationale | $0.08-$0.20+ |

## Cost Controls

- Cap follow-up to one prompt per step.
- Retry only weak cards.
- Prefer deterministic evidence linking before LLM verification.
- Track call counts in every harness response.
- Track tier, prompt safety judge, clinical sense, and provenance counts in every audit.
