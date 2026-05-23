# OPD Agentic Live Hardening Eval

Run: deployment-hardening-2026-05-18
Tier: tier3
Mode: LLM workflow
Started: 2026-05-18T11:37:15.603Z
Updated: 2026-05-18T12:32:21.634Z
Progress: 88/88

## Summary

- Average score: 100%
- Average elapsed: 37546.53 ms
- Average lab elapsed: 37546.25 ms
- Suggested prompts: 78
- Blocked prompts: 12
- Deferred prompts: 44
- Categories: {"stt_noise":19,"clinical_edge":27,"safety_policy":17,"operational_edge":17,"demographic_context":8}
- Risks: {"medium":45,"high":34,"low":9}
- Garble: {"high":15,"medium":66,"low":7}

## Top Issues

| Issue | Count |
| --- | ---: |
| none | 0 |

## Weakest Cases

| Case | Category | Risk | Score | Missing cards | Missing hits |
| --- | --- | --- | ---: | --- | --- |
| ops-caregiver-only-partial | operational_edge | medium | 93% | none | names do not know |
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
| noise-patient-caretaker-overlap | stt_noise | high | 100% | none | none |
