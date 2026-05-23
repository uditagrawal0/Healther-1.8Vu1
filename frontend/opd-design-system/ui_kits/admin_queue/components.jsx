// AdminQueue — UI kit for the admin / front-desk OPD queue (desktop 1440×900).
// Sidebar nav + summary strip + main table + right-side detail drawer.

const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary500:'#1689AE', primary600:'#0F6D8C', primary700:'#0A5570',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiChip:'#FCEBC8', aiText:'#8B5A0B',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedChip:'#CBE8D7', verifiedText:'#0E5E3A',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  criticalBg:'#FDECEA', criticalText:'#7A1E18',
  infoBg:'#E8F1FB', info:'#2D6FBF', warning:'#C9810F', warningBg:'#FFF4E0',
  recording:'#D93025',
  font:'"Inter","Noto Sans Devanagari",-apple-system,system-ui,sans-serif',
};

const Icon = {
  home:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9.5L12 2l9 7.5V22h-6v-7H9v7H3z"/></svg>,
  cal:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  users:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  chart:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/></svg>,
  cog:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  search:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  plus:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  bell:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  msg:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>,
  x:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  more:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/></svg>,
};

const STATE_STYLE = {
  DRAFT:       { bg:T.subtle,        fg:T.tText,        label:'Not started' },
  IN_PROGRESS: { bg:T.aiBg,          fg:T.aiText,       label:'In progress' },
  SUBMITTED:   { bg:T.infoBg,        fg:T.info,         label:'Submitted' },
  READY:       { bg:T.verifiedBg,    fg:T.verifiedText, label:'Ready', tick:true },
  IN_CONSULT:  { bg:T.primary100,    fg:T.primary700,   label:'In consult', pulse:true },
  PRESCRIBED:  { bg:T.verifiedChip,  fg:T.verifiedText, label:'Prescribed' },
  COMPLETED:   { bg:T.subtle,        fg:T.tText,        label:'Completed' },
  ABANDONED:   { bg:T.subtle,        fg:T.tText,        label:'Abandoned' },
  EXPIRED:     { bg:T.subtle,        fg:T.tText,        label:'Expired' },
};

function StateBadge({ state }) {
  const s = STATE_STYLE[state];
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

// ─────────────────────────────────────────────────────────────
const ENCOUNTERS = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('reception.rows', [
  { id:'e1', time:'09:30', name:'Ramesh Kumar',    age:'58 M', mrn:'UH-2026-04-2101', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Follow-up · BP review',           state:'COMPLETED',   intake:100, phone:'…2210' },
  { id:'e2', time:'10:00', name:'Priya Mishra',    age:'31 F', mrn:'UH-2026-04-2102', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Migraine × 2 weeks',              state:'PRESCRIBED',  intake:100, phone:'…6611' },
  { id:'e3', time:'10:30', name:'Suman Devi',      age:'42 F', mrn:'UH-2026-04-2103', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Knee pain × 6 months',            state:'IN_CONSULT',  intake:100, phone:'…9847', active:true },
  { id:'e4', time:'10:45', name:'Anil Patel',      age:'34 M', mrn:'UH-2026-04-2104', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Fever × 4 days · loose stools',   state:'READY',       intake:100, phone:'…7340' },
  { id:'e5', time:'11:00', name:'Lalita Khan',     age:'67 F', mrn:'UH-2026-04-2105', dept:'Cardio',  doctor:'Dr. Kapoor',  cc:'Chest discomfort on exertion',    state:'READY',       intake:90,  phone:'…1212' },
  { id:'e6', time:'11:15', name:'Vikash Sharma',   age:'29 M', mrn:'UH-2026-04-2106', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Generalized fatigue × 1 month',   state:'SUBMITTED',   intake:100, phone:'…5556' },
  { id:'e7', time:'11:30', name:'Meera Joshi',     age:'51 F', mrn:'UH-2026-04-2107', dept:'Endo',    doctor:'Dr. Singh',   cc:'Diabetes follow-up · HbA1c',      state:'IN_PROGRESS', intake:60,  phone:'…8842' },
  { id:'e8', time:'11:45', name:'Karan Singh',     age:'45 M', mrn:'UH-2026-04-2108', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'—',                                state:'DRAFT',       intake:0,   phone:'…3320' },
  { id:'e9', time:'12:00', name:'Sneha Reddy',     age:'27 F', mrn:'UH-2026-04-2109', dept:'Gyn',     doctor:'Dr. Mishra',  cc:'Irregular periods × 3 months',    state:'SUBMITTED',   intake:100, phone:'…7711' },
  { id:'e10',time:'12:15', name:'Rajeev Pandey',   age:'62 M', mrn:'UH-2026-04-2110', dept:'Cardio',  doctor:'Dr. Kapoor',  cc:'Post-cath review',                state:'DRAFT',       intake:0,   phone:'…9923' },
  { id:'e11',time:'12:30', name:'Asha Bhatt',      age:'38 F', mrn:'UH-2026-04-2111', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Acid reflux · weight gain',       state:'ABANDONED',   intake:30,  phone:'…2245' },
  { id:'e12',time:'12:45', name:'Mohit Yadav',     age:'24 M', mrn:'UH-2026-04-2112', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Skin rash bilateral forearms',    state:'READY',       intake:100, phone:'…7798' },
]) : [
  { id:'e1', time:'09:30', name:'Ramesh Kumar',    age:'58 M', mrn:'UH-2026-04-2101', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Follow-up · BP review',           state:'COMPLETED',   intake:100, phone:'…2210' },
  { id:'e2', time:'10:00', name:'Priya Mishra',    age:'31 F', mrn:'UH-2026-04-2102', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Migraine × 2 weeks',              state:'PRESCRIBED',  intake:100, phone:'…6611' },
  { id:'e3', time:'10:30', name:'Suman Devi',      age:'42 F', mrn:'UH-2026-04-2103', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Knee pain × 6 months',            state:'IN_CONSULT',  intake:100, phone:'…9847', active:true },
  { id:'e4', time:'10:45', name:'Anil Patel',      age:'34 M', mrn:'UH-2026-04-2104', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Fever × 4 days · loose stools',   state:'READY',       intake:100, phone:'…7340' },
  { id:'e5', time:'11:00', name:'Lalita Khan',     age:'67 F', mrn:'UH-2026-04-2105', dept:'Cardio',  doctor:'Dr. Kapoor',  cc:'Chest discomfort on exertion',    state:'READY',       intake:90,  phone:'…1212' },
  { id:'e6', time:'11:15', name:'Vikash Sharma',   age:'29 M', mrn:'UH-2026-04-2106', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Generalized fatigue × 1 month',   state:'SUBMITTED',   intake:100, phone:'…5556' },
  { id:'e7', time:'11:30', name:'Meera Joshi',     age:'51 F', mrn:'UH-2026-04-2107', dept:'Endo',    doctor:'Dr. Singh',   cc:'Diabetes follow-up · HbA1c',      state:'IN_PROGRESS', intake:60,  phone:'…8842' },
  { id:'e8', time:'11:45', name:'Karan Singh',     age:'45 M', mrn:'UH-2026-04-2108', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'—',                                state:'DRAFT',       intake:0,   phone:'…3320' },
  { id:'e9', time:'12:00', name:'Sneha Reddy',     age:'27 F', mrn:'UH-2026-04-2109', dept:'Gyn',     doctor:'Dr. Mishra',  cc:'Irregular periods × 3 months',    state:'SUBMITTED',   intake:100, phone:'…7711' },
  { id:'e10',time:'12:15', name:'Rajeev Pandey',   age:'62 M', mrn:'UH-2026-04-2110', dept:'Cardio',  doctor:'Dr. Kapoor',  cc:'Post-cath review',                state:'DRAFT',       intake:0,   phone:'…9923' },
  { id:'e11',time:'12:30', name:'Asha Bhatt',      age:'38 F', mrn:'UH-2026-04-2111', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Acid reflux · weight gain',       state:'ABANDONED',   intake:30,  phone:'…2245' },
  { id:'e12',time:'12:45', name:'Mohit Yadav',     age:'24 M', mrn:'UH-2026-04-2112', dept:'Gen Med', doctor:'Dr. Sharma',  cc:'Skin rash bilateral forearms',    state:'READY',       intake:100, phone:'…7798' },
]);

function Sidebar() {
  const items = [
    { icon:Icon.home(),  label:'Today',     count:38, active:true },
    { icon:Icon.cal(),   label:'Schedule',  count:212 },
    { icon:Icon.users(), label:'Patients' },
    { icon:Icon.chart(), label:'Reports' },
    { icon:Icon.cog(),   label:'Settings' },
  ];
  return (
    <aside style={{
      width:240, flex:'none', background:T.surface,
      borderRight:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100%',
    }}>
      <div style={{ padding:'20px 18px 18px', display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:32, height:32, borderRadius:8, background:T.primary600, display:'flex', alignItems:'center', justifyContent:'center' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M4 12h16"/></svg>
        </div>
        <div>
          <div style={{ font:`700 17px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Healther<span style={{ color:T.primary600 }}>OPD</span></div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>Uttara Hospital · OPD</div>
        </div>
      </div>
      <div style={{ flex:1, padding:'10px 12px' }}>
        {items.map(it => (
          <div key={it.label} style={{
            display:'flex', alignItems:'center', gap:12, padding:'10px 12px',
            borderRadius:8, marginBottom:2, cursor:'pointer',
            background: it.active ? T.primary50 : 'transparent',
            color: it.active ? T.primary700 : T.sText,
            font:`${it.active?600:500} 14px/1 ${T.font}`,
          }}>
            <span style={{ color: it.active ? T.primary600 : T.tText }}>{it.icon}</span>
            <span style={{ flex:1 }}>{it.label}</span>
            {it.count && <span style={{
              minWidth:20, padding:'2px 6px', borderRadius:999,
              background: it.active ? T.primary100 : T.subtle,
              color: it.active ? T.primary700 : T.tText,
              font:`600 11px/1 ${T.font}`, textAlign:'center',
            }}>{it.count}</span>}
          </div>
        ))}
      </div>
      <div style={{ padding:14, borderTop:`1px solid ${T.borderSubtle}`, display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:34, height:34, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 13px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>NK</div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText }}>Neha Kulkarni</div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>Front desk · admin</div>
        </div>
      </div>
    </aside>
  );
}

function Toolbar({ q, setQ, filter, setFilter }) {
  const filters = ['All', 'Awaiting intake', 'Ready', 'In consult', 'Completed'];
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:14, padding:'14px 24px',
      background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
    }}>
      <div>
        <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Today · Mon, 11 May 2026</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:4 }}>OPD operations · 4 doctors · 38 patients scheduled</div>
      </div>
      <span style={{ flex:1 }}/>
      <div style={{ display:'flex', alignItems:'center', gap:0, background:T.subtle, padding:4, borderRadius:10 }}>
        {filters.map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            height:32, padding:'0 12px', border:'none', borderRadius:7,
            background: filter === f ? T.surface : 'transparent',
            color: filter === f ? T.pText : T.sText,
            font:`500 13px/1 ${T.font}`, cursor:'pointer',
            boxShadow: filter === f ? '0 1px 2px rgba(15,31,44,0.06)' : 'none',
          }}>{f}</button>
        ))}
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:8, height:40, padding:'0 12px', background:T.sunken, borderRadius:10, width:260, color:T.tText }}>
        {Icon.search(16)}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search patient or MRN" style={{ flex:1, border:'none', background:'transparent', outline:'none', font:`400 13px ${T.font}`, color:T.pText }}/>
      </div>
      <button style={{
        display:'inline-flex', alignItems:'center', gap:8,
        height:40, padding:'0 16px', borderRadius:10,
        background:T.primary600, color:'#fff', border:'none', cursor:'pointer',
        font:`600 14px/1 ${T.font}`,
      }}>{Icon.plus(16)} Walk-in patient</button>
    </div>
  );
}

function StatsStrip() {
  const stats = [
    { label:'Scheduled',     value:38, fg:T.pText },
    { label:'Intake done',   value:28, fg:T.verifiedText, sub:'74%' },
    { label:'In progress',   value:6,  fg:T.aiText },
    { label:'In consult',    value:1,  fg:T.primary700, pulse:true },
    { label:'Prescribed',    value:14, fg:T.verifiedText },
    { label:'Abandoned',     value:3,  fg:T.tText },
    { label:'Avg wait',      value:'8m', fg:T.pText },
    { label:'Avg consult',   value:'4m 30s', fg:T.pText },
  ];
  return (
    <div style={{
      display:'grid', gridTemplateColumns:'repeat(8, 1fr)', gap:0,
      background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
    }}>
      {stats.map((s, i) => (
        <div key={s.label} style={{
          padding:'14px 18px', borderRight: i < stats.length - 1 ? `1px solid ${T.borderSubtle}` : 'none',
        }}>
          <div style={{ font:`500 12px/1 ${T.font}`, color:T.tText, letterSpacing:'0.02em', textTransform:'uppercase' }}>{s.label}</div>
          <div style={{ marginTop:8, display:'flex', alignItems:'baseline', gap:8 }}>
            {s.pulse && <span style={{ width:8, height:8, borderRadius:'50%', background:s.fg, animation:'mc-pulse-dot 1.2s infinite' }}/>}
            <span style={{ font:`700 24px/1 ${T.font}`, color:s.fg, fontVariantNumeric:'tabular-nums' }}>{s.value}</span>
            {s.sub && <span style={{ font:`500 12px/1 ${T.font}`, color:T.tText }}>{s.sub}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Avatar({ name }) {
  const initials = name.split(' ').map(p => p[0]).join('').slice(0,2);
  return (
    <div style={{
      width:32, height:32, borderRadius:'50%', flex:'none',
      background:T.primary100, color:T.primary700,
      font:`600 12px/1 ${T.font}`,
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>{initials}</div>
  );
}

function IntakeBar({ pct }) {
  const color = pct === 0 ? T.borderDefault : pct < 100 ? T.aiBorder : T.verifiedBorder;
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
      <div style={{ width:60, height:6, background:T.subtle, borderRadius:3, overflow:'hidden' }}>
        <div style={{ width:`${pct}%`, height:'100%', background:color, borderRadius:3 }}/>
      </div>
      <span style={{ font:`500 12px/1 ${T.font}`, color:T.sText, fontVariantNumeric:'tabular-nums', minWidth:36 }}>
        {pct === 0 ? '—' : pct + '%'}
      </span>
    </div>
  );
}

function QueueTable({ rows, activeId, onPick }) {
  return (
    <div style={{ flex:1, overflow:'auto', background:T.canvas }}>
      <table style={{
        width:'100%', borderCollapse:'separate', borderSpacing:0,
        font: T.font, color:T.pText,
      }}>
        <thead>
          <tr>
            {['Time','Patient','Doctor','Chief complaint','Intake','State',''].map((h,i) => (
              <th key={i} style={{
                position:'sticky', top:0, zIndex:1, background:T.surface,
                textAlign:'left', padding:'10px 16px',
                borderBottom:`1px solid ${T.borderSubtle}`,
                font:`600 11px/1 ${T.font}`, color:T.tText,
                letterSpacing:'0.06em', textTransform:'uppercase',
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const isActive = r.id === activeId;
            return (
              <tr key={r.id} onClick={() => onPick(r.id)} style={{
                cursor:'pointer',
                background: isActive ? T.primary50 : (r.active ? T.primary50 : T.surface),
              }}>
                <td style={cell()} valign="middle">
                  <span style={{ font:`600 14px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{r.time}</span>
                </td>
                <td style={cell()} valign="middle">
                  <div style={{ display:'flex', gap:10, alignItems:'center' }}>
                    <Avatar name={r.name}/>
                    <div>
                      <div style={{ font:`500 14px/1.2 ${T.font}`, color:T.pText }}>{r.name}</div>
                      <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:3 }}>{r.age} · {r.mrn} · {r.phone}</div>
                    </div>
                  </div>
                </td>
                <td style={cell()} valign="middle">
                  <div style={{ font:`500 13px/1.2 ${T.font}`, color:T.pText }}>{r.doctor}</div>
                  <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:3 }}>{r.dept}</div>
                </td>
                <td style={cell()} valign="middle">
                  <span style={{ font:`400 13px/1.4 ${T.font}`, color:r.cc==='—' ? T.tText : T.sText }}>{r.cc}</span>
                </td>
                <td style={cell()} valign="middle">
                  <IntakeBar pct={r.intake}/>
                </td>
                <td style={cell()} valign="middle">
                  <StateBadge state={r.state}/>
                </td>
                <td style={cell({ width:48, textAlign:'right' })} valign="middle">
                  <button style={{ width:32, height:32, border:'none', background:'transparent', color:T.tText, borderRadius:6, cursor:'pointer' }}>{Icon.more(16)}</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const cell = (extra) => ({
  padding:'12px 16px',
  borderBottom:`1px solid ${T.borderSubtle}`,
  font:`400 13px/1.4 ${T.font}`,
  ...extra,
});

function DetailDrawer({ row, onClose }) {
  if (!row) return null;
  const s = STATE_STYLE[row.state];
  return (
    <aside style={{
      width:360, flex:'none', background:T.surface,
      borderLeft:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100%',
    }}>
      <div style={{ padding:'18px 20px', borderBottom:`1px solid ${T.borderSubtle}`, display:'flex', alignItems:'center', gap:12 }}>
        <Avatar name={row.name}/>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`600 16px/1.2 ${T.font}`, color:T.pText }}>{row.name}</div>
          <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.tText, marginTop:2 }}>{row.age} · MRN {row.mrn}</div>
        </div>
        <button onClick={onClose} style={{ width:32, height:32, border:'none', background:T.subtle, borderRadius:6, color:T.sText, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>{Icon.x(14)}</button>
      </div>
      <div style={{ padding:'18px 20px', overflow:'auto', flex:1 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:18 }}>
          <StateBadge state={row.state}/>
          <span style={{ font:`400 13px/1 ${T.font}`, color:T.tText }}>· slot {row.time}</span>
        </div>

        <DKey label="Chief complaint"/>
        <DVal>{row.cc === '—' ? <em style={{ color:T.tText, fontStyle:'italic' }}>Not provided yet</em> : row.cc}</DVal>

        <DKey label="Doctor"/>
        <DVal>{row.doctor} · {row.dept}</DVal>

        <DKey label="Intake completion"/>
        <div style={{ margin:'4px 0 16px' }}><IntakeBar pct={row.intake}/></div>

        <DKey label="Contact"/>
        <DVal>+91 98XXX {row.phone.replace('…','')} · WhatsApp</DVal>

        <DKey label="Magic link"/>
        <DVal>
          <span style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, fontFamily:'ui-monospace, monospace' }}>uh.mc/i/{row.id}9k2f</span><br/>
          <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>Expires in 6 days · sent via WhatsApp at 08:12</span>
        </DVal>

        <div style={{ marginTop:18, padding:14, background:T.subtle, borderRadius:10 }}>
          <div style={{ font:`500 12px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase', marginBottom:8 }}>Audit trail</div>
          <Audit t="10:34" e="Consult started by Dr. Sharma"/>
          <Audit t="09:18" e="Intake submitted via WhatsApp"/>
          <Audit t="08:12" e="Magic link sent · +91 98XXX 9847"/>
          <Audit t="08:11" e="Appointment booked at front desk" last/>
        </div>
      </div>
      <div style={{ padding:'14px 20px', borderTop:`1px solid ${T.borderSubtle}`, display:'flex', gap:8 }}>
        <button style={btn('secondary')}><span style={{ display:'inline-flex', alignItems:'center', gap:6 }}>{Icon.msg(14)} Resend link</span></button>
        <button style={btn('primary')}>Mark arrived</button>
      </div>
    </aside>
  );
}

const btn = (kind) => ({
  flex:1, height:42, borderRadius:10, cursor:'pointer',
  font:`600 14px/1 ${T.font}`,
  background: kind === 'primary' ? T.primary600 : 'transparent',
  color: kind === 'primary' ? '#fff' : T.pText,
  border: kind === 'primary' ? 'none' : `1px solid ${T.borderDefault}`,
});

function DKey({ label }) {
  return <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase', marginTop:14, marginBottom:6 }}>{label}</div>;
}
function DVal({ children }) {
  return <div style={{ font:`500 14px/1.4 ${T.font}`, color:T.pText }}>{children}</div>;
}
function Audit({ t, e, last }) {
  return (
    <div style={{ display:'flex', gap:10, padding:'4px 0', borderBottom: last ? 'none' : `1px solid ${T.borderSubtle}` }}>
      <span style={{ font:`500 12px/1.4 ${T.font}`, color:T.sText, fontVariantNumeric:'tabular-nums', minWidth:42 }}>{t}</span>
      <span style={{ font:`400 12px/1.4 ${T.font}`, color:T.sText, flex:1 }}>{e}</span>
    </div>
  );
}

Object.assign(window, { T, Icon, STATE_STYLE, StateBadge, ENCOUNTERS, Sidebar, Toolbar, StatsStrip, QueueTable, DetailDrawer });
