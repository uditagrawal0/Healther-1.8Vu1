// Prescription Writer — focused editor screen (1440 × 900 desktop).

// ─────────────────────────────────────────────────────────────
// Data
// ─────────────────────────────────────────────────────────────
const INITIAL_MEDS = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('encounter.consult.draft.medications', [
  {
    id: 'm1',
    name: 'Tab. Diclofenac',
    strength: '50 mg',
    freq: [1, 0, 1, 0],            // M A E N
    route: 'PO',
    duration: { n: 5, unit: 'days' },
    instructions: 'After food',
    indication: 'Acute pain relief',
  },
  {
    id: 'm2',
    name: 'Tab. Pantoprazole',
    strength: '40 mg',
    freq: [1, 0, 0, 0],
    route: 'PO',
    duration: { n: 5, unit: 'days' },
    instructions: 'Before breakfast',
    indication: 'PPI cover for NSAID',
  },
  {
    id: 'm3',
    name: 'Tab. Calcium + Vit D3',
    strength: '500 mg / 250 IU',
    freq: [0, 0, 0, 1],
    route: 'PO',
    duration: { n: 30, unit: 'days' },
    instructions: 'After dinner',
    indication: 'Bone support',
  },
]) : [
  {
    id: 'm1',
    name: 'Tab. Diclofenac',
    strength: '50 mg',
    freq: [1, 0, 1, 0],            // M A E N
    route: 'PO',
    duration: { n: 5, unit: 'days' },
    instructions: 'After food',
    indication: 'Acute pain relief',
  },
  {
    id: 'm2',
    name: 'Tab. Pantoprazole',
    strength: '40 mg',
    freq: [1, 0, 0, 0],
    route: 'PO',
    duration: { n: 5, unit: 'days' },
    instructions: 'Before breakfast',
    indication: 'PPI cover for NSAID',
  },
  {
    id: 'm3',
    name: 'Tab. Calcium + Vit D3',
    strength: '500 mg / 250 IU',
    freq: [0, 0, 0, 1],
    route: 'PO',
    duration: { n: 30, unit: 'days' },
    instructions: 'After dinner',
    indication: 'Bone support',
  },
]);

const INITIAL_INVESTIGATIONS = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('encounter.consult.draft.investigations', [
  { id: 'i1', name: 'X-ray bilateral knees AP / Lat', note: 'Standing views · grade OA' },
  { id: 'i2', name: 'HbA1c, Fasting glucose', note: 'Family h/o T2DM' },
  { id: 'i3', name: 'Vitamin D, Calcium', note: 'Common deficiency' },
]) : [
  { id: 'i1', name: 'X-ray bilateral knees AP / Lat', note: 'Standing views · grade OA' },
  { id: 'i2', name: 'HbA1c, Fasting glucose', note: 'Family h/o T2DM' },
  { id: 'i3', name: 'Vitamin D, Calcium', note: 'Common deficiency' },
]);

const AI_SUGGESTIONS = [
  {
    name: 'Tab. Glucosamine + Chondroitin',
    why: 'Long-term joint support · adjunct',
  },
  {
    name: 'Topical Diclofenac gel',
    why: 'Additional local relief over knee',
  },
];

// ─────────────────────────────────────────────────────────────
// Sub-headers used across sections
// ─────────────────────────────────────────────────────────────
function SectionHead({ idx, title, hint, action }) {
  return (
    <div style={{ display:'flex', alignItems:'baseline', gap:12, marginBottom:14 }}>
      <span style={{
        width:22, height:22, borderRadius:'50%', background:T.primary50, color:T.primary700,
        font:`600 12px/22px ${T.font}`, textAlign:'center', flex:'none',
      }}>{idx}</span>
      <div style={{ flex:1 }}>
        <div style={{ font:`600 16px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>{title}</div>
        {hint && <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.tText, marginTop:3 }}>{hint}</div>}
      </div>
      {action}
    </div>
  );
}

function Label({ children }) {
  return <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase', marginBottom:6 }}>{children}</div>;
}

function TextArea({ value, onChange, rows = 4, placeholder }) {
  return (
    <textarea
      value={value} onChange={e => onChange(e.target.value)}
      rows={rows} placeholder={placeholder}
      style={{
        width:'100%', boxSizing:'border-box',
        font:`400 14px/1.55 ${T.font}`, color:T.pText,
        background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
        padding:'10px 12px', outline:'none', resize:'vertical',
      }}/>
  );
}

function TextInput({ value, onChange, placeholder, suffix, style }) {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:8,
      background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
      padding:'0 12px', height:38, ...style,
    }}>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={{
        flex:1, minWidth:0, border:'none', background:'transparent', outline:'none',
        font:`400 14px/1 ${T.font}`, color:T.pText,
      }}/>
      {suffix}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Findings & diagnosis
// ─────────────────────────────────────────────────────────────
function FindingsBlock({ findings, setFindings }) {
  return (
    <div style={{ background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:14, padding:'18px 20px' }}>
      <SectionHead idx={1} title="Findings & diagnosis" hint="Captured from consult recording · edit freely"
        action={<Pill tone="ai">{Icon.sparkles(12)} AI captured</Pill>}/>

      <Label>Findings</Label>
      <TextArea value={findings} onChange={setFindings} rows={4}/>

      <div style={{ height:14 }}/>

      <Label>Provisional diagnosis</Label>
      <div style={{
        background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
        padding:'8px 12px', display:'flex', alignItems:'center', gap:10,
      }}>
        <input defaultValue="Right knee osteoarthritis (early)" style={{
          flex:1, minWidth:0, border:'none', background:'transparent', outline:'none',
          font:`500 14px/1.2 ${T.font}`, color:T.pText,
        }}/>
        <span style={{
          display:'inline-flex', alignItems:'center', gap:6, height:24, padding:'0 10px',
          borderRadius:999, background:T.primary50, color:T.primary700, font:`600 11px/1 ${T.font}`,
          fontVariantNumeric:'tabular-nums',
        }}>ICD-10 · M17.11</span>
      </div>
      <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:6 }}>
        Suggestions: M17.10 (Unilateral, unspec) · M17.0 (Bilateral primary) · M17.9 (Unspec)
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Medication card
// ─────────────────────────────────────────────────────────────
const ROUTES = ['PO', 'IV', 'IM', 'Topical', 'SL', 'PR'];
const UNITS = ['days', 'weeks', 'months'];

function FreqDial({ value, onChange }) {
  const slots = [
    { k:'M', label:'Morning' },
    { k:'A', label:'Afternoon' },
    { k:'E', label:'Evening' },
    { k:'N', label:'Night' },
  ];
  return (
    <div>
      <Label>Frequency · {value.join('-')}</Label>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:6 }}>
        {slots.map((s, i) => {
          const on = value[i] > 0;
          return (
            <button key={s.k} onClick={() => {
              const next = [...value]; next[i] = on ? 0 : 1; onChange(next);
            }} style={{
              padding:'8px 0', borderRadius:8,
              border:`1px solid ${on ? T.primary600 : T.borderSubtle}`,
              background: on ? T.primary50 : T.surface,
              color: on ? T.primary700 : T.tText,
              font:`600 13px/1.1 ${T.font}`, cursor:'pointer',
              display:'flex', flexDirection:'column', alignItems:'center', gap:3,
            }}>
              <span style={{ font:`700 14px/1 ${T.font}` }}>{value[i] || 0}</span>
              <span style={{ font:`500 10px/1 ${T.font}`, letterSpacing:'0.04em' }}>{s.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MedCard({ med, onChange, onRemove, conflict }) {
  return (
    <div style={{
      background:T.surface, border:`1px solid ${conflict ? T.warning : T.borderSubtle}`,
      borderRadius:12, padding:'14px 16px', marginBottom:12,
    }}>
      {/* Row 1 — drug + remove */}
      <div style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:12 }}>
        <div style={{ color:T.primary600, marginTop:8, flex:'none' }}>{Icon.pill(18)}</div>
        <div style={{ flex:1, minWidth:0 }}>
          <Label>Drug</Label>
          <div style={{ position:'relative' }}>
            <div style={{
              background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
              height:38, padding:'0 12px', display:'flex', alignItems:'center', gap:8,
            }}>
              <span style={{ color:T.tText, display:'inline-flex' }}>{Icon.search(14)}</span>
              <input defaultValue={med.name} style={{
                flex:1, minWidth:0, border:'none', background:'transparent', outline:'none',
                font:`600 14px/1 ${T.font}`, color:T.pText,
              }}/>
              <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>Clinical dictionary</span>
            </div>
          </div>
        </div>
        <button onClick={onRemove} title="Remove" style={{
          width:32, height:32, borderRadius:8, marginTop:14,
          border:'none', background:'transparent', color:T.tText, cursor:'pointer',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
        </button>
      </div>

      {/* Row 2 — strength · route · duration */}
      <div style={{ display:'grid', gridTemplateColumns:'1.4fr 1fr 1.2fr', gap:10, marginBottom:12 }}>
        <div>
          <Label>Strength / dose</Label>
          <TextInput value={med.strength} onChange={v => onChange({ ...med, strength:v })} placeholder="e.g. 50 mg"/>
        </div>
        <div>
          <Label>Route</Label>
          <div style={{
            background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
            height:38, padding:'0 6px 0 12px', display:'flex', alignItems:'center', gap:6,
          }}>
            <select value={med.route} onChange={e => onChange({ ...med, route:e.target.value })} style={{
              flex:1, border:'none', background:'transparent', outline:'none',
              font:`500 14px/1 ${T.font}`, color:T.pText, appearance:'none',
            }}>
              {ROUTES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.tText} strokeWidth="2" strokeLinecap="round"><polyline points="6 9 12 15 18 9"/></svg>
          </div>
        </div>
        <div>
          <Label>Duration</Label>
          <div style={{ display:'flex', gap:6 }}>
            <div style={{
              background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
              height:38, width:64, display:'flex', alignItems:'center', justifyContent:'center',
            }}>
              <input value={med.duration.n} onChange={e => onChange({ ...med, duration:{ ...med.duration, n:e.target.value }})} style={{
                width:'100%', textAlign:'center', border:'none', background:'transparent', outline:'none',
                font:`600 15px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums',
              }}/>
            </div>
            <div style={{
              flex:1, background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
              height:38, padding:'0 6px 0 12px', display:'flex', alignItems:'center', gap:6,
            }}>
              <select value={med.duration.unit} onChange={e => onChange({ ...med, duration:{ ...med.duration, unit:e.target.value }})} style={{
                flex:1, border:'none', background:'transparent', outline:'none',
                font:`500 14px/1 ${T.font}`, color:T.pText, appearance:'none',
              }}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.tText} strokeWidth="2" strokeLinecap="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3 — frequency dial */}
      <div style={{ marginBottom:12 }}>
        <FreqDial value={med.freq} onChange={f => onChange({ ...med, freq:f })}/>
      </div>

      {/* Row 4 — instructions · indication */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        <div>
          <Label>Instructions</Label>
          <TextInput value={med.instructions} onChange={v => onChange({ ...med, instructions:v })} placeholder="e.g. After food"/>
        </div>
        <div>
          <Label>Indication</Label>
          <TextInput value={med.indication} onChange={v => onChange({ ...med, indication:v })} placeholder="Why this drug"/>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Medications section
// ─────────────────────────────────────────────────────────────
function MedicationsBlock({ meds, setMeds }) {
  function update(id, next) { setMeds(meds.map(m => m.id === id ? next : m)); }
  function remove(id) { setMeds(meds.filter(m => m.id !== id)); }
  function add() {
    setMeds([...meds, {
      id:'m'+Date.now(), name:'', strength:'', freq:[0,0,0,0], route:'PO',
      duration:{ n:5, unit:'days' }, instructions:'', indication:'',
    }]);
  }
  function addFromSuggestion(s) {
    setMeds([...meds, {
      id:'m'+Date.now(), name:s.name, strength:'', freq:[1,0,0,0], route:'PO',
      duration:{ n:30, unit:'days' }, instructions:'', indication:s.why,
    }]);
  }

  return (
    <div style={{ background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:14, padding:'18px 20px' }}>
      <SectionHead idx={2} title="Medications" hint={`${meds.length} drugs · search-as-you-type from clinical dictionary`}/>

      {meds.map(m => (
        <MedCard key={m.id} med={m} onChange={n => update(m.id, n)} onRemove={() => remove(m.id)}/>
      ))}

      <button onClick={add} style={{
        width:'100%', height:46, borderRadius:10, marginTop:4,
        border:`1px dashed ${T.primary600}`, background:T.primary50, color:T.primary700,
        font:`600 14px/1 ${T.font}`, cursor:'pointer',
        display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8,
      }}>{Icon.plus(16)} Add medication</button>

      {/* AI suggestions */}
      <div style={{
        marginTop:16, background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`,
        borderRadius:10, padding:'14px 16px',
      }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
          <Pill tone="ai">{Icon.sparkles(12)} AI suggestions</Pill>
        </div>
        <div style={{ font:`500 13px/1.5 ${T.font}`, color:T.aiText, marginBottom:10 }}>
          Based on diagnosis "osteoarthritis" and patient history, also consider:
        </div>
        {AI_SUGGESTIONS.map((s, i) => (
          <div key={i} style={{
            display:'flex', alignItems:'center', gap:12, padding:'10px 12px',
            background:T.surface, border:`1px solid ${T.aiChip}`, borderRadius:8, marginBottom: i===AI_SUGGESTIONS.length-1?0:8,
          }}>
            <div style={{ color:T.aiBorder, flex:'none' }}>{Icon.pill(16)}</div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ font:`600 14px/1.3 ${T.font}`, color:T.pText }}>{s.name}</div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.sText, marginTop:2 }}>{s.why}</div>
            </div>
            <button onClick={() => addFromSuggestion(s)} style={{
              height:32, padding:'0 14px', borderRadius:8,
              border:`1px solid ${T.aiBorder}`, background:T.surface, color:T.aiText,
              font:`600 13px/1 ${T.font}`, cursor:'pointer',
              display:'inline-flex', alignItems:'center', gap:6,
            }}>{Icon.plus(13)} Add</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Investigations
// ─────────────────────────────────────────────────────────────
function InvestigationsBlock({ items, setItems }) {
  function remove(id) { setItems(items.filter(i => i.id !== id)); }
  return (
    <div style={{ background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:14, padding:'18px 20px' }}>
      <SectionHead idx={3} title="Investigations" hint={`${items.length} tests ordered`}/>

      <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
        {items.map(i => (
          <div key={i.id} style={{
            display:'flex', alignItems:'center', gap:10, padding:'10px 14px',
            background:T.subtle, borderRadius:10,
          }}>
            <div style={{ color:T.primary600, flex:'none' }}>{Icon.activity(16)}</div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ font:`500 14px/1.3 ${T.font}`, color:T.pText }}>{i.name}</div>
              <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.tText, marginTop:2 }}>{i.note}</div>
            </div>
            <button onClick={() => remove(i.id)} style={{
              width:28, height:28, borderRadius:6, border:'none', background:'transparent',
              color:T.tText, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center',
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        ))}
      </div>

      <div style={{ marginTop:10 }}>
        <div style={{
          display:'flex', alignItems:'center', gap:8, height:42, padding:'0 12px',
          border:`1px dashed ${T.borderDefault}`, borderRadius:10, background:T.surface,
        }}>
          <span style={{ color:T.primary600 }}>{Icon.plus(16)}</span>
          <input placeholder="Add investigation — type to search (e.g. ESR, MRI knee, LFT)" style={{
            flex:1, border:'none', background:'transparent', outline:'none',
            font:`500 14px/1 ${T.font}`, color:T.pText,
          }}/>
          <span style={{ font:`400 11px/1 ${T.font}`, color:T.tText }}>↵ to add</span>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Follow-up & instructions
// ─────────────────────────────────────────────────────────────
function FollowUpBlock({ instructions, setInstructions, date, setDate, withReports, setWithReports }) {
  return (
    <div style={{ background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:14, padding:'18px 20px' }}>
      <SectionHead idx={4} title="Follow-up & instructions"/>

      <div style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:14, alignItems:'flex-end', marginBottom:14 }}>
        <div>
          <Label>Follow-up date</Label>
          <div style={{
            background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:10,
            height:38, padding:'0 12px', display:'flex', alignItems:'center', gap:10,
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={T.primary600} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <input value={date} onChange={e => setDate(e.target.value)} style={{
              flex:1, border:'none', background:'transparent', outline:'none',
              font:`500 14px/1 ${T.font}`, color:T.pText,
            }}/>
            <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>· in 1 week</span>
          </div>
        </div>
        <button onClick={() => setWithReports(!withReports)} style={{
          display:'inline-flex', alignItems:'center', gap:10, height:38, padding:'0 14px',
          borderRadius:10, background: withReports ? T.primary50 : T.surface,
          border:`1px solid ${withReports ? T.primary600 : T.borderSubtle}`,
          color: withReports ? T.primary700 : T.sText,
          font:`600 13px/1 ${T.font}`, cursor:'pointer',
        }}>
          <span style={{
            width:32, height:18, borderRadius:999, padding:2, boxSizing:'border-box',
            background: withReports ? T.primary600 : T.borderDefault,
            display:'flex', alignItems:'center', justifyContent: withReports?'flex-end':'flex-start',
            transition:'background 120ms ease',
          }}>
            <span style={{ width:14, height:14, borderRadius:'50%', background:'#fff' }}/>
          </span>
          With reports
        </button>
      </div>

      <Label>Patient instructions</Label>
      <TextArea value={instructions} onChange={setInstructions} rows={5}/>
      <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap' }}>
        <Pill tone="neutral">Sent on WhatsApp · Hindi</Pill>
        <Pill tone="neutral">Auto-translate to हिन्दी</Pill>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Safety / right column
// ─────────────────────────────────────────────────────────────
function SafetyCheckCard({ tone='ok', title, children }) {
  const tones = {
    ok:   { bg:T.surface,     border:T.verifiedBorder, icon:T.verifiedBorder },
    warn: { bg:T.surface,     border:T.warning,        icon:T.warning },
    info: { bg:T.surface,     border:T.primary600,     icon:T.primary600 },
  };
  const c = tones[tone];
  return (
    <div style={{
      background:c.bg, borderRadius:12, border:`1px solid ${T.borderSubtle}`,
      borderLeft:`4px solid ${c.border}`, padding:'14px 16px',
    }}>
      <div style={{ font:`600 13px/1 ${T.font}`, color:T.pText, letterSpacing:'0.02em', textTransform:'uppercase', marginBottom:10 }}>{title}</div>
      {children}
    </div>
  );
}

function CheckRow({ ok=true, label, sub }) {
  return (
    <div style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'4px 0' }}>
      <div style={{
        width:18, height:18, borderRadius:'50%', flex:'none', marginTop:2,
        background: ok ? T.verifiedBg : T.criticalBg, color: ok ? T.verifiedBorder : T.critical,
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        {ok
          ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        }
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`500 13px/1.35 ${T.font}`, color:T.pText }}>{label}</div>
        {sub && <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>{sub}</div>}
      </div>
    </div>
  );
}

function SafetyColumn({ completeness }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <SafetyCheckCard tone="ok" title="Allergy check">
        <CheckRow ok label="No drug allergies reported" sub="Checked against NKA on file · cross-checked all 3 drugs"/>
      </SafetyCheckCard>

      <SafetyCheckCard tone="ok" title="Drug interactions">
        <CheckRow ok label="No significant interactions detected"/>
        <div style={{ marginTop:10, padding:'10px 12px', background:T.subtle, borderRadius:8 }}>
          <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase', marginBottom:6 }}>
            Compared with current meds
          </div>
          <div style={{ font:`500 13px/1.3 ${T.font}`, color:T.pText }}>Telmisartan 40 mg OD</div>
          <div style={{
            marginTop:8, padding:'8px 10px', background:T.warningBg, borderRadius:6,
            font:`500 12px/1.45 ${T.font}`, color:'var(--warning-600, '+T.warning+')',
          }}>
            <span style={{ fontWeight:700 }}>Monitor:</span> NSAID (Diclofenac) + ACEi/ARB — check renal function with prolonged use beyond 7 days.
          </div>
        </div>
      </SafetyCheckCard>

      <SafetyCheckCard tone="info" title="Patient-specific notes">
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <div style={{ display:'flex', alignItems:'flex-start', gap:10 }}>
            <div style={{ color:T.primary600, marginTop:2, flex:'none' }}>{Icon.info(14)}</div>
            <div>
              <div style={{ font:`500 13px/1.35 ${T.font}`, color:T.pText }}>BMI 27.5 — overweight</div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>Consider lifestyle counseling · weight reduction reasonable</div>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'flex-start', gap:10 }}>
            <div style={{ color:T.primary600, marginTop:2, flex:'none' }}>{Icon.info(14)}</div>
            <div>
              <div style={{ font:`500 13px/1.35 ${T.font}`, color:T.pText }}>Family h/o T2DM (mother)</div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>Annual HbA1c reasonable for early screening</div>
            </div>
          </div>
        </div>
      </SafetyCheckCard>

      <SafetyCheckCard tone={completeness.ready ? 'ok' : 'warn'} title="Prescription completeness">
        <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
          <CheckRow ok={completeness.diagnosis} label="Diagnosis set"/>
          <CheckRow ok={completeness.medication} label="At least one medication"/>
          <CheckRow ok={completeness.investigations} label="Investigations set"/>
          <CheckRow ok={completeness.followup} label="Follow-up date set"/>
          <CheckRow ok={completeness.instructions} label="Patient instructions set"/>
        </div>
        {completeness.ready && (
          <div style={{
            marginTop:12, padding:'10px 12px', background:T.verifiedBg, borderRadius:8,
            display:'flex', alignItems:'center', gap:8,
          }}>
            <div style={{ color:T.verifiedBorder, flex:'none' }}>{Icon.check(14)}</div>
            <div style={{ font:`600 13px/1.3 ${T.font}`, color:T.verifiedText }}>Ready to sign</div>
          </div>
        )}
      </SafetyCheckCard>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Header strip (Back · patient · state)
// ─────────────────────────────────────────────────────────────
function WriterHeader() {
  return (
    <div style={{
      background:T.surface, borderBottom:`1px solid ${T.borderSubtle}`,
      padding:'14px 28px', display:'flex', gap:18, alignItems:'center',
    }}>
      <button style={{
        display:'inline-flex', alignItems:'center', gap:6, height:32, padding:'0 12px',
        borderRadius:8, border:`1px solid ${T.borderSubtle}`, background:T.surface,
        color:T.sText, font:`500 13px/1 ${T.font}`, cursor:'pointer',
      }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Back to consult
      </button>

      <div style={{ width:1, height:32, background:T.borderSubtle }}/>

      <div style={{ width:40, height:40, borderRadius:'50%', background:T.primary100, color:T.primary700, font:`600 15px/1 ${T.font}`, display:'flex', alignItems:'center', justifyContent:'center' }}>SD</div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ font:`700 20px/1.1 ${T.font}`, color:T.pText, letterSpacing:'-0.01em' }}>Suman Devi</span>
          <StateBadge state="IN_CONSULT"/>
        </div>
        <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.sText, marginTop:4, fontVariantNumeric:'tabular-nums' }}>
          42 F · MRN UH-2026-04-2103 · 10:30 slot · HTN on Telmisartan 40 OD · NKA · BMI 27.5
        </div>
      </div>

      <div style={{
        font:`500 12px/1 ${T.font}`, color:T.tText,
        display:'inline-flex', alignItems:'center', gap:6, padding:'8px 12px',
        background:T.subtle, borderRadius:8,
      }}>
        Encounter UH-EN-2026-04-2103-001
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sticky bottom bar
// ─────────────────────────────────────────────────────────────
function StickyBottom({ canSign, onSign }) {
  return (
    <div style={{
      height:72, flex:'none',
      background:T.surface, borderTop:`1px solid ${T.borderSubtle}`,
      boxShadow:'0 -4px 12px rgba(15, 31, 44, 0.04)',
      display:'flex', alignItems:'center', padding:'0 28px', gap:14,
    }}>
      <div style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
        <span style={{ width:8, height:8, borderRadius:'50%', background:T.verifiedBorder }}/>
        <span style={{ font:`500 13px/1 ${T.font}`, color:T.sText }}>Auto-saved 11:09 AM</span>
        <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText }}>· Draft #4</span>
      </div>

      <div style={{ flex:1 }}/>

      <button style={{
        display:'inline-flex', alignItems:'center', gap:8, height:40, padding:'0 14px',
        borderRadius:10, border:'none', background:'transparent', color:T.sText,
        font:`500 13px/1 ${T.font}`, cursor:'pointer',
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        Or photograph paper prescription instead
      </button>

      <button style={{
        height:44, padding:'0 18px', borderRadius:10,
        background:T.surface, color:T.pText, border:`1px solid ${T.borderDefault}`,
        font:`600 14px/1 ${T.font}`, cursor:'pointer',
      }}>Save draft</button>

      <button onClick={onSign} disabled={!canSign} style={{
        display:'inline-flex', alignItems:'center', gap:8,
        height:44, padding:'0 22px', borderRadius:10,
        background: canSign ? T.primary600 : T.disabled, color:'#fff', border:'none',
        font:`700 15px/1 ${T.font}`, cursor: canSign ? 'pointer' : 'not-allowed',
        boxShadow: canSign ? '0 1px 0 rgba(15,31,44,0.08), 0 4px 12px rgba(15,109,140,0.25)' : 'none',
      }}>
        {Icon.lock(16)} Sign & send
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// App
// ─────────────────────────────────────────────────────────────
function PrescriptionWriter() {
  const [findings, setFindings] = React.useState(
    'Right knee: mild swelling, tenderness over medial joint line, ROM mildly restricted, crepitus present. Bilateral knees: no obvious deformity. Other systems unremarkable.'
  );
  const [meds, setMeds] = React.useState(INITIAL_MEDS);
  const [investigations, setInvestigations] = React.useState(INITIAL_INVESTIGATIONS);
  const [followupDate, setFollowupDate] = React.useState('Mon, 18 May 2026 · 10:30 AM');
  const [withReports, setWithReports] = React.useState(true);
  const [instructions, setInstructions] = React.useState(
    'Rest the right knee for 3-4 days. Use ice packs 15 min, 3 times a day. Avoid stairs as much as possible. Return if pain worsens or swelling increases.'
  );

  const completeness = {
    diagnosis: true,
    medication: meds.length > 0,
    investigations: investigations.length > 0,
    followup: !!followupDate.trim(),
    instructions: instructions.trim().length > 20,
  };
  completeness.ready = Object.values(completeness).every(Boolean);

  return (
    <div data-screen-label="Doctor · Prescription Writer" style={{
      height:'100vh', minWidth:1440, display:'flex', flexDirection:'column',
      background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <TopBar phase="draft" onPhase={() => {}}/>
      <div style={{ flex:1, display:'flex', overflow:'hidden' }}>
        <QueueRail activeId="p2" onPick={() => {}}/>
        <main style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
          <WriterHeader/>
          <div style={{ flex:1, overflow:'auto', padding:'20px 28px' }}>
            <div style={{ display:'grid', gridTemplateColumns:'60fr 40fr', gap:20, alignItems:'start' }}>
              <div style={{ display:'flex', flexDirection:'column', gap:16, minWidth:0 }}>
                <FindingsBlock findings={findings} setFindings={setFindings}/>
                <MedicationsBlock meds={meds} setMeds={setMeds}/>
                <InvestigationsBlock items={investigations} setItems={setInvestigations}/>
                <FollowUpBlock
                  instructions={instructions} setInstructions={setInstructions}
                  date={followupDate} setDate={setFollowupDate}
                  withReports={withReports} setWithReports={setWithReports}
                />
              </div>
              <div style={{ minWidth:0, position:'sticky', top:0 }}>
                <SafetyColumn completeness={completeness}/>
              </div>
            </div>
          </div>
          <StickyBottom canSign={completeness.ready} onSign={() => {}}/>
        </main>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<PrescriptionWriter/>);
