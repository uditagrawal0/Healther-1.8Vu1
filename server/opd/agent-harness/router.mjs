import { CARDS, routeIntakeTranscript } from '../intake-prompts.mjs';

const CARD_HINTS = [
  [CARDS.PERSONAL, /\b(name|naam|नाम|age|umar|उम्र|phone|mobile|address|locality|city|पता|शहर)\b/i, 'personal identifiers'],
  [CARDS.MEDS, /\b(medicine|medicines|tablet|capsule|mg|dose|दवा|दवाई|गोली|subah|shaam|morning|night)\b/i, 'medicine cue'],
  [CARDS.ALLERGIES, /\b(allerg|एलर्जी|reaction|रिएक्शन)\b/i, 'allergy cue'],
  [CARDS.FAMILY, /\b(mother|father|brother|sister|family|माँ|पिता|भाई|बहन|परिवार)\b/i, 'family relation'],
  [CARDS.PAST, /\b(diabetes|sugar|bp|hypertension|asthma|surgery|operation|पुरानी|बीमारी)\b/i, 'past condition cue'],
  [CARDS.LIFESTYLE, /\b(smok|alcohol|drink|exercise|walk|sleep|diet|work|job|धूम्रपान|शराब|व्यायाम|नींद|काम)\b/i, 'lifestyle cue'],
  [CARDS.HPI, /\b(start|started|since|onset|duration|days?|weeks?|months?|years?|worse|better|standing|sitting|चलने|खड़े|बैठने|दिन|हफ्ते|महीने|साल|शुरू)\b/i, 'present illness detail'],
  [CARDS.CHIEF, /\b(pain|dard|दर्द|problem|complaint|swelling|cough|fever|बुखार|khansi|घुटन|घुटने|knee)\b/i, 'symptom/main problem'],
];

export function heuristicRoute(sentences = []) {
  const stepDefaults = {
    1: [CARDS.PERSONAL, CARDS.CHIEF],
    2: [CARDS.HPI],
    3: [CARDS.PAST, CARDS.FAMILY],
    4: [CARDS.MEDS, CARDS.ALLERGIES],
    5: [CARDS.LIFESTYLE],
  };
  const symptomRx = /\b(pain|dard|दर्द|problem|complaint|swelling|cough|fever|बुखार|khansi|घुटन|घुटने|knee)\b/i;
  return {
    source: 'heuristic',
    assignments: sentences.flatMap((s) => {
      const text = typeof s === 'string' ? s : s.text;
      const step = typeof s === 'string' ? null : s.step;
      const hits = [];
      for (const [candidate, rx, why] of CARD_HINTS) {
        if (rx.test(text)) {
          hits.push({ card: candidate, reason: why, confidence: 0.62 });
        }
      }
      if (!hits.length && stepDefaults[step]) {
        hits.push(...stepDefaults[step].map((card) => ({ card, reason: 'step context fallback', confidence: 0.45 })));
      }
      if (step === 1 && symptomRx.test(text) && !hits.some((h) => h.card === CARDS.CHIEF)) {
        hits.push({ card: CARDS.CHIEF, reason: 'step 1 main problem cue', confidence: 0.55 });
      }
      if (!hits.length) hits.push({ card: CARDS.ADDITIONAL, reason: 'context that did not fit a structured card', confidence: 0.45 });
      const seen = new Set();
      return hits.filter((h) => {
        if (seen.has(h.card)) return false;
        seen.add(h.card);
        return true;
      }).map((h) => ({
        text,
        card: h.card,
        reason: h.reason,
        confidence: h.confidence,
        sentenceId: typeof s === 'string' ? null : s.id,
        step,
      }));
    }).filter((a) => a.text),
  };
}

export async function runRouter({ transcript, forceHeuristic = false } = {}) {
  const sentences = transcript?.sentences || [];
  if (forceHeuristic || process.env.HEALTHER_TEST_MODE === '1') return heuristicRoute(sentences);
  try {
    const routed = await routeIntakeTranscript({ transcript: transcript?.structuredText || transcript?.text || '', lang: transcript?.lang || 'en' });
    const byText = new Map(sentences.map((s) => [s.text.trim().toLowerCase(), s]));
    return {
      source: routed.source || 'openai',
      assignments: (routed.assignments || []).map((a) => {
        const hit = byText.get(String(a.text || '').trim().toLowerCase());
        return { ...a, sentenceId: hit?.id || null, step: hit?.step || null };
      }),
      error: routed.error,
    };
  } catch (e) {
    return { ...heuristicRoute(sentences), source: 'heuristic-error', error: e.message };
  }
}

export function bucketAssignments(assignments = []) {
  const buckets = {};
  for (const card of Object.values(CARDS)) buckets[card] = [];
  for (const a of assignments) {
    if (!buckets[a.card]) buckets[a.card] = [];
    buckets[a.card].push(a);
  }
  return buckets;
}
