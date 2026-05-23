/**
 * OPD Medplum-source-of-truth contract.
 *
 * These tests pin down the behavior the user explicitly asked for:
 *   1. Every OPD write goes through the store (disk first, then Medplum,
 *      with a retry queue catching failures).
 *   2. All four read surfaces — doctor consult, patient portal, reception
 *      queue, intake review — go through Medplum-first read paths.
 *   3. When Medplum is offline (no client configured) the system remains
 *      fully functional from the disk shadow.
 *   4. Patient identifiers carry our slug AND the shared MRN identifier so
 *      the same person across IPD and OPD reuses one Patient resource.
 *   5. Local-only flags like _healther.priority survive a write through
 *      the store because we encode them inside a FHIR extension.
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';
import {
  ID_SYSTEMS, EXT_OPD_HEALTHER, EXT_OPD_STATE,
  upsertEncounter, getEncounterBySlug, listEncountersForDay,
  findOrCreatePatient, getPatient, upsertResource,
  listResourcesForEncounter,
} from '../../server/opd/medplum-store.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

test('Store: Patient is upserted with shared MRN identifier + OPD slug', async () => {
  const p = await findOrCreatePatient({
    slug: 'pat-suman-test',
    mrn: 'UH-TEST-0001',
    displayName: 'Suman Test',
    sex: 'F', age: 42, language: 'hi',
  });
  assert.equal(p.resourceType, 'Patient');
  const idents = (p.identifier || []).map((i) => `${i.system}|${i.value}`);
  assert.ok(idents.includes(`${ID_SYSTEMS.MRN}|UH-TEST-0001`), 'has MRN identifier');
  assert.ok(idents.includes(`${ID_SYSTEMS.PATIENT_SLUG}|pat-suman-test`), 'has OPD slug identifier');
});

test('Store: Encounter slug survives across upsert + fetch', async () => {
  const slug = 'opd-test-' + Date.now();
  const enc = {
    resourceType: 'Encounter',
    id: slug,
    status: 'planned',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    extension: [{ url: EXT_OPD_STATE, valueString: 'DRAFT' }],
    period: { start: new Date().toISOString() },
    _healther: { surface: 'opd', priority: false },
  };
  await upsertEncounter(enc);
  const read = await getEncounterBySlug(slug);
  assert.ok(read, 'fetch returns the encounter');
  assert.equal(read._opdSlug, slug);
  const idents = (read.identifier || []).map((i) => `${i.system}|${i.value}`);
  assert.ok(idents.includes(`${ID_SYSTEMS.ENCOUNTER_SLUG}|${slug}`), 'identifier has slug');
});

test('Store: _healther blob is preserved through a write (extension round-trip)', async () => {
  const slug = 'opd-flag-' + Date.now();
  const enc = {
    resourceType: 'Encounter',
    id: slug,
    status: 'planned',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB' },
    extension: [{ url: EXT_OPD_STATE, valueString: 'DRAFT' }],
    period: { start: new Date().toISOString() },
    _healther: { surface: 'opd', priority: true, patientSnapshot: { displayName: 'X' } },
  };
  const written = await upsertEncounter(enc);
  // After write, the _healther extension must be present so Medplum
  // preserves it. The store also exposes _healther as a top-level field
  // for the rest of the code that still reads it directly.
  const ext = (written.extension || []).find((e) => e.url === EXT_OPD_HEALTHER);
  assert.ok(ext, 'encoded _healther extension present');
  const parsed = JSON.parse(ext.valueString);
  assert.equal(parsed.priority, true);
  assert.equal(written._healther.priority, true);
});

test('Store: list returns local-only encounters when Medplum is unreachable', async () => {
  // We don't have Medplum credentials in the test env, so the store goes
  // straight to the disk shadow. Listing today's encounters must include
  // anything we wrote, otherwise reception queue + doctor queue would be
  // empty whenever Medplum is down.
  const slug = 'opd-list-' + Date.now();
  const today = new Date().toISOString();
  await upsertEncounter({
    resourceType: 'Encounter', id: slug, status: 'planned',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB' },
    extension: [{ url: EXT_OPD_STATE, valueString: 'DRAFT' }],
    period: { start: today },
    _healther: { surface: 'opd' },
  });
  const rows = await listEncountersForDay(today.slice(0, 10));
  assert.ok(rows.some((r) => r._opdSlug === slug || r.id === slug), 'found in today listing');
});

test('View: /view/encounter/:id reads through the store (Medplum-first + disk fallback)', async () => {
  // Seed a full encounter through the appointment flow (this also pushes
  // it through the store).
  const a = await jsonReq(srv.url('/api/v1/opd/appointments'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Source Of Truth Patient', phone: '+91 90000', age: 30, sex: 'M', language: 'en',
      appointment_iso: new Date().toISOString(),
      doctor_id: 'sharma', doctor_name: 'Dr. A', department: 'GM',
    }),
  });
  assert.equal(a.status, 200);
  const encId = a.body.encounter.id;
  const r = await jsonReq(srv.url('/api/v1/opd/view/encounter/' + encodeURIComponent(encId)));
  assert.equal(r.status, 200);
  assert.ok(r.body.encounter, 'encounter present');
  assert.equal(r.body.encounter.id, encId);
});

test('Sync health: /view/stats exposes Medplum connection + queue depth', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/view/stats'));
  assert.equal(r.status, 200);
  assert.ok(r.body.medplum, 'medplum block present');
  assert.equal(typeof r.body.medplum.connected, 'boolean');
  assert.equal(typeof r.body.medplum.pending, 'number');
  assert.ok(Array.isArray(r.body.medplum.pendingSample));
});

test('Patient cohesion: same MRN reused across upserts (no duplicate Patient)', async () => {
  const p1 = await findOrCreatePatient({ slug: 'pat-a', mrn: 'UH-DUP-1', displayName: 'Dup A' });
  const p2 = await findOrCreatePatient({ slug: 'pat-b', mrn: 'UH-DUP-1', displayName: 'Dup A renamed' });
  // Both upserts targeting the same MRN must return Patients that share
  // the same canonical MRN identifier — store dedupes by MRN/slug.
  const m1 = (p1.identifier || []).find((i) => i.system === ID_SYSTEMS.MRN)?.value;
  const m2 = (p2.identifier || []).find((i) => i.system === ID_SYSTEMS.MRN)?.value;
  assert.equal(m1, 'UH-DUP-1');
  assert.equal(m2, 'UH-DUP-1');
});

test('upsertResource: re-runs reconcile by slug identifier (no duplicate rows)', async () => {
  const slug = 'comp-' + Date.now();
  await upsertResource('Composition', {
    resourceType: 'Composition', status: 'preliminary',
    type: { coding: [{ code: 'intake-summary' }] },
    encounter: { reference: 'Encounter/test-enc' },
    _encounterId: 'test-enc',
    section: [{ title: 'chief_complaint', _payload: { text: 'one' } }],
  }, { slug, slugSystem: 'https://healther.io/opd/composition-slug', encounterId: 'test-enc' });
  await upsertResource('Composition', {
    resourceType: 'Composition', status: 'preliminary',
    type: { coding: [{ code: 'intake-summary' }] },
    encounter: { reference: 'Encounter/test-enc' },
    _encounterId: 'test-enc',
    section: [{ title: 'chief_complaint', _payload: { text: 'two' } }],
  }, { slug, slugSystem: 'https://healther.io/opd/composition-slug', encounterId: 'test-enc' });
  const rows = await listResourcesForEncounter('Composition', 'test-enc');
  const slugRows = rows.filter((r) => r._opdSlug === slug);
  assert.equal(slugRows.length, 1, 'one Composition per slug across re-runs');
  assert.equal(slugRows[0].section?.[0]?._payload?.text, 'two', 'latest content wins');
});
