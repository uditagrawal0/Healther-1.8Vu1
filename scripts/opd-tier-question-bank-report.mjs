import fs from 'node:fs/promises';
import path from 'node:path';
import { buildTierQuestionBank, summarizeTierQuestionBank } from '../server/opd/agent-harness/tier-question-bank.mjs';

const outDir = path.resolve('docs/opd/1.7/eval-runs/question-bank');
const instances = buildTierQuestionBank();
const summary = summarizeTierQuestionBank(instances);

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'tier-question-bank.json'), `${JSON.stringify({ ok: true, summary, instances }, null, 2)}\n`);

const lines = [];
lines.push('# Tier Question Bank Timing Report');
lines.push('');
lines.push(`Total instances: ${summary.count}`);
lines.push('');
lines.push('| Tier | Instances | Total patient time | Avg per instance |');
lines.push('| --- | ---: | ---: | ---: |');
for (const [tier, row] of Object.entries(summary.byTier)) {
  lines.push(`| ${tier} | ${row.count} | ${row.totalMinutes} min | ${row.avgSeconds}s |`);
}
lines.push('');
lines.push('Timing assumes question read time, spoken answer time, and a 5-second buffer for thinking/turn-taking.');
lines.push('');
for (const tier of ['tier1', 'tier2', 'tier3']) {
  lines.push(`## ${tier}`);
  lines.push('');
  for (const item of instances.filter((x) => x.tier === tier)) {
    lines.push(`- ${item.id}: ${item.timing.totalSeconds}s · ${item.question}`);
  }
  lines.push('');
}
await fs.writeFile(path.join(outDir, 'README.md'), `${lines.join('\n')}\n`);
console.log(JSON.stringify({ outDir, summary }, null, 2));
