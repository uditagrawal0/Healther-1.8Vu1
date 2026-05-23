# LLM Eval Final Run: 2026-05-18

This run used `forceHeuristic=false` and the step-aware extraction fixes: structured intake-step transcript, model post-passes for Q3/Q4 critical cards, multi-card routing guidance, and transcript-level duration contradiction checks.

## Extraction Eval

| Tier | Cases | Avg score | Avg case time | Missing required cards | Issues |
| --- | ---: | ---: | ---: | ---: | ---: |
| tier1 | 21 | 100% | 21.7s | 0 | 0 |
| tier2 | 21 | 100% | 19.8s | 0 | 0 |
| tier3 | 21 | 100% | 19.8s | 0 | 0 |

Card status after final fixes:

### tier1

| Card | Present | Absent | Not provided |
| --- | ---: | ---: | ---: |
| personal_information | 21 | 0 | 0 |
| chief_complaint | 21 | 0 | 0 |
| history_present_illness | 21 | 0 | 0 |
| allergies | 5 | 16 | 0 |
| past_conditions | 21 | 0 | 0 |
| current_medications | 21 | 0 | 0 |
| family_history | 21 | 0 | 0 |
| lifestyle | 21 | 0 | 0 |

### tier2

| Card | Present | Absent | Not provided |
| --- | ---: | ---: | ---: |
| personal_information | 21 | 0 | 0 |
| chief_complaint | 21 | 0 | 0 |
| history_present_illness | 21 | 0 | 0 |
| allergies | 5 | 16 | 0 |
| past_conditions | 21 | 0 | 0 |
| current_medications | 21 | 0 | 0 |
| family_history | 21 | 0 | 0 |
| lifestyle | 21 | 0 | 0 |

### tier3

| Card | Present | Absent | Not provided |
| --- | ---: | ---: | ---: |
| personal_information | 21 | 0 | 0 |
| chief_complaint | 21 | 0 | 0 |
| history_present_illness | 21 | 0 | 0 |
| allergies | 6 | 15 | 0 |
| past_conditions | 21 | 0 | 0 |
| current_medications | 21 | 0 | 0 |
| family_history | 21 | 0 | 0 |
| lifestyle | 21 | 0 | 0 |

## 120-Instance Tier Question Bank

| Tier | Instances | Estimated total patient time | Avg per response |
| --- | ---: | ---: | ---: |
| tier1 | 40 | 11.9 min | 17.8s |
| tier2 | 40 | 11.3 min | 16.9s |
| tier3 | 40 | 11.8 min | 17.7s |
| all tiers | 120 | 34.9 min | 17.4s |

Timing assumes reading the question, speaking the answer, and a 5-second buffer for thinking/turn-taking. This is patient interaction time, not LLM processing time.

## Interpretation

- The original LLM issues were extraction orchestration problems, not core model inability.
- Step-aware input plus dedicated Q3/Q4 post-passes removed family-history, allergy, medication, chief complaint, and HPI card misses in the final run.
- Duration contradiction detection now uses original transcript duration mentions, so `kal se` plus `three weeks` style conflicts are caught.
- Tier 2/3 policy behavior should still be labeled separately from extraction. A blocked Tier 2 follow-up is not an extraction block.
- Latency increased from ~15.6s/case to ~19-22s/case because the quality fix adds model post-passes.

