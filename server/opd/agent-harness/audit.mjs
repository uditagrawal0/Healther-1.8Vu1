import { HARNESS_VERSION } from './modes.mjs';

export function buildHarnessAudit({ mode, tier, transcript, router, cardMeta, verifier, retry, followup, cost, clinicalSense, provenance } = {}) {
  return {
    harnessVersion: HARNESS_VERSION,
    mode,
    tier,
    transcriptChars: String(transcript || '').length,
    routerSource: router?.source || 'unknown',
    cardSources: Object.fromEntries(Object.entries(cardMeta || {}).map(([k, v]) => [k, v.source])),
    verifierOk: !!verifier?.ok,
    warningCount: verifier?.warnings?.length || 0,
    retryPlanned: retry?.planned?.length || 0,
    followupSuggested: !!followup?.prompt,
    promptSafetyDecision: followup?.safetyDecision?.decision || followup?.safety || 'not-needed',
    clinicalSenseOk: !!clinicalSense?.ok,
    clinicalSenseIssueCount: clinicalSense?.issues?.length || 0,
    provenanceCounts: provenance?.counts || {},
    estimatedCostUsd: cost?.estimatedUsd || 0,
    generatedAt: new Date().toISOString(),
  };
}
