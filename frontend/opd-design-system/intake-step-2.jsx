// Real voice-first intake. The mic state machine here is driven by
// `OPDVoice.create(...)` (frontend/shared/opd-voice.js). Per-step autosave
// goes to POST /api/v1/opd/encounters/:id/intake/step/:n; final submit at
// step 5 hits /intake/extract.
const { useState, useEffect, useMemo, useRef } = React;

// ─── Backend helpers (token + encounter come from OPDBridge.meta) ──
function ctxFromBridge() {
  try {
    const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
    const params = new URLSearchParams(window.location.search);
    const token = meta.token || params.get('token') || '';
    const encounterId = meta.encounterId
      || window.OPDBridge?.intake?.encounterId
      || window.OPDBridge?.encounter?.encounter?.id
      || '';
    const m = window.location.pathname.match(/\/intake\/step\/(\d+)/);
    const step = m ? Math.max(1, Math.min(5, parseInt(m[1], 10))) : 2;
    return { token, encounterId, step };
  } catch (e) { return { token: '', encounterId: '', step: 2 }; }
}

async function postIntakeStep({ encounterId, token, step, text, lang, durationMs, replace }) {
  if (!encounterId || !token || !text) return null;
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/step/${step}?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang, durationMs: durationMs || 0, replace: !!replace }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}

async function postIntakeExtract({ encounterId, token }) {
  if (!encounterId || !token) return null;
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/extract?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}

async function postLiveExtract({ encounterId, token, step, text, lang, allAtOnce }) {
  if (!token || !text) return null;
  // The live-extract route only verifies the token signature, so an empty
  // encounterId is fine — IPD's /api/v1/ai/extract works the same way.
  const encId = encounterId || 'demo';
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encId)}/intake/live-extract?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: text, step: allAtOnce ? 'all' : step, lang }),
    });
    // Try to read the body even on non-2xx — the server now always returns
    // `{ ok: true, facts: [...] }` even when the LLM errored, so a 5xx
    // body that parses cleanly is still useful. Only fall through to
    // `null` when the body isn't valid JSON or `facts` is missing.
    let body = null;
    try { body = await r.json(); } catch (_) { body = null; }
    if (body && Array.isArray(body.facts)) return body;
    return null;
  } catch (e) { return null; }
}

// localStorage cache key so a refresh restores what the user said even before
// the server round-trip completes. Keyed by encounter + step so multiple
// patients on the same browser don't collide.
//
// CRITICAL: If `encounterId` is falsy we refuse to cache at all (no `unknown`
// fallback). Otherwise every no-token visit would share one bucket and the
// previous patient's text would leak into the next session — which is exactly
// the "it keeps displaying the previous one" bug we used to ship.
function cacheKey(encounterId, step) {
  if (!encounterId) return '';
  return `healther.opd.intake.${encounterId}.step${step}`;
}
function loadCachedText(encounterId, step) {
  const k = cacheKey(encounterId, step);
  if (!k) return '';
  try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; }
}
function saveCachedText(encounterId, step, text) {
  const k = cacheKey(encounterId, step);
  if (!k) return;
  try { window.localStorage.setItem(k, text); } catch (e) {}
}
// Live facts cache: same idea as the transcript cache.
function factsCacheKey(encounterId, step) {
  if (!encounterId) return '';
  return `healther.opd.intake.${encounterId}.step${step}.facts`;
}
function loadCachedFacts(encounterId, step) {
  const k = factsCacheKey(encounterId, step);
  if (!k) return [];
  try {
    const raw = window.localStorage.getItem(k);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}
function saveCachedFacts(encounterId, step, facts) {
  const k = factsCacheKey(encounterId, step);
  if (!k) return;
  try { window.localStorage.setItem(k, JSON.stringify(facts || [])); } catch (e) {}
}
// One-shot legacy cleanup: prior builds wrote to `healther.opd.intake.unknown.*`
// whenever a patient opened the page without a magic-link token. Those entries
// silently leaked into the next session. Purge them on load so the bug can't
// resurface for anyone upgrading.
(function purgeLegacyUnknownBucket() {
  try {
    const ls = window.localStorage;
    if (!ls) return;
    const stale = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.indexOf('healther.opd.intake.unknown.') === 0) stale.push(k);
    }
    stale.forEach((k) => { try { ls.removeItem(k); } catch (e) {} });
  } catch (e) {}
})();
function loadBridgeStepText(step) {
  try {
    const rows = window.OPDBridge?.encounter?.verbatim || [];
    const row = rows.find((x) => x.stepId === `step${step}`);
    return row?.text || '';
  } catch (e) { return ''; }
}
function initialStepText(encounterId, step) {
  return loadCachedText(encounterId, step) || loadBridgeStepText(step);
}
function formatClock(msOrSec) {
  const total = Math.max(0, Math.floor(msOrSec > 1000 ? msOrSec / 1000 : msOrSec));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
function mergeFacts(prev, next) {
  const out = Array.isArray(prev) ? [...prev] : [];
  for (const f of (next || [])) {
    if (!f?.label || !f?.value) continue;
    const idx = out.findIndex((x) => String(x.label).toLowerCase() === String(f.label).toLowerCase());
    if (idx >= 0) out[idx] = { ...out[idx], ...f, justAdded: out[idx].value !== f.value };
    else out.push({ ...f, justAdded: true });
  }
  return out.slice(0, 10);
}

    // Fallback-only: real STT happens at runtime via frontend/shared/opd-voice.js.
    // This const exposes the demo transcript through OPDBridge so a backend
    // payload can preview-fill the screen during design QA; the live mic will
    // overwrite these on play.
    const STEP2_FALLBACK = (window.OPDBridge && window.OPDBridge.pick)
      ? OPDBridge.pick('encounter.consult.transcript', {
          transcriptHi: '"मेरे दाएँ ghutne mein 6 mahine se dard hai. पहले हल्का था, अब सीढ़ी चढ़ने में बहुत बढ़ जाता है। सुबह उठते वक़्त akadan भी रहती है।"',
          transcriptEn: '"Right ghutne mein 6 months se dard. Pehle halka tha, now climbing stairs makes it much worse. Subah uthte waqt akadan bhi rehti hai."',
          duration: '0:38',
          liveCaptionHi: 'मेरे दाएँ ghutne mein 6 mahine se dard',
          liveCaptionEn: 'Right ghutne mein 6 months se dard',
        })
      : {
          transcriptHi: '"मेरे दाएँ ghutne mein 6 mahine se dard hai. पहले हल्का था, अब सीढ़ी चढ़ने में बहुत बढ़ जाता है। सुबह उठते वक़्त akadan भी रहती है।"',
          transcriptEn: '"Right ghutne mein 6 months se dard. Pehle halka tha, now climbing stairs makes it much worse. Subah uthte waqt akadan bhi rehti hai."',
          duration: '0:38',
          liveCaptionHi: 'मेरे दाएँ ghutne mein 6 mahine se dard',
          liveCaptionEn: 'Right ghutne mein 6 months se dard',
        };

    const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
      "lang": "hi",
      "state": "recording",
      "offline": false,
      "painLevel": 7
    }/*EDITMODE-END*/;

    // ─── Copy (hi + en) ─────────────────────────────────────────
    const COPY = {
      hi: {
        saveExit: 'सहेजें · बंद करें',
        hintTitle: 'मदद के लिए',
        modeSpeak: 'बोलें',
        modeType: 'लिखें',
        speakIdleTitle: 'रिकॉर्ड करने के लिए दबाएँ',
        speakIdleBody: 'हिन्दी, अंग्रेज़ी या दोनों मिलाकर बोल सकती हैं',
        recBadge: 'रिकॉर्ड हो रहा है',
        tapToStop: 'रोकने के लिए दबाएँ',
        listeningLabel: 'सुन रहे हैं',
        playLabel: 'सुनें',
        pauseLabel: 'रोकें',
        redoLabel: 'और रिकॉर्ड करें',
        replaceLabel: 'पुराना हटाकर फिर बोलें',
        reviewLabel: 'सुधारें',
        textareaHelper: 'कम से कम कुछ शब्द',
        painTitle: 'अभी कितना दर्द है?',
        painNone: 'कुछ नहीं', painSome: 'थोड़ा', painMid: 'सहन हो जाए', painBad: 'बहुत', painWorst: 'सबसे ज़्यादा',
        offlineSaved: 'फ़ोन पर सहेजा गया · नेट आते ही भेज देंगे',
        savedLocal: 'सहेजा गया',
        next: 'आगे बढ़ें',
        aiTranscript: 'AI · लाइव इनटेक सारांश',
        aiHint: 'AI ने सुनकर लिखा। ज़रूरत हो तो आप बदल सकती हैं।',
        aiPopulating: 'AI सारांश बना रहा है...',
        factsWaiting: 'बोलना शुरू करें। AI जानकारी अपने-आप निकाल देगा।',
        factsNoneYet: 'अभी कोई साफ जानकारी नहीं निकली। थोड़ा और बोलें।',
        factsOffline: 'AI extraction अभी नहीं चल पाया। transcript सेव हो गया है।',
        transcriptLabel: 'लाइव transcript',
        liveListening: 'सुन रहे हैं...',
        stopInline: 'रिकॉर्डिंग रोकें',
        noAudio: 'रिकॉर्डिंग अभी उपलब्ध नहीं है',
        saveModalTitle: 'आपकी जानकारी सहेज दी गई',
        saveModalBody: 'आप इसी WhatsApp लिंक से बाद में फिर शुरू कर सकती हैं। अभी तक की जानकारी डॉक्टर के लिए सुरक्षित है।',
        saveModalResume: 'यहीं जारी रखें',
        saveModalExit: 'लैंडिंग पर जाएँ',
        allAtOnceTitle: 'सब कुछ एक साथ बोलें',
        allAtOnceBody: 'पाँचों हिस्सों की जानकारी एक ही रिकॉर्डिंग में बता सकती हैं।',
        allAtOnceCta: 'शुरू करें',
        allAtOnceStepLabel: 'एक बार में',
        allAtOnceStepName: 'पूरी जानकारी',
        allAtOncePrompt: 'एक बार में अपनी पूरी जानकारी बताइए',
        allAtOncePromptSub: 'नाम, उम्र, फ़ोन/इलाका, मुख्य समस्या, कब से है, पुरानी/परिवार की बीमारी, दवाइयाँ, एलर्जी, आदतें और डॉक्टर को जो भी बताना हो।',
        allAtOnceHint: 'आराम से बोलिए। कुछ छूट जाए तो बाद में फिर बोल सकती हैं।',
        steps: [
          {
            stepName: 'परिचय + समस्या',
            prompt: 'अपना परिचय और मुख्य समस्या बताइए',
            promptSub: 'नाम, उम्र, फ़ोन या इलाका, और आज किस तकलीफ़ के लिए OPD आई हैं।',
            hintBody: 'नाम · उम्र · फ़ोन/इलाका · मुख्य तकलीफ़ · कितने समय से है',
            textareaPlaceholder: 'जैसे: मेरा नाम सुमन है, उम्र 42 साल, घुटने में दर्द है...',
            liveCaption: 'मेरा नाम सुमन है, घुटने में दर्द है',
            transcriptText: '"मेरा नाम सुमन है, उम्र 42 साल है। मैं जोधपुर से हूँ। दाएँ घुटने में दर्द है।"',
            transcriptDuration: '0:30',
            showPain: true,
          },
          {
            stepName: 'समस्या का विवरण',
            prompt: 'समस्या की थोड़ी जानकारी दीजिए',
            promptSub: 'कब शुरू हुई, कहाँ होती है, कितनी ज़्यादा है, और किससे बढ़ती या घटती है।',
            hintBody: 'कब शुरू हुई · कहाँ होती है · दर्द/जलन/सुन्नपन · क्या बढ़ाता है · क्या आराम देता है',
            textareaPlaceholder: 'जैसे: सीढ़ी चढ़ने पर दर्द बढ़ता है...',
            liveCaption: 'सीढ़ी चढ़ने पर दर्द बढ़ता है',
            transcriptText: '"छह महीने से है। सीढ़ी चढ़ने में दर्द बढ़ जाता है। सुबह अकड़न रहती है।"',
            transcriptDuration: '0:35',
            showPain: true,
          },
          {
            stepName: 'पुरानी और परिवार की बीमारी',
            prompt: 'पुरानी बीमारी और परिवार का इतिहास बताइए',
            promptSub: 'डायबिटीज़, BP, अस्थमा, ऑपरेशन, भर्ती, और परिवार में कोई बड़ी बीमारी।',
            hintBody: 'पुरानी बीमारी · ऑपरेशन/भर्ती · माँ/पिता/भाई/बहन में डायबिटीज़/BP/दिल की बीमारी',
            textareaPlaceholder: 'जैसे: मुझे BP है, माँ को डायबिटीज़ थी...',
            liveCaption: 'माँ को डायबिटीज़ थी',
            transcriptText: '"मुझे BP है। कोई ऑपरेशन नहीं हुआ। माँ को डायबिटीज़ थी।"',
            transcriptDuration: '0:35',
            showPain: false,
          },
          {
            stepName: 'दवाइयाँ और एलर्जी',
            prompt: 'दवाइयाँ और एलर्जी बताइए',
            promptSub: 'अभी कौन सी दवा लेती हैं, dose या समय अगर पता हो, और कोई allergy/reaction।',
            hintBody: 'दवा का नाम · dose/समय · किसलिए लेती हैं · दवा/खाने की एलर्जी · reaction',
            textareaPlaceholder: 'जैसे: Telma 40 सुबह लेती हूँ, कोई एलर्जी नहीं...',
            liveCaption: 'कोई एलर्जी नहीं',
            transcriptText: '"Telma 40 रोज़ सुबह लेती हूँ। कोई एलर्जी नहीं है।"',
            transcriptDuration: '0:35',
            showPain: false,
          },
          {
            stepName: 'जीवनशैली',
            prompt: 'अपनी आदतें और बाकी ज़रूरी बातें बताइए',
            promptSub: 'धूम्रपान, शराब, व्यायाम, नींद, कामकाज या कोई और बात जो डॉक्टर को पता होनी चाहिए।',
            hintBody: 'धूम्रपान · शराब · व्यायाम · नींद · रोज़ का काम · कोई और चिंता',
            textareaPlaceholder: 'जैसे: धूम्रपान नहीं, रोज़ थोड़ा चलती हूँ...',
            liveCaption: 'धूम्रपान नहीं',
            transcriptText: '"धूम्रपान नहीं करती। कभी-कभी टहलती हूँ।"',
            transcriptDuration: '0:22',
            showPain: false,
          },
        ],
      },
      en: {
        saveExit: 'Save & exit',
        hintTitle: 'To help you',
        modeSpeak: 'Speak',
        modeType: 'Type',
        speakIdleTitle: 'Tap to record',
        speakIdleBody: 'Speak in Hindi, English, or mix both',
        recBadge: 'Recording',
        tapToStop: 'Tap to stop',
        listeningLabel: 'Listening',
        playLabel: 'Listen',
        pauseLabel: 'Pause',
        redoLabel: 'Record more',
        replaceLabel: 'Replace answer',
        reviewLabel: 'Edit',
        textareaHelper: 'A few words is enough',
        painTitle: 'Pain right now?',
        painNone: 'None', painSome: 'A little', painMid: 'Bearable', painBad: 'Bad', painWorst: 'Worst',
        offlineSaved: 'Saved on your phone — will send when connected',
        savedLocal: 'Saved',
        next: 'Continue',
        aiTranscript: 'AI · live intake summary',
        aiHint: 'AI listened and wrote this. Edit if needed.',
        aiPopulating: 'Populating AI summary...',
        factsWaiting: 'Start speaking. AI will pull out the details automatically.',
        factsNoneYet: 'No clear intake facts yet. Keep speaking naturally.',
        factsOffline: 'AI extraction could not run yet. The transcript is saved.',
        transcriptLabel: 'Live transcript',
        liveListening: 'Listening...',
        stopInline: 'Stop recording',
        noAudio: 'Recording is not available yet',
        saveModalTitle: 'Your intake is saved',
        saveModalBody: 'You can resume later from the same WhatsApp link. Everything shared so far is saved for the doctor.',
        saveModalResume: 'Continue here',
        saveModalExit: 'Go to landing',
        allAtOnceTitle: 'Say everything at once',
        allAtOnceBody: 'You can cover all five sections in one recording if that feels easier.',
        allAtOnceCta: 'Start',
        allAtOnceStepLabel: 'All at once',
        allAtOnceStepName: 'Full intake',
        allAtOncePrompt: 'Tell us everything in one recording',
        allAtOncePromptSub: 'Include personal details, main problem, problem details, past and family history, medicines, allergies, lifestyle, and anything else for the doctor.',
        allAtOnceHint: 'Speak naturally. You can add more after the AI summary if anything is missed.',
        steps: [
          {
            stepName: 'Intro + problem',
            prompt: 'Tell us about you and the main problem',
            promptSub: 'Name, age, phone or area, and the main problem you came for today.',
            hintBody: 'Name · age · phone/area · main problem · how long it has been happening',
            textareaPlaceholder: 'For example: My name is Suman, I am 42, I have knee pain...',
            liveCaption: 'My name is Suman and I have knee pain',
            transcriptText: '"My name is Suman, I am 42. I live in Jodhpur. I have right knee pain."',
            transcriptDuration: '0:30',
            showPain: true,
          },
          {
            stepName: 'Problem details',
            prompt: 'Tell us the problem details',
            promptSub: 'When it started, where it is, severity, and what makes it better or worse.',
            hintBody: 'When it started · where it hurts · sharp/dull/tingling · what worsens it · what helps',
            textareaPlaceholder: 'For example: Climbing stairs makes it worse...',
            liveCaption: 'Climbing stairs makes it worse',
            transcriptText: '"It has been six months. Climbing stairs makes it much worse. I also feel stiffness in the morning."',
            transcriptDuration: '0:35',
            showPain: true,
          },
          {
            stepName: 'Past + family history',
            prompt: 'Tell us past and family history',
            promptSub: 'Long-term illnesses, surgeries, hospital visits, and important family illnesses.',
            hintBody: 'Past conditions · surgeries/admissions · diabetes/BP/heart disease in mother/father/siblings',
            textareaPlaceholder: 'For example: I have BP, no surgery, my mother had diabetes...',
            liveCaption: 'My mother had diabetes',
            transcriptText: '"I have BP. No surgery. My mother had diabetes."',
            transcriptDuration: '0:35',
            showPain: false,
          },
          {
            stepName: 'Medicines + allergies',
            prompt: 'Tell us medicines and allergies',
            promptSub: 'Current medicines, dose or timing if you know it, and any allergies or reactions.',
            hintBody: 'Medicine name · dose/timing · why you take it · drug/food allergy · reaction',
            textareaPlaceholder: 'For example: Telma 40 every morning, no allergies...',
            liveCaption: 'No allergies',
            transcriptText: '"I take Telma 40 every morning. No known allergies."',
            transcriptDuration: '0:35',
            showPain: false,
          },
          {
            stepName: 'Lifestyle + other',
            prompt: 'Tell us habits and anything else',
            promptSub: 'Smoking, alcohol, exercise, sleep, work/activity, or anything else the doctor should know.',
            hintBody: 'Smoking · alcohol · exercise · sleep · daily work · any other concern',
            textareaPlaceholder: 'For example: I do not smoke, I walk sometimes...',
            liveCaption: 'I do not smoke',
            transcriptText: '"I do not smoke. I walk sometimes."',
            transcriptDuration: '0:22',
            showPain: false,
          },
        ],
      },
    };

    function copyFor(lang, step, allAtOnce) {
      const base = COPY[lang] || COPY.en;
      if (allAtOnce) {
        return {
          ...base,
          stepLabel: base.allAtOnceStepLabel,
          stepName: base.allAtOnceStepName,
          prompt: base.allAtOncePrompt,
          promptSub: base.allAtOncePromptSub,
          hintBody: base.allAtOnceHint,
          textareaPlaceholder: base.allAtOncePromptSub,
          liveCaption: base.allAtOncePromptSub,
          transcriptText: '',
          transcriptDuration: '0:00',
          showPain: false,
        };
      }
      const s = base.steps[Math.max(0, Math.min(4, step - 1))];
      return {
        ...base,
        ...s,
        stepLabel: lang === 'hi' ? `चरण ${step} / 5` : `Step ${step} of 5`,
      };
    }

    // ─── Icons (Lucide, 1.5 px stroke) ──────────────────────────
    const I = {
      back: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 19 5 12 11 5"/></svg>,
      arrow: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 5 19 12 13 19"/></svg>,
      check: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
      mic: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>,
      keyboard: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M6 10h0M10 10h0M14 10h0M18 10h0M6 14h0M18 14h0M10 14h4"/></svg>,
      bulb: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14a5 5 0 1 0-6.18 0"/><path d="M12 14v4"/></svg>,
      stop: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>,
      play: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>,
      redo: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="21 8 21 3 16 3"/><path d="M21 3l-7 7"/><path d="M21 12a9 9 0 1 1-9-9"/></svg>,
      pencil: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>,
      cloud: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>,
      cloudOff: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6"/><path d="M5 5a8 8 0 0 0 4 15h9"/><line x1="1" y1="1" x2="23" y2="23"/></svg>,
      sparkles: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 4.6L19 9l-4.6 1.9L12 16l-1.9-4.6L5 9l4.6-1.9z" fill="currentColor" fillOpacity="0.15"/></svg>,
    };

    // ─── iOS status bar (Lite — Dynamic Island + time + signal) ─
    function StatusBar() {
      return (
        <div style={{
          height: 54, padding:'18px 28px 0', display:'flex', alignItems:'center',
          justifyContent:'space-between', position:'relative', flex:'none',
          fontFamily:'-apple-system, system-ui',
        }}>
          <div style={{ fontSize:15, fontWeight:600, color:'var(--text-primary)', minWidth:50 }}>9:41</div>
          <div style={{
            position:'absolute', top:11, left:'50%', transform:'translateX(-50%)',
            width:120, height:34, borderRadius:24, background:'#000',
          }}/>
          <div style={{ display:'flex', alignItems:'center', gap:6, color:'var(--text-primary)' }}>
            <svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="0.6" fill="currentColor"/><rect x="4.5" y="5" width="3" height="6" rx="0.6" fill="currentColor"/><rect x="9" y="2.5" width="3" height="8.5" rx="0.6" fill="currentColor"/><rect x="13.5" y="0" width="3" height="11" rx="0.6" fill="currentColor"/></svg>
            <svg width="25" height="11" viewBox="0 0 25 12"><rect x="0.5" y="0.5" width="21" height="11" rx="3" stroke="currentColor" strokeOpacity="0.4" fill="none"/><rect x="2" y="2" width="18" height="8" rx="1.6" fill="currentColor"/><rect x="22.4" y="4" width="1.6" height="4" rx="0.6" fill="currentColor" fillOpacity="0.4"/></svg>
          </div>
        </div>
      );
    }

    // ─── Top strip: back + progress dots + save&exit ────────────
    function TopStrip({ t, step = 2, total = 5, onBack, onSaveExit }) {
      return (
        <div style={{ background:'var(--bg-surface)', borderBottom:'1px solid var(--border-subtle)', flex:'none' }}>
          <div style={{ display:'flex', alignItems:'center', height:48, padding:'0 4px' }}>
            <button aria-label="Back" onClick={onBack} style={{
              width:44, height:44, border:'none', background:'transparent',
              color:'var(--text-primary)', cursor:'pointer',
              display:'flex', alignItems:'center', justifyContent:'center',
            }}>{I.back(22)}</button>
            <div style={{ flex:1, textAlign:'center' }}>
              <div style={{ font:`600 13px/1 inherit`, color:'var(--text-secondary)' }}>{t.stepLabel}</div>
              <div style={{ font:`400 11px/1 inherit`, color:'var(--text-tertiary)', marginTop:3 }}>{t.stepName}</div>
            </div>
            <button onClick={onSaveExit} style={{
              background:'transparent', border:'none', color:'var(--primary-600)',
              font:`600 13px/1 inherit`, padding:'12px 14px',
              cursor:'pointer', minHeight:44,
            }}>{t.saveExit}</button>
          </div>
          <ProgressDots step={step} total={total} />
        </div>
      );
    }

    function ProgressDots({ step, total }) {
      return (
        <div style={{ display:'flex', alignItems:'center', gap:6, padding:'2px 20px 14px' }}>
          {Array.from({ length: total }).map((_, i) => {
            const n = i + 1;
            const done = n < step;
            const current = n === step;
            let s;
            if (done)        s = { background:'var(--primary-600)' };
            else if (current) s = { background:'var(--primary-600)', opacity:1 };
            else              s = { background:'var(--border-subtle)' };
            return (
              <div key={n} style={{
                flex: current ? 2.2 : 1, height: 6, borderRadius: 999,
                transition: 'flex 200ms ease',
                ...s,
              }}/>
            );
          })}
        </div>
      );
    }

    // ─── Prompt block ───────────────────────────────────────────
    // Tiny info dot — replaces the previous chunky "To help you" disclosure.
    // Tap to toggle a small popover with the same hint copy. Inline by the
    // step title so it never steals visual weight from the prompt.
    function HintInfo({ t, lang }) {
      const [open, setOpen] = useState(false);
      return (
        <span style={{ position:'relative', display:'inline-flex', verticalAlign:'middle' }}>
          <button
            aria-label={t.hintTitle}
            onClick={() => setOpen((v) => !v)}
            style={{
              width:22, height:22, borderRadius:'50%',
              border:'1px solid rgba(232,161,61,0.45)',
              background:'var(--ai-bg)', color:'var(--ai-text)',
              cursor:'pointer', padding:0, display:'inline-flex',
              alignItems:'center', justifyContent:'center',
              font:'700 12px/1 var(--font-en)',
            }}>i</button>
          {open && (
            <span
              role="tooltip"
              onClick={() => setOpen(false)}
              style={{
                // Anchor to the right edge of the 'i' button and grow LEFT
                // so the tooltip never punches through the right side of
                // the iPhone frame regardless of where the title wraps.
                position:'absolute', top:28, right:-4,
                width:'min(260px, 78vw)',
                padding:'10px 12px', zIndex:6,
                background:'var(--ai-bg)',
                borderRight:'3px solid var(--ai-border)',
                borderRadius:'10px 0 0 10px',
                boxShadow:'0 8px 20px rgba(15,31,44,0.12)',
                font:`400 13px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                color:'var(--ai-text)',
                whiteSpace:'normal',
              }}>{t.hintBody}</span>
          )}
        </span>
      );
    }

    function Prompt({ t, lang, showAllAtOnce, onAllAtOnce }) {
      // Glue the hint 'i' to the last word of the title with a
      // zero-width space, so the icon never wraps onto its own line
      // (Step 4 'medicines' did exactly that before — see screenshot
      // 2026-05-16 5:30 PM). The h1 keeps `display:block` so the title
      // can wrap naturally between words, but the icon is anchored to
      // the last word via `white-space: nowrap` on its inline group.
      const words = String(t.prompt || '').trim().split(/\s+/);
      const lastWord = words.pop() || '';
      const leadWords = words.join(' ');
      return (
        <div style={{ padding:'18px 22px 8px' }}>
          <h1 style={{
            font:`600 22px/1.3 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
            color:'var(--text-primary)', margin:0, letterSpacing:'-0.005em',
          }}>
            {leadWords ? leadWords + ' ' : ''}
            <span style={{ whiteSpace:'nowrap' }}>
              {lastWord}
              <span style={{ display:'inline-block', width:6 }}/>
              <HintInfo t={t} lang={lang}/>
            </span>
          </h1>
          <p style={{ font:`400 15px/1.5 inherit`, color:'var(--text-secondary)', margin:'8px 0 0' }}>
            {t.promptSub}
          </p>
          {showAllAtOnce && (
            <button onClick={onAllAtOnce} style={{
              width:'100%', marginTop:12, minHeight:46, padding:'0 12px',
              display:'flex', alignItems:'center', gap:10, textAlign:'left',
              background:'var(--primary-50)', color:'var(--primary-700)',
              border:'1px solid var(--primary-100)', borderRadius:14,
              cursor:'pointer',
            }}>
              <span style={{
                width:28, height:28, borderRadius:'50%', background:'var(--primary-600)',
                color:'#fff', display:'inline-flex', alignItems:'center', justifyContent:'center', flex:'none',
              }}>{I.mic(14)}</span>
              <span style={{ flex:1, minWidth:0 }}>
                <span style={{
                  display:'block', font:`700 14px/1.25 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                  whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis',
                }}>{t.allAtOnceTitle}</span>
              </span>
              <span style={{ font:`700 12px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`, flex:'none' }}>{t.allAtOnceCta} {I.arrow(12)}</span>
            </button>
          )}
        </div>
      );
    }

    // ─── Speak / Type segmented toggle ─────────────────────────
    function ModeToggle({ mode, onChange, t }) {
      const seg = (key, label, icon) => {
        const sel = mode === key;
        return (
          <button onClick={() => onChange(key)} style={{
            flex:1, height:44, border:'none', cursor:'pointer',
            background: sel ? 'var(--bg-surface)' : 'transparent',
            color: sel ? 'var(--text-primary)' : 'var(--text-tertiary)',
            borderRadius:10,
            display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
            font:`600 14px/1 inherit`,
            boxShadow: sel ? '0 1px 2px rgba(15,31,44,0.08)' : 'none',
            transition:'background 160ms ease, color 160ms ease',
          }}>
            <span style={{ display:'inline-flex', color: sel ? 'var(--primary-600)' : 'inherit' }}>{icon}</span>
            <span>{label}</span>
          </button>
        );
      };
      return (
        <div style={{ padding:'0 20px' }}>
          <div style={{
            display:'flex', background:'var(--bg-sunken)',
            borderRadius:12, padding:4, gap:4,
          }}>
            {seg('speak', t.modeSpeak, I.mic(17))}
            {seg('type',  t.modeType,  I.keyboard(17))}
          </div>
        </div>
      );
    }

    // ─── Speak panel — driven by state: idle | recording | done ─
    function SpeakPanel({ state, t, lang, onStart, onStop, onRedo }) {
      if (state === 'idle')     return <SpeakIdle t={t} onStart={onStart}/>;
      if (state === 'recording')return <SpeakRecording t={t} lang={lang} onStop={onStop}/>;
      return <SpeakDone t={t} lang={lang} onRedo={onRedo}/>;
    }

    /**
     * Single record control that morphs across three phases:
     *
     *   idle        — large blue circle with a mic icon.
     *   connecting  — same size, deeper red, scale-pulse so the user feels
     *                 that the tap registered immediately while OPDVoice
     *                 is still negotiating mic permission + the Deepgram
     *                 websocket (~500–1800 ms of latency we want to hide).
     *   recording   — widens to a full-width pill with a stop square, the
     *                 elapsed timer, and a tiny waveform.
     *
     * All visual changes are driven by the `phase` prop and animated with
     * a single set of CSS transitions on the SAME DOM element, so the
     * transition is smooth instead of the old element-swap snap.
     */
    function MorphRecordButton({ phase, t, lang, onStart, onStop, elapsed = 0, level = 0 }) {
      const isIdle = phase === 'idle';
      const isConnecting = phase === 'connecting';
      const isRecording = phase === 'recording';
      const expanded = isConnecting || isRecording;
      const handleClick = () => {
        if (isIdle) onStart && onStart();
        else if (isRecording) onStop && onStop();
      };
      const ariaLabel = isRecording ? (t.stopBadge || 'Stop') : t.speakIdleTitle;
      const elapsedLabel = `${String(Math.floor(elapsed / 60)).padStart(2,'0')}:${String(elapsed % 60).padStart(2,'0')}`;
      return (
        // Tightened from 22px → 10px top padding so the mic doesn't sit
        // half a screen below the prompt. The earlier spacing left a big
        // empty band between the Speak/Type toggle and the mic on every
        // step (see screenshot 2026-05-16 5:30 PM on Step 4).
        <div style={{ padding:'10px 20px 0', textAlign:'center' }}>
          <button
            onClick={handleClick}
            disabled={isConnecting}
            aria-label={ariaLabel}
            style={{
              // Width/height/radius/colors all transition on the same
              // element. We swap content inside via opacity cross-fade.
              width: expanded ? '100%' : 104,
              maxWidth: expanded ? 360 : 104,
              height: expanded ? 72 : 104,
              borderRadius: expanded ? 18 : '50%',
              border: 'none',
              background: isRecording
                ? 'var(--recording, #d93025)'
                : isConnecting
                  ? 'var(--recording, #d93025)'
                  : 'var(--primary-600)',
              color: '#fff',
              cursor: isConnecting ? 'progress' : 'pointer',
              boxShadow: isRecording
                ? '0 10px 26px rgba(217,48,37,0.32), 0 2px 6px rgba(217,48,37,0.22)'
                : isConnecting
                  ? '0 8px 22px rgba(217,48,37,0.26), 0 2px 6px rgba(217,48,37,0.18)'
                  : '0 8px 24px rgba(15,109,140,0.28), 0 2px 6px rgba(15,109,140,0.18)',
              position: 'relative',
              overflow: 'hidden',
              transition: [
                'width 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                'max-width 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                'height 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                'border-radius 380ms cubic-bezier(0.22, 1, 0.36, 1)',
                'background 280ms ease',
                'box-shadow 320ms ease',
                'transform 180ms ease',
              ].join(', '),
              transform: isConnecting ? 'scale(0.96)' : 'scale(1)',
              animation: isConnecting ? 'pulseConnect 1.1s ease-in-out infinite' : 'none',
              display:'inline-flex', alignItems:'center', justifyContent:'center',
            }}>
            {/* Idle / connecting: centered mic icon. We keep the icon on
                both so the morph doesn't jump — only its opacity changes
                once recording starts. */}
            <span style={{
              position:'absolute', inset:0,
              display:'flex', alignItems:'center', justifyContent:'center',
              opacity: isRecording ? 0 : 1,
              transition: 'opacity 200ms ease',
            }}>{I.mic(isIdle ? 40 : 30)}</span>

            {/* Recording: stop square + timer + tiny waveform, all inside
                the same morphing surface. */}
            <span style={{
              position:'absolute', inset:0,
              display:'flex', alignItems:'center', justifyContent:'center', gap:12,
              opacity: isRecording ? 1 : 0,
              transition: 'opacity 220ms ease',
              padding:'0 16px',
            }}>
              <span aria-hidden style={{
                width:22, height:22, borderRadius:5, background:'#fff', flex:'0 0 auto',
              }}/>
              <span style={{
                font:`700 14px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                color:'#fff', whiteSpace:'nowrap', flex:'0 0 auto',
              }}>{elapsedLabel}</span>
              <span style={{ display:'flex', alignItems:'center', gap:2, flex:1, height:22 }}>
                {Array.from({ length: 22 }).map((_, i) => {
                  // Driven by Date.now so the bars keep animating between
                  // re-renders (recTick interval) without React work.
                  const h = Math.max(10, Math.min(100, (22 + Math.abs(Math.sin((Date.now() / 110) + i * 0.5)) * 70) * (0.4 + level)));
                  return <span key={i} style={{
                    flex:1, height:`${h}%`, borderRadius:2,
                    background:'#fff', opacity:0.78,
                  }}/>;
                })}
              </span>
            </span>
          </button>
          {/* Helper copy below the button — only visible while idle so the
              expanded recording bar isn't crowded. */}
          <div style={{
            font:`600 15px/1.3 inherit`, color:'var(--text-primary)', marginTop:8,
            opacity: isIdle ? 1 : 0,
            maxHeight: isIdle ? 60 : 0,
            transition: 'opacity 220ms ease, max-height 280ms ease',
            overflow:'hidden',
          }}>{t.speakIdleTitle}</div>
          <div style={{
            font:`400 12.5px/1.4 inherit`, color:'var(--text-tertiary)', marginTop:2,
            opacity: isIdle ? 1 : 0,
            maxHeight: isIdle ? 60 : 0,
            transition: 'opacity 220ms ease, max-height 280ms ease',
            overflow:'hidden',
          }}>{t.speakIdleBody}</div>
          {/* No "Getting ready to listen…" caption: with the pre-warmed
              token + cached mic permission the connecting phase is <250ms
              on average. Adding a piece of copy that flashes for a quarter
              of a second feels MORE laggy than just letting the morph
              animation carry the perception. Left this comment in place
              so future contributors don't re-add it. */}
        </div>
      );
    }

    function SpeakIdle({ t, onStart }) {
      // Legacy path. App renders MorphRecordButton instead, but we keep
      // SpeakIdle so any other surface referencing it still works.
      return (
        <div style={{ padding:'22px 20px 0', textAlign:'center' }}>
          <button onClick={onStart} aria-label={t.speakIdleTitle} style={{
            width:104, height:104, borderRadius:'50%',
            background:'var(--primary-600)', color:'#fff', border:'none',
            display:'inline-flex', alignItems:'center', justifyContent:'center',
            boxShadow:'0 8px 24px rgba(15,109,140,0.28), 0 2px 6px rgba(15,109,140,0.18)',
            cursor:'pointer',
          }}>{I.mic(40)}</button>
          <div style={{ font:`600 16px/1.3 inherit`, color:'var(--text-primary)', marginTop:14 }}>
            {t.speakIdleTitle}
          </div>
          <div style={{ font:`400 13px/1.45 inherit`, color:'var(--text-tertiary)', marginTop:4 }}>
            {t.speakIdleBody}
          </div>
        </div>
      );
    }

    function SpeakRecording({ t, lang, onStop, level = 0, interim = '', finalText = '', startedAtMs = 0 }) {
      // Live waveform: 26 bars seeded with sinusoidal heights, modulated by
      // the live mic level (0..1). When level is 0 we still gently animate
      // so the UI doesn't look frozen.
      const seeds = useMemo(
        () => Array.from({ length: 26 }).map((_, i) => 25 + Math.abs(Math.sin(i * 0.7)) * 60),
        []
      );
      const [, tick] = useState(0);
      useEffect(() => {
        const id = setInterval(() => tick((n) => n + 1), 250);
        return () => clearInterval(id);
      }, []);
      const elapsed = Math.max(0, Math.floor((Date.now() - (startedAtMs || Date.now())) / 1000));
      const mm = Math.floor(elapsed / 60), ss = String(elapsed % 60).padStart(2, '0');
      return (
        <div style={{ padding:'18px 20px 0' }}>
          {/* Red recording chip */}
          <div style={{
            display:'inline-flex', alignItems:'center', gap:8,
            padding:'7px 12px', borderRadius:999,
            background:'rgba(217,48,37,0.08)', color:'var(--recording)',
            font:`600 12px/1 inherit`, letterSpacing:'0.02em',
            border:'1px solid rgba(217,48,37,0.18)',
          }}>
            <span className="rec-pulse" style={{
              width:9, height:9, borderRadius:'50%', background:'var(--recording)',
              animation:'mc-pulse 1.6s infinite',
            }}/>
            {t.recBadge} · {mm}:{ss}
          </div>

          {/* Live caption — what the model is hearing */}
          <div style={{
            marginTop:14, padding:'14px 14px',
            background:'var(--bg-surface)', border:'1px solid var(--border-subtle)',
            borderRadius:14,
          }}>
            <div style={{
              font:`500 11px/1 inherit`, color:'var(--text-tertiary)',
              letterSpacing:'0.06em', textTransform:'uppercase',
              display:'flex', alignItems:'center', gap:6, marginBottom:8,
            }}>
              <span style={{ display:'inline-flex', color:'var(--ai-border)' }}>{I.sparkles(12)}</span>
              {t.listeningLabel}
            </div>
            <div style={{
              font:`500 17px/1.45 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              color:'var(--text-primary)',
              minHeight:48,
            }}>
              {/* Final (committed) text in black, interim (live) text in grey. */}
              {finalText && <span style={{ color:'var(--text-primary)' }}>{finalText} </span>}
              <span style={{ color:'var(--text-tertiary)' }}>{interim || (!finalText ? t.liveListening : '')}</span>
              <span style={{
                display:'inline-block', width:2, height:18, marginLeft:4,
                background:'var(--primary-600)', verticalAlign:'middle',
                animation:'caretBlink 1.2s infinite',
              }}/>
            </div>

            {/* Waveform bars — heights modulated by live AnalyserNode level */}
            <div style={{
              display:'flex', alignItems:'center', gap:3,
              height:36, marginTop:12,
            }}>
              {seeds.map((h, i) => {
                const jitter = 0.5 + Math.abs(Math.sin((Date.now() / 90) + i * 0.6)) * 0.6;
                const liveH = Math.max(8, Math.min(100, h * (0.35 + level * 1.6) * jitter));
                return (
                  <div key={i} className="rec-bar" style={{
                    flex:1, height: `${liveH}%`, borderRadius:2,
                    background:'var(--recording)', opacity: 0.85,
                    transformOrigin:'center',
                    transition: 'height 80ms linear',
                  }}/>
                );
              })}
            </div>
          </div>

          {/* Big stop button — calm green idle would be the SpeakIdle button;
              here we're already recording so the pulsing red stop control is
              shown. */}
          <div style={{ textAlign:'center', marginTop:18 }}>
            <button onClick={onStop} aria-label={t.tapToStop} className="rec-pulse" style={{
              width:84, height:84, borderRadius:'50%',
              background:'#fff', border:'3px solid var(--recording)',
              color:'var(--recording)', cursor:'pointer',
              display:'inline-flex', alignItems:'center', justifyContent:'center',
              boxShadow:'0 8px 24px rgba(217,48,37,0.18)',
              animation:'mc-pulse 1.6s infinite',
            }}>
              <div style={{ width:26, height:26, background:'var(--recording)', borderRadius:5 }}/>
            </button>
            <div style={{ font:`500 13px/1 inherit`, color:'var(--text-secondary)', marginTop:10 }}>
              {t.tapToStop}
            </div>
          </div>
        </div>
      );
    }

    function LiveFactsPanel({ t, lang, transcriptText, interim, facts, status }) {
      const hasText = !!String(transcriptText || interim || '').trim();
      return (
        <div style={{ marginTop:10 }}>
          <div style={{
            background:'var(--bg-surface)', border:'1px solid var(--border-subtle)',
            borderRadius:12, padding:'10px 12px',
          }}>
            <div style={{
              font:`700 10px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              color:'var(--text-tertiary)', letterSpacing:'0.07em', textTransform:'uppercase',
              marginBottom:6,
            }}>{t.transcriptLabel}</div>
            <div style={{
              minHeight:28,
              font:`500 13px/1.45 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              color: hasText ? 'var(--text-primary)' : 'var(--text-tertiary)',
              fontStyle: hasText ? 'normal' : 'italic',
            }}>
              {transcriptText && <span>{transcriptText} </span>}
              <span style={{ color: interim ? 'var(--text-secondary)' : 'inherit' }}>{interim || (!transcriptText ? t.liveListening : '')}</span>
              {interim && <span style={{ display:'inline-block', width:2, height:14, marginLeft:4, background:'var(--primary-600)', verticalAlign:'middle', animation:'caretBlink 1.2s infinite' }}/>}
            </div>
          </div>
          <div style={{
            marginTop:10,
            background:'var(--ai-bg)', border:'1px solid rgba(232,161,61,0.25)',
            borderLeft:'4px solid var(--ai-border)',
            borderRadius:'0 12px 12px 0', padding:'10px 12px',
          }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, marginBottom:8 }}>
              <div style={{
                display:'flex', alignItems:'center', gap:6,
                font:`700 10.5px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                color:'var(--ai-text)', textTransform:'uppercase', letterSpacing:'0.07em',
              }}>
                <span style={{ display:'inline-flex' }}>{I.sparkles(12)}</span>
                {t.aiTranscript}
              </div>
              <span style={{
                font:`700 9.5px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                color:'var(--ai-text)', background:'var(--ai-chip-bg)', borderRadius:999,
                padding:'4px 7px', letterSpacing:'0.05em',
              }}>{status === 'working' ? 'EXTRACTING' : status === 'error' ? 'OFFLINE' : 'LIVE'}</span>
            </div>
            {facts.length ? (
              <div style={{ display:'grid', gap:7 }}>
                {facts.map((f, i) => (
                  <div key={`${f.label}-${i}`} style={{
                    display:'grid', gridTemplateColumns:'92px 1fr', gap:8,
                    alignItems:'baseline', padding:'7px 8px', borderRadius:9,
                    background:'rgba(255,255,255,0.62)',
                    border:'1px solid rgba(232,161,61,0.16)',
                    animation: f.justAdded ? 'justAdded 1.4s ease-out both' : 'none',
                  }}>
                    <div style={{
                      font:`700 10.5px/1.25 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                      color:'var(--ai-text)', textTransform:'uppercase', letterSpacing:'0.04em',
                    }}>{f.label}</div>
                    <div style={{
                      font:`600 13px/1.35 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                      color:'var(--text-primary)',
                    }}>{f.value}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{
                font:`500 12.5px/1.45 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                color:'var(--ai-text)', opacity:0.82,
              }}>{status === 'error' ? t.factsOffline : hasText ? (status === 'working' ? t.aiPopulating : t.factsNoneYet) : t.factsWaiting}</div>
            )}
          </div>
        </div>
      );
    }

    function SpeakDone({ t, lang, onRedo, onReplace, onStopInline, inlineRecMode, level = 0, interim = '', finalText = '', startedAtMs = 0, transcript, durationMs, audioUrl, facts = [], extractionStatus = 'idle', onEditCommit }) {
      const [editing, setEditing] = useState(false);
      const [playing, setPlaying] = useState(false);
      const [currentSec, setCurrentSec] = useState(0);
      const [audioDurationSec, setAudioDurationSec] = useState(0);
      const audioRef = useRef(null);
      const initial = transcript || '';
      const [text, setText] = useState(initial);
      const [, tick] = useState(0);
      useEffect(() => { setText(transcript || ''); }, [transcript]);
      useEffect(() => {
        if (!inlineRecMode) return;
        const id = setInterval(() => tick((n) => n + 1), 250);
        return () => clearInterval(id);
      }, [inlineRecMode]);
      useEffect(() => {
        if (!audioUrl) {
          audioRef.current = null;
          setPlaying(false);
          setCurrentSec(0);
          setAudioDurationSec(Math.max(0, Math.round((durationMs || 0) / 1000)));
          return;
        }
        const audio = new Audio(audioUrl);
        audioRef.current = audio;
        const onTime = () => setCurrentSec(audio.currentTime || 0);
        const onMeta = () => setAudioDurationSec(audio.duration && Number.isFinite(audio.duration) ? audio.duration : Math.max(0, Math.round((durationMs || 0) / 1000)));
        const onEnded = () => { setPlaying(false); setCurrentSec(0); try { audio.currentTime = 0; } catch (e) {} };
        audio.addEventListener('timeupdate', onTime);
        audio.addEventListener('loadedmetadata', onMeta);
        audio.addEventListener('ended', onEnded);
        return () => {
          audio.pause();
          audio.removeEventListener('timeupdate', onTime);
          audio.removeEventListener('loadedmetadata', onMeta);
          audio.removeEventListener('ended', onEnded);
        };
      }, [audioUrl, durationMs]);
      const totalSec = audioDurationSec || Math.max(0, Math.round((durationMs || 0) / 1000));
      const dur = `${formatClock(currentSec)} / ${totalSec ? formatClock(totalSec) : t.transcriptDuration}`;
      const progress = totalSec ? Math.min(1, currentSec / totalSec) : 0;
      const togglePlay = async () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (playing) {
          audio.pause();
          setPlaying(false);
          return;
        }
        try {
          await audio.play();
          setPlaying(true);
        } catch (e) {
          setPlaying(false);
        }
      };
      const elapsed = inlineRecMode ? Math.max(0, Math.floor((Date.now() - (startedAtMs || Date.now())) / 1000)) : 0;
      const displayText = inlineRecMode
        ? [text, finalText, interim].filter(Boolean).join(' ').trim()
        : (text || finalText || interim || '');
      const actionButton = (kind, label, onClick) => {
        const active = inlineRecMode === kind;
        const blocked = inlineRecMode && !active;
        return (
          <button onClick={active ? onStopInline : onClick} disabled={blocked} style={{
            flex:1, height:40, borderRadius:10,
            border:`1px solid ${active ? 'rgba(217,48,37,0.22)' : 'var(--border-subtle)'}`,
            background: active ? 'rgba(217,48,37,0.10)' : 'var(--bg-surface)',
            color: active ? 'var(--recording)' : (kind === 'add' ? 'var(--primary-700)' : 'var(--text-secondary)'),
            cursor: blocked ? 'not-allowed' : 'pointer',
            opacity: blocked ? 0.5 : 1,
            font:`700 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
            display:'inline-flex', alignItems:'center', justifyContent:'center', gap:7,
          }}>
            {active && <span style={{ width:8, height:8, borderRadius:'50%', background:'var(--recording)', animation:'pulseRec 1.2s infinite' }}/>}
            {active ? `${t.recBadge} · ${formatClock(elapsed)}` : label}
          </button>
        );
      };

      // SpeakDone is the "playback + review" view shown ONLY after a
      // recording is complete and the user is NOT currently re-recording.
      // The inline-rec-while-on-SpeakDone path is gone — re-recording is
      // handled by the MorphRecordButton + LiveFactsPanel in App.
      return (
        <div style={{ padding:'18px 20px 0' }}>
          {/* Playback + transcript card. Edit pencil lives in the card
              header (top-right) instead of dangling at the bottom of the
              page, which was wasted UX/UI space. */}
          <div style={{
            padding:'12px 14px',
            background:'var(--bg-surface)', border:'1px solid var(--border-subtle)',
            borderRadius:12,
          }}>
            <div style={{ display:'flex', alignItems:'center', gap:12 }}>
              <button onClick={togglePlay} aria-label={audioUrl ? t.playLabel : t.noAudio} disabled={!audioUrl} style={{
                width:44, height:44, borderRadius:'50%',
                background:'var(--primary-50)', color:'var(--primary-700)',
                border:'none', cursor: audioUrl ? 'pointer' : 'not-allowed',
                opacity: audioUrl ? 1 : 0.55,
                display:'inline-flex', alignItems:'center', justifyContent:'center',
                flex:'none',
              }}>{playing ? I.stop(19) : I.play(20)}</button>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ font:`600 14px/1 inherit`, color:'var(--text-primary)' }}>
                  {t.playLabel} <span style={{ fontVariantNumeric:'tabular-nums', color:'var(--text-tertiary)', fontWeight:400 }}>· {dur}</span>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:2, marginTop:7, height:14 }}>
                  {Array.from({ length: 40 }).map((_, i) => {
                    const played = (i + 1) / 40 <= progress;
                    const h = 30 + Math.abs(Math.sin(i * 0.5 + 0.3)) * 70;
                    return <div key={i} style={{
                      flex:1, height:`${h}%`, borderRadius:1,
                      background: played ? 'var(--primary-600)' : 'var(--border-default)',
                    }}/>;
                  })}
                </div>
              </div>
              <button
                onClick={() => setEditing((e) => !e)}
                aria-label={t.reviewLabel}
                style={{
                  width:32, height:32, borderRadius:8, flex:'none',
                  background: editing ? 'var(--ai-bg)' : 'transparent',
                  border:`1px solid ${editing ? 'var(--ai-border)' : 'var(--border-subtle)'}`,
                  color: editing ? 'var(--ai-text)' : 'var(--text-secondary)',
                  cursor:'pointer', padding:0,
                  display:'inline-flex', alignItems:'center', justifyContent:'center',
                }}>{I.pencil(14)}</button>
            </div>
            {editing && (
              <textarea
                value={text} onChange={(e) => setText(e.target.value)}
                autoFocus rows={4}
                onBlur={() => { setEditing(false); if (onEditCommit) onEditCommit(text); }}
                style={{
                  marginTop:10, width:'100%', resize:'none',
                  font:`500 14px/1.45 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                  color:'var(--text-primary)',
                  background:'#fff', border:'1.5px solid var(--ai-border)',
                  borderRadius:8, padding:'10px 12px',
                  outline:'none', boxSizing:'border-box',
                }}
              />
            )}
          </div>

          <div style={{ display:'flex', gap:8, marginTop:10 }}>
            {actionButton('add', t.redoLabel, onRedo)}
            {actionButton('replace', t.replaceLabel, onReplace)}
          </div>

          <LiveFactsPanel
            t={t}
            lang={lang}
            transcriptText={displayText}
            interim=""
            facts={facts}
            status={extractionStatus}
          />
        </div>
      );
    }

    // ─── Type panel ─────────────────────────────────────────────
    function TypePanel({ t, lang, value, onChange }) {
      return (
        <div style={{ padding:'18px 20px 0' }}>
          <textarea
            value={value} onChange={e => onChange(e.target.value)}
            placeholder={t.textareaPlaceholder} rows={6}
            style={{
              width:'100%', resize:'none',
              font:`400 16px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              color:'var(--text-primary)',
              background:'var(--bg-sunken)', border:'1.5px solid transparent',
              borderRadius:12, padding:'14px 14px',
              outline:'none',
              boxShadow:'inset 0 0 0 1px transparent',
            }}
            onFocus={e => e.target.style.borderColor='var(--primary-600)'}
            onBlur={e => e.target.style.borderColor='transparent'}
          />
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:8 }}>
            <div style={{ font:`400 12px/1 inherit`, color:'var(--text-tertiary)' }}>{t.textareaHelper}</div>
            <div style={{ font:`500 12px/1 inherit`, color:'var(--text-tertiary)', fontVariantNumeric:'tabular-nums' }}>
              {value.length} / 500
            </div>
          </div>
        </div>
      );
    }

    // ─── Pain row (0–10 visual + label) ─────────────────────────
    function PainRow({ t, value, onChange }) {
      const label = value <= 1 ? t.painNone : value <= 3 ? t.painSome : value <= 5 ? t.painMid : value <= 8 ? t.painBad : t.painWorst;
      return (
        <div style={{ padding:'20px 20px 0' }}>
          <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', marginBottom:10 }}>
            <div style={{ font:`600 15px/1 inherit`, color:'var(--text-primary)' }}>{t.painTitle}</div>
            <div style={{ font:`600 14px/1 inherit`, color:'var(--primary-700)', fontVariantNumeric:'tabular-nums' }}>
              {value}/10 · {label}
            </div>
          </div>
          <div style={{ display:'flex', gap:4 }}>
            {Array.from({ length: 11 }).map((_, i) => {
              const sel = i === value;
              const tone = i <= 3 ? '#2E9D6B' : i <= 6 ? '#E8A13D' : '#C8342B';
              return (
                <button key={i} onClick={() => onChange(i)} style={{
                  flex:1, height:38, borderRadius:8,
                  background: sel ? tone : 'var(--bg-surface)',
                  border:`1px solid ${sel ? tone : 'var(--border-default)'}`,
                  color: sel ? '#fff' : 'var(--text-secondary)',
                  font:`600 13px/1 inherit`, cursor:'pointer',
                  fontVariantNumeric:'tabular-nums',
                  transition:'transform 120ms ease',
                  transform: sel ? 'translateY(-1px)' : 'none',
                }}>{i}</button>
              );
            })}
          </div>
        </div>
      );
    }

    // ─── Footer: status chip + Continue CTA ─────────────────────
    function Footer({ t, offline, canContinue, onContinue }) {
      const [busy, setBusy] = useState(false);
      const handleContinue = async () => {
        if (!canContinue || busy) return;
        setBusy(true);
        try { if (onContinue) await onContinue(); }
        finally { setBusy(false); }
      };
      return (
        <div style={{
          position:'sticky', bottom:0,
          background:'var(--bg-surface)',
          borderTop:'1px solid var(--border-subtle)',
          padding:'12px 20px 28px',
          flex:'none',
        }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-start', marginBottom:10 }}>
            <span style={{
              display:'inline-flex', alignItems:'center', gap:6,
              padding:'6px 10px', borderRadius:999,
              background: offline ? 'var(--warning-bg)' : 'var(--bg-subtle)',
              color: offline ? 'var(--warning-600)' : 'var(--text-secondary)',
              font:`500 12px/1 inherit`,
            }}>
              <span style={{ display:'inline-flex' }}>{offline ? I.cloudOff(13) : I.cloud(13)}</span>
              {offline ? t.offlineSaved : t.savedLocal}
            </span>
          </div>
          <button onClick={handleContinue} disabled={!canContinue || busy} style={{
            width:'100%', height:54, borderRadius:14,
            background: canContinue ? 'var(--primary-600)' : 'var(--bg-subtle)',
            color: canContinue ? '#fff' : 'var(--text-disabled)',
            border:'none',
            cursor: canContinue ? 'pointer' : 'not-allowed',
            font:`600 17px/1 inherit`,
            display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
            boxShadow: canContinue ? '0 4px 12px rgba(15,109,140,0.18)' : 'none',
          }}>
            {busy ? '...' : t.next} {canContinue && !busy && I.arrow(17)}
          </button>
        </div>
      );
    }

    function SavedModal({ t, lang, onResume, onExit }) {
      return (
        <div onClick={onResume} style={{
          position:'absolute', inset:0, zIndex:20,
          background:'rgba(15,31,44,0.42)', backdropFilter:'blur(2px)',
          display:'flex', alignItems:'center', justifyContent:'center', padding:20,
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            width:'100%', maxWidth:310, background:'var(--bg-surface)',
            borderRadius:18, boxShadow:'var(--shadow-lg)', padding:'22px 20px 18px',
            animation:'mc-pulse 240ms ease',
          }}>
            <div style={{ color:'var(--verified-border)', marginBottom:10 }}>{I.check(30)}</div>
            <div style={{ font:`700 18px/1.25 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`, color:'var(--text-primary)' }}>{t.saveModalTitle}</div>
            <div style={{ font:`400 14px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`, color:'var(--text-secondary)', marginTop:8 }}>{t.saveModalBody}</div>
            <div style={{ display:'flex', gap:8, marginTop:18 }}>
              <button onClick={onExit} style={{
                flex:1, height:44, borderRadius:12, border:'1px solid var(--border-default)',
                background:'var(--bg-surface)', color:'var(--text-secondary)', cursor:'pointer',
                font:`700 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              }}>{t.saveModalExit}</button>
              <button onClick={onResume} style={{
                flex:1, height:44, borderRadius:12, border:'none',
                background:'var(--primary-600)', color:'#fff', cursor:'pointer',
                font:`700 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              }}>{t.saveModalResume}</button>
            </div>
          </div>
        </div>
      );
    }

    // ─── App ────────────────────────────────────────────────────
    function App() {
      const [tw, setTweak] = useTweaks(TWEAK_DEFAULTS);
      // Language is owned by OPDBridge (header EN/हिं pill). We hydrate from
      // the bridge on mount and listen for runtime changes so the prompts +
      // labels re-render when the user flips the pill.
      const initialLang = (window.OPDBridge && window.OPDBridge.lang) || tw.lang || 'en';
      useEffect(() => {
        if (initialLang !== tw.lang) setTweak('lang', initialLang);
        function onLang(ev) {
          const v = ev?.detail?.lang;
          if (v === 'en' || v === 'hi') setTweak('lang', v);
        }
        window.addEventListener('opd:lang', onLang);
        return () => window.removeEventListener('opd:lang', onLang);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      const lang = tw.lang;

      const { encounterId, token, step } = ctxFromBridge();
      const [allAtOnce, setAllAtOnce] = useState(false);
      const t = copyFor(lang, step, allAtOnce);

      // Hard gate: every server-side write (autosave, live-extract, submit)
      // requires both a verified magic-link token AND the encounter id it
      // was issued for. If either is missing the page lands here in a
      // useless state where every fetch silently returns null — autosaves
      // never land, live extraction flips to OFFLINE, the review page is
      // blank, and the previous session's text leaks through the shared
      // `unknown` localStorage bucket. Show a clear "open the link from
      // your WhatsApp" notice instead of pretending it works.
      const hasValidSession = !!(token && encounterId);

      // ── Real STT state ─────────────────────────────────────────
      // recState: idle | recording | done   (drives SpeakPanel)
      const [recState, setRecState] = useState('idle');
      // recPhase drives the morphing record button. We split it out from
      // recState because we need a `connecting` step that exists while the
      // websocket+mic are spinning up but before OPDVoice has fired
      // `recording`. The button transitions visually during this phase so
      // the latency feels intentional instead of "did anything happen?".
      // Values: 'idle' | 'connecting' | 'recording'.
      const [recPhase, setRecPhase] = useState('idle');
      const [level, setLevel] = useState(0);
      const [interim, setInterim] = useState('');
      // `finalText` is the *in-progress* recording buffer — it must start
      // empty so that the moment the patient hits Record they don't see
      // stale text from a previous session vanish under their cursor.
      // Cached text belongs to `transcript`, which feeds the "done" view.
      const [finalText, setFinalText] = useState('');
      const [transcript, setTranscript] = useState(() => initialStepText(encounterId, step));
      const [durationMs, setDurationMs] = useState(0);
      const [startedAt, setStartedAt] = useState(0);
      const [offline, setOffline] = useState(false);
      const [savedOpen, setSavedOpen] = useState(false);
      const [audioUrl, setAudioUrl] = useState('');
      const [inlineRecMode, setInlineRecMode] = useState('');
      const [liveFacts, setLiveFacts] = useState(() => loadCachedFacts(encounterId, step));
      const [extractionStatus, setExtractionStatus] = useState('idle');
      const [, setRecTick] = useState(0);
      const sessionRef = useRef(null);
      const segmentsRef = useRef([]); // raw finals from streaming for this take
      const replaceOnNextRef = useRef(false);
      const inlineModeRef = useRef('');
      const extractTimerRef = useRef(null);
      const lastExtractTextRef = useRef('');
      // Length of the transcript at the time of the last *successful* live
      // extract. We gate new calls on transcript growth (≥60 chars) so we
      // don't hammer the LLM with the same buffer every interval. Mirrors
      // IPD's pattern in Live Capture.html.
      const lastExtractLenRef = useRef(0);
      // Count consecutive failed extraction attempts. We only flip the
      // status badge to OFFLINE after several in a row, so a single
      // transient blip (slow network, server cold start) doesn't scare
      // the patient into thinking the AI is broken.
      const extractFailRef = useRef(0);
      // Guard against overlapping extraction calls — if the previous one
      // hasn't returned yet, skip the next tick. IPD doesn't need this
      // because its threshold is 60 chars, but OPD calls more aggressively
      // (every 6s) so this keeps the in-flight queue at most 1.
      const extractInFlightRef = useRef(false);
      // Mirror state into refs so the live-extract `setInterval` callback
      // always sees the latest transcript text. The interval is registered
      // ONCE per recording session (deps don't include the per-segment text)
      // so without these refs the callback would close over `finalText=''`
      // forever — which is exactly the "facts: [] in spite of a long live
      // transcript" bug that produced the OFFLINE/empty-AI screenshot.
      const finalTextRef = useRef('');
      const interimRef = useRef('');
      const transcriptRef = useRef('');

      // Keep the live-extract refs synchronised with state on every render.
      // Cheap (just three assignments) and side-steps the stale-closure trap
      // entirely for the 6s interval.
      finalTextRef.current = finalText;
      interimRef.current = interim;
      transcriptRef.current = transcript;

      // ── Pre-fetch the Deepgram token on mount ─────────────────────
      // We DON'T hold the microphone open in the background — that
      // would keep the OS-level "recording" indicator on (red dot in
      // the menu bar, persistent permission toast) the whole time the
      // patient is on the step page, which is creepy and burns power.
      //
      // What we DO is pre-fetch + cache the Deepgram short-lived token
      // (a plain HTTP call to our server). That single round-trip is
      // ~200–500ms; doing it ahead of time means tapping Record only
      // has to: getUserMedia (cached after first grant ≈ 30ms) + open
      // a WebSocket (~150ms) — total record-tap-to-red-button under
      // 250ms, vs. the ~1.3s the user saw in the 5:30 PM screenshot.
      const warmedRef = useRef(false);
      useEffect(() => {
        if (warmedRef.current) return;
        if (!hasValidSession) return;
        if (mode !== 'speak') return;
        const v = window.OPDVoice;
        if (!v || !v.getDeepgramToken) return;
        warmedRef.current = true;
        v.getDeepgramToken()
          .then((tok) => { v.__warmToken = { tok, at: Date.now() }; })
          .catch(() => {});
      }, [hasValidSession, mode]);

      // Online/offline indicator.
      useEffect(() => {
        const a = () => setOffline(!navigator.onLine);
        a();
        window.addEventListener('online', a);
        window.addEventListener('offline', a);
        return () => { window.removeEventListener('online', a); window.removeEventListener('offline', a); };
      }, []);

      // If we already had cached text on mount, jump to the "done" review
      // state so the user sees their previous transcript instead of an
      // empty idle screen.
      useEffect(() => {
        if (transcript && recState === 'idle') setRecState('done');
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      // mode (speak vs type) — Tweaks panel still drives it for design QA,
      // but we no longer encode recState into the tweak key.
      const [mode, setMode] = useState(tw.state === 'typing' ? 'type' : 'speak');
      // Sync mode if the Tweaks panel changes `state` while open.
      useEffect(() => {
        if (tw.state === 'typing' && mode !== 'type') setMode('type');
        else if (tw.state !== 'typing' && mode !== 'speak') setMode('speak');
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [tw.state]);
      const [typeText, setTypeText] = useState(() => initialStepText(encounterId, step));
      const painLevel = tw.painLevel ?? 7;
      const setPain = (v) => setTweak('painLevel', v);

      useEffect(() => {
        document.body.setAttribute('data-lang', lang);
        document.documentElement.setAttribute('lang', lang === 'hi' ? 'hi' : 'en');
      }, [lang]);

      // Helper: autosave a finalized transcript chunk to the backend.
      // Final chunks accumulate on the server (append, not replace) so
      // multiple utterances within a session compose into a single answer.
      async function saveFinalChunk(text, extra) {
        if (!text) return;
        const dur = (extra && extra.durationMs) || 0;
        const replace = !!(extra && extra.replace);
        const merged = await postIntakeStep({
          encounterId, token, step,
          text, lang, durationMs: dur, replace,
        });
        if (merged?.text) {
          setTranscript(merged.text);
          saveCachedText(encounterId, step, merged.text);
        }
      }

      async function runLiveExtraction(textOverride, opts = {}) {
        const force = !!opts.force;
        // Read from refs (not closure-captured state) so the 6s interval
        // always sees the *current* recording buffer. Without this, the
        // first interval registered when finalText was empty silently
        // re-fires forever with an empty `source`, never extracting facts.
        const t = transcriptRef.current;
        const f = finalTextRef.current;
        const i = interimRef.current;
        const source = String(textOverride || [t, f, i].filter(Boolean).join(' ')).trim();
        if (!source) return;
        // Same-text guard: skip if we already extracted this exact buffer.
        if (!force && source === lastExtractTextRef.current) return;
        // Growth threshold (mirrors IPD): only extract when the transcript
        // grew by ≥60 characters since the last *successful* attempt.
        // This is what keeps the call rate sane during long recordings —
        // without it, the 6s timer would re-extract identical text and
        // burn LLM tokens for no new information.
        if (!force && (source.length - lastExtractLenRef.current) < 60) return;
        // No overlapping calls.
        if (extractInFlightRef.current) return;
        extractInFlightRef.current = true;
        setExtractionStatus((prev) => (prev === 'error' ? prev : 'working'));
        try {
          const out = await postLiveExtract({ encounterId, token, step, text: source, lang, allAtOnce });
          if (out && Array.isArray(out.facts)) {
            extractFailRef.current = 0;
            lastExtractTextRef.current = source;
            lastExtractLenRef.current = source.length;
            if (out.facts.length) setLiveFacts((prev) => {
              const merged = mergeFacts(prev, out.facts);
              saveCachedFacts(encounterId, step, merged);
              return merged;
            });
            setExtractionStatus('idle');
          } else {
            // Soft failure: increment the counter but don't flip to OFFLINE
            // unless we've failed at least 3 times in a row. Mirrors IPD's
            // tolerance for transient blips.
            extractFailRef.current += 1;
            if (extractFailRef.current >= 3) setExtractionStatus('error');
            else setExtractionStatus('working');
          }
        } finally {
          extractInFlightRef.current = false;
        }
      }

      useEffect(() => {
        if (mode !== 'speak') return;
        if (recState !== 'done') return;
        if (!transcript || liveFacts.length) return;
        runLiveExtraction(transcript);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [mode, recState, transcript, lang, allAtOnce]);

      useEffect(() => {
        if (mode !== 'speak') return;
        const active = recState === 'recording' || !!inlineRecMode;
        if (!active) return;
        if (extractTimerRef.current) clearInterval(extractTimerRef.current);
        // 6s tick mirrors IPD's Live Capture. Combined with the ≥60-char
        // growth gate inside runLiveExtraction, this calls the backend at
        // most once every 6 seconds and only when there's genuinely new
        // content to extract.
        extractTimerRef.current = setInterval(() => runLiveExtraction(), 6000);
        return () => {
          if (extractTimerRef.current) clearInterval(extractTimerRef.current);
        };
        // We deliberately include `token` and `encounterId` so the timer
        // restarts the moment auth becomes available (the bridge can
        // hydrate after the first render). Without these deps the
        // interval would close over an empty token and silently fail.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [mode, recState, inlineRecMode, lang, allAtOnce, token, encounterId]);

      useEffect(() => {
        const active = recState === 'recording' || !!inlineRecMode;
        if (!active) return;
        const id = setInterval(() => setRecTick((n) => n + 1), 250);
        return () => clearInterval(id);
      }, [recState, inlineRecMode]);

      async function startRecording() {
        if (sessionRef.current) return;
        segmentsRef.current = [];
        setInterim(''); setFinalText('');
        setStartedAt(Date.now());
        // Flip the button to its "connecting" shape immediately. This is
        // the bit that hides Deepgram's ~500–1800ms websocket handshake:
        // the user sees the morph start the moment they tap, not after the
        // backend connects.
        setRecPhase('connecting');
        const sess = window.OPDVoice && window.OPDVoice.create({
          encounterId: encounterId || null,
          sessionType: 'opd-intake',
          speaker: 'Patient',
          lang,
          onLevel: (n) => setLevel(n),
          onInterim: (text) => setInterim(text),
          onFinal: async (text, meta) => {
            segmentsRef.current.push(text);
            setFinalText((prev) => (prev ? `${prev} ${text}` : text));
            setInterim('');
            const replace = replaceOnNextRef.current;
            replaceOnNextRef.current = false;
            await saveFinalChunk(text, { durationMs: 0, replace });
            // We no longer call runLiveExtraction here — that hammered the
            // LLM every utterance (twice per second on a chatty patient).
            // Extraction runs on the 6s interval below, gated by ≥60-char
            // growth, exactly like the IPD live-capture flow that's been
            // working reliably for months.
          },
          onState: (s) => {
            if (s === 'recording') {
              // recPhase always tracks the real mic state so the morph
              // button + LiveFactsPanel flow drives the re-record UI too
              // (instead of the older inline SpeakDone panel).
              setRecPhase('recording');
              if (!inlineModeRef.current) setRecState('recording');
            }
            if (s === 'error') {
              setRecState('idle');
              setRecPhase('idle');
            }
          },
          onError: (e) => { console.warn('[OPDVoice]', e); },
        });
        if (!sess) {
          // No voice runtime — fall back to leaving the user in idle, the
          // Type tab is still available.
          return;
        }
        sessionRef.current = sess;
        try {
          await sess.start();
        } catch (e) {
          console.warn('[OPDVoice] start failed', e);
          sessionRef.current = null;
          setInlineRecMode('');
          inlineModeRef.current = '';
          setRecState('idle');
        }
      }

      async function stopRecording() {
        const sess = sessionRef.current;
        const wasInline = !!inlineModeRef.current;
        if (!sess) {
          setInlineRecMode('');
          inlineModeRef.current = '';
          setRecState('done');
          setRecPhase('idle');
          return;
        }
        const dur = Date.now() - startedAt;
        // Defer the recState/recPhase change until AFTER the audio drains.
        // Flipping to 'done' here unmounts the live transcript panel
        // immediately, which used to leave the patient staring at a blank
        // gap for ~1s while Deepgram finished flushing. Keep the recording
        // UI visible (just with a "stopping…" feel) until we actually have
        // a transcript to show in SpeakDone.
        let result = null;
        try { result = await sess.stop(); } catch (e) {}
        sessionRef.current = null;
        setInlineRecMode('');
        inlineModeRef.current = '';
        if (result?.audioUrl) {
          setAudioUrl((prev) => {
            if (prev) try { URL.revokeObjectURL(prev); } catch (e) {}
            return result.audioUrl;
          });
        }
        const finalsFromStreaming = segmentsRef.current.join(' ').trim();
        const fallback = result?.transcript || '';
        // Whichever path produced text — prefer streaming (already saved
        // chunk-by-chunk); if not, save the chunked-REST fallback now.
        if (!finalsFromStreaming && fallback) {
          const replace = replaceOnNextRef.current;
          replaceOnNextRef.current = false;
          await saveFinalChunk(fallback, { durationMs: dur, replace });
          setTranscript((prev) => prev || fallback);
          // Force a final extraction on stop so we don't leave the last
          // utterance (which might be shorter than the 60-char growth
          // gate) unextracted. The patient sees the AI summary update one
          // last time before navigating to the review page.
          await runLiveExtraction(replace ? fallback : [transcript, fallback].filter(Boolean).join(' '), { force: true });
        } else if (finalsFromStreaming) {
          setTranscript((prev) => prev || finalsFromStreaming);
          await runLiveExtraction([transcript, finalsFromStreaming].filter(Boolean).join(' '), { force: true });
        }
        setDurationMs(dur);
        // Now that the transcript / facts have settled, swap the UI.
        // Always reset recPhase — both first-time and inline re-record use
        // the morph button now, so both need to flow back to idle.
        setRecPhase('idle');
        setRecState('done');
      }

      async function redoRecording() {
        if (sessionRef.current) return;
        replaceOnNextRef.current = false;
        inlineModeRef.current = 'add';
        setInlineRecMode('add');
        setInterim('');
        setFinalText('');
        // Kick the morph button into 'connecting' immediately so the UI
        // collapses out of SpeakDone and into the same MorphRecordButton
        // flow as a first-time recording.
        setRecPhase('connecting');
        await startRecording();
      }

      async function replaceRecording() {
        if (sessionRef.current) return;
        replaceOnNextRef.current = true;
        inlineModeRef.current = 'replace';
        setInlineRecMode('replace');
        setInterim('');
        setFinalText('');
        setTranscript('');
        setLiveFacts([]);
        lastExtractTextRef.current = '';
        lastExtractLenRef.current = 0;
        extractFailRef.current = 0;
        extractInFlightRef.current = false;
        setExtractionStatus('idle');
        setTypeText('');
        saveCachedText(encounterId, step, '');
        // Morph button in 'connecting' so the UI matches first-time record.
        setRecPhase('connecting');
        setAudioUrl((prev) => {
          if (prev) try { URL.revokeObjectURL(prev); } catch (e) {}
          return '';
        });
        await startRecording();
      }

      // Intake steps are optional. Continue stays available so patients can
      // skip what they do not know and still reach review.
      const canContinue = true;

      // When user edits the AI transcript inline, push the replacement up.
      async function commitEditedTranscript(newText) {
        if (!newText || newText === transcript) return;
        const r = await postIntakeStep({
          encounterId, token, step,
          text: newText, lang, durationMs: 0, replace: true,
        });
        if (r?.text) {
          setTranscript(r.text);
          saveCachedText(encounterId, step, r.text);
        }
      }

      // Before leaving step page, ensure typed-mode text is saved.
      async function flushCurrentAnswer() {
        if (sessionRef.current) {
          await stopRecording();
        }
        if (mode === 'type' && typeText.trim().length >= 1) {
          await postIntakeStep({
            encounterId, token, step,
            text: typeText.trim(), lang, durationMs: 0, replace: true,
          });
          setTranscript(typeText.trim());
          saveCachedText(encounterId, step, typeText.trim());
        } else if ((transcript || finalText) && recState === 'done') {
          saveCachedText(encounterId, step, transcript || finalText);
        }
      }

      function tokenQuery() {
        return token ? `?token=${encodeURIComponent(token)}` : '';
      }

      async function handleBack() {
        try { await flushCurrentAnswer(); } catch (e) {}
        if (step <= 1) window.location.href = `/healther/opd/intake${tokenQuery()}`;
        else window.location.href = `/healther/opd/intake/step/${step - 1}${tokenQuery()}`;
      }

      async function handleSaveExit() {
        try { await flushCurrentAnswer(); } catch (e) {}
        setSavedOpen(true);
      }

      async function handleContinue() {
        try { await flushCurrentAnswer(); } catch (e) {}
        if (allAtOnce || step >= 5) {
          window.location.href = `/healther/opd/intake/review${tokenQuery()}`;
          return;
        }
        window.location.href = `/healther/opd/intake/step/${step + 1}${tokenQuery()}`;
      }

      function exitToLanding() {
        window.location.href = `/healther/opd/intake${tokenQuery()}`;
      }

      const setModeKey = (m) => {
        setMode(m);
        if (m === 'type') setTweak('state', 'typing');
        else setTweak('state', 'speak-idle');
      };

      if (!hasValidSession) {
        // No magic-link token attached → don't render the recording UI at
        // all. Without a token every backend write fails silently, the
        // localStorage cache collapses into a shared `unknown` bucket, and
        // the patient's words go nowhere. Show a clear notice and a way
        // back to the landing page (which will route through the demo
        // link if available).
        return (
          <div data-screen-label="OPD Intake · No session" style={{
            width:390, height:844,
            background:'var(--bg-canvas)',
            borderRadius:48, overflow:'hidden', position:'relative',
            boxShadow:'0 24px 60px rgba(15,31,44,0.18), 0 0 0 1px rgba(15,31,44,0.08)',
            display:'flex', flexDirection:'column',
          }}>
            <StatusBar/>
            <TopStrip t={t} step={step} total={5} onBack={() => { window.location.href = '/healther/opd'; }} onSaveExit={() => { window.location.href = '/healther/opd'; }}/>
            <div style={{
              flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
              padding:'24px 28px', textAlign:'center', gap:14,
            }}>
              <div style={{ font:`700 18px/1.3 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`, color:'var(--text-primary)' }}>
                {lang === 'hi' ? 'अपॉइंटमेंट लिंक खोलें' : 'Open from your appointment link'}
              </div>
              <div style={{ font:`500 14px/1.55 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`, color:'var(--text-secondary)' }}>
                {lang === 'hi'
                  ? 'यह पेज सीधे नहीं खोला जा सकता। कृपया अपने WhatsApp पर भेजे गए अपॉइंटमेंट लिंक से शुरू करें।'
                  : 'This page can\'t be opened directly. Start from the appointment link sent to your WhatsApp.'}
              </div>
              <a href="/healther/opd" style={{
                marginTop:14, padding:'12px 20px', borderRadius:12,
                background:'var(--primary-600)', color:'#fff', textDecoration:'none',
                font:`600 14px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
              }}>{lang === 'hi' ? 'OPD डेमो पर जाएँ' : 'Go to OPD hub'}</a>
            </div>
          </div>
        );
      }

      return (
        <div data-screen-label={`OPD Intake · Step ${step}`} style={{
          width:390, height:844,
          background:'var(--bg-canvas)',
          borderRadius:48, overflow:'hidden', position:'relative',
          boxShadow:'0 24px 60px rgba(15,31,44,0.18), 0 0 0 1px rgba(15,31,44,0.08)',
          display:'flex', flexDirection:'column',
        }}>
          <StatusBar/>
          <TopStrip t={t} step={step} total={5} onBack={handleBack} onSaveExit={handleSaveExit}/>

          <div style={{ flex:1, overflow:'auto', display:'flex', flexDirection:'column' }}>
            <Prompt
              t={t}
              lang={lang}
              showAllAtOnce={step === 1 && !allAtOnce}
              onAllAtOnce={() => {
                setAllAtOnce(true);
                setModeKey('speak');
                setRecState('idle');
                setInterim('');
                setFinalText('');
              }}
            />
            <ModeToggle mode={mode} onChange={setModeKey} t={t}/>

            {mode === 'speak'
              ? (
                  // Three visual phases, ONE consistent control surface:
                  //   • idle (first time)        → MorphRecordButton (round)
                  //   • connecting / recording   → MorphRecordButton (bar) + LiveFactsPanel
                  //   • done (recorded, not yet re-recording) → SpeakDone playback + Edit-in-card
                  //
                  // Re-record (redoRecording / replaceRecording) flips the
                  // user back into the connecting/recording branch so the
                  // morph animation is the same as a first-time record —
                  // not the older inline SpeakDone-takes-over-the-screen UI.
                  (recState === 'done' && recPhase === 'idle' && !inlineRecMode)
                    ? <SpeakDone t={t} lang={lang} onRedo={redoRecording}
                        onReplace={replaceRecording}
                        onStopInline={stopRecording}
                        inlineRecMode={inlineRecMode}
                        level={level} interim={interim} finalText={finalText}
                        startedAtMs={startedAt}
                        facts={liveFacts}
                        extractionStatus={extractionStatus}
                        transcript={transcript} durationMs={durationMs} audioUrl={audioUrl}
                        onEditCommit={commitEditedTranscript}/>
                    : (
                      <div style={{ padding:'0 20px' }}>
                        <MorphRecordButton
                          phase={recPhase}
                          t={t} lang={lang}
                          onStart={startRecording}
                          onStop={stopRecording}
                          elapsed={Math.floor((Date.now() - (startedAt || Date.now())) / 1000)}
                          level={level}/>
                        {(recPhase === 'connecting' || recPhase === 'recording') && (
                          <LiveFactsPanel
                            t={t} lang={lang}
                            transcriptText={finalText}
                            interim={interim}
                            facts={liveFacts}
                            status={extractionStatus}/>
                        )}
                      </div>
                    )
                )
              : <TypePanel t={t} lang={lang} value={typeText} onChange={setTypeText}/>
            }

            {t.showPain && <PainRow t={t} value={painLevel} onChange={setPain}/>}
            <div style={{ height: 28 }}/>
          </div>

          <Footer t={t} offline={offline} canContinue={canContinue} onContinue={handleContinue}/>

          {/* Home indicator */}
          <div style={{
            position:'absolute', bottom:0, left:0, right:0,
            height:34, display:'flex', justifyContent:'center', alignItems:'flex-end',
            paddingBottom:8, pointerEvents:'none',
          }}>
            <div style={{ width:139, height:5, borderRadius:100, background:'rgba(0,0,0,0.25)' }}/>
          </div>

          <TweaksPanel title="Tweaks">
            <TweakSection label="Language"/>
            <TweakRadio
              label="UI language" value={lang}
              options={['hi', 'en']}
              onChange={(v) => { setTweak('lang', v); try { window.OPDBridge && window.OPDBridge.setLang(v); } catch (e) {} }}
            />
            <TweakSection label="Screen state"/>
            <TweakSelect
              label="Input mode" value={mode === 'type' ? 'typing' : 'speak'}
              options={[
                { value:'speak',  label:'Speak (mic)' },
                { value:'typing', label:'Type mode' },
              ]}
              onChange={(v) => setModeKey(v === 'typing' ? 'type' : 'speak')}
            />
            <TweakToggle
              label="Simulate offline" value={offline}
              onChange={(v) => setOffline(!!v)}
            />
            <TweakSection label="Demo data"/>
            <TweakSlider
              label="Pain right now" value={painLevel}
              min={0} max={10} step={1} unit="/10"
              onChange={setPain}
            />
          </TweaksPanel>
          {savedOpen && <SavedModal t={t} lang={lang} onResume={() => setSavedOpen(false)} onExit={exitToLanding}/>}
        </div>
      );
    }

    ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
