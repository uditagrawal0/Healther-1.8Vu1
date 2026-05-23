// Schedule — Doctor's calendar of appointments for today + the next 6 days.
// Real data from state-machine.listAppointments() via /api/v1/opd/view/schedule.

const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary500:'#1689AE',
  primary600:'#0F6D8C', primary700:'#0A5570',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedText:'#0E5E3A', verifiedChip:'#CBE8D7',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiText:'#8B5A0B', aiChip:'#FCEBC8',
  warning:'#C9810F', critical:'#C8342B',
  font:'"Inter","Noto Sans Devanagari",-apple-system,system-ui,sans-serif',
};

const Ic = {
  list:    (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.3" fill="currentColor" stroke="none"/></svg>,
  cal:     (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  users:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>,
  chart:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  cog:     (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6 1.65 1.65 0 0 0 10 3.09V3a2 2 0 0 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09A1.65 1.65 0 0 0 19.4 15z"/></svg>,
  arrow:   (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>,
  cal2:    (s=24)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
};

const STATE_BADGES = {
  COMPLETED:   { bg:T.verifiedChip, fg:T.verifiedText, label:'COMPLETED' },
  PRESCRIBED:  { bg:T.verifiedChip, fg:T.verifiedText, label:'PRESCRIBED' },
  IN_CONSULT:  { bg:T.primary100,   fg:T.primary700,   label:'IN CONSULT', pulse:true },
  READY:       { bg:T.verifiedBg,   fg:T.verifiedText, label:'READY' },
  IN_PROGRESS: { bg:T.aiBg,         fg:T.aiText,       label:'IN PROGRESS' },
  DRAFT:       { bg:T.subtle,       fg:T.tText,        label:'DRAFT' },
};

// ── Data: real bridge payload, with a mockup-shape fallback ──────────
const SCHEDULE_VIEW = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('schedule', {
  today: new Date().toISOString().slice(0, 10),
  totalAppointments: 0,
  days: [
    { date: new Date().toISOString().slice(0,10), label:'Today', rows: [
      { id:'demo-a', appointmentId:'demo-a', encounterId:null, time:'09:00', timeIso:'',
        patientName:'Suman Devi', patientInitials:'SD', mrn:'UH-2026-04-2103', age:42, sex:'F',
        doctor:'Dr. Arvind Sharma', doctorId:'sharma', department:'General Medicine', state:'READY' },
      { id:'demo-b', appointmentId:'demo-b', encounterId:null, time:'10:30',
        patientName:'Anil Patel', patientInitials:'AP', mrn:'UH-2026-04-2104', age:55, sex:'M',
        doctor:'Dr. Arvind Sharma', doctorId:'sharma', department:'General Medicine', state:'DRAFT' },
    ]},
    { date:'+1', label:'Tomorrow', rows: [] },
    { date:'+2', label:'Wed', rows: [] },
    { date:'+3', label:'Thu', rows: [] },
    { date:'+4', label:'Fri', rows: [] },
    { date:'+5', label:'Sat', rows: [] },
    { date:'+6', label:'Sun', rows: [] },
  ],
}) : {
  today: new Date().toISOString().slice(0, 10),
  totalAppointments: 0,
  days: [],
});

// ── Atoms ────────────────────────────────────────────────────────────
function Avatar({ name, size=32, initials }) {
  const ini = initials || (String(name||'').split(' ').filter(Boolean).map((p)=>p[0]).slice(0,2).join('').toUpperCase() || '?');
  return (
    <div style={{
      width:size, height:size, borderRadius:'50%', flex:'none',
      background:T.primary100, color:T.primary700,
      font:`600 ${Math.round(size*0.36)}px/1 ${T.font}`,
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>{ini}</div>
  );
}

function StateBadge({ state }) {
  const s = STATE_BADGES[state] || STATE_BADGES.DRAFT;
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:22, padding:'0 9px', borderRadius:999,
      background:s.bg, color:s.fg,
      font:`600 10.5px/1 ${T.font}`, letterSpacing:'0.04em', whiteSpace:'nowrap',
    }}>
      {s.pulse && <span style={{ width:6, height:6, borderRadius:'50%', background:s.fg, animation:'mc-pulse-dot 1.2s infinite' }}/>}
      {s.label}
    </span>
  );
}

function Sidebar({ totalAppts }) {
  const items = [
    { icon:Ic.list(),  label:'Today',     href:'/healther/opd/doctor/queue' },
    { icon:Ic.cal(),   label:'Schedule',  href:'/healther/opd/doctor/schedule', active:true, count: totalAppts || 0 },
    { icon:Ic.users(), label:'Patients' },
    { icon:Ic.chart(), label:'Reports',   href:'/healther/opd/doctor/reports' },
    { icon:Ic.cog(),   label:'Settings' },
  ];
  return (
    <aside style={{
      width:240, flex:'none', background:T.surface,
      borderRight:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100vh', position:'sticky', top:0,
    }}>
      <div style={{ padding:'18px 18px 16px', display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:32, height:32, borderRadius:8, background:T.primary600, display:'flex', alignItems:'center', justifyContent:'center' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M4 12h16"/></svg>
        </div>
        <div>
          <div style={{ font:`700 17px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Healther<span style={{ color:T.primary600 }}>OPD</span></div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>Uttara Hospital · OPD</div>
        </div>
      </div>
      <nav style={{ flex:1, padding:'14px 12px', display:'flex', flexDirection:'column', gap:2 }}>
        {items.map((it) => (
          <a key={it.label} href={it.href || '#'} style={{
            display:'flex', alignItems:'center', gap:12, padding:'10px 12px',
            borderRadius:8, cursor:'pointer', textDecoration:'none',
            background: it.active ? T.primary50 : 'transparent',
            color: it.active ? T.primary700 : T.sText,
            font:`${it.active?600:500} 14px/1 ${T.font}`,
          }}>
            <span style={{ color: it.active ? T.primary600 : T.tText, display:'inline-flex' }}>{it.icon}</span>
            <span style={{ flex:1 }}>{it.label}</span>
            {it.count != null && it.count > 0 && (
              <span style={{
                minWidth:22, padding:'3px 7px', borderRadius:999,
                background: it.active ? T.primary100 : T.subtle,
                color: it.active ? T.primary700 : T.tText,
                font:`600 11px/1 ${T.font}`, textAlign:'center',
              }}>{it.count}</span>
            )}
          </a>
        ))}
      </nav>
      <div style={{ padding:14, borderTop:`1px solid ${T.borderSubtle}`, display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:34, height:34, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 13px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>AS</div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText }}>Dr. Arvind Sharma</div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>General Medicine</div>
        </div>
      </div>
    </aside>
  );
}

// ── Toolbar (view mode + heading) ────────────────────────────────────
function Toolbar({ mode, setMode, totalAppts, today }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'18px 28px 8px' }}>
      <div>
        <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.015em' }}>Schedule</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:6 }}>
          Today + the next 6 days · {totalAppts} appointment{totalAppts === 1 ? '' : 's'} · click any to open the consult
        </div>
      </div>
      <span style={{ flex:1 }}/>
      <div style={{ display:'inline-flex', gap:4, padding:4, background:T.subtle, borderRadius:10 }}>
        {['day', 'week'].map((m) => (
          <button key={m} onClick={() => setMode(m)} style={{
            border:'none', cursor:'pointer', padding:'6px 14px', borderRadius:8,
            background: mode === m ? T.surface : 'transparent',
            color: mode === m ? T.pText : T.sText,
            font:`600 12.5px/1 ${T.font}`, textTransform:'capitalize',
            boxShadow: mode === m ? '0 1px 2px rgba(15,31,44,0.08)' : 'none',
          }}>{m}</button>
        ))}
      </div>
    </div>
  );
}

// ── Appointment card / row ────────────────────────────────────────────
function ApptRow({ ap }) {
  const onClick = () => {
    if (ap.encounterId) {
      window.location.href = `/healther/opd/doctor/consult/${encodeURIComponent(ap.encounterId)}`;
    }
  };
  const interactive = !!ap.encounterId;
  return (
    <div onClick={interactive ? onClick : undefined} role={interactive ? 'button' : undefined} style={{
      display:'flex', alignItems:'center', gap:14, padding:'12px 16px',
      borderBottom:`1px solid ${T.borderSubtle}`,
      cursor: interactive ? 'pointer' : 'default',
      transition:'background 120ms ease',
      background:T.surface,
    }} onMouseEnter={(e) => { if (interactive) e.currentTarget.style.background = T.subtle; }}
       onMouseLeave={(e) => { e.currentTarget.style.background = T.surface; }}>
      <div style={{ width:64, flex:'none' }}>
        <div style={{ font:`700 16px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums', letterSpacing:'-0.01em' }}>{ap.time || '—'}</div>
      </div>
      <Avatar name={ap.patientName} initials={ap.patientInitials} size={36}/>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'baseline', gap:10, flexWrap:'wrap' }}>
          <span style={{ font:`600 14.5px/1.2 ${T.font}`, color:T.pText }}>{ap.patientName}</span>
          {(ap.age != null || ap.sex) && <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>
            {ap.age != null ? ap.age : ''}{ap.age != null && ap.sex ? ' · ' : ''}{ap.sex || ''}
          </span>}
          {ap.mrn && <span style={{ font:`400 11.5px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>· {ap.mrn}</span>}
        </div>
        <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:4 }}>
          {ap.doctor || '—'}{ap.department ? ` · ${ap.department}` : ''}
        </div>
      </div>
      <StateBadge state={ap.state}/>
      {interactive && <span style={{ color:T.tText, marginLeft:8 }}>{Ic.arrow(14)}</span>}
    </div>
  );
}

function DayCard({ day, expanded }) {
  const isToday = day.label === 'Today';
  return (
    <section style={{
      margin:'0 28px 18px',
      background:T.surface, border:`1px solid ${isToday ? T.primary100 : T.borderSubtle}`,
      borderRadius:14, overflow:'hidden',
      boxShadow:'0 1px 2px rgba(15,31,44,0.04)',
    }}>
      <header style={{
        display:'flex', alignItems:'center', gap:12,
        padding:'14px 18px',
        background: isToday ? T.primary50 : T.subtle,
        borderBottom:`1px solid ${T.borderSubtle}`,
      }}>
        <div style={{
          font:`700 14px/1 ${T.font}`,
          color: isToday ? T.primary700 : T.pText,
          letterSpacing: isToday ? '0.04em' : '-0.005em',
          textTransform: isToday ? 'uppercase' : 'none',
        }}>{day.label}</div>
        <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>{day.date}</div>
        <span style={{ flex:1 }}/>
        <span style={{
          display:'inline-flex', alignItems:'center', height:24, padding:'0 10px',
          borderRadius:999, background:T.surface, border:`1px solid ${T.borderSubtle}`,
          color:T.sText, font:`600 11.5px/1 ${T.font}`,
        }}>{day.rows.length} {day.rows.length === 1 ? 'appt' : 'appts'}</span>
      </header>
      {day.rows.length === 0 ? (
        <div style={{ padding:'18px 22px', font:`400 13px/1.4 ${T.font}`, color:T.tText }}>
          No appointments scheduled.
        </div>
      ) : (
        <div>
          {day.rows.map((ap) => <ApptRow key={ap.id} ap={ap}/>)}
        </div>
      )}
    </section>
  );
}

function EmptyState() {
  return (
    <div style={{
      margin:'0 28px', padding:'48px 28px',
      background:T.surface, border:`1px dashed ${T.borderDefault}`, borderRadius:14,
      display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center',
    }}>
      <span style={{ color:T.tText, marginBottom:14 }}>{Ic.cal2(28)}</span>
      <div style={{ font:`600 16px/1.3 ${T.font}`, color:T.pText }}>No appointments scheduled</div>
      <div style={{ font:`400 13.5px/1.5 ${T.font}`, color:T.tText, marginTop:6, maxWidth:480 }}>
        Use <span style={{ color:T.primary700, fontWeight:600 }}>'New appointment'</span> on the OPD hub.
      </div>
      <a href="/healther/opd/" style={{
        marginTop:18,
        display:'inline-flex', alignItems:'center', gap:8,
        height:38, padding:'0 16px', borderRadius:10,
        background:T.primary600, color:'#fff', textDecoration:'none',
        font:`600 13px/1 ${T.font}`,
      }}>Open OPD hub {Ic.arrow(13)}</a>
    </div>
  );
}

// ── App shell ────────────────────────────────────────────────────────
function App() {
  const [mode, setMode] = React.useState('day');
  const days = Array.isArray(SCHEDULE_VIEW.days) ? SCHEDULE_VIEW.days : [];
  const totalAppts = SCHEDULE_VIEW.totalAppointments != null
    ? SCHEDULE_VIEW.totalAppointments
    : days.reduce((n, d) => n + (d.rows?.length || 0), 0);
  const visibleDays = mode === 'day' ? days.slice(0, 1) : days;
  const allEmpty = visibleDays.every((d) => (d.rows?.length || 0) === 0);

  return (
    <div data-screen-label="Doctor · Schedule" style={{
      display:'flex', minHeight:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar totalAppts={totalAppts}/>
      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <Toolbar mode={mode} setMode={setMode} totalAppts={totalAppts} today={SCHEDULE_VIEW.today}/>
        <div style={{ height:14 }}/>
        {visibleDays.length === 0 || (mode === 'day' && allEmpty)
          ? <EmptyState/>
          : visibleDays.map((d) => <DayCard key={d.date} day={d} expanded={mode === 'day'}/>)
        }
        <div style={{ height:24 }}/>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
