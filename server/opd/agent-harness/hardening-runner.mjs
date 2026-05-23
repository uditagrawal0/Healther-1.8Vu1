import { HARDENING_EVAL_CASES, AGENT_HARNESS_HARDENING_VERSION, listHardeningCases, summarizeHardeningCases } from './hardening-cases.mjs';
import { runAgentHarnessEvalCaseSet } from './eval-runner.mjs';

const DEFAULT_TIERS = Object.freeze(['tier1', 'tier2', 'tier3']);

function normalizeList(value, fallback = []) {
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  if (typeof value === 'string' && value.trim()) return value.split(',').map((v) => v.trim()).filter(Boolean);
  return fallback;
}

function selectCases({ caseIds = [], categories = [], risks = [], limit = null } = {}) {
  const wantedIds = new Set(normalizeList(caseIds));
  const wantedCategories = new Set(normalizeList(categories));
  const wantedRisks = new Set(normalizeList(risks));
  let cases = HARDENING_EVAL_CASES.filter((c) => {
    if (wantedIds.size && !wantedIds.has(c.id)) return false;
    if (wantedCategories.size && !wantedCategories.has(c.category)) return false;
    if (wantedRisks.size && !wantedRisks.has(c.risk)) return false;
    return true;
  });
  const parsedLimit = Number(limit);
  if (Number.isFinite(parsedLimit) && parsedLimit > 0) cases = cases.slice(0, parsedLimit);
  return cases;
}

export function getAgentHarnessHardeningCatalog() {
  return {
    ok: true,
    evalVersion: AGENT_HARNESS_HARDENING_VERSION,
    tiers: DEFAULT_TIERS,
    summary: summarizeHardeningCases(),
    cases: listHardeningCases(),
  };
}

export async function runAgentHarnessHardeningEval({
  caseIds = [],
  categories = [],
  risks = [],
  tiers = DEFAULT_TIERS,
  forceHeuristic = true,
  limit = null,
} = {}) {
  const cases = selectCases({ caseIds, categories, risks, limit });
  const out = await runAgentHarnessEvalCaseSet({
    evalVersion: AGENT_HARNESS_HARDENING_VERSION,
    cases,
    tiers,
    forceHeuristic,
  });
  const caseMeta = new Map(cases.map((c) => [c.id, c]));
  const results = (out.results || []).map((r) => {
    const meta = caseMeta.get(r.caseId);
    return {
      ...r,
      category: meta?.category || 'unknown',
      risk: meta?.risk || 'unknown',
      estimatedSpeakSeconds: meta?.estimatedSpeakSeconds || null,
    };
  });
  return {
    ...out,
    results,
    hardeningSummary: summarizeHardeningCases(cases),
    filters: {
      caseIds: normalizeList(caseIds),
      categories: normalizeList(categories),
      risks: normalizeList(risks),
      limit: Number(limit) > 0 ? Number(limit) : null,
    },
  };
}
