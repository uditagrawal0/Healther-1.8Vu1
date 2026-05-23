# LLM Eval Run: 2026-05-17

All runs used `forceHeuristic=false` through the local OPD Agentic Live server. Results are saved case-by-case under each tier directory.

| Tier | Cases | Avg score | Avg elapsed | Main issues |
| --- | ---: | ---: | ---: | --- |
| tier1 | 21 | 92% | 16s | Allergy status was not always captured. (5); Chief complaint or problem details were not consistently separated. (2); Medication facts were incomplete. (2); Duration contradiction was not detected despite contradictory transcript text. (1) |
| tier2 | 21 | 92% | 16s | Allergy status was not always captured. (10); Chief complaint or problem details were not consistently separated. (2); Duration contradiction was not detected despite contradictory transcript text. (1); Medication facts were incomplete. (1) |
| tier3 | 21 | 92% | 13s | Allergy status was not always captured. (7); Chief complaint or problem details were not consistently separated. (2); Duration contradiction was not detected despite contradictory transcript text. (1); Medication facts were incomplete. (1) |

## Cross-Tier Findings

- LLM extraction is much stronger than heuristic fallback: all tiers average 92%.
- Tier differences mostly affect follow-up policy, not extraction quality.
- The repeated extraction misses are allergy status, family history, a few medication cards, and the diabetes/foot-tingling chief complaint.
- Allergy misses are concentrated in short negatives or low-salience Q4 clauses, not in explicit allergy stories.
- Family history is present in the transcript more often than it is emitted as a structured card, so Q3 needs a dedicated extraction requirement.
- The diabetes/foot-tingling case is the most stable cross-tier failure: chief complaint, family history, and allergy status are missed in every tier.
- Mixed abdominal pain still does not trigger the expected duration-conflict clinical sense finding, so duration normalization/comparison needs a separate pass.

## Recommended Fixes

1. Pass the five intake steps as structured input to the LLM instead of only a combined transcript.
2. Add dedicated Q3 extraction for past history and family history.
3. Add dedicated Q4 extraction for medicines and allergies, requiring allergy `present`, `absent`, or `unknown`.
4. Allow multi-card evidence from one answer or sentence.
5. Add a post-pass for duration contradiction detection.
6. Rename dashboard labels so Tier 2 safety blocks are clearly follow-up-policy blocks, not extraction blocks.

