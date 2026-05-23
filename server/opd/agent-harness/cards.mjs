import { CARDS, extractCard, regenerateCardDisplay } from '../intake-prompts.mjs';

function joined(assignments = []) {
  return assignments.map((a) => a.text).filter(Boolean).join(' ');
}

function firstMatch(text, rx, group = 1) {
  const m = String(text || '').match(rx);
  return m?.[group] ? String(m[group]).trim() : null;
}

function present(value) {
  return value == null ? null : String(value).trim() || null;
}

function hasPayload(payload) {
  if (!payload || payload.status === 'not_provided') return false;
  if (payload.status === 'absent') return true;
  if (payload.text || payload.doctor || payload.patient) return true;
  if (Array.isArray(payload.items) && payload.items.length) return true;
  return Object.entries(payload).some(([k, v]) => !k.startsWith('_') && k !== 'confidence' && k !== 'status' && !!v);
}

function stepSentences(transcriptBundle, step) {
  return (transcriptBundle?.sentences || [])
    .filter((s) => Number(s.step) === Number(step))
    .map((s) => s.text)
    .filter(Boolean);
}

function allSentences(transcriptBundle) {
  return (transcriptBundle?.sentences || []).map((s) => s.text).filter(Boolean);
}

function dedicatedSentences(card, transcriptBundle) {
  const byStep = {
    [CARDS.PERSONAL]: [1],
    [CARDS.CHIEF]: [1],
    [CARDS.HPI]: [2],
    [CARDS.PAST]: [3],
    [CARDS.FAMILY]: [3],
    [CARDS.MEDS]: [4],
    [CARDS.ALLERGIES]: [4],
    [CARDS.LIFESTYLE]: [5],
  };
  const steps = byStep[card] || [];
  const picked = steps.flatMap((step) => stepSentences(transcriptBundle, step));
  return picked.length ? picked : allSentences(transcriptBundle);
}

function explicitlyAbsent(card, transcriptBundle) {
  const text = dedicatedSentences(card, transcriptBundle).join(' ').toLowerCase();
  if (!text) return false;
  if (card === CARDS.PAST) {
    return /\b(no past|past none|past [^.,;]* no|none family|nil family|none\b|kuch nahi|nothing past|no diabetes no bp|no diabetes,?\s*no bp|no surgery)\b/i.test(text);
  }
  if (card === CARDS.MEDS) {
    const denies = /\b(no medicine|no medicines|no regular medicine|no regular medicines|medicine none|medicines none|none no allergy|none\b|nil\b|koi medicine nahi|kuch medicine nahi|nothing regular)\b/i.test(text);
    const hasDrugCue = /\b(mg|ml|tablet|syrup|insulin|metformin|telmisartan|amlodipine|paracetamol|crocin|ecosprin|thyronorm|losartan|pantoprazole|antibiotic|inhaler|drops?)\b/i.test(text);
    return denies && !hasDrugCue;
  }
  return false;
}

function unknownMedicationMention(transcriptBundle) {
  const text = dedicatedSentences(CARDS.MEDS, transcriptBundle).join(' ').toLowerCase();
  if (!text) return null;
  const hasMedicineCue = /\b(medicine|medicines|tablet|tablets|dawa|davai|meds)\b/i.test(text);
  const unknownCue = /\b(name|names|label|labels)\s+(do not know|don't know|unknown|cannot read|can't read|pata nahi|yaad nahi)|\b(names? nahi pata|naam nahi pata|naam yaad nahi|medicine box|medicines at home in box)\b/i.test(text);
  if (hasMedicineCue && unknownCue) return text;
  return null;
}

function applyExplicitAbsences({ sections, meta, transcriptBundle }) {
  for (const card of [CARDS.PAST, CARDS.MEDS]) {
    const current = sections[card];
    const hasItems = Array.isArray(current?.items) && current.items.length > 0;
    if (hasItems || !explicitlyAbsent(card, transcriptBundle)) continue;
    sections[card] = {
      ...(current || {}),
      items: [],
      confidence: Math.max(current?.confidence || 0, 0.85),
      status: 'absent',
    };
    meta[card] = {
      ...(meta[card] || {}),
      source: `${meta[card]?.source || 'unknown'}+explicit-absence`,
      explicitAbsence: true,
    };
  }
  const unknownMeds = unknownMedicationMention(transcriptBundle);
  const meds = sections[CARDS.MEDS];
  if (unknownMeds && !(Array.isArray(meds?.items) && meds.items.length)) {
    sections[CARDS.MEDS] = {
      ...(meds || {}),
      items: [{ name: 'unknown current medicines; names do not know', dose: null, frequency: null, indication: null }],
      confidence: Math.max(meds?.confidence || 0, 0.65),
      status: 'present',
    };
    meta[CARDS.MEDS] = {
      ...(meta[CARDS.MEDS] || {}),
      source: `${meta[CARDS.MEDS]?.source || 'unknown'}+unknown-medication-evidence`,
      unknownMedicationEvidence: true,
    };
  }
}

function heuristicCard(card, assignments = []) {
  const text = joined(assignments);
  switch (card) {
    case CARDS.PERSONAL: {
      const name = firstMatch(text, /(?:my name is|name is|mera naam|मेरा नाम)\s+([A-Za-z\u0900-\u097F.' -]{2,60})/i);
      const age = firstMatch(text, /(?:age is|i am|i'm|umar|उम्र)\s*(\d{1,3})\s*(?:years?|साल)?/i);
      const phone = firstMatch(text, /((?:\+?91[\s-]?)?[6-9]\d[\d\s-]{7,12}\d)/);
      const locality = firstMatch(text, /(?:from|live in|address|शहर|पता)\s+([A-Za-z\u0900-\u097F.' -]{2,40})/i);
      const payload = {
        name: present(name),
        age: age ? `${age} years` : null,
        sex: firstMatch(text, /\b(male|female|man|woman|other)\b/i),
        phone: present(phone),
        locality: present(locality),
        text: null,
        confidence: text ? 0.55 : 0,
        status: text ? 'present' : 'not_provided',
      };
      return regenerateCardDisplay(card, payload);
    }
    case CARDS.CHIEF: {
      const cleaned = present(text);
      const doctor = cleaned
        ? cleaned
            .replace(/\b(my problem is|i have|main problem is|मेरी समस्या|मुझे)\b/ig, '')
            .replace(/\s+/g, ' ')
            .trim()
        : null;
      return { text: doctor || cleaned, doctor: doctor || cleaned, patient: cleaned, confidence: cleaned ? 0.58 : 0, status: cleaned ? 'present' : 'not_provided' };
    }
    case CARDS.HPI: {
      const duration = firstMatch(text, /(?:since|for|पिछले|से)\s+([A-Za-z0-9\u0900-\u097F ]{2,24})/i)
        || firstMatch(text, /(\d+\s*(?:days?|weeks?|months?|years?|दिन|हफ्ते|महीने|साल))/i);
      const severity = firstMatch(text, /(\d+\s*(?:\/|out of)\s*10|mild|moderate|severe|बहुत|ज्यादा)/i);
      const aggravating = firstMatch(text, /(standing|stairs|walking|sitting|खड़े रहने|सीढ़ी|चलने|बैठने)[^।.!?]*/i, 0);
      const structured = {
        onset: null,
        location: firstMatch(text, /(knee|घुटन[ेो]?|घुटनों)/i, 0),
        character: firstMatch(text, /(sharp|dull|burning|mechanical|तेज|जलन)/i, 0),
        severity: present(severity),
        duration: present(duration),
        aggravating: present(aggravating),
        relieving: firstMatch(text, /(rest|आराम|sitting|बैठने)[^।.!?]*/i, 0),
        associated: null,
        timing: null,
      };
      const payload = { text: present(text), structured, confidence: text ? 0.55 : 0, status: text ? 'present' : 'not_provided' };
      return regenerateCardDisplay(card, payload);
    }
    case CARDS.ALLERGIES: {
      if (!text) return { items: [], text: null, confidence: 0, status: 'not_provided' };
      if (/\b(no allergies|no known allergies|कोई एलर्जी नहीं|एलर्जी नहीं)\b/i.test(text)) {
        return { items: [], text, confidence: 0.65, status: 'absent' };
      }
      return { items: [{ name: text, reaction: null }], text, confidence: 0.45, status: 'present' };
    }
    case CARDS.MEDS:
      return { items: text ? [{ name: text, dose: firstMatch(text, /(\d+\s?mg|\d+\s?मिलीग्राम)/i), frequency: firstMatch(text, /(once daily|twice daily|morning|night|subah|shaam|सुबह|शाम)/i), indication: null }] : [], confidence: text ? 0.45 : 0, status: text ? 'present' : 'not_provided' };
    case CARDS.PAST:
      return { items: text ? [{ condition: text, since: null, status: 'unknown' }] : [], confidence: text ? 0.4 : 0, status: text ? 'present' : 'not_provided' };
    case CARDS.FAMILY:
      return { items: text ? [{ relation: firstMatch(text, /(mother|father|brother|sister|माँ|पिता|भाई|बहन)/i, 0) || 'family', condition: text }] : [], confidence: text ? 0.45 : 0, status: text ? 'present' : 'not_provided' };
    case CARDS.LIFESTYLE:
      return { smoking: null, alcohol: null, exercise: null, sleep: firstMatch(text, /(\d+\s*hours?|नींद[^।.!?]*)/i, 0), diet: null, work: firstMatch(text, /(work|job|काम)[^।.!?]*/i, 0), confidence: text ? 0.4 : 0, status: text ? 'present' : 'not_provided' };
    case CARDS.ADDITIONAL:
      return { items: assignments.map((a) => ({ label: a.reason || 'Additional context', value: a.text, reason: a.reason || 'router additional' })), confidence: assignments.length ? 0.4 : 0, status: assignments.length ? 'present' : 'not_provided' };
    default:
      return { confidence: 0, status: 'not_provided' };
  }
}

export async function runCardExtractors({ buckets, lang = 'en', forceHeuristic = false, transcriptBundle = null } = {}) {
  const sections = {};
  const meta = {};
  for (const [card, assignments] of Object.entries(buckets || {})) {
    const sentences = assignments.map((a) => a.text);
    if (forceHeuristic || process.env.HEALTHER_TEST_MODE === '1') {
      sections[card] = heuristicCard(card, assignments);
      meta[card] = { source: 'heuristic', sentenceCount: assignments.length };
      continue;
    }
    const extracted = await extractCard({ card, sentences, lang });
    const empty = !extracted || extracted.status === 'not_provided' || extracted.error;
    sections[card] = empty && assignments.length ? heuristicCard(card, assignments) : extracted;
    meta[card] = { source: empty && assignments.length ? 'heuristic-fallback' : 'openai', sentenceCount: assignments.length, error: extracted?.error };
  }
  if (!forceHeuristic && process.env.HEALTHER_TEST_MODE !== '1' && transcriptBundle?.sentences?.length) {
    const criticalCards = [
      CARDS.CHIEF,
      CARDS.HPI,
      CARDS.PAST,
      CARDS.FAMILY,
      CARDS.MEDS,
      CARDS.ALLERGIES,
      CARDS.LIFESTYLE,
    ];
    for (const card of criticalCards) {
      const current = sections[card];
      const shouldAlwaysRefresh = card === CARDS.ALLERGIES || card === CARDS.FAMILY;
      if (hasPayload(current) && !shouldAlwaysRefresh) continue;
      const sentences = dedicatedSentences(card, transcriptBundle);
      if (!sentences.length) continue;
      const refreshed = await extractCard({ card, sentences, lang });
      if (hasPayload(refreshed)) {
        sections[card] = refreshed;
        meta[card] = {
          ...(meta[card] || {}),
          source: meta[card]?.source === 'openai' && shouldAlwaysRefresh ? 'openai-step-refresh' : 'openai-step-postpass',
          postpass: true,
          postpassSentenceCount: sentences.length,
          error: refreshed?.error,
        };
      }
    }
  }
  if (transcriptBundle?.sentences?.length) {
    applyExplicitAbsences({ sections, meta, transcriptBundle });
  }
  return { sections, meta };
}
