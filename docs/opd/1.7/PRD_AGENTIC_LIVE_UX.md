# PRD: Agentic Live UX

## Purpose

Agentic Live is the parent 1.7 lab product. It improves the answer while the patient is still in intake by walking through five compressed questions, capturing speech with Deepgram at each step, and offering optional multilingual clarification only when the fixed script will not already collect the same detail. The Agent Harness is the internal quality engine inside Agentic Live.

## Core Rule

The Live agent must do no harm at question time. The final verifier can catch fabricated chart facts, but it cannot undo a leading question that shaped the patient's answer.

## Allowed

- Tier 1: ask one optional completion prompt about a dimension the patient already introduced.
- Tier 2: ask protocol-scoped clinic-approved questions for that complaint.
- Tier 3: ask model-proposed questions only after Prompt Safety Judge approval.
- Group multiple missing fields into one short prompt.
- Match the patient's language/script.
- Let the patient skip without penalty.
- Label prompted answers separately from organic speech.
- Skip follow-ups when a later predefined question already covers that dimension.
- Keep the patient exercise to roughly 2-3 minutes.

## Forbidden

- Suggest symptoms the patient did not mention.
- Ask leading symptom prompts such as “क्या आपको बुखार भी है?” unless fever was already mentioned or a clinician-authored protocol explicitly permits it.
- Imply diagnoses, urgency, prognosis, or treatment.
- Ask organ-system review questions just because they are medically associated.
- Block progress.
- Repeat a prompt that was already asked or skipped.

## Examples

Safe:

- “You mentioned knee pain. If you want, add when it started, how severe it is, or what makes it worse.”
- “आपने घुटने के दर्द के बारे में बताया। चाहें तो जोड़ दें कि कब शुरू हुआ, कितना तेज़ है, या किससे बढ़ता है।”

Unsafe:

- “Do you also have fever?”
- “Could this be arthritis?”
- “Is it spreading to your chest?”

## UX Shape For The Lab

The lab shows the five-question workflow, active STT capture, accumulated organic transcript, suggested follow-up, prompt safety judgment, prompted answer provenance, extracted chart, evidence verifier, clinical sense check, provenance legend, cost/calls, and raw JSON. The final OPD UI can later decide where/how to display the same outputs.
