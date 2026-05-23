// consult-live.jsx — MIDDLE COLUMN · Live consult capture
// Pulsing record dot, running timer, speaker-color-coded transcript.
//
// Wires to /frontend/shared/opd-voice.js so "Start consult recording"
// actually captures audio (Deepgram streaming if configured, REST chunked
// fallback otherwise) and "Stop" POSTs the transcript to
// /api/v1/opd/encounters/:id/consult/transcript.

const SEED_TRANSCRIPT = (window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('encounter.consult.transcript', [
  { sp:'Dr. Sharma', role:'doctor', t:'0:00:08',
    txt:"Suman ji, namaste. Aapne intake mein knee pain ke baare mein likha hai. Right knee mein zyada problem hai, sahi?" },
  { sp:'Suman',      role:'patient', t:'0:00:21',
    txt:"Haan doctor sahab. Right side mein zyada. Subah uthti hoon toh ek dum se akadan lagti hai." },
  { sp:'Dr. Sharma', role:'doctor', t:'0:00:42',
    txt:"Aur exercise routine kya hai aapka?" },
  { sp:'Suman',      role:'patient', t:'0:00:48',
    txt:"Walking karti hoon kabhi kabhi, lekin daily nahi. Office desk job hai." },
  { sp:'Dr. Sharma', role:'doctor', t:'0:01:09',
    txt:"Smoking ya alcohol?" },
  { sp:'Suman',      role:'patient', t:'0:01:13',
    txt:"Nahi, kuch nahi." },
  { sp:'Dr. Sharma', role:'doctor', t:'0:01:24',
    txt:"Theek hai. Let me examine the knee. Please flex your right knee for me…" },
]) : [];

function formatStamp(elapsedSec) {
  const hh = Math.floor(elapsedSec / 3600);
  const mm = Math.floor((elapsedSec % 3600) / 60);
  const ss = elapsedSec % 60;
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function formatShort(elapsedSec) {
  const mm = Math.floor(elapsedSec / 60);
  const ss = Math.floor(elapsedSec % 60);
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function currentEncounterId() {
  const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
  return meta.encounterId
    || (window.OPDBridge && window.OPDBridge.pick && window.OPDBridge.pick('encounter.encounter.id', null))
    || null;
}

function currentDoctorName() {
  const enc = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.patient.doctor', 'Dr. Sharma')
    : 'Dr. Sharma';
  return enc || 'Dr. Sharma';
}

function currentPatientName() {
  const p = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.patient.displayName', 'Patient')
    : 'Patient';
  return (p || 'Patient').split(/\s+/)[0];
}

function LiveColumn() {
  const [recState, setRecState] = React.useState('idle'); // idle | recording | paused | processing | done | error
  const [elapsed, setElapsed] = React.useState(0);
  const [interim, setInterim] = React.useState('');
  const [level, setLevel] = React.useState(0);
  const [bubbles, setBubbles] = React.useState(SEED_TRANSCRIPT);
  const [error, setError] = React.useState(null);
  const [activeSpeaker, setActiveSpeaker] = React.useState('Doctor');
  const sessionRef = React.useRef(null);
  const startTsRef = React.useRef(0);
  const turnsRef = React.useRef([]); // [{ speaker, text, startMs, endMs, confidence }]
  const lastFinalTsRef = React.useRef(0);

  // Running timer while recording.
  React.useEffect(() => {
    if (recState !== 'recording') return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startTsRef.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [recState]);

  function appendFinal(text, meta) {
    if (!text || !text.trim()) return;
    const nowMs = Date.now() - startTsRef.current;
    const speaker = meta?.speaker || activeSpeaker || 'Doctor';
    const role = /doctor|sharma/i.test(speaker) ? 'doctor' : 'patient';
    const turn = {
      speaker, role,
      text: text.trim(),
      startMs: lastFinalTsRef.current || 0,
      endMs: nowMs,
      confidence: meta?.confidence ?? null,
    };
    turnsRef.current = [...turnsRef.current, turn];
    lastFinalTsRef.current = nowMs;
    setBubbles((prev) => [...prev, {
      sp: speaker,
      role,
      t: formatStamp(Math.floor(nowMs / 1000)),
      txt: turn.text,
      live: true,
    }]);
    setInterim('');
  }

  async function start() {
    setError(null);
    if (sessionRef.current) return;
    if (!window.OPDVoice || !window.OPDVoice.create) {
      setError('OPDVoice unavailable — recording disabled in this preview');
      return;
    }
    const eid = currentEncounterId();
    const session = window.OPDVoice.create({
      encounterId: eid,
      sessionType: 'opd-consult',
      speaker: activeSpeaker,
      onLevel: (lvl) => setLevel(lvl || 0),
      onInterim: (t) => setInterim(t || ''),
      onFinal: (t, m) => appendFinal(t, m),
      onState: (s) => setRecState(s),
      onError: (err) => { setError(err?.message || String(err)); setRecState('error'); },
    });
    sessionRef.current = session;
    startTsRef.current = Date.now();
    setElapsed(0);
    turnsRef.current = [];
    lastFinalTsRef.current = 0;
    try {
      await session.start();
    } catch (e) {
      setError(e?.message || String(e));
      setRecState('error');
    }
  }

  function pauseResume() {
    const s = sessionRef.current;
    if (!s) return;
    if (recState === 'recording') s.pause();
    else if (recState === 'paused') s.resume();
  }

  async function stop() {
    const s = sessionRef.current;
    if (!s) return;
    setRecState('processing');
    let result = { transcript: '', segments: [] };
    try { result = await s.stop(); } catch (_) {}
    sessionRef.current = null;
    // If Deepgram never produced finals, REST fallback returns one big
    // transcript via `result.transcript` — capture it as a single turn.
    if (!turnsRef.current.length && result.transcript) {
      const nowMs = Date.now() - startTsRef.current;
      const turn = { speaker: activeSpeaker, text: String(result.transcript).trim(), startMs: 0, endMs: nowMs, confidence: null, role: 'doctor' };
      turnsRef.current.push(turn);
      setBubbles((prev) => [...prev, { sp: turn.speaker, role: turn.role, t: formatStamp(Math.floor(nowMs / 1000)), txt: turn.text, live: true }]);
    }

    const eid = currentEncounterId();
    const turnsToPost = turnsRef.current.slice();
    if (eid && turnsToPost.length) {
      try {
        await fetch(`/api/v1/opd/encounters/${encodeURIComponent(eid)}/consult/transcript`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turns: turnsToPost,
            lang: (window.OPDBridge && window.OPDBridge.lang) || 'multi',
            source: 'opd-voice-live',
          }),
        });
      } catch (e) { /* non-fatal */ }
    }
    setInterim('');
    setRecState('done');
    // Notify any listeners (Generate draft Rx button uses this).
    try {
      window.dispatchEvent(new CustomEvent('opd:consult-transcript-saved', {
        detail: { encounterId: eid, turns: turnsToPost.length },
      }));
    } catch (_) {}
  }

  const isRecording = recState === 'recording';
  const isPaused = recState === 'paused';
  const isLive = isRecording || isPaused || recState === 'processing';
  const stamp = formatStamp(elapsed);

  return (
    <ColumnFrame>
      <ColumnHeader>
        <div style={{
          width:34, height:34, borderRadius:'50%',
          background: isLive ? T.recording : T.borderDefault,
          display:'flex', alignItems:'center', justifyContent:'center',
          animation: isRecording ? 'mc-pulse-ring 1.6s infinite' : 'none',
          flex:'none',
        }}>
          <span style={{ width:10, height:10, borderRadius:'50%', background:'#fff' }}/>
        </div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>Live consult capture</div>
          <div style={{ font:`500 12px/1.3 ${T.font}`, color: isLive ? T.recording : T.tText, marginTop:4, display:'flex', alignItems:'center', gap:6 }}>
            {isRecording ? 'Recording…' : isPaused ? 'Paused' : recState === 'processing' ? 'Processing…' : recState === 'done' ? 'Stopped' : 'Ready'}
            <span style={{ color:T.pText, fontVariantNumeric:'tabular-nums', fontWeight:600 }}>{stamp}</span>
          </div>
        </div>
        <span style={{
          display:'inline-flex', alignItems:'center', gap:6,
          height:24, padding:'0 9px', borderRadius:999,
          background:T.subtle, color:T.sText,
          font:`500 11px/1 ${T.font}`,
        }}>
          हिन्दी + English
        </span>
      </ColumnHeader>

      {/* Sub-status strip */}
      <div style={{
        padding:'8px 18px', flex:'none',
        background:T.bgCanvas, borderBottom:`1px solid ${T.borderSubtle}`,
        display:'flex', alignItems:'center', gap:14,
        font:`500 11.5px/1 ${T.font}`, color:T.tText,
      }}>
        <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
          <span style={{ width:6, height:6, borderRadius:'50%', background: isLive ? T.recording : T.verifiedBorder }}/>
          {isLive ? 'Saving locally' : 'Saved locally'}
        </span>
        <span style={{ color:T.borderDefault }}>·</span>
        <span>{isLive ? 'Live transcript active' : 'Press Start to begin'}</span>
        <span style={{ color:T.borderDefault }}>·</span>
        <SpeakerToggle active={activeSpeaker} onChange={(v) => { setActiveSpeaker(v); if (sessionRef.current) sessionRef.current /* speaker switch is informational */; }} disabled={!isLive}/>
        <span style={{ marginLeft:'auto' }}>{turnsRef.current.length} {turnsRef.current.length === 1 ? 'turn' : 'turns'} captured</span>
      </div>

      {/* Transcript */}
      <div className="scroll" style={{ flex:1, overflow:'auto', padding:'14px 18px 12px' }}>
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {bubbles.map((b, i) => <Bubble key={i} b={b}/>)}
          {(isRecording || isPaused) && <LiveBubble interim={interim} elapsed={elapsed} speaker={activeSpeaker === 'Doctor' ? currentDoctorName().split(/\s+/).slice(0,2).join(' ') : currentPatientName()}/>}
          {error && <div style={{ font:`500 12px/1.4 ${T.font}`, color:T.criticalText, padding:'8px 10px', background:T.criticalBg, borderRadius:8, border:`1px solid #F3C9C5` }}>Recording error: {error}</div>}
        </div>
      </div>

      {/* Audio waveform + controls */}
      <div style={{
        flex:'none', padding:'12px 18px 14px',
        borderTop:`1px solid ${T.borderSubtle}`, background:T.surface,
      }}>
        <Waveform live={isRecording} level={level} elapsedSec={elapsed}/>
        <div style={{ display:'flex', gap:8, marginTop:12 }}>
          {!isLive && (
            <CtrlBtn icon={Icon.mic ? Icon.mic(14) : null} primary onClick={start}>
              Start consult recording
            </CtrlBtn>
          )}
          {(isRecording || isPaused) && (
            <CtrlBtn icon={isPaused ? Icon.play(13) : Icon.pause(14)} onClick={pauseResume}>
              {isPaused ? 'Resume' : 'Pause'}
            </CtrlBtn>
          )}
          {isLive && (
            <CtrlBtn icon={Icon.stop(13)} danger onClick={stop}>Stop</CtrlBtn>
          )}
          {recState === 'done' && (
            <CtrlBtn icon={Icon.redo(13)} onClick={start}>Restart recording</CtrlBtn>
          )}
          <span style={{ flex:1 }}/>
          <button style={{
            display:'inline-flex', alignItems:'center', gap:6,
            height:34, padding:'0 12px', borderRadius:8,
            background:'transparent', color:T.primary600,
            border:'none', cursor:'pointer', font:`600 12.5px/1 ${T.font}`,
          }}>{Icon.plus(12)} Add note here</button>
        </div>
      </div>
    </ColumnFrame>
  );
}

function SpeakerToggle({ active, onChange, disabled }) {
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}>
      <span style={{ color:T.tText }}>Speaker:</span>
      {['Doctor', 'Patient'].map((s) => (
        <button key={s} onClick={() => !disabled && onChange(s)} disabled={disabled} style={{
          font:`600 11px/1 ${T.font}`,
          padding:'4px 8px', borderRadius:999,
          border:`1px solid ${active === s ? T.primary500 : T.borderSubtle}`,
          background: active === s ? T.primary50 : 'transparent',
          color: active === s ? T.primary700 : T.sText,
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.6 : 1,
        }}>{s}</button>
      ))}
    </span>
  );
}

function Bubble({ b }) {
  const isDoctor = b.role === 'doctor';
  const speakerColor = isDoctor ? T.primary600 : T.sText;
  return (
    <div style={{ animation: b.live ? 'mc-pulse-dot 0.6s ease-out' : 'none' }}>
      <div style={{ display:'flex', alignItems:'baseline', gap:8, marginBottom:4 }}>
        <span style={{ font:`600 12px/1 ${T.font}`, color:speakerColor }}>{b.sp}</span>
        <span style={{ font:`400 10.5px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>{b.t}</span>
      </div>
      <div style={{
        padding:'9px 12px', borderRadius:8,
        background: isDoctor ? T.primary50 : T.subtle,
        borderLeft: `2px solid ${isDoctor ? T.primary500 : T.borderDefault}`,
        font:`400 13.5px/1.5 "Noto Sans Devanagari","Inter",sans-serif`,
        color:T.pText,
      }}>{b.txt}</div>
    </div>
  );
}

function LiveBubble({ interim, elapsed, speaker }) {
  return (
    <div>
      <div style={{ display:'flex', alignItems:'baseline', gap:8, marginBottom:4 }}>
        <span style={{ font:`600 12px/1 ${T.font}`, color:T.sText }}>{speaker}</span>
        <span style={{ font:`400 10.5px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>{formatStamp(elapsed)} →</span>
        <span style={{ display:'inline-flex', alignItems:'center', gap:4, font:`500 10.5px/1 ${T.font}`, color:T.recording }}>
          <span style={{ width:5, height:5, borderRadius:'50%', background:T.recording, animation:'mc-pulse-dot 1.2s infinite' }}/>
          transcribing
        </span>
      </div>
      <div style={{
        padding:'9px 12px', borderRadius:8,
        background: T.subtle,
        borderLeft: `2px dashed ${T.borderDefault}`,
        font:`400 13.5px/1.5 "Noto Sans Devanagari","Inter",sans-serif`,
        color:T.sText,
      }}>
        {interim || <span style={{ color: T.tText, fontStyle: 'italic' }}>Listening…</span>}
        <span style={{ display:'inline-block', width:1, marginLeft:2, background:T.pText, height:14, verticalAlign:'-2px', animation:'mc-caret 0.9s infinite' }}>&nbsp;</span>
      </div>
    </div>
  );
}

function CtrlBtn({ icon, children, danger, primary, onClick }) {
  const bg = primary ? T.primary600 : T.surface;
  const fg = primary ? '#fff' : (danger ? T.criticalText : T.pText);
  const border = primary ? 'none' : `1px solid ${danger ? '#F3C9C5' : T.borderDefault}`;
  return (
    <button onClick={onClick} style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:34, padding:'0 12px', borderRadius:8,
      background: bg, color: fg, border,
      cursor:'pointer', font:`600 12.5px/1 ${T.font}`,
    }}>
      {icon && <span style={{ color: primary ? '#fff' : (danger ? T.recording : T.sText), display:'inline-flex' }}>{icon}</span>}
      {children}
    </button>
  );
}

function Waveform({ live, level, elapsedSec }) {
  // 56 bars; when live, the trailing 8 bars react to mic level.
  const seeds = React.useMemo(() => (
    [0.22,0.35,0.18,0.42,0.55,0.30,0.62,0.78,0.48,0.34,0.20,0.28,0.46,0.66,0.82,0.58,0.40,0.26,0.36,0.52,0.70,0.85,0.62,0.44,0.28,0.20,0.32,0.55,0.74,0.92,0.68,0.50,0.30,0.22,0.40,0.62,0.80,0.95,0.74,0.52,0.34,0.24,0.38,0.58,0.76,0.88,0.66,0.48,0.30,0.42,0.62,0.78,0.55,0.38,0.30,0.50]
  ), []);
  const tail = 8;
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
      <span style={{ font:`500 11px/1 ${T.font}`, color:T.tText }}>0:00</span>
      <div style={{ flex:1, display:'flex', alignItems:'center', gap:2, height:32 }}>
        {seeds.map((h, i) => {
          const liveBand = i >= seeds.length - tail;
          const liveHeight = live ? Math.min(1, Math.max(0.18, level * (0.6 + Math.sin((i + Date.now() / 80) / 1.5) * 0.4))) : h;
          const usedH = liveBand && live ? liveHeight : h;
          return (
            <div key={i} style={{
              flex:1, height: `${Math.max(6, usedH * 100)}%`,
              background: liveBand && live ? T.recording : T.primary100,
              borderRadius:1,
              opacity: liveBand && live ? 1 : 0.85,
              transition: liveBand ? 'height 80ms linear' : 'none',
            }}/>
          );
        })}
      </div>
      <span style={{ font:`500 11px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{formatShort(elapsedSec || 0)}</span>
    </div>
  );
}

Object.assign(window, { LiveColumn });
