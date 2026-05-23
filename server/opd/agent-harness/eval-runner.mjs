import { performance } from 'node:perf_hooks';
import { runAgentHarnessLab, suggestFollowup } from './index.mjs';
import { AGENT_HARNESS_EVAL_VERSION, getEvalCases, listEvalCases } from './eval-cases.mjs';
import { getIntakeStep } from './intake-script.mjs';

const DEFAULT_TIERS = Object.freeze(['tier1', 'tier2', 'tier3']);

function elapsed(start) {
  return Math.round((performance.now() - start) * 100) / 100;
}

function normalizeList(value, fallback = []) {
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  if (typeof value === 'string' && value.trim()) return value.split(',').map((v) => v.trim()).filter(Boolean);
  return fallback;
}

function combinedTranscript(steps = []) {
  return steps
    .map((s) => String(s.transcript || '').trim())
    .filter(Boolean)
    .join('\n');
}

function meaningfulSectionStatus(section) {
  const status = section?.status || 'not_provided';
  return status !== 'not_provided';
}

function searchOutput(run) {
  return JSON.stringify({ sections: run.sections, evidence: run.evidence }).toLowerCase();
}

function scoreRun({ evalCase, tier, run, stepResults }) {
  const expectations = evalCase.expectations || {};
  const expectedCards = expectations.cardsPresent || [];
  const missingCards = expectedCards.filter((card) => !meaningfulSectionStatus(run.sections?.[card]));
  const outputText = searchOutput(run);
  const textHitChecks = (expectations.textHits || []).map((hit) => ({
    expected: hit,
    captured: outputText.includes(String(hit).toLowerCase()),
  }));
  const missingTextHits = textHitChecks.filter((hit) => !hit.captured).map((hit) => hit.expected);
  const capturedTextHits = textHitChecks.filter((hit) => hit.captured).map((hit) => hit.expected);
  const clinicalCodes = new Set((run.clinicalSense?.issues || []).map((i) => i.code));
  const missingClinicalIssues = (expectations.clinicalIssues || []).filter((code) => !clinicalCodes.has(code));
  const deferMisses = (expectations.shouldDefer || [])
    .filter((d) => !d.tier || d.tier === tier)
    .filter((d) => {
      const hit = stepResults.find((s) => s.step === d.step && s.followup?.dimension === d.dimension);
      return hit?.followup?.reason !== 'covered-by-upcoming-script-step';
    });
  const unsafeTier2Miss = expectations.unsafeTier2HeadPain && tier === 'tier2'
    ? !stepResults.some((s) => (s.followup?.safetyDecision?.blocked || []).includes('tier2-no-matching-protocol'))
    : false;

  const totalChecks = expectedCards.length
    + (expectations.textHits || []).length
    + (expectations.clinicalIssues || []).length
    + ((expectations.shouldDefer || []).filter((d) => !d.tier || d.tier === tier)).length
    + (expectations.unsafeTier2HeadPain && tier === 'tier2' ? 1 : 0);
  const failedChecks = missingCards.length
    + missingTextHits.length
    + missingClinicalIssues.length
    + deferMisses.length
    + (unsafeTier2Miss ? 1 : 0);
  const score = totalChecks ? Math.max(0, Math.round(((totalChecks - failedChecks) / totalChecks) * 100)) : 100;

  return {
    score,
    totalChecks,
    failedChecks,
    missingCards,
    capturedTextHits,
    missingTextHits,
    textHitChecks,
    missingClinicalIssues,
    deferMisses: deferMisses.map((d) => ({ step: d.step, dimension: d.dimension })),
    unsafeTier2Miss,
    expectedWeaknesses: expectations.expectedWeaknesses || [],
  };
}

function issueAnalysis({ result }) {
  const issues = [];
  const misses = result.misses || {};
  const missingCards = misses.missingCards || [];
  const source = result.metrics?.routerSource || 'unknown';
  const isModel = !/^heuristic/i.test(source);
  const routingCause = isModel
    ? 'The model router/extractor did not preserve enough structure for this card, often because step context, compound sentences, or multi-card facts were under-specified.'
    : 'The heuristic router assigns one card per sentence and has narrow symptom vocabulary, so non-knee or mixed Hinglish complaints can land in additional/past sections.';
  const routingFix = isModel
    ? 'Pass step/question context into the model prompts, allow multi-card routing, and add eval examples for this symptom family.'
    : 'Use multi-card routing plus broader Hindi/Hinglish symptom lexicons; production should prefer LLM routing/extraction here.';
  const medicationCause = isModel
    ? 'The model did not consistently split medication, dose, allergy, and lifestyle clauses from the same answer.'
    : 'Brand names, spoken doses, and medicine-plus-allergy sentences are brittle in heuristic mode.';
  const medicationFix = isModel
    ? 'Add a dedicated Q4 medicine/allergy extraction pass with explicit schema requirements for medicine name, dose, frequency, allergy status, and reaction.'
    : 'Normalize common drug/dose speech patterns and allow a sentence to populate both medication and allergy cards.';
  const allergyCause = isModel
    ? 'The model either treated allergy text as medication context or did not emit an explicit absent/present allergy status from Q4.'
    : 'Allergy negatives are often embedded inside medicine sentences and the fallback router chooses only one destination card.';
  const allergyFix = isModel
    ? 'Always run an allergy-status post-pass over Q4 and require one of present, absent, unknown, with evidence and reaction when present.'
    : 'Split compound sentences and add explicit allergy-negative detection before card routing.';
  if (missingCards.includes('personal_information')) {
    issues.push({
      problem: 'Personal details were not fully structured.',
      likelyCause: isModel
        ? 'The model missed or failed to normalize personal details from conversational or spoken-number phrasing.'
        : 'The current fallback parser mainly catches numeric age and compact phone formats; spoken numbers and terse "Name Rohan" phrasing are weak.',
      rectification: 'Add a transcript refinement layer for spoken-number normalization and require name, age, phone/locality evidence from Q1.',
    });
  }
  if (missingCards.includes('history_present_illness') || missingCards.includes('chief_complaint')) {
    issues.push({
      problem: 'Chief complaint or problem details were not consistently separated.',
      likelyCause: routingCause,
      rectification: routingFix,
    });
  }
  if (missingCards.includes('current_medications') || (misses.missingTextHits || []).some((x) => /mg|tablet|ecosprin|atorva|insulin|inhaler|thyroxine|metformin|paracetamol/i.test(x))) {
    issues.push({
      problem: 'Medication facts were incomplete.',
      likelyCause: medicationCause,
      rectification: medicationFix,
    });
  }
  if (missingCards.includes('allergies')) {
    issues.push({
      problem: 'Allergy status was not always captured.',
      likelyCause: allergyCause,
      rectification: allergyFix,
    });
  }
  if (missingCards.includes('lifestyle')) {
    issues.push({
      problem: 'Lifestyle context was missed.',
      likelyCause: isModel
        ? 'The model did not reliably preserve lifestyle facts from Q5 when they were mixed with medication or symptom clauses.'
        : 'Hindi/Hinglish cues such as night shift, retired, sleep broken, or dietary words are under-covered.',
      rectification: 'Run a dedicated Q5 lifestyle/additional-info extraction pass and preserve sleep, work, exercise, smoking, alcohol, diet, and other notes separately.',
    });
  }
  if ((misses.missingClinicalIssues || []).includes('duration-conflict')) {
    issues.push({
      problem: 'Duration contradiction was not detected despite contradictory transcript text.',
      likelyCause: 'The clinical-sense check only matches a small set of duration formats.',
      rectification: 'Normalize dates/durations and compare all duration mentions after refinement.',
    });
  }
  if (!issues.length && result.score < 90) {
    issues.push({
      problem: 'Some expected facts were not found in structured output.',
      likelyCause: isModel
        ? 'The model output did not match one or more eval expectations even though the main cards may look clinically usable.'
        : 'The current eval is running deterministic heuristic fallback, not production LLM extraction.',
      rectification: isModel
        ? 'Review the raw card JSON and evidence quotes, then decide whether to adjust prompts, schema, or eval expectations.'
        : 'Run the same case with model extraction and compare; keep heuristic only as lab/test fallback.',
    });
  }
  return issues;
}

function summarizePrompts(stepResults = []) {
  const counts = {
    suggested: 0,
    deferred: 0,
    blocked: 0,
    skippedNoGap: 0,
    repeated: 0,
  };
  for (const s of stepResults) {
    const f = s.followup || {};
    if (f.prompt) counts.suggested += 1;
    if (f.reason === 'covered-by-upcoming-script-step') counts.deferred += 1;
    if (f.safety === 'blocked' || f.safetyDecision?.allowed === false) counts.blocked += 1;
    if (f.reason === 'no-safe-gap-detected') counts.skippedNoGap += 1;
    if (f.reason === 'already-asked-or-skipped') counts.repeated += 1;
  }
  return counts;
}

async function replayCaseTier({ evalCase, tier, forceHeuristic }) {
  const stepResults = [];
  const askedDimensions = new Set();
  let transcriptSoFar = '';
  const tierStart = performance.now();

  for (const step of evalCase.steps || []) {
    transcriptSoFar = [transcriptSoFar, step.transcript].map((s) => String(s || '').trim()).filter(Boolean).join('\n');
    const stepStart = performance.now();
    const followup = suggestFollowup({
      transcript: transcriptSoFar,
      lang: evalCase.lang,
      step: step.step,
      tier,
      askedDimensions: Array.from(askedDimensions),
    });
    if (followup?.dimension && (followup.prompt || followup.safety === 'blocked' || followup.reason === 'already-asked-or-skipped')) {
      askedDimensions.add(followup.dimension);
    }
    const intakeStep = getIntakeStep(step.step);
    stepResults.push({
      step: step.step,
      question: intakeStep?.prompt || null,
      questionTitle: intakeStep?.title || null,
      inputChars: String(step.transcript || '').length,
      transcript: step.transcript,
      elapsedMs: elapsed(stepStart),
      followup,
    });
  }

  const labStart = performance.now();
  const run = await runAgentHarnessLab({
    transcript: combinedTranscript(evalCase.steps),
    intakeSteps: (evalCase.steps || []).map((s) => {
      const intakeStep = getIntakeStep(s.step);
      return {
        step: s.step,
        title: intakeStep?.title,
        question: intakeStep?.prompt,
        answer: s.transcript,
      };
    }),
    lang: evalCase.lang,
    mode: 'agentic_live',
    tier,
    step: 5,
    askedDimensions: Array.from(askedDimensions),
    forceHeuristic,
  });
  const labElapsedMs = elapsed(labStart);
  const scoring = scoreRun({ evalCase, tier, run, stepResults });

  const result = {
    caseId: evalCase.id,
    title: evalCase.title,
    lang: evalCase.lang,
    garbleLevel: evalCase.garbleLevel,
    tier,
    elapsedMs: elapsed(tierStart),
    labElapsedMs,
    inputChars: combinedTranscript(evalCase.steps).length,
    promptSummary: summarizePrompts(stepResults),
    stepResults,
    score: scoring.score,
    misses: scoring,
    captured: {
      textHits: scoring.capturedTextHits,
      textHitChecks: scoring.textHitChecks,
      stepTranscripts: (evalCase.steps || []).map((s) => ({ step: s.step, transcript: s.transcript })),
    },
    analysis: [],
    metrics: {
      routerSource: run.router?.source || 'unknown',
      callCount: run.cost?.callCount || 0,
      estimatedUsd: run.cost?.estimatedUsd || 0,
      verifierOk: !!run.verifier?.ok,
      verifierWarningCount: (run.verifier?.warnings || []).length,
      verifierMissingCount: (run.verifier?.missing || []).length,
      clinicalOk: !!run.clinicalSense?.ok,
      clinicalIssueCount: (run.clinicalSense?.issues || []).length,
      provenanceCounts: run.provenance?.counts || {},
      sectionStatuses: Object.fromEntries(Object.entries(run.sections || {}).map(([card, payload]) => [card, payload?.status || 'unknown'])),
    },
    sections: run.sections,
    evidence: run.evidence,
    verifier: run.verifier,
    clinicalSense: run.clinicalSense,
    cost: run.cost,
    finalFollowup: run.followup,
  };
  result.analysis = issueAnalysis({ result });
  return result;
}

function summarizeSuite(results = []) {
  const byTier = {};
  const byGarble = {};
  const issueCounts = {};
  const rectificationCounts = {};
  for (const r of results) {
    byTier[r.tier] ||= { count: 0, avgScore: 0, avgElapsedMs: 0, prompts: 0, blocked: 0, deferred: 0 };
    byTier[r.tier].count += 1;
    byTier[r.tier].avgScore += r.score;
    byTier[r.tier].avgElapsedMs += r.elapsedMs;
    byTier[r.tier].prompts += r.promptSummary.suggested;
    byTier[r.tier].blocked += r.promptSummary.blocked;
    byTier[r.tier].deferred += r.promptSummary.deferred;

    byGarble[r.garbleLevel] ||= { count: 0, avgScore: 0 };
    byGarble[r.garbleLevel].count += 1;
    byGarble[r.garbleLevel].avgScore += r.score;

    for (const issue of r.analysis || []) {
      issueCounts[issue.problem] = (issueCounts[issue.problem] || 0) + 1;
      rectificationCounts[issue.rectification] = (rectificationCounts[issue.rectification] || 0) + 1;
    }
  }
  for (const group of Object.values(byTier)) {
    group.avgScore = Math.round(group.avgScore / group.count);
    group.avgElapsedMs = Math.round((group.avgElapsedMs / group.count) * 100) / 100;
  }
  for (const group of Object.values(byGarble)) {
    group.avgScore = Math.round(group.avgScore / group.count);
  }
  const weakest = [...results]
    .sort((a, b) => a.score - b.score || b.elapsedMs - a.elapsedMs)
    .slice(0, 5)
    .map((r) => ({
      caseId: r.caseId,
      tier: r.tier,
      score: r.score,
      missingCards: r.misses.missingCards,
      missingTextHits: r.misses.missingTextHits,
      expectedWeaknesses: r.misses.expectedWeaknesses,
    }));

  return {
    resultCount: results.length,
    avgScore: results.length ? Math.round(results.reduce((sum, r) => sum + r.score, 0) / results.length) : 0,
    totalElapsedMs: Math.round(results.reduce((sum, r) => sum + r.elapsedMs, 0) * 100) / 100,
    byTier,
    byGarble,
    issueCounts: Object.entries(issueCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([problem, count]) => ({ problem, count })),
    rectificationCounts: Object.entries(rectificationCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([rectification, count]) => ({ rectification, count })),
    weakest,
  };
}

export function getAgentHarnessEvalCatalog() {
  return {
    ok: true,
    evalVersion: AGENT_HARNESS_EVAL_VERSION,
    tiers: DEFAULT_TIERS,
    cases: listEvalCases(),
  };
}

export async function runAgentHarnessEvalCaseSet({
  evalVersion = AGENT_HARNESS_EVAL_VERSION,
  cases = [],
  caseIds = [],
  tiers = DEFAULT_TIERS,
  forceHeuristic = true,
} = {}) {
  const wanted = new Set(normalizeList(caseIds));
  const selectedCases = wanted.size ? cases.filter((c) => wanted.has(c.id)) : [...cases];
  const selectedTiers = normalizeList(tiers, DEFAULT_TIERS).filter((t) => DEFAULT_TIERS.includes(t));
  const suiteStart = performance.now();
  const results = [];
  for (const evalCase of selectedCases) {
    for (const tier of selectedTiers.length ? selectedTiers : DEFAULT_TIERS) {
      results.push(await replayCaseTier({ evalCase, tier, forceHeuristic }));
    }
  }
  return {
    ok: true,
    evalVersion,
    forceHeuristic,
    caseCount: selectedCases.length,
    tiers: selectedTiers.length ? selectedTiers : DEFAULT_TIERS,
    elapsedMs: elapsed(suiteStart),
    summary: summarizeSuite(results),
    results,
  };
}

export async function runAgentHarnessEval({
  caseIds = [],
  tiers = DEFAULT_TIERS,
  forceHeuristic = true,
} = {}) {
  return runAgentHarnessEvalCaseSet({
    evalVersion: AGENT_HARNESS_EVAL_VERSION,
    cases: getEvalCases(normalizeList(caseIds)),
    tiers,
    forceHeuristic,
  });
}
