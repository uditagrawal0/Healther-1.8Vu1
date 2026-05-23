/**
 * Boots the real Healther server (server/index.mjs) on an ephemeral port for
 * tests. Sets HEALTHER_TEST_MODE=1 before import so the module skips its
 * main() listen() call, then we listen on PORT=0 here.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

process.env.HEALTHER_TEST_MODE = '1';
// Stable secret for token tests.
process.env.HEALTHER_OPD_TOKEN_SECRET = process.env.HEALTHER_OPD_TOKEN_SECRET || 'test-secret';

const { app } = await import('../server/index.mjs');

export async function startTestServer({ flags = {} } = {}) {
  for (const [k, v] of Object.entries(flags)) process.env[k] = v ? '1' : '0';
  return await new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server, port, app,
        url: (p = '') => `http://127.0.0.1:${port}${p}`,
        stop: () => new Promise((r) => server.close(r)),
      });
    });
    server.on('error', reject);
  });
}

export async function jsonReq(url, opts = {}) {
  const r = await fetch(url, opts);
  let body = null;
  const text = await r.text();
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body, headers: r.headers };
}

export function resetOpdData() {
  const dataDir = path.join(ROOT, 'prototypes', 'data');
  for (const f of ['opd-encounters.json', 'opd-provenance.json', 'opd-audit.json',
    'opd-appointments.json', 'opd-patients.json', 'opd-communication.json',
    'opd-questionnaireresponse.json', 'opd-composition.json',
    'opd-medicationrequest.json', 'opd-documentreference.json', 'opd-media.json']) {
    try { fs.unlinkSync(path.join(dataDir, f)); } catch {}
  }
  const audioDir = path.join(dataDir, 'uploads', 'audio');
  if (fs.existsSync(audioDir)) {
    for (const d of fs.readdirSync(audioDir)) {
      try { fs.rmSync(path.join(audioDir, d), { recursive: true, force: true }); } catch {}
    }
  }
}
