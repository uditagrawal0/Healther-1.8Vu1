import { CARDS } from '../intake-prompts.mjs';

function flattenValues(value, path = '') {
  const out = [];
  if (value == null || value === '' || path.endsWith('.confidence') || path.endsWith('.status')) return out;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    out.push({ path, value: String(value) });
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => out.push(...flattenValues(v, `${path}[${i}]`)));
    return out;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('_')) continue;
      out.push(...flattenValues(v, path ? `${path}.${k}` : k));
    }
  }
  return out;
}

function words(s) {
  return String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function scoreEvidence(value, sentence) {
  const v = words(value);
  const s = new Set(words(sentence));
  if (!v.length || !s.size) return 0;
  const hits = v.filter((w) => s.has(w)).length;
  return hits / Math.max(1, v.length);
}

export function attachEvidence({ sections = {}, assignments = [] } = {}) {
  const byCard = new Map();
  for (const a of assignments) {
    if (!byCard.has(a.card)) byCard.set(a.card, []);
    byCard.get(a.card).push(a);
  }

  const evidence = {};
  const sectionsWithEvidence = {};
  for (const [card, payload] of Object.entries(sections)) {
    const cardAssignments = byCard.get(card) || [];
    const fields = flattenValues(payload).filter((f) => !['text', 'doctor', 'patient'].includes(f.path) || card === CARDS.CHIEF);
    const cardEvidence = [];
    for (const field of fields) {
      let best = null;
      for (const a of cardAssignments) {
        const score = scoreEvidence(field.value, a.text);
        if (!best || score > best.score) best = { score, assignment: a };
      }
      if (best && (best.score >= 0.25 || cardAssignments.length === 1)) {
        cardEvidence.push({
          field: field.path,
          value: field.value,
          quote: best.assignment.text,
          sentenceId: best.assignment.sentenceId || null,
          step: best.assignment.step || null,
          confidence: Number(Math.max(0.35, Math.min(0.95, best.score)).toFixed(2)),
        });
      }
    }
    if (!cardEvidence.length && cardAssignments.length && payload?.status === 'present') {
      cardEvidence.push({
        field: '_card',
        value: card,
        quote: cardAssignments[0].text,
        sentenceId: cardAssignments[0].sentenceId || null,
        step: cardAssignments[0].step || null,
        confidence: 0.4,
      });
    }
    evidence[card] = cardEvidence;
    sectionsWithEvidence[card] = {
      ...payload,
      _evidence: cardEvidence,
    };
  }
  return { sections: sectionsWithEvidence, evidence };
}
