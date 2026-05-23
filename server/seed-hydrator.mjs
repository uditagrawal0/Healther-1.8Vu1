/**
 * Seed hydrator: copies committed seed data into the runtime session/ dir
 * on server boot so that demo patients survive ephemeral filesystems
 * (Railway/Render/Fly) across redeploys.
 *
 * Layout:
 *   prototypes/data/seed/session/<file>.json   ← committed to git
 *   prototypes/data/session/<file>.json        ← runtime, gitignored, ephemeral
 *
 * Behaviour: idempotent. Only copies a seed file if the corresponding
 * runtime file is missing. Never overwrites live data written by admits,
 * rounds, or signs. Any unexpected error logs and continues — seed
 * hydration must never block the server from coming up.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { log } from './log.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SEED_SESSION = path.join(ROOT, 'prototypes', 'data', 'seed', 'session');
const RUNTIME_SESSION = path.join(ROOT, 'prototypes', 'data', 'session');

function hydrateDir(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return { copied: 0, skipped: 0 };
  fs.mkdirSync(dstDir, { recursive: true });
  let copied = 0;
  let skipped = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = hydrateDir(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
      copied += sub.copied;
      skipped += sub.skipped;
      continue;
    }
    if (!entry.name.endsWith('.json')) continue;
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (fs.existsSync(dst)) { skipped += 1; continue; }
    fs.copyFileSync(src, dst);
    copied += 1;
  }
  return { copied, skipped };
}

export function hydrateSeeds() {
  try {
    const result = hydrateDir(SEED_SESSION, RUNTIME_SESSION);
    if (result.copied > 0) {
      log.app.info({ ...result, dir: 'session' }, 'seed hydrator: rehydrated demo data');
    }
    return result;
  } catch (err) {
    log.app.warn({ err: err.message }, 'seed hydrator: hydration failed (non-fatal)');
    return { copied: 0, skipped: 0, error: err.message };
  }
}
