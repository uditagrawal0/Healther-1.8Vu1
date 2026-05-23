import { runAgentHarnessLab, suggestFollowup, HARNESS_VERSION } from './index.mjs';
import { INTAKE_SCRIPT_VERSION, INTAKE_STEPS } from './intake-script.mjs';
import { getAgentHarnessEvalCatalog, runAgentHarnessEval } from './eval-runner.mjs';
import { getAgentHarnessHardeningCatalog, runAgentHarnessHardeningEval } from './hardening-runner.mjs';
import { buildTierQuestionBank, summarizeTierQuestionBank } from './tier-question-bank.mjs';

export function mountAgentHarnessRoutes(router) {
  router.get('/agent-harness/health', (req, res) => {
    res.json({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      surface: 'opd-agent-harness',
      writesMedplum: false,
    });
  });

  router.post('/agent-harness/lab', async (req, res) => {
    try {
      const body = req.body || {};
      const out = await runAgentHarnessLab({
        transcript: body.transcript,
        intakeSteps: body.intakeSteps || [],
        lang: body.lang || 'en',
        mode: body.mode || 'agentic_live',
        tier: body.tier || 'tier1',
        step: body.step || null,
        promptedAnswer: body.promptedAnswer || '',
        askedDimensions: body.askedDimensions || [],
        forceHeuristic: !!body.forceHeuristic,
      });
      res.json(out);
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.post('/agent-harness/followup-suggest', async (req, res) => {
    try {
      const body = req.body || {};
      res.json({
        ok: true,
        harnessVersion: HARNESS_VERSION,
        followup: suggestFollowup({
          transcript: body.transcript,
          lang: body.lang || 'en',
          step: body.step || null,
          tier: body.tier || 'tier1',
          askedDimensions: body.askedDimensions || [],
        }),
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/agent-harness/intake-script', (req, res) => {
    res.json({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      scriptVersion: INTAKE_SCRIPT_VERSION,
      targetMinutes: '2-3',
      steps: INTAKE_STEPS,
    });
  });

  router.get('/agent-harness/eval-cases', (req, res) => {
    res.json({
      harnessVersion: HARNESS_VERSION,
      ...getAgentHarnessEvalCatalog(),
    });
  });

  router.get('/agent-harness/hardening-cases', (req, res) => {
    res.json({
      harnessVersion: HARNESS_VERSION,
      ...getAgentHarnessHardeningCatalog(),
    });
  });

  router.get('/agent-harness/tier-question-bank', (req, res) => {
    const instances = buildTierQuestionBank();
    res.json({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      summary: summarizeTierQuestionBank(instances),
      instances,
    });
  });

  router.post('/agent-harness/eval', async (req, res) => {
    try {
      const body = req.body || {};
      const out = await runAgentHarnessEval({
        caseIds: body.caseIds || [],
        tiers: body.tiers || ['tier1', 'tier2', 'tier3'],
        forceHeuristic: body.forceHeuristic !== false,
      });
      res.json({ harnessVersion: HARNESS_VERSION, ...out });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.post('/agent-harness/hardening-eval', async (req, res) => {
    try {
      const body = req.body || {};
      const out = await runAgentHarnessHardeningEval({
        caseIds: body.caseIds || [],
        categories: body.categories || [],
        risks: body.risks || [],
        tiers: body.tiers || ['tier1', 'tier2', 'tier3'],
        forceHeuristic: body.forceHeuristic !== false,
        limit: body.limit || null,
      });
      res.json({ harnessVersion: HARNESS_VERSION, ...out });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  router.get('/agent-harness/diagnostics', (req, res) => {
    res.json({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      endpoints: [
        'GET /api/v1/opd/agent-harness/health',
        'GET /api/v1/opd/agent-harness/intake-script',
        'GET /api/v1/opd/agent-harness/eval-cases',
        'GET /api/v1/opd/agent-harness/hardening-cases',
        'GET /api/v1/opd/agent-harness/tier-question-bank',
        'POST /api/v1/opd/agent-harness/lab',
        'POST /api/v1/opd/agent-harness/followup-suggest',
        'POST /api/v1/opd/agent-harness/eval',
        'POST /api/v1/opd/agent-harness/hardening-eval',
      ],
      notes: [
        'Lab mode does not write to Medplum.',
        `Intake script ${INTAKE_SCRIPT_VERSION} uses five compressed questions targeting a 2-3 minute intake.`,
        'Agentic Live is the public lab experience; Tier 1/2/3 controls question policy.',
        'Live-agent do-no-harm guardrails are enforced before returning prompts.',
        'Prompted answers are labeled separately from organic transcript facts.',
      ],
    });
  });
}
