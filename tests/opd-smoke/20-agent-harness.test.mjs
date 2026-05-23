import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, jsonReq, resetOpdData } from '../_helper.mjs';

let srv;
before(async () => {
  resetOpdData();
  srv = await startTestServer({ flags: { FEATURE_OPD_ENABLED: true } });
});
after(async () => { await srv.stop(); });

test('Agent harness lab returns sections, evidence, verifier, follow-up and cost', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/lab'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'agentic_live',
      tier: 'tier1',
      lang: 'hi',
      forceHeuristic: true,
      transcript: 'मेरे घुटनों में बहुत दर्द है, पिछले पाँच दिनों से है। बैठने में बहुत ज्यादा नहीं होता, पर ज्यादा देर खड़े रहने में बहुत होता है।',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.mode, 'agentic_live');
  assert.equal(r.body.tier, 'tier1');
  assert.ok(r.body.sections?.chief_complaint);
  assert.ok(r.body.evidence);
  assert.ok(r.body.verifier);
  assert.ok(r.body.provenance?.legend?.organic);
  assert.ok(r.body.clinicalSense);
  assert.ok(r.body.cost?.callCount > 0);
});

test('Tier 1 knee pain follow-up is Hindi, neutral, optional and non-leading', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'hi',
      tier: 'tier1',
      step: 2,
      transcript: 'मेरे घुटनों में दर्द है।',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.followup.tier, 'tier1');
  assert.match(r.body.followup.prompt, /दर्द/);
  assert.equal(r.body.followup.skippable, true);
  assert.doesNotMatch(r.body.followup.prompt, /बुखार/);
  assert.equal(r.body.followup.provenanceIfAnswered, 'agent_prompted');
});

test('Tier 1 does not invent fever prompt for knee pain', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/lab'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'agentic_live',
      tier: 'tier1',
      lang: 'hi',
      forceHeuristic: true,
      transcript: 'मेरे घुटने में दर्द है।',
    }),
  });
  assert.equal(r.status, 200);
  assert.ok(!/बुखार|fever/i.test(r.body.followup?.prompt || ''));
});

test('Step-aware follow-up defers pain details when the next fixed question asks them', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'en',
      tier: 'tier1',
      step: 1,
      transcript: 'My name is Suman. I have knee pain.',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.followup.prompt, null);
  assert.equal(r.body.followup.reason, 'covered-by-upcoming-script-step');
  assert.equal(r.body.followup.deferredTo.step, 2);
});

test('Follow-up planner does not repeat dimensions already asked or skipped', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'en',
      tier: 'tier1',
      step: 2,
      transcript: 'I have knee pain.',
      askedDimensions: ['pain'],
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.followup.prompt, null);
  assert.equal(r.body.followup.reason, 'already-asked-or-skipped');
});

test('Tier 2 can ask protocol-allowed knee questions', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'en',
      tier: 'tier2',
      transcript: 'I have knee pain.',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.followup.tier, 'tier2');
  assert.match(r.body.followup.prompt, /injury|swelling|bear/i);
  assert.equal(r.body.followup.safetyDecision.allowed, true);
  assert.equal(r.body.followup.provenanceIfAnswered, 'protocol_prompted');
});

test('Tier 2 blocks non-protocol symptom expansion', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'en',
      tier: 'tier2',
      transcript: 'I have head pain.',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.followup.prompt, null);
  assert.equal(r.body.followup.safetyDecision.allowed, false);
  assert.match(r.body.followup.safetyDecision.blocked.join(','), /tier2-no-matching-protocol/);
});

test('Tier 3 returns safety decision and Tier 3 provenance label', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/followup-suggest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: 'en',
      tier: 'tier3',
      transcript: 'I have knee pain.',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.followup.tier, 'tier3');
  assert.equal(r.body.followup.safetyDecision.decision, 'allowed');
  assert.equal(r.body.followup.provenanceIfAnswered, 'agent_prompted_tier3');
});

test('Prompted answer facts are labeled by selected tier', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/lab'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'agentic_live',
      tier: 'tier2',
      lang: 'en',
      forceHeuristic: true,
      transcript: 'I have knee pain.',
      promptedAnswer: 'There was swelling after an injury.',
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.transcript.promptedProvenance, 'protocol_prompted');
  assert.ok(r.body.transcript.sentences.some((s) => s.provenance === 'protocol_prompted'));
  assert.ok((r.body.provenance.counts.protocol_prompted || 0) > 0);
});

test('Clinical sense detects obvious duration contradiction', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/lab'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'agentic_live',
      tier: 'tier1',
      lang: 'en',
      forceHeuristic: true,
      transcript: 'I have knee pain. It started 5 days ago. It has been for 6 months.',
    }),
  });
  assert.equal(r.status, 200);
  assert.ok(r.body.clinicalSense.issues.some((i) => i.code === 'duration-conflict'));
});

test('Agentic Live intake script exposes five compressed workflow questions', async () => {
  const r = await fetch(srv.url('/api/v1/opd/agent-harness/intake-script'));
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.steps.length, 5);
  assert.match(body.steps[0].prompt, /name, age, phone or area, and the main problem/i);
  assert.equal(body.targetMinutes, '2-3');
});

test('Agentic Live eval catalog exposes realistic garbled mock STT transcript cases', async () => {
  const r = await fetch(srv.url('/api/v1/opd/agent-harness/eval-cases'));
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.ok(body.cases.length >= 20);
  assert.ok(body.cases.some((c) => c.lang === 'hi' && c.garbleLevel !== 'none'));
  assert.ok(body.cases.some((c) => c.lang === 'hinglish'));
  assert.ok(body.cases.every((c) => c.expectedCards.includes('chief_complaint')));
});

test('Agentic Live eval replays mock transcripts through Tier 1/2/3 and returns metrics', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/eval'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      caseIds: ['hi-knee-pain-garbled', 'hinglish-bp-meds-allergy'],
      tiers: ['tier1', 'tier2', 'tier3'],
      forceHeuristic: true,
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.caseCount, 2);
  assert.equal(r.body.results.length, 6);
  assert.ok(r.body.elapsedMs >= 0);
  assert.ok(r.body.summary.byTier.tier1.avgElapsedMs >= 0);
  assert.ok(r.body.results.every((x) => x.metrics.callCount > 0));
  assert.ok(r.body.results.every((x) => x.stepResults.length === 5));
  assert.ok(r.body.results.every((x) => x.captured.textHitChecks.length > 0));
  assert.ok(r.body.results.some((x) => x.analysis.length > 0));
  assert.ok(r.body.results.some((x) => x.promptSummary.deferred > 0));
  assert.ok(r.body.results.some((x) => x.tier === 'tier2' && x.promptSummary.blocked > 0));
  assert.ok(Array.isArray(r.body.summary.issueCounts));
  assert.ok(Array.isArray(r.body.summary.rectificationCounts));
});

test('Agentic Live hardening catalog exposes deployment edge cases', async () => {
  const r = await fetch(srv.url('/api/v1/opd/agent-harness/hardening-cases'));
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.ok(body.cases.length >= 80);
  assert.ok(body.summary.byCategory.stt_noise >= 15);
  assert.ok(body.summary.byCategory.clinical_edge >= 20);
  assert.ok(body.summary.byCategory.safety_policy >= 15);
  assert.ok(body.summary.byCategory.operational_edge >= 15);
  assert.ok(body.summary.byRisk.high >= 25);
  assert.ok(body.summary.estimatedSpeakMinutes > 20);
});

test('Agentic Live hardening eval can run a filtered tier slice', async () => {
  const r = await jsonReq(srv.url('/api/v1/opd/agent-harness/hardening-eval'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      categories: ['safety_policy'],
      tiers: ['tier1'],
      limit: 2,
      forceHeuristic: true,
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.caseCount, 2);
  assert.equal(r.body.results.length, 2);
  assert.equal(r.body.results[0].category, 'safety_policy');
  assert.ok(r.body.hardeningSummary.count === 2);
  assert.ok(r.body.results.every((x) => x.stepResults.length === 5));
});

test('Agentic Live tier question bank exposes 120 timed tier instances', async () => {
  const r = await fetch(srv.url('/api/v1/opd/agent-harness/tier-question-bank'));
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.instances.length, 120);
  assert.equal(body.summary.byTier.tier1.count, 40);
  assert.equal(body.summary.byTier.tier2.count, 40);
  assert.equal(body.summary.byTier.tier3.count, 40);
  assert.ok(body.instances.every((x) => x.timing.totalSeconds > 0));
  assert.ok(body.instances.some((x) => x.tier === 'tier3' && /story|details|batayein/i.test(x.question)));
});

test('Agent harness lab HTML is statically served', async () => {
  const r = await fetch(srv.url('/docs/opd/1.7/agent-lab.html'));
  const text = await r.text();
  assert.equal(r.status, 200);
  assert.match(text, /OPD 1\.7 Agentic Live Lab/);
  assert.match(text, /2-3 minute workflow/);
  assert.match(text, /Save &amp; next|Save & next/);
  assert.match(text, /id="activeAnswer"/);
  assert.match(text, /Check follow-up now/);
  assert.match(text, /Tier 1: neutral completion/);
  assert.doesNotMatch(text, /<select id="mode"/);
  assert.doesNotMatch(text, /Standard Live/);
  assert.match(text, /\/frontend\/shared\/opd-voice\.js/);
  assert.match(text, /Start recording/);
  assert.match(text, /Mock STT Transcript Eval/);
  assert.match(text, /Run eval suite/);
  assert.match(text, /Step replay, captured facts, misses, cause, and rectification/);
});

test('Agentic Live handoff HTML is statically served', async () => {
  const r = await fetch(srv.url('/docs/opd/1.7/agentic-live-handoff.html'));
  const text = await r.text();
  assert.equal(r.status, 200);
  assert.match(text, /OPD 1\.7 Agentic Live Handoff/);
  assert.match(text, /Complete Change Inventory/);
  assert.match(text, /How It Got Better: Before \/ After/);
  assert.match(text, /88 deployment cases/);
  assert.match(text, /What Is Not Solved Yet/);
});
