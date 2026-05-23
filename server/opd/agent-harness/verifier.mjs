import { CARDS } from '../intake-prompts.mjs';

function isPresent(payload) {
  if (!payload || payload.status === 'not_provided') return false;
  if (payload.text || payload.doctor || payload.patient) return true;
  if (Array.isArray(payload.items) && payload.items.length) return true;
  return Object.entries(payload).some(([k, v]) => !k.startsWith('_') && v && k !== 'confidence' && k !== 'status');
}

function transcriptHas(text, rx) {
  return rx.test(String(text || ''));
}

export function verifyHarnessOutput({ transcript, sections = {}, evidence = {} } = {}) {
  const warnings = [];
  const retryCards = new Set();
  const unsupported = [];
  const missing = [];
  const evidenceCoverage = {};

  for (const [card, payload] of Object.entries(sections)) {
    const present = isPresent(payload);
    const ev = evidence[card] || payload?._evidence || [];
    evidenceCoverage[card] = present ? ev.length : 0;
    if (present && !ev.length) {
      warnings.push({ card, severity: 'high', message: 'Present card has no transcript evidence.' });
      retryCards.add(card);
      unsupported.push({ card, reason: 'no-evidence' });
    }
    if (payload?.confidence != null && payload.confidence < 0.45 && present) {
      warnings.push({ card, severity: 'medium', message: 'Low confidence extracted card.' });
      retryCards.add(card);
    }
  }

  if (transcriptHas(transcript, /\b(pain|dard|दर्द|घुटन|knee)\b/i) && !isPresent(sections[CARDS.CHIEF])) {
    missing.push({ card: CARDS.CHIEF, dimension: 'main problem', reason: 'Transcript mentions symptom but chief complaint is empty.' });
    retryCards.add(CARDS.CHIEF);
  }
  if (transcriptHas(transcript, /\b(since|for|दिन|हफ्ते|महीने|साल|खड़े|बैठने|worse|better)\b/i) && !isPresent(sections[CARDS.HPI])) {
    missing.push({ card: CARDS.HPI, dimension: 'history details', reason: 'Transcript mentions timing/modifier but HPI is empty.' });
    retryCards.add(CARDS.HPI);
  }
  if (transcriptHas(transcript, /\b(allerg|एलर्जी)\b/i) && !isPresent(sections[CARDS.ALLERGIES])) {
    missing.push({ card: CARDS.ALLERGIES, dimension: 'allergy', reason: 'Transcript mentions allergy but allergy card is empty.' });
    retryCards.add(CARDS.ALLERGIES);
  }
  if (transcriptHas(transcript, /\b(medicine|tablet|दवा|गोली|mg)\b/i) && !isPresent(sections[CARDS.MEDS])) {
    missing.push({ card: CARDS.MEDS, dimension: 'medicine', reason: 'Transcript mentions medicine but medication card is empty.' });
    retryCards.add(CARDS.MEDS);
  }

  return {
    ok: warnings.filter((w) => w.severity === 'high').length === 0,
    warnings,
    unsupported,
    missing,
    retryCards: Array.from(retryCards),
    evidenceCoverage,
  };
}
