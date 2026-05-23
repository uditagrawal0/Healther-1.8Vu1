// consult-intake.jsx — LEFT COLUMN · Patient's intake (AI-extracted)
// Amber AI-draft card. Two tabs: Summary / Her exact words.

const INTAKE = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.intake', {
      chief_complaint: {
        text: 'Knee pain · 6 months · worsening',
        verbatim: '"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"',
      },
      history_present_illness: {
        bullets: [
          'Right knee predominantly affected',
          'Morning stiffness, eases with movement',
          'Occasional swelling',
          'Difficulty standing straight',
        ],
      },
      allergies: { items: [], status: 'absent' },
      current_medications: {
        items: [
          { name:'Telmisartan', dose:'40 mg', frequency:'OD', duration:'4 yrs' },
        ],
      },
      past_conditions: { items: [] },
      family_history: {
        items: [
          { relation:'Mother', condition:'Diabetes' },
        ],
        missing: ['Father','Siblings'],
      },
      lifestyle: { bullets: [] },
    })
  : {
      chief_complaint: {
        text: 'Knee pain · 6 months · worsening',
        verbatim: '"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"',
      },
      history_present_illness: {
        bullets: [
          'Right knee predominantly affected',
          'Morning stiffness, eases with movement',
          'Occasional swelling',
          'Difficulty standing straight',
        ],
      },
      allergies: { items: [], status: 'absent' },
      current_medications: {
        items: [
          { name:'Telmisartan', dose:'40 mg', frequency:'OD', duration:'4 yrs' },
        ],
      },
      past_conditions: { items: [] },
      family_history: {
        items: [
          { relation:'Mother', condition:'Diabetes' },
        ],
        missing: ['Father','Siblings'],
      },
      lifestyle: { bullets: [] },
    };

const VERBATIM = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.verbatim', [
      "Doctor sahab, mujhe ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai.",
      "Right side mein zyada problem hai. Subah uthti hoon toh ek dum se akadan lagti hai.",
      "Thodi der chalne ke baad theek lagti hai, par fir baith ke kaam karne ke baad wapis dard hota hai.",
      "Kabhi kabhi soojan bhi aa jati hai. Sidha khada hone mein bhi takleef hoti hai.",
      "Mummy ko diabetes hai. Mujhe BP ki dawai chalti hai, Telmisartan 40, subah ek.",
    ])
  : [
      "Doctor sahab, mujhe ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai.",
      "Right side mein zyada problem hai. Subah uthti hoon toh ek dum se akadan lagti hai.",
      "Thodi der chalne ke baad theek lagti hai, par fir baith ke kaam karne ke baad wapis dard hota hai.",
      "Kabhi kabhi soojan bhi aa jati hai. Sidha khada hone mein bhi takleef hoti hai.",
      "Mummy ko diabetes hai. Mujhe BP ki dawai chalti hai, Telmisartan 40, subah ek.",
    ];

function IntakeColumn() {
  const [tab, setTab] = React.useState('summary');

  return (
    <ColumnFrame style={{ background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`, border:'none', boxShadow:`inset 0 0 0 1px ${T.aiChip}` }}>
      <ColumnHeader style={{ borderBottom:`1px solid #F1DFB9`, background:'transparent' }}>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>Patient's intake</div>
          <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.aiText, marginTop:4, display:'flex', alignItems:'center', gap:6 }}>
            <span style={{ color:T.aiBorder, display:'inline-flex' }}>{Icon.sparkles(12)}</span>
            AI-extracted from her words · submitted 09:18
          </div>
        </div>
        <button style={{
          width:30, height:30, borderRadius:8, border:`1px solid ${T.aiChip}`,
          background:T.surface, color:T.aiText, cursor:'pointer',
          display:'flex', alignItems:'center', justifyContent:'center',
        }} title="Open full intake">{Icon.pencil(13)}</button>
      </ColumnHeader>

      {/* Tabs */}
      <div style={{ padding:'12px 18px 0', background:'transparent', flex:'none' }}>
        <div style={{ display:'inline-flex', padding:3, background:'#F4E6CC', borderRadius:9 }}>
          <TabPill active={tab==='summary'} onClick={()=>setTab('summary')}>Summary</TabPill>
          <TabPill active={tab==='words'}  onClick={()=>setTab('words')}>Her exact words</TabPill>
        </div>
      </div>

      <div className="scroll" style={{ flex:1, overflow:'auto', padding:'14px 18px 16px' }}>
        {tab === 'summary' ? <SummaryTab/> : <WordsTab/>}
      </div>

      {/* Footer — listen to recording */}
      <div style={{
        flex:'none', padding:'10px 18px', borderTop:`1px solid #F1DFB9`,
        background:'#FBF1DE', display:'flex', alignItems:'center', gap:10,
      }}>
        <button style={{
          display:'inline-flex', alignItems:'center', gap:8,
          padding:'7px 12px 7px 8px', borderRadius:999,
          background:T.surface, border:`1px solid ${T.primary100}`,
          color:T.primary700, cursor:'pointer',
          font:`600 12px/1 ${T.font}`,
        }}>
          <span style={{
            width:22, height:22, borderRadius:'50%', background:T.primary600, color:'#fff',
            display:'inline-flex', alignItems:'center', justifyContent:'center',
            paddingLeft:2,
          }}>{Icon.play(9)}</span>
          Listen to her recording
          <span style={{ font:`400 11px/1 ${T.font}`, color:T.tText, fontVariantNumeric:'tabular-nums', marginLeft:2 }}>0:34</span>
        </button>
        <button style={{
          marginLeft:'auto',
          display:'inline-flex', alignItems:'center', gap:6,
          background:'transparent', border:'none', color:T.aiText, cursor:'pointer',
          font:`600 12px/1 ${T.font}`,
        }} onClick={()=>setTab('words')}>
          Show her exact words {Icon.arrowR(11)}
        </button>
      </div>
    </ColumnFrame>
  );
}

function TabPill({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{
      height:28, padding:'0 12px', borderRadius:7, border:'none',
      background: active ? T.surface : 'transparent',
      color: active ? T.pText : T.aiText,
      font:`${active?600:500} 12.5px/1 ${T.font}`,
      cursor:'pointer',
      boxShadow: active ? '0 1px 2px rgba(15,31,44,0.06)' : 'none',
    }}>{children}</button>
  );
}

// ── Summary tab ─────────────────────────────────────────────
function SummaryTab() {
  // Defensive accessors so an empty / not-yet-extracted intake renders as
  // "Not provided" cards instead of crashing.
  const cc = INTAKE.chief_complaint || null;
  const hpi = INTAKE.history_present_illness || { bullets: [] };
  const meds = INTAKE.current_medications || { items: [] };
  const allergies = INTAKE.allergies || { items: [], status: 'unknown' };
  const family = INTAKE.family_history || { items: [], missing: [] };
  const lifestyle = INTAKE.lifestyle || { bullets: [] };
  const past = INTAKE.past_conditions || { items: [] };
  const personal = INTAKE.personal_information || null;
  const additional = INTAKE.additional_information || { items: [] };
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <Block label="Personal information">
        {personal && (personal.structured || personal.text)
          ? (personal.structured
              ? (
                  <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    {[
                      ['name','Name'],['age','Age'],['sex','Sex/Gender'],['phone','Phone'],['locality','Locality'],
                    ].filter(([k]) => personal.structured[k]).map(([k,lbl]) => (
                      <Filled key={k}><strong style={{ fontWeight:600 }}>{lbl}:</strong>&nbsp;{personal.structured[k]}</Filled>
                    ))}
                  </div>
                )
              : <Filled>{personal.text}</Filled>)
          : <MissingFull title="Not provided" subtitle="Name, age, sex/gender, phone, locality"/>}
      </Block>

      <Block label="Chief complaint">
        {cc && cc.text
          ? (<>
              <div style={{ font:`600 16px/1.35 ${T.font}`, color:T.pText }}>{cc.text}</div>
              {cc.verbatim && (
                <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.aiText, marginTop:4, fontStyle:'italic' }}>
                  {cc.verbatim}
                </div>
              )}
            </>)
          : <MissingFull title="Not provided" subtitle="Patient has not submitted intake yet"/>}
      </Block>

      <Block label={`History · ${hpi.bullets.length} points`}>
        {hpi.bullets.length === 0
          ? <MissingFull title="Not provided" subtitle="Will appear once patient completes intake"/>
          : <BulletList items={hpi.bullets}/>}
      </Block>

      <Block label="Current medications">
        {meds.items.length === 0
          ? <MissingFull title="Not provided" subtitle="No medications listed"/>
          : meds.items.map((m,i) => (
              <Filled key={i}>{m.name} {m.dose} · {m.frequency} · {m.duration}</Filled>
            ))}
      </Block>

      <Block label="Allergies">
        {allergies.status === 'absent' || allergies.items.length === 0
          ? <Filled>None known</Filled>
          : allergies.items.map((a,i) => <Filled key={i}>{a}</Filled>)}
      </Block>

      <Block label="Family history">
        <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
          {family.items.map((f,i) => (
            <Filled key={i}><strong style={{ fontWeight:600 }}>{f.relation}:</strong>&nbsp;{f.condition}</Filled>
          ))}
          {(family.missing || []).map((rel,i) => (
            <Missing key={i} label={rel}/>
          ))}
          {family.items.length === 0 && (family.missing || []).length === 0 && (
            <MissingFull title="Not provided" subtitle="Family history will appear after intake"/>
          )}
        </div>
      </Block>

      <Block label="Lifestyle">
        {lifestyle.bullets.length === 0
          ? <MissingFull title="Not provided" subtitle="Smoking · alcohol · exercise · diet"/>
          : <BulletList items={lifestyle.bullets}/>}
      </Block>

      <Block label="Past conditions">
        {past.items.length === 0
          ? <MissingFull title="Not provided" subtitle="No past surgeries or chronic conditions listed"/>
          : past.items.map((p,i) => (
              <Filled key={i}>{p.condition}{p.since ? ` · since ${p.since}` : ''}{p.status ? ` · ${p.status}` : ''}</Filled>
            ))}
      </Block>

      {additional.items && additional.items.length > 0 && (
        <Block label="Additional information">
          <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
            {additional.items.map((it,i) => (
              <Filled key={i}><strong style={{ fontWeight:600 }}>{it.label}:</strong>&nbsp;{it.value}</Filled>
            ))}
          </div>
        </Block>
      )}
    </div>
  );
}

function Block({ label, children }) {
  return (
    <div>
      <FieldLabel style={{ color:T.aiText, marginBottom:7 }}>{label}</FieldLabel>
      {children}
    </div>
  );
}

function BulletList({ items }) {
  return (
    <ul style={{ margin:0, padding:0, listStyle:'none', display:'flex', flexDirection:'column', gap:6 }}>
      {items.map((it,i) => (
        <li key={i} style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
          <span style={{ width:5, height:5, borderRadius:'50%', background:T.aiBorder, marginTop:8, flex:'none' }}/>
          <span style={{ font:`400 13.5px/1.5 ${T.font}`, color:T.pText }}>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Filled({ children }) {
  return (
    <div style={{
      padding:'8px 12px', borderRadius:8,
      background:T.surface, border:`1px solid ${T.aiChip}`,
      font:`500 13.5px/1.35 ${T.font}`, color:T.pText,
    }}>{children}</div>
  );
}

function Missing({ label }) {
  return (
    <div style={{
      padding:'8px 12px', borderRadius:8,
      border:`1px dashed ${T.aiBorder}`, background:'transparent',
      display:'flex', alignItems:'baseline', gap:10,
    }}>
      <span style={{ font:`600 12px/1.3 ${T.font}`, color:T.aiText, minWidth:60 }}>{label}</span>
      <span style={{ font:`400 13px/1.3 ${T.font}`, color:T.tText, fontStyle:'italic' }}>Not provided</span>
    </div>
  );
}

function MissingFull({ title, subtitle }) {
  return (
    <div style={{
      padding:'10px 12px', borderRadius:8,
      border:`1px dashed ${T.aiBorder}`, background:'transparent',
    }}>
      <div style={{ font:`500 13.5px/1.3 ${T.font}`, color:T.tText, fontStyle:'italic' }}>{title}</div>
      <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:3 }}>{subtitle}</div>
    </div>
  );
}

// ── Words tab ───────────────────────────────────────────────
function WordsTab() {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 10px', borderRadius:8, background:'rgba(255,255,255,0.6)', border:`1px solid ${T.aiChip}` }}>
        <span style={{ color:T.primary600, display:'inline-flex' }}>{Icon.mic(13)}</span>
        <span style={{ font:`500 12px/1.3 ${T.font}`, color:T.aiText }}>Voice note · 0:34 · हिन्दी (auto-detected)</span>
        <span style={{ flex:1 }}/>
        <button style={{ font:`600 11px/1 ${T.font}`, color:T.primary700, background:'transparent', border:'none', cursor:'pointer' }}>Translate</button>
      </div>
      {VERBATIM.map((l,i) => (
        <div key={i} style={{
          padding:'10px 12px', background:T.surface, border:`1px solid ${T.aiChip}`,
          borderRadius:8, font:`400 14px/1.55 "Noto Sans Devanagari","Inter",sans-serif`, color:T.pText,
        }}>"{l}"</div>
      ))}
      <div style={{ font:`400 11px/1.4 ${T.font}`, color:T.tText, marginTop:4, fontStyle:'italic', padding:'0 4px' }}>
        Transcribed from her voice note · preserved verbatim. AI summary above is derived from this.
      </div>
    </div>
  );
}

Object.assign(window, { IntakeColumn });
