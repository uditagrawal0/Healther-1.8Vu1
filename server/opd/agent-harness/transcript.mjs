const STEP_LABELS = {
  1: 'You and your main problem',
  2: 'Problem details',
  3: 'Past and family history',
  4: 'Medicines and allergies',
  5: 'Lifestyle and anything else',
};

export function splitSentences(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function detectLanguage(text, fallback = 'en') {
  const s = String(text || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/\b(haan|nahi|dard|bukhar|ghutn|dawai|tablet|subah|shaam|zyaada|kam)\b/i.test(s)) return 'hinglish';
  return fallback === 'hi' || fallback === 'hinglish' ? fallback : 'en';
}

export function buildTranscriptFromText({ transcript, lang = 'en' } = {}) {
  const text = String(transcript || '').trim();
  const sentences = splitSentences(text).map((sentence, index) => ({
    id: `s${index + 1}`,
    step: null,
    stepLabel: 'Free transcript',
    text: sentence,
  }));
  return {
    text,
    lang: detectLanguage(text, lang),
    sentences,
    source: 'text',
  };
}

export function buildTranscriptFromSteps({ steps = [], lang = 'en' } = {}) {
  const sentences = [];
  const parts = [];
  const structuredParts = [];
  for (const item of steps || []) {
    const step = Number(item.step || item.id);
    const question = String(item.question || item.prompt || '').trim();
    const value = String(item.answer || item.transcript || item.value || '').trim();
    if (!value) continue;
    const label = item.title || STEP_LABELS[step] || `Question ${step || ''}`.trim();
    parts.push(value);
    structuredParts.push([
      `Q${step || '?'} ${label}`,
      question ? `Question: ${question}` : null,
      `Answer: ${value}`,
    ].filter(Boolean).join('\n'));
    for (const sentence of splitSentences(value)) {
      sentences.push({
        id: `s${sentences.length + 1}`,
        step: Number.isFinite(step) ? step : null,
        stepLabel: label,
        question,
        text: sentence,
      });
    }
  }
  const text = parts.join('\n');
  return {
    text,
    structuredText: structuredParts.join('\n\n'),
    lang: detectLanguage(text, lang),
    sentences,
    source: 'intake-steps',
  };
}

export function buildTranscriptFromQR(qr, lang = 'en') {
  const sentences = [];
  const parts = [];
  for (const item of qr?.item || []) {
    const stepMatch = String(item.linkId || '').match(/^step(\d+)/);
    const step = stepMatch ? Number(stepMatch[1]) : null;
    for (const sub of item.item || []) {
      if (sub.linkId && sub.linkId.endsWith('.facts')) continue;
      for (const answer of sub.answer || []) {
        const value = String(answer.valueString || '').trim();
        if (!value) continue;
        parts.push(value);
        for (const sentence of splitSentences(value)) {
          sentences.push({
            id: `s${sentences.length + 1}`,
            step,
            stepLabel: STEP_LABELS[step] || item.text || 'Intake',
            text: sentence,
          });
        }
      }
    }
  }
  const text = parts.join('\n');
  return {
    text,
    lang: detectLanguage(text, lang),
    sentences,
    source: 'questionnaire-response',
  };
}
