export const HARNESS_VERSION = 'opd-agentic-live-1.7.1';

export const MODES = Object.freeze({
  AGENTIC_LIVE: 'agentic_live',
});

export const LEGACY_MODE_ALIASES = Object.freeze({
  end_only: MODES.AGENTIC_LIVE,
  standard_live: MODES.AGENTIC_LIVE,
  agent_harness: MODES.AGENTIC_LIVE,
});

export const TIERS = Object.freeze({
  TIER1: 'tier1',
  TIER2: 'tier2',
  TIER3: 'tier3',
});

export function normalizeMode(mode) {
  const value = String(mode || '').trim();
  if (Object.values(MODES).includes(value)) return value;
  if (LEGACY_MODE_ALIASES[value]) return LEGACY_MODE_ALIASES[value];
  return MODES.AGENTIC_LIVE;
}

export function normalizeTier(tier) {
  const value = String(tier || '').trim().toLowerCase();
  if (Object.values(TIERS).includes(value)) return value;
  return TIERS.TIER1;
}

export function tierCapabilities(tier) {
  const t = normalizeTier(tier);
  return {
    tier: t,
    neutralCompletion: true,
    protocolQuestions: t === TIERS.TIER2 || t === TIERS.TIER3,
    modelProposedQuestions: t === TIERS.TIER3,
    provenanceIfAnswered: t === TIERS.TIER1
      ? 'agent_prompted'
      : t === TIERS.TIER2
        ? 'protocol_prompted'
        : 'agent_prompted_tier3',
  };
}

export function modeCapabilities(mode, tier = TIERS.TIER1) {
  const m = normalizeMode(mode);
  const t = normalizeTier(tier);
  return {
    mode: m,
    tier: t,
    liveFacts: true,
    finalHarness: true,
    followup: true,
    ...tierCapabilities(t),
    writesMedplum: false,
  };
}
