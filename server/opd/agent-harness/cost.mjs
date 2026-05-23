const PRICE = {
  'gpt-4o-mini': { input: 0.15 / 1_000_000, output: 0.60 / 1_000_000 },
  'gpt-4o': { input: 2.50 / 1_000_000, output: 10.00 / 1_000_000 },
};

function estimateTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}

export function estimateHarnessCost({ transcript, mode, tier, routerSource, cardMeta = {}, verifier = {}, followup = {}, clinicalSense = {} } = {}) {
  const inputTokens = estimateTokens(transcript);
  const calls = [];
  calls.push({ name: 'router', model: 'gpt-4o-mini', inputTokens, outputTokens: 350, source: routerSource || 'unknown' });
  for (const [card, meta] of Object.entries(cardMeta)) {
    calls.push({ name: `card:${card}`, model: 'gpt-4o', inputTokens: Math.max(250, Math.ceil(inputTokens / 3)), outputTokens: 220, source: meta.source });
  }
  if ((verifier.warnings || []).length || mode === 'agentic_live') {
    calls.push({ name: 'verifier', model: 'gpt-4o-mini', inputTokens: inputTokens + 900, outputTokens: 350, source: 'heuristic-estimate' });
  }
  calls.push({ name: 'clinical-sense', model: 'gpt-4o-mini', inputTokens: inputTokens + 700, outputTokens: 220, source: clinicalSense.source || 'heuristic-estimate' });
  if (followup?.safetyDecision) {
    calls.push({ name: `prompt-safety:${tier || 'tier1'}`, model: 'gpt-4o-mini', inputTokens: inputTokens + 300, outputTokens: 120, source: 'heuristic-estimate' });
  }
  if (followup?.prompt) {
    calls.push({ name: 'followup', model: 'gpt-4o-mini', inputTokens: inputTokens + 300, outputTokens: 90, source: 'heuristic-estimate' });
  }

  let usd = 0;
  for (const c of calls) {
    const p = PRICE[c.model] || PRICE['gpt-4o-mini'];
    usd += (c.inputTokens * p.input) + (c.outputTokens * p.output);
  }
  return {
    calls,
    callCount: calls.length,
    estimatedUsd: Number(usd.toFixed(5)),
    disclaimer: 'Estimate only. Provider token usage should replace this when available.',
  };
}
