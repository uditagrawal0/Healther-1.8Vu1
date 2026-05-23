/**
 * Phase 5 of healther-1.8 — discharge UX & PDF.
 *
 * Verifies:
 *
 *   - GET  /patient/:id/discharge-pdf  → 200 application/pdf with %PDF- magic
 *   - POST /patient/:id/discharge-pdf  → 200, summary fields propagate
 *   - The PDF byte-stream is at least a few KB so we know we got real
 *     content (not an empty error response)
 *   - The patient endpoint composes the bed entry into the PDF context
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { startTestServer } from '../_helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const BED_DIR = path.join(ROOT, 'prototypes', 'data', 'session', 'beds');
const CONSENT_DIR = path.join(ROOT, 'prototypes', 'data', 'consent');

let srv;
const BED_ID = 'TEST-DSCH-A1';
let pid = null;

function jsonReq(url, opts = {}) {
  return fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

before(async () => {
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
  fs.mkdirSync(CONSENT_DIR, { recursive: true });
  srv = await startTestServer();

  // Bootstrap a patient with consent so the Daily-Summary path works.
  const r = await jsonReq(srv.url(`/api/v1/beds/${BED_ID}/admit`), {
    method: 'POST',
    body: {
      displayName: 'Discharge Test Patient',
      mrn: 'TEST-DSCH-001',
      patientId: 'test-discharge-001',
      primaryCondition: 'Acute pneumonia, day 3',
      consent: { granted: true, grantedBy: 'patient', language: 'en' },
    },
  });
  const j = await r.json();
  pid = j.bed.patientId;
});

after(async () => {
  await srv.stop();
  try { fs.rmSync(path.join(BED_DIR, `${BED_ID}.json`), { force: true }); } catch (_) {}
});

test('GET /patient/:id/discharge-pdf streams a non-empty PDF', async () => {
  const r = await fetch(srv.url(`/api/v1/patient/${pid}/discharge-pdf`));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 2048, `expected PDF > 2KB, got ${buf.length}`);
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});

test('POST /patient/:id/discharge-pdf accepts a structured summary', async () => {
  const r = await jsonReq(srv.url(`/api/v1/patient/${pid}/discharge-pdf`), {
    method: 'POST',
    body: {
      summary: {
        courseSummary: 'Patient admitted with acute pneumonia, treated with IV antibiotics × 3 days, afebrile from D2.',
        diagnoses: [
          { text: 'Community-acquired pneumonia', code: 'J18.9' },
          { text: 'Type 2 diabetes mellitus' },
        ],
        medicationsAtDischarge: [
          { name: 'Amoxicillin', dose: '500 mg', frequency: 'TDS', durationDays: 5 },
          { name: 'Paracetamol', dose: '500 mg', frequency: 'PRN', notes: 'For fever' },
        ],
        followUp: [
          { when: '2026-06-01', where: 'OPD General Medicine', instructions: 'Review after antibiotic course; CBC + CRP.' },
        ],
        diet: 'Soft, salt-restricted',
        activity: 'Light activity for 5 days',
        woundCare: null,
        redFlags: 'High fever > 39°C, breathlessness at rest, chest pain.',
      },
      signedBy: { name: 'Dr Test', registration: 'MCI-12345' },
      hospitalName: 'Healther Pilot Hospital',
    },
  });
  assert.equal(r.status, 200);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 3000, `expected richer PDF > 3KB, got ${buf.length}`);
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});

test('GET on a patient with no bed still returns a PDF (degraded fields)', async () => {
  const r = await fetch(srv.url('/api/v1/patient/no-such-patient/discharge-pdf'));
  assert.equal(r.status, 200);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.ok(buf.length > 1024);
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});
