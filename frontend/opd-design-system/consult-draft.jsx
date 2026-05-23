// consult-draft.jsx — RIGHT COLUMN · Doctor's draft (notes & prescription)
// Tabs: Notes / Prescription (Prescription selected by default).

const DRAFT = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('encounter.consult.draft', {
      findings: 'Right knee: mild swelling, tenderness over medial joint line, ROM mildly restricted. Crepitus present on flexion. Left knee unremarkable. Gait — slight antalgic on right.',
      diagnosis: 'Right knee osteoarthritis · early (grade I–II)',
      icd10: 'M17.11',
      medications: [
        { name:'Tab. Diclofenac', dose:'50 mg', schedule:'1-0-1 (BD)', timing:'After food', duration:'5 days', reason:'Pain & inflammation' },
        { name:'Tab. Pantoprazole', dose:'40 mg', schedule:'1-0-0 (OD)', timing:'Empty stomach', duration:'5 days', reason:'Gastric protection (PPI cover)' },
        { name:'Tab. Calcium + Vit D3', dose:'500 mg / 250 IU', schedule:'1-0-0 (OD)', timing:'With food', duration:'30 days', reason:'Bone health' },
      ],
      investigations: [
        { t:'X-ray right knee', sub:'AP / Lateral view · standing' },
        { t:'CBC, ESR, CRP', sub:'Rule out inflammatory arthropathy' },
        { t:'Vitamin D, HbA1c', sub:'Deficiency screen · family h/o T2DM' },
        { t:'RFT (urea, creatinine)', sub:'Baseline before NSAID course' },
      ],
      followup: '5 days · with reports',
      nextSlot: 'Mon, 18 May · 10:30 AM',
      instructions: 'Cold compress 15 min after activity. Avoid prolonged squatting and cross-legged sitting. Try to walk 20–30 min daily, on flat ground. Quadriceps exercises — handout will be sent on WhatsApp.',
    })
  : {
      findings: 'Right knee: mild swelling, tenderness over medial joint line, ROM mildly restricted. Crepitus present on flexion. Left knee unremarkable. Gait — slight antalgic on right.',
      diagnosis: 'Right knee osteoarthritis · early (grade I–II)',
      icd10: 'M17.11',
      medications: [
        { name:'Tab. Diclofenac', dose:'50 mg', schedule:'1-0-1 (BD)', timing:'After food', duration:'5 days', reason:'Pain & inflammation' },
        { name:'Tab. Pantoprazole', dose:'40 mg', schedule:'1-0-0 (OD)', timing:'Empty stomach', duration:'5 days', reason:'Gastric protection (PPI cover)' },
        { name:'Tab. Calcium + Vit D3', dose:'500 mg / 250 IU', schedule:'1-0-0 (OD)', timing:'With food', duration:'30 days', reason:'Bone health' },
      ],
      investigations: [
        { t:'X-ray right knee', sub:'AP / Lateral view · standing' },
        { t:'CBC, ESR, CRP', sub:'Rule out inflammatory arthropathy' },
        { t:'Vitamin D, HbA1c', sub:'Deficiency screen · family h/o T2DM' },
        { t:'RFT (urea, creatinine)', sub:'Baseline before NSAID course' },
      ],
      followup: '5 days · with reports',
      nextSlot: 'Mon, 18 May · 10:30 AM',
      instructions: 'Cold compress 15 min after activity. Avoid prolonged squatting and cross-legged sitting. Try to walk 20–30 min daily, on flat ground. Quadriceps exercises — handout will be sent on WhatsApp.',
    };

function currentEncounterIdForDraft() {
  const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
  return meta.encounterId
    || (window.OPDBridge && window.OPDBridge.pick && window.OPDBridge.pick('encounter.encounter.id', null))
    || null;
}

function DraftColumn() {
  const [tab, setTab] = React.useState('rx');
  const [draft, setDraft] = React.useState(DRAFT);
  const [generating, setGenerating] = React.useState(false);
  const [generatedAt, setGeneratedAt] = React.useState(null);
  const [genError, setGenError] = React.useState(null);
  const [source, setSource] = React.useState(null);

  function applyServerDraft(d) {
    if (!d) return;
    const next = {
      ...DRAFT,
      findings: d.findings || DRAFT.findings,
      diagnosis: d.diagnosis || DRAFT.diagnosis,
      icd10: d.icd10 || DRAFT.icd10,
      medications: Array.isArray(d.medications) && d.medications.length
        ? d.medications.map((m) => ({
            name: m.name || '',
            dose: m.dose || m.strength || '',
            schedule: m.frequency || m.schedule || '',
            timing: m.timing || '',
            duration: m.duration || '',
            reason: m.reason || m.indication || '',
          }))
        : DRAFT.medications,
      investigations: Array.isArray(d.investigations) && d.investigations.length
        ? d.investigations.map((iv) => ({
            t: iv.name || (typeof iv === 'string' ? iv : ''),
            sub: iv.reason || iv.why || '',
          }))
        : DRAFT.investigations,
      followup: d.followup || DRAFT.followup,
      instructions: d.instructions || d.patient_instructions || DRAFT.instructions,
    };
    setDraft(next);
  }

  async function generateDraft() {
    setGenError(null);
    const eid = currentEncounterIdForDraft();
    if (!eid) {
      setGenError('No encounter id — open via /healther/opd/doctor/consult/:id');
      return;
    }
    setGenerating(true);
    try {
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(eid)}/consult/draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      applyServerDraft(j.draft || {});
      setGeneratedAt(new Date());
      setSource(j.draft?._source || j.composition?._healther?.source || 'unknown');
    } catch (e) {
      setGenError(e?.message || String(e));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <ColumnFrame>
      <ColumnHeader>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ font:`600 15px/1.2 ${T.font}`, color:T.pText, letterSpacing:'-0.005em' }}>Your notes &amp; prescription</div>
          <div style={{ font:`400 12px/1.3 ${T.font}`, color:T.tText, marginTop:4 }}>
            Draft · not signed
            {generatedAt && (
              <span style={{ marginLeft:8, color:T.aiText }}>
                · AI draft generated {generatedAt.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' })}
                {source ? ` (${source})` : ''}
              </span>
            )}
          </div>
        </div>
        <div style={{ display:'inline-flex', padding:3, background:T.subtle, borderRadius:9 }}>
          <DraftTab active={tab==='notes'} onClick={()=>setTab('notes')}>Notes</DraftTab>
          <DraftTab active={tab==='rx'} onClick={()=>setTab('rx')}>Prescription</DraftTab>
        </div>
      </ColumnHeader>

      <div className="scroll" style={{ flex:1, overflow:'auto', padding:'16px 18px 18px' }}>
        {tab === 'rx' ? (
          <RxTab
            draft={draft}
            generating={generating}
            genError={genError}
            onGenerate={generateDraft}
          />
        ) : <NotesTab/>}
      </div>

      <div style={{
        flex:'none', padding:'10px 18px',
        borderTop:`1px solid ${T.borderSubtle}`, background:T.bgCanvas,
        display:'flex', alignItems:'center', gap:10,
      }}>
        <span style={{ color:T.tText, display:'inline-flex' }}>{Icon.camera(14)}</span>
        <button style={{
          background:'transparent', border:'none', cursor:'pointer',
          color:T.primary700, font:`500 12.5px/1.3 ${T.font}`, padding:0, textAlign:'left',
        }}>
          Photo of paper prescription
          <span style={{ color:T.tText, fontWeight:400, marginLeft:6 }}>· always an option</span>
        </button>
      </div>
    </ColumnFrame>
  );
}

function DraftTab({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{
      height:28, padding:'0 14px', borderRadius:7, border:'none',
      background: active ? T.surface : 'transparent',
      color: active ? T.pText : T.sText,
      font:`${active?600:500} 12.5px/1 ${T.font}`,
      cursor:'pointer',
      boxShadow: active ? '0 1px 2px rgba(15,31,44,0.06)' : 'none',
    }}>{children}</button>
  );
}

// ── Prescription tab ────────────────────────────────────────
function RxTab({ draft, generating, genError, onGenerate }) {
  const d = draft || DRAFT;
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* Generate draft Rx — calls /consult/draft with intake + transcript */}
      <GenerateDraftCard generating={generating} onGenerate={onGenerate} error={genError}/>

      {/* Findings */}
      <Field label="Findings">
        <TextArea
          key={`findings-${d.findings}`}
          value={d.findings}
          aiSuggested
        />
        <AIChip>Suggested from your spoken findings</AIChip>
      </Field>

      {/* Precedence chip — placed near a conflict area */}
      <PrecedenceCard/>

      {/* Diagnosis */}
      <Field label="Diagnosis (provisional)">
        <SingleInput key={`dx-${d.diagnosis}`} value={d.diagnosis}/>
        <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:6, font:`400 11.5px/1.3 ${T.font}`, color:T.tText }}>
          ICD-10 · {d.icd10 || '—'} · suggested
        </div>
      </Field>

      {/* Medications */}
      <Field label="Medications" action={<AddBtn>Add medicine</AddBtn>}>
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {d.medications.map((m, i) => (
            <RxItem
              key={`${m.name}-${i}`}
              name={m.name}
              dose={m.dose}
              schedule={m.schedule}
              timing={m.timing}
              duration={m.duration}
              reason={m.reason}
            />
          ))}
        </div>
        <AIChip>Suggested based on intake + consult · review each row</AIChip>
      </Field>

      {/* Investigations */}
      <Field label="Investigations" action={<AddBtn>Add test</AddBtn>}>
        <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
          {d.investigations.map((iv, i) => (
            <InvItem key={`${iv.t}-${i}`} t={iv.t} sub={iv.sub}/>
          ))}
        </div>
      </Field>

      {/* Follow-up */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
        <Field label="Follow-up" compact>
          <SingleInput key={`fu-${d.followup}`} value={d.followup}/>
        </Field>
        <Field label="Next slot" compact>
          <SingleInput value={d.nextSlot}/>
        </Field>
      </div>

      {/* Patient instructions */}
      <Field label="Patient instructions">
        <TextArea
          key={`inst-${d.instructions}`}
          value={d.instructions}
          rows={4}
        />
      </Field>
    </div>
  );
}

function GenerateDraftCard({ generating, onGenerate, error }) {
  return (
    <div data-opd-skip-route="true" style={{
      padding:'12px 14px',
      background:T.aiBg,
      border:`1px solid ${T.aiChip}`,
      borderLeft:`3px solid ${T.aiBorder}`,
      borderRadius:8,
      display:'flex', alignItems:'center', gap:12,
    }}>
      <span style={{ color:T.aiBorder, display:'inline-flex' }}>{Icon.sparkles(16)}</span>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`600 13px/1.3 ${T.font}`, color:T.aiText }}>Generate draft Rx from intake + consult</div>
        <div style={{ font:`400 11.5px/1.4 ${T.font}`, color:T.aiText, marginTop:2, opacity:0.85 }}>
          {error
            ? <span style={{ color:T.criticalText }}>{error}</span>
            : 'Combines AI-extracted intake with your live transcript. Edit anything below.'}
        </div>
      </div>
      <button
        onClick={onGenerate}
        disabled={generating}
        data-opd-skip-route="true"
        style={{
          flex:'none', height:34, padding:'0 14px', borderRadius:8,
          background: generating ? T.disabled : T.aiBorder,
          color:'#fff', border:'none',
          cursor: generating ? 'wait' : 'pointer',
          font:`600 12.5px/1 ${T.font}`,
          display:'inline-flex', alignItems:'center', gap:6,
        }}>
        {generating ? 'Generating…' : 'Generate draft Rx'}
      </button>
    </div>
  );
}

function NotesTab() {
  return (
    <div>
      <div style={{ font:`400 13px/1.5 ${T.font}`, color:T.tText, fontStyle:'italic' }}>
        Free-form notes view. Currently empty — switch to Prescription to continue.
      </div>
    </div>
  );
}

// ── Field primitive ─────────────────────────────────────────
function Field({ label, action, compact, children }) {
  return (
    <div>
      <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', marginBottom: compact ? 5 : 7 }}>
        <FieldLabel style={{ margin:0 }}>{label}</FieldLabel>
        {action}
      </div>
      {children}
    </div>
  );
}

function AddBtn({ children }) {
  return (
    <button style={{
      display:'inline-flex', alignItems:'center', gap:4,
      background:'transparent', border:'none', cursor:'pointer',
      color:T.primary600, font:`600 11.5px/1 ${T.font}`,
      padding:0,
    }}>{Icon.plus(12)} {children}</button>
  );
}

function AIChip({ children }) {
  return (
    <div style={{
      display:'inline-flex', alignItems:'center', gap:6,
      height:22, padding:'0 9px', marginTop:8,
      borderRadius:999, background:T.aiChip, color:T.aiText,
      font:`600 11px/1 ${T.font}`,
    }}>
      <span style={{ display:'inline-flex' }}>{Icon.sparkles(11)}</span>
      {children}
    </div>
  );
}

function SingleInput({ value }) {
  return (
    <input defaultValue={value} style={{
      width:'100%', height:38, padding:'0 12px',
      background:T.sunken, border:`1px solid transparent`,
      borderRadius:8, font:`500 13.5px/1 ${T.font}`, color:T.pText,
      outline:'none', boxSizing:'border-box',
    }}/>
  );
}

function TextArea({ value, rows=3, aiSuggested }) {
  return (
    <div style={{ position:'relative' }}>
      <textarea defaultValue={value} rows={rows} style={{
        width:'100%', padding:'10px 12px',
        background: aiSuggested ? T.aiBg : T.sunken,
        border: aiSuggested ? `1px solid ${T.aiChip}` : `1px solid transparent`,
        borderLeft: aiSuggested ? `3px solid ${T.aiBorder}` : `1px solid transparent`,
        borderRadius:8, font:`400 13.5px/1.55 ${T.font}`, color:T.pText,
        outline:'none', boxSizing:'border-box', resize:'vertical',
        fontFamily: T.font,
      }}/>
    </div>
  );
}

// ── Rx item row ─────────────────────────────────────────────
function RxItem({ name, dose, schedule, timing, duration, reason }) {
  return (
    <div style={{
      padding:'10px 12px', background:T.surface,
      border:`1px solid ${T.borderSubtle}`, borderRadius:8,
      display:'flex', gap:10, alignItems:'flex-start',
    }}>
      <div style={{ color:T.primary600, flex:'none', marginTop:1 }}>{Icon.pill(16)}</div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`600 13.5px/1.3 ${T.font}`, color:T.pText }}>
          {name} <span style={{ color:T.sText, fontWeight:500 }}>{dose}</span>
        </div>
        <div style={{
          display:'flex', flexWrap:'wrap', gap:6,
          marginTop:6,
          font:`500 11.5px/1 ${T.font}`,
          fontVariantNumeric:'tabular-nums',
        }}>
          <MicroChip>{schedule}</MicroChip>
          <MicroChip>{timing}</MicroChip>
          <MicroChip>{duration}</MicroChip>
        </div>
        <div style={{ font:`400 11.5px/1.3 ${T.font}`, color:T.tText, marginTop:6, fontStyle:'italic' }}>{reason}</div>
      </div>
      <div style={{ display:'flex', gap:2, flex:'none' }}>
        <RowBtn>{Icon.pencil(12)}</RowBtn>
        <RowBtn>{Icon.trash(12)}</RowBtn>
      </div>
    </div>
  );
}

function MicroChip({ children }) {
  return (
    <span style={{
      display:'inline-flex', alignItems:'center',
      padding:'3px 8px', borderRadius:6,
      background:T.subtle, color:T.sText,
    }}>{children}</span>
  );
}

function RowBtn({ children }) {
  return (
    <button style={{
      width:24, height:24, borderRadius:6, border:'none',
      background:'transparent', color:T.tText, cursor:'pointer',
      display:'inline-flex', alignItems:'center', justifyContent:'center',
    }}>{children}</button>
  );
}

function InvItem({ t, sub }) {
  return (
    <div style={{ display:'flex', gap:10, padding:'7px 10px', borderRadius:8, background:T.subtle, alignItems:'flex-start' }}>
      <div style={{ color:T.primary600, flex:'none', marginTop:2 }}>{Icon.activity(13)}</div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`500 13px/1.3 ${T.font}`, color:T.pText }}>{t}</div>
        <div style={{ font:`400 11.5px/1.3 ${T.font}`, color:T.tText, marginTop:2 }}>{sub}</div>
      </div>
      <RowBtn>{Icon.trash(11)}</RowBtn>
    </div>
  );
}

// ── Precedence card ─────────────────────────────────────────
function PrecedenceCard() {
  return (
    <div style={{
      padding:'12px 14px',
      background:T.verifiedBg,
      borderLeft:`3px solid ${T.verifiedBorder}`,
      borderRadius:8,
      border:`1px solid ${T.verifiedChip}`,
      borderLeftWidth:3,
    }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
        <span style={{
          display:'inline-flex', alignItems:'center', gap:5,
          height:20, padding:'0 8px', borderRadius:999,
          background:T.verifiedChip, color:T.verifiedText,
          font:`600 10.5px/1 ${T.font}`,
          letterSpacing:'0.02em',
        }}>
          {Icon.lock(10)}
          Doctor's input takes precedence
        </span>
      </div>
      <div style={{ font:`400 12.5px/1.5 ${T.font}`, color:T.verifiedText }}>
        AI extracted <span style={{ color:T.aiText, fontWeight:500 }}>"No lifestyle info"</span> from intake.
        You noted <span style={{ color:T.pText, fontWeight:600 }}>"sedentary, occasional walking, no smoking/alcohol"</span> from your consult.
      </div>
      <div style={{ font:`400 11.5px/1.3 ${T.font}`, color:T.tText, marginTop:6, display:'flex', alignItems:'center', gap:6 }}>
        Your consult notes have been used in the assessment.
        <span style={{ color:T.borderDefault }}>·</span>
        <button style={{ background:'transparent', border:'none', color:T.primary700, font:`600 11.5px/1 ${T.font}`, cursor:'pointer', padding:0 }}>Review conflict</button>
      </div>
    </div>
  );
}

Object.assign(window, { DraftColumn });
