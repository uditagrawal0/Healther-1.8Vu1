import { buildTranscriptFromQR, buildTranscriptFromSteps } from './transcript.mjs';
import { bucketAssignments, runRouter } from './router.mjs';
import { runCardExtractors } from './cards.mjs';
import { attachEvidence } from './evidence.mjs';
import { verifyHarnessOutput } from './verifier.mjs';
import { planRetries } from './retry.mjs';
import { suggestFollowup } from './followups.mjs';
import { estimateHarnessCost } from './cost.mjs';
import { buildHarnessAudit } from './audit.mjs';
import { runClinicalSense } from './clinical-sense.mjs';
import { applyProvenanceToEvidence, buildProvenanceTranscript, summarizeProvenance } from './provenance.mjs';
import { modeCapabilities, normalizeMode, normalizeTier, HARNESS_VERSION } from './modes.mjs';

export async function runAgentHarnessLab({
  transcript,
  qr,
  intakeSteps,
  lang = 'en',
  mode = 'agentic_live',
  tier = 'tier1',
  step = null,
  promptedAnswer = '',
  askedDimensions = [],
  forceHeuristic = false,
} = {}) {
  const normalizedMode = normalizeMode(mode);
  const normalizedTier = normalizeTier(tier);
  const capabilities = modeCapabilities(normalizedMode, normalizedTier);
  const transcriptBundle = qr
    ? buildTranscriptFromQR(qr, lang)
    : Array.isArray(intakeSteps) && intakeSteps.length
      ? buildTranscriptFromSteps({ steps: intakeSteps, lang })
      : buildProvenanceTranscript({ organicTranscript: transcript, promptedAnswer, lang, tier: normalizedTier });

  const router = await runRouter({ transcript: transcriptBundle, forceHeuristic });
  router.assignments = (router.assignments || []).map((a) => {
    const sentence = (transcriptBundle.sentences || []).find((s) => s.id === a.sentenceId || s.text === a.text);
    return { ...a, provenance: sentence?.provenance || 'organic' };
  });
  const buckets = bucketAssignments(router.assignments || []);
  const cards = await runCardExtractors({
    buckets,
    lang: transcriptBundle.lang,
    forceHeuristic,
    transcriptBundle,
  });
  const evidenced = attachEvidence({ sections: cards.sections, assignments: router.assignments || [] });
  const provenanceEvidence = applyProvenanceToEvidence({ evidence: evidenced.evidence, assignments: router.assignments || [] });
  const provenance = summarizeProvenance({ transcript: transcriptBundle });
  provenance.evidenceCounts = provenanceEvidence.counts;
  const verifier = verifyHarnessOutput({
    transcript: transcriptBundle.text,
    sections: evidenced.sections,
    evidence: provenanceEvidence.evidence,
  });
  const clinicalSense = runClinicalSense({
    transcript: transcriptBundle.text,
    sections: evidenced.sections,
    evidence: provenanceEvidence.evidence,
    provenance,
  });
  const retry = planRetries({ verifier });
  const followup = suggestFollowup({ transcript: transcriptBundle.text, lang: transcriptBundle.lang, step, tier: normalizedTier, askedDimensions });
  const cost = estimateHarnessCost({
    transcript: transcriptBundle.text,
    mode: normalizedMode,
    tier: normalizedTier,
    routerSource: router.source,
    cardMeta: cards.meta,
    verifier,
    followup,
    clinicalSense,
    provenance,
  });
  const audit = buildHarnessAudit({
    mode: normalizedMode,
    tier: normalizedTier,
    transcript: transcriptBundle.text,
    router,
    cardMeta: cards.meta,
    verifier,
    retry,
    followup,
    cost,
    clinicalSense,
    provenance,
  });

  return {
    ok: true,
    harnessVersion: HARNESS_VERSION,
    mode: normalizedMode,
    tier: normalizedTier,
    capabilities,
    transcript: transcriptBundle,
    router,
    sections: evidenced.sections,
    evidence: provenanceEvidence.evidence,
    provenance,
    verifier,
    clinicalSense,
    retry,
    followup,
    cost,
    audit,
  };
}

export { suggestFollowup } from './followups.mjs';
export { HARNESS_VERSION, MODES, normalizeMode } from './modes.mjs';
