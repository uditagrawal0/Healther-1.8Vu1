const { useState, useEffect } = React;

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "lang": "hi",
  "submitState": "idle",
  "density": "default"
}/*EDITMODE-END*/;

// Neutral fallback. The previous fallback was the seeded Suman demo, which
// leaked through to real patients whenever the bootstrap response was empty
// (e.g. token missing on the URL). Real intake data is now fetched in an
// effect from /api/v1/opd/view/encounter/:id so this object is only used
// for the very first paint before the fetch resolves.
const INTAKE_FALLBACK = {
  personal_information: { text: '', structured: null, verbatim: '' },
  chief_complaint: { text: '', pain: '', verbatim: '' },
  history_present_illness: { text: '', bullets: [], verbatim: '' },
  health_background: { text: '' },
  allergies: { items: [], status: 'unknown', text: '', verbatim: '' },
  past_conditions: { items: [] },
  current_medications: { items: [] },
  family_history: { items: [], missing: [] },
  lifestyle: { bullets: [], verbatim: '' },
  additional_information: { items: [] },
  verbatim: { step1: '', step2: '', step3: '', step4: '', step5: '' },
};

function pickIntakeFromBridge() {
  try {
    if (window.OPDBridge && window.OPDBridge.pick) {
      return window.OPDBridge.pick('encounter.intake', INTAKE_FALLBACK);
    }
  } catch (_) {}
  return INTAKE_FALLBACK;
}

// Read once at script load so first paint isn't blank — subsequent renders
// use the React state populated by the fresh /view/encounter fetch.
let INTAKE_VALUES = pickIntakeFromBridge();

// ─── Copy (hi + en) ─────────────────────────────────────────────
const COPY = {
  hi: {
    stepLabel: 'चरण 5 / 5',
    stepName: 'जाँच और सबमिट',
    saveExit: 'सहेजें · बंद करें',
    // Header
    eyebrow: 'अंतिम चरण',
    title: 'अपनी जानकारी जाँच लें',
    sub: 'सबमिट करने से पहले एक बार देख लें — कुछ भी बदलना हो तो बदल सकती हैं।',
    edit: 'बदलें',
    add: 'जोड़ें',
    notProvided: 'नहीं भरा गया',
    saveModalTitle: 'आपकी जानकारी सहेज दी गई',
    saveModalBody: 'आप इसी WhatsApp लिंक से बाद में फिर शुरू कर सकती हैं।',
    saveModalResume: 'यहीं जारी रखें',
    saveModalExit: 'लैंडिंग पर जाएँ',
    submitFailed: 'सबमिट नहीं हुआ। कृपया फिर कोशिश करें।',
    secPersonalTitle: 'व्यक्तिगत जानकारी',
    personalLabel: 'नाम, उम्र और संपर्क',
    personalHelp: 'नाम, उम्र, लिंग, फ़ोन और शहर/इलाका',
    // Problem
    secProblemTitle: 'आपकी समस्या',
    chiefLabel: 'मुख्य शिकायत',
    chiefValue: 'घुटने में दर्द, 6 महीने से',
    painChip: 'दर्द 7/10',
    historyLabel: 'विस्तार',
    historyValue: 'दाएँ घुटने में ज़्यादा दर्द है। सुबह कड़ापन रहता है, थोड़ा चलने के बाद ठीक हो जाता है। कभी-कभी सूजन भी आती है। सीधे खड़े होने में तकलीफ़ है।',
    // Medications
    secMedsTitle: 'अभी की दवाइयाँ',
    medsAdd: 'और दवाइयाँ जोड़ें',
    medsEmpty: 'कोई दवाई नहीं बताई',
    // Allergies
    secAllergiesTitle: 'एलर्जी',
    secHealthTitle: 'स्वास्थ्य पृष्ठभूमि',
    allergiesValue: 'कोई एलर्जी नहीं',
    allergiesMeta: 'दवा · खाना · इंजेक्शन — सब के लिए',
    // Past conditions (missing)
    secPastTitle: 'पुरानी बीमारियाँ',
    pastHelp: 'अगर आप चाहें तो जोड़ सकती हैं — यह वैकल्पिक है।',
    pastAdd: 'बीमारी जोड़ें',
    // Family history (mixed)
    secFamilyTitle: 'परिवार में बीमारियाँ',
    fhMother: 'माँ', fhFather: 'पिता', fhSiblings: 'भाई-बहन',
    fhMotherValue: 'मधुमेह (डायबिटीज़)',
    fhMissingValue: 'जानकारी नहीं दी गई',
    fhEdit: 'परिवार की जानकारी बदलें',
    // Lifestyle (missing)
    secLifestyleTitle: 'जीवनशैली',
    lifestyleMeta: 'धूम्रपान · शराब · व्यायाम की आदतें',
    lifestyleAdd: 'जीवनशैली जोड़ें',
    // Reports
    secReportsTitle: 'पुरानी रिपोर्ट',
    reportsBody: 'कोई पुरानी रिपोर्ट या पर्ची है? (X-ray, खून की जाँच, वग़ैरह)',
    reportsPhoto: 'फ़ोटो लें',
    reportsUpload: 'अपलोड करें',
    reportsOptional: 'वैकल्पिक — अभी नहीं है तो बाद में भी जोड़ सकती हैं।',
    // Info bar
    infoText: 'जो नहीं भरा है, वो ठीक है। डॉक्टर साहब ज़रूरत हो तो अपॉइंटमेंट में पूछ लेंगे।',
    // Submit
    submit: 'सबमिट करें',
    submitting: 'भेज रहे हैं…',
    submitted: 'भेज दिया',
    shareNote: 'आपकी जानकारी डॉ. अरविंद शर्मा के साथ साझा होगी',
    // Success overlay
    successTitle: 'सबमिट हो गया',
    successBody: 'डॉक्टर साहब को भेज दिया गया। आपका अपॉइंटमेंट कल सुबह 10:30 बजे है।',
    successCta: 'ठीक है',
    viewAI: 'AI सारांश',
    viewVerbatim: 'जो आपने बोला',
    secAdditionalTitle: 'अतिरिक्त जानकारी',
    additionalHelp: 'डॉक्टर साहब को बताने के लिए और बातें।',
  },
  en: {
    stepLabel: 'Step 5 of 5',
    stepName: 'Review & submit',
    saveExit: 'Save & exit',
    eyebrow: 'Last step',
    title: 'Review your information',
    sub: 'Take a look before you submit — you can change anything you want.',
    edit: 'Edit',
    add: 'Add',
    notProvided: 'Not provided',
    saveModalTitle: 'Your intake is saved',
    saveModalBody: 'You can resume later from the same WhatsApp link.',
    saveModalResume: 'Continue here',
    saveModalExit: 'Go to landing',
    submitFailed: 'Could not submit. Please try again.',
    secPersonalTitle: 'Personal information',
    personalLabel: 'Name, age, and contact',
    personalHelp: 'Name, age, sex/gender, phone, and city/locality',
    secProblemTitle: 'Your problem',
    chiefLabel: 'Chief complaint',
    chiefValue: 'Knee pain, 6 months',
    painChip: 'Pain 7/10',
    historyLabel: 'History',
    historyValue: 'Right knee hurts more. Stiff in the mornings, eases after walking. Sometimes swelling. Trouble standing straight.',
    secMedsTitle: 'Current medications',
    medsAdd: 'Add more medications',
    medsEmpty: 'No medications mentioned',
    secAllergiesTitle: 'Allergies',
    secHealthTitle: 'Health background',
    allergiesValue: 'No known allergies',
    allergiesMeta: 'Covers drugs · food · injections',
    secPastTitle: 'Past medical conditions',
    pastHelp: 'You can add if you want — this is optional.',
    pastAdd: 'Add condition',
    secFamilyTitle: 'Family medical history',
    fhMother: 'Mother', fhFather: 'Father', fhSiblings: 'Siblings',
    fhMotherValue: 'Diabetes',
    fhMissingValue: 'Information not provided',
    fhEdit: 'Edit family history',
    secLifestyleTitle: 'Lifestyle',
    lifestyleMeta: 'Smoking · alcohol · exercise habits',
    lifestyleAdd: 'Add lifestyle info',
    secReportsTitle: 'Previous reports',
    reportsBody: 'Do you have any old report or prescription? (X-ray, blood test, etc.)',
    reportsPhoto: 'Take photo',
    reportsUpload: 'Upload',
    reportsOptional: 'Optional — if you don\u2019t have it now, you can add later.',
    infoText: 'What\u2019s not filled is OK. The doctor will ask in the appointment if needed.',
    submit: 'Submit',
    submitting: 'Sending\u2026',
    submitted: 'Sent',
    shareNote: 'Your information will be shared with Dr. Arvind Sharma',
    successTitle: 'Submitted',
    successBody: 'Your information has been sent to the doctor. Your appointment is tomorrow at 10:30 AM.',
    successCta: 'OK',
    viewAI: 'AI summary',
    viewVerbatim: 'What you said',
    secAdditionalTitle: 'Additional information',
    additionalHelp: 'Other things you mentioned for the doctor.',
  },
};

// ─── Icons (Lucide, 1.5–1.7 px stroke) ──────────────────────────
const I = {
  back: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 19 5 12 11 5"/></svg>,
  check: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  pencil: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>,
  plus: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  info: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>,
  camera: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>,
  paperclip: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>,
  play: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>,
  lock: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  shield: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
  mic: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>,
  x: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  stop: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>,
  // Four-pointed sparkle (AI accent) used by the AI/WORDS toggle pill.
  // The previous build referenced this icon but I.sparkles wasn't
  // defined here — that crashed the entire review page render with
  // "I.sparkles is not a function" on every card. Adding it here.
  sparkles: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.6 5.4L19 9l-5.4 1.6L12 16l-1.6-5.4L5 9l5.4-1.6L12 2zm6 12l.8 2.7L21.5 17l-2.7.8L18 20.5l-.8-2.7L14.5 17l2.7-.8L18 14z"/></svg>,
};

function ctxFromBridge() {
  try {
    const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
    const params = new URLSearchParams(window.location.search);
    const token = meta.token || params.get('token') || '';
    const encounterId = meta.encounterId
      || window.OPDBridge?.intake?.encounterId
      || window.OPDBridge?.encounter?.encounter?.id
      || '';
    return { token, encounterId };
  } catch (e) { return { token: '', encounterId: '' }; }
}

function tokenQuery(token) {
  return token ? `?token=${encodeURIComponent(token)}` : '';
}

async function postIntakeSubmit({ encounterId, token }) {
  if (!encounterId || !token) return { ok: false };
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/submit?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) return { ok: false, status: r.status };
    return { ok: true, body: await r.json() };
  } catch (e) {
    return { ok: false, error: e };
  }
}

// ─── Section patch / delete API helpers ─────────────────────────────
async function postSectionPatch({ encounterId, token, card, correctionText, lang }) {
  if (!encounterId || !token || !card || !correctionText) return { ok: false };
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/section-patch?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card, correctionText, lang: lang || 'en' }),
    });
    if (!r.ok) return { ok: false, status: r.status };
    return await r.json();
  } catch (e) { return { ok: false, error: e }; }
}

async function postSectionClear({ encounterId, token, card }) {
  if (!encounterId || !token || !card) return { ok: false };
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/section-clear?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card }),
    });
    if (!r.ok) return { ok: false, status: r.status };
    return await r.json();
  } catch (e) { return { ok: false, error: e }; }
}

async function postSectionDelete({ encounterId, token, card, field, itemIndex }) {
  if (!encounterId || !token || !card) return { ok: false };
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/intake/section-delete?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card, field, itemIndex }),
    });
    if (!r.ok) return { ok: false, status: r.status };
    return await r.json();
  } catch (e) { return { ok: false, error: e }; }
}

// ─── CardRecordPill ───────────────────────────────────────────────
// Per-card record affordance. Sits in the top-right of every review
// section card. Tap → morphs into a red pill, opens a flowing transcript
// sheet anchored to the pill, dims the host card to 40% via the
// `onRecordingChange` callback. Stop → posts to /section-patch,
// callback re-pulls the updated card payload, dim restores.
function CardRecordPill({ encounterId, token, card, lang, onPatched, onRecordingChange }) {
  const { useState, useRef, useEffect } = React;
  const [phase, setPhase] = useState('idle'); // idle | connecting | recording | working
  const [interim, setInterim] = useState('');
  const [final, setFinal] = useState('');
  const sessionRef = useRef(null);
  const tickRef = useRef(0);
  const [tick, setTick] = useState(0);
  useEffect(() => { onRecordingChange && onRecordingChange(phase === 'connecting' || phase === 'recording' || phase === 'working'); }, [phase]);
  useEffect(() => {
    if (phase !== 'recording') return;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [phase]);

  async function start() {
    if (!window.OPDVoice) { console.warn('[OPDVoice] runtime missing'); return; }
    setFinal(''); setInterim('');
    setPhase('connecting');
    const sess = window.OPDVoice.create({
      encounterId,
      sessionType: 'opd-intake',
      speaker: 'Patient',
      lang,
      onInterim: (t) => setInterim(t),
      onFinal: (t) => { setFinal((prev) => (prev ? `${prev} ${t}` : t)); setInterim(''); },
      onState: (s) => { if (s === 'recording') setPhase('recording'); },
      onError: (e) => console.warn('[OPDVoice]', e),
    });
    if (!sess) return;
    sessionRef.current = sess;
    try { await sess.start(); } catch (e) { setPhase('idle'); sessionRef.current = null; }
  }

  async function stop() {
    const sess = sessionRef.current;
    if (!sess) { setPhase('idle'); return; }
    setPhase('working');
    let result = null;
    try { result = await sess.stop(); } catch (e) {}
    sessionRef.current = null;
    const text = [final, interim, result?.transcript].filter(Boolean).join(' ').trim();
    if (text) {
      const patched = await postSectionPatch({ encounterId, token, card, correctionText: text, lang });
      if (patched?.ok && onPatched) onPatched(patched.payload);
    }
    setFinal(''); setInterim(''); setPhase('idle');
  }

  const isLive = phase === 'connecting' || phase === 'recording' || phase === 'working';
  return (
    <span style={{ position:'relative', display:'inline-flex' }}>
      <button
        aria-label={isLive ? 'Stop' : 'Edit by voice'}
        onClick={isLive ? stop : start}
        style={{
          width: isLive ? 64 : 28,
          height: 28, borderRadius: 999,
          border: 'none',
          background: isLive ? 'var(--recording, #D93025)' : 'var(--primary-50)',
          color: isLive ? '#fff' : 'var(--primary-700)',
          cursor: 'pointer', padding: 0,
          display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6,
          font:'700 11px/1 var(--font-en)',
          transition:'width 220ms cubic-bezier(.2,.7,.2,1), background 220ms ease, color 220ms ease',
          boxShadow: isLive ? '0 0 0 4px rgba(217,48,37,0.18)' : 'none',
        }}>
        {isLive
          ? <>{phase === 'working' ? <Spinner /> : I.stop(11)} <span>{phase === 'working' ? '…' : 'STOP'}</span></>
          : I.mic(15)}
      </button>
      {(phase === 'recording' || phase === 'connecting') && (
        <span
          role="dialog"
          style={{
            position:'absolute', top:36, right:0, width:260, zIndex:8,
            padding:'10px 12px',
            background:'#fff', border:'1px solid var(--border-subtle)',
            borderRadius:12, boxShadow:'0 12px 32px rgba(15,31,44,0.18)',
            // "Flow out from the pill" — anchored top-right, grows down.
            transformOrigin:'top right',
            animation:'cardPillSheet 260ms cubic-bezier(.2,.7,.2,1) both',
          }}>
          <div style={{
            font:'700 10px/1 var(--font-en)', letterSpacing:'0.06em',
            color:'var(--recording, #D93025)', textTransform:'uppercase', marginBottom:6,
          }}>{phase === 'connecting' ? 'Connecting…' : 'Listening'}</div>
          <div style={{
            font:`500 13px/1.45 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
            color:'var(--text-primary)', minHeight:38,
          }}>
            {final && <span>{final} </span>}
            <span style={{ color:'var(--text-secondary)' }}>{interim || (!final ? 'Speak to correct this section…' : '')}</span>
          </div>
        </span>
      )}
    </span>
  );
}

// ─── DeleteWithCountdown ──────────────────────────────────────────
// Inline 5→1 countdown with Undo, replacing the row content while the
// timer runs. Hard-deletes after the countdown completes.
function DeleteWithCountdown({ encounterId, token, card, field, itemIndex, label, onDeleted, onUndo, children }) {
  const { useState, useEffect, useRef } = React;
  const [pending, setPending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const timerRef = useRef(null);

  function start() {
    setPending(true);
    setSecondsLeft(5);
    timerRef.current = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          // Fire-and-forget hard delete.
          postSectionDelete({ encounterId, token, card, field, itemIndex }).then((r) => {
            if (r?.ok && onDeleted) onDeleted(r.payload);
          });
          setPending(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function undo() {
    if (timerRef.current) clearInterval(timerRef.current);
    setPending(false);
    setSecondsLeft(5);
    if (onUndo) onUndo();
  }

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  if (pending) {
    return (
      <div style={{
        display:'flex', alignItems:'center', gap:10,
        padding:'8px 10px', borderRadius:8,
        background:'var(--critical-bg, #FDECEA)',
        color:'var(--critical-text, #7A1E18)',
        font:'600 12px/1.2 var(--font-en)',
        fontVariantNumeric:'tabular-nums',
      }}>
        <span style={{
          width:22, height:22, borderRadius:'50%', flex:'none',
          background:'var(--critical-600, #C8342B)', color:'#fff',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
          font:'700 12px/1 var(--font-en)',
        }}>{secondsLeft}</span>
        <span style={{ flex:1, minWidth:0, opacity:0.65, textDecoration:'line-through' }}>
          {label}
        </span>
        <button onClick={undo} style={{
          background:'transparent', border:'1px solid var(--critical-600, #C8342B)',
          color:'var(--critical-600, #C8342B)', borderRadius:8,
          padding:'4px 10px', cursor:'pointer',
          font:'700 11px/1 var(--font-en)',
        }}>UNDO</button>
      </div>
    );
  }
  return typeof children === 'function' ? children({ requestDelete: start }) : children;
}

// Small × button used inside cards to trigger DeleteWithCountdown.
function XBtn({ onClick, size = 22 }) {
  return (
    <button onClick={onClick} aria-label="Remove" style={{
      width:size, height:size, borderRadius:'50%', flex:'none',
      background:'transparent', border:'1px solid var(--border-subtle)',
      color:'var(--text-tertiary)', cursor:'pointer', padding:0,
      display:'inline-flex', alignItems:'center', justifyContent:'center',
    }}>{I.x(12)}</button>
  );
}

// ─── CardActions ──────────────────────────────────────────────────
// Bundles the record pill + a card-level × for the entire card.
// Drops straight into Section's `action={...}` slot.
//
// Card-level clear: tap × → the entire card body collapses into a single
// "Removing in N… Undo" countdown row. After 5 seconds we hard-delete
// every field/item on the card via /section-delete. The CardActions
// component itself stays mounted (so Undo still has somewhere to live),
// but the card's host body is hidden via the `clearing` callback so the
// patient sees the destructive action happening to the visible card.
function CardActions({ card, lang, encounterId, token, onPatched, onRecordingChange, onCleared, t }) {
  const { useState, useRef, useEffect } = React;
  const [clearing, setClearing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const timerRef = useRef(null);

  function requestClear() {
    setClearing(true);
    setSecondsLeft(5);
    onCleared && onCleared({ phase: 'pending' });
    timerRef.current = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          (async () => {
            // Atomic clear in one server write — `/section-clear` nulls
            // every field + empties every items[] array + flips status
            // to "not_provided" and redrives the derived FHIR resources
            // in a single Composition mutation. Previously we fanned out
            // ~13 sequential /section-delete calls, which was slow,
            // race-prone, and would silently fail on cards that don't
            // have any of the scalar field names we hardcoded — that's
            // why the additional-information card kept rendering its
            // contents after the countdown expired in the screenshot.
            const r = await postSectionClear({ encounterId, token, card });
            setClearing(false);
            if (onPatched) onPatched();
            if (onCleared) onCleared({ phase: r?.ok ? 'done' : 'failed' });
          })();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }
  function undo() {
    if (timerRef.current) clearInterval(timerRef.current);
    setClearing(false);
    setSecondsLeft(5);
    if (onCleared) onCleared({ phase: 'cancelled' });
  }
  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  if (clearing) {
    return (
      <span style={{
        display:'inline-flex', alignItems:'center', gap:8,
        padding:'4px 8px 4px 4px', borderRadius:999,
        background:'var(--critical-bg, #FDECEA)',
        color:'var(--critical-text, #7A1E18)',
        font:'600 11px/1 var(--font-en)',
        fontVariantNumeric:'tabular-nums',
      }}>
        <span style={{
          width:22, height:22, borderRadius:'50%', flex:'none',
          background:'var(--critical-600, #C8342B)', color:'#fff',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
          font:'700 11px/1 var(--font-en)',
        }}>{secondsLeft}</span>
        <button onClick={undo} style={{
          background:'transparent', border:'1px solid var(--critical-600, #C8342B)',
          color:'var(--critical-600, #C8342B)', borderRadius:8,
          padding:'4px 8px', cursor:'pointer',
          font:'700 10px/1 var(--font-en)',
        }}>UNDO</button>
      </span>
    );
  }
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
      <CardRecordPill
        encounterId={encounterId} token={token} card={card} lang={lang}
        onPatched={onPatched} onRecordingChange={onRecordingChange}/>
      <XBtn onClick={requestClear} size={26}/>
    </span>
  );
}

// ─── iOS status bar ─────────────────────────────────────────────
function StatusBar() {
  return (
    <div style={{
      height:54, padding:'18px 28px 0', display:'flex', alignItems:'center',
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

// ─── Top strip with progress dots (same component as Step 2) ────
function TopStrip({ t, step = 5, total = 5, onBack, onSaveExit }) {
  return (
    <div style={{ background:'var(--bg-surface)', borderBottom:'1px solid var(--border-subtle)', flex:'none' }}>
      <div style={{ display:'flex', alignItems:'center', height:48, padding:'0 4px' }}>
        <button aria-label="Back" onClick={onBack} style={{
          width:44, height:44, border:'none', background:'transparent',
          color:'var(--text-primary)', cursor:'pointer',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>{I.back(22)}</button>
        <div style={{ flex:1, textAlign:'center' }}>
          <div style={{ font:'600 13px/1 inherit', color:'var(--text-secondary)' }}>{t.stepLabel}</div>
          <div style={{ font:'400 11px/1 inherit', color:'var(--text-tertiary)', marginTop:3 }}>{t.stepName}</div>
        </div>
        <button onClick={onSaveExit} style={{
          background:'transparent', border:'none', color:'var(--primary-600)',
          font:'600 13px/1 inherit', padding:'12px 14px',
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
        // For Step 5: all prior pills filled solid; current pill is filled + wider.
        const s = (done || current)
          ? { background:'var(--primary-600)' }
          : { background:'var(--border-subtle)' };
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

// ─── Review header ──────────────────────────────────────────────
function ReviewHeader({ t, lang }) {
  return (
    <div style={{ padding:'18px 20px 16px' }}>
      <div style={{
        font:'600 12px/1 inherit', color:'var(--text-tertiary)',
        letterSpacing:'0.06em', textTransform:'uppercase',
      }}>{t.eyebrow}</div>
      <h1 style={{
        font:`600 24px/1.25 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-primary)', margin:'8px 0 0', letterSpacing:'-0.01em',
      }}>{t.title}</h1>
      <p style={{
        font:'400 14px/1.5 inherit', color:'var(--text-secondary)', margin:'8px 0 0',
      }}>{t.sub}</p>
    </div>
  );
}

// ─── AI / verbatim toggle ───────────────────────────────────────
// Default behavior: every clinical section shows the AI extraction. If a
// verbatim transcript exists for the same step, a small pill lets the patient
// flip to "what I said" — useful for confirmation but not the primary view.
// Single-pill toggle between AI summary (default, highlighted) and the
// patient's own words. Old design used two side-by-side pills which ate
// ~140px of header width and pushed the title to two lines on every
// card — see the screenshot dated 2026-05-16 5:26 PM.
//
// New design: one chip. When showing AI it reads "AI" with the brand
// accent. Tap → flips to a person glyph + "Words" so the patient knows
// they're now reading their own quote. Total footprint ~52px wide.
function ViewToggle({ value, onChange, t, lang }) {
  const ai = value !== 'verbatim';
  return (
    <button
      role="switch"
      aria-checked={ai}
      onClick={() => onChange(ai ? 'verbatim' : 'ai')}
      title={ai ? t.viewVerbatim : t.viewAI}
      style={{
        display:'inline-flex', alignItems:'center', gap:5,
        height:24, padding:'0 9px', borderRadius:999,
        border: ai ? '1px solid rgba(232,161,61,0.4)' : '1px solid var(--border-default)',
        background: ai ? 'var(--ai-bg)' : 'var(--bg-subtle)',
        color: ai ? 'var(--ai-text)' : 'var(--text-secondary)',
        cursor:'pointer',
        font:`700 10.5px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        letterSpacing:'0.05em',
      }}>
      {ai
        ? (<><span style={{ display:'inline-flex' }}>{I.sparkles(11)}</span>AI</>)
        : (<><span aria-hidden style={{
            display:'inline-flex', width:11, height:11, borderRadius:'50%',
            background:'var(--text-secondary)', color:'var(--bg-surface)',
            alignItems:'center', justifyContent:'center',
            font:'700 8px/1 var(--font-en)',
          }}>“</span>WORDS</>)
      }
    </button>
  );
}

// Section + toggle: defaults to the AI view. If `verbatim` is empty there's
// no toggle, so the existing render is unchanged.
function SectionWithToggle({ title, edit, lang, t, verbatim, defaultView = 'ai', children }) {
  const [view, setView] = useState(defaultView);
  const hasVerbatim = !!String(verbatim || '').trim();
  return (
    <Section
      title={title}
      action={
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          {hasVerbatim && <ViewToggle value={view} onChange={setView} t={t} lang={lang}/>}
          {edit}
        </div>
      }
      lang={lang}>
      {view === 'verbatim' && hasVerbatim ? (
        <FieldValue lang={lang}>{verbatim}</FieldValue>
      ) : (typeof children === 'function' ? children() : children)}
    </Section>
  );
}

// ─── Section wrapper ────────────────────────────────────────────
function Section({ title, action, missing = false, children, lang }) {
  return (
    <section style={{
      background: missing ? 'var(--bg-canvas)' : 'var(--bg-surface)',
      border: missing ? '1.5px dashed var(--border-default)' : '1px solid var(--border-subtle)',
      borderRadius:14, padding:'14px 16px 16px',
      boxShadow: missing ? 'none' : 'var(--shadow-sm)',
    }}>
      <header style={{
        display:'flex', alignItems:'center', justifyContent:'space-between',
        gap:8, marginBottom:10,
      }}>
        <h2 style={{
          font:`600 15px/1.25 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-primary)', margin:0,
        }}>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function EditLink({ label, onClick }) {
  return (
    <button onClick={onClick} style={{
      display:'inline-flex', alignItems:'center', gap:4,
      background:'transparent', border:'none',
      color:'var(--primary-600)', font:'600 13px/1 inherit',
      cursor:'pointer', padding:'6px 4px', minHeight:32,
    }}>
      {I.pencil(13)} {label}
    </button>
  );
}

function AddLink({ label, onClick }) {
  return (
    <button onClick={onClick} style={{
      display:'inline-flex', alignItems:'center', gap:6,
      background:'transparent', border:'none',
      color:'var(--primary-600)', font:'600 14px/1 inherit',
      cursor:'pointer', padding:'10px 0', marginTop:6,
    }}>
      {I.plus(15)} {label}
    </button>
  );
}

// ─── Reusable bits ──────────────────────────────────────────────
function FieldLabel({ children }) {
  return (
    <div style={{
      font:'500 11px/1 inherit', color:'var(--text-tertiary)',
      letterSpacing:'0.06em', textTransform:'uppercase',
    }}>{children}</div>
  );
}

function FieldValue({ children, lang, size = 'base' }) {
  const sz = size === 'lg' ? 17 : size === 'sm' ? 13 : 15;
  const lh = size === 'lg' ? 1.4 : 1.5;
  return (
    <div style={{
      font:`500 ${sz}px/${lh} ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
      color:'var(--text-primary)',
    }}>{children}</div>
  );
}

// ─── Section 1: Personal information ────────────────────────────
function SecPersonal({ t, lang, onEdit, actions, recording }) {
  const pi = INTAKE_VALUES.personal_information || {};
  const structured = pi.structured || null;
  const verbatim = pi.verbatim || INTAKE_VALUES.verbatim?.step1 || '';
  const summary = pi.text || '';
  if (!structured && !summary) {
    return (
      <SecMissing
        t={t} lang={lang}
        title={t.secPersonalTitle}
        meta={t.personalHelp}
        addLabel={t.add + ' ' + t.secPersonalTitle.toLowerCase()}
        onAdd={onEdit}
      />
    );
  }
  return (
    <SectionWithToggle
      t={t} lang={lang}
      title={t.secPersonalTitle}
      edit={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>}
      verbatim={verbatim}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <FieldLabel>{t.personalLabel}</FieldLabel>
        {structured ? (
          <div style={{ display:'flex', flexDirection:'column', gap:6, marginTop:8 }}>
            {[
              ['name', 'Name'], ['age', 'Age'], ['sex', 'Sex/Gender'],
              ['phone', 'Phone'], ['locality', 'Locality'],
            ].filter(([k]) => structured[k]).map(([k, lbl]) => (
              <EditableFieldRow
                key={k} label={lbl} value={structured[k]} lang={lang}
                card={actions?.card} field={k}
                encounterId={actions?.encounterId} token={actions?.token}
                onChanged={actions?.onPatched}
              />
            ))}
          </div>
        ) : (
          <div style={{ marginTop:6 }}>
            <FieldValue lang={lang}>{summary || t.notProvided}</FieldValue>
          </div>
        )}
        <div style={{
          font:`400 12px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-tertiary)', marginTop:8,
        }}>{t.personalHelp}</div>
      </div>
    </SectionWithToggle>
  );
}

// ─── EditableFieldRow ─────────────────────────────────────────────
// One row in a scalar card (Personal, Lifestyle). Always editable: tap
// the value to switch to a text input. Saving fires a section-patch so
// the AI sees the new value as a correction and other fields stay put.
// Inline × runs DeleteWithCountdown on this single field.
function EditableFieldRow({ label, value, lang, card, field, encounterId, token, onChanged }) {
  const { useState } = React;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value || '');
  async function commit() {
    setEditing(false);
    const next = text.trim();
    if (!next || next === value) return;
    // Save by patching the section with a natural-language correction
    // sentence — the patch prompt will identify which field to update.
    const correctionText = `My ${String(label).toLowerCase()} is ${next}.`;
    await postSectionPatch({ encounterId, token, card, correctionText, lang });
    if (onChanged) onChanged();
  }
  return (
    <DeleteWithCountdown
      encounterId={encounterId} token={token} card={card} field={field}
      label={`${label}: ${value || ''}`}
      onDeleted={onChanged}>
      {({ requestDelete }) => (
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{
            font:'500 11px/1.2 var(--font-en)', color:'var(--text-tertiary)',
            letterSpacing:'0.06em', textTransform:'uppercase', minWidth:80,
          }}>{label}</div>
          <div style={{ flex:1, minWidth:0 }}>
            {editing ? (
              <input
                value={text} onChange={(e) => setText(e.target.value)}
                autoFocus onBlur={commit}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
                style={{
                  width:'100%', padding:'6px 8px', borderRadius:6,
                  border:'1.5px solid var(--ai-border)', outline:'none',
                  font:`500 15px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                  color:'var(--text-primary)', background:'#fff',
                }}/>
            ) : (
              <button onClick={() => setEditing(true)} style={{
                display:'block', width:'100%', textAlign:'left',
                background:'transparent', border:'none', padding:0, margin:0,
                cursor:'text', color:'inherit',
              }}>
                <FieldValue lang={lang}>{value}</FieldValue>
              </button>
            )}
          </div>
          <XBtn onClick={requestDelete} size={20}/>
        </div>
      )}
    </DeleteWithCountdown>
  );
}

function SecProblem({ t, lang, onEditProblem, onEditDetails, chiefActions, hpiActions, chiefRecording, hpiRecording }) {
  const historyText = INTAKE_VALUES.history_present_illness.text
    || (INTAKE_VALUES.history_present_illness.bullets || []).join(' ');
  const chiefDoctor = INTAKE_VALUES.chief_complaint?.doctor
    || INTAKE_VALUES.chief_complaint?.text
    || '';
  const chiefPatient = INTAKE_VALUES.chief_complaint?.patient
    || INTAKE_VALUES.chief_complaint?.verbatim
    || INTAKE_VALUES.verbatim?.step2
    || '';
  const chiefVerbatim = INTAKE_VALUES.chief_complaint?.verbatim || INTAKE_VALUES.verbatim?.step2 || '';
  const historyVerbatim = INTAKE_VALUES.history_present_illness?.verbatim || INTAKE_VALUES.verbatim?.step3 || '';
  return (
    <SectionWithToggle
      t={t} lang={lang}
      title={t.secProblemTitle}
      edit={chiefActions ? <CardActions {...chiefActions}/> : <EditLink label={t.edit} onClick={onEditProblem}/>}
      verbatim={[chiefVerbatim, historyVerbatim].filter(Boolean).join('\n\n')}>
      <div style={{ opacity: chiefRecording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <FieldLabel>{t.chiefLabel}</FieldLabel>
        {/* Doctor-facing clinical line (big), patient verbatim line
            (small grey) underneath. Both come from the chief_complaint
            prompt; we never echo the raw transcript here. */}
        <div style={{ marginTop:6 }}>
          <FieldValue lang={lang} size="lg">
            {chiefDoctor || t.notProvided}
          </FieldValue>
          {chiefPatient && chiefPatient !== chiefDoctor && (
            <div style={{
              marginTop:4,
              fontFamily: lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)',
              fontWeight: 400,
              fontSize: 12.5,
              lineHeight: 1.45,
              fontStyle: 'italic',
              color:'var(--text-tertiary)',
            }}>“{chiefPatient}”</div>
          )}
        </div>
      </div>

      <div style={{ height:1, background:'var(--border-subtle)', margin:'14px 0' }}/>

      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <FieldLabel>{t.historyLabel}</FieldLabel>
        {hpiActions ? <CardActions {...hpiActions}/> : <EditLink label={t.edit} onClick={onEditDetails}/>}
      </div>
      <div style={{ marginTop:6, opacity: hpiRecording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <FieldValue lang={lang}>{historyText || t.notProvided}</FieldValue>
      </div>
    </SectionWithToggle>
  );
}

// ─── Section 2: Medications ─────────────────────────────────────
// Renders ONLY what the patient actually said. No demo Telmisartan, no
// "Every morning · for blood pressure" filler. If the extractor produced
// zero structured items but the patient narrated something general about
// their health, we surface that as a Health background card instead.
function SecMeds({ t, lang, onEdit, actions, recording }) {
  const meds = (INTAKE_VALUES.current_medications?.items || []).filter(Boolean);
  const healthText = INTAKE_VALUES.health_background?.text || '';
  if (!meds.length && healthText) {
    return (
      <Section title={t.secHealthTitle} action={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>} lang={lang}>
        <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
          <FieldValue lang={lang}>{healthText}</FieldValue>
        </div>
      </Section>
    );
  }
  return (
    <Section title={t.secMedsTitle} action={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>} lang={lang}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        {meds.length ? meds.map((med, i) => (
          <DeleteWithCountdown
            key={`med-${i}`}
            encounterId={actions?.encounterId} token={actions?.token}
            card={actions?.card} itemIndex={i}
            label={`${med.name || ''}${(med.sub || med.frequency || med.dose || med.duration) ? ' · ' + (med.sub || [med.dose, med.frequency, med.duration].filter(Boolean).join(' · ')) : ''}`}
            onDeleted={actions?.onPatched}>
            {({ requestDelete }) => (
              <div style={{
                display:'flex', alignItems:'flex-start', gap:12,
                padding:'10px 12px', marginBottom: i < meds.length - 1 ? 8 : 0,
                background:'var(--bg-subtle)', borderRadius:10,
              }}>
                <div style={{
                  width:36, height:36, borderRadius:8, flex:'none',
                  background:'var(--bg-surface)', border:'1px solid var(--border-subtle)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  font:'700 11px/1 var(--font-en)', color:'var(--primary-700)',
                  letterSpacing:'0.02em',
                }}>Rx</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{
                    font:'600 15px/1.25 var(--font-en)', color:'var(--text-primary)',
                    fontVariantNumeric:'tabular-nums',
                  }}>{med.name || ''}</div>
                  {(med.sub || med.dose || med.frequency || med.duration) && (
                    <div style={{
                      font:`400 13px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                      color:'var(--text-secondary)', marginTop:3,
                    }}>{med.sub || [med.dose, med.frequency, med.duration].filter(Boolean).join(' · ')}</div>
                  )}
                </div>
                <XBtn onClick={requestDelete} size={22}/>
              </div>
            )}
          </DeleteWithCountdown>
        )) : (
          <div style={{
            padding:'10px 12px', borderRadius:10,
            background:'var(--bg-subtle)',
            font:`500 13px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
            color:'var(--text-tertiary)',
          }}>{t.medsEmpty}</div>
        )}
        <AddLink label={t.medsAdd} onClick={onEdit}/>
      </div>
    </Section>
  );
}

// ─── Section 3: Allergies (filled, definitive) ──────────────────
function SecAllergies({ t, lang, onEdit, actions, recording }) {
  const allergyItems = INTAKE_VALUES.allergies.items || [];
  const allergyStatus = INTAKE_VALUES.allergies.status || 'unknown';
  if (allergyStatus !== 'absent' && !allergyItems.length && !INTAKE_VALUES.allergies.text) {
    return (
      <SecMissing
        t={t} lang={lang}
        title={t.secAllergiesTitle}
        meta={t.allergiesMeta}
        addLabel={t.add + ' ' + t.secAllergiesTitle.toLowerCase()}
        onAdd={onEdit}
      />
    );
  }
  const allergiesText = allergyStatus === 'absent'
    ? (INTAKE_VALUES.allergies.text || t.allergiesValue)
    : allergyItems.map((x) => x.name || String(x)).join(', ');
  const verbatim = INTAKE_VALUES.allergies?.verbatim || INTAKE_VALUES.verbatim?.step4 || '';
  return (
    <SectionWithToggle
      t={t} lang={lang}
      title={t.secAllergiesTitle}
      edit={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>}
      verbatim={verbatim}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease', display:'flex', alignItems:'center', gap:10 }}>
        <span style={{
          width:24, height:24, borderRadius:'50%', flex:'none',
          background:'var(--verified-bg)', color:'var(--verified-border)',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
        }}>{I.check(15)}</span>
        <div>
          <FieldValue lang={lang} size="lg">{allergiesText}</FieldValue>
          <div style={{
            font:`400 12px/1.3 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
            color:'var(--text-tertiary)', marginTop:3,
          }}>{t.allergiesMeta}</div>
        </div>
      </div>
    </SectionWithToggle>
  );
}

function SecPast({ t, lang, onEdit, actions, recording }) {
  const items = (INTAKE_VALUES.past_conditions?.items || []).filter(Boolean);
  if (!items.length) {
    return (
      <SecMissing
        t={t} lang={lang}
        title={t.secPastTitle}
        meta={t.pastHelp}
        addLabel={t.pastAdd}
        onAdd={onEdit}
      />
    );
  }
  return (
    <Section title={t.secPastTitle} action={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>} lang={lang}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        {items.map((it, i) => {
          const sub = [it.since, it.status].filter(Boolean).join(' · ');
          return (
            <DeleteWithCountdown
              key={`past-${i}`}
              encounterId={actions?.encounterId} token={actions?.token}
              card={actions?.card} itemIndex={i}
              label={`${it.condition || ''}${sub ? ' · ' + sub : ''}`}
              onDeleted={actions?.onPatched}>
              {({ requestDelete }) => (
                <div style={{
                  display:'flex', alignItems:'center', gap:10,
                  padding:'10px 12px', marginBottom: i < items.length - 1 ? 8 : 0,
                  background:'var(--bg-subtle)', borderRadius:10,
                }}>
                  <div style={{ flex:1, minWidth:0 }}>
                    <FieldValue lang={lang}>{it.condition || t.notProvided}</FieldValue>
                    {sub && (
                      <div style={{
                        font:`400 12px/1.35 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                        color:'var(--text-tertiary)', marginTop:3,
                      }}>{sub}</div>
                    )}
                  </div>
                  <XBtn onClick={requestDelete} size={22}/>
                </div>
              )}
            </DeleteWithCountdown>
          );
        })}
        <AddLink label={t.pastAdd} onClick={onEdit}/>
      </div>
    </Section>
  );
}

// ─── Section: Lifestyle (AI extraction, with verbatim toggle) ───
function SecLifestyle({ t, lang, onEdit, actions, recording }) {
  const ls = INTAKE_VALUES.lifestyle || { bullets: [] };
  const bullets = ls.bullets || [];
  const verbatim = ls.verbatim || INTAKE_VALUES.verbatim?.step5 || '';
  if (!bullets.length && !verbatim) {
    return (
      <SecMissing
        t={t} lang={lang}
        title={t.secLifestyleTitle}
        meta={t.lifestyleMeta}
        addLabel={t.lifestyleAdd}
        onAdd={onEdit}
      />
    );
  }
  return (
    <SectionWithToggle
      t={t} lang={lang}
      title={t.secLifestyleTitle}
      edit={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>}
      verbatim={verbatim}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
          {bullets.length
            ? bullets.map((b, i) => (
                <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:8 }}>
                  <span style={{
                    width:5, height:5, borderRadius:'50%', marginTop:9,
                    background:'var(--primary-600)', flex:'none',
                  }}/>
                  <FieldValue lang={lang}>{b}</FieldValue>
                </div>
              ))
            : <FieldValue lang={lang}>{verbatim}</FieldValue>
          }
        </div>
        <div style={{
          font:`400 12px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-tertiary)', marginTop:8,
        }}>{t.lifestyleMeta}</div>
      </div>
    </SectionWithToggle>
  );
}

// ─── Section: Additional info (live-extracted, unmapped facts) ──
function SecAdditional({ t, lang, actions, recording, encounterId, token, onChanged }) {
  const items = INTAKE_VALUES.additional_information?.items || [];
  if (!items.length) return null;
  return (
    <Section
      title={t.secAdditionalTitle}
      action={actions ? <CardActions {...actions}/> : null}
      lang={lang}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {items.map((it, idx) => (
            <DeleteWithCountdown
              key={idx}
              encounterId={encounterId} token={token}
              card="additional_information" itemIndex={idx}
              label={`${it.label}: ${it.value}`}
              onDeleted={onChanged}>
              {({ requestDelete }) => (
                // Stacked layout: tiny uppercase label across the top
                // (with the × inline so it stays in the same row), value
                // on the next line at full width. This kills the wasted
                // half-and-half grid the older design used, which left
                // the value squeezed into ~150px with a 4-line wrap.
                <div style={{
                  padding:'8px 10px', borderRadius:10,
                  background:'var(--bg-subtle)',
                }}>
                  <div style={{
                    display:'flex', alignItems:'center', justifyContent:'space-between',
                    gap:8, marginBottom:4,
                  }}>
                    <div style={{
                      font:'600 10.5px/1.2 var(--font-en)', color:'var(--text-tertiary)',
                      letterSpacing:'0.06em', textTransform:'uppercase',
                    }}>{it.label}</div>
                    <XBtn onClick={requestDelete} size={20}/>
                  </div>
                  <FieldValue lang={lang}>{it.value}</FieldValue>
                  {it.reason && (
                    <div style={{
                      font:`400 italic 11px/1.35 var(--font-en)`,
                      color:'var(--text-tertiary)', marginTop:4,
                    }}>{it.reason}</div>
                  )}
                </div>
              )}
            </DeleteWithCountdown>
          ))}
        </div>
        <div style={{
          font:`400 12px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-tertiary)', marginTop:10,
        }}>{t.additionalHelp}</div>
      </div>
    </Section>
  );
}

// ─── Generic missing-section card ───────────────────────────────
function SecMissing({ t, lang, title, meta, addLabel, onAdd }) {
  return (
    <Section title={title} missing lang={lang}>
      <div style={{
        font:`400 italic 15px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-tertiary)',
      }}>{t.notProvided}</div>
      {meta && (
        <div style={{
          font:`400 13px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-secondary)', marginTop:6,
        }}>{meta}</div>
      )}
      <AddLink label={addLabel} onClick={onAdd}/>
    </Section>
  );
}

// ─── Section 5: Family history (mixed) ──────────────────────────
function SecFamily({ t, lang, onEdit, actions, recording }) {
  // Map relations (English data) back to the localized labels in COPY.
  const labelFor = (relation) => {
    if (/mother/i.test(relation))   return t.fhMother;
    if (/father/i.test(relation))   return t.fhFather;
    if (/sibling/i.test(relation))  return t.fhSiblings;
    return relation;
  };
  const items = INTAKE_VALUES.family_history.items || [];
  const filledRows = items.map((it, originalIdx) => ({
    label: labelFor(it.relation),
    value: it.condition,
    filled: true,
    itemIndex: originalIdx,
  }));
  const missingRows = (INTAKE_VALUES.family_history.missing || []).map(rel => ({
    label: labelFor(rel),
    value: t.fhMissingValue,
    filled: false,
  }));
  const rows = [...filledRows, ...missingRows];
  return (
    <Section title={t.secFamilyTitle} action={actions ? <CardActions {...actions}/> : <EditLink label={t.edit} onClick={onEdit}/>} lang={lang}>
      <div style={{ opacity: recording ? 0.4 : 1, transition:'opacity 200ms ease' }}>
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {rows.map((r, idx) => {
            const rowJSX = (extra) => (
              <div style={{
                display:'flex', alignItems:'center', gap:12,
                padding:'10px 12px', borderRadius:10,
                background: r.filled ? 'var(--bg-subtle)' : 'transparent',
                border: r.filled ? '1px solid transparent' : '1px dashed var(--border-default)',
              }}>
                <div style={{
                  font:`500 12px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                  color:'var(--text-tertiary)', minWidth:64, flex:'none',
                }}>{r.label}</div>
                <div style={{
                  flex:1,
                  font:`${r.filled ? '500' : '400'} 14px/1.35 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
                  color: r.filled ? 'var(--text-primary)' : 'var(--text-tertiary)',
                  fontStyle: r.filled ? 'normal' : 'italic',
                }}>{r.value}</div>
                {r.filled && extra}
              </div>
            );
            if (r.filled && actions) {
              return (
                <DeleteWithCountdown
                  key={idx}
                  encounterId={actions.encounterId} token={actions.token}
                  card="family_history" itemIndex={r.itemIndex}
                  label={`${r.label}: ${r.value}`}
                  onDeleted={actions.onPatched}>
                  {({ requestDelete }) => rowJSX(<XBtn onClick={requestDelete} size={20}/>)}
                </DeleteWithCountdown>
              );
            }
            return <div key={idx}>{rowJSX(null)}</div>;
          })}
        </div>
        <AddLink label={t.fhEdit} onClick={onEdit}/>
      </div>
    </Section>
  );
}

// ─── Section 7: Reports (optional, upload) ──────────────────────
function SecReports({ t, lang }) {
  const btn = (icon, label) => (
    <button style={{
      flex:1, height:64,
      background:'var(--bg-surface)',
      border:'1.5px dashed var(--border-default)',
      borderRadius:12, cursor:'pointer',
      display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4,
      color:'var(--primary-700)',
      font:`600 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
    }}>
      <span style={{ color:'var(--primary-600)' }}>{icon}</span>
      {label}
    </button>
  );
  return (
    <Section title={t.secReportsTitle} lang={lang}>
      <div style={{
        font:`400 14px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-secondary)', marginBottom:12,
      }}>{t.reportsBody}</div>
      <div style={{ display:'flex', gap:10 }}>
        {btn(I.camera(20), t.reportsPhoto)}
        {btn(I.paperclip(20), t.reportsUpload)}
      </div>
      <div style={{
        font:`400 12px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-tertiary)', marginTop:10,
      }}>{t.reportsOptional}</div>
    </Section>
  );
}

// ─── Information bar (calm, non-judgmental) ─────────────────────
function InfoBar({ t, lang }) {
  return (
    <div style={{
      display:'flex', alignItems:'flex-start', gap:10,
      padding:'12px 14px', borderRadius:12,
      background:'var(--bg-subtle)',
    }}>
      <span style={{ color:'var(--text-tertiary)', flex:'none', marginTop:1 }}>{I.info(18)}</span>
      <div style={{
        flex:1,
        font:`400 13px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-secondary)',
      }}>{t.infoText}</div>
    </div>
  );
}

// ─── Submit footer (sticky bottom) ──────────────────────────────
function SubmitFooter({ t, lang, state, onSubmit }) {
  const submitting = state === 'submitting';
  const submitted  = state === 'submitted';
  const label = submitted ? t.submitted : submitting ? t.submitting : t.submit;
  return (
    <div style={{
      position:'sticky', bottom:0, flex:'none',
      background:'var(--bg-surface)',
      borderTop:'1px solid var(--border-subtle)',
      padding:'14px 20px 28px',
    }}>
      <button data-opd-skip-route onClick={onSubmit} disabled={submitting || submitted} style={{
        width:'100%', height:56, borderRadius:14, border:'none',
        background: submitted ? 'var(--verified-border)' : 'var(--primary-600)',
        color:'#fff', cursor: submitting ? 'progress' : 'pointer',
        font:`600 17px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        display:'inline-flex', alignItems:'center', justifyContent:'center', gap:10,
        boxShadow:'0 4px 12px rgba(15,109,140,0.18)',
        opacity: submitting ? 0.85 : 1,
        transition:'background 200ms ease',
      }}>
        {submitted && <span style={{ display:'inline-flex' }}>{I.check(20)}</span>}
        {submitting && <Spinner/>}
        {label}
      </button>
      <div style={{
        font:`400 11.5px/1.4 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        color:'var(--text-tertiary)', textAlign:'center', marginTop:10,
        display:'inline-flex', alignItems:'center', gap:5, width:'100%', justifyContent:'center',
      }}>
        <span style={{ color:'var(--text-tertiary)', display:'inline-flex' }}>{I.lock(11)}</span>
        {t.shareNote}
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" style={{ animation:'mc-spin 0.9s linear infinite' }}>
      <style>{`@keyframes mc-spin { to { transform: rotate(360deg); } }`}</style>
      <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.3)" strokeWidth="3" fill="none"/>
      <path d="M21 12a9 9 0 0 0-9-9" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round"/>
    </svg>
  );
}

// ─── Success overlay ────────────────────────────────────────────
function SuccessOverlay({ t, lang, onDismiss }) {
  return (
    <div style={{
      position:'absolute', inset:0,
      background:'rgba(15,31,44,0.45)', backdropFilter:'blur(2px)',
      display:'flex', alignItems:'center', justifyContent:'center',
      padding:20, zIndex:10,
    }} className="mc-anim" onClick={onDismiss}>
      <div onClick={e => e.stopPropagation()} style={{
        background:'var(--bg-surface)', borderRadius:18,
        padding:'24px 22px 20px', maxWidth:300, width:'100%',
        textAlign:'center', boxShadow:'var(--shadow-lg)',
        animation:'mc-fade-in 240ms ease',
      }}>
        <div style={{
          width:64, height:64, borderRadius:'50%', margin:'0 auto 14px',
          background:'var(--verified-bg)', color:'var(--verified-border)',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
          animation:'mc-check-pop 360ms cubic-bezier(0.2,0,0,1) both',
        }}>{I.check(32)}</div>
        <div style={{
          font:`600 18px/1.3 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-primary)',
        }}>{t.successTitle}</div>
        <p style={{
          font:`400 14px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-secondary)', margin:'8px 0 18px',
        }}>{t.successBody}</p>
        <button onClick={onDismiss} style={{
          width:'100%', height:46, borderRadius:12, border:'none',
          background:'var(--primary-600)', color:'#fff', cursor:'pointer',
          font:`600 15px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
        }}>{t.successCta}</button>
      </div>
    </div>
  );
}

function SavedModal({ t, lang, onResume, onExit }) {
  return (
    <div onClick={onResume} style={{
      position:'absolute', inset:0,
      background:'rgba(15,31,44,0.45)', backdropFilter:'blur(2px)',
      display:'flex', alignItems:'center', justifyContent:'center',
      padding:20, zIndex:10,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background:'var(--bg-surface)', borderRadius:18,
        padding:'24px 22px 20px', maxWidth:300, width:'100%',
        boxShadow:'var(--shadow-lg)', animation:'mc-fade-in 240ms ease',
      }}>
        <div style={{ color:'var(--verified-border)', marginBottom:10 }}>{I.shield(30)}</div>
        <div style={{
          font:`600 18px/1.3 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-primary)',
        }}>{t.saveModalTitle}</div>
        <p style={{
          font:`400 14px/1.5 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          color:'var(--text-secondary)', margin:'8px 0 18px',
        }}>{t.saveModalBody}</p>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={onExit} style={{
            flex:1, height:44, borderRadius:12, border:'1px solid var(--border-default)',
            background:'var(--bg-surface)', color:'var(--text-secondary)', cursor:'pointer',
            font:`600 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          }}>{t.saveModalExit}</button>
          <button onClick={onResume} style={{
            flex:1, height:44, borderRadius:12, border:'none',
            background:'var(--primary-600)', color:'#fff', cursor:'pointer',
            font:`600 13px/1 ${lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)'}`,
          }}>{t.saveModalResume}</button>
        </div>
      </div>
    </div>
  );
}

// ─── ReviewBlocker ──────────────────────────────────────────────
// Rendered in place of the full review when the server-side session is
// missing or invalid. Keeps the iPhone frame so the page never appears
// completely blank — what the user calls "the review page isn't opening".
function ReviewBlocker({ lang, state, detail, encounterId, token }) {
  const COPY_BLOCK = {
    en: {
      title: state === 'unauthorised'
        ? 'This link has expired'
        : state === 'no-session'
          ? 'Open from your appointment link'
          : 'We could not load your information',
      body: state === 'unauthorised'
        ? 'Your secure intake link is no longer valid. Please open the latest link from your SMS / WhatsApp.'
        : state === 'no-session'
          ? 'The review page can only be opened from the secure link the clinic sent you.'
          : 'We tried to fetch your intake from the server but the request failed. You can retry, or open a fresh intake link.',
      retry: 'Retry',
      hint: 'If you are mid-visit, ask the reception desk for a fresh link.',
      tech: 'Technical detail',
    },
    hi: {
      title: state === 'unauthorised'
        ? 'यह लिंक समाप्त हो गया है'
        : state === 'no-session'
          ? 'अपॉइंटमेंट लिंक से खोलें'
          : 'जानकारी लोड नहीं हो सकी',
      body: state === 'unauthorised'
        ? 'आपका सुरक्षित लिंक अब मान्य नहीं है। कृपया SMS / WhatsApp में मिला सबसे नया लिंक खोलें।'
        : state === 'no-session'
          ? 'समीक्षा पेज केवल क्लिनिक के भेजे गए सुरक्षित लिंक से खोला जा सकता है।'
          : 'सर्वर से जानकारी लाने में दिक्कत आई। पुनः प्रयास करें या नया लिंक खोलें।',
      retry: 'पुनः प्रयास',
      hint: 'अगर आप अभी क्लिनिक में हैं तो रिसेप्शन से नया लिंक मांगें।',
      tech: 'तकनीकी विवरण',
    },
  };
  const c = COPY_BLOCK[lang] || COPY_BLOCK.en;
  return (
    <div data-screen-label="OPD Intake · Review · Blocked" style={{
      width:390, height:844,
      background:'var(--bg-canvas)',
      borderRadius:48, overflow:'hidden', position:'relative',
      boxShadow:'0 24px 60px rgba(15,31,44,0.18), 0 0 0 1px rgba(15,31,44,0.08)',
      display:'flex', flexDirection:'column',
    }}>
      <div style={{
        flex:1, display:'flex', flexDirection:'column',
        alignItems:'center', justifyContent:'center',
        padding:'24px 28px', textAlign:'center',
      }}>
        <div style={{
          width:64, height:64, borderRadius:'50%',
          background:'var(--warning-bg)', color:'var(--warning-600)',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
          marginBottom:18,
        }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <div style={{
          fontSize:20, fontWeight:600, lineHeight:1.25,
          fontFamily: lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)',
          color:'var(--text-primary)', marginBottom:8,
        }}>{c.title}</div>
        <div style={{
          fontSize:14, lineHeight:1.5, fontWeight:400,
          fontFamily: lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)',
          color:'var(--text-secondary)', maxWidth:300, marginBottom:16,
        }}>{c.body}</div>
        <button
          onClick={() => window.location.reload()}
          style={{
            height:44, padding:'0 22px', borderRadius:24, border:'none',
            background:'var(--primary-600)', color:'#fff', cursor:'pointer',
            fontSize:14, fontWeight:600,
            fontFamily: lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)',
          }}
        >{c.retry}</button>
        <div style={{
          marginTop:18, fontSize:12, lineHeight:1.5, fontWeight:400,
          fontFamily: lang === 'hi' ? 'var(--font-hi)' : 'var(--font-en)',
          color:'var(--text-tertiary)', maxWidth:300,
        }}>{c.hint}</div>
        {(detail || encounterId) && (
          <details style={{ marginTop:14, fontSize:11, color:'var(--text-tertiary)', maxWidth:320 }}>
            <summary style={{ cursor:'pointer' }}>{c.tech}</summary>
            <div style={{ textAlign:'left', marginTop:6, wordBreak:'break-all' }}>
              <div>state: <code>{state}</code></div>
              {detail && <div>error: <code>{detail}</code></div>}
              {encounterId && <div>encounter: <code>{encounterId}</code></div>}
              <div>token present: <code>{token ? 'yes' : 'no'}</code></div>
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

// ─── App ────────────────────────────────────────────────────────
function App() {
  const [tw, setTweak] = useTweaks(TWEAK_DEFAULTS);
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
  const t = COPY[lang];
  const density = tw.density || 'default';
  const { token, encounterId } = ctxFromBridge();
  const [savedOpen, setSavedOpen] = useState(false);
  // Forces re-render after we refresh INTAKE_VALUES with a fresh fetch.
  const [, bumpRender] = useState(0);
  // 'idle' | 'loading' | 'ready' | 'no-session' | 'unauthorised' | 'error'
  const [loadState, setLoadState] = useState(token && encounterId ? 'loading' : 'no-session');
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    document.body.setAttribute('data-lang', lang);
    document.documentElement.setAttribute('lang', lang === 'hi' ? 'hi' : 'en');
  }, [lang]);

  // Always pull the latest intake shape from the server when the review page
  // mounts. Also exposed via `refreshIntake()` so per-card patch / delete
  // can re-fetch after a write.
  //
  // Failure semantics matter here: silently swallowing fetch errors is what
  // produced the "review page won't open for my last patient" report — the
  // user opened an old magic-link tab where the server-side encounter had
  // been recycled (or the dev-server SESSION_SECRET had rotated, invalidating
  // the token). The bootstrap returned an empty shell, the refresh fetch
  // 401'd, and the page sat on the fallback shape forever. We now surface
  // those failures so the patient (and we) know what's going on.
  const refreshIntake = React.useCallback(async () => {
    if (!encounterId || !token) {
      setLoadState('no-session');
      return;
    }
    setLoadState('loading');
    try {
      const url = `/api/v1/opd/view/encounter/${encodeURIComponent(encounterId)}?token=${encodeURIComponent(token)}`;
      const r = await fetch(url, { headers: { 'Content-Type': 'application/json' } });
      if (r.status === 401 || r.status === 403) {
        setLoadState('unauthorised');
        setLoadError(`HTTP ${r.status}`);
        return;
      }
      if (r.status === 404) {
        setLoadState('error');
        setLoadError('Encounter not found on server (was the dev server restarted?)');
        return;
      }
      if (!r.ok) {
        setLoadState('error');
        setLoadError(`HTTP ${r.status}`);
        return;
      }
      const data = await r.json();
      const intake = data?.intake || data?.encounter?.intake;
      if (intake) {
        INTAKE_VALUES = intake;
        bumpRender((n) => n + 1);
        setLoadState('ready');
      } else {
        setLoadState('error');
        setLoadError('Server returned no intake data for this encounter');
      }
    } catch (e) {
      setLoadState('error');
      setLoadError(String(e?.message || e));
    }
  }, [encounterId, token]);
  useEffect(() => { refreshIntake(); }, [refreshIntake]);

  // While a per-card record pill is open we dim that card's host to 40%
  // (the "still see your context but it's not the active surface" effect
  // the user asked for). We track which card is recording in App so the
  // section component can read it and dim itself.
  const [recordingCard, setRecordingCard] = useState(null);
  // Tracks card-level clear countdowns so the section body can fade to a
  // soft strike-through while the patient still has the option to Undo.
  const [clearingCard, setClearingCard] = useState(null);
  const cardActionsFor = (card) => ({
    card, lang, encounterId, token,
    onPatched: () => refreshIntake(),
    onRecordingChange: (on) => setRecordingCard(on ? card : null),
    onCleared: ({ phase }) => {
      if (phase === 'pending') setClearingCard(card);
      else setClearingCard((c) => (c === card ? null : c));
    },
    t,
  });
  // Wrap a section's children in a dim layer when the card is recording
  // OR clearing — same UX cue: "this is the surface I'm acting on right
  // now, but I can still see it".
  const dimWhenRecording = (card, node) => (
    <div style={{
      opacity: recordingCard === card ? 0.4 : (clearingCard === card ? 0.35 : 1),
      pointerEvents: (recordingCard === card || clearingCard === card) ? 'none' : 'auto',
      textDecoration: clearingCard === card ? 'line-through' : 'none',
      transition:'opacity 200ms ease',
    }}>{node}</div>
  );

  // Submit flow
  const state = tw.submitState || 'idle';
  const onSubmit = async () => {
    setTweak('submitState', 'submitting');
    const r = await postIntakeSubmit({ encounterId, token });
    if (r.ok) setTweak('submitState', 'submitted');
    else {
      setTweak('submitState', 'idle');
      try { alert(t.submitFailed); } catch (e) {}
    }
  };
  const dismissSuccess = () => setTweak('submitState', 'idle');
  const goStep = (n) => { window.location.href = `/healther/opd/intake/step/${n}${tokenQuery(token)}`; };
  const goLanding = () => { window.location.href = `/healther/opd/intake${tokenQuery(token)}`; };

  // Density tweak: "default" = as-spec; "all-filled" = optimistic version
  //                "all-missing" = worst-case sparseness
  const empty  = density === 'all-missing';

  const sectionGap = 12;

  // Hard gate when the page is loaded without a valid magic-link session.
  // Three failure modes the user has hit in practice:
  //   - 'no-session'    : URL has no ?token=, or the token is malformed.
  //   - 'unauthorised'  : token signature failed (server SESSION_SECRET rotated,
  //                       or the token is for a different deployment).
  //   - 'error' / 404   : encounter id is gone from the server (dev restart
  //                       without seeded data, or the encounter was archived).
  // Showing a clear error beats sitting on an empty placeholder forever.
  if (loadState === 'no-session' || loadState === 'unauthorised' || loadState === 'error') {
    return (
      <ReviewBlocker
        lang={lang}
        state={loadState}
        detail={loadError}
        encounterId={encounterId}
        token={token}
      />
    );
  }

  return (
    <div data-screen-label="OPD Intake · Step 5 · Review" style={{
      width:390, height:844,
      background:'var(--bg-canvas)',
      borderRadius:48, overflow:'hidden', position:'relative',
      boxShadow:'0 24px 60px rgba(15,31,44,0.18), 0 0 0 1px rgba(15,31,44,0.08)',
      display:'flex', flexDirection:'column',
    }}>
      <StatusBar/>
      <TopStrip t={t} step={5} total={5} onBack={() => goStep(5)} onSaveExit={() => setSavedOpen(true)}/>

      <div style={{
        flex:1, overflow:'auto',
        display:'flex', flexDirection:'column',
      }}>
        <ReviewHeader t={t} lang={lang}/>

        <div style={{
          display:'flex', flexDirection:'column', gap:sectionGap,
          padding:'0 16px 8px',
        }}>
          {/* SECTION 1: Personal information */}
          <SecPersonal t={t} lang={lang} onEdit={() => goStep(1)} actions={cardActionsFor('personal_information')} recording={recordingCard === 'personal_information'}/>

          {/* SECTION 2: Problem */}
          {empty
            ? <SecMissing t={t} lang={lang} title={t.secProblemTitle} meta={null} addLabel={t.add + ' ' + t.secProblemTitle.toLowerCase()} onAdd={() => goStep(1)}/>
            : <SecProblem t={t} lang={lang} onEditProblem={() => goStep(1)} onEditDetails={() => goStep(2)} chiefActions={cardActionsFor('chief_complaint')} hpiActions={cardActionsFor('history_present_illness')} chiefRecording={recordingCard === 'chief_complaint'} hpiRecording={recordingCard === 'history_present_illness'}/>}

          {/* SECTION 3: Medications / health background */}
          <SecMeds t={t} lang={lang} onEdit={() => goStep(4)} actions={cardActionsFor('current_medications')} recording={recordingCard === 'current_medications'}/>

          {/* SECTION 4: Allergies */}
          <SecAllergies t={t} lang={lang} onEdit={() => goStep(4)} actions={cardActionsFor('allergies')} recording={recordingCard === 'allergies'}/>

          {/* SECTION 4: Past conditions */}
          <SecPast t={t} lang={lang} onEdit={() => goStep(3)} actions={cardActionsFor('past_conditions')} recording={recordingCard === 'past_conditions'}/>

          {/* Information bar — between optional/missing sections so it lands in
              the visual middle, not at the very top or bottom. */}
          <InfoBar t={t} lang={lang}/>

          {/* SECTION 5: Family history (mixed) */}
          <SecFamily t={t} lang={lang} onEdit={() => goStep(3)} actions={cardActionsFor('family_history')} recording={recordingCard === 'family_history'}/>

          {/* SECTION 6: Lifestyle (AI extraction, toggle to verbatim) */}
          <SecLifestyle t={t} lang={lang} onEdit={() => goStep(5)} actions={cardActionsFor('lifestyle')} recording={recordingCard === 'lifestyle'}/>

          {/* SECTION 6b: Additional info (live-extracted, unmapped facts) */}
          <SecAdditional t={t} lang={lang} actions={cardActionsFor('additional_information')} recording={recordingCard === 'additional_information'} encounterId={encounterId} token={token} onChanged={refreshIntake}/>

          {/* SECTION 7: Reports (optional uploader) */}
          <SecReports t={t} lang={lang}/>
        </div>

        {/* Scroll-end spacer so the LAST review card sits comfortably above
            the Submit footer. Without enough space here the History/Reports
            card visually butts against the footer and looks "cut off", even
            though it's actually fully scrollable. 64px ≈ one finger-row of
            air. */}
        <div style={{ height:64, flex:'none' }}/>
      </div>

      <SubmitFooter t={t} lang={lang} state={state} onSubmit={onSubmit}/>

      {/* Home indicator */}
      <div style={{
        position:'absolute', bottom:0, left:0, right:0,
        height:34, display:'flex', justifyContent:'center', alignItems:'flex-end',
        paddingBottom:8, pointerEvents:'none', zIndex:5,
      }}>
        <div style={{ width:139, height:5, borderRadius:100, background:'rgba(0,0,0,0.25)' }}/>
      </div>

      {state === 'submitted' && <SuccessOverlay t={t} lang={lang} onDismiss={dismissSuccess}/>}

      <TweaksPanel title="Tweaks">
        <TweakSection label="Language"/>
        <TweakRadio
          label="UI language" value={lang}
          options={['hi', 'en']}
          onChange={(v) => { setTweak('lang', v); try { window.OPDBridge && window.OPDBridge.setLang(v); } catch (e) {} }}
        />
        <TweakSection label="Fill density"/>
        <TweakSelect
          label="What\u2019s filled" value={density}
          options={[
            { value:'default',     label:'As spec — sparse but real' },
            { value:'all-filled',  label:'Optimistic — all sections filled' },
            { value:'all-missing', label:'Worst case — only required filled' },
          ]}
          onChange={(v) => setTweak('density', v)}
        />
        <TweakSection label="Submit"/>
        <TweakSelect
          label="Button state" value={state}
          options={[
            { value:'idle',       label:'Idle' },
            { value:'submitting', label:'Submitting\u2026' },
            { value:'submitted',  label:'Submitted (success modal)' },
          ]}
          onChange={(v) => setTweak('submitState', v)}
        />
      </TweaksPanel>
      {savedOpen && <SavedModal t={t} lang={lang} onResume={() => setSavedOpen(false)} onExit={goLanding}/>}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
