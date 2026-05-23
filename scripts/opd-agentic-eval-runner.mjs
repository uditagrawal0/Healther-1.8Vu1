import fs from 'node:fs/promises';
import path from 'node:path';

const baseUrl = process.env.OPD_EVAL_BASE_URL || 'http://localhost:8787';
const tier = process.argv.find((arg) => arg.startsWith('--tier='))?.split('=')[1] || 'tier1';
const forceHeuristic = process.argv.includes('--heuristic');
const runId = process.argv.find((arg) => arg.startsWith('--run-id='))?.split('=')[1]
  || new Date().toISOString().replace(/[:.]/g, '-');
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

function summarizeResults(results = []) {
  const cards = {};
  const issues = {};
  const rectifications = {};
  let scoreTotal = 0;
  let elapsedTotal = 0;
  for (const r of results) {
    scoreTotal += r.score || 0;
    elapsedTotal += r.elapsedMs || 0;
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
    cards,
    issues: Object.entries(issues).sort((a, b) => b[1] - a[1]).map(([problem, count]) => ({ problem, count })),
    rectifications: Object.entries(rectifications).sort((a, b) => b[1] - a[1]).map(([rectification, count]) => ({ rectification, count })),
    weakest: [...results]
      .sort((a, b) => (a.score || 0) - (b.score || 0))
      .slice(0, 8)
      .map((r) => ({
        caseId: r.caseId,
        title: r.title,
        score: r.score,
        missingCards: r.misses?.missingCards || [],
        missingTextHits: r.misses?.missingTextHits || [],
        issues: (r.analysis || []).map((i) => i.problem),
      })),
  };
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const catalog = await jsonFetch(`${baseUrl}/api/v1/opd/agent-harness/eval-cases`);
  const cases = catalog.cases || [];
  const results = [];
  const startedAt = new Date().toISOString();
  console.log(`Starting OPD Agentic Live eval: ${tier}, ${cases.length} cases, forceHeuristic=${forceHeuristic}`);
  console.log(`Writing to ${outDir}`);

  for (let i = 0; i < cases.length; i += 1) {
    const c = cases[i];
    const casePath = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${c.id}.json`);
    console.log(`[${i + 1}/${cases.length}] ${tier} ${c.id}...`);
    const body = await jsonFetch(`${baseUrl}/api/v1/opd/agent-harness/eval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        caseIds: [c.id],
        tiers: [tier],
        forceHeuristic,
      }),
    });
    const result = body.results?.[0];
    if (!result) throw new Error(`No result returned for ${c.id}`);
    await fs.writeFile(casePath, `${JSON.stringify(body, null, 2)}\n`);
    results.push(result);
    const summary = summarizeResults(results);
    await fs.writeFile(path.join(outDir, 'summary.json'), `${JSON.stringify({
      ok: true,
      runId,
      tier,
      forceHeuristic,
      baseUrl,
      startedAt,
      updatedAt: new Date().toISOString(),
      completedCases: results.length,
      totalCases: cases.length,
      summary,
      results,
    }, null, 2)}\n`);
    console.log(`  score=${result.score} source=${result.metrics?.routerSource} elapsed=${result.elapsedMs}ms missing=${(result.misses?.missingCards || []).join(',') || 'none'}`);
  }

  console.log(`Completed ${tier}. Summary: ${path.join(outDir, 'summary.json')}`);
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
