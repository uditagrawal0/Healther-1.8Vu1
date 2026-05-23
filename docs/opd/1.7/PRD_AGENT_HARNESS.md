# PRD: OPD 1.7 Agent Harness

## Problem

The current OPD intake pipeline can extract useful structured information, but it needs a stronger quality layer before its output can become a dependable clinical artifact. We need evidence, verification, retry logic, and diagnostics around extraction.

## Goal

Create the internal Agent Harness quality engine used by the Agentic Live lab. It produces doctor-ready sections from patient transcripts with evidence, auditability, provenance, prompt safety, and clinical sense checks.

## Non-Goals

- No diagnosis.
- No treatment advice.
- No emergency triage.
- No replacement for doctor consultation.
- No rewiring of the existing patient intake UX in the first lab build.

## Requirements

1. Accept Hindi, English, or Hinglish transcript.
2. Preserve patient verbatim.
3. Produce structured sections:
   - personal information
   - chief complaint
   - history of present illness
   - allergies
   - past conditions
   - current medications
   - family history
   - lifestyle
   - additional information
4. Attach evidence quotes to extracted facts.
5. Verify support against transcript.
6. Mark unsupported or low-evidence facts.
7. Suggest targeted retries for weak cards.
8. Estimate call count and cost per run.
9. Return a payload that can later be mapped into `Composition.section[*]._payload`.
10. Preserve provenance for organic versus prompted answers.
11. Run clinical sense checks after evidence verification.

## Success Metrics

- Every populated clinical card has at least one evidence quote.
- No invented medications or allergies in test transcripts.
- Unsupported facts are visible in verifier output.
- Follow-up suggestions follow Tier 1/2/3 policy and remain non-leading.
- The lab page makes the selected tier, safety decision, and provenance obvious.
