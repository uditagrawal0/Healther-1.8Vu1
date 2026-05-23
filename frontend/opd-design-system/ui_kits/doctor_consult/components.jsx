// DoctorConsult — UI kit for the OPD doctor consult on tablet (1280×800).
// Single-page app with a left queue rail + main consult workspace that
// walks through 4 phases of a real consult.

// ─────────────────────────────────────────────────────────────
// Tokens & icons (mirror of colors_and_type.css)
// ─────────────────────────────────────────────────────────────
const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary500:'#1689AE', primary600:'#0F6D8C', primary700:'#0A5570',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiChip:'#FCEBC8', aiText:'#8B5A0B',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedChip:'#CBE8D7', verifiedText:'#0E5E3A',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  criticalBg:'#FDECEA', critical:'#C8342B', criticalText:'#7A1E18',
  warningBg:'#FFF4E0', warning:'#C9810F',
  infoBg:'#E8F1FB', info:'#2D6FBF',
  recording:'#D93025',
  font:'"Inter","Noto Sans Devanagari",-apple-system,BlinkMacSystemFont,system-ui,sans-serif',
};

const Icon = {
  search: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  mic: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>,
  micOff: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>,
  sparkles: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" fillOpacity="0.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 4.6L19 9l-4.6 1.9L12 16l-1.9-4.6L5 9l4.6-1.9z"/></svg>,
  check: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  pencil: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>,
  lock: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  pill: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l7-7a4.95 4.95 0 0 1 7 7z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/></svg>,
  activity: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
  clipboard: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>,
  bell: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  info: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>,
  plus: s => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
};

// ─────────────────────────────────────────────────────────────
// Queue rail
// ─────────────────────────────────────────────────────────────
const QUEUE = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('queue.rows', [
  { id:'p1', name:'Ramesh Kumar',  age:'58 M', time:'10:00', state:'COMPLETED', cc:'Follow-up · BP review' },
  { id:'p2', name:'Suman Devi',    age:'42 F', time:'10:30', state:'IN_CONSULT', cc:'Knee pain × 6 months', active:true },
  { id:'p3', name:'Anil Patel',    age:'34 M', time:'10:45', state:'READY',     cc:'Fever × 4 days' },
  { id:'p4', name:'Lalita Khan',   age:'67 F', time:'11:00', state:'READY',     cc:'Chest discomfort' },
  { id:'p5', name:'Vikash Sharma', age:'29 M', time:'11:15', state:'SUBMITTED', cc:'Generalized fatigue' },
  { id:'p6', name:'Meera Joshi',   age:'51 F', time:'11:30', state:'IN_PROGRESS', cc:'Diabetes follow-up' },
  { id:'p7', name:'Karan Singh',   age:'45 M', time:'11:45', state:'DRAFT',     cc:'—' },
]) : [
  { id:'p1', name:'Ramesh Kumar',  age:'58 M', time:'10:00', state:'COMPLETED', cc:'Follow-up · BP review' },
  { id:'p2', name:'Suman Devi',    age:'42 F', time:'10:30', state:'IN_CONSULT', cc:'Knee pain × 6 months', active:true },
  { id:'p3', name:'Anil Patel',    age:'34 M', time:'10:45', state:'READY',     cc:'Fever × 4 days' },
  { id:'p4', name:'Lalita Khan',   age:'67 F', time:'11:00', state:'READY',     cc:'Chest discomfort' },
  { id:'p5', name:'Vikash Sharma', age:'29 M', time:'11:15', state:'SUBMITTED', cc:'Generalized fatigue' },
  { id:'p6', name:'Meera Joshi',   age:'51 F', time:'11:30', state:'IN_PROGRESS', cc:'Diabetes follow-up' },
  { id:'p7', name:'Karan Singh',   age:'45 M', time:'11:45', state:'DRAFT',     cc:'—' },
]);

const STATE_STYLE = {
  DRAFT:       { bg:T.subtle,        fg:T.tText,         label:'Not started' },
  IN_PROGRESS: { bg:T.aiBg,          fg:T.aiText,        label:'In progress' },
  SUBMITTED:   { bg:T.infoBg,        fg:T.info,          label:'Submitted' },
  READY:       { bg:T.verifiedBg,    fg:T.verifiedText,  label:'Ready', tick:true },
  IN_CONSULT:  { bg:T.primary100,    fg:T.primary700,    label:'In consult', pulse:true },
  PRESCRIBED:  { bg:T.verifiedChip,  fg:T.verifiedText,  label:'Prescribed' },
  COMPLETED:   { bg:T.subtle,        fg:T.tText,         label:'Completed' },
  ABANDONED:   { bg:T.subtle,        fg:T.tText,         label:'Abandoned' },
  EXPIRED:     { bg:T.subtle,        fg:T.tText,         label:'Expired' },
};

function StateBadge({ state }) {
  const s = STATE_STYLE[state] || STATE_STYLE.DRAFT;
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:24, padding:'0 9px', borderRadius:999,
      background:s.bg, color:s.fg, font:`600 11px/1 ${T.font}`, whiteSpace:'nowrap',
    }}>
      {s.pulse && <span style={{ width:6, height:6, borderRadius:'50%', background:s.fg, animation:'mc-pulse-dot 1.2s infinite' }}/>}
      {s.tick && <span>✓</span>}
      {s.label}
    </span>
  );
}

function QueueRail({ onPick, activeId }) {
  return (
    <aside style={{
      width: 320, flex:'none', background:T.surface,
      borderRight:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100%',
    }}>
      <div style={{ padding:'18px 18px 14px', borderBottom:`1px solid ${T.borderSubtle}` }}>
        <div style={{ font:`600 18px/1.2 ${T.font}`, color:T.pText }}>Today's queue</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:4 }}>
          Mon, 11 May · 7 patients · 1 in consult
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:12, height:36, padding:'0 10px', background:T.sunken, borderRadius:8, color:T.tText }}>
          {Icon.search(16)}
          <input placeholder="Search by name or MRN" style={{ flex:1, border:'none', background:'transparent', outline:'none', font:`400 14px ${T.font}`, color:T.pText }}/>
        </div>
      </div>
      <div style={{ flex:1, overflow:'auto', padding:'6px 8px' }}>
        {QUEUE.map(p => (
          <button key={p.id} onClick={() => onPick(p.id)} style={{
            display:'block', width:'100%', textAlign:'left',
            padding:'10px 12px', marginBottom:2, borderRadius:10,
            background: p.id === activeId ? T.primary50 : 'transparent',
            border: p.id === activeId ? `1px solid ${T.primary100}` : '1px solid transparent',
            cursor:'pointer', font: T.font,
          }}>
            <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
              <span style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{p.time}</span>
              <span style={{ font:`500 15px/1.2 ${T.font}`, color:T.pText }}>{p.name}</span>
              <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginLeft:'auto' }}>{p.age}</span>
            </div>
            <div style={{ font:`400 13px/1.3 ${T.font}`, color:T.sText, margin:'4px 0 6px' }}>{p.cc}</div>
            <StateBadge state={p.state}/>
          </button>
        ))}
      </div>
    </aside>
  );
}

// ─────────────────────────────────────────────────────────────
// Top bar
// ─────────────────────────────────────────────────────────────
function TopBar({ phase, onPhase }) {
  const phases = [
    { id:'review', label:'1 · Pre-consult review' },
    { id:'record', label:'2 · Record consult' },
    { id:'draft',  label:'3 · AI draft Rx' },
    { id:'signed', label:'4 · Signed' },
  ];
  return (
    <header style={{
      height:60, background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
      display:'flex', alignItems:'center', padding:'0 20px', gap:16,
    }}>
      <div style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
        <div style={{ width:28, height:28, borderRadius:7, background:T.primary600, display:'flex', alignItems:'center', justifyContent:'center' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M4 12h16"/></svg>
        </div>
        <span style={{ font:`700 18px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Healther<span style={{ color:T.primary600 }}>OPD</span></span>
        <span style={{ font:`400 14px/1 ${T.font}`, color:T.tText, marginLeft:8 }}>· OPD</span>
      </div>
      <div style={{ flex:1, display:'flex', justifyContent:'center', gap:4 }}>
        {phases.map(p => (
          <button key={p.id} onClick={() => onPhase(p.id)} style={{
            height:36, padding:'0 14px', borderRadius:8,
            background: phase === p.id ? T.primary50 : 'transparent',
            color: phase === p.id ? T.primary700 : T.sText,
            border: 'none', font:`500 14px/1 ${T.font}`, cursor:'pointer',
          }}>{p.label}</button>
        ))}
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:14 }}>
        <button style={{ width:36, height:36, borderRadius:8, border:'none', background:'transparent', color:T.sText, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
          {Icon.bell(20)}
        </button>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ width:32, height:32, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 13px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>AS</div>
          <div>
            <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText }}>Dr. Arvind Sharma</div>
            <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:2 }}>General Medicine OPD</div>
          </div>
        </div>
      </div>
    </header>
  );
}

// ─────────────────────────────────────────────────────────────
// Patient context strip
// ─────────────────────────────────────────────────────────────
function PatientStrip() {
  const pick = (window.OPDBridge && window.OPDBridge.pick) ? window.OPDBridge.pick.bind(window.OPDBridge) : null;
  const live = pick ? pick('encounter.patient.displayName', null) : null;
  const enc = pick ? pick('encounter.encounter', null) : null;
  const name = (live && live !== 'Patient') ? live : 'Suman Devi';
  const ageSex = pick ? `${pick('encounter.patient.age', 42) || ''}${pick('encounter.patient.sex', 'F') ? ' ' + pick('encounter.patient.sex', 'F') : ''}` : '42 F';
  const initials = pick ? (pick('encounter.patient.initials', null) || (name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase())) : 'SD';
  const mrn = (enc && enc.mrn) || 'UH-2026-04-2103';
  return (
    <div style={{
      background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
      padding:'16px 24px', display:'flex', gap:18, alignItems:'center',
    }}>
      <div style={{ width:48, height:48, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 17px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>{initials}</div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`700 22px/1.1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>{name}</div>
        <div style={{ font:`400 13px/1.3 ${T.font}`, color:T.sText, marginTop:4, fontVariantNumeric:'tabular-nums' }}>
          {ageSex.trim() || '—'} · MRN {mrn}
        </div>
      </div>
      <div style={{ display:'flex', gap:8 }}>
        <span style={{ display:'inline-flex', alignItems:'center', gap:6, height:28, padding:'0 10px', borderRadius:999, background:T.subtle, color:T.sText, font:`500 12px/1 ${T.font}` }}>NKA allergies</span>
        <span style={{ display:'inline-flex', alignItems:'center', gap:6, height:28, padding:'0 10px', borderRadius:999, background:T.verifiedChip, color:T.verifiedText, font:`600 12px/1 ${T.font}` }}>✓ Intake complete</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Generic blocks
// ─────────────────────────────────────────────────────────────
function Section({ title, action, children, style }) {
  return (
    <div style={{ background:T.surface, borderRadius:14, border:`1px solid ${T.borderSubtle}`, padding:'18px 20px', ...style }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
        <div style={{ font:`600 15px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>{title}</div>
        {action}
      </div>
      {children}
    </div>
  );
}

function Pill({ tone='neutral', children, style }) {
  const tones = {
    neutral:  { bg:T.subtle,        fg:T.sText },
    primary:  { bg:T.primary100,    fg:T.primary700 },
    ai:       { bg:T.aiChip,        fg:T.aiText },
    verified: { bg:T.verifiedChip,  fg:T.verifiedText },
    critical: { bg:T.criticalBg,    fg:T.criticalText },
  };
  const t = tones[tone];
  return <span style={{
    display:'inline-flex', alignItems:'center', gap:6,
    height:26, padding:'0 10px', borderRadius:999,
    background:t.bg, color:t.fg, font:`600 12px/1 ${T.font}`, whiteSpace:'nowrap', ...style,
  }}>{children}</span>;
}

function Btn({ variant='primary', icon, children, onClick, style, disabled }) {
  const v = {
    primary:   { background:T.primary600, color:'#fff', border:'1px solid transparent' },
    secondary: { background:'transparent', color:T.pText, border:`1px solid ${T.borderDefault}` },
    tertiary:  { background:'transparent', color:T.primary600, border:'1px solid transparent' },
    success:   { background:T.verifiedBorder, color:'#fff', border:'1px solid transparent' },
  }[variant];
  return (
    <button onClick={disabled ? undefined : onClick} style={{
      display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
      height:42, padding: variant==='tertiary' ? '0 10px' : '0 18px', borderRadius:10,
      font:`600 14px/1 ${T.font}`, cursor: disabled?'not-allowed':'pointer', opacity: disabled?0.45:1,
      ...v, ...style,
    }}>
      {icon} {children}
    </button>
  );
}

Object.assign(window, { T, Icon, QUEUE, STATE_STYLE, StateBadge, QueueRail, TopBar, PatientStrip, Section, Pill, Btn });
