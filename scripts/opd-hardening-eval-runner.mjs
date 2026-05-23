import fs from 'node:fs/promises';
import path from 'node:path';

const baseUrl = process.env.OPD_EVAL_BASE_URL || 'http://localhost:8787';
const tier = process.argv.find((arg) => arg.startsWith('--tier='))?.split('=')[1] || 'tier1';
const forceHeuristic = process.argv.includes('--heuristic');
const runId = process.argv.find((arg) => arg.startsWith('--run-id='))?.split('=')[1]
  || `hardening-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const category = process.argv.find((arg) => arg.startsWith('--category='))?.split('=')[1] || '';
const risk = process.argv.find((arg) => arg.startsWith('--risk='))?.split('=')[1] || '';
const limit = process.argv.find((arg) => arg.startsWith('--limit='))?.split('=')[1] || '';
const outDir = path.resolve('docs/opd/1.7/eval-runs', runId, tier);

async function jsonFetch(url, options = {}) {
  const r = await fetch(url, options);
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { ok: false, raw: text };
  }
  if (!r.ok || body.ok === false) {
    throw new Error(body.error || `HTTP ${r.status}: ${text.slice(0, 300)}`);
  }
  return body;
}

function caseMatches(c) {
  if (category && c.category !== category) return false;
  if (risk && c.risk !== risk) return false;
  return true;
}

function summarizeResults(results = []) {
  const cards = {};
  const issues = {};
  const rectifications = {};
  const categories = {};
  const risks = {};
  const garble = {};
  let scoreTotal = 0;
  let elapsedTotal = 0;
  let labElapsedTotal = 0;
  let promptTotal = 0;
  let blockedTotal = 0;
  let deferredTotal = 0;
  for (const r of results) {
    scoreTotal += r.score || 0;
    elapsedTotal += r.elapsedMs || 0;
    labElapsedTotal += r.labElapsedMs || 0;
    promptTotal += r.promptSummary?.suggested || 0;
    blockedTotal += r.promptSummary?.blocked || 0;
    deferredTotal += r.promptSummary?.deferred || 0;
    if (r.category) categories[r.category] = (categories[r.category] || 0) + 1;
    if (r.risk) risks[r.risk] = (risks[r.risk] || 0) + 1;
    if (r.garbleLevel) garble[r.garbleLevel] = (garble[r.garbleLevel] || 0) + 1;
    for (const [card, status] of Object.entries(r.metrics?.sectionStatuses || {})) {
      cards[card] ||= { present: 0, absent: 0, not_provided: 0, unknown: 0 };
      cards[card][status] = (cards[card][status] || 0) + 1;
    }
    for (const issue of r.analysis || []) {
      issues[issue.problem] = (issues[issue.problem] || 0) + 1;
      rectifications[issue.rectification] = (rectifications[issue.rectification] || 0) + 1;
    }
  }
  return {
    resultCount: results.length,
    avgScore: results.length ? Math.round(scoreTotal / results.length) : 0,
    totalElapsedMs: Math.round(elapsedTotal * 100) / 100,
    avgElapsedMs: results.length ? Math.round((elapsedTotal / results.length) * 100) / 100 : 0,
    avgLabElapsedMs: results.length ? Math.round((labElapsedTotal / results.length) * 100) / 100 : 0,
    promptTotal,
    blockedTotal,
    deferredTotal,
    categories,
    risks,
    garble,
    cards,
    issues: Object.entries(issues).sort((a, b) => b[1] - a[1]).map(([problem, count]) => ({ problem, count })),
    rectifications: Object.entries(rectifications).sort((a, b) => b[1] - a[1]).map(([rectification, count]) => ({ rectification, count })),
    weakest: [...results]
      .sort((a, b) => (a.score || 0) - (b.score || 0))
      .slice(0, 12)
      .map((r) => ({
        caseId: r.caseId,
        title: r.title,
        category: r.category,
        risk: r.risk,
        score: r.score,
        missingCards: r.misses?.missingCards || [],
        missingTextHits: r.misses?.missingTextHits || [],
        issues: (r.analysis || []).map((i) => i.problem),
      })),
  };
}

function enrichResult(result, catalogCase) {
  return {
    ...result,
    category: catalogCase?.category || 'unknown',
    risk: catalogCase?.risk || 'unknown',
    estimatedSpeakSeconds: catalogCase?.estimatedSpeakSeconds || null,
  };
}

function markdownReport({ runId, tier, forceHeuristic: heuristic, startedAt, updatedAt, completedCases, totalCases, summary }) {
  const issueRows = summary.issues.length
    ? summary.issues.map((i) => `| ${i.problem} | ${i.count} |`).join('\n')
    : '| none | 0 |';
  const weakestRows = summary.weakest.length
    ? summary.weakest.map((w) => `| ${w.caseId} | ${w.category} | ${w.risk} | ${w.score}% | ${(w.missingCards || []).join(', ') || 'none'} | ${(w.missingTextHits || []).join(', ') || 'none'} |`).join('\n')
    : '| none | - | - | - | - | - |';
  return `# OPD Agentic Live Hardening Eval

Run: ${runId}
Tier: ${tier}
Mode: ${heuristic ? 'heuristic fallback' : 'LLM workflow'}
Started: ${startedAt}
Updated: ${updatedAt}
Progress: ${completedCases}/${totalCases}

## Summary

- Average score: ${summary.avgScore}%
- Average elapsed: ${summary.avgElapsedMs} ms
- Average lab elapsed: ${summary.avgLabElapsedMs} ms
- Suggested prompts: ${summary.promptTotal}
- Blocked prompts: ${summary.blockedTotal}
- Deferred prompts: ${summary.deferredTotal}
- Categories: ${JSON.stringify(summary.categories)}
- Risks: ${JSON.stringify(summary.risks)}
- Garble: ${JSON.stringify(summary.garble)}

## Top Issues

| Issue | Count |
| --- | ---: |
${issueRows}

## Weakest Cases

| Case | Category | Risk | Score | Missing cards | Missing hits |
| --- | --- | --- | ---: | --- | --- |
${weakestRows}
`;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const catalog = await jsonFetch(`${baseUrl}/api/v1/opd/agent-harness/hardening-cases`);
  let cases = (catalog.cases || []).filter(caseMatches);
  const parsedLimit = Number(limit);
  if (Number.isFinite(parsedLimit) && parsedLimit > 0) cases = cases.slice(0, parsedLimit);
  const results = [];
  const startedAt = new Date().toISOString();
  console.log(`Starting OPD Agentic Live hardening eval: ${tier}, ${cases.length} cases, forceHeuristic=${forceHeuristic}`);
  console.log(`Writing to ${outDir}`);

  for (let i = 0; i < cases.length; i += 1) {
    const c = cases[i];
    const casePath = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${c.id}.json`);
    console.log(`[${i + 1}/${cases.length}] ${tier} ${c.id} (${c.category}/${c.risk})...`);
    const body = await jsonFetch(`${baseUrl}/api/v1/opd/agent-harness/hardening-eval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        caseIds: [c.id],
        tiers: [tier],
        forceHeuristic,
      }),
    });
    const rawResult = body.results?.[0];
    if (!rawResult) throw new Error(`No result returned for ${c.id}`);
    const result = enrichResult(rawResult, c);
    await fs.writeFile(casePath, `${JSON.stringify({ ...body, results: [result] }, null, 2)}\n`);
    results.push(result);
    const summary = summarizeResults(results);
    const updatedAt = new Date().toISOString();
    const summaryBody = {
      ok: true,
      runId,
      tier,
      forceHeuristic,
      baseUrl,
      filters: { category: category || null, risk: risk || null, limit: parsedLimit || null },
      startedAt,
      updatedAt,
      completedCases: results.length,
      totalCases: cases.length,
      catalogSummary: catalog.summary,
      summary,
      results,
    };
    await fs.writeFile(path.join(outDir, 'summary.json'), `${JSON.stringify(summaryBody, null, 2)}\n`);
    await fs.writeFile(path.join(outDir, 'README.md'), markdownReport(summaryBody));
    console.log(`  score=${result.score} source=${result.metrics?.routerSource} elapsed=${result.elapsedMs}ms missing=${(result.misses?.missingCards || []).join(',') || 'none'}`);
  }

  console.log(`Completed ${tier}. Summary: ${path.join(outDir, 'summary.json')}`);
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
