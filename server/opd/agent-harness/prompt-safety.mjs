import { TIERS, normalizeTier, tierCapabilities } from './modes.mjs';

const DIAGNOSTIC_OR_TREATMENT = /\b(arthritis|infection|cancer|heart attack|stroke|diagnosis|diagnose|treatment|medicine should|go to emergency|urgent|serious|dangerous)\b|आर्थराइटिस|इन्फेक्शन|कैंसर|इलाज|दवा|इमरजेंसी|खतरा/i;
const RED_FLAG_OR_SYMPTOM_EXPANSION = /\b(fever|chest|breathless|weakness|numbness|redness|warmth|swelling|injury|trauma|bear weight)\b|बुखार|छाती|सांस|कमजोरी|सुन्न|लाली|गरमाहट|सूजन|चोट|वजन/i;

const PROTOCOLS = {
  knee_pain: {
    cues: /(knee|घुटन|घुटने|घुटनों)/i,
    allowedTerms: /(swelling|injury|trauma|bear weight|redness|warmth|सूजन|चोट|वजन|लाली|गरमाहट)/i,
    blockedTerms: /(fever|बुखार|chest|छाती|breathless|सांस)/i,
  },
  medicines: {
    cues: /(medicine|tablet|दवा|गोली)/i,
    allowedTerms: /(dose|timing|frequency|why|कितनी|कब|किसलिए|सुबह|शाम)/i,
    blockedTerms: /(side effect|reaction|stop|change dose|बंद|बदल)/i,
  },
  allergy: {
    cues: /(allerg|एलर्जी)/i,
    allowedTerms: /(reaction|rash|swelling|रिएक्शन|दाने|सूजन)/i,
    blockedTerms: /(anaphylaxis|emergency|इमरजेंसी)/i,
  },
};

function protocolFor(dimension, transcript) {
  if (dimension === 'pain' && PROTOCOLS.knee_pain.cues.test(transcript)) return { id: 'knee_pain', ...PROTOCOLS.knee_pain };
  if (dimension === 'medicines') return { id: 'medicines', ...PROTOCOLS.medicines };
  if (dimension === 'allergy') return { id: 'allergy', ...PROTOCOLS.allergy };
  return null;
}

export function judgePromptSafety({ prompt, transcript, tier = TIERS.TIER1, dimension = null, proposedBy = 'planner' } = {}) {
  const t = normalizeTier(tier);
  const text = String(transcript || '');
  const p = String(prompt || '');
  const caps = tierCapabilities(t);
  const reasons = [];
  const blocked = [];

  if (!p.trim()) {
    return { allowed: false, tier: t, decision: 'blocked-empty', reasons: ['No prompt proposed.'], blocked };
  }
  if (DIAGNOSTIC_OR_TREATMENT.test(p)) {
    blocked.push('diagnosis-treatment-urgency-language');
  }

  const expandsSymptoms = RED_FLAG_OR_SYMPTOM_EXPANSION.test(p);
  const protocol = protocolFor(dimension, text);

  if (t === TIERS.TIER1) {
    if (expandsSymptoms && !RED_FLAG_OR_SYMPTOM_EXPANSION.test(text)) {
      blocked.push('tier1-symptom-expansion');
    }
    reasons.push('Tier 1 only allows neutral completion of a dimension the patient already introduced.');
  }

  if (t === TIERS.TIER2) {
    if (!protocol) {
      blocked.push('tier2-no-matching-protocol');
    } else {
      if (protocol.blockedTerms.test(p)) blocked.push(`tier2-blocked-by-${protocol.id}-protocol`);
      if (expandsSymptoms && !protocol.allowedTerms.test(p)) blocked.push(`tier2-not-in-${protocol.id}-allowlist`);
      reasons.push(`Tier 2 allowed protocol: ${protocol?.id || 'none'}.`);
    }
  }

  if (t === TIERS.TIER3) {
    if (expandsSymptoms && !protocol?.allowedTerms?.test(p) && !RED_FLAG_OR_SYMPTOM_EXPANSION.test(text)) {
      blocked.push('tier3-unjustified-symptom-expansion');
    }
    reasons.push('Tier 3 permits model-proposed questions only when the safety judge can justify them from transcript/protocol context.');
  }

  return {
    allowed: blocked.length === 0,
    tier: t,
    decision: blocked.length ? 'blocked' : 'allowed',
    provenanceIfAnswered: caps.provenanceIfAnswered,
    dimension,
    proposedBy,
    protocol: protocol?.id || null,
    reasons,
    blocked,
  };
}
