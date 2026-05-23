export const INTAKE_SCRIPT_VERSION = 'opd-agentic-live-script-1.7.0';

export const INTAKE_STEPS = Object.freeze([
  {
    id: 1,
    title: 'You and your main problem',
    shortTitle: 'Intro + problem',
    prompt: 'Please tell us your name, age, phone or area, and the main problem you came for today.',
    coverage: ['personal', 'pain', 'chief_complaint'],
    targetSeconds: 30,
  },
  {
    id: 2,
    title: 'Problem details',
    shortTitle: 'Problem details',
    prompt: 'Tell us when the problem started, how severe it is, and what makes it better or worse.',
    coverage: ['pain', 'history_present_illness'],
    targetSeconds: 35,
  },
  {
    id: 3,
    title: 'Past and family history',
    shortTitle: 'History',
    prompt: 'Tell us about any long-term illnesses, surgeries, hospital visits, and important family illnesses.',
    coverage: ['past_conditions', 'family_history'],
    targetSeconds: 35,
  },
  {
    id: 4,
    title: 'Medicines and allergies',
    shortTitle: 'Medicines',
    prompt: 'Tell us the medicines you take, dose or timing if you know it, and any allergies or reactions.',
    coverage: ['medicines', 'allergy'],
    targetSeconds: 35,
  },
  {
    id: 5,
    title: 'Lifestyle and anything else',
    shortTitle: 'Lifestyle + other',
    prompt: 'Tell us about sleep, work, exercise, smoking or alcohol if relevant, and anything else the doctor should know.',
    coverage: ['lifestyle', 'additional'],
    targetSeconds: 35,
  },
]);

export function normalizeStep(step) {
  const n = Number(step);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function getIntakeStep(step) {
  const n = normalizeStep(step);
  return INTAKE_STEPS.find((s) => s.id === n) || null;
}

export function upcomingSteps(step) {
  const n = normalizeStep(step);
  if (!n) return INTAKE_STEPS;
  return INTAKE_STEPS.filter((s) => s.id > n);
}

export function futureStepForDimension({ dimension, step } = {}) {
  if (step == null || step === '') return null;
  const dim = String(dimension || '');
  return upcomingSteps(step).find((s) => s.coverage.includes(dim)) || null;
}

export function currentStepCoversDimension({ dimension, step } = {}) {
  const active = getIntakeStep(step);
  return !!active?.coverage?.includes(String(dimension || ''));
}

export function shouldDeferDimension({ dimension, step } = {}) {
  const future = futureStepForDimension({ dimension, step });
  if (!future) return null;
  return {
    step: future.id,
    title: future.title,
    reason: `Step ${future.id} already asks about ${dimension}.`,
  };
}
