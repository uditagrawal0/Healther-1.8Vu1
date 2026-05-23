/* Trends view — vitals, medication timeline, symptom heatmap */

const { useState, useEffect, useMemo, useRef } = React;

/* ---------- Compact patient header (trends) ---------- */
function TrendsTopBar() {
  const tabs = ['Patient', 'Rounds', 'Orders', 'Notes', 'Trends', 'History'];
  const [view, setView] = useState('Trends');
  return (
    <div style={{
      height: 56, display: 'flex', alignItems: 'center',
      padding: '0 20px', gap: 20,
      background: 'rgba(255,255,255,0.9)',
      backdropFilter: 'saturate(140%) blur(8px)',
      borderBottom: '1px solid var(--border-subtle)',
      position: 'sticky', top: 0, zIndex: 5,
    }}>
      <div style={{ display:'flex', alignItems:'center', gap: 8, paddingRight: 8 }}>
        <HIcon name="activity" size={22} color="var(--primary-600)" strokeWidth={2.25}/>
        <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: '-0.02em', color: 'var(--primary-700)' }}>healther</span>
        <span style={{ fontWeight: 600, fontSize: 12, letterSpacing: '.12em', color: 'var(--primary-600)', marginLeft: 2 }}>IPD</span>
      </div>
      <div style={{ flex: 1, display: 'flex', gap: 4 }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setView(t)} style={{
            height: 40, padding: '0 14px', border: 0,
            background: view === t ? 'var(--primary-50)' : 'transparent',
            color: view === t ? 'var(--primary-700)' : 'var(--text-secondary)',
            fontWeight: 600, fontSize: 14, borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
          }}>{t}</button>
        ))}
      </div>
      <Button variant="primary" icon="mic" size="md">Record round</Button>
    </div>
  );
}

/* ---------- Collapsed patient header ---------- */
function CollapsedHeader() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 18,
      padding: '10px 28px',
      background: 'var(--bg-surface)',
      borderBottom: '1px solid var(--border-subtle)',
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: 999, background: 'var(--primary-50)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--primary-700)', fontWeight: 600, fontSize: 13, flex: 'none',
      }}>RS</div>
      <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.005em' }}>Ramesh Kumar Sharma</div>
      <div style={{ display:'flex', gap: 12, fontSize: 13, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
        <span>58 / M</span><span>·</span>
        <span>Bed 12 · Ward 3B</span><span>·</span>
        <span>Day 3 of admission</span><span>·</span>
        <span>CAP</span>
      </div>
      <div style={{ flex: 1 }}/>
      <AllergyBadge/>
      <button style={{
        height: 34, padding: '0 12px', border: '1px solid var(--border-default)',
        background: 'var(--bg-surface)', borderRadius: 8, cursor: 'pointer',
        fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display:'inline-flex',
        alignItems:'center', gap: 6, fontFamily: 'inherit',
      }}>
        <HIcon name="chevron-down" size={14}/> Expand
      </button>
    </div>
  );
}

/* ---------- Segmented range selector ---------- */
function RangeSelector({ value, onChange }) {
  const opts = [
    { id: '24h',  label: 'Last 24h' },
    { id: '3d',   label: 'Last 3 days' },
    { id: 'all',  label: 'Full admission' },
  ];
  return (
    <div style={{
      display: 'inline-flex', padding: 3, background: 'var(--bg-subtle)',
      border: '1px solid var(--border-subtle)', borderRadius: 10, gap: 2,
    }}>
      {opts.map(o => (
        <button key={o.id} onClick={() => onChange(o.id)} style={{
          height: 32, padding: '0 14px', border: 0,
          background: value === o.id ? 'var(--bg-surface)' : 'transparent',
          color: value === o.id ? 'var(--text-primary)' : 'var(--text-secondary)',
          boxShadow: value === o.id ? 'var(--shadow-sm)' : 'none',
          fontSize: 13, fontWeight: 600, borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
          letterSpacing: '-0.005em',
        }}>{o.label}</button>
      ))}
    </div>
  );
}

/* ---------- Section container ---------- */
function Section({ icon, title, subtitle, right, children }) {
  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
      borderRadius: 14, overflow: 'hidden',
    }}>
      <div style={{
        display:'flex', alignItems:'center', gap: 12,
        padding: '14px 20px', borderBottom: '1px solid var(--border-subtle)',
      }}>
        <div style={{
          width: 32, height: 32, borderRadius: 8,
          background: 'var(--primary-50)', color: 'var(--primary-700)',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <HIcon name={icon} size={18} strokeWidth={2}/>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 600, letterSpacing:'-0.005em' }}>{title}</div>
          {subtitle && <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 1 }}>{subtitle}</div>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

/* ---------- AI narration inline card ---------- */
function AINarration({ children, flag }) {
  return (
    <div style={{
      background: 'var(--ai-bg)',
      borderLeft: '4px solid var(--ai-border)',
      borderTop: '1px solid var(--border-subtle)',
      padding: '14px 20px',
      display: 'flex', gap: 14, alignItems: 'flex-start',
    }}>
      <div style={{ paddingTop: 2 }}>
        <Chip variant="ai" icon="sparkles" size="sm">AI insight</Chip>
      </div>
      <div style={{ flex: 1, fontSize: 14, lineHeight: '22px', color: 'var(--text-primary)' }}>
        {children}
      </div>
      {flag && (
        <Chip variant="warning" icon="alert-circle" size="sm">{flag}</Chip>
      )}
    </div>
  );
}

/* ========== CHART 1: VITALS ========== */

// 13 points across 3 days (every ~6h). Day 1 morning → Day 3 evening (now).
// t in hours from admission (0h = Day 1 06:00). 66h = Day 3 evening "now".
const VITALS = [
  // t(h), label,            temp, spo2, hr
  [0,  'D1 06:00', 39.2, 92, 110],
  [6,  'D1 12:00', 39.0, 92, 106],
  [12, 'D1 18:00', 38.8, 93,  98],
  [18, 'D2 00:00', 38.6, 93,  96],
  [24, 'D2 06:00', 38.4, 94,  94],
  [30, 'D2 12:00', 38.3, 94,  92],
  [36, 'D2 18:00', 38.1, 95,  90],
  [42, 'D3 00:00', 38.0, 95,  88],
  [48, 'D3 06:00', 37.8, 95,  88],
  [54, 'D3 12:00', 37.7, 96,  86],
  [60, 'D3 18:00', 37.6, 96,  84],
];

function VitalsChart() {
  const W = 1180, H = 240;
  const M = { t: 18, r: 24, b: 42, l: 56 };
  const innerW = W - M.l - M.r;
  const innerH = H - M.t - M.b;

  const tMin = 0, tMax = 60;
  // left axis: Temp 37.0 – 39.5
  const yTempMin = 37.0, yTempMax = 39.5;
  // right axis: shared for SpO2 (88–100) and HR (70–120) — drawn as SpO2 (secondary)
  const ySpO2Min = 88, ySpO2Max = 100;
  const yHRMin = 70, yHRMax = 120;

  const x = t => M.l + (t - tMin) / (tMax - tMin) * innerW;
  const yTemp = v => M.t + (1 - (v - yTempMin) / (yTempMax - yTempMin)) * innerH;
  const ySpO2 = v => M.t + (1 - (v - ySpO2Min) / (ySpO2Max - ySpO2Min)) * innerH;
  const yHR   = v => M.t + (1 - (v - yHRMin) / (yHRMax - yHRMin)) * innerH;

  const path = (yfn, idx) => VITALS.map((r, i) =>
    (i === 0 ? 'M' : 'L') + x(r[0]).toFixed(1) + ' ' + yfn(r[idx]).toFixed(1)
  ).join(' ');

  const temps = VITALS.map(r => [x(r[0]), yTemp(r[2])]);
  const spo2s = VITALS.map(r => [x(r[0]), ySpO2(r[3])]);
  const hrs   = VITALS.map(r => [x(r[0]), yHR(r[4])]);

  // day dividers
  const days = [
    { t: 0,  label: 'Day 1' },
    { t: 24, label: 'Day 2' },
    { t: 48, label: 'Day 3' },
  ];
  // x ticks every 12h
  const xTicks = [0, 12, 24, 36, 48, 60];
  const xLabel = t => {
    const d = Math.floor(t / 24) + 1;
    const h = t % 24;
    return `D${d} ${String(h).padStart(2,'0')}:00`;
  };

  const TEMP = '#C8342B';     // critical-600 (red-orange for fever)
  const SPO2 = 'var(--primary-600)';
  const HR   = '#7E4FC7';     // muted purple

  return (
    <div style={{ padding: '18px 20px 8px' }}>
      {/* Legend + latest values */}
      <div style={{ display:'flex', gap: 24, alignItems:'center', marginBottom: 8 }}>
        <LegendDot color={TEMP} label="Temperature" value="37.6" unit="°C" delta="−1.6 °C" deltaGood/>
        <LegendDot color="var(--primary-600)" label="SpO₂" value="96" unit="%" delta="+4 %" deltaGood/>
        <LegendDot color={HR} label="Heart rate" value="84" unit="bpm" delta="−26 bpm" deltaGood/>
        <div style={{ flex: 1 }}/>
        <div style={{ display:'flex', alignItems:'center', gap: 8, fontSize: 12, color:'var(--text-tertiary)' }}>
          <span style={{ display:'inline-block', width: 10, height: 2, background:'var(--text-tertiary)' }}/>
          Normal range
        </div>
      </div>

      <svg width={W} height={H} style={{ display: 'block' }}>
        {/* grid + y axis (temp left) */}
        {[37.0, 37.5, 38.0, 38.5, 39.0, 39.5].map(v => (
          <g key={'g'+v}>
            <line x1={M.l} x2={W - M.r} y1={yTemp(v)} y2={yTemp(v)}
              stroke="var(--border-subtle)" strokeWidth="1"/>
            <text x={M.l - 8} y={yTemp(v) + 4} textAnchor="end"
              style={{ fontSize: 11, fill: 'var(--text-tertiary)', fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}>
              {v.toFixed(1)}
            </text>
          </g>
        ))}

        {/* right axis: SpO2 scale */}
        {[88, 92, 96, 100].map(v => (
          <text key={'r'+v} x={W - M.r + 8} y={ySpO2(v) + 4}
            style={{ fontSize: 11, fill: 'var(--text-tertiary)', fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}>
            {v}
          </text>
        ))}

        {/* normal range band for Temp (36.5-37.5) — shaded below */}
        <rect x={M.l} y={yTemp(37.5)} width={innerW} height={(M.t + innerH) - yTemp(37.5)}
          fill="#EAF6F0" opacity="0.55"/>

        {/* day dividers */}
        {days.map((d, i) => i > 0 && (
          <line key={'dd'+d.t} x1={x(d.t)} x2={x(d.t)} y1={M.t} y2={M.t + innerH}
            stroke="var(--border-subtle)" strokeDasharray="2 3" strokeWidth="1"/>
        ))}

        {/* day labels (top) */}
        {days.map((d, i) => {
          const nextT = days[i+1]?.t ?? 66;
          const mid = (d.t + nextT) / 2;
          return (
            <text key={'dl'+d.t} x={x(mid)} y={M.t - 4} textAnchor="middle"
              style={{ fontSize: 10, fill: 'var(--text-tertiary)', fontWeight: 600, letterSpacing: '0.08em', fontFamily: 'inherit' }}>
              {d.label.toUpperCase()}
            </text>
          );
        })}

        {/* x ticks */}
        {xTicks.map(t => (
          <g key={'xt'+t}>
            <line x1={x(t)} x2={x(t)} y1={M.t + innerH} y2={M.t + innerH + 4}
              stroke="var(--border-default)" strokeWidth="1"/>
            <text x={x(t)} y={M.t + innerH + 18} textAnchor="middle"
              style={{ fontSize: 11, fill: 'var(--text-tertiary)', fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}>
              {String(t % 24).padStart(2,'0')}:00
            </text>
          </g>
        ))}

        {/* axis spine */}
        <line x1={M.l} x2={W - M.r} y1={M.t + innerH} y2={M.t + innerH}
          stroke="var(--border-default)" strokeWidth="1"/>

        {/* axis titles */}
        <text x={16} y={M.t + innerH/2} transform={`rotate(-90, 16, ${M.t + innerH/2})`} textAnchor="middle"
          style={{ fontSize: 10, fill: 'var(--text-tertiary)', fontWeight: 600, letterSpacing: '0.08em', fontFamily: 'inherit' }}>
          TEMP (°C)
        </text>
        <text x={W - 10} y={M.t + innerH/2} transform={`rotate(90, ${W - 10}, ${M.t + innerH/2})`} textAnchor="middle"
          style={{ fontSize: 10, fill: 'var(--text-tertiary)', fontWeight: 600, letterSpacing: '0.08em', fontFamily: 'inherit' }}>
          SpO₂ / HR
        </text>

        {/* Lines */}
        <path d={path(v => yTemp(v), 2)} stroke={TEMP} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <path d={path(v => ySpO2(v), 3)} stroke="var(--primary-600)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <path d={path(v => yHR(v), 4)}   stroke={HR} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>

        {/* Points */}
        {temps.map(([cx,cy],i) => (
          <circle key={'t'+i} cx={cx} cy={cy} r="3" fill="#fff" stroke={TEMP} strokeWidth="1.5"/>
        ))}
        {spo2s.map(([cx,cy],i) => (
          <circle key={'s'+i} cx={cx} cy={cy} r="3" fill="#fff" stroke="var(--primary-600)" strokeWidth="1.5"/>
        ))}
        {hrs.map(([cx,cy],i) => (
          <circle key={'h'+i} cx={cx} cy={cy} r="3" fill="#fff" stroke={HR} strokeWidth="1.5"/>
        ))}

        {/* Latest point emphasis */}
        <circle cx={temps[temps.length-1][0]} cy={temps[temps.length-1][1]} r="5" fill={TEMP}/>
        <circle cx={spo2s[spo2s.length-1][0]} cy={spo2s[spo2s.length-1][1]} r="5" fill="var(--primary-600)"/>
        <circle cx={hrs[hrs.length-1][0]}   cy={hrs[hrs.length-1][1]}   r="5" fill={HR}/>

        {/* "Now" label at end */}
        <text x={temps[temps.length-1][0] + 10} y={temps[temps.length-1][1] + 4}
          style={{ fontSize: 11, fill: TEMP, fontWeight: 700, fontFamily: 'inherit', fontVariantNumeric:'tabular-nums' }}>
          37.6
        </text>
        <text x={spo2s[spo2s.length-1][0] + 10} y={spo2s[spo2s.length-1][1] + 4}
          style={{ fontSize: 11, fill: 'var(--primary-600)', fontWeight: 700, fontFamily: 'inherit', fontVariantNumeric:'tabular-nums' }}>
          96
        </text>
        <text x={hrs[hrs.length-1][0] + 10} y={hrs[hrs.length-1][1] + 4}
          style={{ fontSize: 11, fill: HR, fontWeight: 700, fontFamily: 'inherit', fontVariantNumeric:'tabular-nums' }}>
          84
        </text>
      </svg>
    </div>
  );
}

function LegendDot({ color, label, value, unit, delta, deltaGood }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap: 8 }}>
      <span style={{ width: 10, height: 10, background: color, borderRadius: 3, flex: 'none' }}/>
      <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        {value}<span style={{ fontWeight: 500, color: 'var(--text-secondary)', marginLeft: 2 }}>{unit}</span>
      </span>
      {delta && (
        <span style={{
          fontSize: 11, fontWeight: 600, fontVariantNumeric: 'tabular-nums',
          color: deltaGood ? 'var(--verified-text)' : 'var(--critical-600)',
          background: deltaGood ? 'var(--verified-chip-bg)' : 'var(--critical-bg)',
          padding: '2px 6px', borderRadius: 4,
        }}>{delta}</span>
      )}
    </div>
  );
}

/* ========== CHART 2: MEDICATION TIMELINE ========== */

const MEDS = [
  {
    name: 'Inj. Ceftriaxone 1 g IV BD',
    tag: 'Antibiotic',
    icon: 'pill',
    type: 'continuous',
    start: 0, end: 60,     // Day 1 06:00 → now (Day 3 18:00)
    projectedEnd: 108,     // extends 2 more days
  },
  {
    name: 'Tab. Paracetamol 650 mg SOS',
    tag: 'Antipyretic',
    icon: 'thermometer',
    type: 'prn',
    doses: [2, 8, 14, 20,  28, 34, 42,  54], // D1×4, D2×3, D3×1
  },
  {
    name: 'Neb. Salbutamol QID',
    tag: 'Bronchodilator',
    icon: 'wind',
    type: 'scheduled',
    blocks: [
      // 4 regular bars per day from Day 2 onwards (start Day 2 morning)
      {s: 24, e: 25}, {s: 30, e: 31}, {s: 36, e: 37}, {s: 42, e: 43},
      {s: 48, e: 49}, {s: 54, e: 55}, {s: 60, e: 61},
    ],
  },
  {
    name: 'Syp. Ambroxol 10 ml TDS',
    tag: 'Mucolytic',
    icon: 'droplet',
    type: 'new',
    start: 60, end: 60, projectedEnd: 108,  // starts today
  },
];

function MedsTimeline() {
  const rowH = 44;
  const nameColW = 240;
  const H = MEDS.length * rowH + 54; // header row + rows
  const W = 1180;
  const M = { t: 30, r: 24, b: 12, l: nameColW };
  const innerW = W - M.l - M.r;
  const tMin = 0, tMax = 108; // show projection to +2 days
  const nowT = 60;
  const x = t => M.l + (t - tMin) / (tMax - tMin) * innerW;

  const days = [
    { t: 0,   label: 'Day 1' },
    { t: 24,  label: 'Day 2' },
    { t: 48,  label: 'Day 3 (today)' },
    { t: 72,  label: 'Day 4 (plan)' },
    { t: 96,  label: 'Day 5 (plan)' },
  ];

  return (
    <div style={{ padding: '14px 20px 18px' }}>
      <svg width={W} height={H} style={{ display:'block' }}>
        {/* Day header bar */}
        {days.map((d, i) => {
          const nextT = days[i+1]?.t ?? tMax;
          const w = x(nextT) - x(d.t);
          const isPlan = d.t >= 72;
          const isToday = d.t === 48;
          return (
            <g key={'dh'+d.t}>
              <rect x={x(d.t)} y={2} width={w} height={22}
                fill={isToday ? 'var(--primary-50)' : isPlan ? '#F8FAFB' : 'var(--bg-subtle)'}
                stroke="var(--border-subtle)" strokeWidth="1"/>
              <text x={x(d.t) + w/2} y={17} textAnchor="middle"
                style={{ fontSize: 11, fill: isToday ? 'var(--primary-700)' : 'var(--text-tertiary)',
                  fontWeight: 600, letterSpacing: '0.04em', fontFamily:'inherit' }}>
                {d.label.toUpperCase()}
              </text>
            </g>
          );
        })}

        {/* Row separators */}
        {MEDS.map((m, i) => (
          <line key={'rs'+i} x1={0} x2={W} y1={M.t + rowH * i} y2={M.t + rowH * i}
            stroke="var(--border-subtle)" strokeWidth="1"/>
        ))}

        {/* Med labels (left column) */}
        {MEDS.map((m, i) => {
          const cy = M.t + rowH * i + rowH/2;
          const tagColor = {
            'Antibiotic': 'var(--primary-600)',
            'Antipyretic': '#C8342B',
            'Bronchodilator': '#2E9D6B',
            'Mucolytic': '#7E4FC7',
          }[m.tag];
          return (
            <g key={'ml'+i}>
              <foreignObject x={16} y={cy - 18} width={nameColW - 24} height={40}>
                <div xmlns="http://www.w3.org/1999/xhtml" style={{
                  display:'flex', alignItems:'center', gap: 10, height: '100%', fontFamily:'inherit',
                }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 6,
                    background: tagColor, opacity: 0.12, display:'flex',
                    alignItems:'center', justifyContent:'center', flex:'none', position:'relative',
                  }}>
                    <div style={{ position:'absolute', inset: 0, display:'flex', alignItems:'center', justifyContent:'center', color: tagColor }}>
                      <HIcon name={m.icon} size={15} strokeWidth={2}/>
                    </div>
                  </div>
                  <div style={{ minWidth: 0, overflow:'hidden' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)',
                      whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', letterSpacing:'-0.005em' }}>{m.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 1 }}>{m.tag}</div>
                  </div>
                </div>
              </foreignObject>
            </g>
          );
        })}

        {/* Bars */}
        {MEDS.map((m, i) => {
          const y = M.t + rowH * i + rowH/2;
          const barH = 14;
          return (
            <g key={'bar'+i}>
              {m.type === 'continuous' && (
                <>
                  <rect x={x(m.start)} y={y - barH/2} width={x(m.end) - x(m.start)} height={barH}
                    fill="var(--primary-600)" rx="3"/>
                  {/* projected extension (dashed) */}
                  <rect x={x(m.end)} y={y - barH/2} width={x(m.projectedEnd) - x(m.end)} height={barH}
                    fill="var(--primary-100)" stroke="var(--primary-600)" strokeWidth="1"
                    strokeDasharray="4 3" rx="3"/>
                </>
              )}
              {m.type === 'prn' && m.doses.map((t, j) => (
                <g key={'d'+j}>
                  <line x1={x(t)} x2={x(t)} y1={y - 9} y2={y + 9}
                    stroke="#C8342B" strokeWidth="2" strokeLinecap="round"/>
                  <circle cx={x(t)} cy={y} r="3.5" fill="#C8342B"/>
                </g>
              ))}
              {m.type === 'scheduled' && m.blocks.map((b, j) => (
                <rect key={'sb'+j} x={x(b.s)} y={y - barH/2} width={Math.max(x(b.e) - x(b.s), 6)} height={barH}
                  fill="#2E9D6B" rx="3"/>
              ))}
              {m.type === 'new' && (
                <>
                  <circle cx={x(m.start)} cy={y} r="5" fill="#7E4FC7"/>
                  <rect x={x(m.start)} y={y - barH/2} width={x(m.projectedEnd) - x(m.start)} height={barH}
                    fill="#7E4FC7" fillOpacity="0.14" stroke="#7E4FC7" strokeWidth="1"
                    strokeDasharray="4 3" rx="3"/>
                  <text x={x(m.start) + 10} y={y - barH/2 - 4}
                    style={{ fontSize: 10, fill: '#7E4FC7', fontWeight: 700, letterSpacing: '0.04em', fontFamily:'inherit' }}>
                    NEW TODAY
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* "Today" line — drawn last to overlay */}
        <line x1={x(nowT)} x2={x(nowT)} y1={M.t - 4} y2={H - 4}
          stroke="#C8342B" strokeWidth="1.5" strokeDasharray="5 4"/>
        <rect x={x(nowT) - 28} y={H - 20} width="56" height="18" rx="4" fill="#C8342B"/>
        <text x={x(nowT)} y={H - 7} textAnchor="middle"
          style={{ fontSize: 11, fill: '#fff', fontWeight: 700, letterSpacing: '0.06em', fontFamily:'inherit' }}>
          TODAY
        </text>
      </svg>

      {/* Legend */}
      <div style={{ display:'flex', gap: 20, marginTop: 10, flexWrap:'wrap' }}>
        <MedLegend kind="continuous" label="Continuous dose"/>
        <MedLegend kind="projected" label="Planned / projected"/>
        <MedLegend kind="prn" label="PRN dose given"/>
        <MedLegend kind="scheduled" label="Scheduled dose"/>
      </div>
    </div>
  );
}

function MedLegend({ kind, label }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
      <svg width="28" height="14" style={{ display:'block' }}>
        {kind === 'continuous' && <rect x="0" y="2" width="28" height="10" fill="var(--primary-600)" rx="2"/>}
        {kind === 'projected' && <rect x="0" y="2" width="28" height="10" fill="var(--primary-100)" stroke="var(--primary-600)" strokeDasharray="3 2" rx="2"/>}
        {kind === 'prn' && <>
          <line x1="14" x2="14" y1="1" y2="13" stroke="#C8342B" strokeWidth="2"/>
          <circle cx="14" cy="7" r="3" fill="#C8342B"/>
        </>}
        {kind === 'scheduled' && <>
          <rect x="0"  y="2" width="7" height="10" fill="#2E9D6B" rx="1"/>
          <rect x="11" y="2" width="7" height="10" fill="#2E9D6B" rx="1"/>
          <rect x="22" y="2" width="7" height="10" fill="#2E9D6B" rx="1"/>
        </>}
      </svg>
      {label}
    </div>
  );
}

/* ========== CHART 3: SYMPTOM HEATMAP ========== */

// severity: 0 resolved, 1 mild, 2 moderate, 3 severe, -1 not present
const SYMPTOMS = [
  { name: 'Fever',              icon: 'thermometer', days: [3, 2, 1] },
  { name: 'Cough',              icon: 'volume-2',    days: [3, 2, 2] },
  { name: 'Shortness of breath',icon: 'wind',        days: [2, 1, 0] },
  { name: 'Chest pain',         icon: 'heart-pulse', days: [1, 1, -1] },
  { name: 'Appetite',           icon: 'utensils',    days: [1, 1, 2], flag: 'worsening' },
  { name: 'Fatigue',            icon: 'battery-low', days: [2, 2, 1] },
];

const SEV = {
  3:  { bg: '#C8342B', fg: '#fff',        label: 'Severe'     },
  2:  { bg: '#E8A13D', fg: '#5A3A07',     label: 'Moderate'   },
  1:  { bg: '#F7D57A', fg: '#5A3A07',     label: 'Mild'       },
  0:  { bg: '#CBE8D7', fg: '#0E5E3A',     label: 'Resolved'   },
 '-1':{ bg: '#F3F5F7', fg: '#7A8896',     label: 'Not present'},
};

function SymptomHeatmap() {
  const dayLabels = ['Day 1', 'Day 2', 'Day 3 (today)'];
  return (
    <div style={{ padding: '18px 20px 20px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '220px repeat(3, 1fr) 140px', gap: 8, alignItems:'stretch' }}>
        {/* header */}
        <div/>
        {dayLabels.map((d, i) => (
          <div key={d} style={{
            fontSize: 11, fontWeight: 600, color: i === 2 ? 'var(--primary-700)' : 'var(--text-tertiary)',
            letterSpacing: '0.06em', textAlign:'center', padding:'6px 0',
            background: i === 2 ? 'var(--primary-50)' : 'transparent',
            borderRadius: 6,
          }}>{d.toUpperCase()}</div>
        ))}
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-tertiary)',
          letterSpacing: '0.06em', textAlign:'center', padding:'6px 0' }}>TREND</div>

        {/* rows */}
        {SYMPTOMS.map(s => {
          const first = s.days.find(d => d >= 0);
          const last = s.days[s.days.length - 1];
          const trendDirection =
            last < 0 ? 'gone'
            : first != null && last < first ? 'down'
            : first != null && last > first ? 'up'
            : 'flat';
          return (
            <React.Fragment key={s.name}>
              <div style={{
                display:'flex', alignItems:'center', gap: 10, padding: '4px 4px 4px 2px',
              }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 7, background: 'var(--bg-subtle)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color: 'var(--text-secondary)', flex:'none',
                }}>
                  <HIcon name={s.icon} size={15} strokeWidth={2}/>
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, letterSpacing:'-0.005em' }}>{s.name}</div>
              </div>
              {s.days.map((v, j) => {
                const sev = SEV[String(v)] || SEV[v];
                return (
                  <div key={j} style={{
                    background: sev.bg, color: sev.fg,
                    borderRadius: 8, height: 46,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize: 12, fontWeight: 700, letterSpacing: '0.02em',
                    textTransform: 'uppercase',
                    border: j === 2 ? '2px solid rgba(15,109,140,0.25)' : 'none',
                    boxSizing: 'border-box',
                  }}>
                    {sev.label}
                  </div>
                );
              })}
              <div style={{
                display:'flex', alignItems:'center', justifyContent:'center', gap: 6,
                fontSize: 12, fontWeight: 600,
                color: s.flag ? 'var(--warning-600)' :
                       trendDirection === 'gone' ? 'var(--verified-text)' :
                       trendDirection === 'down' ? 'var(--verified-text)' :
                       trendDirection === 'up' ? 'var(--critical-600)' : 'var(--text-secondary)',
              }}>
                {s.flag ? (
                  <>
                    <HIcon name="alert-triangle" size={14} strokeWidth={2.25}/>
                    Watch
                  </>
                ) : trendDirection === 'gone' ? (
                  <>
                    <HIcon name="check" size={14} strokeWidth={2.25}/>
                    Resolved
                  </>
                ) : trendDirection === 'down' ? (
                  <>
                    <HIcon name="trending-down" size={14} strokeWidth={2.25}/>
                    Improving
                  </>
                ) : trendDirection === 'up' ? (
                  <>
                    <HIcon name="trending-up" size={14} strokeWidth={2.25}/>
                    Worsening
                  </>
                ) : (
                  <>
                    <HIcon name="minus" size={14} strokeWidth={2.25}/>
                    Steady
                  </>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Severity scale */}
      <div style={{ display:'flex', gap: 14, marginTop: 14, alignItems:'center', paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
        <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontWeight: 600, letterSpacing: '0.06em' }}>SEVERITY</span>
        {[3, 2, 1, 0, -1].map(k => {
          const s = SEV[String(k)] || SEV[k];
          return (
            <div key={k} style={{ display:'flex', alignItems:'center', gap: 6 }}>
              <span style={{ width: 14, height: 14, background: s.bg, borderRadius: 4, display:'inline-block' }}/>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{s.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ========== APP ========== */
function App() {
  const [range, setRange] = useState(() => {
    try { return localStorage.getItem('healther_trends_range') || '3d'; } catch (e) { return '3d'; }
  });
  useEffect(() => { try { localStorage.setItem('healther_trends_range', range); } catch (e) {} }, [range]);

  return (
    <>
      <TrendsTopBar/>
      <CollapsedHeader/>
      <div className="scroll">
        {/* Page title + range */}
        <div style={{
          display:'flex', alignItems:'center', justifyContent:'space-between',
          marginBottom: 16, gap: 20,
        }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap: 10 }}>
              <div className="t-page-title">Trends</div>
              <span style={{ fontSize: 20, color: 'var(--text-tertiary)', fontWeight: 400 }}>—</span>
              <span style={{ fontSize: 20, color: 'var(--text-secondary)', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                Day 1 to Day 3
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 4 }}>
              Admitted 17 Apr 2026 06:12 · Updated just now · Community-acquired pneumonia
            </div>
          </div>
          <RangeSelector value={range} onChange={setRange}/>
        </div>

        {/* Sections */}
        <div style={{ display:'flex', flexDirection:'column', gap: 16 }}>

          <Section
            icon="heart-pulse"
            title="Vitals over time"
            subtitle="Temperature, SpO₂ and heart rate — 6-hour intervals"
            right={<Chip variant="verified" icon="trending-down" size="sm">Improving</Chip>}>
            <VitalsChart/>
            <AINarration>
              <strong>Temperature trending down steadily</strong> — 39.2 °C on admission to 37.6 °C this evening, a <span className="t-num">1.6 °C</span> drop over 72 h consistent with good antibiotic response.
              SpO₂ improved from <span className="t-num">92 %</span> to <span className="t-num">96 %</span> on room air.
              Heart rate normalizing (<span className="t-num">110 → 84 bpm</span>).
            </AINarration>
          </Section>

          <Section
            icon="pill"
            title="Medication timeline"
            subtitle="Administered doses · active orders · 2-day projection">
            <MedsTimeline/>
            <AINarration>
              <strong>Reduced PRN paracetamol usage over 3 days</strong> (<span className="t-num">4</span> doses Day 1, <span className="t-num">1</span> dose Day 3) — consistent with fever resolution.
              Ambroxol added today to support residual cough.
              Ceftriaxone course planned to continue through Day 5.
            </AINarration>
          </Section>

          <Section
            icon="clipboard"
            title="Symptom tracker"
            subtitle="Daily severity — nurse- and patient-reported">
            <SymptomHeatmap/>
            <AINarration flag="Appetite · watch">
              <strong>Fever and shortness of breath resolving well.</strong> Cough reducing but still moderate.
              Note: appetite worsening — consider dietary review (already on pending tasks).
            </AINarration>
          </Section>

        </div>
      </div>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
