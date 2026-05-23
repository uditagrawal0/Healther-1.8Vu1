# OPD Intake UX Flow

## Goal
The patient intake flow should support two ways to share information:

- Guided flow: five focused steps, one screen at a time.
- Single recording flow: one voice prompt that lets the patient speak everything at once, then review.

Both paths must save progress, support Hindi and English UI, allow re-recording or adding more voice input, and end at the intake review page.

## Guided Five-Step Flow
Step 1 is personal information, not the chief complaint. The guided steps should be:

1. Personal information
   - Name
   - Age
   - Sex/gender
   - Phone/contact
   - Address or locality
   - Any basic identifier reception or the doctor needs

2. Main problem / chief complaint
   - What problem brought the patient in today
   - The patient’s own words should be preserved

3. Problem details
   - When it started
   - Where it is
   - What it feels like
   - What makes it better or worse
   - Severity, including pain scale only when clinically relevant

4. Health background
   - Allergies
   - Past medical conditions
   - Current medicines
   - Family history

5. Lifestyle and anything else
   - Smoking, alcohol, exercise, diet, sleep, work/activity context
   - Anything else the doctor should know

## Single Recording Flow
The first intake step should offer a clear option to record everything at once.

The all-in-one prompt should tell the patient they can say:

- Their personal details.
- Their main problem.
- When it started and how it feels.
- Allergies, old illnesses, current medicines, and family history.
- Lifestyle details and anything else they want the doctor to know.

After recording, the patient should be able to:

- Listen from `0:00` to the actual recording duration.
- Speak again to add more.
- Edit the AI-written summary.
- Continue to the review page.

## Navigation
Back button behavior:

- Step 1 goes back to the intake landing page.
- Steps 2-5 go back to the previous intake step.
- Review goes back to Step 5.
- If recording is active, stop or cleanly discard the active session before leaving.

Continue behavior:

- Steps 1-4 save the current answer and move to the next step.
- Step 5 saves the current answer and opens the review page.
- The single recording path saves the all-in-one answer and opens the review page.

Save & exit behavior:

- Save current typed or recorded content.
- Show a localized confirmation popup.
- Explain that the patient can resume from the same WhatsApp link.
- Offer a clear close/back action, without depending only on browser `window.close()`.

## Language Behavior
The EN/हिं toggle should update:

- Step header and progress labels.
- Prompt text.
- Hints and helper text.
- Save & exit popup.
- Recording and playback labels.
- Review page copy.
- Submit success or failure popup.

The selected language should stay consistent when moving between steps and review.

## Recording And Playback
The Speak option should remain available after AI summary is created.

Expected voice behavior:

- Recording shows visible animation and elapsed time.
- AI/interim transcript appears while recording when available.
- Stopped recording creates an editable AI summary.
- Listen plays the real captured audio, not a placeholder.
- Playback starts at `0:00`, advances with the audio, and resets when finished.
- Speak again appends another recording unless the user explicitly chooses to replace.

## Review Page
The review page should show saved patient answers even before structured AI extraction is perfect.

Expected review actions:

- Edit personal information returns to Step 1.
- Edit main problem returns to Step 2.
- Edit problem details returns to Step 3.
- Edit health background returns to Step 4.
- Edit lifestyle returns to Step 5.
- Submit calls the real intake submit endpoint and shows a localized result.
