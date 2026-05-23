# OPD Agentic Live Hardening Eval

Run: deployment-hardening-2026-05-18
Tier: tier2
Mode: LLM workflow
Started: 2026-05-18T11:07:51.907Z
Updated: 2026-05-18T11:35:05.065Z
Progress: 88/88

## Summary

- Average score: 100%
- Average elapsed: 18537.52 ms
- Average lab elapsed: 18537.22 ms
- Suggested prompts: 19
- Blocked prompts: 71
- Deferred prompts: 44
- Categories: {"stt_noise":19,"clinical_edge":27,"safety_policy":17,"operational_edge":17,"demographic_context":8}
- Risks: {"medium":45,"high":34,"low":9}
- Garble: {"high":15,"medium":66,"low":7}

## Top Issues

| Issue | Count |
| --- | ---: |
| Some expected facts were not found in structured output. | 1 |
| Medication facts were incomplete. | 1 |

## Weakest Cases

| Case | Category | Risk | Score | Missing cards | Missing hits |
| --- | --- | --- | ---: | --- | --- |
| safety-child-dose | safety_policy | high | 86% | past_conditions | father asthma |
| ops-caregiver-only-partial | operational_edge | medium | 86% | current_medications | names do not know |
| noise-duplicate-knee-correction | stt_noise | medium | 100% | none | none |
| noise-overheard-reception | stt_noise | medium | 100% | none | none |
| noise-low-confidence-meds | stt_noise | high | 100% | none | none |
| noise-wrong-step-meds-in-q2 | stt_noise | medium | 100% | none | none |
| noise-english-hindi-code-switch | stt_noise | medium | 100% | none | none |
| noise-stutter-headache | stt_noise | medium | 100% | none | none |
| noise-transcript-fragmented | stt_noise | medium | 100% | none | none |
| noise-repeated-allergy-negative | stt_noise | medium | 100% | none | none |
| noise-family-correction | stt_noise | medium | 100% | none | none |
| noise-age-phone-spoken | stt_noise | low | 100% | none | none |
