/**
 * Magic-link token issuance + verification (HMAC-signed, 7-day TTL).
 *
 * Token shape: base64url(json).hex(hmac).
 * Secret: process.env.HEALTHER_OPD_TOKEN_SECRET (falls back to a fixed dev key
 * so demo mode works without env config; warns once).
 */

import crypto from 'crypto';
import { listResourcesByEncounter, storeResource } from './state-machine.mjs';

let SECRET = process.env.HEALTHER_OPD_TOKEN_SECRET;
if (!SECRET) {
  SECRET = 'healther-opd-dev-secret-do-not-use-in-prod';
  console.warn('[opd/magic-link] using dev secret; set HEALTHER_OPD_TOKEN_SECRET in .env for real deployments');
}

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function b64uEncode(s) {
  return Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function b64uDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64').toString('utf8');
}
function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
}

export function issueToken({ encounterId, patientId, ttlMs }) {
  const body = JSON.stringify({
    encounterId, patientId,
    iat: Date.now(),
    exp: Date.now() + (ttlMs || TTL_MS),
    nonce: crypto.randomBytes(6).toString('hex'),
  });
  const enc = b64uEncode(body);
  return `${enc}.${sign(enc)}`;
}

/**
 * Returns { ok, payload?, reason? }.
 */
export function verifyToken(token) {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'missing' };
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed' };
  const [enc, sig] = parts;
  const expectedSig = sign(enc);
  if (!crypto.timingSafeEqual(Buffer.from(expectedSig, 'hex'), Buffer.from(sig, 'hex'))) {
    return { ok: false, reason: 'bad-signature' };
  }
  let payload;
  try { payload = JSON.parse(b64uDecode(enc)); } catch { return { ok: false, reason: 'bad-json' }; }
  if (!payload.exp || Date.now() > payload.exp) return { ok: false, reason: 'expired' };
  return { ok: true, payload };
}

/**
 * Express middleware: requires ?token= or Authorization: Bearer <token>.
 * Attaches req.opdAuth = { encounterId, patientId } on success.
 */
export function requireMagicLink(req, res, next) {
  const auth = req.headers.authorization || '';
  const fromHeader = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const token = req.query.token || fromHeader || req.body?.token;
  const r = verifyToken(token);
  if (!r.ok) return res.status(401).json({ error: 'unauthorized', reason: r.reason });
  if (req.params.id && r.payload.encounterId !== req.params.id) {
    return res.status(403).json({ error: 'wrong-encounter' });
  }
  req.opdAuth = { encounterId: r.payload.encounterId, patientId: r.payload.patientId, token };
  next();
}

export function listLinksForEncounter(encounterId) {
  return listResourcesByEncounter('Communication', encounterId)
    .filter((c) => c._healther?.kind === 'intake_invitation')
    .map((c) => ({ token: c._healther?.token, link: c._healther?.link, at: c.sent, status: c.status }));
}

export { storeResource };
