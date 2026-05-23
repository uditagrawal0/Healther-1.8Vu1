import { detectLanguage } from './transcript.mjs';
import { TIERS, normalizeTier, tierCapabilities } from './modes.mjs';
import { judgePromptSafety } from './prompt-safety.mjs';
import { shouldDeferDimension } from './intake-script.mjs';

const DIMENSIONS = [
  {
    id: 'pain',
    card: 'chief_complaint',
    cues: /(pain|dard|दर्द|घुटन|घुटने|घुटनों|knee|problem)/i,
    complete: /\b(since|for|दिन|हफ्ते|महीने|साल|severity|\/10|worse|better|खड़े|बैठने|कब|कितना|बढ़ता)\b/i,
    en: 'You mentioned pain. If you want, add when it started, how severe it is, or what makes it worse.',
    hi: 'आपने दर्द के बारे में बताया। चाहें तो जोड़ दें कि कब शुरू हुआ, कितना तेज़ है, या किससे बढ़ता है।',
    hinglish: 'Aapne pain bataya. Chahein to add kar dein ki kab start hua, kitna severe hai, ya kis se badhta hai.',
    tier2: {
      en: 'You mentioned knee pain. If relevant, you can add whether there was an injury, swelling, or difficulty bearing weight.',
      hi: 'आपने घुटने के दर्द के बारे में बताया। अगर लागू हो, तो चोट, सूजन, या वजन डालने में दिक्कत के बारे में जोड़ सकते हैं।',
      hinglish: 'Aapne knee pain bataya. Agar relevant ho, injury, swelling, ya weight daalne mein dikkat add kar sakte hain.',
    },
    tier3: {
      en: 'For this knee pain, add any detail you think matters, such as injury, swelling, or whether standing/walking changes it.',
      hi: 'इस घुटने के दर्द के लिए, जो बात आपको ज़रूरी लगे जोड़ें, जैसे चोट, सूजन, या खड़े/चलने से बदलाव।',
      hinglish: 'Is knee pain ke liye jo detail important lage add karein, jaise injury, swelling, ya standing/walking se change.',
    },
  },
  {
    id: 'medicines',
    card: 'current_medications',
    cues: /\b(medicine|medicines|tablet|capsule|दवा|दवाई|गोली)\b/i,
    complete: /\b(\d+\s?mg|dose|morning|night|twice|once|सुबह|शाम|कितनी|कब)\b/i,
    en: 'You mentioned medicines. If you want, add the dose, timing, or why you take them.',
    hi: 'आपने दवाओं के बारे में बताया। चाहें तो dose, timing, या किसलिए लेते हैं, जोड़ दें।',
    hinglish: 'Aapne medicines batayi. Chahein to dose, timing, ya kis liye lete hain, add kar dein.',
    tier2: {
      en: 'You mentioned medicines. If relevant, add dose, timing, frequency, or the reason you take each one.',
      hi: 'आपने दवाओं के बारे में बताया। अगर लागू हो, तो dose, timing, frequency, या किसलिए लेते हैं जोड़ दें।',
      hinglish: 'Aapne medicines batayi. Agar relevant ho, dose, timing, frequency, ya reason add kar dein.',
    },
    tier3: null,
  },
  {
    id: 'allergy',
    card: 'allergies',
    cues: /\b(allerg|एलर्जी)\b/i,
    complete: /\b(reaction|rash|swelling|रिएक्शन|सूजन|दाने)\b/i,
    en: 'You mentioned an allergy. If you want, add what reaction happens.',
    hi: 'आपने allergy के बारे में बताया। चाहें तो उससे क्या reaction होता है, जोड़ दें।',
    hinglish: 'Aapne allergy batayi. Chahein to add kar dein ki kya reaction hota hai.',
    tier2: {
      en: 'You mentioned an allergy. If relevant, add the reaction, how severe it is, or when it last happened.',
      hi: 'आपने allergy के बारे में बताया। अगर लागू हो, तो reaction, severity, या आखिरी बार कब हुआ जोड़ दें।',
      hinglish: 'Aapne allergy batayi. Agar relevant ho, reaction, severity, ya last kab hua add kar dein.',
    },
    tier3: null,
  },
  {
    id: 'personal',
    card: 'personal_information',
    cues: /\b(name|नाम|age|उम्र|phone|mobile|फोन|address|पता)\b/i,
    complete: /\b(name|नाम).*(age|उम्र)|phone|mobile|फोन/i,
    en: 'You shared personal details. If you want, add any missing name, age, phone, or locality.',
    hi: 'आपने personal details बताईं। चाहें तो नाम, उम्र, फोन, या इलाका जो छूट गया हो, जोड़ दें।',
    hinglish: 'Aapne personal details batayi. Chahein to name, age, phone, ya locality add kar dein.',
    tier2: null,
    tier3: null,
  },
  {
    id: 'lifestyle',
    card: 'lifestyle',
    cues: /\b(smok|alcohol|exercise|sleep|diet|work|job|नींद|व्यायाम|काम|शराब)\b/i,
    complete: /\b(hours|daily|weekly|कितनी|कब|रोज|हफ्ते)\b/i,
    en: 'You mentioned lifestyle. If you want, add sleep, work, exercise, smoking, or alcohol details.',
    hi: 'आपने lifestyle के बारे में बताया। चाहें तो नींद, काम, exercise, smoking, या alcohol details जोड़ दें।',
    hinglish: 'Aapne lifestyle bataya. Chahein to sleep, work, exercise, smoking, ya alcohol details add kar dein.',
    tier2: null,
    tier3: null,
  },
];

function promptFor(dimension, lang, tier) {
  if (tier === TIERS.TIER2 && dimension.tier2) {
    if (lang === 'hi') return dimension.tier2.hi;
    if (lang === 'hinglish') return dimension.tier2.hinglish;
    return dimension.tier2.en;
  }
  if (tier === TIERS.TIER3 && dimension.tier3) {
    if (lang === 'hi') return dimension.tier3.hi;
    if (lang === 'hinglish') return dimension.tier3.hinglish;
    return dimension.tier3.en;
  }
  if (lang === 'hi') return dimension.hi;
  if (lang === 'hinglish') return dimension.hinglish;
  return dimension.en;
}

export function suggestFollowup({ transcript, lang = 'en', step = null, tier = TIERS.TIER1, askedDimensions = [] } = {}) {
  const text = String(transcript || '').trim();
  if (!text) return { prompt: null, reason: 'empty-transcript', safety: 'not-needed' };
  const detected = detectLanguage(text, lang);
  const t = normalizeTier(tier);
  const caps = tierCapabilities(t);
  const alreadyAsked = new Set((askedDimensions || []).map((d) => String(d)));
  for (const dimension of DIMENSIONS) {
    if (!dimension.cues.test(text)) continue;
    if (alreadyAsked.has(dimension.id)) {
      return {
        prompt: null,
        tier: t,
        dimension: dimension.id,
        reason: 'already-asked-or-skipped',
        safety: 'not-needed',
        language: detected,
        step,
        provenanceIfAnswered: caps.provenanceIfAnswered,
      };
    }
    const defer = shouldDeferDimension({ dimension: dimension.id, step });
    if (defer) {
      return {
        prompt: null,
        tier: t,
        dimension: dimension.id,
        reason: 'covered-by-upcoming-script-step',
        deferredTo: defer,
        safety: 'not-needed',
        language: detected,
        step,
        provenanceIfAnswered: caps.provenanceIfAnswered,
      };
    }
    if (dimension.complete.test(text) && t === TIERS.TIER1) continue;
    const prompt = promptFor(dimension, detected, t);
    const safetyDecision = judgePromptSafety({
      prompt,
      transcript: text,
      tier: t,
      dimension: dimension.id,
      proposedBy: t === TIERS.TIER3 ? 'model-proposed-lab-heuristic' : 'planner',
    });
    if (!safetyDecision.allowed) {
      return {
        prompt: null,
        tier: t,
        dimension: dimension.id,
        reason: `blocked-${dimension.id}`,
        safety: 'blocked',
        safetyDecision,
        blockedAlternatives: [prompt],
        provenanceIfAnswered: caps.provenanceIfAnswered,
        language: detected,
        step,
      };
    }
    return {
      prompt,
      tier: t,
      dimension: dimension.id,
      card: dimension.card,
      reason: t === TIERS.TIER1
        ? `Patient introduced ${dimension.id}; grouped neutral completion prompt.`
        : t === TIERS.TIER2
          ? `Patient introduced ${dimension.id}; protocol-scoped prompt passed safety.`
          : `Patient introduced ${dimension.id}; model-proposed lab prompt passed safety.`,
      language: detected,
      step,
      skippable: true,
      provenanceIfAnswered: caps.provenanceIfAnswered,
      safety: safetyDecision.allowed ? 'safe' : 'blocked',
      safetyDecision,
      whyThisQuestion: safetyDecision.reasons,
      blockedAlternatives: [],
    };
  }
  return { prompt: null, tier: t, reason: 'no-safe-gap-detected', safety: 'not-needed', language: detected, step, provenanceIfAnswered: caps.provenanceIfAnswered };
}
