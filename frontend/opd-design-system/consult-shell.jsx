// consult-shell.jsx — tokens, icons, sidebar, patient header, bottom sticky bar
// Shared across the three column files. Loaded first.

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
  home: (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9.5L12 2l9 7.5V22h-6v-7H9v7H3z"/></svg>,
  cal:  (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  users:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  chart:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/></svg>,
  cog:  (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  sparkles: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 4.6L19 9l-4.6 1.9L12 16l-1.9-4.6L5 9l4.6-1.9z"/></svg>,
  mic:  (s=16)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>,
  play: (s=12)=><svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>,
  pause:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>,
  stop: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="1.5"/></svg>,
  redo: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21 3 21 9 15 9"/></svg>,
  pencil:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>,
  trash:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1.4 13.1a2 2 0 0 1-2 1.9H8.4a2 2 0 0 1-2-1.9L5 6"/><path d="M10 11v6M14 11v6"/></svg>,
  plus: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  pill: (s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l7-7a4.95 4.95 0 0 1 7 7z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/></svg>,
  activity:(s=15)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
  lock: (s=16)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  signature:(s=16)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17.5c2-1 4-3 4-6 0-1.5-1-2.5-2-2.5-1.5 0-2.5 2-1.5 4.5S7 18.5 10 16s4-7 6-5"/><path d="M14 19h7"/></svg>,
  arrowR:(s=12)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>,
  camera:(s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>,
  info: (s=14)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>,
  bell:(s=18)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  save: (s=13)=><svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
};

const PATIENT_HEADER = (function () {
  const p = (window.OPDBridge && window.OPDBridge.pick)
    ? OPDBridge.pick('encounter.patient', null) : null;
  const enc = (window.OPDBridge && window.OPDBridge.pick)
    ? OPDBridge.pick('encounter.encounter', null) : null;
  if (p) {
    return {
      displayName: p.displayName || 'Patient',
      age: p.age || '',
      sex: p.sex || '',
      mrn: (enc && enc.mrn) || '',
      department: p.department || '',
      doctor: p.doctor || '',
      initials: p.initials || (p.displayName ? p.displayName.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase() : ''),
      language: p.language || 'en',
    };
  }
  return { displayName:'Suman Devi', age:42, sex:'F', mrn:'UH-2026-04-2103', department:'General Medicine', doctor:'Dr. Arvind Sharma', initials:'SD', language:'hi' };
})();

const PATIENT_CHIPS = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.chips', [
      'Telmisartan 40 mg · current',
      'No known allergies',
      'Family h/o · diabetes (mother)',
      'BMI 27.5',
      { text:'Jodhpur · Hindi preferred', muted:true },
    ])
  : ['Telmisartan 40 mg · current','No known allergies','Family h/o · diabetes (mother)','BMI 27.5',{text:'Jodhpur · Hindi preferred',muted:true}];

// ─────────────────────────────────────────────────────────────
// Sidebar — mirrors admin queue sidebar (240 px)
// ─────────────────────────────────────────────────────────────
function Sidebar() {
  const items = [
    { icon: Icon.home(),  label:'Today',     count:38, active:true, href:'/healther/opd/doctor/queue' },
    { icon: Icon.cal(),   label:'Schedule',  count:212, href:'/healther/opd/doctor/schedule' },
    { icon: Icon.users(), label:'Patients', href:'/healther/opd/doctor/patients' },
    { icon: Icon.chart(), label:'Reports',   href:'/healther/opd/doctor/reports' },
    { icon: Icon.cog(),   label:'Settings', href:'/healther/opd/doctor/settings' },
  ];
  return (
    <aside style={{
      width:240, flex:'none', background:T.surface,
      borderRight:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', height:'100%',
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

      <div style={{ flex:1, padding:'8px 12px' }}>
        {items.map(it => (
          <div key={it.label} onClick={() => { if (it.href) window.location.href = it.href; }} style={{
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

        <div style={{ height:1, background:T.borderSubtle, margin:'14px 6px' }}/>

        {/* IN-CONSULT card */}
        <div style={{ padding:'12px 12px 10px', borderRadius:10, background:T.primary50, border:`1px solid ${T.primary100}` }}>
          <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>
            <span style={{ width:6, height:6, borderRadius:'50%', background:T.primary600, animation:'mc-pulse-dot 1.2s infinite' }}/>
            <span style={{ font:`600 10px/1 ${T.font}`, color:T.primary700, letterSpacing:'0.08em', textTransform:'uppercase' }}>In consult now</span>
          </div>
          <div style={{ font:`600 13px/1.2 ${T.font}`, color:T.pText }}>{PATIENT_HEADER.displayName}</div>
          <div style={{ font:`400 11px/1.3 ${T.font}`, color:T.sText, marginTop:2 }}>10:30 slot · 4 min elapsed</div>
        </div>

        <div style={{ font:`600 10px/1 ${T.font}`, color:T.tText, letterSpacing:'0.08em', textTransform:'uppercase', margin:'18px 12px 8px' }}>Up next</div>
        <NextRow time="10:45" name="Anil Patel" cc="Fever · 4 days" tone="ready"/>
        <NextRow time="11:00" name="Lalita Khan" cc="Chest discomfort" tone="ready"/>
        <NextRow time="11:15" name="Vikash Sharma" cc="Fatigue · 1 month" tone="submitted"/>
      </div>

      <div style={{ padding:14, borderTop:`1px solid ${T.borderSubtle}`, display:'flex', alignItems:'center', gap:10 }}>
        <div style={{ width:34, height:34, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 13px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>AS</div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`500 13px/1 ${T.font}`, color:T.pText }}>Dr. Arvind Sharma</div>
          <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:3 }}>General Medicine</div>
        </div>
        <button style={{ width:30, height:30, border:'none', background:'transparent', color:T.tText, borderRadius:6, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
          {Icon.bell(16)}
        </button>
      </div>
    </aside>
  );
}

function NextRow({ time, name, cc, tone }) {
  const dot = tone==='ready' ? T.verifiedBorder : T.info;
  return (
    <div style={{ padding:'8px 12px', display:'flex', gap:10, alignItems:'flex-start', borderRadius:8, cursor:'pointer' }}>
      <span style={{ font:`600 12px/1.3 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums', width:34, flex:'none', paddingTop:1 }}>{time}</span>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`500 12.5px/1.25 ${T.font}`, color:T.pText, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{name}</div>
        <div style={{ font:`400 11px/1.3 ${T.font}`, color:T.tText, marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{cc}</div>
      </div>
      <span style={{ width:6, height:6, borderRadius:'50%', background:dot, marginTop:6, flex:'none' }}/>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Patient header (full-width, persistent under sidebar)
// ─────────────────────────────────────────────────────────────
function PatientHeader() {
  return (
    <header style={{
      background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
      padding:'14px 24px', display:'flex', gap:18, alignItems:'center',
    }}>
      <div style={{ width:44, height:44, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 16px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center', flex:'none' }}>{PATIENT_HEADER.initials}</div>

      <div style={{ minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'baseline', gap:10 }}>
          <span style={{ font:`700 20px/1.1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>{PATIENT_HEADER.displayName}</span>
          <span style={{ font:`500 14px/1 ${T.font}`, color:T.sText, fontVariantNumeric:'tabular-nums' }}>{PATIENT_HEADER.age} {PATIENT_HEADER.sex}</span>
          <span style={{ font:`400 13px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums' }}>MRN {PATIENT_HEADER.mrn}</span>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:8, flexWrap:'wrap' }}>
          {PATIENT_CHIPS.map((c, i) => (
            typeof c === 'string'
              ? <ContextChip key={i}>{c}</ContextChip>
              : <ContextChip key={i} muted={!!c.muted}>{c.text}</ContextChip>
          ))}
        </div>
      </div>

      <div style={{ marginLeft:'auto', textAlign:'right', flex:'none' }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:6, height:24, padding:'0 10px', borderRadius:999, background:T.primary100, color:T.primary700, font:`600 11px/1 ${T.font}` }}>
          <span style={{ width:6, height:6, borderRadius:'50%', background:T.primary600, animation:'mc-pulse-dot 1.2s infinite' }}/>
          In consult · encounter UH-EN-2026-04-2103-001
        </div>
        <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:8 }}>Doctor opened intake at 10:32 AM · 2 min ago</div>
      </div>
    </header>
  );
}

function ContextChip({ children, muted }) {
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', height:24, padding:'0 9px',
      borderRadius:999, background: muted ? 'transparent' : T.subtle,
      border: muted ? `1px solid ${T.borderSubtle}` : '1px solid transparent',
      color: muted ? T.tText : T.sText,
      font:`500 12px/1 ${T.font}`, whiteSpace:'nowrap',
    }}>{children}</span>
  );
}

// ─────────────────────────────────────────────────────────────
// Bottom sticky bar
// ─────────────────────────────────────────────────────────────
function currentEncounterIdForShell() {
  const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
  return meta.encounterId
    || (window.OPDBridge && window.OPDBridge.pick && window.OPDBridge.pick('encounter.encounter.id', null))
    || null;
}

function showShellToast(msg, tone) {
  let t = document.getElementById('opd-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'opd-toast';
    t.style.cssText = [
      'position:fixed','left:50%','bottom:24px','transform:translateX(-50%)',
      'z-index:99999','padding:10px 18px','border-radius:999px',
      'font:500 13px/1.3 Inter,system-ui,sans-serif',
      'box-shadow:0 4px 24px rgba(15,31,44,0.18)',
      'transition:opacity 0.2s','max-width:520px','text-align:center',
    ].join(';');
    document.body.appendChild(t);
  }
  t.style.background = tone === 'err' ? '#fef2f2' : (tone === 'ok' ? '#ecfdf5' : '#0f172a');
  t.style.color = tone === 'err' ? '#991b1b' : (tone === 'ok' ? '#065f46' : 'white');
  t.style.border = tone === 'err' ? '1px solid #fecaca' : (tone === 'ok' ? '1px solid #a7f3d0' : 'none');
  t.innerHTML = msg;
  t.style.opacity = '1';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.opacity = '0'; }, 5000);
}

function BottomBar() {
  const [signing, setSigning] = React.useState(false);
  const [signed, setSigned] = React.useState(false);

  async function onSign(ev) {
    if (signing) return;
    ev?.preventDefault?.();
    ev?.stopPropagation?.();
    const eid = currentEncounterIdForShell();
    if (!eid) {
      showShellToast('No encounter id — open via /healther/opd/doctor/consult/:id', 'err');
      return;
    }
    setSigning(true);
    try {
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(eid)}/prescription/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor: PATIENT_HEADER.doctor || 'Dr. Arvind Sharma' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
      setSigned(true);
      const link = j.magicLink || j.link;
      const linkHtml = link ? `<a href="${link}" target="_blank" style="color:inherit;text-decoration:underline">Open patient portal</a>` : '';
      showShellToast(`Signed · sent via magic link${link ? ' · ' + linkHtml : ''}`, 'ok');
    } catch (e) {
      showShellToast('Sign failed: ' + (e?.message || e), 'err');
    } finally {
      setSigning(false);
    }
  }

  return (
    <footer style={{
      flex:'none', height:72, background:T.surface, borderTop:`1px solid ${T.borderSubtle}`,
      padding:'0 24px', display:'flex', alignItems:'center', gap:14,
    }}>
      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        <span style={{ color:T.verifiedBorder, display:'inline-flex' }}>{Icon.save(14)}</span>
        <span style={{ font:`500 12px/1.2 ${T.font}`, color:T.tText }}>
          {signed ? 'Signed & sent' : 'Auto-saving'}
        </span>
        <span style={{ font:`400 12px/1.2 ${T.font}`, color:T.disabled, marginLeft:6 }}>·</span>
        <span style={{ font:`400 12px/1.2 ${T.font}`, color:T.tText }}>Recording saved locally</span>
      </div>

      <span style={{ flex:1 }}/>

      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
        <button data-opd-skip-route="true" style={{
          height:46, padding:'0 20px', borderRadius:10,
          background:'transparent', color:T.pText,
          border:`1px solid ${T.borderDefault}`, cursor:'pointer',
          font:`600 14px/1 ${T.font}`,
        }}>Save draft</button>

        <button onClick={onSign} disabled={signing} data-opd-skip-route="true" data-action="doctor:sign-handled" style={{
          display:'inline-flex', alignItems:'center', gap:10,
          height:52, padding:'0 22px 0 20px', borderRadius:12,
          background: signing ? T.disabled : T.primary600, color:'#fff', border:'none',
          cursor: signing ? 'wait' : 'pointer',
          font:`600 15px/1 ${T.font}`,
          boxShadow:'0 4px 12px rgba(15, 109, 140, 0.25)',
        }}>
          <span style={{ display:'inline-flex' }}>{Icon.signature(18)}</span>
          {signing ? 'Signing…' : (signed ? 'Signed · Re-send' : 'Sign & send to patient')}
          <span style={{ display:'inline-flex', opacity:0.7, marginLeft:4 }}>{Icon.arrowR(12)}</span>
        </button>
      </div>
    </footer>
  );
}

// Section label primitives — used by all three columns
function FieldLabel({ children, style }) {
  return (
    <div style={{
      font:`600 10.5px/1 ${T.font}`, color:T.tText,
      letterSpacing:'0.08em', textTransform:'uppercase',
      marginBottom:6, ...style,
    }}>{children}</div>
  );
}

function ColumnFrame({ children, style }) {
  return (
    <div className="scroll" style={{
      background:T.surface, borderRadius:14, border:`1px solid ${T.borderSubtle}`,
      display:'flex', flexDirection:'column', minWidth:0, overflow:'hidden',
      ...style,
    }}>
      {children}
    </div>
  );
}

function ColumnHeader({ children, style }) {
  return (
    <div style={{
      padding:'14px 18px 12px', borderBottom:`1px solid ${T.borderSubtle}`,
      display:'flex', alignItems:'center', gap:10, flex:'none', ...style,
    }}>{children}</div>
  );
}

Object.assign(window, { T, Icon, Sidebar, PatientHeader, BottomBar, FieldLabel, ColumnFrame, ColumnHeader });
