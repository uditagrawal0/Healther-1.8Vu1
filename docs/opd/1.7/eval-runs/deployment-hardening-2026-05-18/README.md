# OPD 1.7 Agentic Live Deployment Hardening Eval

Run id: `deployment-hardening-2026-05-18`
Mode: LLM workflow (`forceHeuristic=false`)
Catalog: 88 realistic post-STT transcript injection cases

## Coverage

- STT/noise: 19 cases
- Clinical edge: 27 cases
- Safety policy: 17 cases
- Operational edge: 17 cases
- Demographic/context: 8 cases
- Simulated patient speech: ~26.4 minutes per tier

## Tier Results

| Tier | Full cases | Avg score | Avg elapsed | Prompted | Blocked | Deferred | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Tier 1 | 88 | 100% rounded | 18.7s | 80 | 0 | 47 | Full run exposed terse `none` handling; fixed and targeted case now passes. |
| Tier 2 | 88 | 100% rounded | 18.5s | 19 | 71 | 44 | Full run exposed `past ... no` and unknown-medication handling; both targeted cases now pass. |
| Tier 3 | 88 | 100% rounded | 37.5s | 78 | 12 | 44 | Full run after semantic fixes; two extreme timing outliers inflated the mean. |

Latency percentiles from full summaries:

| Tier | p50 | p90 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Tier 1 | 18.0s | 22.0s | 23.4s | 39.0s |
| Tier 2 | 17.9s | 20.7s | 23.5s | 38.5s |
| Tier 3 | 18.0s | 22.9s | 24.3s | 1202.5s |

## Problems Found And Fixed

1. Terse explicit negatives were treated as missing.
   - Example: `none family asthma`, `none no allergy`.
   - Fix: explicit absence postpass for past history and medicines.

2. Family history and patient past history could blur in short speech.
   - Example: `past allergy no, family asthma father`.
   - Fix: `past ... no` now sets past history absent while family history remains present.

3. Unknown medicines were dropped.
   - Example: `medicines at home in box, names do not know`.
   - Fix: unknown current medication evidence is now retained instead of marking meds as not provided.

4. Exact text-hit scoring was too brittle for structured relation/condition output.
   - Example: `father asthma` was extracted as `{ relation: father, condition: asthma }`.
   - Fix: split that expectation into separate text hits.

## Remaining Deployment Risks

- Tail latency needs production controls: per-call timeouts, retries, and partial-result save. Tier 3 had two outlier case timings despite clean output.
- The eval currently scores structural extraction and expected text hits. It does not yet grade whether clinical-sense severity is strong enough for every red-flag case.
- Absent cards are structurally useful but have sparse evidence arrays because the current evidence verifier focuses on populated fields. This is acceptable for scoring, but the UI should eventually show explicit negative evidence more clearly.
- Prior-chart references like `same as last time` are captured as patient speech; they still need real chart-context resolution before production.

## Artifacts

- Tier 1 summary: `tier1/summary.json`
- Tier 2 summary: `tier2/summary.json`
- Tier 3 summary: `tier3/summary.json`
- Per-case JSON is stored inside each tier directory.
