// Settings — Doctor's per-clinic preferences + read-only feature flag inspector.
// Profile is in-memory editable for v1 (no persistence). Language default
// writes to localStorage so the OPD bridge picks it up everywhere.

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
  download:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  refresh: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check:   (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
};

// ── Data: real bridge payload, with sensible fallback ─────────────────
const SETTINGS_VIEW = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('settings', {
  doctor: { name:'Dr. Arvind Sharma', department:'General Medicine', signatureLine:'Dr. Arvind Sharma, MBBS, MD (Gen Med) · Reg. UH/2014/00214', hospital:'Uttara Hospital' },
  flags: {},
  counts: { encounters:0, patients:0, appointments:0, documents:0, media:0 },
  endpoints: { exportJson:'/api/v1/opd/_export.json', resetDemo:'/api/v1/opd/_health/reset-demo', health:'/api/v1/health' },
  languages: [{ code:'en', label:'English', native:'English' }, { code:'hi', label:'Hindi', native:'हिंदी' }],
}) : {
  doctor: { name:'Dr. Arvind Sharma', department:'General Medicine', signatureLine:'Dr. Arvind Sharma · MBBS, MD', hospital:'Uttara Hospital' },
  flags: {},
  counts: { encounters:0, patients:0, appointments:0, documents:0, media:0 },
  endpoints: { exportJson:'/api/v1/opd/_export.json', resetDemo:'/api/v1/opd/_health/reset-demo', health:'/api/v1/health' },
  languages: [{ code:'en', label:'English', native:'English' }, { code:'hi', label:'Hindi', native:'हिंदी' }],
});

const LANG_KEY = 'healther.opd.lang';

function readLang() {
  try {
    const v = window.localStorage.getItem(LANG_KEY);
    if (v === 'en' || v === 'hi') return v;
  } catch (_) {}
  return 'en';
}

function writeLang(code) {
  try { window.localStorage.setItem(LANG_KEY, code); } catch (_) {}
  try { window.dispatchEvent(new CustomEvent('opd:lang', { detail: { lang: code } })); } catch (_) {}
}

// ── Atoms ────────────────────────────────────────────────────────────
function Sidebar() {
  const items = [
    { icon:Ic.list(),  label:'Today',     href:'/healther/opd/doctor/queue' },
    { icon:Ic.cal(),   label:'Schedule',  href:'/healther/opd/doctor/schedule' },
    { icon:Ic.users(), label:'Patients',  href:'/healther/opd/doctor/patients' },
    { icon:Ic.chart(), label:'Reports',   href:'/healther/opd/doctor/reports' },
    { icon:Ic.cog(),   label:'Settings',  href:'/healther/opd/doctor/settings', active:true },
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
          </a>
        ))}
      </nav>
      <div style={{ padding:14, borderTop:`1px solid ${T.borderSubtle}`, display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:34, height:34, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 13px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>AS</div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText }}>{SETTINGS_VIEW.doctor?.name || 'Doctor'}</div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>{SETTINGS_VIEW.doctor?.department || ''}</div>
        </div>
      </div>
    </aside>
  );
}

function Section({ title, subtitle, children, accent }) {
  return (
    <section style={{
      margin:'0 28px 18px', background:T.surface,
      border:`1px solid ${T.borderSubtle}`, borderRadius:14,
      boxShadow:'0 1px 2px rgba(15,31,44,0.04)',
      borderLeft: accent ? `3px solid ${accent}` : `1px solid ${T.borderSubtle}`,
    }}>
      <header style={{
        padding:'14px 22px', borderBottom:`1px solid ${T.borderSubtle}`, background:T.subtle,
      }}>
        <div style={{ font:`600 14px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>{title}</div>
        {subtitle && <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:4 }}>{subtitle}</div>}
      </header>
      <div style={{ padding:'20px 22px' }}>{children}</div>
    </section>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display:'flex', flexDirection:'column', gap:6, marginBottom:14 }}>
      <span style={{ font:`500 12px/1 ${T.font}`, color:T.sText, letterSpacing:'0.02em' }}>{label}</span>
      {children}
    </label>
  );
}

const inputStyle = {
  height:38, padding:'0 12px', borderRadius:8,
  border:`1px solid ${T.borderDefault}`, background:T.surface,
  font:`400 13.5px ${T.font}`, color:T.pText, outline:'none',
};

function DoctorProfileSection() {
  const [name, setName] = React.useState(SETTINGS_VIEW.doctor?.name || '');
  const [dept, setDept] = React.useState(SETTINGS_VIEW.doctor?.department || '');
  const [sig, setSig] = React.useState(SETTINGS_VIEW.doctor?.signatureLine || '');
  const [hospital, setHospital] = React.useState(SETTINGS_VIEW.doctor?.hospital || '');
  return (
    <Section title="Doctor profile" subtitle="In-memory only for v1 — restart the server to revert. Persistent storage will land in v2.">
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
        <Field label="Display name"><input value={name} onChange={(e)=>setName(e.target.value)} style={inputStyle}/></Field>
        <Field label="Department"><input value={dept} onChange={(e)=>setDept(e.target.value)} style={inputStyle}/></Field>
        <Field label="Hospital"><input value={hospital} onChange={(e)=>setHospital(e.target.value)} style={inputStyle}/></Field>
      </div>
      <Field label="Signature line on PDFs">
        <textarea value={sig} onChange={(e)=>setSig(e.target.value)} rows={2} style={{
          ...inputStyle, height:'auto', padding:'10px 12px', resize:'vertical', font:`400 13px ${T.font}`,
        }}/>
      </Field>
      <div style={{
        marginTop:6, padding:'10px 14px', borderRadius:8,
        background:T.primary50, color:T.primary700,
        font:`500 12px/1.4 ${T.font}`, display:'flex', alignItems:'center', gap:10,
      }}>
        {Ic.check(14)}
        <span>Edits stay in this browser tab. Restart the server (or change <code style={{ background:T.surface, padding:'1px 4px', borderRadius:4, font:`500 11.5px ${T.font}` }}>OPD_DOCTOR_NAME</code> / <code style={{ background:T.surface, padding:'1px 4px', borderRadius:4, font:`500 11.5px ${T.font}` }}>OPD_DOCTOR_SIGNATURE</code> in <code style={{ background:T.surface, padding:'1px 4px', borderRadius:4, font:`500 11.5px ${T.font}` }}>.env</code>) to make this the persistent default.</span>
      </div>
    </Section>
  );
}

function LanguageSection() {
  const [lang, setLang] = React.useState(readLang());
  const onPick = (code) => {
    setLang(code);
    writeLang(code);
  };
  const langs = SETTINGS_VIEW.languages || [];
  return (
    <Section title="Language default" subtitle="Sets the default UI language for every OPD screen on this device. Patients can still override on the intake landing.">
      <div style={{ display:'inline-flex', gap:0, padding:4, background:T.subtle, borderRadius:10 }}>
        {langs.map((l) => (
          <button key={l.code} onClick={()=>onPick(l.code)} style={{
            border:'none', cursor:'pointer', padding:'8px 18px', borderRadius:8,
            background: lang === l.code ? T.surface : 'transparent',
            color: lang === l.code ? T.pText : T.sText,
            font:`600 13px/1 ${T.font}`,
            boxShadow: lang === l.code ? '0 1px 2px rgba(15,31,44,0.08)' : 'none',
            display:'inline-flex', alignItems:'center', gap:8,
          }}>
            {lang === l.code && <span style={{ color:T.primary600, display:'inline-flex' }}>{Ic.check(13)}</span>}
            <span>{l.native}</span>
            <span style={{ font:`400 11.5px/1 ${T.font}`, color:T.tText, textTransform:'uppercase', letterSpacing:'0.06em' }}>{l.code}</span>
          </button>
        ))}
      </div>
      <div style={{ marginTop:12, font:`400 12px/1.5 ${T.font}`, color:T.tText }}>
        Stored in <code style={{ background:T.subtle, padding:'1px 6px', borderRadius:4 }}>localStorage["{LANG_KEY}"]</code> = <strong style={{ color:T.pText }}>{lang}</strong>.
      </div>
    </Section>
  );
}

function FlagsSection() {
  const flags = SETTINGS_VIEW.flags || {};
  const keys = Object.keys(flags).sort();
  return (
    <Section title="Feature flags" subtitle="Read-only. Flags are configured via environment variables on the server.">
      {keys.length === 0 ? (
        <div style={{ font:`400 13px/1.5 ${T.font}`, color:T.tText }}>No <code>FEATURE_OPD_*</code> flags reported.</div>
      ) : (
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
          {keys.map((k) => {
            const on = !!flags[k];
            return (
              <div key={k} style={{
                display:'flex', alignItems:'center', gap:12, padding:'10px 14px',
                background:T.subtle, borderRadius:10,
              }}>
                <span style={{
                  width:42, height:24, borderRadius:999, position:'relative',
                  background: on ? T.verifiedBorder : T.borderDefault, transition:'background 0.2s',
                }}>
                  <span style={{
                    position:'absolute', top:2, left: on ? 20 : 2,
                    width:20, height:20, borderRadius:'50%', background:'#fff',
                    transition:'left 0.2s', boxShadow:'0 1px 2px rgba(15,31,44,0.2)',
                  }}/>
                </span>
                <div style={{ minWidth:0, flex:1 }}>
                  <div style={{ font:`600 12.5px/1.2 ${T.font}`, color:T.pText, fontFamily:'"JetBrains Mono", "SF Mono", Menlo, monospace', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{k}</div>
                  <div style={{ font:`400 11.5px/1 ${T.font}`, color: on ? T.verifiedText : T.tText, marginTop:3 }}>{on ? 'enabled' : 'disabled'}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop:14, font:`400 11.5px/1.5 ${T.font}`, color:T.tText }}>
        Source: <code style={{ background:T.subtle, padding:'1px 6px', borderRadius:4 }}>{SETTINGS_VIEW.endpoints?.health || '/api/v1/health'}</code> + <code style={{ background:T.subtle, padding:'1px 6px', borderRadius:4 }}>/api/v1/opd/_health</code>.
      </div>
    </Section>
  );
}

function DataSection() {
  const [exporting, setExporting] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);
  const [resetMsg, setResetMsg] = React.useState('');
  const counts = SETTINGS_VIEW.counts || {};
  const endpoints = SETTINGS_VIEW.endpoints || {};

  const onExport = (e) => {
    e.preventDefault();
    setExporting(true);
    try {
      window.location.href = endpoints.exportJson || '/api/v1/opd/_export.json';
    } finally {
      setTimeout(() => setExporting(false), 1500);
    }
  };

  const onReset = async () => {
    if (!window.confirm('Reset demo data? This wipes encounters, audio uploads, and re-seeds Suman. This cannot be undone.')) return;
    setResetting(true);
    setResetMsg('');
    try {
      const r = await fetch(endpoints.resetDemo || '/api/v1/opd/_health/reset-demo', { method:'POST' });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        setResetMsg('Demo data reset. Reload the queue to see the fresh seed.');
      } else {
        setResetMsg(`Reset failed: ${j.error || r.status}`);
      }
    } catch (e) {
      setResetMsg(`Reset failed: ${e.message}`);
    } finally {
      setResetting(false);
    }
  };

  return (
    <Section title="Data" subtitle="Export the entire OPD record book, or wipe + re-seed the demo.">
      <div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:18 }}>
        <CountTile value={counts.encounters || 0} label="encounters"/>
        <CountTile value={counts.patients || 0} label="patients"/>
        <CountTile value={counts.appointments || 0} label="appointments"/>
        <CountTile value={counts.documents || 0} label="documents"/>
        <CountTile value={counts.media || 0} label="media"/>
      </div>
      <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
        <a href={endpoints.exportJson || '/api/v1/opd/_export.json'} onClick={onExport} download style={{
          display:'inline-flex', alignItems:'center', gap:8, height:38, padding:'0 16px', borderRadius:8,
          background:T.primary600, color:'#fff', textDecoration:'none',
          font:`600 13px/1 ${T.font}`, opacity: exporting ? 0.7 : 1,
        }}>{Ic.download(14)} Download all encounters as JSON</a>
        <button onClick={onReset} disabled={resetting} style={{
          display:'inline-flex', alignItems:'center', gap:8, height:38, padding:'0 16px', borderRadius:8,
          background:T.surface, color:T.critical, border:`1px solid ${T.critical}`, cursor: resetting ? 'wait' : 'pointer',
          font:`600 13px/1 ${T.font}`, opacity: resetting ? 0.6 : 1,
        }}>{Ic.refresh(14)} {resetting ? 'Resetting…' : 'Reset demo data'}</button>
      </div>
      {resetMsg && (
        <div style={{
          marginTop:12, padding:'10px 14px', borderRadius:8,
          background: resetMsg.startsWith('Reset failed') ? '#FDECEA' : T.verifiedBg,
          color: resetMsg.startsWith('Reset failed') ? T.critical : T.verifiedText,
          font:`500 12.5px/1.4 ${T.font}`,
        }}>{resetMsg}</div>
      )}
    </Section>
  );
}

function CountTile({ value, label }) {
  return (
    <div style={{
      padding:'12px 14px', background:T.subtle, borderRadius:10,
      display:'flex', flexDirection:'column', gap:6,
    }}>
      <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums', letterSpacing:'-0.01em' }}>{value}</div>
      <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, textTransform:'uppercase', letterSpacing:'0.06em' }}>{label}</div>
    </div>
  );
}

function App() {
  return (
    <div data-screen-label="Doctor · Settings" style={{
      display:'flex', minHeight:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar/>
      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0 }}>
        <header style={{ padding:'18px 28px 0' }}>
          <div style={{ font:`700 22px/1 ${T.font}`, color:T.pText, letterSpacing:'-0.015em' }}>Settings</div>
          <div style={{ font:`400 13px/1 ${T.font}`, color:T.tText, marginTop:6 }}>
            Doctor profile, language default, feature flags, and demo data controls
          </div>
        </header>
        <div style={{ height:18 }}/>
        <DoctorProfileSection/>
        <LanguageSection/>
        <FlagsSection/>
        <DataSection/>
        <div style={{ height:24 }}/>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App/>);
