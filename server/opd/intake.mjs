/**
 * Patient intake form (5-step), auto-save, submit.
 *
 * Each encounter has at most one in-progress QuestionnaireResponse stored on
 * disk via state-machine.storeResource. Submit transitions the encounter
 * IN_PROGRESS → SUBMITTED, then fires intake-extraction (which transitions to
 * READY).
 */

import {
  storeResource, getResource, listResourcesByEncounter, transition,
  STATES, getEncounter, writeAuditEvent,
} from './state-machine.mjs';
import { runIntakeExtraction, extractLiveIntakeFacts, redriveDerivedFromComposition, sectionsFromComposition } from './intake-extraction.mjs';
import { patchCardWithCorrection, regenerateCardDisplay, CARDS } from './intake-prompts.mjs';
import { requireMagicLink, verifyToken } from './magic-link.mjs';
import { getIntakeStep } from './agent-harness/intake-script.mjs';

// Pick the freshest intake-summary Composition for an encounter. The store
// keeps every version (seed + each /extract + each section-patch rebuild),
// so the *last by date* is the one the review page and the patch/delete
// endpoints want to operate on. Without this the seeded placeholder
// composition (status=not_provided) shadows the real extraction output.
function latestIntakeComposition(encounterId) {
  const comps = (listResourcesByEncounter('Composition', encounterId) || [])
    .filter((c) => c._healther?.kind === 'intake-summary'
      || c.type?.coding?.[0]?.code === 'intake-summary'
      // Compositions written by intake-extraction.mjs use this type code
      // shape; older seeds don't always set kind, so we also accept any
      // Composition whose section list contains the canonical intake
      // section codes.
      || (Array.isArray(c.section) && c.section.some((s) => s.code?.coding?.[0]?.code === 'personal_information')));
  comps.sort((a, b) => {
    const ad = a.date || a.meta?.lastUpdated || '';
    const bd = b.date || b.meta?.lastUpdated || '';
    return String(bd).localeCompare(String(ad));
  });
  return comps[0] || null;
}

function findOrCreateQR(encounterId) {
  const list = listResourcesByEncounter('QuestionnaireResponse', encounterId);
  if (list[0]) return list[0];
  const fresh = {
    resourceType: 'QuestionnaireResponse',
    status: 'in-progress',
    encounter: { reference: `Encounter/${encounterId}` },
    _encounterId: encounterId,
    authored: new Date().toISOString(),
    item: [1, 2, 3, 4, 5].map((n) => {
      const step = getIntakeStep(n);
      return { linkId: `step${n}`, text: step?.title || `Step ${n}`, item: [] };
    }),
  };
  return fresh;
}

function mergeAnswers(qr, patch) {
  qr.item = qr.item || [];
  for (const incoming of (patch.item || [])) {
    const idx = qr.item.findIndex((it) => it.linkId === incoming.linkId);
    if (idx === -1) qr.item.push(incoming);
    else qr.item[idx] = { ...qr.item[idx], ...incoming };
  }
  qr.authored = new Date().toISOString();
  return qr;
}

export function mountIntakeRoutes(router) {
  router.get('/encounters/:id/intake', requireMagicLink, async (req, res) => {
    const enc = getEncounter(req.params.id);
    if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
    const qr = findOrCreateQR(req.params.id);
    res.json({ encounter: enc, intake: qr });
  });

  router.patch('/encounters/:id/intake', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const state = (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
      if (state === STATES.DRAFT) {
        await transition(req.params.id, STATES.IN_PROGRESS, { actor: 'Patient', activity: 'INTAKE_OPENED' });
      }
      let qr = findOrCreateQR(req.params.id);
      qr = mergeAnswers(qr, req.body || {});
      const stored = await storeResource('QuestionnaireResponse', qr);
      res.json({ intake: stored });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/encounters/:id/intake/submit', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      let qr = findOrCreateQR(req.params.id);
      if (req.body && req.body.item) qr = mergeAnswers(qr, req.body);
      qr.status = 'completed';
      const stored = await storeResource('QuestionnaireResponse', qr);
      // The state machine only allows DRAFT → IN_PROGRESS → SUBMITTED.
      // If the patient never triggered a per-step autosave (e.g. they used
      // the "say everything at once" flow or recorded entirely in one step
      // and the autosave never landed), the encounter is still in DRAFT
      // and the SUBMITTED transition would be rejected with
      // `Disallowed transition DRAFT → SUBMITTED`. Step through
      // IN_PROGRESS first so the submit always succeeds.
      const state = (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString || STATES.DRAFT;
      if (state === STATES.DRAFT) {
        await transition(req.params.id, STATES.IN_PROGRESS, { actor: 'Patient', activity: 'INTAKE_AUTO_PROGRESS' });
      }
      await transition(req.params.id, STATES.SUBMITTED, { actor: 'Patient', activity: 'INTAKE_SUBMITTED' });
      // Run final extraction synchronously (with a 12s safety timeout) so
      // the patient lands on a review page that is *already populated*,
      // not a "Not provided" stub that they'd have to refresh to see.
      // If extraction overruns the timeout we let it finish in the
      // background — the QR + live facts already provide a good fallback
      // for the view-adapter to render.
      let composition = null;
      try {
        composition = await Promise.race([
          runIntakeExtraction(req.params.id),
          new Promise((_, reject) => setTimeout(() => reject(new Error('extract-timeout')), 12_000)),
        ]);
      } catch (e) {
        writeAuditEvent({ encounterId: req.params.id, type: 'intake-extraction', agent: 'GPT', outcome: '8', outcomeDesc: e.message }).catch(() => {});
        // If we timed out, keep the extraction running in the background.
        if (e.message === 'extract-timeout') {
          runIntakeExtraction(req.params.id).catch(() => {});
        }
      }
      res.json({ intake: stored, state: STATES.SUBMITTED, composition: composition?.id || null });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/encounters/:id/intake/reopen', requireMagicLink, async (req, res) => {
    try {
      await transition(req.params.id, STATES.IN_PROGRESS, { actor: 'Patient', activity: 'INTAKE_REOPENED' });
      res.json({ state: STATES.IN_PROGRESS });
    } catch (e) {
      if (e.code === 'BAD_TRANSITION') return res.status(400).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  // Per-step autosave used by the live voice-first intake. The patient says a
  // phrase, the JSX gets a final transcript chunk from OPDVoice, and posts it
  // here. We append (not replace) the chunk to the step's free-text answer so
  // multiple utterances accumulate. Also flips DRAFT → IN_PROGRESS on the
  // first save (matching the existing PATCH behavior).
  router.post('/encounters/:id/intake/step/:n', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const stepN = parseInt(req.params.n, 10);
      if (!(stepN >= 1 && stepN <= 5)) {
        return res.status(400).json({ error: 'bad-step', step: req.params.n });
      }
      const { text, lang, durationMs, replace } = req.body || {};
      if (typeof text !== 'string') return res.status(400).json({ error: 'text-required' });

      const state = (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
      if (state === STATES.DRAFT) {
        await transition(req.params.id, STATES.IN_PROGRESS, { actor: 'Patient', activity: 'INTAKE_OPENED' });
      }

      const linkId = `step${stepN}`;
      const subLinkId = `${linkId}.text`;

      let qr = findOrCreateQR(req.params.id);
      qr.item = qr.item || [];
      let stepItem = qr.item.find((it) => it.linkId === linkId);
      if (!stepItem) {
        stepItem = { linkId, text: getIntakeStep(stepN)?.title || `Step ${stepN}`, item: [] };
        qr.item.push(stepItem);
      }
      stepItem.item = stepItem.item || [];
      let textItem = stepItem.item.find((x) => x.linkId === subLinkId);
      if (!textItem) {
        textItem = { linkId: subLinkId, text: 'Answer', answer: [] };
        stepItem.item.push(textItem);
      }
      const prevAnswer = (textItem.answer || []).map((a) => a.valueString).filter(Boolean).join(' ').trim();
      const trimmedNew = text.trim();
      const merged = (replace || !prevAnswer)
        ? trimmedNew
        : (trimmedNew ? `${prevAnswer} ${trimmedNew}` : prevAnswer);
      textItem.answer = [{ valueString: merged }];

      // Carry per-step metadata so the consult view / extractor can surface it.
      stepItem._healther = {
        ...(stepItem._healther || {}),
        lang: lang || stepItem._healther?.lang || 'en',
        durationMs: (stepItem._healther?.durationMs || 0) + (Number(durationMs) || 0),
        lastUpdated: new Date().toISOString(),
      };

      qr.authored = new Date().toISOString();
      const stored = await storeResource('QuestionnaireResponse', qr);
      res.json({ ok: true, intake: stored, step: stepN, text: merged, state: STATES.IN_PROGRESS });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Live extraction — mirrors IPD's /api/v1/ai/extract: token signature must
  // verify, but a missing/expired encounter is NOT a hard error. We still
  // return facts so the live card never gets stuck on OFFLINE just because
  // the in-memory encounter was wiped by a server restart.
  //
  // If the token's encounterId matches a known encounter we ALSO persist the
  // facts onto the QuestionnaireResponse for that step, so a page reload (or
  // the doctor's consult view) sees the same structured facts the patient saw.
  router.post('/encounters/:id/intake/live-extract', async (req, res) => {
    try {
      const auth = req.headers.authorization || '';
      const fromHeader = auth.startsWith('Bearer ') ? auth.slice(7) : null;
      const token = req.query.token || fromHeader || req.body?.token;
      const tok = verifyToken(token);
      if (!tok.ok) return res.status(401).json({ ok: false, error: 'unauthorized', reason: tok.reason });
      const { transcript, step, lang } = req.body || {};
      const text = String(transcript || '').trim();
      if (!text) return res.json({ ok: true, facts: [], source: 'empty' });
      const out = await extractLiveIntakeFacts({ transcript: text, step, lang });

      // Persist facts onto the QR step if the encounter exists. We do this
      // best-effort so an unknown encounter id (server restart, demo token)
      // still returns facts to the UI.
      try {
        const encId = tok.payload?.encounterId;
        const enc = encId ? getEncounter(encId) : null;
        if (enc && Array.isArray(out.facts) && out.facts.length) {
          const stepN = step === 'all' ? 1 : Math.max(1, Math.min(5, Number(step) || 1));
          const qr = findOrCreateQR(encId);
          qr.item = qr.item || [];
          let stepItem = qr.item.find((it) => it.linkId === `step${stepN}`);
          if (!stepItem) {
            stepItem = { linkId: `step${stepN}`, text: getIntakeStep(stepN)?.title || `Step ${stepN}`, item: [] };
            qr.item.push(stepItem);
          }
          stepItem.item = stepItem.item || [];
          const factsLinkId = `step${stepN}.facts`;
          let factsItem = stepItem.item.find((x) => x.linkId === factsLinkId);
          if (!factsItem) {
            factsItem = { linkId: factsLinkId, text: 'AI live facts', _facts: [] };
            stepItem.item.push(factsItem);
          }
          // Merge by lowercased label: latest value wins, confidence is max.
          const merged = new Map();
          for (const f of (factsItem._facts || [])) {
            if (!f?.label) continue;
            merged.set(String(f.label).toLowerCase(), f);
          }
          for (const f of out.facts) {
            if (!f?.label || !f?.value) continue;
            const key = String(f.label).toLowerCase();
            const prev = merged.get(key);
            merged.set(key, {
              label: f.label,
              value: f.value,
              category: f.category || prev?.category || 'Intake detail',
              confidence: Math.max(prev?.confidence || 0, f.confidence || 0),
              step: stepN,
              source: out.source || 'live',
              updatedAt: new Date().toISOString(),
            });
          }
          factsItem._facts = Array.from(merged.values());
          qr.authored = new Date().toISOString();
          await storeResource('QuestionnaireResponse', qr);
        }
      } catch (persistErr) {
        // Persistence is best-effort. Surface in audit but never fail the call.
        try { await writeAuditEvent({ encounterId: tok.payload?.encounterId || '', type: 'intake-live-facts-persist', agent: 'Healther', outcome: '4', outcomeDesc: persistErr.message }); } catch (_) {}
      }

      res.json({ ok: true, ...out });
    } catch (e) {
      // Even on a hard server error we return a 200 with an empty facts
      // array so the client doesn't have to special-case 5xx. The client
      // treats `facts: []` as "nothing to add yet" (not OFFLINE), which is
      // the correct UX — we never want the AI panel to scream OFFLINE when
      // it's actually just a transient failure mid-recording.
      res.json({ ok: true, facts: [], source: 'error', error: e.message });
    }
  });

  // Thin wrapper around the existing runIntakeExtraction so the patient UI can
  // explicitly trigger AI extraction after Step 5 (instead of having to use
  // the /submit body-shape). Submits if not yet submitted, then runs
  // extraction synchronously and returns the resulting Composition.
  router.post('/encounters/:id/intake/extract', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const curState = (enc.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;

      // Ensure we have a QR to extract from.
      let qr = findOrCreateQR(req.params.id);
      qr.status = 'completed';
      await storeResource('QuestionnaireResponse', qr);

      // Drive through SUBMITTED if not already past it.
      if (curState === STATES.DRAFT || curState === STATES.IN_PROGRESS) {
        await transition(req.params.id, STATES.SUBMITTED, { actor: 'Patient', activity: 'INTAKE_SUBMITTED' });
      }
      // Run extraction synchronously so the caller can immediately navigate
      // to the review screen knowing READY has been reached.
      let composition = null;
      try {
        composition = await runIntakeExtraction(req.params.id);
      } catch (e) {
        return res.status(500).json({ ok: false, error: e.message });
      }
      const after = getEncounter(req.params.id);
      const newState = (after?.extension || []).find((e) => e.url.endsWith('opd-state'))?.valueString;
      res.json({ ok: true, composition, state: newState });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  // ─── REVIEW-PAGE PATCH ─────────────────────────────────────────
  // Contextual correction. Body: { card, correctionText, lang? }.
  // Reads the latest Composition's card payload, runs the patch prompt,
  // writes the result back. Returns the patched card so the UI can
  // re-render that card in place without a full refetch.
  router.post('/encounters/:id/intake/section-patch', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const { card, correctionText, lang } = req.body || {};
      if (!card || !Object.values(CARDS).includes(card)) {
        return res.status(400).json({ error: 'bad-card', card });
      }
      const text = String(correctionText || '').trim();
      if (!text) return res.status(400).json({ error: 'empty-correction' });

      const comp = latestIntakeComposition(req.params.id);
      if (!comp) return res.status(409).json({ error: 'no-composition-yet' });

      const section = (comp.section || []).find((s) => s.code?.coding?.[0]?.code === card);
      const current = section?._payload || null;
      const result = await patchCardWithCorrection({ card, current, correctionText: text, lang: lang || 'en' });

      // Regenerate any display-side summary strings (personal_information.text,
      // HPI fallback prose, allergies "no known allergies" line, etc.) so the
      // review page never shows a stale memoised sentence after the patch.
      const patched = regenerateCardDisplay(card, result.card);

      // Write the patched card back onto the Composition.
      if (!section) {
        (comp.section || (comp.section = [])).push({
          title: card.replace(/_/g, ' '),
          code: { coding: [{ code: card }] },
          _payload: patched,
        });
      } else {
        section._payload = patched;
      }
      comp.date = new Date().toISOString();
      const stored = await storeResource('Composition', comp);

      // Re-derive the FHIR clinical resources (Allergy/Condition/Med/Family/
      // Observation). The patient-corrected card might have added, removed
      // or changed items that the doctor's consult reads from those derived
      // rows. Best-effort cleanup on Medplum + local tombstones.
      try {
        const sections = sectionsFromComposition(comp);
        await redriveDerivedFromComposition({ encounterId: req.params.id, sections, compositionId: stored.id, when: stored.date });
      } catch (e) {
        await writeAuditEvent({ encounterId: req.params.id, type: 'intake-section-patch-redrive', agent: 'Healther', outcome: '4', outcomeDesc: e.message });
      }

      await writeAuditEvent({
        encounterId: req.params.id,
        type: 'intake-section-patch', agent: 'Patient',
        outcome: '0', outcomeDesc: `card=${card} source=${result.source || 'openai'}`,
      });

      res.json({ ok: true, card, payload: patched, compositionId: stored.id });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  // ─── REVIEW-PAGE DELETE ────────────────────────────────────────
  // Hard-delete a single item from a card. Body shapes:
  //   { card, field }                — delete one field on a scalar card
  //                                    (PERSONAL/LIFESTYLE/CHIEF/HPI).
  //   { card, itemIndex }            — delete one item from a list card
  //                                    (ALLERGIES, PAST, MEDS, FAMILY, ADDITIONAL).
  // After mutation we mark the card not_provided if it ends up empty, so
  // the doctor's view doesn't show a ghost card with no contents.
  router.post('/encounters/:id/intake/section-delete', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const { card, field, itemIndex } = req.body || {};
      if (!card || !Object.values(CARDS).includes(card)) {
        return res.status(400).json({ error: 'bad-card', card });
      }

      const comp = latestIntakeComposition(req.params.id);
      if (!comp) return res.status(409).json({ error: 'no-composition-yet' });
      const section = (comp.section || []).find((s) => s.code?.coding?.[0]?.code === card);
      if (!section) return res.status(404).json({ error: 'card-not-on-composition' });
      const payload = section._payload || {};

      // List cards → splice by index.
      if (Array.isArray(payload.items) && Number.isInteger(itemIndex)) {
        payload.items.splice(itemIndex, 1);
        if (!payload.items.length) payload.status = 'not_provided';
      } else if (field && typeof field === 'string') {
        if (field in payload) {
          payload[field] = null;
        }
        const scalarKeys = Object.keys(payload).filter((k) => !['confidence', 'status', 'text', 'structured'].includes(k));
        const hasAny = scalarKeys.some((k) => payload[k] != null && payload[k] !== '');
        if (!hasAny && !payload.text) payload.status = 'not_provided';
      } else {
        return res.status(400).json({ error: 'specify-field-or-itemIndex' });
      }

      // Regenerate display summaries (personal text line, HPI prose, etc.)
      // so deleted fields disappear from the rendered card immediately.
      section._payload = regenerateCardDisplay(card, payload);
      comp.date = new Date().toISOString();
      const stored = await storeResource('Composition', comp);

      // Re-derive FHIR clinical resources so the deleted item also drops
      // off the doctor's Medplum-backed consult view.
      try {
        const sections = sectionsFromComposition(comp);
        await redriveDerivedFromComposition({ encounterId: req.params.id, sections, compositionId: stored.id, when: stored.date });
      } catch (e) {
        await writeAuditEvent({ encounterId: req.params.id, type: 'intake-section-delete-redrive', agent: 'Healther', outcome: '4', outcomeDesc: e.message });
      }

      await writeAuditEvent({
        encounterId: req.params.id,
        type: 'intake-section-delete', agent: 'Patient',
        outcome: '0', outcomeDesc: `card=${card} field=${field || ''} idx=${itemIndex ?? ''}`,
      });

      res.json({ ok: true, card, payload: section._payload, compositionId: stored.id });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  // ─── REVIEW-PAGE CLEAR ─────────────────────────────────────────
  // Atomic "wipe this entire card" call. The review page fires this when
  // the user taps the card-level × and lets the 5-second Undo countdown
  // expire. We do it in one server write so:
  //   • the old per-field/per-item walk (N requests racing each other)
  //     can't half-clear a card and leave it inconsistent
  //   • derived FHIR resources are redrived exactly once at the end
  //   • a single AuditEvent records the intent (card-wipe), not a flurry
  //     of confusing per-field delete events
  router.post('/encounters/:id/intake/section-clear', requireMagicLink, async (req, res) => {
    try {
      const enc = getEncounter(req.params.id);
      if (!enc) return res.status(404).json({ error: 'encounter-not-found' });
      const { card } = req.body || {};
      if (!card || !Object.values(CARDS).includes(card)) {
        return res.status(400).json({ error: 'bad-card', card });
      }

      const comp = latestIntakeComposition(req.params.id);
      if (!comp) return res.status(409).json({ error: 'no-composition-yet' });
      const section = (comp.section || []).find((s) => s.code?.coding?.[0]?.code === card);
      if (!section) return res.status(404).json({ error: 'card-not-on-composition' });

      // Wipe by walking the payload and nulling every scalar / emptying
      // every array. We deliberately keep `status`, `confidence`, and any
      // schema-required key so downstream code that reads `payload.status`
      // doesn't NPE. Status flips to "not_provided" so the doctor's view
      // sees a clean missing card.
      const p = section._payload || {};
      for (const k of Object.keys(p)) {
        if (k === 'status' || k === 'confidence') continue;
        if (Array.isArray(p[k])) p[k] = [];
        else if (p[k] && typeof p[k] === 'object') {
          // Nested objects (e.g. HPI.structured) — clear each nested key.
          for (const nk of Object.keys(p[k])) p[k][nk] = null;
        } else p[k] = null;
      }
      p.status = 'not_provided';
      p.confidence = 0;
      section._payload = p;
      comp.date = new Date().toISOString();
      const stored = await storeResource('Composition', comp);

      try {
        const sections = sectionsFromComposition(comp);
        await redriveDerivedFromComposition({ encounterId: req.params.id, sections, compositionId: stored.id, when: stored.date });
      } catch (e) {
        await writeAuditEvent({ encounterId: req.params.id, type: 'intake-section-clear-redrive', agent: 'Healther', outcome: '4', outcomeDesc: e.message });
      }

      await writeAuditEvent({
        encounterId: req.params.id,
        type: 'intake-section-clear', agent: 'Patient',
        outcome: '0', outcomeDesc: `card=${card}`,
      });

      res.json({ ok: true, card, payload: p, compositionId: stored.id });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });
}
