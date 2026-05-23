// Photo-of-paper-prescription flow.
//
// Two render modes from the same file:
//   1) Design-QA mode (no live encounter):  the original 3-frame strip
//      (Capture / Review / Signed) shown side-by-side in `App` — kept
//      pixel-identical to the source-of-truth mockup.
//   2) Live mode (window.OPDBridge.encounter present):  a single working
//      phone shell that walks the doctor through Capture → Review → Signed
//      using the real /api/v1/opd/encounters/:id/paper-rx/upload endpoint
//      and re-uses the existing /prescription/sign endpoint to commit.
//
// Visual design is unchanged — the live mode reuses every component below
// (FrameCapture / FrameReview / FrameSigned) and only swaps out demo content
// for live data + adds onClick handlers + the hidden file input.

// Fallback-only placeholder data; the OCR demo content is rendered inline in
// the JSX of FrameCapture / FrameReview / FrameSigned. Exposed here so a
// backend payload can override demo values during design QA in a later round.
const PHOTO_FLOW_DEMO = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.consult.paperRx', {})
  : {};

// Encounter id from the live bridge (null in design-QA mode).
const LIVE_ENCOUNTER_ID = (() => {
  try {
    return (window.OPDBridge && OPDBridge.encounter?.encounter?.id) || null;
  } catch (e) { return null; }
})();

// ─────────────────────────────────────────────────────────────
// Tokens (mirror of colors_and_type.css)
// ─────────────────────────────────────────────────────────────
const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary600:'#0F6D8C', primary700:'#0A5570',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiChip:'#FCEBC8', aiText:'#8B5A0B',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedChip:'#CBE8D7', verifiedText:'#0E5E3A',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  warningBg:'#FFF4E0', warning:'#C9810F',
  criticalBg:'#FDECEA', critical:'#C8342B', criticalText:'#7A1E18',
  recording:'#D93025',
  font:'"Inter","Noto Sans Devanagari",-apple-system,system-ui,sans-serif',
  hand:'"Kalam","Caveat",cursive',
};

const I = {
  x: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  chevL: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>,
  check: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  sparkles: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" fillOpacity="0.65" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M12 3l1.9 4.6L19 9l-4.6 1.9L12 16l-1.9-4.6L5 9l4.6-1.9z"/></svg>,
  alert: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  pencil: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>,
  lock: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  bolt: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4.5 13.5h5.8L9.5 22 19 10.2h-6L13 2z"/></svg>,
  doc: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,
  parallel: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7l5 -3 13 4 -5 3 -13 -4z"/><path d="M3 7v3l13 4"/><path d="M21 8v3l-5 3"/></svg>,
  bulb: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/></svg>,
  download: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  whatsapp: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.2-1.8-.9-2-1s-.5-.2-.7.1-.8 1-1 1.2-.4.2-.6.1c-.9-.4-1.6-.8-2.4-1.6-.6-.6-1.1-1.3-1.5-2.1-.2-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5s0-.4 0-.5-.7-1.6-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4s-1 1-1 2.4 1 2.8 1.2 3 2.1 3.1 5 4.3c.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.2 0-.4-.1-.7-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l4.9-1.4A10 10 0 1 0 12 2z"/></svg>,
};

// ─────────────────────────────────────────────────────────────
// Phone shell — minimal iPhone bezel, customizable height
// ─────────────────────────────────────────────────────────────
function Phone({ children, height = 844, dark = false, label }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:14 }}>
      <div style={{
        font:`600 12px/1 ${T.font}`, color:'#5C6873', letterSpacing:'0.12em',
        textTransform:'uppercase',
      }}>{label}</div>
      <div style={{
        width: 410, height: height + 20, borderRadius: 50,
        background:'#0E1116', padding: 10, boxSizing:'border-box',
        boxShadow:'0 32px 70px rgba(15,31,44,0.18), 0 4px 12px rgba(15,31,44,0.08), 0 0 0 1px rgba(0,0,0,0.4)',
        position:'relative', flex:'none',
      }}>
        <div style={{
          width:'100%', height:'100%', borderRadius: 42, overflow:'hidden',
          position:'relative', background: dark ? '#1A1D21' : T.canvas,
          fontFamily: T.font,
        }}>
          {/* dynamic island */}
          <div style={{
            position:'absolute', top:11, left:'50%', transform:'translateX(-50%)',
            width:120, height:34, borderRadius:22, background:'#000', zIndex:50,
          }}/>
          {/* status bar */}
          <StatusBar dark={dark}/>
          {/* content */}
          <div style={{ position:'absolute', inset:0, paddingTop: 54, display:'flex', flexDirection:'column' }}>
            {children}
          </div>
          {/* home indicator */}
          <div style={{
            position:'absolute', bottom:8, left:'50%', transform:'translateX(-50%)',
            width:134, height:5, borderRadius:3, zIndex:60,
            background: dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.28)',
          }}/>
        </div>
      </div>
    </div>
  );
}

function StatusBar({ dark }) {
  const c = dark ? '#fff' : '#0F1F2C';
  return (
    <div style={{
      position:'absolute', top:0, left:0, right:0, height:54, zIndex:40,
      display:'flex', alignItems:'center', justifyContent:'space-between',
      padding:'18px 32px 0',
    }}>
      <span style={{ font:`600 15px/1 -apple-system,system-ui`, color:c, fontVariantNumeric:'tabular-nums' }}>11:14</span>
      <div style={{ display:'flex', gap:6, alignItems:'center' }}>
        {/* signal */}
        <svg width="17" height="11" viewBox="0 0 17 11" fill={c}>
          <rect x="0" y="7" width="3" height="4" rx="0.6"/>
          <rect x="4.5" y="5" width="3" height="6" rx="0.6"/>
          <rect x="9" y="2.5" width="3" height="8.5" rx="0.6"/>
          <rect x="13.5" y="0" width="3" height="11" rx="0.6"/>
        </svg>
        {/* wifi */}
        <svg width="15" height="11" viewBox="0 0 17 12" fill={c}>
          <path d="M8.5 3.2C10.8 3.2 12.9 4.1 14.4 5.6L15.5 4.5C13.7 2.7 11.2 1.5 8.5 1.5C5.8 1.5 3.3 2.7 1.5 4.5L2.6 5.6C4.1 4.1 6.2 3.2 8.5 3.2Z"/>
          <path d="M8.5 6.8C9.9 6.8 11.1 7.3 12 8.2L13.1 7.1C11.8 5.9 10.2 5.1 8.5 5.1C6.8 5.1 5.2 5.9 3.9 7.1L5 8.2C5.9 7.3 7.1 6.8 8.5 6.8Z"/>
          <circle cx="8.5" cy="10.3" r="1.4"/>
        </svg>
        {/* battery */}
        <svg width="25" height="12" viewBox="0 0 25 12">
          <rect x="0.5" y="0.5" width="22" height="11" rx="3" stroke={c} fill="none" opacity="0.45"/>
          <rect x="2" y="2" width="19" height="8" rx="1.6" fill={c}/>
          <path d="M24 4v4c0.7-0.3 1.1-1 1.1-2s-0.4-1.7-1.1-2z" fill={c} opacity="0.5"/>
        </svg>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// FRAME 1 — Capture
// ─────────────────────────────────────────────────────────────
// `onCapture(file)` is called with the chosen File when running live.
// `busy`/`error` are surfaced as overlays on the viewfinder.
// `label` lets the live app reuse the frame without the "01 · Capture" tag.
function FrameCapture({ onCapture, busy = false, error = null, label = '01 · Capture' }) {
  const fileRef = React.useRef(null);
  const handlePick = () => {
    if (!onCapture) return;
    if (fileRef.current) fileRef.current.click();
  };
  const handleChange = (e) => {
    const f = e.target.files && e.target.files[0];
    if (f && onCapture) onCapture(f);
    // Reset so the same file can be re-selected.
    if (e.target) e.target.value = '';
  };
  return (
    <Phone dark label={label} height={844}>
      {/* Hidden file input — only active in live mode. Uses environment
          camera on mobile, falls back to the gallery on desktop. */}
      {onCapture && (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleChange}
          style={{ position:'absolute', width:1, height:1, opacity:0, pointerEvents:'none' }}
        />
      )}
      {/* Header */}
      <div style={{
        display:'flex', alignItems:'center', justifyContent:'space-between',
        padding:'8px 18px 14px', position:'relative', zIndex:5,
      }}>
        <button style={{
          width:40, height:40, borderRadius:'50%',
          background:'rgba(255,255,255,0.12)', border:'none', color:'#fff',
          display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer',
          backdropFilter:'blur(8px)',
        }}>{I.x(18)}</button>
        <div style={{ font:`600 16px/1 ${T.font}`, color:'#fff' }}>Capture paper prescription</div>
        <div style={{ width:40 }}/>
      </div>

      {/* Viewfinder area */}
      <div style={{ flex:1, position:'relative', display:'flex', flexDirection:'column' }}>
        {/* viewfinder bg */}
        <div style={{
          flex:1, background:'#2A2E33', position:'relative',
          margin:'0 0 16px', overflow:'hidden',
        }}>
          {/* slight gradient to fake camera */}
          <div style={{
            position:'absolute', inset:0,
            background:'radial-gradient(ellipse at 35% 30%, #3a4047 0%, #1f2227 75%)',
          }}/>

          {/* The paper prescription */}
          <div style={{
            position:'absolute', top:'50%', left:'50%',
            transform:'translate(-50%,-50%) rotate(-1.5deg)',
            width: 270, height: 380,
            background:'#FBF7EE', borderRadius:3,
            boxShadow:'0 12px 30px rgba(0,0,0,0.45), 0 2px 6px rgba(0,0,0,0.3)',
            padding:'14px 16px', boxSizing:'border-box',
            fontFamily: T.hand, color:'#1f2937',
          }}>
            <PaperPrescription/>
          </div>

          {/* corner brackets — fit guide */}
          <CornerBrackets/>

          {/* AI overlay label */}
          <div style={{
            position:'absolute', top:14, left:'50%', transform:'translateX(-50%)',
            display:'flex', alignItems:'center', gap:6,
            padding:'6px 10px', borderRadius:999,
            background: error ? 'rgba(120,30,24,0.78)' : 'rgba(0,0,0,0.55)',
            backdropFilter:'blur(6px)',
            color: error ? '#FFD7D2' : '#FFE3A7',
            font:`600 11px/1 ${T.font}`, letterSpacing:'0.02em',
          }}>
            <span style={{ display:'inline-flex', color:'inherit' }}>{I.sparkles(13)}</span>
            {error
              ? `OCR failed — ${String(error).slice(0, 60)}`
              : (busy ? 'Uploading & extracting…' : 'Paper detected — hold steady')}
          </div>
        </div>

        {/* Hints */}
        <div style={{ padding:'0 18px 14px', display:'flex', flexDirection:'column', gap:8 }}>
          <Hint icon={I.doc(16)} text="Fit the whole paper in frame"/>
          <Hint icon={I.bulb(16)} text="Good lighting helps OCR"/>
          <Hint icon={I.parallel(16)} text="Hold the phone parallel to the paper"/>
        </div>

        {/* Capture controls */}
        <div style={{
          padding:'4px 0 26px', position:'relative',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          {/* big capture button */}
          <button aria-label="Capture" onClick={onCapture ? handlePick : undefined} disabled={busy} style={{
            width:88, height:88, borderRadius:'50%',
            border:'4px solid #fff', background:'transparent',
            display:'flex', alignItems:'center', justifyContent:'center',
            padding:0, cursor: busy ? 'progress' : 'pointer',
            opacity: busy ? 0.55 : 1,
          }}>
            <span style={{
              width:68, height:68, borderRadius:'50%', background: T.recording,
              boxShadow:'inset 0 0 0 2px rgba(0,0,0,0.05)',
            }}/>
          </button>
          {/* side action — flash */}
          <button style={{
            position:'absolute', left:34, top:'50%', transform:'translateY(-50%)',
            width:44, height:44, borderRadius:'50%',
            background:'rgba(255,255,255,0.12)', border:'none', color:'#FFE3A7',
            display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer',
          }}>{I.bolt(20)}</button>
          {/* side action — flip */}
          <button style={{
            position:'absolute', right:34, top:'50%', transform:'translateY(-50%)',
            width:44, height:44, borderRadius:'50%',
            background:'rgba(255,255,255,0.12)', border:'none', color:'#fff',
            display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer',
            font:`500 11px/1.1 ${T.font}`,
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>

        {/* Skip OCR link */}
        <div style={{ padding:'0 0 26px', textAlign:'center' }}>
          <button style={{
            background:'transparent', border:'none', cursor:'pointer',
            color:'rgba(255,255,255,0.7)', font:`500 13px/1 ${T.font}`,
            padding:'10px 16px',
            textDecoration:'underline', textUnderlineOffset:'3px',
            textDecorationColor:'rgba(255,255,255,0.3)',
          }}>Skip OCR — just attach photo</button>
        </div>
      </div>
    </Phone>
  );
}

function Hint({ icon, text }) {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:10,
      padding:'9px 12px', borderRadius:10,
      background:'rgba(255,255,255,0.08)', backdropFilter:'blur(8px)',
      color:'rgba(255,255,255,0.92)', font:`500 13px/1.2 ${T.font}`,
    }}>
      <span style={{ color:'rgba(255,255,255,0.7)', display:'inline-flex' }}>{icon}</span>
      {text}
    </div>
  );
}

function CornerBrackets() {
  const bracketStyle = {
    position:'absolute', width:34, height:34,
    borderColor:'rgba(255,255,255,0.85)', borderStyle:'solid', borderWidth:0,
  };
  const inset = 36;
  return (
    <>
      <div style={{ ...bracketStyle, top:inset, left:inset, borderTopWidth:3, borderLeftWidth:3, borderTopLeftRadius:6 }}/>
      <div style={{ ...bracketStyle, top:inset, right:inset, borderTopWidth:3, borderRightWidth:3, borderTopRightRadius:6 }}/>
      <div style={{ ...bracketStyle, bottom:inset, left:inset, borderBottomWidth:3, borderLeftWidth:3, borderBottomLeftRadius:6 }}/>
      <div style={{ ...bracketStyle, bottom:inset, right:inset, borderBottomWidth:3, borderRightWidth:3, borderBottomRightRadius:6 }}/>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Handwritten paper prescription (used in viewfinder + thumbnail)
// ─────────────────────────────────────────────────────────────
function PaperPrescription({ small = false }) {
  const s = small ? 0.42 : 1; // scale factor
  const scribble = ch => (
    <span style={{ display:'inline-block', filter:'blur(0.2px)' }}>{ch}</span>
  );
  return (
    <div style={{ fontSize: small ? 7 : 12, lineHeight: small ? 1.25 : 1.4, color:'#1a2230' }}>
      {/* Letterhead */}
      <div style={{ textAlign:'center', paddingBottom:6, borderBottom:'1px solid #C9BFA8' }}>
        <div style={{ font:`700 ${small?9:14}px/1.1 ${T.font}`, color:'#0F6D8C', letterSpacing:'-0.01em' }}>
          Dr. Arvind Sharma
        </div>
        <div style={{ font:`500 ${small?6:9}px/1.2 ${T.font}`, color:'#7A6B4A', marginTop:1 }}>
          MBBS, MD (Med) · General Medicine
        </div>
        <div style={{ font:`500 ${small?5:8}px/1.2 ${T.font}`, color:'#9A8B6A', marginTop:1 }}>
          Reg: RMC-12345 · OPD #4
        </div>
      </div>

      {/* Patient row */}
      <div style={{
        display:'flex', justifyContent:'space-between', gap:6,
        margin:`${small?4:7}px 0 ${small?3:5}px`,
        font:`500 ${small?6:9}px/1 ${T.font}`, color:'#5a5040',
      }}>
        <span>Date: 11/05/26</span>
        <span>OPD: 0421</span>
      </div>

      {/* Handwritten body */}
      <div style={{
        fontFamily: T.hand, fontWeight:400, color:'#1a2538',
        fontSize: small ? 7 : 13, lineHeight: small ? 1.35 : 1.5,
      }}>
        <div><b>Name:</b> Suman Devi, 42/F &nbsp; <b>Wt:</b> 68kg</div>
        <div style={{ marginTop: small?3:5 }}><b>C/o:</b> Rt knee pain × 6 mo,</div>
        <div style={{ paddingLeft: small?12:22 }}>worsening, mild swelling</div>
        <div style={{ marginTop: small?3:5 }}><b>O/E:</b> Tenderness ++, ROM↓</div>
        <div style={{ paddingLeft: small?12:22 }}>BP 130/80, no deformity</div>
        <div style={{ marginTop: small?3:5 }}><b>Dx:</b> Rt knee OA, early</div>

        <div style={{ marginTop: small?4:6, fontSize: small?9:18, fontWeight:700, lineHeight:1, color:'#A03A2A' }}>℞</div>

        <div style={{ display:'flex', gap:6, marginTop: small?1:2 }}>
          <span>1.</span>
          <span style={{ flex:1 }}>Tab. Diclofenac 50</span>
          <span>1-0-1 × 5d</span>
        </div>
        <div style={{ display:'flex', gap:6 }}>
          <span>2.</span>
          <span style={{ flex:1 }}>Tab. Pantop 40</span>
          <span>1-0-0 × 5d</span>
        </div>
        <div style={{ display:'flex', gap:6 }}>
          <span>3.</span>
          <span style={{ flex:1 }}>Tab. Ca + Vit D₃</span>
          <span>1-0-0 × 30d</span>
        </div>
        <div style={{ display:'flex', gap:6, opacity:0.85 }}>
          <span>4.</span>
          <span style={{ flex:1, fontStyle:'italic' }}>{scribble('Cap. ')}<span style={{ letterSpacing:'-0.05em' }}>{scribble('M̶e̶t̶h̶y̶')}</span>{scribble(' 500')}</span>
          <span>1-0-1 × 5d</span>
        </div>

        <div style={{ marginTop: small?3:5 }}><b>Inv:</b> X-ray Rt knee,</div>
        <div style={{ paddingLeft: small?12:22 }}>CBC, ESR, CRP, Vit D, HbA1c</div>
        <div style={{ paddingLeft: small?12:22, opacity:0.7, letterSpacing:'-0.02em' }}>
          {scribble('+ ')}<span style={{ filter:'blur(0.3px)' }}>{scribble('U̶/̶S̶ ̶a̶b̶d̶')}</span>
        </div>

        <div style={{ marginTop: small?3:5 }}><b>Review:</b> 5 days</div>

        {/* Signature */}
        <div style={{ marginTop: small?5:8, display:'flex', justifyContent:'flex-end' }}>
          <svg width={small?38:70} height={small?16:28} viewBox="0 0 70 28" style={{ overflow:'visible' }}>
            <path d="M2 18 C 10 4, 18 26, 24 12 S 36 28, 48 10 L 64 22" stroke="#1a2538" strokeWidth="1.6" fill="none" strokeLinecap="round"/>
            <path d="M44 22 L 58 24" stroke="#1a2538" strokeWidth="1.2" fill="none" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// FRAME 2 — OCR Review
// ─────────────────────────────────────────────────────────────
// Live mode passes `extracted`, `onChange(nextExtracted)`, `onSign`, `onRetake`,
// `signing`, `confidence`, `photoUrl`. Design-QA passes nothing → original
// hand-crafted demo card is rendered as-is.
function FrameReview({
  extracted = null,
  onChange = null,
  onSign = null,
  onRetake = null,
  signing = false,
  confidence = null,
  photoUrl = null,
  label = '02 · Review extracted prescription',
} = {}) {
  return (
    <Phone label={label} height={1340}>
      {/* Header */}
      <div style={{
        padding:'10px 14px 12px',
        background: T.surface,
        borderBottom:`1px solid ${T.borderSubtle}`,
        display:'flex', flexDirection:'column', gap:10,
      }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <button style={{
            width:36, height:36, borderRadius:8, border:'none',
            background:'transparent', color:T.pText, cursor:'pointer',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>{I.chevL(22)}</button>
          <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, textAlign:'center', flex:1 }}>
            Review extracted prescription
          </div>
          <button onClick={onRetake || undefined} style={{
            background:'transparent', border:'none', cursor: onRetake ? 'pointer' : 'default',
            color:T.primary600, font:`600 13px/1 ${T.font}`,
            padding:'8px 6px',
          }}>Retake</button>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <span className="chip chip-ai" style={{
            display:'inline-flex', alignItems:'center', gap:6,
            height:24, padding:'0 9px', borderRadius:999,
            background:T.aiChip, color:T.aiText, font:`600 11px/1 ${T.font}`,
          }}>{I.sparkles(11)} AI extracted from handwriting</span>
          <span style={{ font:`500 11px/1 ${T.font}`, color:T.tText, marginLeft:'auto', fontVariantNumeric:'tabular-nums' }}>
            2.4s · 18 fields
          </span>
        </div>
      </div>

      {/* Scroll container */}
      <div style={{ flex:1, overflow:'hidden', background: T.canvas }}>
        <div style={{ padding:'14px 14px 96px' }}>
          {/* Photo preview */}
          <div style={{
            display:'flex', gap:12, background:T.surface, borderRadius:12,
            padding:10, border:`1px solid ${T.borderSubtle}`, marginBottom:14,
          }}>
            <div style={{
              width:80, height:104, borderRadius:6, overflow:'hidden',
              background:'#FBF7EE', border:`1px solid ${T.borderSubtle}`,
              padding: photoUrl ? 0 : '5px 6px', boxSizing:'border-box', flex:'none',
              boxShadow:'inset 0 0 0 1px rgba(0,0,0,0.04)',
            }}>
              {photoUrl
                ? <img src={photoUrl} alt="Captured paper prescription" style={{ width:'100%', height:'100%', objectFit:'cover', display:'block' }}/>
                : <PaperPrescription small/>}
            </div>
            <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', justifyContent:'center' }}>
              <div style={{ font:`600 13px/1.3 ${T.font}`, color:T.pText }}>Original photo</div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:3 }}>
                Captured 11:14 AM · 2.1 MB
              </div>
              <button style={{
                marginTop:8, alignSelf:'flex-start',
                background:'transparent', border:'none', cursor:'pointer',
                color:T.primary600, font:`600 12px/1 ${T.font}`, padding:0,
              }}>Tap to view full →</button>
            </div>
          </div>

          {/* AI draft card — wraps all extracted content.
              In live mode, swap demo content for the editable LiveDraftCard. */}
          {extracted ? (
            <LiveDraftCard extracted={extracted} confidence={confidence} onChange={onChange}/>
          ) : (
          <div style={{
            background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`,
            borderRadius:'4px 12px 12px 4px', padding:'14px 14px 16px',
          }}>
            <div style={{
              display:'flex', alignItems:'center', gap:8, marginBottom:14,
              paddingBottom:10, borderBottom:`1px dashed rgba(232,161,61,0.3)`,
            }}>
              <span style={{ color:T.aiBorder, display:'inline-flex' }}>{I.sparkles(16)}</span>
              <div style={{ font:`700 13px/1 ${T.font}`, color:T.aiText, letterSpacing:'0.02em', textTransform:'uppercase' }}>
                Extracted from paper
              </div>
              <span style={{
                marginLeft:'auto', font:`600 11px/1 ${T.font}`, color:T.aiText, opacity:0.7,
                fontVariantNumeric:'tabular-nums',
              }}>3 of 4 sections · review</span>
            </div>

            {/* Findings & Diagnosis */}
            <ExtractSection
              title="Findings & Diagnosis"
              confidence="high">
              <EditableBlock>
                <div style={{ font:`500 14px/1.5 ${T.font}`, color:T.pText }}>
                  Right knee OA, early. Mild swelling, tenderness, ROM mildly restricted.
                </div>
              </EditableBlock>
            </ExtractSection>

            {/* Medications */}
            <ExtractSection title="Medications" count="4 drugs">
              <MedRow
                rx="Tab. Diclofenac 50mg"
                schedule="1-0-1 · 5 days"
                conf="high"/>
              <MedRow
                rx="Tab. Pantoprazole 40mg"
                schedule="1-0-0 · 5 days"
                conf="high"/>
              <MedRow
                rx="Tab. Calcium + Vit D3"
                schedule="1-0-0 · 30 days"
                conf="high"/>
              <MedRow
                rx={<>Cap. <span style={{
                  background:T.warningBg, color:T.warning, padding:'0 5px', borderRadius:4,
                  fontStyle:'italic', textDecoration:'underline wavy', textDecorationColor:T.warning,
                  textUnderlineOffset:3,
                }}>???</span> 500mg</>}
                schedule="1-0-1 · 5 days"
                conf="low"/>
            </ExtractSection>

            {/* Investigations */}
            <ExtractSection title="Investigations">
              <InvRow text="X-ray right knee"/>
              <InvRow text="CBC, ESR, CRP, Vit D, HbA1c"/>
              <div style={{
                display:'flex', alignItems:'flex-start', gap:8,
                padding:'10px 12px', marginTop:8,
                background:T.warningBg, borderRadius:8,
                border:`1px solid rgba(201,129,15,0.2)`,
              }}>
                <span style={{ color:T.warning, flex:'none', marginTop:1 }}>{I.alert(14)}</span>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ font:`600 12px/1.35 ${T.font}`, color:T.warning }}>
                    Could not read one item clearly
                  </div>
                  <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.warning, marginTop:2, opacity:0.85 }}>
                    Looks like "U/S abd"? — please add if needed
                  </div>
                </div>
                <button style={{
                  alignSelf:'flex-start', background:'transparent', border:'none',
                  cursor:'pointer', color:T.warning, font:`700 12px/1 ${T.font}`,
                  padding:'3px 6px',
                }}>Add</button>
              </div>
            </ExtractSection>

            {/* Follow-up */}
            <ExtractSection title="Follow-up" last>
              <EditableBlock>
                <div style={{
                  display:'flex', alignItems:'center', gap:10,
                  font:`500 14px/1 ${T.font}`, color:T.pText,
                }}>
                  <span style={{ fontWeight:700, fontSize:18, color:T.aiText }}>5</span>
                  <span style={{ color:T.sText }}>days</span>
                  <span style={{
                    marginLeft:'auto', font:`500 11px/1 ${T.font}`, color:T.tText,
                  }}>Mon, 16 May</span>
                </div>
              </EditableBlock>
            </ExtractSection>
          </div>
          )}

          {/* Compare with intake context toggle */}
          <CompareToggle/>

          {/* Tiny footer hint */}
          <div style={{
            font:`400 11px/1.4 ${T.font}`, color:T.tText, textAlign:'center',
            marginTop:14, padding:'0 18px',
          }}>
            Sign means you've reviewed the AI extraction and it matches what you wrote.
          </div>
        </div>
      </div>

      {/* Sticky bottom CTAs */}
      <div style={{
        flex:'none', padding:'12px 14px 26px',
        background:T.surface, borderTop:`1px solid ${T.borderSubtle}`,
        display:'flex', gap:10,
        boxShadow:'0 -4px 16px rgba(15,31,44,0.05)',
      }}>
        <button style={{
          flex:'none', height:52, padding:'0 18px', borderRadius:12,
          background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
          font:`600 14px/1 ${T.font}`, cursor:'pointer',
          display:'inline-flex', alignItems:'center', gap:8,
        }}>{I.pencil(16)} Edit</button>
        <button
          onClick={onSign || undefined}
          disabled={signing}
          style={{
            flex:1, height:52, borderRadius:12,
            background:T.primary600, color:'#fff', border:'none',
            font:`700 15px/1 ${T.font}`, cursor: signing ? 'progress' : 'pointer',
            display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
            boxShadow:'0 4px 14px rgba(15,109,140,0.3)',
            opacity: signing ? 0.7 : 1,
          }}>{I.lock(16)} {signing ? 'Signing…' : 'Looks good — sign'}</button>
      </div>
    </Phone>
  );
}

function ExtractSection({ title, count, confidence, children, last }) {
  return (
    <div style={{ marginBottom: last ? 0 : 14 }}>
      <div style={{
        display:'flex', alignItems:'center', gap:8, marginBottom:8,
      }}>
        <div style={{ font:`700 11px/1 ${T.font}`, color:T.aiText, letterSpacing:'0.06em', textTransform:'uppercase' }}>
          {title}
        </div>
        {count && (
          <span style={{ font:`500 11px/1 ${T.font}`, color:T.aiText, opacity:0.7 }}>· {count}</span>
        )}
        {confidence === 'high' && <ConfBadge tone="ok"/>}
        <span style={{ marginLeft:'auto', flex:'none' }}/>
      </div>
      <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
        {children}
      </div>
    </div>
  );
}

function EditableBlock({ children }) {
  return (
    <div style={{
      background:T.surface, borderRadius:8,
      border:`1px solid rgba(232,161,61,0.35)`,
      padding:'10px 12px',
      position:'relative',
    }}>
      {children}
      <span style={{
        position:'absolute', top:8, right:8, color:T.tText, opacity:0.6,
        display:'inline-flex',
      }}>{I.pencil(12)}</span>
    </div>
  );
}

function ConfBadge({ tone, label }) {
  if (tone === 'ok') return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:3,
      font:`600 10px/1 ${T.font}`, color:T.verifiedText,
      background:T.verifiedChip, padding:'3px 6px', borderRadius:999,
    }}>
      <span style={{ display:'inline-flex' }}>{I.check(10)}</span> High
    </span>
  );
  if (tone === 'low') return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:4,
      font:`700 10px/1 ${T.font}`, color:T.warning,
      background:T.warningBg, padding:'3px 7px', borderRadius:999,
      border:`1px solid rgba(201,129,15,0.3)`,
    }}>
      <span style={{ display:'inline-flex' }}>{I.alert(10)}</span> {label || 'Low'}
    </span>
  );
  return null;
}

function MedRow({ rx, schedule, conf }) {
  const low = conf === 'low';
  return (
    <button style={{
      width:'100%', textAlign:'left', cursor:'pointer',
      background:T.surface, border: low ? `1px solid ${T.warning}` : `1px solid rgba(232,161,61,0.35)`,
      borderRadius:8, padding:'10px 12px',
      display:'flex', alignItems:'center', gap:10,
      boxShadow: low ? `0 0 0 3px rgba(201,129,15,0.12)` : 'none',
    }}>
      <span style={{
        width:6, height:32, borderRadius:3, flex:'none',
        background: low ? T.warning : T.aiBorder, opacity: low ? 1 : 0.55,
      }}/>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{
          font:`600 13px/1.3 ${T.font}`, color:T.pText,
          display:'flex', alignItems:'center', gap:5, flexWrap:'wrap',
        }}>
          {rx}
        </div>
        <div style={{
          font:`500 12px/1.3 ${T.font}`, color:T.sText, marginTop:3,
          fontVariantNumeric:'tabular-nums',
          display:'flex', alignItems:'center', gap:6,
        }}>
          {schedule}
          {!low && <ConfBadge tone="ok"/>}
        </div>
        {low && (
          <div style={{
            marginTop:6, font:`600 11px/1.3 ${T.font}`, color:T.warning,
            display:'flex', alignItems:'center', gap:5,
          }}>
            <span style={{ display:'inline-flex' }}>{I.alert(11)}</span>
            Low confidence — please verify the drug name
          </div>
        )}
      </div>
      <span style={{ color:T.tText, opacity:0.5, flex:'none' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </span>
    </button>
  );
}

function InvRow({ text }) {
  return (
    <div style={{
      background:T.surface, border:`1px solid rgba(232,161,61,0.35)`,
      borderRadius:8, padding:'9px 12px',
      font:`500 13px/1.3 ${T.font}`, color:T.pText,
      display:'flex', alignItems:'center', gap:8,
    }}>
      <span style={{ width:5, height:5, borderRadius:'50%', background:T.aiBorder, opacity:0.6, flex:'none' }}/>
      <span style={{ flex:1 }}>{text}</span>
      <ConfBadge tone="ok"/>
    </div>
  );
}

function CompareToggle() {
  const [on, setOn] = React.useState(true);
  return (
    <div style={{
      marginTop:14, background:T.surface,
      borderRadius:12, border:`1px solid ${T.borderSubtle}`,
      overflow:'hidden',
    }}>
      <button onClick={() => setOn(!on)} style={{
        width:'100%', display:'flex', alignItems:'center', gap:12,
        padding:'12px 14px', background:'transparent', border:'none', cursor:'pointer',
        textAlign:'left',
      }}>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`600 13px/1.3 ${T.font}`, color:T.pText }}>
            Compare with intake context
          </div>
          <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>
            Check against Suman's allergies, current meds, history
          </div>
        </div>
        <span style={{
          width:42, height:24, borderRadius:999, padding:2, boxSizing:'border-box', flex:'none',
          background: on ? T.primary600 : T.borderDefault,
          display:'flex', alignItems:'center', justifyContent: on ? 'flex-end' : 'flex-start',
          transition:'background 200ms ease',
        }}>
          <span style={{ width:20, height:20, borderRadius:'50%', background:'#fff', boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
        </span>
      </button>
      {on && (
        <div style={{
          padding:'12px 14px',
          background: T.verifiedBg,
          borderTop:`1px solid ${T.borderSubtle}`,
          display:'flex', alignItems:'flex-start', gap:10,
        }}>
          <span style={{ color:T.verifiedBorder, flex:'none', marginTop:1 }}>{I.check(16)}</span>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ font:`600 12px/1.3 ${T.font}`, color:T.verifiedText }}>
              No conflicts found
            </div>
            <div style={{ font:`400 12px/1.45 ${T.font}`, color:T.verifiedText, marginTop:3, opacity:0.85 }}>
              NKA on file · Telmisartan 40 OD noted — monitor renal function with Diclofenac &gt; 7 days
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// FRAME 3 — Signed
// ─────────────────────────────────────────────────────────────
function FrameSigned() {
  return (
    <Phone label="03 · Signed & sent" height={844}>
      {/* Header */}
      <div style={{
        padding:'10px 14px 12px',
        background: T.surface,
        borderBottom:`1px solid ${T.borderSubtle}`,
        display:'flex', alignItems:'center', justifyContent:'space-between',
      }}>
        <button style={{
          width:36, height:36, borderRadius:8, border:'none',
          background:'transparent', color:T.pText, cursor:'pointer',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>{I.chevL(22)}</button>
        <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, textAlign:'center', flex:1 }}>
          Prescription signed
        </div>
        <div style={{ width:36 }}/>
      </div>

      <div style={{ flex:1, overflow:'hidden', background: T.canvas }}>
        <div style={{ padding:'18px 14px 20px' }}>
          {/* The transitioned card — was amber, now verified green */}
          <div style={{
            background:T.verifiedBg, borderLeft:`4px solid ${T.verifiedBorder}`,
            borderRadius:'4px 12px 12px 4px', padding:'16px 16px 18px',
            position:'relative',
            animation:'mc-amber-to-green 320ms ease-out',
          }}>
            {/* note about transition */}
            <div style={{
              position:'absolute', top:-9, right:14,
              background:'#fff', padding:'2px 8px', borderRadius:999,
              font:`500 9px/1.4 ${T.font}`, color:T.tText,
              border:`1px dashed ${T.borderDefault}`, letterSpacing:'0.04em',
            }}>animates amber → green on sign</div>

            <div style={{
              display:'flex', alignItems:'center', gap:8, marginBottom:14,
              paddingBottom:10, borderBottom:`1px dashed rgba(46,157,107,0.3)`,
            }}>
              <span style={{
                width:24, height:24, borderRadius:'50%',
                background:T.verifiedBorder, color:'#fff',
                display:'inline-flex', alignItems:'center', justifyContent:'center',
              }}>{I.check(15)}</span>
              <div style={{ font:`700 13px/1 ${T.font}`, color:T.verifiedText, letterSpacing:'0.02em', textTransform:'uppercase' }}>
                Signed prescription
              </div>
              <span style={{
                marginLeft:'auto',
                font:`600 11px/1 ${T.font}`, color:T.verifiedText, opacity:0.7,
                fontVariantNumeric:'tabular-nums',
              }}>UH-EN-…2103-001</span>
            </div>

            {/* Signed-by chip */}
            <div style={{
              display:'inline-flex', alignItems:'center', gap:8,
              padding:'8px 12px', borderRadius:999,
              background:'#fff', border:`1px solid ${T.verifiedChip}`,
              marginBottom:14,
            }}>
              <span style={{
                width:24, height:24, borderRadius:'50%', background:T.primary100,
                color:T.primary700, font:`600 11px/1 ${T.font}`,
                display:'inline-flex', alignItems:'center', justifyContent:'center', flex:'none',
              }}>AS</span>
              <div style={{ font:`600 12px/1.2 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>
                Dr. Arvind Sharma
              </div>
              <span style={{ font:`500 11px/1 ${T.font}`, color:T.tText }}>· 11:14 AM</span>
              <span style={{ color:T.verifiedBorder, display:'inline-flex' }}>{I.lock(13)}</span>
            </div>

            {/* Compact prescription summary */}
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <SignedRow label="Diagnosis" value="Right knee OA, early"/>
              <SignedRow label="Medications · 4" value={
                <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
                  <span>Diclofenac 50 · 1-0-1 · 5 days</span>
                  <span>Pantoprazole 40 · 1-0-0 · 5 days</span>
                  <span>Calcium + Vit D3 · 1-0-0 · 30 days</span>
                  <span>Methylcobalamin 500 · 1-0-1 · 5 days</span>
                </div>
              }/>
              <SignedRow label="Investigations" value="X-ray Rt knee · CBC · ESR · CRP · Vit D · HbA1c"/>
              <SignedRow label="Follow-up" value="Mon, 16 May 2026"/>
            </div>
          </div>

          {/* Delivery confirmation */}
          <div style={{
            marginTop:14, padding:'12px 14px',
            background:T.surface, border:`1px solid ${T.borderSubtle}`,
            borderRadius:12,
            display:'flex', alignItems:'center', gap:12,
          }}>
            <span style={{
              width:36, height:36, borderRadius:10,
              background:'#25D366', color:'#fff', flex:'none',
              display:'inline-flex', alignItems:'center', justifyContent:'center',
            }}>{I.whatsapp(20)}</span>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ font:`600 13px/1.3 ${T.font}`, color:T.pText }}>
                Sent to Suman Devi via WhatsApp
              </div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2, fontVariantNumeric:'tabular-nums' }}>
                +91 98XXX XX9847 · delivered 11:14 AM
              </div>
            </div>
            <span style={{
              width:22, height:22, borderRadius:'50%',
              background:T.verifiedChip, color:T.verifiedText, flex:'none',
              display:'inline-flex', alignItems:'center', justifyContent:'center',
            }}>{I.check(13)}</span>
          </div>

          {/* Original photo attached */}
          <div style={{
            marginTop:10, padding:'10px 14px',
            background:T.subtle, borderRadius:10,
            display:'flex', alignItems:'center', gap:10,
            font:`500 12px/1.35 ${T.font}`, color:T.sText,
          }}>
            <span style={{ color:T.tText, display:'inline-flex' }}>{I.doc(14)}</span>
            Original photo attached to encounter record
          </div>

          {/* Download */}
          <button style={{
            width:'100%', marginTop:14, height:48, borderRadius:12,
            background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
            font:`600 14px/1 ${T.font}`, cursor:'pointer',
            display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
          }}>{I.download(17)} Download PDF copy</button>
        </div>
      </div>

      {/* Sticky Done */}
      <div style={{
        flex:'none', padding:'12px 14px 26px',
        background:T.surface, borderTop:`1px solid ${T.borderSubtle}`,
        boxShadow:'0 -4px 16px rgba(15,31,44,0.05)',
      }}>
        <button style={{
          width:'100%', height:52, borderRadius:12,
          background:T.primary600, color:'#fff', border:'none',
          font:`700 15px/1 ${T.font}`, cursor:'pointer',
        }}>Done — return to OPD queue</button>
      </div>
    </Phone>
  );
}

function SignedRow({ label, value }) {
  return (
    <div>
      <div style={{
        font:`700 10px/1 ${T.font}`, color:T.verifiedText, letterSpacing:'0.08em',
        textTransform:'uppercase', marginBottom:4, opacity:0.75,
      }}>{label}</div>
      <div style={{
        font:`500 13px/1.4 ${T.font}`, color:T.pText,
        fontVariantNumeric:'tabular-nums',
      }}>{value}</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Live mode — editable extracted draft card
// ─────────────────────────────────────────────────────────────
//
// Mirrors the visual layout of the static demo card (amber border, sparkles
// header, ExtractSection groups), but every field is bound to live state so
// the doctor can correct OCR errors before signing.

function InlineEdit({ value, placeholder, onChange, multiline = false, font, color, italic = false }) {
  const ref = React.useRef(null);
  const sty = {
    width:'100%', boxSizing:'border-box',
    background:'transparent', border:'none', outline:'none', resize:'none',
    padding:0, margin:0,
    font: font || `500 14px/1.45 ${T.font}`,
    color: color || T.pText,
    fontStyle: italic ? 'italic' : 'normal',
    minHeight: multiline ? 44 : 22,
  };
  if (multiline) {
    return (
      <textarea
        ref={ref}
        value={value || ''}
        placeholder={placeholder || ''}
        onChange={(e) => onChange(e.target.value)}
        style={sty}
        rows={Math.max(2, Math.min(6, ((value || '').match(/\n/g) || []).length + 2))}
      />
    );
  }
  return (
    <input
      ref={ref}
      value={value || ''}
      placeholder={placeholder || ''}
      onChange={(e) => onChange(e.target.value)}
      style={sty}
    />
  );
}

function LiveExtractSection({ title, count, children, last, confidence }) {
  return (
    <div style={{ marginBottom: last ? 0 : 14 }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
        <div style={{ font:`700 11px/1 ${T.font}`, color:T.aiText, letterSpacing:'0.06em', textTransform:'uppercase' }}>
          {title}
        </div>
        {count != null && (
          <span style={{ font:`500 11px/1 ${T.font}`, color:T.aiText, opacity:0.7 }}>· {count}</span>
        )}
        {confidence === 'high' && <ConfBadge tone="ok"/>}
        {confidence === 'low' && <ConfBadge tone="low"/>}
        <span style={{ marginLeft:'auto' }}/>
      </div>
      <div style={{ display:'flex', flexDirection:'column', gap:6 }}>{children}</div>
    </div>
  );
}

function LiveMedRow({ med, index, onChange, onRemove }) {
  const isLow = /\?\?\?/.test(String(med?.name || ''));
  const set = (k, v) => onChange({ ...med, [k]: v });
  return (
    <div style={{
      background:T.surface,
      border: isLow ? `1px solid ${T.warning}` : `1px solid rgba(232,161,61,0.35)`,
      borderRadius:8, padding:'10px 12px',
      display:'flex', gap:10, alignItems:'flex-start',
      boxShadow: isLow ? `0 0 0 3px rgba(201,129,15,0.12)` : 'none',
    }}>
      <span style={{
        width:6, alignSelf:'stretch', borderRadius:3, flex:'none',
        background: isLow ? T.warning : T.aiBorder, opacity: isLow ? 1 : 0.55,
      }}/>
      <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6 }}>
        <div style={{ display:'flex', gap:8, alignItems:'center' }}>
          <InlineEdit
            value={med.name}
            placeholder="Drug name"
            onChange={(v) => set('name', v)}
            font={`600 13px/1.3 ${T.font}`}
            italic={isLow}
          />
          <button onClick={onRemove} aria-label="Remove med" style={{
            background:'transparent', border:'none', cursor:'pointer',
            color:T.tText, padding:2, display:'inline-flex', flex:'none',
          }}>{I.x(14)}</button>
        </div>
        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
          <span style={{ flex:'1 1 70px', minWidth:60 }}>
            <InlineEdit value={med.dose} placeholder="dose"
              onChange={(v) => set('dose', v)}
              font={`500 12px/1.3 ${T.font}`} color={T.sText}/>
          </span>
          <span style={{ flex:'1 1 70px', minWidth:60 }}>
            <InlineEdit value={med.frequency} placeholder="freq (1-0-1)"
              onChange={(v) => set('frequency', v)}
              font={`500 12px/1.3 ${T.font}`} color={T.sText}/>
          </span>
          <span style={{ flex:'1 1 70px', minWidth:60 }}>
            <InlineEdit value={med.duration} placeholder="duration"
              onChange={(v) => set('duration', v)}
              font={`500 12px/1.3 ${T.font}`} color={T.sText}/>
          </span>
        </div>
        {!isLow && (
          <div><ConfBadge tone="ok"/></div>
        )}
        {isLow && (
          <div style={{
            font:`600 11px/1.3 ${T.font}`, color:T.warning,
            display:'flex', alignItems:'center', gap:5,
          }}>
            <span style={{ display:'inline-flex' }}>{I.alert(11)}</span>
            Low confidence — please verify the drug name
          </div>
        )}
      </div>
    </div>
  );
}

function LiveInvRow({ value, onChange, onRemove }) {
  return (
    <div style={{
      background:T.surface, border:`1px solid rgba(232,161,61,0.35)`,
      borderRadius:8, padding:'9px 12px',
      display:'flex', alignItems:'center', gap:8,
    }}>
      <span style={{ width:5, height:5, borderRadius:'50%', background:T.aiBorder, opacity:0.6, flex:'none' }}/>
      <span style={{ flex:1 }}>
        <InlineEdit value={value} placeholder="Investigation"
          onChange={onChange}
          font={`500 13px/1.3 ${T.font}`}/>
      </span>
      <button onClick={onRemove} aria-label="Remove" style={{
        background:'transparent', border:'none', cursor:'pointer',
        color:T.tText, padding:2, display:'inline-flex',
      }}>{I.x(13)}</button>
    </div>
  );
}

function LiveDraftCard({ extracted, confidence, onChange }) {
  const e = extracted || {};
  const meds = Array.isArray(e.medications) ? e.medications : [];
  const invs = Array.isArray(e.investigations) ? e.investigations : [];
  const setField = (k, v) => onChange && onChange({ ...e, [k]: v });
  const setMed = (i, next) => {
    const out = meds.slice(); out[i] = next;
    onChange && onChange({ ...e, medications: out });
  };
  const removeMed = (i) => {
    const out = meds.slice(); out.splice(i, 1);
    onChange && onChange({ ...e, medications: out });
  };
  const addMed = () => onChange && onChange({
    ...e, medications: meds.concat([{ name:'', dose:'', frequency:'', duration:'', reason:'' }]),
  });
  const setInv = (i, v) => {
    const out = invs.slice(); out[i] = v;
    onChange && onChange({ ...e, investigations: out });
  };
  const removeInv = (i) => {
    const out = invs.slice(); out.splice(i, 1);
    onChange && onChange({ ...e, investigations: out });
  };
  const addInv = () => onChange && onChange({ ...e, investigations: invs.concat(['']) });
  const confTone = confidence === 'high' ? 'ok' : confidence === 'low' ? 'low' : null;
  return (
    <div style={{
      background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`,
      borderRadius:'4px 12px 12px 4px', padding:'14px 14px 16px',
    }}>
      <div style={{
        display:'flex', alignItems:'center', gap:8, marginBottom:14,
        paddingBottom:10, borderBottom:`1px dashed rgba(232,161,61,0.3)`,
      }}>
        <span style={{ color:T.aiBorder, display:'inline-flex' }}>{I.sparkles(16)}</span>
        <div style={{ font:`700 13px/1 ${T.font}`, color:T.aiText, letterSpacing:'0.02em', textTransform:'uppercase' }}>
          Extracted from paper
        </div>
        <span style={{
          marginLeft:'auto', font:`600 11px/1 ${T.font}`, color:T.aiText, opacity:0.7,
          fontVariantNumeric:'tabular-nums', display:'flex', alignItems:'center', gap:6,
        }}>
          {meds.length} drug{meds.length === 1 ? '' : 's'}
          {confTone && <ConfBadge tone={confTone} label={confTone === 'low' ? 'Low overall' : null}/>}
        </span>
      </div>

      <LiveExtractSection title="Findings & Diagnosis" confidence={confTone === 'low' ? 'low' : 'high'}>
        <EditableBlock>
          <InlineEdit
            value={e.diagnosis}
            placeholder="Diagnosis"
            onChange={(v) => setField('diagnosis', v)}
            font={`600 14px/1.45 ${T.font}`}
          />
          <div style={{ height:6 }}/>
          <InlineEdit
            value={e.findings}
            placeholder="Findings (optional)"
            onChange={(v) => setField('findings', v)}
            multiline
            font={`500 13px/1.45 ${T.font}`}
            color={T.sText}
          />
          {e.icd10 && (
            <div style={{ marginTop:6, font:`500 11px/1 ${T.font}`, color:T.tText }}>
              ICD-10: <span style={{ color:T.sText, fontVariantNumeric:'tabular-nums' }}>{e.icd10}</span>
            </div>
          )}
        </EditableBlock>
      </LiveExtractSection>

      <LiveExtractSection title="Medications" count={`${meds.length} drug${meds.length === 1 ? '' : 's'}`}>
        {meds.map((m, i) => (
          <LiveMedRow key={i} med={m} index={i}
            onChange={(next) => setMed(i, next)}
            onRemove={() => removeMed(i)}/>
        ))}
        <button onClick={addMed} style={{
          alignSelf:'flex-start',
          background:'transparent', border:`1px dashed ${T.aiBorder}`,
          color:T.aiText, font:`600 12px/1 ${T.font}`,
          padding:'8px 12px', borderRadius:8, cursor:'pointer',
        }}>+ Add medication</button>
      </LiveExtractSection>

      <LiveExtractSection title="Investigations" count={`${invs.length}`}>
        {invs.map((v, i) => (
          <LiveInvRow key={i} value={v}
            onChange={(nv) => setInv(i, nv)}
            onRemove={() => removeInv(i)}/>
        ))}
        <button onClick={addInv} style={{
          alignSelf:'flex-start',
          background:'transparent', border:`1px dashed ${T.aiBorder}`,
          color:T.aiText, font:`600 12px/1 ${T.font}`,
          padding:'8px 12px', borderRadius:8, cursor:'pointer',
        }}>+ Add investigation</button>
      </LiveExtractSection>

      <LiveExtractSection title="Follow-up" last>
        <EditableBlock>
          <InlineEdit value={e.followup} placeholder='e.g. "5 days"'
            onChange={(v) => setField('followup', v)}
            font={`600 14px/1.3 ${T.font}`}/>
          <div style={{ height:6 }}/>
          <InlineEdit value={e.instructions} placeholder="Patient instructions (optional)"
            onChange={(v) => setField('instructions', v)}
            multiline
            font={`500 13px/1.4 ${T.font}`} color={T.sText}/>
        </EditableBlock>
      </LiveExtractSection>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Live runtime — single-phone state machine
// ─────────────────────────────────────────────────────────────
//
// Stages: 'capture' → POST upload → 'review' → POST sign → navigate to queue.
// On error we surface a small toast + stay on the current stage.

function showToast(msg) {
  const root = document.createElement('div');
  Object.assign(root.style, {
    position:'fixed', left:'50%', bottom:'24px', transform:'translateX(-50%)',
    background:'#0F1F2C', color:'#fff', padding:'10px 16px', borderRadius:10,
    font:`600 13px/1.2 ${T.font}`, zIndex:9999,
    boxShadow:'0 8px 22px rgba(15,31,44,0.3)', maxWidth:'90vw',
  });
  root.textContent = msg;
  document.body.appendChild(root);
  setTimeout(() => { try { root.remove(); } catch (_) {} }, 3200);
}

function mapDraftToSignBody(extracted) {
  // Bridge the paper-rx schema (name,dose,frequency,duration,reason) to the
  // existing /prescription/sign body shape (which expects
  // name,strength,frequency,duration,instructions,indication).
  const meds = Array.isArray(extracted?.medications) ? extracted.medications : [];
  return {
    findings_diagnosis: [extracted?.diagnosis, extracted?.findings].filter(Boolean).join(' · ') || null,
    medications: meds.map((m) => ({
      name: m.name || '',
      strength: m.dose || null,
      frequency: m.frequency || null,
      duration: m.duration || null,
      instructions: m.reason || null,
      indication: m.reason || null,
    })),
    investigations: (extracted?.investigations || []).filter(Boolean).map((name) => ({ name })),
    followup: extracted?.followup || null,
    patient_instructions: extracted?.instructions || null,
    source: 'paper',
  };
}

function LivePhotoFlow({ encounterId }) {
  const [stage, setStage] = React.useState('capture'); // 'capture' | 'review' | 'signed'
  const [busy, setBusy] = React.useState(false);
  const [signing, setSigning] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [extracted, setExtracted] = React.useState(null);
  const [confidence, setConfidence] = React.useState(null);
  const [photoUrl, setPhotoUrl] = React.useState(null);

  const handleCapture = async (file) => {
    setBusy(true); setError(null);
    try {
      const fd = new FormData();
      fd.set('photo', file, file.name || 'paper-rx.jpg');
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/paper-rx/upload`, {
        method:'POST', body: fd,
      });
      const body = await r.json();
      if (!r.ok || !body.ok) throw new Error(body.error || `upload failed (${r.status})`);
      setExtracted(body.extracted || {});
      setConfidence(body.confidence || null);
      setPhotoUrl(body.photoUrl || null);
      setStage('review');
    } catch (e) {
      setError(e.message);
      showToast(`Upload failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRetake = () => {
    setExtracted(null); setConfidence(null); setPhotoUrl(null); setError(null);
    setStage('capture');
  };

  const handleSign = async () => {
    setSigning(true);
    try {
      const body = { draft: mapDraftToSignBody(extracted), doctor: 'Dr. Sharma' };
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/prescription/sign`, {
        method:'POST', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `sign failed (${r.status})`);
      showToast('Prescription signed');
      // Brief pause so the toast is visible before navigation.
      setTimeout(() => {
        const url = (window.OPDBridge && OPDBridge.url && OPDBridge.url.doctorQueue && OPDBridge.url.doctorQueue())
          || '/healther/opd/doctor/queue';
        window.location.assign(url);
      }, 600);
    } catch (e) {
      showToast(`Sign failed: ${e.message}`);
    } finally {
      setSigning(false);
    }
  };

  return (
    <div style={{
      minHeight:'100vh', padding:'24px 16px 40px', boxSizing:'border-box',
      background:'#ECEFF2', fontFamily:T.font, color:T.pText,
      display:'flex', justifyContent:'center', alignItems:'flex-start',
    }}>
      {stage === 'capture' && (
        <FrameCapture
          label="Capture paper prescription"
          onCapture={handleCapture}
          busy={busy}
          error={error}
        />
      )}
      {stage === 'review' && (
        <FrameReview
          label="Review extracted prescription"
          extracted={extracted}
          confidence={confidence}
          photoUrl={photoUrl}
          onChange={setExtracted}
          onRetake={handleRetake}
          onSign={handleSign}
          signing={signing}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────
function App() {
  return (
    <div style={{
      minHeight:'100vh', padding:'40px 32px 60px', boxSizing:'border-box',
      background:'#ECEFF2', fontFamily:T.font, color:T.pText,
    }}>
      {/* Title strip */}
      <div style={{ maxWidth: 1440, margin:'0 auto 32px' }}>
        <div style={{ display:'flex', alignItems:'baseline', gap:14, flexWrap:'wrap' }}>
          <h1 style={{
            margin:0, font:`700 28px/1.1 ${T.font}`, letterSpacing:'-0.02em', color:T.pText,
          }}>Photograph paper prescription</h1>
          <span style={{
            display:'inline-flex', alignItems:'center', gap:6,
            padding:'4px 10px', borderRadius:999,
            background:T.primary100, color:T.primary700,
            font:`600 12px/1 ${T.font}`,
          }}>OPD · Doctor's flow · Mobile 390×844</span>
        </div>
        <p style={{
          margin:'10px 0 0', maxWidth:780,
          font:`400 14px/1.55 ${T.font}`, color:T.sText,
        }}>
          A first-class path — not a fallback. The doctor wrote on paper because that's fast.
          The product makes it digital in 30 seconds: capture → AI extracts the handwriting → sign.
          Amber means a human hasn't signed it yet. Green means signed.
        </p>
      </div>

      {/* Three phones */}
      <div style={{
        display:'flex', gap:34, justifyContent:'center', flexWrap:'wrap',
        alignItems:'flex-start',
      }}>
        <FrameCapture/>
        <FrameReview/>
        <FrameSigned/>
      </div>

      {/* Designer notes */}
      <div style={{
        maxWidth: 980, margin:'48px auto 0',
        background:T.surface, border:`1px solid ${T.borderSubtle}`,
        borderRadius:14, padding:'18px 22px',
      }}>
        <div style={{
          font:`700 11px/1 ${T.font}`, color:T.tText,
          letterSpacing:'0.1em', textTransform:'uppercase', marginBottom:10,
        }}>Design notes</div>
        <ul style={{
          margin:0, paddingLeft:18, font:`400 13px/1.6 ${T.font}`, color:T.sText,
        }}>
          <li><b style={{ color:T.pText }}>Color as clinical claim.</b> Amber means AI draft — review required. Green means signed. The card transition from amber → green is the narrative moment on frame 3.</li>
          <li><b style={{ color:T.pText }}>Doctor wrote on paper for speed.</b> No lecturing — the capture frame has zero copy about "going paperless". Just hints that help the photo come out clean.</li>
          <li><b style={{ color:T.pText }}>Low confidence is visual, not modal.</b> The "Cap. ??? 500mg" row is amber-bordered with a warning ring — tappable to edit. It does not block the doctor from signing if they choose to fix or delete it inline.</li>
          <li><b style={{ color:T.pText }}>Edit vs. sign is the choice.</b> Two buttons at the bottom of the review screen — both the same height. Edit takes you into the prescription writer (frame outside this flow); sign locks it.</li>
          <li><b style={{ color:T.pText }}>Original photo is always preserved.</b> Visible on the review screen, attached to the encounter record on the signed screen. The AI extraction never replaces the source.</li>
        </ul>
      </div>
    </div>
  );
}

// Live mode dispatch — when the bridge has provided a real encounter id
// (i.e., we're being served by the OPD doctor route), render the working
// single-phone flow. Otherwise render the design-QA 3-phone strip unchanged.
const ROOT = ReactDOM.createRoot(document.getElementById('app'));
if (LIVE_ENCOUNTER_ID) {
  ROOT.render(<LivePhotoFlow encounterId={LIVE_ENCOUNTER_ID}/>);
} else {
  ROOT.render(<App/>);
}
