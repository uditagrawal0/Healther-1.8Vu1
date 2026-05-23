// Doctor's OPD Queue — Dr. Arvind Sharma · General Medicine
// 1440×900 desktop. Calm-clinical at-a-glance triage.

const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary500:'#1689AE',
  primary600:'#0F6D8C', primary700:'#0A5570',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiChip:'#FCEBC8', aiText:'#8B5A0B',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedChip:'#CBE8D7', verifiedText:'#0E5E3A',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  warning:'#C9810F', warningBg:'#FFF4E0',
  font:'"Inter","Noto Sans Devanagari",-apple-system,system-ui,sans-serif',
  fontNum:'"Inter",ui-monospace,monospace',
};

// ── Lucide-style icons (1.5px stroke, current-color) ─────────────────
const Ic = {
  list:    (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.3" fill="currentColor" stroke="none"/></svg>,
  users:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  clock:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12,7 12,12 15.5,14"/></svg>,
  cog:     (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6 1.65 1.65 0 0 0 10 3.09V3a2 2 0 0 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09A1.65 1.65 0 0 0 19.4 15z"/></svg>,
  search:  (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  plus:    (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  check:   (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  arrow:   (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>,
  external:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>,
  send:    (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  bell:    (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  bulb:    (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.5.4.9 1 1 1.6V18h6v-1.7c.1-.6.5-1.2 1-1.6A7 7 0 0 0 12 2z"/></svg>,
};

// ── Patient data (specific to the brief) ─────────────────────────────
const PATIENTS = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('queue.rows', [
  { id:'p1', time:'09:00', name:'Rajesh Iyer',     age:67, sex:'M', intake:'ready',       state:'COMPLETED',
    preview:['HTN follow-up · 5 years', 'BP 138/86 home avg', 'Telmisartan 40mg OD'] },
  { id:'p2', time:'09:30', name:'Priya Joshi',     age:34, sex:'F', intake:'ready',       state:'COMPLETED',
    preview:['Headache · 3 weeks', 'No aura, no fever'] },
  { id:'p3', time:'10:00', name:'Mohammed Iqbal',  age:52, sex:'M', intake:'ready',       state:'IN_CONSULT',
    preview:['Chest tightness on exertion', 'Smoker · 20 yrs', 'Father MI at 58'] },
  { id:'p4', time:'10:30', name:'Suman Devi',      age:42, sex:'F', intake:'ready',       state:'READY',  highlight:true,
    preview:['Knee pain · 6 months', 'Family hx of diabetes', 'BMI 27.5'] },
  { id:'p5', time:'11:00', name:'Kavita Singh',    age:38, sex:'F', intake:'in_progress', state:'IN_PROGRESS',
    preview:['Started 18 min ago · 2 of 5 steps'] },
  { id:'p6', time:'11:30', name:'Anil Verma',      age:55, sex:'M', intake:'ready',       state:'READY',
    preview:['Acid reflux · worsening', 'No red flags'] },
  { id:'p7', time:'12:00', name:'Fatima Begum',    age:74, sex:'F', intake:'not_started', state:'DRAFT' },
  { id:'p8', time:'12:30', name:'Sunita Patel',    age:29, sex:'F', intake:'not_started', state:'DRAFT' },
]) : [
  { id:'p1', time:'09:00', name:'Rajesh Iyer',     age:67, sex:'M', intake:'ready',       state:'COMPLETED',
    preview:['HTN follow-up · 5 years', 'BP 138/86 home avg', 'Telmisartan 40mg OD'] },
  { id:'p2', time:'09:30', name:'Priya Joshi',     age:34, sex:'F', intake:'ready',       state:'COMPLETED',
    preview:['Headache · 3 weeks', 'No aura, no fever'] },
  { id:'p3', time:'10:00', name:'Mohammed Iqbal',  age:52, sex:'M', intake:'ready',       state:'IN_CONSULT',
    preview:['Chest tightness on exertion', 'Smoker · 20 yrs', 'Father MI at 58'] },
  { id:'p4', time:'10:30', name:'Suman Devi',      age:42, sex:'F', intake:'ready',       state:'READY',  highlight:true,
    preview:['Knee pain · 6 months', 'Family hx of diabetes', 'BMI 27.5'] },
  { id:'p5', time:'11:00', name:'Kavita Singh',    age:38, sex:'F', intake:'in_progress', state:'IN_PROGRESS',
    preview:['Started 18 min ago · 2 of 5 steps'] },
  { id:'p6', time:'11:30', name:'Anil Verma',      age:55, sex:'M', intake:'ready',       state:'READY',
    preview:['Acid reflux · worsening', 'No red flags'] },
  { id:'p7', time:'12:00', name:'Fatima Begum',    age:74, sex:'F', intake:'not_started', state:'DRAFT' },
  { id:'p8', time:'12:30', name:'Sunita Patel',    age:29, sex:'F', intake:'not_started', state:'DRAFT' },
]);

const STATE = {
  COMPLETED:   { bg:T.verifiedChip, fg:T.verifiedText, label:'COMPLETED', tick:true },
  IN_CONSULT:  { bg:T.primary100,   fg:T.primary700,   label:'IN CONSULT', pulse:true },
  READY:       { bg:T.verifiedBg,   fg:T.verifiedText, label:'READY' },
  IN_PROGRESS: { bg:T.aiBg,         fg:T.aiText,       label:'IN PROGRESS' },
  DRAFT:       { bg:T.subtle,       fg:T.tText,        label:'DRAFT' },
};

// ─────────────────────────────────────────────────────────────────────
// Reusable atoms
// ─────────────────────────────────────────────────────────────────────

function StateBadge({ state }) {
  const s = STATE[state];
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:26, padding:'0 10px', borderRadius:999,
      background:s.bg, color:s.fg,
      font:`600 11px/1 ${T.font}`, letterSpacing:'0.04em', whiteSpace:'nowrap',
    }}>
      {s.pulse && <span style={{ width:7, height:7, borderRadius:'50%', background:s.fg, animation:'mc-pulse-dot 1.2s infinite' }}/>}
      {s.tick && <span style={{ display:'inline-flex' }}>{Ic.check(12)}</span>}
      {s.label}
    </span>
  );
}

function IntakeDot({ kind }) {
  const map = {
    ready:        { dot:T.verifiedBorder, fg:T.verifiedText, label:'Ready', tick:true },
    in_progress:  { dot:T.aiBorder,       fg:T.warning,      label:'In progress' },
    not_started:  { dot:T.borderDefault,  fg:T.tText,        label:'Not started' },
  }[kind];
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:8, font:`600 13px/1 ${T.font}`, color:map.fg }}>
      <span style={{ width:8, height:8, borderRadius:'50%', background:map.dot }}/>
      {map.label}
      {map.tick && <span style={{ display:'inline-flex', color:map.fg }}>{Ic.check(13)}</span>}
    </span>
  );
}

function Avatar({ name, size=36, tone='primary' }) {
  const initials = name.split(' ').map(p => p[0]).join('').slice(0,2).toUpperCase();
  const tones = {
    primary:  { bg:T.primary100, fg:T.primary700 },
    neutral:  { bg:T.subtle,     fg:T.sText },
  };
  const c = tones[tone];
  return (
    <div style={{
      width:size, height:size, borderRadius:'50%', flex:'none',
      background:c.bg, color:c.fg,
      font:`600 ${Math.round(size*0.36)}px/1 ${T.font}`,
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>{initials}</div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Sidebar
// ─────────────────────────────────────────────────────────────────────

function Sidebar() {
  const items = [
    { icon:Ic.list(),  label:'OPD queue', active:true, count:8 },
    { icon:Ic.users(), label:'Patients' },
    { icon:Ic.clock(), label:'History' },
    { icon:Ic.cog(),   label:'Settings' },
  ];
  return (
    <aside style={{
      width:240, flex:'none', background:T.surface,
      borderRight:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100vh', position:'sticky', top:0,
    }}>
      {/* Logo */}
      <div style={{ padding:'22px 20px 18px', display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:32, height:32, borderRadius:8, background:T.primary600, display:'flex', alignItems:'center', justifyContent:'center' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M4 12h16"/></svg>
        </div>
        <div>
          <div style={{ font:`700 17px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Healther<span style={{ color:T.primary600 }}>OPD</span></div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>Uttara Hospital · OPD</div>
        </div>
      </div>

      {/* Doctor */}
      <div style={{ margin:'4px 14px 14px', padding:'14px 14px', background:T.bgSubtle, border:`1px solid ${T.borderSubtle}`, borderRadius:10, display:'flex', alignItems:'center', gap:10 }}>
        <Avatar name="Arvind Sharma" size={38}/>
        <div style={{ minWidth:0 }}>
          <div style={{ font:`600 14px/1.2 ${T.font}`, color:T.pText }}>Dr. Arvind Sharma</div>
          <div style={{ font:`400 11.5px/1.3 ${T.font}`, color:T.tText, marginTop:3 }}>General Medicine OPD</div>
        </div>
      </div>

      {/* Date */}
      <div style={{ padding:'0 20px 14px' }}>
        <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.08em', textTransform:'uppercase' }}>Today</div>
        <div style={{ font:`600 14px/1.2 ${T.font}`, color:T.pText, marginTop:6, fontVariantNumeric:'tabular-nums' }}>Wed, 22 Apr 2026</div>
      </div>

      <div style={{ height:1, background:T.borderSubtle, margin:'0 16px' }}/>

      {/* Nav */}
      <nav style={{ flex:1, padding:'14px 12px', display:'flex', flexDirection:'column', gap:2 }}>
        {items.map(it => (
          <div key={it.label} style={{
            display:'flex', alignItems:'center', gap:12, padding:'10px 12px',
            borderRadius:8, cursor:'pointer',
            background: it.active ? T.primary50 : 'transparent',
            color: it.active ? T.primary700 : T.sText,
            font:`${it.active?600:500} 14px/1 ${T.font}`,
          }}>
            <span style={{ color: it.active ? T.primary600 : T.tText, display:'inline-flex' }}>{it.icon}</span>
            <span style={{ flex:1 }}>{it.label}</span>
            {it.count && <span style={{
              minWidth:22, padding:'3px 7px', borderRadius:999,
              background: it.active ? T.primary100 : T.subtle,
              color: it.active ? T.primary700 : T.tText,
              font:`600 11px/1 ${T.font}`, textAlign:'center',
            }}>{it.count}</span>}
          </div>
        ))}
      </nav>

      {/* Shift info */}
      <div style={{ padding:'16px 20px', borderTop:`1px solid ${T.borderSubtle}` }}>
        <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.08em', textTransform:'uppercase' }}>This shift</div>
        <div style={{ display:'flex', alignItems:'baseline', gap:8, marginTop:8 }}>
          <span style={{ font:`700 22px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>08</span>
          <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>patients today</span>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:6, font:`500 12px/1 ${T.font}`, color:T.sText }}>
          <span style={{ width:6, height:6, borderRadius:'50%', background:T.primary600 }}/>
          5 remaining
        </div>
        <div style={{ marginTop:10, height:4, background:T.subtle, borderRadius:2, overflow:'hidden' }}>
          <div style={{ width:'37.5%', height:'100%', background:T.primary600 }}/>
        </div>
      </div>
    </aside>
  );
}

// ─────────────────────────────────────────────────────────────────────
// KPI strip + toolbar
// ─────────────────────────────────────────────────────────────────────

function KpiTile({ value, label, fg, accent, icon, pulse, dim }) {
  return (
    <div style={{
      flex:1, padding:'16px 18px',
      background:T.surface,
      border:`1px solid ${T.borderSubtle}`,
      borderRadius:12,
      display:'flex', alignItems:'center', gap:14,
      borderLeft: accent ? `3px solid ${accent}` : `1px solid ${T.borderSubtle}`,
    }}>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
          <span style={{ font:`700 28px/1 ${T.font}`, color: dim ? T.tText : (fg || T.pText), fontVariantNumeric:'tabular-nums', letterSpacing:'-0.01em' }}>{value}</span>
          {icon && <span style={{ color:fg, display:'inline-flex' }}>{icon}</span>}
          {pulse && <span style={{ width:8, height:8, borderRadius:'50%', background:fg, animation:'mc-pulse-dot 1.2s infinite' }}/>}
        </div>
        <div style={{ font:`500 12.5px/1.2 ${T.font}`, color: dim ? T.tText : T.sText, marginTop:8 }}>{label}</div>
      </div>
    </div>
  );
}

function TopBar() {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:12, padding:'18px 28px 0',
    }}>
      <div style={{ flex:1, display:'flex', gap:12 }}>
        <KpiTile value="8" label="patients today" />
        <KpiTile value="5" fg={T.verifiedText} accent={T.verifiedBorder} icon={Ic.check(16)} label="intakes ready" />
        <KpiTile value="1" fg={T.warning} accent={T.aiBorder} pulse label="intake in progress" />
        <KpiTile value="2" dim accent={T.borderDefault} label="not started yet" />
      </div>
    </div>
  );
}

function Toolbar() {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:14, padding:'18px 28px 8px',
    }}>
      <div>
        <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.015em' }}>Today's queue</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:6 }}>Ordered by appointment time · click any row to open the encounter</div>
      </div>
      <span style={{ flex:1 }}/>
      <div style={{
        display:'flex', alignItems:'center', gap:8, height:40, padding:'0 14px',
        background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
        width:260, color:T.tText,
      }}>
        {Ic.search(16)}
        <input placeholder="Search patient or MRN" style={{
          flex:1, border:'none', background:'transparent', outline:'none',
          font:`400 13px ${T.font}`, color:T.pText,
        }}/>
      </div>
      <button onClick={() => window.dispatchEvent(new CustomEvent('opd:walkin-open'))} style={{
        display:'inline-flex', alignItems:'center', gap:8,
        height:40, padding:'0 16px', borderRadius:10,
        background:T.primary600, color:'#fff', border:'none', cursor:'pointer',
        font:`600 14px/1 ${T.font}`,
      }}>{Ic.plus(16)} Walk-in patient</button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Walk-in dialog — listens for `opd:walkin-open`, POSTs to /appointments,
// then navigates the doctor to the freshly-created consult.
// ─────────────────────────────────────────────────────────────────────

function WalkInDialog() {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr]   = React.useState('');
  const [name, setName] = React.useState('');
  const [age, setAge]   = React.useState('');
  const [sex, setSex]   = React.useState('');
  const [phone, setPhone] = React.useState('+91 ');

  // Pick doctor from the bridge if it exposes one for this encounter; fall
  // back to the canonical demo doctor so the form is always submittable.
  const bridgeDoctor = (() => {
    try {
      const b = window.OPDBridge;
      if (b && b.encounter && b.encounter.patient && b.encounter.patient.doctor) {
        return b.encounter.patient.doctor;
      }
    } catch (_) {}
    return 'Dr. Arvind Sharma';
  })();
  const [doctor, setDoctor] = React.useState(bridgeDoctor);

  React.useEffect(() => {
    const onOpen = () => { setOpen(true); setErr(''); };
    window.addEventListener('opd:walkin-open', onOpen);
    return () => window.removeEventListener('opd:walkin-open', onOpen);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) { setErr('Patient name is required'); return; }
    setBusy(true); setErr('');
    const appointmentIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const body = {
      name: name.trim(),
      age: age || undefined,
      sex: sex || undefined,
      phone: phone || undefined,
      appointment_iso: appointmentIso,
      doctor_id: 'sharma',
      doctor_name: doctor || 'Dr. Arvind Sharma',
      department: 'General Medicine',
    };
    try {
      const r = await fetch('/api/v1/opd/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data && data.error ? data.error : ('HTTP ' + r.status));
      const eid = data && data.encounter && data.encounter.id;
      if (!eid) throw new Error('No encounter id in response');
      window.location.href = '/healther/opd/doctor/consult/' + encodeURIComponent(eid);
    } catch (ex) {
      setErr('Failed: ' + (ex.message || 'unknown'));
      setBusy(false);
    }
  }

  const backdrop = {
    position:'fixed', inset:0, background:'rgba(15,31,44,0.45)',
    display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000,
  };
  const panel = {
    width:420, maxWidth:'calc(100vw - 32px)',
    background:T.surface, borderRadius:14, boxShadow:'0 20px 50px rgba(15,31,44,0.25)',
    padding:'22px 22px 18px', fontFamily:T.font, color:T.pText,
  };
  const label = { display:'block', font:`600 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase', marginBottom:5 };
  const inp = {
    width:'100%', boxSizing:'border-box', height:38, padding:'0 11px',
    border:`1px solid ${T.borderDefault}`, borderRadius:8,
    font:`400 14px ${T.font}`, color:T.pText, outline:'none', background:T.surface,
  };

  return (
    <div style={backdrop} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <form onSubmit={submit} style={panel} data-walkin-dialog="1">
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
          <div>
            <div style={{ font:`700 17px/1 ${T.font}`, letterSpacing:'-0.01em' }}>Walk-in patient</div>
            <div style={{ font:`400 12.5px/1.4 ${T.font}`, color:T.tText, marginTop:4 }}>
              Appointment time is set to "now + 5 min" automatically.
            </div>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" style={{
            width:32, height:32, borderRadius:8, border:`1px solid ${T.borderSubtle}`,
            background:T.surface, color:T.sText, cursor:'pointer', fontSize:18, lineHeight:1,
          }}>×</button>
        </div>

        <div style={{ marginBottom:10 }}>
          <label style={label}>Patient name</label>
          <input style={inp} value={name} onChange={(e) => setName(e.target.value)} autoFocus required placeholder="e.g., Anil Patel"/>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:10 }}>
          <div>
            <label style={label}>Age</label>
            <input style={inp} value={age} onChange={(e) => setAge(e.target.value)} placeholder="42" inputMode="numeric"/>
          </div>
          <div>
            <label style={label}>Sex</label>
            <input style={inp} value={sex} onChange={(e) => setSex(e.target.value)} placeholder="M / F"/>
          </div>
        </div>
        <div style={{ marginBottom:10 }}>
          <label style={label}>Phone</label>
          <input style={inp} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98XXX XXXXX"/>
        </div>
        <div style={{ marginBottom:14 }}>
          <label style={label}>Doctor</label>
          <input style={inp} value={doctor} onChange={(e) => setDoctor(e.target.value)}/>
        </div>

        {err && (
          <div style={{ marginBottom:12, padding:'8px 10px', background:'#FDECEA', color:'#7A1E18', borderRadius:6, font:`500 12.5px/1.4 ${T.font}` }}>
            {err}
          </div>
        )}

        <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} style={{
            height:38, padding:'0 14px', borderRadius:8, cursor: busy ? 'not-allowed' : 'pointer',
            background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
            font:`600 13px/1 ${T.font}`,
          }}>Cancel</button>
          <button type="submit" disabled={busy} style={{
            height:38, padding:'0 16px', borderRadius:8, cursor: busy ? 'not-allowed' : 'pointer',
            background: busy ? T.disabled : T.primary600, color:'#fff', border:'none',
            font:`600 13px/1 ${T.font}`,
          }}>{busy ? 'Creating…' : 'Create + open consult'}</button>
        </div>
      </form>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Queue table
// ─────────────────────────────────────────────────────────────────────

function PreviewChips({ items, muted }) {
  if (!items || !items.length) return (
    <span style={{ font:`400 12.5px/1.4 ${T.font}`, color:T.tText, fontStyle:'italic' }}>
      No intake yet
    </span>
  );
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:6, alignItems:'center' }}>
      {items.map((t, i) => (
        <span key={i} style={{
          display:'inline-flex', alignItems:'center', height:22, padding:'0 9px',
          borderRadius:999, background: muted ? T.subtle : T.bgSubtle,
          border:`1px solid ${T.borderSubtle}`,
          font:`500 12px/1 ${T.font}`, color:T.sText, whiteSpace:'nowrap',
        }}>{t}</span>
      ))}
    </div>
  );
}

function ActionCell({ p }) {
  const base = {
    height:36, padding:'0 14px', borderRadius:8, cursor:'pointer',
    font:`600 13px/1 ${T.font}`, display:'inline-flex', alignItems:'center', gap:6,
    border:'1px solid transparent',
  };
  const primaryBig = {
    height:44, padding:'0 18px', borderRadius:10, cursor:'pointer',
    background:T.primary600, color:'#fff', border:'none',
    font:`600 14px/1 ${T.font}`, display:'inline-flex', alignItems:'center', gap:8,
    boxShadow:'0 1px 2px rgba(15,31,44,0.06)',
  };
  const secondary = { ...base, background:T.surface, color:T.pText, borderColor:T.borderDefault };
  const link      = { ...base, background:'transparent', color:T.primary600, padding:'0 8px' };

  if (p.state === 'COMPLETED') {
    return <button style={link}>View summary {Ic.arrow(12)}</button>;
  }
  if (p.state === 'IN_CONSULT') {
    return <button style={{ ...base, background:T.primary50, color:T.primary700, borderColor:T.primary100 }}>
      Continue consult {Ic.arrow(12)}
    </button>;
  }
  if (p.state === 'READY') {
    if (p.highlight) {
      return <button style={primaryBig}>Start consult {Ic.arrow(14)}</button>;
    }
    return <button style={{ ...base, background:T.primary600, color:'#fff' }}>Start consult {Ic.arrow(12)}</button>;
  }
  if (p.state === 'IN_PROGRESS') {
    return <button style={secondary}>{Ic.send(13)} Resend reminder</button>;
  }
  if (p.state === 'DRAFT') {
    return (
      <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-start', gap:4 }}>
        <button style={secondary}>{Ic.send(13)} Resend link</button>
        {p.id === 'p7' && (
          <button style={{ ...link, height:'auto', padding:0, font:`500 11.5px/1.4 ${T.font}`, color:T.primary600 }}>
            Send tablet at reception →
          </button>
        )}
      </div>
    );
  }
  return null;
}

function QueueRow({ p }) {
  const rowBg = p.highlight ? T.primary50 : T.surface;
  const done = p.state === 'COMPLETED';
  return (
    <tr data-encounter-id={p.id} data-row-id={p.id} style={{
      background: rowBg,
      cursor:'pointer',
      transition:'background 120ms ease',
    }} onClick={() => { if (p.id) window.location.href = `/healther/opd/doctor/consult/${encodeURIComponent(p.id)}`; }}>
      {/* Time */}
      <td style={cell({ width:96 })}>
        <div style={{ font:`700 16px/1 ${T.font}`, color:done ? T.tText : T.pText, fontVariantNumeric:'tabular-nums', letterSpacing:'-0.01em' }}>
          {p.time}
        </div>
      </td>

      {/* Patient */}
      <td style={cell({ width:220 })}>
        <div style={{ display:'flex', gap:12, alignItems:'center' }}>
          <Avatar name={p.name} size={38} tone={done ? 'neutral' : 'primary'}/>
          <div>
            <div style={{ font:`600 15px/1.2 ${T.font}`, color:done ? T.sText : T.pText }}>{p.name}</div>
            <div style={{ font:`400 12.5px/1 ${T.font}`, color:T.tText, marginTop:5, fontVariantNumeric:'tabular-nums' }}>
              {p.age} · {p.sex}
            </div>
          </div>
        </div>
      </td>

      {/* Intake */}
      <td style={cell()}>
        <div style={{ display:'flex', flexDirection:'column', gap:8, alignItems:'flex-start' }}>
          <IntakeDot kind={p.intake}/>
          {p.intake === 'ready' && <PreviewChips items={p.preview}/>}
          {p.intake === 'in_progress' && (
            <span style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText }}>
              {p.preview && p.preview[0]}
            </span>
          )}
        </div>
      </td>

      {/* State */}
      <td style={cell({ width:140 })}>
        <StateBadge state={p.state}/>
      </td>

      {/* Action */}
      <td style={cell({ width:200, textAlign:'right', paddingRight:24 })}>
        <div style={{ display:'flex', justifyContent:'flex-end' }}>
          <ActionCell p={p}/>
        </div>
      </td>
    </tr>
  );
}

const cell = (extra={}) => ({
  padding:'12px 18px',
  borderBottom:`1px solid ${T.borderSubtle}`,
  verticalAlign:'middle',
  height:80,
  ...extra,
});

function QueueTable() {
  const heads = ['Time', 'Patient', 'Intake', 'Status', ''];
  return (
    <div style={{
      margin:'0 28px',
      background:T.surface,
      border:`1px solid ${T.borderSubtle}`,
      borderRadius:14,
      overflow:'hidden',
      boxShadow:'0 1px 2px rgba(15,31,44,0.04)',
    }}>
      <table style={{ width:'100%', borderCollapse:'separate', borderSpacing:0, tableLayout:'auto' }}>
        <thead>
          <tr>
            {heads.map((h,i) => (
              <th key={i} style={{
                textAlign: i === heads.length-1 ? 'right' : 'left',
                padding:'12px 18px',
                paddingRight: i === heads.length-1 ? 24 : 18,
                background:T.surface,
                borderBottom:`1px solid ${T.borderSubtle}`,
                font:`600 11px/1 ${T.font}`, color:T.tText,
                letterSpacing:'0.08em', textTransform:'uppercase',
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PATIENTS.map(p => <QueueRow key={p.id} p={p}/>)}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Right sidebar — "Currently in consult"
// ─────────────────────────────────────────────────────────────────────

function CurrentlyInConsult() {
  const p = PATIENTS.find(x => x.state === 'IN_CONSULT');
  return (
    <aside style={{
      width:320, flex:'none',
      borderLeft:`1px solid ${T.borderSubtle}`,
      background:T.surface,
      display:'flex', flexDirection:'column',
      height:'100vh', position:'sticky', top:0,
    }}>
      {/* Header */}
      <div style={{ padding:'22px 22px 14px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <span style={{
            width:8, height:8, borderRadius:'50%', background:T.primary600,
            animation:'mc-pulse-dot 1.2s infinite',
          }}/>
          <span style={{ font:`600 11px/1 ${T.font}`, color:T.primary700, letterSpacing:'0.1em', textTransform:'uppercase' }}>
            Currently in consult
          </span>
        </div>
      </div>

      {/* Patient card */}
      <div style={{
        margin:'0 18px',
        padding:'18px',
        background:T.primary50,
        border:`1px solid ${T.primary100}`,
        borderRadius:12,
      }}>
        <div style={{ display:'flex', gap:12, alignItems:'center' }}>
          <div style={{ position:'relative' }}>
            <Avatar name="Mohammed Iqbal" size={48}/>
            <span style={{
              position:'absolute', bottom:-2, right:-2,
              width:14, height:14, borderRadius:'50%', background:T.primary600,
              border:`2px solid ${T.surface}`,
              animation:'mc-pulse-ring 1.6s infinite',
            }}/>
          </div>
          <div style={{ minWidth:0 }}>
            <div style={{ font:`700 16px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Mohammed Iqbal</div>
            <div style={{ font:`400 12.5px/1 ${T.font}`, color:T.tText, marginTop:5, fontVariantNumeric:'tabular-nums' }}>
              52 · M · MRN UH-2026-04-2110
            </div>
          </div>
        </div>

        {/* Time in consult */}
        <div style={{
          marginTop:14, padding:'12px 14px',
          background:T.surface, borderRadius:10,
          display:'flex', alignItems:'baseline', justifyContent:'space-between', gap:10,
        }}>
          <span style={{ font:`500 12px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase' }}>Time in consult</span>
          <span style={{ font:`700 18px/1 ${T.font}`, color:T.primary700, fontVariantNumeric:'tabular-nums' }}>8 min</span>
        </div>

        {/* Recording indicator */}
        <div style={{ marginTop:10, display:'flex', alignItems:'center', gap:8, font:`500 12px/1 ${T.font}`, color:T.sText }}>
          <span style={{ width:8, height:8, borderRadius:'50%', background:'#D93025', animation:'mc-pulse-dot 1.2s infinite' }}/>
          Recording · started 10:02
        </div>
      </div>

      {/* Summary */}
      <div style={{ padding:'18px 22px', flex:1, overflow:'auto' }}>
        <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:10 }}>
          Patient summary
        </div>

        <Section label="Chief complaint">
          <div style={{ font:`500 13.5px/1.5 ${T.font}`, color:T.pText }}>
            Chest tightness on exertion · 3 weeks
          </div>
        </Section>

        <Section label="History">
          <ChipList items={['Smoker · 20 yrs', 'Father MI at 58', 'No known allergies']}/>
        </Section>

        <Section label="Vitals at triage">
          <div style={{
            display:'grid', gridTemplateColumns:'1fr 1fr', gap:8,
            font:`500 13px/1.3 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums',
          }}>
            <Vital k="BP"  v="146 / 92"/>
            <Vital k="HR"  v="84 bpm"/>
            <Vital k="SpO₂" v="97%"/>
            <Vital k="Temp" v="98.4°F"/>
          </div>
        </Section>

        <Section label="Flagged">
          <div style={{
            display:'flex', gap:8, padding:'10px 12px',
            background:'#FDECEA', borderRadius:8,
            font:`500 12.5px/1.4 ${T.font}`, color:'#7A1E18',
          }}>
            <span style={{ flex:'none', marginTop:1 }}>{Ic.bell(14)}</span>
            <span>Cardiac risk · consider ECG before discharge</span>
          </div>
        </Section>
      </div>

      {/* Footer button */}
      <div style={{ padding:'14px 18px', borderTop:`1px solid ${T.borderSubtle}` }}>
        <button style={{
          width:'100%', height:44, borderRadius:10, cursor:'pointer',
          background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
          font:`600 14px/1 ${T.font}`,
          display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
        }}>
          Open in new tab {Ic.external(14)}
        </button>
      </div>
    </aside>
  );
}

function Section({ label, children }) {
  return (
    <div style={{ marginBottom:16 }}>
      <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase', marginBottom:6 }}>{label}</div>
      {children}
    </div>
  );
}

function ChipList({ items }) {
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
      {items.map((t,i) => (
        <span key={i} style={{
          display:'inline-flex', height:24, padding:'0 10px', borderRadius:999,
          alignItems:'center', background:T.subtle, border:`1px solid ${T.borderSubtle}`,
          font:`500 12px/1 ${T.font}`, color:T.sText,
        }}>{t}</span>
      ))}
    </div>
  );
}

function Vital({ k, v }) {
  return (
    <div style={{
      padding:'8px 10px', background:T.subtle, borderRadius:8,
      display:'flex', flexDirection:'column', gap:3,
    }}>
      <span style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase' }}>{k}</span>
      <span style={{ font:`600 14px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{v}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Bottom alerts bar
// ─────────────────────────────────────────────────────────────────────

function AlertsBar() {
  return (
    <div style={{
      margin:'18px 28px 24px',
      padding:'12px 16px',
      background:T.surface,
      border:`1px dashed ${T.borderSubtle}`,
      borderRadius:10,
      display:'flex', alignItems:'center', gap:12,
    }}>
      <span style={{ color:T.tText, display:'inline-flex' }}>{Ic.bulb(16)}</span>
      <span style={{ font:`400 13px/1.4 ${T.font}`, color:T.tText, flex:1 }}>
        <span style={{ color:T.sText, fontWeight:500 }}>2 patients haven't started their intake yet.</span>
        {' '}Reception can hand them a tablet on arrival.
      </span>
      <button style={{
        height:30, padding:'0 12px', borderRadius:8, cursor:'pointer',
        background:'transparent', color:T.primary600, border:`1px solid ${T.borderSubtle}`,
        font:`600 12.5px/1 ${T.font}`,
      }}>Notify reception</button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// App shell
// ─────────────────────────────────────────────────────────────────────

function App() {
  return (
    <div data-screen-label="Doctor · OPD queue" style={{
      display:'flex', minHeight:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar/>
      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <TopBar/>
        <Toolbar/>
        <QueueTable/>
        <AlertsBar/>
      </main>
      <CurrentlyInConsult/>
      <WalkInDialog/>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
