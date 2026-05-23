// Patients — Doctor's clinic-wide patient directory.
// Lists every Patient (alphabetic) with encounter count + last-visit chip.
// Real data from /api/v1/opd/view/patients via OPDBridge.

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
  search:  (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  arrow:   (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>,
  inbox:   (s=22)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>,
};

const STATE_BADGES = {
  COMPLETED:   { bg:T.verifiedChip, fg:T.verifiedText, label:'COMPLETED' },
  PRESCRIBED:  { bg:T.verifiedChip, fg:T.verifiedText, label:'PRESCRIBED' },
  IN_CONSULT:  { bg:T.primary100,   fg:T.primary700,   label:'IN CONSULT', pulse:true },
  READY:       { bg:T.verifiedBg,   fg:T.verifiedText, label:'READY' },
  IN_PROGRESS: { bg:T.aiBg,         fg:T.aiText,       label:'IN PROGRESS' },
  SUBMITTED:   { bg:T.aiBg,         fg:T.aiText,       label:'IN PROGRESS' },
  DRAFT:       { bg:T.subtle,       fg:T.tText,        label:'DRAFT' },
};

// ── Data: real bridge payload, with mockup fallback ──────────────────
const PATIENTS_VIEW = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('patients', {
  rows: [],
  counts: { total: 0, withEncounters: 0, withoutEncounters: 0 },
}) : { rows: [], counts: { total: 0, withEncounters: 0, withoutEncounters: 0 } });

// ── Atoms ────────────────────────────────────────────────────────────
function Avatar({ name, size=36, initials }) {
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
  if (!state) return <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>—</span>;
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

function Sidebar({ totalPatients }) {
  const items = [
    { icon:Ic.list(),  label:'Today',     href:'/healther/opd/doctor/queue' },
    { icon:Ic.cal(),   label:'Schedule',  href:'/healther/opd/doctor/schedule' },
    { icon:Ic.users(), label:'Patients',  href:'/healther/opd/doctor/patients', active:true, count: totalPatients || 0 },
    { icon:Ic.chart(), label:'Reports',   href:'/healther/opd/doctor/reports' },
    { icon:Ic.cog(),   label:'Settings',  href:'/healther/opd/doctor/settings' },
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

function KpiTile({ value, label, fg, accent }) {
  return (
    <div style={{
      flex:1, padding:'16px 18px', background:T.surface,
      border:`1px solid ${T.borderSubtle}`, borderRadius:12,
      borderLeft: accent ? `3px solid ${accent}` : `1px solid ${T.borderSubtle}`,
    }}>
      <div style={{ font:`700 28px/1 ${T.font}`, color: fg || T.pText, fontVariantNumeric:'tabular-nums', letterSpacing:'-0.01em' }}>{value}</div>
      <div style={{ font:`500 12.5px/1.2 ${T.font}`, color:T.sText, marginTop:8 }}>{label}</div>
    </div>
  );
}

function Toolbar({ search, setSearch, count }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'18px 28px 8px' }}>
      <div>
        <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.015em' }}>All patients</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:6 }}>
          {count > 0 ? `${count} ${count === 1 ? 'patient' : 'patients'} on file · alphabetical` : 'Every patient registered in your clinic'}
        </div>
      </div>
      <span style={{ flex:1 }}/>
      <div style={{
        display:'flex', alignItems:'center', gap:8, height:40, padding:'0 14px',
        background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
        width:320, color:T.tText,
      }}>
        {Ic.search(16)}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or MRN"
          style={{
            flex:1, border:'none', background:'transparent', outline:'none',
            font:`400 13px ${T.font}`, color:T.pText,
          }}/>
      </div>
    </div>
  );
}

function Row({ p }) {
  const onOpen = (e) => {
    if (!p.consultHref) return;
    e.preventDefault();
    window.location.href = p.consultHref;
  };
  const interactive = !!p.consultHref;
  return (
    <tr
      onClick={interactive ? onOpen : undefined}
      style={{
        background:T.surface,
        cursor: interactive ? 'pointer' : 'default',
      }}>
      <td style={cell({ width:48, paddingLeft:20, paddingRight:0 })}>
        <Avatar name={p.displayName} initials={p.initials} size={36}/>
      </td>
      <td style={cell()}>
        <div style={{ font:`600 14px/1.3 ${T.font}`, color:T.pText }}>{p.displayName}</div>
        <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:3, fontVariantNumeric:'tabular-nums' }}>
          {[p.age != null ? `${p.age}` : null, p.sex || null, p.mrn || null].filter(Boolean).join(' · ')}
        </div>
      </td>
      <td style={cell({ width:160 })}>
        <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{p.phone || '—'}</div>
      </td>
      <td style={cell({ width:160 })}>
        <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{p.lastEncounterAtLabel || '—'}</div>
        {p.lastEncounterDepartment && (
          <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:3 }}>{p.lastEncounterDepartment}</div>
        )}
      </td>
      <td style={cell({ width:120, textAlign:'center' })}>
        <span style={{
          display:'inline-flex', alignItems:'center', justifyContent:'center',
          minWidth:28, padding:'4px 10px', borderRadius:999,
          background: p.encounterCount > 0 ? T.primary50 : T.subtle,
          color: p.encounterCount > 0 ? T.primary700 : T.tText,
          font:`600 12px/1 ${T.font}`, fontVariantNumeric:'tabular-nums',
        }}>{p.encounterCount}</span>
      </td>
      <td style={cell({ width:160 })}>
        <StateBadge state={p.lastEncounterStateView}/>
      </td>
      <td style={cell({ width:160, textAlign:'right', paddingRight:20 })}>
        {p.consultHref ? (
          <a href={p.consultHref} onClick={(e) => e.stopPropagation()} style={{
            display:'inline-flex', alignItems:'center', gap:6,
            font:`600 12.5px/1 ${T.font}`, color:T.primary600, textDecoration:'none',
          }}>Open consult {Ic.arrow(13)}</a>
        ) : (
          <span style={{ font:`400 12.5px/1 ${T.font}`, color:T.tText }}>No encounters</span>
        )}
      </td>
    </tr>
  );
}

const cell = (extra={}) => ({
  padding:'12px 18px',
  borderBottom:`1px solid ${T.borderSubtle}`,
  verticalAlign:'middle',
  height:64,
  ...extra,
});

function EmptyState() {
  return (
    <div style={{
      margin:'0 28px', padding:'48px 28px',
      background:T.surface, border:`1px dashed ${T.borderDefault}`, borderRadius:14,
      display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center',
    }}>
      <span style={{ color:T.tText, marginBottom:14 }}>{Ic.inbox(28)}</span>
      <div style={{ font:`600 16px/1.3 ${T.font}`, color:T.pText }}>No patients yet</div>
      <div style={{ font:`400 13.5px/1.5 ${T.font}`, color:T.tText, marginTop:6, maxWidth:480 }}>
        No patients yet. Create one from the OPD hub or reception queue.
      </div>
      <div style={{ display:'flex', gap:10, marginTop:18 }}>
        <a href="/healther/opd/" style={{
          display:'inline-flex', alignItems:'center', gap:6, height:36, padding:'0 14px', borderRadius:8,
          background:T.primary600, color:'#fff', textDecoration:'none',
          font:`600 13px/1 ${T.font}`,
        }}>Open OPD hub</a>
        <a href="/healther/opd/reception/queue" style={{
          display:'inline-flex', alignItems:'center', gap:6, height:36, padding:'0 14px', borderRadius:8,
          background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`, textDecoration:'none',
          font:`600 13px/1 ${T.font}`,
        }}>Open reception queue</a>
      </div>
    </div>
  );
}

function App() {
  const [search, setSearch] = React.useState('');
  const all = Array.isArray(PATIENTS_VIEW.rows) ? PATIENTS_VIEW.rows : [];
  const filtered = all.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return String(p.displayName||'').toLowerCase().includes(q)
        || String(p.mrn||'').toLowerCase().includes(q)
        || String(p.phone||'').toLowerCase().includes(q);
  });
  const counts = PATIENTS_VIEW.counts || {
    total: all.length,
    withEncounters: all.filter((p) => (p.encounterCount || 0) > 0).length,
    withoutEncounters: all.filter((p) => !p.encounterCount).length,
  };

  return (
    <div data-screen-label="Doctor · Patients" style={{
      display:'flex', minHeight:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar totalPatients={counts.total}/>
      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <div style={{ display:'flex', gap:12, padding:'18px 28px 0' }}>
          <KpiTile value={counts.total} label="patients on file"/>
          <KpiTile value={counts.withEncounters} label="with encounters" fg={T.primary700} accent={T.primary500}/>
          <KpiTile value={counts.withoutEncounters} label="awaiting first visit" accent={T.aiBorder}/>
        </div>
        <Toolbar search={search} setSearch={setSearch} count={counts.total}/>
        <div style={{ height:14 }}/>
        {all.length === 0 ? (
          <EmptyState/>
        ) : (
          <div style={{
            margin:'0 28px 24px', background:T.surface,
            border:`1px solid ${T.borderSubtle}`, borderRadius:14, overflow:'hidden',
            boxShadow:'0 1px 2px rgba(15,31,44,0.04)',
          }}>
            <table style={{ width:'100%', borderCollapse:'separate', borderSpacing:0 }}>
              <thead>
                <tr style={{ background:T.subtle }}>
                  <th style={head({ paddingLeft:20 })}/>
                  <th style={head()}>Patient</th>
                  <th style={head({ width:160 })}>Phone</th>
                  <th style={head({ width:160 })}>Last visit</th>
                  <th style={head({ width:120, textAlign:'center' })}>Visits</th>
                  <th style={head({ width:160 })}>Last state</th>
                  <th style={head({ width:160, textAlign:'right', paddingRight:20 })}/>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => <Row key={p.id} p={p}/>)}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} style={{
                    padding:'40px 18px', textAlign:'center',
                    font:`400 13px/1.4 ${T.font}`, color:T.tText, background:T.surface,
                  }}>No patients match “{search}”.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

const head = (extra={}) => ({
  padding:'12px 18px',
  borderBottom:`1px solid ${T.borderSubtle}`,
  font:`600 11px/1 ${T.font}`,
  letterSpacing:'0.06em',
  textTransform:'uppercase',
  color:T.tText,
  textAlign:'left',
  ...extra,
});

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
