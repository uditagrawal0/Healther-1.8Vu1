// Reports — Doctor's full-clinic report drawer.
// Lists every DocumentReference + Media in the system, grouped by patient.
// Calm-clinical visual tone matches /healther/opd/doctor/queue.

const T = {
  canvas:'#FAFBFC', surface:'#FFFFFF', subtle:'#F3F5F7', sunken:'#EDF0F3',
  pText:'#0F1F2C', sText:'#4A5968', tText:'#7A8896', disabled:'#B4BEC8',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary500:'#1689AE',
  primary600:'#0F6D8C', primary700:'#0A5570',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedText:'#0E5E3A',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiText:'#8B5A0B',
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
  download:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  pdf:     (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,
  image:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>,
  audio:   (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10v4a2 2 0 0 0 2 2h2l4 4V4L7 8H5a2 2 0 0 0-2 2z"/><path d="M16 8a5 5 0 0 1 0 8"/></svg>,
  file:    (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,
  inbox:   (s=22)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>,
};

// ── Data: real bridge payload, with a small mockup-shape fallback ─────
const REPORTS_VIEW = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('reports', {
  rows: [],
  groups: [
    { key:'UH-2026-04-2103', patientName:'Suman Devi', mrn:'UH-2026-04-2103', initials:'SD', age:42, sex:'F', rows: [
      { id:'doc-1', encounterId:'opd-demo-1', encounterState:'COMPLETED', patientName:'Suman Devi', patientInitials:'SD',
        mrn:'UH-2026-04-2103', age:42, sex:'F', fileType:'pdf', docType:'paper-prescription',
        title:'Photographed paper prescription', url:'/uploads/opd/example.pdf', contentType:'application/pdf',
        uploadedAt:'2026-05-15T09:24:00Z', uploadedAtLabel:'Fri, 15 May 2026 · 09:24' },
      { id:'doc-2', encounterId:'opd-demo-1', encounterState:'COMPLETED', patientName:'Suman Devi', patientInitials:'SD',
        mrn:'UH-2026-04-2103', age:42, sex:'F', fileType:'image', docType:'patient-upload',
        title:'X-ray right knee', url:'/uploads/opd/example.jpg', contentType:'image/jpeg',
        uploadedAt:'2026-05-14T18:02:00Z', uploadedAtLabel:'Thu, 14 May 2026 · 18:02' },
    ] },
  ],
  counts: { total:2, pdf:1, image:1, audio:0, patients:1 },
}) : {
  rows: [],
  groups: [],
  counts: { total:0, pdf:0, image:0, audio:0, patients:0 },
});

// Flatten groups → rows (some payload shapes only carry rows; we accept both).
function allRows() {
  if (Array.isArray(REPORTS_VIEW.rows) && REPORTS_VIEW.rows.length) return REPORTS_VIEW.rows;
  if (Array.isArray(REPORTS_VIEW.groups)) {
    return REPORTS_VIEW.groups.flatMap((g) => g.rows || []);
  }
  return [];
}

// ── Reusable atoms ───────────────────────────────────────────────────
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

function FileTypeBadge({ fileType }) {
  const map = {
    pdf:   { bg:'#FDECEA', fg:'#7A1E18', icon:Ic.pdf(14),   label:'PDF' },
    image: { bg:T.primary50, fg:T.primary700, icon:Ic.image(14), label:'Image' },
    audio: { bg:T.aiBg,    fg:T.aiText,    icon:Ic.audio(14), label:'Audio' },
    video: { bg:T.subtle,  fg:T.sText,     icon:Ic.file(14),  label:'Video' },
    file:  { bg:T.subtle,  fg:T.sText,     icon:Ic.file(14),  label:'File' },
  };
  const m = map[fileType] || map.file;
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:24, padding:'0 10px', borderRadius:999,
      background:m.bg, color:m.fg,
      font:`600 11px/1 ${T.font}`, letterSpacing:'0.04em', textTransform:'uppercase',
    }}>{m.icon}{m.label}</span>
  );
}

// ── Sidebar (mirrors consult-shell / queue) ──────────────────────────
function Sidebar({ counts }) {
  const items = [
    { icon:Ic.list(),  label:'Today',     href:'/healther/opd/doctor/queue' },
    { icon:Ic.cal(),   label:'Schedule',  href:'/healther/opd/doctor/schedule' },
    { icon:Ic.users(), label:'Patients' },
    { icon:Ic.chart(), label:'Reports',   href:'/healther/opd/doctor/reports', active:true, count: counts?.total || 0 },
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

// ── KPI strip ────────────────────────────────────────────────────────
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

// ── Toolbar with search + file-type filter ────────────────────────────
function Toolbar({ search, setSearch, filter, setFilter, counts }) {
  const filters = [
    { key:'all',   label:'All',    n:counts?.total || 0 },
    { key:'pdf',   label:'PDFs',   n:counts?.pdf   || 0 },
    { key:'image', label:'Images', n:counts?.image || 0 },
    { key:'audio', label:'Audio',  n:counts?.audio || 0 },
  ];
  return (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'18px 28px 8px' }}>
      <div>
        <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.015em' }}>All reports</div>
        <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:6 }}>
          Patient-uploaded reports, photographed paper prescriptions, and consult audio · grouped by patient · newest first
        </div>
      </div>
      <span style={{ flex:1 }}/>
      <div style={{ display:'inline-flex', gap:4, padding:4, background:T.subtle, borderRadius:10 }}>
        {filters.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} style={{
            border:'none', cursor:'pointer', padding:'6px 12px', borderRadius:8,
            background: filter === f.key ? T.surface : 'transparent',
            color: filter === f.key ? T.pText : T.sText,
            font:`600 12.5px/1 ${T.font}`,
            boxShadow: filter === f.key ? '0 1px 2px rgba(15,31,44,0.08)' : 'none',
          }}>{f.label} · {f.n}</button>
        ))}
      </div>
      <div style={{
        display:'flex', alignItems:'center', gap:8, height:40, padding:'0 14px',
        background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
        width:280, color:T.tText,
      }}>
        {Ic.search(16)}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search patient or MRN"
          style={{
            flex:1, border:'none', background:'transparent', outline:'none',
            font:`400 13px ${T.font}`, color:T.pText,
          }}/>
      </div>
    </div>
  );
}

// ── Patient group + rows ──────────────────────────────────────────────
function Row({ r }) {
  const onOpenConsult = (e) => {
    e.preventDefault();
    if (r.encounterId) window.location.href = `/healther/opd/doctor/consult/${encodeURIComponent(r.encounterId)}`;
  };
  return (
    <tr style={{ background:T.surface }}>
      <td style={cell({ width:160 })}>
        <FileTypeBadge fileType={r.fileType}/>
      </td>
      <td style={cell()}>
        <div style={{ font:`600 14px/1.3 ${T.font}`, color:T.pText }}>{r.title}</div>
        <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:3 }}>
          {r.docType}{r.contentType ? ` · ${r.contentType}` : ''}
        </div>
      </td>
      <td style={cell({ width:200 })}>
        <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{r.uploadedAtLabel || ''}</div>
      </td>
      <td style={cell({ width:170 })}>
        {r.encounterId ? (
          <a href={`/healther/opd/doctor/consult/${encodeURIComponent(r.encounterId)}`} onClick={onOpenConsult} style={{
            font:`500 12.5px/1 ${T.font}`, color:T.primary600, textDecoration:'none',
          }}>Open consult →</a>
        ) : (
          <span style={{ font:`400 12.5px/1 ${T.font}`, color:T.tText }}>—</span>
        )}
      </td>
      <td style={cell({ width:140, textAlign:'right', paddingRight:20 })}>
        {r.url ? (
          <a href={r.url} download target="_blank" rel="noopener" style={{
            display:'inline-flex', alignItems:'center', gap:6,
            height:34, padding:'0 14px', borderRadius:8,
            background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
            font:`600 13px/1 ${T.font}`, textDecoration:'none',
          }}>{Ic.download(13)} Download</a>
        ) : (
          <span style={{ font:`400 12.5px/1 ${T.font}`, color:T.disabled }}>No URL</span>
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

function PatientGroup({ group }) {
  return (
    <div style={{
      margin:'0 28px 18px', background:T.surface,
      border:`1px solid ${T.borderSubtle}`, borderRadius:14, overflow:'hidden',
      boxShadow:'0 1px 2px rgba(15,31,44,0.04)',
    }}>
      <div style={{
        display:'flex', alignItems:'center', gap:12,
        padding:'14px 18px', borderBottom:`1px solid ${T.borderSubtle}`, background:T.subtle,
      }}>
        <Avatar name={group.patientName} initials={group.initials} size={34}/>
        <div>
          <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText }}>{group.patientName}</div>
          <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:4, fontVariantNumeric:'tabular-nums' }}>
            {group.mrn}{group.age != null ? ` · ${group.age}` : ''}{group.sex ? ` · ${group.sex}` : ''}
          </div>
        </div>
        <span style={{ flex:1 }}/>
        <span style={{
          display:'inline-flex', alignItems:'center', height:26, padding:'0 12px',
          borderRadius:999, background:T.primary50, color:T.primary700,
          font:`600 12px/1 ${T.font}`,
        }}>{group.rows.length} {group.rows.length === 1 ? 'file' : 'files'}</span>
      </div>
      <table style={{ width:'100%', borderCollapse:'separate', borderSpacing:0 }}>
        <tbody>
          {group.rows.map((r) => <Row key={r.id} r={r}/>)}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState() {
  return (
    <div style={{
      margin:'0 28px', padding:'48px 28px',
      background:T.surface, border:`1px dashed ${T.borderDefault}`, borderRadius:14,
      display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center',
    }}>
      <span style={{ color:T.tText, marginBottom:14 }}>{Ic.inbox(28)}</span>
      <div style={{ font:`600 16px/1.3 ${T.font}`, color:T.pText }}>No reports yet</div>
      <div style={{ font:`400 13.5px/1.5 ${T.font}`, color:T.tText, marginTop:6, maxWidth:480 }}>
        Patient-uploaded reports will appear here after they submit intake.
      </div>
    </div>
  );
}

// ── App shell ────────────────────────────────────────────────────────
function App() {
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const all = allRows();
  const filtered = all.filter((r) => {
    if (filter !== 'all' && r.fileType !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return String(r.patientName||'').toLowerCase().includes(q)
        || String(r.mrn||'').toLowerCase().includes(q);
  });
  // Re-group filtered rows by patient (preserves the visual grouping after filter).
  const map = new Map();
  for (const r of filtered) {
    const key = r.mrn || r.patientName;
    if (!map.has(key)) map.set(key, {
      key, patientName:r.patientName, mrn:r.mrn, initials:r.patientInitials,
      age:r.age, sex:r.sex, rows:[],
    });
    map.get(key).rows.push(r);
  }
  const groups = Array.from(map.values());

  const counts = REPORTS_VIEW.counts || {
    total: all.length,
    pdf: all.filter((r) => r.fileType==='pdf').length,
    image: all.filter((r) => r.fileType==='image').length,
    audio: all.filter((r) => r.fileType==='audio').length,
    patients: new Set(all.map((r) => r.mrn || r.patientName)).size,
  };

  return (
    <div data-screen-label="Doctor · Reports" style={{
      display:'flex', minHeight:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar counts={counts}/>
      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <div style={{ display:'flex', gap:12, padding:'18px 28px 0' }}>
          <KpiTile value={counts.total} label="reports on file"/>
          <KpiTile value={counts.patients} label="patients"  fg={T.primary700} accent={T.primary500}/>
          <KpiTile value={counts.pdf}  label="PDFs"         accent={'#7A1E18'}/>
          <KpiTile value={counts.image} label="images"      accent={T.primary500}/>
          <KpiTile value={counts.audio} label="audio clips" accent={T.aiBorder}/>
        </div>
        <Toolbar search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} counts={counts}/>
        <div style={{ height:14 }}/>
        {groups.length === 0
          ? <EmptyState/>
          : groups.map((g) => <PatientGroup key={g.key} group={g}/>)
        }
        <div style={{ height:24 }}/>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
