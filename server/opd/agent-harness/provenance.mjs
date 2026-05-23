import { buildTranscriptFromText, splitSentences } from './transcript.mjs';
import { TIERS, normalizeTier, tierCapabilities } from './modes.mjs';

export const PROVENANCE = Object.freeze({
  ORGANIC: 'organic',
  AGENT_PROMPTED: 'agent_prompted',
  PROTOCOL_PROMPTED: 'protocol_prompted',
  AGENT_PROMPTED_TIER3: 'agent_prompted_tier3',
  CLINICIAN_PROMPTED: 'clinician_prompted',
  INFERRED: 'inferred',
  UNSUPPORTED: 'unsupported',
});

export const PROVENANCE_META = Object.freeze({
  [PROVENANCE.ORGANIC]: { label: 'Organic', color: 'green', description: 'Patient said this without an AI prompt.' },
  [PROVENANCE.AGENT_PROMPTED]: { label: 'AI prompted', color: 'amber', description: 'Patient answered a Tier 1 AI completion prompt.' },
  [PROVENANCE.PROTOCOL_PROMPTED]: { label: 'Protocol prompted', color: 'blue', description: 'Patient answered a Tier 2 clinic protocol prompt.' },
  [PROVENANCE.AGENT_PROMPTED_TIER3]: { label: 'Tier 3 prompted', color: 'purple', description: 'Patient answered a Tier 3 model-proposed prompt.' },
  [PROVENANCE.CLINICIAN_PROMPTED]: { label: 'Clinician prompted', color: 'blue', description: 'Future clinician/reception prompted input.' },
  [PROVENANCE.INFERRED]: { label: 'AI inferred', color: 'slate', description: 'AI inferred this from multiple supported statements.' },
  [PROVENANCE.UNSUPPORTED]: { label: 'Unsupported', color: 'red', description: 'Weak or missing source evidence.' },
});

export function provenanceForTier(tier) {
  return tierCapabilities(normalizeTier(tier)).provenanceIfAnswered;
}

export function buildProvenanceTranscript({ organicTranscript, promptedAnswer, lang = 'en', tier = TIERS.TIER1 } = {}) {
  const organic = buildTranscriptFromText({ transcript: organicTranscript, lang });
  const promptedLabel = provenanceForTier(tier);
  const promptedText = String(promptedAnswer || '').trim();
  const promptedSentences = promptedText
    ? splitSentences(promptedText).map((text, i) => ({
      id: `p${i + 1}`,
      step: null,
      stepLabel: 'Prompted answer',
      text,
      provenance: promptedLabel,
    }))
    : [];
  return {
    ...organic,
    text: [organic.text, promptedText].filter(Boolean).join('\n'),
    sentences: [
      ...organic.sentences.map((s) => ({ ...s, provenance: PROVENANCE.ORGANIC })),
      ...promptedSentences,
    ],
    promptedAnswer: promptedText,
    promptedProvenance: promptedText ? promptedLabel : null,
  };
}

export function applyProvenanceToEvidence({ evidence = {}, assignments = [] } = {}) {
  const bySentence = new Map(assignments.map((a) => [a.sentenceId, a.provenance || PROVENANCE.ORGANIC]));
  const next = {};
  const counts = {};
  for (const [card, items] of Object.entries(evidence || {})) {
    next[card] = (items || []).map((item) => {
      const provenance = bySentence.get(item.sentenceId) || item.provenance || PROVENANCE.ORGANIC;
      counts[provenance] = (counts[provenance] || 0) + 1;
      return {
        ...item,
        provenance,
        provenanceMeta: PROVENANCE_META[provenance] || PROVENANCE_META[PROVENANCE.UNSUPPORTED],
      };
    });
  }
  return { evidence: next, counts, legend: PROVENANCE_META };
}

export function summarizeProvenance({ transcript }) {
  const counts = {};
  for (const s of transcript?.sentences || []) {
    const p = s.provenance || PROVENANCE.ORGANIC;
    counts[p] = (counts[p] || 0) + 1;
  }
  return { counts, legend: PROVENANCE_META };
}
