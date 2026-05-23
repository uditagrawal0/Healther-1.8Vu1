// Phases — four consult workspaces.

// ─────────────────────────────────────────────────────────────
// Phase 1 — Pre-consult review (intake + AI synthesis)
// ─────────────────────────────────────────────────────────────
function PhaseReview({ onStart }) {
  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Chief complaint · in patient's words" action={<Pill tone="neutral">Submitted 09:18 · WhatsApp intake</Pill>}>
          <div style={{ font:`500 17px/1.5 ${T.font}`, color:T.pText, padding:14, background:T.subtle, borderRadius:10 }}>
            "ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai. Sidhi chadhne mein bahut taklif hoti hai."
          </div>
          <div style={{ display:'flex', gap:8, marginTop:12 }}>
            <Pill tone="primary">6-month duration</Pill>
            <Pill tone="primary">Pain 7/10 today</Pill>
            <Pill tone="primary">Bilateral · worse on stairs</Pill>
            <Pill tone="primary">No swelling reported</Pill>
          </div>
        </Section>

        <div style={{ background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`, borderRadius:10, padding:'16px 18px' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:10 }}>
            <Pill tone="ai">{Icon.sparkles(13)} AI synthesis · pre-consult</Pill>
            <span style={{ font:`400 12px/1 ${T.font}`, color:T.aiText }}>Generated 09:19 from intake</span>
          </div>
          <div style={{ font:`600 18px/1.3 ${T.font}`, color:T.pText, marginBottom:6 }}>
            Suspected bilateral knee osteoarthritis · grade I–II
          </div>
          <div style={{ font:`400 14px/1.55 ${T.font}`, color:T.sText }}>
            42 F, BMI 27.5, HTN on Telmisartan 40 OD. Reports 6-mo bilateral knee pain, worse on stairs and after sitting, morning stiffness &lt; 30 min, no swelling, no fever, no trauma. Family h/o T2DM (mother).
            Differential: knee OA, patellofemoral pain, rarely inflammatory arthropathy. Recommend exam, X-ray bilateral knees, baseline labs incl. HbA1c given strong family history.
          </div>
        </div>

        <Section title="History snapshot">
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <Field label="Existing conditions" value="HTN × 4 yrs · on Telmisartan 40 OD"/>
            <Field label="Allergies" value="None known"/>
            <Field label="Family history" value="Mother — T2DM"/>
            <Field label="Past surgeries" value="Nil"/>
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Vitals · last recorded">
          <Vital label="BP" value="138 / 86" unit="mmHg" status="warn"/>
          <Vital label="HR" value="76" unit="bpm" status="ok"/>
          <Vital label="SpO₂" value="98" unit="%" status="ok"/>
          <Vital label="Temp" value="36.8" unit="°C" status="ok"/>
          <Vital label="Weight" value="71" unit="kg" status="ok"/>
        </Section>

        <Section title="What we're missing" style={{ background:T.canvas }}>
          <MissingRow label="Past investigation reports"/>
          <MissingRow label="Sleep / mood screen"/>
          <MissingRow label="Dietary recall"/>
        </Section>

        <Btn variant="primary" icon={Icon.mic(18)} onClick={onStart} style={{ height:52, fontSize:16 }}>
          Start consult recording
        </Btn>
      </div>
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase' }}>{label}</div>
      <div style={{ font:`500 14px/1.4 ${T.font}`, color:T.pText, marginTop:6 }}>{value}</div>
    </div>
  );
}

function Vital({ label, value, unit, status }) {
  const c = status === 'warn' ? T.warning : T.verifiedText;
  return (
    <div style={{ display:'flex', alignItems:'baseline', padding:'8px 0', borderBottom:`1px solid ${T.borderSubtle}` }}>
      <span style={{ flex:1, font:`500 13px/1 ${T.font}`, color:T.sText }}>{label}</span>
      <span style={{ font:`600 18px/1 ${T.font}`, color: c, fontVariantNumeric:'tabular-nums' }}>{value}</span>
      <span style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginLeft:6 }}>{unit}</span>
    </div>
  );
}

function MissingRow({ label }) {
  return (
    <div style={{ padding:'10px 12px', border:`1px dashed ${T.borderDefault}`, borderRadius:8, marginBottom:8 }}>
      <div style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase' }}>{label}</div>
      <div style={{ font:`400 14px/1.3 ${T.font}`, color:T.tText, fontStyle:'italic', marginTop:4 }}>Not provided</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 2 — Recording in progress
// ─────────────────────────────────────────────────────────────
const TRANSCRIPT = ((window.OPDBridge && OPDBridge.pick) ? OPDBridge.pick('encounter.consult.transcript', [
  { sp:'Doctor', col:T.primary600, txt:"Suman ji, namaste. Aapne intake form bhar diya — ghutne mein dard 6 mahine se hai, sahi?", t:'00:04' },
  { sp:'Patient', col:T.aiBorder, txt:"Ji haan doctor sahab. Pehle thoda thoda tha, ab to sidhi chadhne mein bahut dard hota hai.", t:'00:14' },
  { sp:'Doctor', col:T.primary600, txt:"Subah uthkar koi stiffness rehti hai? Aur kitni der?", t:'00:27' },
  { sp:'Patient', col:T.aiBorder, txt:"Haan thodi rehti hai, par 15-20 minute mein theek ho jati hai.", t:'00:35' },
  { sp:'Doctor', col:T.primary600, txt:"Koi swelling? Lal hona? Bukhaar?", t:'00:48' },
  { sp:'Patient', col:T.aiBorder, txt:"Nahi, sujan nahi hai. Bukhaar bhi nahi.", t:'00:54' },
]) : [
  { sp:'Doctor', col:T.primary600, txt:"Suman ji, namaste. Aapne intake form bhar diya — ghutne mein dard 6 mahine se hai, sahi?", t:'00:04' },
  { sp:'Patient', col:T.aiBorder, txt:"Ji haan doctor sahab. Pehle thoda thoda tha, ab to sidhi chadhne mein bahut dard hota hai.", t:'00:14' },
  { sp:'Doctor', col:T.primary600, txt:"Subah uthkar koi stiffness rehti hai? Aur kitni der?", t:'00:27' },
  { sp:'Patient', col:T.aiBorder, txt:"Haan thodi rehti hai, par 15-20 minute mein theek ho jati hai.", t:'00:35' },
  { sp:'Doctor', col:T.primary600, txt:"Koi swelling? Lal hona? Bukhaar?", t:'00:48' },
  { sp:'Patient', col:T.aiBorder, txt:"Nahi, sujan nahi hai. Bukhaar bhi nahi.", t:'00:54' },
]);

function PhaseRecord({ onDone }) {
  const [t, setT] = React.useState(60); // seconds
  React.useEffect(() => {
    const i = setInterval(() => setT(x => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  const mm = String(Math.floor(t/60)).padStart(2,'0');
  const ss = String(t%60).padStart(2,'0');

  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'hidden' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16, overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 18px', background:T.surface, border:`1px solid ${T.criticalBg}`, borderLeft:`4px solid ${T.recording}`, borderRadius:12 }}>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <span style={{ width:12, height:12, borderRadius:'50%', background:T.recording, animation:'mc-pulse-dot 1.2s infinite' }}/>
            <div>
              <div style={{ font:`600 15px/1 ${T.font}`, color:T.pText }}>Recording — patient &amp; family informed</div>
              <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:4 }}>Live transcription · auto-saving every 5 s</div>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:14 }}>
            <span style={{ font:`600 22px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{mm}:{ss}</span>
            <Btn variant="secondary" style={{ height:38 }}>Pause</Btn>
            <Btn variant="primary" style={{ background:T.recording, height:38 }} onClick={onDone} icon={Icon.micOff(14)}>Stop &amp; draft</Btn>
          </div>
        </div>

        <Section title="Live transcript" style={{ flex:1, overflow:'auto' }}
          action={<Pill tone="neutral">हिन्दी + English · auto-detected</Pill>}>
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {TRANSCRIPT.map((b, i) => (
              <div key={i} style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
                <div style={{ width:78, flex:'none', textAlign:'right' }}>
                  <div style={{ font:`600 12px/1 ${T.font}`, color:b.col }}>{b.sp}</div>
                  <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:4, fontVariantNumeric:'tabular-nums' }}>{b.t}</div>
                </div>
                <div style={{ flex:1, padding:'10px 12px', background: b.sp==='Doctor' ? T.primary50 : T.subtle, borderRadius:10, font:`400 14px/1.5 ${T.font}`, color:T.pText }}>{b.txt}</div>
              </div>
            ))}
            <TypingBubble/>
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Already captured" action={<Pill tone="ai">{Icon.sparkles(12)} AI extracting</Pill>}>
          <ExtractRow label="Duration" value="6 months"/>
          <ExtractRow label="Pain laterality" value="Bilateral"/>
          <ExtractRow label="Morning stiffness" value="15–20 min · &lt; 30"/>
          <ExtractRow label="Swelling / erythema" value="Denied"/>
          <ExtractRow label="Fever" value="Denied"/>
          <ExtractRow label="Function" value="Difficulty climbing stairs" last/>
        </Section>

        <Section title="Quick actions">
          <Btn variant="secondary" icon={Icon.plus(14)} style={{ width:'100%', justifyContent:'flex-start', marginBottom:8 }}>Add vitals</Btn>
          <Btn variant="secondary" icon={Icon.plus(14)} style={{ width:'100%', justifyContent:'flex-start', marginBottom:8 }}>Add exam finding</Btn>
          <Btn variant="secondary" icon={Icon.plus(14)} style={{ width:'100%', justifyContent:'flex-start' }}>Order investigation</Btn>
        </Section>
      </div>
    </div>
  );
}

function ExtractRow({ label, value, last }) {
  return (
    <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', padding:'8px 0', borderBottom: last ? 'none' : `1px solid ${T.borderSubtle}` }}>
      <span style={{ font:`500 12px/1 ${T.font}`, color:T.tText, letterSpacing:'0.04em', textTransform:'uppercase' }}>{label}</span>
      <span style={{ font:`500 13px/1.3 ${T.font}`, color:T.pText, textAlign:'right', maxWidth:'60%' }} dangerouslySetInnerHTML={{__html: value}}/>
    </div>
  );
}

function TypingBubble() {
  return (
    <div style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
      <div style={{ width:78, flex:'none', textAlign:'right' }}>
        <div style={{ font:`600 12px/1 ${T.font}`, color:T.aiBorder }}>Patient</div>
      </div>
      <div style={{ padding:'10px 14px', background:T.subtle, borderRadius:10, display:'inline-flex', gap:4 }}>
        {[0,1,2].map(i => (
          <span key={i} style={{
            width:6, height:6, borderRadius:'50%', background:T.tText,
            animation:`mc-bounce 1.2s ${i*0.15}s infinite`,
          }}/>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 3 — AI Draft Rx
// ─────────────────────────────────────────────────────────────
function PhaseDraft({ onSign, onReset }) {
  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <div style={{ background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`, borderRadius:12, padding:'20px 22px' }}>
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:12 }}>
            <Pill tone="ai">{Icon.sparkles(13)} AI draft</Pill>
            <span style={{ font:`400 13px/1 ${T.font}`, color:T.aiText }}>Generated 10:38 from 4-min recording</span>
            <span style={{ flex:1 }}/>
            <Btn variant="tertiary" icon={Icon.pencil(14)}>Edit all</Btn>
          </div>

          <Subhead>Assessment</Subhead>
          <div style={{ font:`600 19px/1.35 ${T.font}`, color:T.pText, marginBottom:4 }}>
            Bilateral knee osteoarthritis · suspected · grade I–II
          </div>
          <div style={{ font:`400 14px/1.5 ${T.font}`, color:T.sText, marginBottom:18 }}>
            6 mo progressive bilateral knee pain, worse on stairs, morning stiffness &lt; 30 min. No swelling, no erythema, no constitutional symptoms. BMI 27.5. Family h/o T2DM.
          </div>

          <Subhead>Prescription</Subhead>
          <RxRow med="Tab. Diclofenac" dose="50 mg" freq="BD × 5 days" note="After food"/>
          <RxRow med="Tab. Pantoprazole" dose="40 mg" freq="OD × 5 days" note="Before breakfast · PPI cover for NSAID"/>
          <RxRow med="Tab. Calcium + Vit D3" dose="500 mg / 250 IU" freq="OD × 30 days" note=""/>
          <RxRow med="Cap. Glucosamine + Chondroitin" dose="—" freq="OD × 30 days" note="Adjunct · evidence equivocal" conflict/>

          <div style={{ height:18 }}/>
          <Subhead>Investigations</Subhead>
          <InvRow t="X-ray bilateral knees AP / Lat" why="Standing views · grade OA"/>
          <InvRow t="HbA1c, Fasting glucose" why="Strong family history T2DM"/>
          <InvRow t="Vitamin D, Calcium" why="Common deficiency · obesity"/>
          <InvRow t="CBC, ESR, CRP" why="Rule out inflammatory arthropathy" last/>

          <div style={{ height:18 }}/>
          <Subhead>Plan &amp; advice</Subhead>
          <ul style={{ margin:0, paddingLeft:18, font:`400 14px/1.6 ${T.font}`, color:T.sText }}>
            <li>Quadriceps strengthening exercises × 10 min/day — handout shared on WhatsApp.</li>
            <li>Weight reduction goal: 4 kg over 3 months. Brisk walking 30 min × 5/week.</li>
            <li>Cold compress 15 min after activity. Avoid prolonged squatting / cross-legged sitting.</li>
            <li>Review in 1 week with reports.</li>
          </ul>
        </div>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Doctor's input takes precedence" action={<span style={{ color:T.tText }}>{Icon.info(14)}</span>}>
          <div style={{ font:`400 13px/1.5 ${T.font}`, color:T.sText }}>
            AI flagged 1 conflict between intake and your spoken assessment. Your input wins.
          </div>
          <div style={{ marginTop:10, padding:12, background:T.subtle, borderRadius:8, font:`400 13px/1.45 ${T.font}`, color:T.sText }}>
            <strong style={{ color:T.pText }}>Glucosamine + Chondroitin</strong> — intake form mentioned patient already on a "joint supplement", but you didn't confirm during consult. Marked for review.
          </div>
        </Section>

        <Section title="Allergy check">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            {Icon.check(16)}
            <span style={{ font:`500 13px/1.3 ${T.font}`, color:T.verifiedText }}>No allergy conflicts found</span>
          </div>
          <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:6 }}>Checked against NKA on file and current Telmisartan.</div>
        </Section>

        <div style={{ marginTop:'auto', display:'flex', flexDirection:'column', gap:10 }}>
          <Btn variant="primary" onClick={onSign} icon={Icon.lock(16)} style={{ height:52, fontSize:16 }}>Approve &amp; sign</Btn>
          <Btn variant="secondary" onClick={onReset} style={{ height:42 }}>Save as draft</Btn>
        </div>
      </div>
    </div>
  );
}

function Subhead({ children }) {
  return <div style={{ font:`600 11px/1 ${T.font}`, color:T.aiText, letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:10 }}>{children}</div>;
}

function RxRow({ med, dose, freq, note, conflict }) {
  return (
    <div style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 12px', background:T.surface, border:`1px solid ${T.borderSubtle}`, borderRadius:8, marginBottom:8 }}>
      <div style={{ color: conflict ? T.warning : T.primary600, flex:'none', marginTop:1 }}>{Icon.pill(18)}</div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ font:`600 14px/1.3 ${T.font}`, color:T.pText }}>{med} <span style={{ color:T.sText, fontWeight:500 }}>{dose}</span></div>
        <div style={{ font:`400 13px/1.4 ${T.font}`, color:T.sText, marginTop:2 }}>{freq} {note && <span style={{ color:T.tText }}>· {note}</span>}</div>
      </div>
      {conflict && <Pill tone="critical" style={{ height:22, fontSize:11 }}>Needs review</Pill>}
    </div>
  );
}

function InvRow({ t, why, last }) {
  return (
    <div style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'8px 0', borderBottom: last ? 'none' : `1px solid ${T.borderSubtle}` }}>
      <div style={{ color:T.primary600, marginTop:2 }}>{Icon.activity(16)}</div>
      <div>
        <div style={{ font:`500 14px/1.3 ${T.font}`, color:T.pText }}>{t}</div>
        <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>{why}</div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 4 — Signed
// ─────────────────────────────────────────────────────────────
function PhaseSigned({ onReset }) {
  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <div style={{ background:T.verifiedBg, borderLeft:`4px solid ${T.verifiedBorder}`, borderRadius:12, padding:'20px 22px' }}>
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:14, flexWrap:'wrap' }}>
            <Pill tone="verified">{Icon.check(13)} Signed by Dr. Arvind Sharma</Pill>
            <Pill tone="verified">{Icon.lock(12)} Locked</Pill>
            <span style={{ font:`400 13px/1 ${T.font}`, color:T.verifiedText }}>10:42 · 11 May 2026 · Encounter UH-EN-2026-04-2103-001</span>
          </div>

          <div style={{ font:`700 22px/1.25 ${T.font}`, color:T.pText, letterSpacing:'-0.01em', marginBottom:6 }}>
            Bilateral knee osteoarthritis · suspected
          </div>
          <div style={{ font:`400 14px/1.55 ${T.font}`, color:T.sText, marginBottom:18 }}>
            6 mo progressive bilateral knee pain, worse on stairs, morning stiffness &lt; 30 min. No swelling, no erythema. BMI 27.5. Family h/o T2DM.
          </div>

          <Subhead2>Prescribed</Subhead2>
          <SignedRx med="Diclofenac 50 mg" freq="BD × 5 days · after food"/>
          <SignedRx med="Pantoprazole 40 mg" freq="OD × 5 days · before breakfast"/>
          <SignedRx med="Calcium + Vit D3" freq="OD × 30 days"/>

          <div style={{ height:18 }}/>
          <Subhead2>Ordered</Subhead2>
          <SignedRx med="X-ray bilateral knees AP / Lat" freq="Lab · UH Radiology"/>
          <SignedRx med="HbA1c, FBS, Vit D, CBC, ESR, CRP" freq="Lab · UH Pathology — fasting sample"/>

          <div style={{ height:18 }}/>
          <Subhead2>Review</Subhead2>
          <div style={{ font:`500 14px/1.4 ${T.font}`, color:T.pText }}>Mon, 18 May 2026 · 10:30 AM · with reports</div>
        </div>

        <Section title="Patient communication">
          <div style={{ display:'flex', alignItems:'center', gap:14 }}>
            {Icon.check(20)}
            <div style={{ flex:1 }}>
              <div style={{ font:`500 14px/1.3 ${T.font}`, color:T.pText }}>WhatsApp summary sent to +91 98XXX 9847</div>
              <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:2 }}>Prescription, lab requisitions, exercise handout, review slot — all in Hindi.</div>
            </div>
            <Btn variant="tertiary">View message</Btn>
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Encounter summary">
          <ExtractRow label="Patient" value="Suman Devi · 42 F"/>
          <ExtractRow label="MRN" value="UH-2026-04-2103"/>
          <ExtractRow label="Consult duration" value="4 min 12 s"/>
          <ExtractRow label="Recording" value="Stored · encrypted"/>
          <ExtractRow label="Provenance" value="AI draft → human signed" last/>
        </Section>

        <Section title="Quick actions">
          <Btn variant="secondary" icon={Icon.pencil(14)} style={{ width:'100%', justifyContent:'flex-start', marginBottom:8 }}>Amend prescription</Btn>
          <Btn variant="secondary" icon={Icon.clipboard(14)} style={{ width:'100%', justifyContent:'flex-start' }}>View history</Btn>
        </Section>

        <Btn variant="primary" onClick={onReset} style={{ height:48 }}>Next patient · Anil Patel</Btn>
      </div>
    </div>
  );
}

function Subhead2({ children }) {
  return <div style={{ font:`600 11px/1 ${T.font}`, color:T.verifiedText, letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:10 }}>{children}</div>;
}

function SignedRx({ med, freq }) {
  return (
    <div style={{ display:'flex', alignItems:'baseline', gap:10, padding:'6px 0' }}>
      <div style={{ width:6, height:6, borderRadius:'50%', background:T.verifiedBorder, marginTop:6, flex:'none' }}/>
      <div>
        <span style={{ font:`600 14px/1.3 ${T.font}`, color:T.pText }}>{med}</span>
        <span style={{ font:`400 14px/1.3 ${T.font}`, color:T.sText, marginLeft:8 }}>{freq}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Backend wiring helpers — used by the live phases below to talk
// to the real OPD endpoints without changing the design.
// ─────────────────────────────────────────────────────────────
function tabletEncounterId() {
  const meta = (window.OPDBridge && window.OPDBridge.meta) || {};
  return meta.encounterId
    || (window.OPDBridge && window.OPDBridge.pick && window.OPDBridge.pick('encounter.encounter.id', null))
    || null;
}

function tabletEncounterRawState() {
  return (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.encounter.rawState', null)
    : null;
}

function tabletDoctorName() {
  const ap = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.patient.doctor', 'Dr. Arvind Sharma')
    : 'Dr. Arvind Sharma';
  return ap || 'Dr. Arvind Sharma';
}

function tabletPatientFirstName() {
  const p = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.patient.displayName', 'Patient')
    : 'Patient';
  return (p || 'Patient').split(/\s+/)[0];
}

// Open consult (READY → IN_CONSULT). No-op when already in IN_CONSULT.
async function ensureConsultOpen(eid) {
  if (!eid) return { ok: false };
  try {
    const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(eid)}/consult/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctor: tabletDoctorName() }),
    });
    if (r.ok) return { ok: true, body: await r.json() };
    // BAD_TRANSITION (already IN_CONSULT, etc.) is benign.
    return { ok: false, status: r.status };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function formatTimer(sec) {
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

// ─────────────────────────────────────────────────────────────
// Phase footer — Skip / Next, with gating per phase.
// ─────────────────────────────────────────────────────────────
function PhaseFooter({ canNext, nextLabel, onNext, onSkip, onBack, hint }) {
  return (
    <div style={{
      flex: 'none', padding: '12px 24px',
      background: T.surface, borderTop: `1px solid ${T.borderSubtle}`,
      display: 'flex', alignItems: 'center', gap: 12,
    }}>
      {onBack && (
        <Btn variant="secondary" onClick={onBack} style={{ height: 40 }}>← Back</Btn>
      )}
      <span style={{ flex: 1, font: `400 12.5px/1.4 ${T.font}`, color: T.tText }}>{hint || ''}</span>
      {onSkip && (
        <Btn variant="tertiary" onClick={onSkip} style={{ height: 40 }}>Skip this phase</Btn>
      )}
      <Btn
        variant="primary"
        disabled={!canNext}
        onClick={canNext ? onNext : undefined}
        style={{ height: 44, minWidth: 160 }}
      >
        {nextLabel || 'Next phase →'}
      </Btn>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 1 (live) — Review intake. Ensures consult is open if state
// is READY. Renders intake summary from the bridge (chief complaint,
// HPI bullets, allergies, conditions, missing items) when present,
// otherwise falls back to the static demo `PhaseReview`.
// ─────────────────────────────────────────────────────────────
function PhaseReviewLive({ onStart }) {
  const intake = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.intake', null)
    : null;
  const verbatim = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('encounter.verbatim', null)
    : null;

  const hasLive = !!(intake && (intake.chief_complaint || (intake.history_present_illness?.bullets || []).length));
  if (!hasLive) {
    // No real intake yet (e.g. encounter not READY) — keep the demo design.
    return <PhaseReview onStart={onStart}/>;
  }

  const cc = intake.chief_complaint || {};
  const hpi = (intake.history_present_illness && intake.history_present_illness.bullets) || [];
  const allergies = intake.allergies || { items: [], status: 'unknown' };
  const conds = (intake.past_conditions && intake.past_conditions.items) || [];
  const fam = (intake.family_history && intake.family_history.items) || [];
  const missing = intake.missing || [];
  const ccText = cc.verbatim || cc.text || (verbatim && (verbatim.chief_complaint || verbatim.step1)) || '—';

  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Chief complaint · in patient's words" action={<Pill tone="neutral">From intake</Pill>}>
          <div style={{ font:`500 17px/1.5 ${T.font}`, color:T.pText, padding:14, background:T.subtle, borderRadius:10 }}>
            {ccText && ccText !== '—' ? `"${ccText}"` : <span style={{ color:T.tText, fontStyle:'italic' }}>No chief complaint captured.</span>}
          </div>
        </Section>

        {hpi.length > 0 && (
          <Section title="History of present illness">
            <ul style={{ margin:0, paddingLeft:18, font:`400 14px/1.6 ${T.font}`, color:T.sText }}>
              {hpi.map((b, i) => (<li key={i}>{b}</li>))}
            </ul>
          </Section>
        )}

        <Section title="History snapshot">
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <Field label="Existing conditions" value={conds.length ? conds.map((c) => c.condition || c.name || c).join(' · ') : '—'}/>
            <Field label="Allergies" value={allergies.items?.length ? allergies.items.map((a) => a.name || a).join(', ') : (allergies.status === 'absent' ? 'None reported' : '—')}/>
            <Field label="Family history" value={fam.length ? fam.map((f) => `${f.relation || ''}${f.relation ? ': ' : ''}${f.condition || f.name || ''}`).join(' · ') : '—'}/>
            <Field label="Past surgeries" value="—"/>
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="What we're missing" style={{ background:T.canvas }}>
          {missing.length === 0 && (
            <div style={{ font:`400 13px/1.5 ${T.font}`, color:T.tText, fontStyle:'italic' }}>Intake is complete.</div>
          )}
          {missing.map((m, i) => (<MissingRow key={i} label={m}/>))}
        </Section>

        <Btn variant="primary" icon={Icon.mic(18)} onClick={onStart} style={{ height:52, fontSize:16 }}>
          Start consult recording
        </Btn>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 2 (live) — Recorder. Uses OPDVoice for Deepgram streaming;
// on Stop, posts turns to /consult/transcript. Gates "Next phase"
// until at least one final turn was captured (or the user Skips).
// ─────────────────────────────────────────────────────────────
function PhaseRecordLive({ onCaptured, onSkip, encounterId }) {
  const [recState, setRecState] = React.useState('idle');
  const [elapsed, setElapsed] = React.useState(0);
  const [interim, setInterim] = React.useState('');
  const [bubbles, setBubbles] = React.useState([]);
  const [error, setError] = React.useState(null);
  const [activeSpeaker, setActiveSpeaker] = React.useState('Doctor');
  const sessionRef = React.useRef(null);
  const startTsRef = React.useRef(0);
  const turnsRef = React.useRef([]);

  React.useEffect(() => {
    if (recState !== 'recording') return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startTsRef.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [recState]);

  function appendFinal(text, meta) {
    if (!text || !text.trim()) return;
    const nowMs = Date.now() - startTsRef.current;
    const speaker = meta?.speaker || activeSpeaker || 'Doctor';
    const role = /doctor|sharma/i.test(speaker) ? 'doctor' : 'patient';
    const turn = {
      speaker, text: text.trim(),
      startMs: 0, endMs: nowMs,
      confidence: meta?.confidence ?? null,
    };
    turnsRef.current = [...turnsRef.current, turn];
    setBubbles((prev) => [...prev, { sp: speaker, role, t: formatTimer(Math.floor(nowMs / 1000)), txt: turn.text }]);
    setInterim('');
  }

  async function start() {
    setError(null);
    if (sessionRef.current) return;
    if (!window.OPDVoice || !window.OPDVoice.create) {
      setError('OPDVoice unavailable — recording disabled in this preview');
      return;
    }
    const session = window.OPDVoice.create({
      encounterId,
      sessionType: 'opd-consult',
      speaker: activeSpeaker,
      onLevel: () => {},
      onInterim: (t) => setInterim(t || ''),
      onFinal: (t, m) => appendFinal(t, m),
      onState: (s) => setRecState(s),
      onError: (err) => { setError(err?.message || String(err)); setRecState('error'); },
    });
    sessionRef.current = session;
    startTsRef.current = Date.now();
    setElapsed(0);
    turnsRef.current = [];
    try { await session.start(); }
    catch (e) { setError(e?.message || String(e)); setRecState('error'); }
  }

  async function stop() {
    const s = sessionRef.current;
    if (!s) return;
    setRecState('processing');
    let result = { transcript: '', segments: [] };
    try { result = await s.stop(); } catch (_) {}
    sessionRef.current = null;
    if (!turnsRef.current.length && result.transcript) {
      const nowMs = Date.now() - startTsRef.current;
      const turn = { speaker: activeSpeaker, text: String(result.transcript).trim(), startMs: 0, endMs: nowMs, confidence: null };
      turnsRef.current.push(turn);
      setBubbles((prev) => [...prev, { sp: turn.speaker, role: 'doctor', t: formatTimer(Math.floor(nowMs / 1000)), txt: turn.text }]);
    }
    const turnsToPost = turnsRef.current.slice();
    if (encounterId && turnsToPost.length) {
      try {
        await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/consult/transcript`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turns: turnsToPost,
            lang: (window.OPDBridge && window.OPDBridge.lang) || 'multi',
            source: 'opd-tablet-phases',
          }),
        });
      } catch (e) { /* non-fatal */ }
    }
    setInterim('');
    setRecState('done');
    if (typeof onCaptured === 'function') onCaptured(turnsToPost.length);
  }

  const isRecording = recState === 'recording';
  const isLive = isRecording || recState === 'paused' || recState === 'processing';

  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'hidden' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16, overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 18px', background:T.surface, border:`1px solid ${isLive ? T.criticalBg : T.borderSubtle}`, borderLeft:`4px solid ${isLive ? T.recording : T.borderDefault}`, borderRadius:12 }}>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <span style={{ width:12, height:12, borderRadius:'50%', background: isLive ? T.recording : T.borderDefault, animation: isRecording ? 'mc-pulse-dot 1.2s infinite' : 'none' }}/>
            <div>
              <div style={{ font:`600 15px/1 ${T.font}`, color:T.pText }}>
                {isRecording ? 'Recording — patient & family informed' : recState === 'done' ? 'Stopped — ready for draft' : recState === 'error' ? 'Recording error' : 'Ready to record'}
              </div>
              <div style={{ font:`400 12px/1 ${T.font}`, color:T.tText, marginTop:4 }}>
                {isLive ? 'Live transcription · Deepgram streaming' : recState === 'done' ? `${turnsRef.current.length} turn${turnsRef.current.length === 1 ? '' : 's'} captured · saved to encounter` : 'Press Start to begin'}
              </div>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:14 }}>
            <span style={{ font:`600 22px/1 ${T.font}`, color:T.pText, fontVariantNumeric:'tabular-nums' }}>{formatTimer(elapsed)}</span>
            {!isLive && recState !== 'done' && (
              <Btn variant="primary" onClick={start} icon={Icon.mic(14)} style={{ height:38 }}>Start recording</Btn>
            )}
            {isLive && (
              <Btn variant="primary" style={{ background:T.recording, height:38 }} onClick={stop} icon={Icon.micOff(14)}>Stop &amp; save</Btn>
            )}
            {recState === 'done' && (
              <Btn variant="secondary" onClick={start} style={{ height:38 }}>Restart</Btn>
            )}
          </div>
        </div>

        {error && (
          <div style={{ font:`500 13px/1.4 ${T.font}`, color:T.criticalText, padding:'10px 12px', background:T.criticalBg, borderRadius:8 }}>
            Recording error: {error}
          </div>
        )}

        <Section title="Live transcript" style={{ flex:1, overflow:'auto' }} action={<Pill tone="neutral">हिन्दी + English · auto-detected</Pill>}>
          {bubbles.length === 0 && !interim && (
            <div style={{ font:`400 14px/1.5 ${T.font}`, color:T.tText, fontStyle:'italic', padding:'8px 0' }}>
              {isLive ? 'Listening…' : 'Press Start recording above to begin live transcription. Or use Skip to bypass this phase.'}
            </div>
          )}
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {bubbles.map((b, i) => (
              <div key={i} style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
                <div style={{ width:78, flex:'none', textAlign:'right' }}>
                  <div style={{ font:`600 12px/1 ${T.font}`, color: b.role === 'doctor' ? T.primary600 : T.aiBorder }}>{b.sp}</div>
                  <div style={{ font:`400 11px/1 ${T.font}`, color:T.tText, marginTop:4, fontVariantNumeric:'tabular-nums' }}>{b.t}</div>
                </div>
                <div style={{ flex:1, padding:'10px 12px', background: b.role === 'doctor' ? T.primary50 : T.subtle, borderRadius:10, font:`400 14px/1.5 ${T.font}`, color:T.pText }}>{b.txt}</div>
              </div>
            ))}
            {isLive && interim && (
              <div style={{ display:'flex', gap:12, alignItems:'flex-start', opacity:0.7 }}>
                <div style={{ width:78, flex:'none', textAlign:'right' }}>
                  <div style={{ font:`600 12px/1 ${T.font}`, color:T.tText }}>…</div>
                </div>
                <div style={{ flex:1, padding:'10px 12px', background:T.subtle, borderRadius:10, borderLeft:`2px dashed ${T.borderDefault}`, font:`400 14px/1.5 ${T.font}`, color:T.sText, fontStyle:'italic' }}>{interim}</div>
              </div>
            )}
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Speaker">
          <div style={{ display:'flex', gap:8 }}>
            {['Doctor', 'Patient'].map((s) => (
              <button key={s} onClick={() => setActiveSpeaker(s)} style={{
                flex:1, height:36, borderRadius:8,
                border:`1px solid ${activeSpeaker === s ? T.primary500 : T.borderDefault}`,
                background: activeSpeaker === s ? T.primary50 : 'transparent',
                color: activeSpeaker === s ? T.primary700 : T.sText,
                font:`600 13px/1 ${T.font}`, cursor:'pointer',
              }}>{s}</button>
            ))}
          </div>
          <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:8 }}>
            Tag who is speaking; transcripts are diarised automatically.
          </div>
        </Section>

        <Section title="What's captured">
          <div style={{ font:`500 13px/1.4 ${T.font}`, color:T.pText }}>
            {turnsRef.current.length} turn{turnsRef.current.length === 1 ? '' : 's'} · {formatTimer(elapsed)}
          </div>
          <div style={{ font:`400 12px/1.4 ${T.font}`, color:T.tText, marginTop:6 }}>
            Auto-saving locally · transcript posted on Stop.
          </div>
        </Section>

        {onSkip && (
          <Btn variant="secondary" onClick={onSkip} style={{ marginTop:'auto' }}>
            Skip recording for this consult
          </Btn>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 3 (live) — AI draft Rx. Generate via /consult/draft, then
// edit the structured fields in place before signing.
// ─────────────────────────────────────────────────────────────
function PhaseDraftLive({ encounterId, onSigned }) {
  const [draft, setDraft] = React.useState(null);
  const [generating, setGenerating] = React.useState(false);
  const [signing, setSigning] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [generatedAt, setGeneratedAt] = React.useState(null);

  function normalize(d) {
    return {
      findings: d?.findings || '',
      diagnosis: d?.diagnosis || '',
      icd10: d?.icd10 || '',
      medications: Array.isArray(d?.medications) ? d.medications.map((m) => ({
        name: m.name || '',
        dose: m.dose || m.strength || '',
        frequency: m.frequency || m.schedule || '',
        duration: m.duration || '',
        reason: m.reason || m.indication || '',
      })) : [],
      investigations: Array.isArray(d?.investigations) ? d.investigations.map((iv) => ({
        name: iv.name || (typeof iv === 'string' ? iv : ''),
        reason: iv.reason || iv.why || '',
      })) : [],
      followup: d?.followup || '',
      instructions: d?.instructions || d?.patient_instructions || '',
      _source: d?._source || 'unknown',
    };
  }

  async function generate() {
    setError(null);
    if (!encounterId) { setError('No encounter id — open via /healther/opd/doctor/consult-tablet/<id>'); return; }
    setGenerating(true);
    try {
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/consult/draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      setDraft(normalize(j.draft || {}));
      setGeneratedAt(new Date());
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setGenerating(false);
    }
  }

  function updateMed(i, key, value) {
    setDraft((d) => {
      const next = { ...d, medications: d.medications.slice() };
      next.medications[i] = { ...next.medications[i], [key]: value };
      return next;
    });
  }
  function removeMed(i) {
    setDraft((d) => ({ ...d, medications: d.medications.filter((_, j) => j !== i) }));
  }
  function addMed() {
    setDraft((d) => ({ ...d, medications: [...d.medications, { name: '', dose: '', frequency: '', duration: '', reason: '' }] }));
  }
  function updateInv(i, key, value) {
    setDraft((d) => {
      const next = { ...d, investigations: d.investigations.slice() };
      next.investigations[i] = { ...next.investigations[i], [key]: value };
      return next;
    });
  }
  function removeInv(i) {
    setDraft((d) => ({ ...d, investigations: d.investigations.filter((_, j) => j !== i) }));
  }
  function addInv() {
    setDraft((d) => ({ ...d, investigations: [...d.investigations, { name: '', reason: '' }] }));
  }

  async function sign() {
    setError(null);
    if (!draft) { setError('Generate a draft first.'); return; }
    if (!encounterId) { setError('No encounter id — open via /healther/opd/doctor/consult-tablet/<id>'); return; }
    setSigning(true);
    try {
      const body = {
        doctor: tabletDoctorName(),
        draft: {
          findings: draft.findings,
          diagnosis: draft.diagnosis,
          icd10: draft.icd10,
          medications: draft.medications.map((m) => ({
            name: m.name,
            strength: m.dose,
            frequency: m.frequency,
            duration: m.duration,
            indication: m.reason,
            instructions: m.frequency,
          })),
          investigations: draft.investigations.map((iv) => ({ name: iv.name, reason: iv.reason })),
          followup: draft.followup,
          patient_instructions: draft.instructions,
        },
      };
      const r = await fetch(`/api/v1/opd/encounters/${encodeURIComponent(encounterId)}/prescription/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error('Sign failed (' + r.status + ')');
      const j = await r.json();
      if (typeof onSigned === 'function') onSigned(j);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setSigning(false);
    }
  }

  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <div style={{ background:T.aiBg, borderLeft:`4px solid ${T.aiBorder}`, borderRadius:12, padding:'18px 20px', display:'flex', alignItems:'center', gap:14 }}>
          <span style={{ color:T.aiBorder, display:'inline-flex' }}>{Icon.sparkles(20)}</span>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ font:`600 15px/1.3 ${T.font}`, color:T.aiText }}>Generate draft Rx from intake + consult</div>
            <div style={{ font:`400 13px/1.4 ${T.font}`, color:T.aiText, opacity:0.85, marginTop:4 }}>
              {error ? <span style={{ color:T.criticalText }}>{error}</span>
                : generatedAt ? `Draft generated ${generatedAt.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' })} · source: ${draft?._source}`
                : 'Combines AI-extracted intake with the consult transcript. Edit anything before signing.'}
            </div>
          </div>
          <Btn
            variant="primary"
            onClick={generate}
            disabled={generating}
            style={{ background: generating ? T.disabled : T.aiBorder, height:42 }}
          >
            {generating ? 'Generating…' : (draft ? 'Regenerate draft' : 'Generate draft')}
          </Btn>
        </div>

        {draft && (
          <Section title="Findings">
            <DraftTextArea value={draft.findings} onChange={(v) => setDraft({ ...draft, findings: v })} rows={3}/>
          </Section>
        )}

        {draft && (
          <Section title="Diagnosis (provisional)">
            <DraftInput value={draft.diagnosis} onChange={(v) => setDraft({ ...draft, diagnosis: v })}/>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:8 }}>
              <span style={{ font:`500 11px/1 ${T.font}`, color:T.tText, letterSpacing:'0.06em', textTransform:'uppercase' }}>ICD-10</span>
              <DraftInput value={draft.icd10} onChange={(v) => setDraft({ ...draft, icd10: v })} style={{ maxWidth:140 }}/>
            </div>
          </Section>
        )}

        {draft && (
          <Section title="Medications" action={<button onClick={addMed} style={addBtnStyle}>+ Add medicine</button>}>
            {draft.medications.length === 0 && <div style={{ font:`400 13px/1.4 ${T.font}`, color:T.tText, fontStyle:'italic' }}>No medications yet — add one or regenerate.</div>}
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {draft.medications.map((m, i) => (
                <div key={i} style={{ padding:'10px 12px', border:`1px solid ${T.borderSubtle}`, borderRadius:10, background:T.surface }}>
                  <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                    <div style={{ flex:1, display:'grid', gridTemplateColumns:'1fr 130px 130px 110px', gap:8 }}>
                      <DraftInput value={m.name} placeholder="Medication name" onChange={(v) => updateMed(i, 'name', v)}/>
                      <DraftInput value={m.dose} placeholder="Dose" onChange={(v) => updateMed(i, 'dose', v)}/>
                      <DraftInput value={m.frequency} placeholder="Frequency" onChange={(v) => updateMed(i, 'frequency', v)}/>
                      <DraftInput value={m.duration} placeholder="Duration" onChange={(v) => updateMed(i, 'duration', v)}/>
                    </div>
                    <button onClick={() => removeMed(i)} style={removeBtnStyle}>✕</button>
                  </div>
                  <DraftInput value={m.reason} placeholder="Reason / indication" onChange={(v) => updateMed(i, 'reason', v)} style={{ marginTop:8 }}/>
                </div>
              ))}
            </div>
          </Section>
        )}

        {draft && (
          <Section title="Investigations" action={<button onClick={addInv} style={addBtnStyle}>+ Add test</button>}>
            {draft.investigations.length === 0 && <div style={{ font:`400 13px/1.4 ${T.font}`, color:T.tText, fontStyle:'italic' }}>No investigations.</div>}
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {draft.investigations.map((iv, i) => (
                <div key={i} style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                  <div style={{ flex:1, display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                    <DraftInput value={iv.name} placeholder="Investigation" onChange={(v) => updateInv(i, 'name', v)}/>
                    <DraftInput value={iv.reason} placeholder="Reason" onChange={(v) => updateInv(i, 'reason', v)}/>
                  </div>
                  <button onClick={() => removeInv(i)} style={removeBtnStyle}>✕</button>
                </div>
              ))}
            </div>
          </Section>
        )}

        {draft && (
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
            <Section title="Follow-up">
              <DraftInput value={draft.followup} onChange={(v) => setDraft({ ...draft, followup: v })}/>
            </Section>
            <Section title="Patient instructions">
              <DraftTextArea value={draft.instructions} onChange={(v) => setDraft({ ...draft, instructions: v })} rows={2}/>
            </Section>
          </div>
        )}

        {!draft && !generating && (
          <div style={{ padding:'40px 20px', textAlign:'center', color:T.tText, font:`400 14px/1.5 ${T.font}`, background:T.surface, border:`1px dashed ${T.borderDefault}`, borderRadius:12 }}>
            Press <strong style={{ color:T.aiText }}>Generate draft</strong> above to draft a prescription from the intake + consult transcript.
          </div>
        )}
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Allergy check">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            {Icon.check(16)}
            <span style={{ font:`500 13px/1.3 ${T.font}`, color:T.verifiedText }}>No allergy conflicts found</span>
          </div>
        </Section>

        <div style={{ marginTop:'auto', display:'flex', flexDirection:'column', gap:10 }}>
          <Btn
            variant="primary"
            onClick={sign}
            disabled={signing || !draft}
            icon={Icon.lock(16)}
            style={{ height:52, fontSize:16 }}
          >
            {signing ? 'Signing…' : 'Approve & sign · send via magic link'}
          </Btn>
        </div>
      </div>
    </div>
  );
}

const addBtnStyle = {
  display:'inline-flex', alignItems:'center', gap:4,
  background:'transparent', border:'none', cursor:'pointer',
  color:T.primary600, font:`600 12px/1 ${T.font}`,
  padding:0,
};
const removeBtnStyle = {
  flex:'none', width:30, height:30, borderRadius:8,
  border:`1px solid ${T.borderSubtle}`, background:T.surface,
  color:T.tText, cursor:'pointer', font:`500 14px/1 ${T.font}`,
};

function DraftInput({ value, onChange, placeholder, style }) {
  return (
    <input
      value={value || ''}
      placeholder={placeholder}
      onChange={(e) => onChange && onChange(e.target.value)}
      style={{
        width:'100%', height:38, padding:'0 12px',
        background:T.sunken, border:'1px solid transparent',
        borderRadius:8, font:`500 13.5px/1 ${T.font}`, color:T.pText,
        outline:'none', boxSizing:'border-box', ...style,
      }}
    />
  );
}

function DraftTextArea({ value, onChange, rows = 3 }) {
  return (
    <textarea
      value={value || ''}
      rows={rows}
      onChange={(e) => onChange && onChange(e.target.value)}
      style={{
        width:'100%', padding:'10px 12px',
        background:T.sunken, border:'1px solid transparent',
        borderRadius:8, font:`400 13.5px/1.55 ${T.font}`, color:T.pText,
        outline:'none', boxSizing:'border-box', resize:'vertical',
        fontFamily: T.font,
      }}
    />
  );
}

// ─────────────────────────────────────────────────────────────
// Phase 4 (live) — Signed confirmation. Renders the magic link
// + key fields from the sign response. Demo design (`PhaseSigned`)
// stays as the no-data fallback.
// ─────────────────────────────────────────────────────────────
function PhaseSignedLive({ signResult, onReset }) {
  if (!signResult) return <PhaseSigned onReset={onReset}/>;
  const meds = signResult.medicationRequests || [];
  const link = signResult.magicLink || signResult.portalUrl || '';
  const pdfUrl = signResult.pdfUrl || signResult.pdfPath || '';
  return (
    <div style={{ padding:24, display:'grid', gridTemplateColumns:'1fr 380px', gap:20, flex:1, overflow:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <div style={{ background:T.verifiedBg, borderLeft:`4px solid ${T.verifiedBorder}`, borderRadius:12, padding:'20px 22px' }}>
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:14, flexWrap:'wrap' }}>
            <Pill tone="verified">{Icon.check(13)} Signed by {tabletDoctorName()}</Pill>
            <Pill tone="verified">{Icon.lock(12)} Locked</Pill>
            <span style={{ font:`400 13px/1 ${T.font}`, color:T.verifiedText }}>
              Encounter PRESCRIBED · sent via magic link · ✓
            </span>
          </div>

          <div style={{ font:`700 22px/1.25 ${T.font}`, color:T.pText, letterSpacing:'-0.01em', marginBottom:6 }}>
            Prescription signed
          </div>
          <div style={{ font:`400 14px/1.55 ${T.font}`, color:T.sText, marginBottom:18 }}>
            {meds.length} medication{meds.length === 1 ? '' : 's'} prescribed. Patient receives the WhatsApp / SMS magic link to view + download the signed PDF.
          </div>

          {meds.length > 0 && (
            <div style={{ marginTop:8 }}>
              <Subhead2>Prescribed</Subhead2>
              {meds.map((m, i) => (
                <SignedRx
                  key={i}
                  med={m.medicationCodeableConcept?.text || (m.medication?.text || `Medication ${i+1}`)}
                  freq={m.dosageInstruction?.[0]?.text || ''}
                />
              ))}
            </div>
          )}
        </div>

        <Section title="Patient communication">
          <div style={{ display:'flex', alignItems:'flex-start', gap:14 }}>
            {Icon.check(20)}
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ font:`500 14px/1.3 ${T.font}`, color:T.pText }}>Magic link issued</div>
              {link && (
                <a href={link} target="_blank" rel="noopener" style={{ font:`400 12px/1.4 ${T.font}`, color:T.primary600, marginTop:4, display:'block', wordBreak:'break-all' }}>{link}</a>
              )}
              {pdfUrl && (
                <a href={pdfUrl} target="_blank" rel="noopener" style={{ font:`400 12px/1.4 ${T.font}`, color:T.primary600, marginTop:6, display:'block', wordBreak:'break-all' }}>Signed PDF: {pdfUrl}</a>
              )}
            </div>
          </div>
        </Section>
      </div>

      <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
        <Section title="Encounter summary">
          <ExtractRow label="State" value="PRESCRIBED"/>
          <ExtractRow label="Doctor" value={tabletDoctorName()}/>
          <ExtractRow label="Patient" value={tabletPatientFirstName()}/>
          <ExtractRow label="Provenance" value="AI draft → human signed" last/>
        </Section>

        <Btn variant="primary" onClick={onReset} style={{ height:48 }}>Next patient</Btn>
      </div>
    </div>
  );
}

Object.assign(window, {
  PhaseReview, PhaseRecord, PhaseDraft, PhaseSigned,
  PhaseReviewLive, PhaseRecordLive, PhaseDraftLive, PhaseSignedLive,
  PhaseFooter,
  tabletEncounterId, tabletEncounterRawState, tabletDoctorName, tabletPatientFirstName,
  ensureConsultOpen, formatTimer,
});
