// TODO: hook `OPDVoice.create({...})` to drive the mic states; see frontend/shared/opd-voice.js
const { useState, useEffect, useMemo, useRef } = React;

// Fallback-only: real STT happens at runtime via frontend/shared/opd-voice.js.
// This const exposes the demo intake values through OPDBridge so a backend
// payload can preview-fill the screen during design QA; the live mic will
// overwrite these on play.
const STEP3_FALLBACK = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.intake', {
      allergiesValue: 'Penicillin se rash hota hai · sulfa drugs',
      pastConditionsValue: '',
    })
  : {
      allergiesValue: 'Penicillin se rash hota hai · sulfa drugs',
      pastConditionsValue: '',
    };

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "lang": "hi",
  "showHint": true,
  "allergyFilled": true,
  "pastFilled": false,
  "focused": "allergy"
}/*EDITMODE-END*/;

// ─── Copy ────────────────────────────────────────────────────
const COPY = {
  hi: {
    sessionLabel: 'टैबलेट — रिसेप्शन',
    patientName: 'सुमन देवी',
    sessionActive: 'सेशन चालू',
    pinExit: 'बंद करने के लिए रिसेप्शन PIN चाहिए',
    home: 'होम',
    stepLabel: 'चरण 3 / 5',
    stepName: 'एलर्जी और पुरानी बीमारियाँ',
    stepNames: ['मूल जानकारी', 'समस्या', 'एलर्जी', 'दवाएँ', 'जाँच करें'],
    promptHi: 'आपको किसी चीज़ से एलर्जी है? क्या पहले कोई बड़ी बीमारी या ऑपरेशन हुआ है?',
    promptEn: 'Any allergies? Any past major illnesses or surgeries?',
    hintTitle: 'डॉक्टर की मदद के लिए',
    hintBody: 'आम एलर्जी: Penicillin, Sulfa, धूल, खाने की चीज़ें। पुरानी बीमारियाँ: डायबिटीज़, ब्लड प्रेशर, हार्ट प्रॉब्लम, ऑपरेशन।',
    field1Label: 'एलर्जी',
    field1Sub: '(या "कोई एलर्जी नहीं")',
    field1Placeholder: 'लिखें या बोलें — जैसे "Penicillin से rash होता है"',
    field1Value: 'Penicillin se rash hota hai · sulfa drugs',
    field1Chips: ['+ कोई एलर्जी नहीं', '+ Penicillin', '+ Sulfa दवाएँ', '+ धूल / पराग'],
    field2Label: 'पुरानी बीमारियाँ या ऑपरेशन',
    field2Sub: '',
    field2Placeholder: 'जैसे "5 साल से डायबिटीज़, 3 साल से BP, 2020 में गॉल ब्लैडर का ऑपरेशन"',
    field2Value: '',
    field2Chips: ['+ कुछ नहीं', '+ डायबिटीज़', '+ BP', '+ हार्ट प्रॉब्लम', '+ अस्थमा'],
    prev: 'पिछला चरण',
    next: 'अगला चरण',
    skip: 'इस चरण को छोड़ें',
    receptionFooter: 'पाँचों चरण पूरे होने पर टैबलेट रिसेप्शन डेस्क पर वापस दे दीजिए।',
    mic: 'बोलें',
  },
  en: {
    sessionLabel: 'Tablet at reception',
    patientName: 'Suman Devi',
    sessionActive: 'Session active',
    pinExit: 'Reception PIN required to exit',
    home: 'Home',
    stepLabel: 'Step 3 of 5',
    stepName: 'Allergies & past conditions',
    stepNames: ['Basics', 'Symptoms', 'Allergies', 'Medicines', 'Review'],
    promptHi: 'Aapko kisi cheez se allergy hai? Kya pehle koi badi bimari ya operation hua hai?',
    promptEn: 'Any allergies? Any past major illnesses or surgeries?',
    hintTitle: 'Doctor’s hint',
    hintBody: 'Common allergies: Penicillin, Sulfa, dust, food. Past: diabetes, blood pressure, heart problem, surgery.',
    field1Label: 'Allergies',
    field1Sub: '(or “No allergies”)',
    field1Placeholder: 'Type or speak — e.g., “Penicillin se rash hota hai”',
    field1Value: 'Penicillin se rash hota hai · sulfa drugs',
    field1Chips: ['+ No known allergies', '+ Penicillin', '+ Sulfa drugs', '+ Dust / pollen'],
    field2Label: 'Past medical conditions or surgeries',
    field2Sub: '',
    field2Placeholder: 'e.g., “Diabetes 5 years, BP 3 years, gall bladder operation 2020”',
    field2Value: '',
    field2Chips: ['+ No past conditions', '+ Diabetes', '+ BP', '+ Heart problem', '+ Asthma'],
    prev: 'Previous step',
    next: 'Next step',
    skip: 'Skip this step',
    receptionFooter: 'When done with all 5 steps, please hand the tablet back to the reception desk.',
    mic: 'Speak',
  },
};

// ─── Icons (Lucide-style, 1.5–1.8 stroke) ────────────────────
const I = {
  lock: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>,
  home: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5L12 4l9 7.5"/><path d="M5 10v10h14V10"/></svg>,
  check: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  arrowR: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 5 19 12 13 19"/></svg>,
  arrowL: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 19 5 12 11 5"/></svg>,
  mic: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>,
  bulb: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14a5 5 0 1 0-6.18 0"/><path d="M12 14v4"/></svg>,
  stethoscope: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3v6a4 4 0 0 0 8 0V3"/><path d="M6 3H4"/><path d="M14 3h2"/><path d="M10 13v3a5 5 0 0 0 10 0v-1"/><circle cx="20" cy="14" r="2"/></svg>,
};

// ─── Header ──────────────────────────────────────────────────
function Header({ t, lang }) {
  return (
    <div style={{
      height: 56, flex: 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 24px',
      background: 'var(--bg-surface)',
      borderBottom: '1px solid var(--border-subtle)',
    }}>
      {/* Left */}
      <div style={{ display:'flex', alignItems:'center', gap:14 }}>
        <div style={{
          width:30, height:30, borderRadius:8,
          background:'var(--primary-50)',
          color:'var(--primary-700)',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
        }}>
          {I.lock(16)}
        </div>
        <div style={{
          font:`500 14px/1 var(--font-sans)`, color:'var(--text-secondary)',
        }}>
          {t.sessionLabel} <span style={{ color:'var(--text-tertiary)', margin:'0 6px' }}>·</span>
          <span style={{ fontWeight:600, color:'var(--text-primary)' }} className={lang==='hi' ? 'hindi-text' : ''}>{t.patientName}</span>
        </div>
        <span style={{
          display:'inline-flex', alignItems:'center', gap:6,
          padding:'5px 10px', borderRadius:999,
          background:'var(--verified-bg)',
          color:'var(--verified-text)',
          border:'1px solid rgba(46,157,107,0.25)',
          font:`600 12px/1 var(--font-sans)`,
        }}>
          <span style={{
            width:7, height:7, borderRadius:'50%', background:'var(--verified-border)',
          }}/>
          {t.sessionActive}
        </span>
      </div>

      {/* Right */}
      <div style={{ display:'flex', alignItems:'center', gap:14 }}>
        <div style={{
          font:`400 12px/1 var(--font-sans)`, color:'var(--text-tertiary)',
        }}>{t.pinExit}</div>
        <button aria-label={t.home} style={{
          width:36, height:36, borderRadius:8,
          background:'transparent', border:'1px solid var(--border-subtle)',
          color:'var(--text-secondary)', cursor:'pointer',
          display:'inline-flex', alignItems:'center', justifyContent:'center',
        }}>{I.home(18)}</button>
      </div>
    </div>
  );
}

// ─── Progress (5 pills) ─────────────────────────────────────
function Progress({ t, lang, step = 3, total = 5 }) {
  return (
    <div style={{
      flex:'none',
      padding:'14px 28px 16px',
      background:'var(--bg-surface)',
      borderBottom:'1px solid var(--border-subtle)',
    }}>
      <div style={{
        display:'flex', alignItems:'baseline', justifyContent:'space-between',
        marginBottom:10,
      }}>
        <div style={{
          font:`600 13px/1 var(--font-sans)`,
          letterSpacing:'0.04em', textTransform:'uppercase',
          color:'var(--text-tertiary)',
        }}>
          {t.stepLabel}
        </div>
        <div style={{
          font:`500 13px/1 var(--font-sans)`,
          color:'var(--text-tertiary)',
          display:'flex', alignItems:'center', gap:6,
        }}>
          <span style={{ display:'inline-flex', color:'var(--text-tertiary)' }}>{I.stethoscope(14)}</span>
          Dr. Arvind Sharma · 10:30 AM
        </div>
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        {t.stepNames.map((name, i) => {
          const n = i + 1;
          const done = n < step;
          const current = n === step;
          const upcoming = n > step;
          let bg, fg, ring;
          if (done)         { bg = 'var(--primary-600)';   fg = '#fff';                   ring = 'transparent'; }
          else if (current) { bg = 'var(--primary-50)';    fg = 'var(--primary-700)';     ring = 'var(--primary-600)'; }
          else              { bg = 'var(--bg-subtle)';     fg = 'var(--text-tertiary)';   ring = 'transparent'; }
          return (
            <React.Fragment key={n}>
              <div className={lang==='hi' ? 'hindi-text' : ''} style={{
                flex:1, height:38,
                display:'flex', alignItems:'center', justifyContent:'center', gap:8,
                padding:'0 14px',
                borderRadius:999,
                background: bg, color: fg,
                border:`1.5px solid ${ring}`,
                font:`600 14px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
                whiteSpace:'nowrap',
              }}>
                <span style={{
                  width:20, height:20, borderRadius:'50%',
                  display:'inline-flex', alignItems:'center', justifyContent:'center',
                  background: done ? 'rgba(255,255,255,0.22)' : current ? 'var(--primary-600)' : 'transparent',
                  color: (done || current) ? '#fff' : 'var(--text-tertiary)',
                  border: upcoming ? '1.5px solid var(--border-default)' : 'none',
                  fontSize:11, fontWeight:700,
                  fontVariantNumeric:'tabular-nums',
                }}>
                  {done ? I.check(11) : n}
                </span>
                <span>{name}</span>
              </div>
              {n < total && (
                <div style={{
                  width:14, height:2, borderRadius:1,
                  background: n < step ? 'var(--primary-600)' : 'var(--border-subtle)',
                }}/>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ─── Chip suggestion ────────────────────────────────────────
function SuggestChip({ label, lang, onClick }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={lang==='hi' ? 'hindi-text' : ''}
      style={{
        height:38, padding:'0 14px',
        borderRadius:999,
        background: hover ? 'var(--primary-50)' : 'var(--bg-surface)',
        border:`1px solid ${hover ? 'var(--primary-500)' : 'var(--border-default)'}`,
        color: hover ? 'var(--primary-700)' : 'var(--text-secondary)',
        font:`500 14px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
        cursor:'pointer',
        transition:'background 120ms ease, border-color 120ms ease, color 120ms ease',
        display:'inline-flex', alignItems:'center',
      }}
    >{label}</button>
  );
}

// ─── Input field with mic + chips ───────────────────────────
function Field({
  label, sublabel, placeholder, value, onChange,
  multiline, chips, focused, onFocus, lang, t,
}) {
  const ref = useRef(null);
  useEffect(() => {
    if (focused && ref.current) ref.current.focus();
  }, [focused]);

  const addChip = (raw) => {
    // strip "+ " prefix
    const v = raw.replace(/^\+\s*/, '');
    if (!value || value.trim() === '') onChange(v);
    else onChange(value + (multiline ? '\n' : ', ') + v);
    if (ref.current) ref.current.focus();
  };

  const Tag = multiline ? 'textarea' : 'input';

  return (
    <div style={{ marginBottom:24 }}>
      {/* Label row */}
      <div style={{
        display:'flex', alignItems:'baseline', gap:8,
        marginBottom:10,
      }}>
        <label className={lang==='hi' ? 'hindi-text' : ''} style={{
          font:`600 17px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
          color:'var(--text-primary)',
        }}>{label}</label>
        {sublabel && (
          <span className={lang==='hi' ? 'hindi-text' : ''} style={{
            font:`400 14px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
            color:'var(--text-tertiary)',
          }}>{sublabel}</span>
        )}
      </div>

      {/* Input box */}
      <div
        onClick={() => ref.current && ref.current.focus()}
        style={{
          position:'relative',
          background: focused ? 'var(--bg-surface)' : 'var(--bg-sunken)',
          border: `1.5px solid ${focused ? 'var(--primary-600)' : 'transparent'}`,
          borderRadius:12,
          boxShadow: focused ? 'var(--shadow-focus)' : 'none',
          transition:'border-color 120ms ease, background 120ms ease, box-shadow 120ms ease',
          padding: multiline ? '14px 64px 14px 16px' : '0 64px 0 16px',
          minHeight: multiline ? 108 : 64,
          display:'flex', alignItems: multiline ? 'flex-start' : 'center',
        }}>
        <Tag
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          placeholder={placeholder}
          rows={multiline ? 3 : undefined}
          className={lang==='hi' ? 'hindi-text' : ''}
          style={{
            width:'100%',
            border:'none', outline:'none', background:'transparent',
            resize:'none',
            font:`${value ? 500 : 400} 17px/1.5 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
            color:'var(--text-primary)',
            padding: 0,
            margin: 0,
          }}
        />
        {/* Mic button — top-right for multiline, right-center for single */}
        <button
          aria-label={t.mic}
          style={{
            position:'absolute',
            right:10,
            top: multiline ? 10 : '50%',
            transform: multiline ? 'none' : 'translateY(-50%)',
            width:44, height:44, borderRadius:'50%',
            background:'var(--primary-50)',
            color:'var(--primary-700)',
            border:'1px solid rgba(15,109,140,0.18)',
            cursor:'pointer',
            display:'inline-flex', alignItems:'center', justifyContent:'center',
          }}
          onClick={(e) => { e.stopPropagation(); }}
        >{I.mic(20)}</button>
      </div>

      {/* Chip suggestions */}
      <div style={{
        display:'flex', flexWrap:'wrap', gap:8,
        marginTop:12,
      }}>
        {chips.map((c) => (
          <SuggestChip key={c} label={c} lang={lang} onClick={() => addChip(c)} />
        ))}
      </div>
    </div>
  );
}

// ─── Doctor hint card ───────────────────────────────────────
function HintCard({ t, lang }) {
  return (
    <div style={{
      background:'var(--ai-bg)',
      borderLeft:'4px solid var(--ai-border)',
      borderRadius:'0 12px 12px 0',
      padding:'14px 18px',
      display:'flex', gap:14, alignItems:'flex-start',
      marginBottom: 24,
    }}>
      <div style={{
        width:32, height:32, borderRadius:8,
        background:'rgba(232,161,61,0.18)',
        color:'var(--ai-text)',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        flex:'none', marginTop:2,
      }}>
        {I.bulb(18)}
      </div>
      <div style={{ minWidth:0 }}>
        <div style={{
          font:`600 12px/1 var(--font-sans)`,
          color:'var(--ai-text)',
          letterSpacing:'0.06em', textTransform:'uppercase',
          marginBottom:6,
        }} className={lang==='hi' ? 'hindi-text' : ''}>
          {t.hintTitle}
        </div>
        <div
          className={lang==='hi' ? 'hindi-text' : ''}
          style={{
            font:`400 15px/1.5 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
            color:'var(--ai-text)',
          }}>
          {t.hintBody}
        </div>
      </div>
    </div>
  );
}

// ─── Footer nav ─────────────────────────────────────────────
function FooterNav({ t, lang, canContinue }) {
  return (
    <div style={{
      flex:'none',
      background:'var(--bg-surface)',
      borderTop:'1px solid var(--border-subtle)',
      padding:'14px 28px 14px',
      display:'flex', flexDirection:'column', gap:8,
    }}>
      <div style={{
        display:'flex', alignItems:'center', justifyContent:'space-between', gap:16,
      }}>
        {/* Left: Previous */}
        <button className={lang==='hi' ? 'hindi-text' : ''} style={{
          height:56, padding:'0 22px',
          borderRadius:14,
          background:'var(--bg-surface)',
          border:'1.5px solid var(--border-default)',
          color:'var(--text-primary)',
          font:`600 16px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
          cursor:'pointer',
          display:'inline-flex', alignItems:'center', gap:10,
        }}>
          {I.arrowL(18)} {t.prev}
        </button>

        {/* Center: Skip link */}
        <button className={lang==='hi' ? 'hindi-text' : ''} style={{
          background:'transparent', border:'none',
          color:'var(--text-tertiary)',
          font:`500 14px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
          cursor:'pointer', padding:'10px 14px',
          textDecoration:'underline', textUnderlineOffset:'4px',
        }}>{t.skip}</button>

        {/* Right: Next */}
        <button className={lang==='hi' ? 'hindi-text' : ''} style={{
          height:56, padding:'0 28px',
          borderRadius:14,
          background: canContinue ? 'var(--primary-600)' : 'var(--bg-subtle)',
          color: canContinue ? '#fff' : 'var(--text-disabled)',
          border:'none',
          font:`600 17px/1 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
          cursor: canContinue ? 'pointer' : 'not-allowed',
          display:'inline-flex', alignItems:'center', gap:10,
          boxShadow: canContinue ? '0 6px 14px rgba(15,109,140,0.22)' : 'none',
          minWidth: 220, justifyContent:'center',
        }}>
          {t.next} {I.arrowR(18)}
        </button>
      </div>

      {/* Reception footer */}
      <div className={lang==='hi' ? 'hindi-text' : ''} style={{
        font:`400 12.5px/1.4 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
        color:'var(--text-tertiary)',
        textAlign:'center',
        paddingTop:2,
      }}>
        {t.receptionFooter}
      </div>
    </div>
  );
}

// ─── App ────────────────────────────────────────────────────
function App() {
  const [tw, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const lang = tw.lang;
  const t = COPY[lang];

  // Seed values from tweaks
  const [allergy, setAllergy] = useState(tw.allergyFilled ? COPY[lang].field1Value : '');
  const [past, setPast]       = useState(tw.pastFilled ? 'Diabetes 5 saal · BP 3 saal · Gall bladder operation 2020' : '');

  // Refresh seed text when language changes
  useEffect(() => {
    if (tw.allergyFilled) setAllergy(COPY[lang].field1Value);
    else setAllergy('');
  }, [lang, tw.allergyFilled]);
  useEffect(() => {
    if (tw.pastFilled) setPast(lang === 'hi'
      ? '5 साल से डायबिटीज़ · 3 साल से BP · 2020 में गॉल ब्लैडर का ऑपरेशन'
      : 'Diabetes 5 years · BP 3 years · Gall bladder operation 2020');
    else setPast('');
  }, [lang, tw.pastFilled]);

  const [focused, setFocused] = useState(tw.focused);
  useEffect(() => setFocused(tw.focused), [tw.focused]);

  useEffect(() => {
    document.body.setAttribute('data-lang', lang);
    document.documentElement.setAttribute('lang', lang === 'hi' ? 'hi' : 'en');
  }, [lang]);

  const canContinue = allergy.trim().length > 0;

  return (
    <div className="tablet-bezel" data-screen-label="Tablet Intake · Step 3 — Allergies">
      <div className="tablet-screen">
        <Header t={t} lang={lang}/>
        <Progress t={t} lang={lang} step={3} total={5}/>

        {/* Main content — scroll if needed */}
        <div style={{ flex:1, overflow:'auto', display:'flex', justifyContent:'center', padding:'24px 24px 16px' }}>
          <div style={{ width:'100%', maxWidth:800 }}>
            {/* Prompt */}
            <div style={{ marginBottom:18 }}>
              <h1 className={lang==='hi' ? 'hindi-text' : ''} style={{
                font:`600 24px/1.35 ${lang==='hi' ? '"Noto Sans Devanagari", "Inter"' : 'var(--font-sans)'}`,
                color:'var(--text-primary)',
                margin:0,
                letterSpacing:'-0.005em',
              }}>
                {t.promptHi}
              </h1>
              <p style={{
                margin:'6px 0 0',
                font:`400 15px/1.5 var(--font-sans)`,
                color:'var(--text-tertiary)',
                fontStyle:'italic',
              }}>
                {t.promptEn}
              </p>
            </div>

            {tw.showHint && <HintCard t={t} lang={lang}/>}

            <Field
              label={t.field1Label} sublabel={t.field1Sub}
              placeholder={t.field1Placeholder}
              value={allergy} onChange={setAllergy}
              multiline={false}
              chips={t.field1Chips}
              focused={focused === 'allergy'}
              onFocus={() => setFocused('allergy')}
              lang={lang} t={t}
            />

            <Field
              label={t.field2Label} sublabel={t.field2Sub}
              placeholder={t.field2Placeholder}
              value={past} onChange={setPast}
              multiline={true}
              chips={t.field2Chips}
              focused={focused === 'past'}
              onFocus={() => setFocused('past')}
              lang={lang} t={t}
            />
          </div>
        </div>

        <FooterNav t={t} lang={lang} canContinue={canContinue}/>
      </div>

      <TweaksPanel title="Tweaks">
        <TweakSection label="Language"/>
        <TweakRadio
          label="UI language" value={lang}
          options={['hi', 'en']}
          onChange={(v) => setTweak('lang', v)}
        />
        <TweakSection label="Field state"/>
        <TweakToggle
          label="Show doctor’s hint card" value={tw.showHint}
          onChange={(v) => setTweak('showHint', v)}
        />
        <TweakToggle
          label="Allergies field filled" value={tw.allergyFilled}
          onChange={(v) => setTweak('allergyFilled', v)}
        />
        <TweakToggle
          label="Past conditions filled" value={tw.pastFilled}
          onChange={(v) => setTweak('pastFilled', v)}
        />
        <TweakRadio
          label="Focused field" value={tw.focused}
          options={[
            { value:'allergy', label:'Allergies' },
            { value:'past',    label:'Past' },
            { value:'none',    label:'None' },
          ]}
          onChange={(v) => setTweak('focused', v)}
        />
      </TweaksPanel>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
