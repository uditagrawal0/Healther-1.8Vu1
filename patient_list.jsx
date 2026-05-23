/* Doctor Mobile — Patient List ("between rounds" companion) */

const { useState: useS } = React;

const PATIENTS = [
  {
    bed: '12', name: 'Ramesh Kumar Sharma', age: 58, sex: 'M',
    status: 'Day 3 — improving, AI draft ready for review',
    chips: [{ variant: 'ai', icon: 'sparkles', label: '1 pending approval' }],
    attention: 'amber', day: 3,
  },
  {
    bed: '15', name: 'Lakshmi Devi', age: 71, sex: 'F',
    status: 'Day 5 — fever returned overnight, possible line infection',
    chips: [
      { variant: 'critical', icon: 'alert-triangle', label: 'Flagged by nurse' },
      { variant: 'critical', icon: 'activity', label: 'Vitals spike' },
    ],
    attention: 'red', day: 5,
  },
  {
    bed: '18', name: 'Mohammed Rafiq', age: 45, sex: 'M',
    status: 'Day 2 — 2 events pending sign-off from yesterday',
    chips: [{ variant: 'ai', icon: 'sparkles', label: '2 pending' }],
    attention: 'amber', day: 2,
  },
  {
    bed: '09', name: 'Sunita Joshi', age: 62, sex: 'F',
    status: 'Day 4 — stable, dietary review completed',
    chips: [{ variant: 'verified', icon: 'check-circle', label: 'Stable' }],
    attention: null, day: 4,
  },
  {
    bed: '11', name: 'Anil Verma', age: 55, sex: 'M',
    status: 'Day 6 — discharge planned tomorrow',
    chips: [{ variant: 'info', icon: 'calendar', label: 'Discharge tomorrow' }],
    attention: null, day: 6,
  },
  {
    bed: '14', name: 'Kavita Singh', age: 38, sex: 'F',
    status: 'Day 1 — admission workup in progress',
    chips: [{ variant: 'info', icon: 'clipboard', label: 'New admission' }],
    attention: null, day: 1,
  },
  {
    bed: '20', name: 'Rajesh Iyer', age: 67, sex: 'M',
    status: 'Day 7 — awaiting histopath report',
    chips: [{ variant: 'warning', icon: 'clock', label: 'Awaiting results' }],
    attention: null, day: 7,
  },
  {
    bed: '22', name: 'Fatima Begum', age: 74, sex: 'F',
    status: 'Day 2 — improving, afebrile 24h',
    chips: [{ variant: 'verified', icon: 'check-circle', label: 'Stable' }],
    attention: null, day: 2,
  },
];

/* ---------------- Status bar (iOS-style) ---------------- */
function StatusBar() {
  return (
    <div style={{
      height: 44, padding: '0 24px', display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', background: 'var(--bg-canvas)',
      fontSize: 15, fontWeight: 600, color: 'var(--text-primary)',
      fontVariantNumeric: 'tabular-nums', flex: 'none',
    }}>
      <span>7:42</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {/* signal */}
        <svg width="17" height="11" viewBox="0 0 17 11" fill="none">
          <rect x="0" y="8"  width="3" height="3" rx="0.5" fill="currentColor"/>
          <rect x="4.5" y="5.5" width="3" height="5.5" rx="0.5" fill="currentColor"/>
          <rect x="9" y="3" width="3" height="8" rx="0.5" fill="currentColor"/>
          <rect x="13.5" y="0" width="3" height="11" rx="0.5" fill="currentColor"/>
        </svg>
        {/* wifi */}
        <svg width="15" height="11" viewBox="0 0 15 11" fill="none">
          <path d="M7.5 10.2a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4zM3.2 6.2a6 6 0 018.6 0l-1.2 1.2a4.3 4.3 0 00-6.2 0L3.2 6.2zM.5 3.5a9.9 9.9 0 0114 0l-1.2 1.2a8.2 8.2 0 00-11.6 0L.5 3.5z" fill="currentColor"/>
        </svg>
        {/* battery */}
        <svg width="25" height="11" viewBox="0 0 25 11" fill="none">
          <rect x="0.5" y="0.5" width="21" height="10" rx="2.5" stroke="currentColor" opacity="0.4"/>
          <rect x="2" y="2" width="18" height="7" rx="1.5" fill="currentColor"/>
          <rect x="22.5" y="3.5" width="1.5" height="4" rx="0.5" fill="currentColor" opacity="0.4"/>
        </svg>
      </div>
    </div>
  );
}

/* ---------------- Header ---------------- */
function Header({ onSettings }) {
  return (
    <div style={{
      padding: '12px 20px 16px', background: 'var(--bg-canvas)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
    }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{
          fontSize: 22, lineHeight: '28px', fontWeight: 600, letterSpacing: '-0.01em',
          color: 'var(--text-primary)',
        }}>
          Good morning, Dr. Sharma
        </div>
        <div style={{
          marginTop: 4, fontSize: 14, lineHeight: '20px', color: 'var(--text-secondary)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          Ward 3B · 8 patients assigned
        </div>
      </div>
      <button
        onClick={onSettings}
        aria-label="Filters and settings"
        style={{
          width: 40, height: 40, borderRadius: 10, border: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', cursor: 'pointer', color: 'var(--text-primary)', flex: 'none',
        }}>
        <HIcon name="sliders-horizontal" size={18} strokeWidth={1.9}/>
      </button>
    </div>
  );
}

/* ---------------- Filter chips ---------------- */
function FilterChips({ value, onChange, counts }) {
  const options = [
    { id: 'attention', label: 'Needs attention', count: counts.attention },
    { id: 'all',       label: 'All',             count: counts.all },
    { id: 'stable',    label: 'Stable',          count: counts.stable },
  ];
  return (
    <div style={{
      display: 'flex', gap: 8, padding: '0 20px 14px',
      overflowX: 'auto', scrollbarWidth: 'none',
    }}>
      {options.map(o => {
        const active = o.id === value;
        return (
          <button key={o.id} onClick={() => onChange(o.id)} style={{
            height: 36, padding: '0 14px', borderRadius: 999,
            border: `1px solid ${active ? 'var(--primary-600)' : 'var(--border-subtle)'}`,
            background: active ? 'var(--primary-600)' : 'var(--bg-surface)',
            color: active ? '#fff' : 'var(--text-primary)',
            fontSize: 14, fontWeight: 600, fontFamily: 'inherit',
            whiteSpace: 'nowrap', cursor: 'pointer', display: 'inline-flex',
            alignItems: 'center', gap: 6, flex: 'none',
            letterSpacing: '-0.005em',
          }}>
            <span>{o.label}</span>
            <span style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              minWidth: 20, height: 20, padding: '0 6px', borderRadius: 999,
              background: active ? 'rgba(255,255,255,0.22)' : 'var(--bg-subtle)',
              color: active ? '#fff' : 'var(--text-secondary)',
              fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums',
            }}>
              {o.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Attention rail (right-edge accent) ---------------- */
function AttentionRail({ kind }) {
  if (!kind) {
    // reserve the same width so cards stay aligned
    return <div style={{ width: 4, flex: 'none' }}/>;
  }
  const color = kind === 'red' ? 'var(--critical-600)' : 'var(--ai-border)';
  const pulse = kind === 'red';
  return (
    <div style={{
      width: 4, flex: 'none', borderRadius: 999, background: color, alignSelf: 'stretch',
      animation: pulse ? 'healtherPulse 1.4s ease-in-out infinite' : 'none',
    }}/>
  );
}

/* ---------------- Patient card ---------------- */
function PatientCard({ p, onOpen }) {
  const [hover, setHover] = useS(false);
  const bg = hover ? 'var(--bg-subtle)' : 'var(--bg-surface)';
  const bedAccent = p.attention === 'red'
    ? { fg: 'var(--critical-600)', bg: 'var(--critical-bg)' }
    : p.attention === 'amber'
      ? { fg: 'var(--ai-text)', bg: 'var(--ai-chip-bg)' }
      : { fg: 'var(--text-primary)', bg: 'var(--bg-subtle)' };

  return (
    <button
      onClick={onOpen}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: '100%', textAlign: 'left', padding: 0, cursor: 'pointer',
        background: bg, border: '1px solid var(--border-subtle)', borderRadius: 14,
        display: 'flex', alignItems: 'stretch', gap: 0, fontFamily: 'inherit',
        transition: 'background 140ms ease-out',
        overflow: 'hidden',
      }}>
      {/* Bed tile */}
      <div style={{
        width: 64, flex: 'none',
        background: bedAccent.bg, color: bedAccent.fg,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '14px 0', gap: 2,
      }}>
        <div style={{
          fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
          opacity: 0.7,
        }}>BED</div>
        <div style={{
          fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em',
          fontVariantNumeric: 'tabular-nums', lineHeight: 1,
        }}>
          {p.bed}
        </div>
      </div>

      {/* Main content */}
      <div style={{ flex: 1, minWidth: 0, padding: '14px 12px 14px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Top row: name + age/sex */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
          <div style={{
            fontSize: 15, fontWeight: 600, color: 'var(--text-primary)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1,
            letterSpacing: '-0.005em',
          }}>
            {p.name}
          </div>
          <div style={{
            fontSize: 13, color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums',
            fontWeight: 500, flex: 'none',
          }}>
            {p.age}{p.sex}
          </div>
        </div>

        {/* Middle row: status */}
        <div style={{
          fontSize: 13, lineHeight: '18px', color: 'var(--text-secondary)',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}>
          {p.status}
        </div>

        {/* Bottom row: chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {p.chips.map((c, i) => (
            <Chip key={i} variant={c.variant} icon={c.icon} size="sm">
              {c.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* Attention rail */}
      <div style={{ padding: '10px 10px 10px 0', display: 'flex' }}>
        <AttentionRail kind={p.attention}/>
      </div>
    </button>
  );
}

/* ---------------- Bottom tab bar ---------------- */
function BottomTabs({ tab, setTab }) {
  const tabs = [
    { id: 'patients', label: 'Patients', icon: 'users',    badge: null },
    { id: 'pending',  label: 'Pending',  icon: 'sparkles', badge: 3 },
    { id: 'search',   label: 'Search',   icon: 'search',   badge: null },
    { id: 'profile',  label: 'Profile',  icon: 'user',     badge: null },
  ];
  return (
    <div style={{
      flex: 'none', background: '#fff', borderTop: '1px solid var(--border-subtle)',
      paddingBottom: 24 /* home indicator area */,
    }}>
      <div style={{ height: 60, display: 'flex' }}>
        {tabs.map(t => {
          const active = tab === t.id;
          return (
            <button key={t.id} onClick={() => setTab(t.id)} style={{
              flex: 1, border: 0, background: 'transparent', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              gap: 4, color: active ? 'var(--primary-600)' : 'var(--text-tertiary)',
              fontFamily: 'inherit', position: 'relative',
            }}>
              <div style={{ position: 'relative', lineHeight: 0 }}>
                <HIcon name={t.icon} size={22} strokeWidth={active ? 2.1 : 1.75}/>
                {t.badge != null && (
                  <span style={{
                    position: 'absolute', top: -6, right: -10,
                    minWidth: 18, height: 18, padding: '0 5px',
                    background: 'var(--critical-600)', color: '#fff',
                    borderRadius: 999, fontSize: 11, fontWeight: 700,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    border: '2px solid #fff',
                    fontVariantNumeric: 'tabular-nums',
                  }}>{t.badge}</span>
                )}
              </div>
              <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '-0.005em' }}>
                {t.label}
              </span>
            </button>
          );
        })}
      </div>
      {/* home indicator */}
      <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
        <div style={{ width: 134, height: 5, borderRadius: 999, background: '#0F1F2C' }}/>
      </div>
    </div>
  );
}

/* ---------------- Summary banner (subtle context above list) ---------------- */
function SummaryBanner() {
  return (
    <div style={{
      margin: '0 20px 12px', padding: '10px 12px',
      background: 'var(--ai-bg)', border: '1px solid #EBD5A8',
      borderLeft: '3px solid var(--ai-border)',
      borderRadius: 10,
      display: 'flex', alignItems: 'center', gap: 10,
    }}>
      <HIcon name="sparkles" size={16} color="var(--ai-text)" strokeWidth={2}/>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-text)', flex: 1, lineHeight: '18px' }}>
        3 patients need attention · 4 overnight drafts to sign
      </div>
    </div>
  );
}

/* ---------------- App ---------------- */
function App() {
  const [tab, setTab] = useS('patients');
  const [filter, setFilter] = useS(() => {
    try { return localStorage.getItem('healther_list_filter') || 'attention'; } catch (e) { return 'attention'; }
  });
  React.useEffect(() => {
    try { localStorage.setItem('healther_list_filter', filter); } catch (e) {}
  }, [filter]);

  const counts = {
    attention: PATIENTS.filter(p => p.attention).length,
    all: PATIENTS.length,
    stable: PATIENTS.filter(p => !p.attention).length,
  };

  const filtered = filter === 'attention'
    ? PATIENTS.filter(p => p.attention)
    : filter === 'stable'
      ? PATIENTS.filter(p => !p.attention)
      : PATIENTS;

  return (
    <>
      <StatusBar/>
      <div style={{ flex: 'none', background: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-subtle)' }}>
        <Header onSettings={() => {}}/>
        <FilterChips value={filter} onChange={setFilter} counts={counts}/>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-canvas)' }}>
        <div style={{ padding: '14px 0 20px' }}>
          {filter === 'attention' && <SummaryBanner/>}
          <div style={{
            padding: '0 20px', display: 'flex', flexDirection: 'column', gap: 10,
          }}>
            {filtered.map(p => (
              <PatientCard key={p.bed} p={p} onOpen={() => {}}/>
            ))}
          </div>

          {filter === 'attention' && (
            <div style={{
              marginTop: 18, padding: '0 20px',
              fontSize: 12, fontWeight: 500, color: 'var(--text-tertiary)',
              textTransform: 'uppercase', letterSpacing: '0.08em',
            }}>
              Showing {counts.attention} of {counts.all} · Tap "All" to see ward
            </div>
          )}
        </div>
      </div>

      <BottomTabs tab={tab} setTab={setTab}/>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
