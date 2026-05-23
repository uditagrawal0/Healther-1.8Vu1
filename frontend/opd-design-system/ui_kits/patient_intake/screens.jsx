// Screens.jsx — Four screen compositions for the patient intake flow.
// (useState is destructured in components.jsx — share globals to avoid redeclare)

// ──────────────────────────────────────────────────────────
// Screen 1 — WhatsApp Landing
// ──────────────────────────────────────────────────────────
function LandingScreen({ onStart }) {
  return (
    <div style={{ background: T.canvas, minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <PatientGreeting name="Suman Devi" when="tomorrow" doctor="Dr. Arvind Sharma" dept="General Medicine OPD" />

      <div style={{ padding: '24px 20px 100px', flex: 1 }}>
        <div style={{ font: `600 20px/1.3 ${T.font}`, color: T.pText, marginBottom: 6, letterSpacing: '-0.01em' }}>
          A few questions before your visit
        </div>
        <div style={{ font: `400 16px/1.5 ${T.font}`, color: T.sText, marginBottom: 22 }}>
          It takes about 4 minutes. Your answers help Dr. Sharma understand your situation before you arrive.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <BulletRow icon={Icon.shield()} title="Private" body="Only your doctor and the front desk can see what you write." />
          <BulletRow icon={Icon.mic(16)} title="Voice in Hindi works too" body='Tap the mic anywhere. Speak in हिन्दी, English, or mix — "ghutne mein dard…" is fine.' />
          <BulletRow icon={Icon.cloud(16)} title="Works offline" body="You can fill this on the way. It uploads when you're connected." />
        </div>

        <div style={{ marginTop: 26, padding: 14, borderRadius: 12, background: T.subtle, font: `400 13px/1.5 ${T.font}`, color: T.tText }}>
          <span style={{ color: T.sText, fontWeight: 500 }}>Link expires in 7 days.</span> If you miss it, we'll send a new one over WhatsApp.
        </div>
      </div>

      <FooterCTA>
        <Button variant="primary" full onClick={onStart} icon={Icon.arrowRight()}>Start</Button>
      </FooterCTA>
    </div>
  );
}

function BulletRow({ icon, title, body }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, background: T.primary50, color: T.primary600, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{icon}</div>
      <div>
        <div style={{ font: `600 16px/1.3 ${T.font}`, color: T.pText }}>{title}</div>
        <div style={{ font: `400 15px/1.45 ${T.font}`, color: T.sText, marginTop: 2 }}>{body}</div>
      </div>
    </div>
  );
}

function FooterCTA({ children }) {
  return (
    <div style={{
      position: 'sticky', bottom: 0, background: T.surface,
      borderTop: `1px solid ${T.borderSubtle}`, padding: '14px 20px 28px',
    }}>{children}</div>
  );
}

// ──────────────────────────────────────────────────────────
// Screen 2 — Intake form (step 3: symptoms / history)
// ──────────────────────────────────────────────────────────
function IntakeFormScreen({ state, setState, onBack, onContinue, savedLocal }) {
  return (
    <div style={{ background: T.canvas, minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <TopBar onBack={onBack} title="Your symptoms" subtitle="Step 2 of 5" />
      <ProgressBar step={2} />

      <div style={{ padding: '20px 20px 100px', flex: 1 }}>
        <Field
          label="What's bothering you?"
          hi="जो भी आप महसूस कर रहे हैं"
          placeholder="e.g. ghutne mein dard"
          value={state.complaint}
          onChange={v => setState(s => ({ ...s, complaint: v }))}
          multiline
          autoFocus
          helper="Write in your own words. You can mix Hindi and English."
        />

        <Field
          label="How long has this been going on?"
          placeholder="e.g. 6 months"
          value={state.duration}
          onChange={v => setState(s => ({ ...s, duration: v }))}
        />

        <div style={{ marginBottom: 18 }}>
          <div style={{ font: `500 14px/1 ${T.font}`, color: T.pText, marginBottom: 10 }}>Pain right now — 0 to 10</div>
          <PainScale value={state.pain} onChange={p => setState(s => ({ ...s, pain: p }))} />
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={{ font: `500 14px/1 ${T.font}`, color: T.pText, marginBottom: 10 }}>What makes it worse? (tap any)</div>
          <ChipMulti
            options={['Walking', 'Stairs', 'Sitting long', 'Cold weather', 'Pressure', 'Squatting']}
            value={state.aggrav}
            onChange={a => setState(s => ({ ...s, aggrav: a }))}
          />
        </div>

        <VoiceNote />
      </div>

      <FooterCTA>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          {savedLocal
            ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, font: `400 13px/1 ${T.font}`, color: T.sText, background: T.subtle, padding: '6px 12px', borderRadius: 999 }}>
                {Icon.cloud(13)} Saved on your phone
              </span>
            : <span />}
        </div>
        <Button variant="primary" full onClick={onContinue} icon={Icon.arrowRight()}>Continue</Button>
      </FooterCTA>
    </div>
  );
}

function TopBar({ onBack, title, subtitle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px 12px', background: T.surface, borderBottom: `1px solid ${T.borderSubtle}` }}>
      <button onClick={onBack} style={{ width: 44, height: 44, borderRadius: 10, background: 'transparent', border: 'none', color: T.pText, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {Icon.arrowLeft(20)}
      </button>
      <div style={{ flex: 1 }}>
        <div style={{ font: `600 17px/1.1 ${T.font}`, color: T.pText }}>{title}</div>
        <div style={{ font: `400 13px/1 ${T.font}`, color: T.tText, marginTop: 2 }}>{subtitle}</div>
      </div>
    </div>
  );
}

function PainScale({ value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {Array.from({ length: 11 }).map((_, i) => {
        const sel = i === value;
        const color = i <= 3 ? T.verifiedBorder : i <= 6 ? T.aiBorder : '#C8342B';
        return (
          <button key={i} onClick={() => onChange(i)} style={{
            flex: 1, height: 44, borderRadius: 10,
            background: sel ? color : T.surface,
            border: `1px solid ${sel ? color : T.borderDefault}`,
            color: sel ? '#fff' : T.pText,
            font: `600 15px/1 ${T.font}`, cursor: 'pointer',
          }}>{i}</button>
        );
      })}
    </div>
  );
}

function ChipMulti({ options, value, onChange }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter(x => x !== o) : [...value, o]);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map(o => {
        const sel = value.includes(o);
        return (
          <button key={o} onClick={() => toggle(o)} style={{
            height: 36, padding: '0 14px', borderRadius: 999,
            background: sel ? T.primary600 : T.surface,
            color: sel ? '#fff' : T.pText,
            border: `1px solid ${sel ? T.primary600 : T.borderDefault}`,
            font: `500 14px/1 ${T.font}`, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: 6,
          }}>
            {sel && Icon.check(14)} {o}
          </button>
        );
      })}
    </div>
  );
}

function VoiceNote() {
  const [recording, setRecording] = React.useState(false);
  return (
    <div style={{ padding: 16, borderRadius: 14, background: T.surface, border: `1px solid ${T.borderSubtle}`, marginTop: 4 }}>
      <div style={{ font: `500 14px/1 ${T.font}`, color: T.pText, marginBottom: 4 }}>Or — record a voice note</div>
      <div style={{ font: `400 13px/1.4 ${T.font}`, color: T.tText, marginBottom: 12 }}>
        Tap and speak. Dr. Sharma will hear exactly what you said.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setRecording(r => !r)} style={{
          width: 52, height: 52, borderRadius: '50%',
          background: recording ? '#fff' : T.primary600,
          border: recording ? `3px solid #D93025` : 'none',
          color: recording ? '#D93025' : '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          boxShadow: recording ? '0 0 0 6px rgba(217,48,37,0.15)' : 'none',
          transition: 'all 200ms ease',
        }}>{recording ? <div style={{ width: 14, height: 14, background: '#D93025', borderRadius: 3 }} /> : Icon.mic(22)}</button>
        <div style={{ flex: 1 }}>
          <div style={{ font: `500 14px/1 ${T.font}`, color: recording ? '#D93025' : T.pText }}>
            {recording ? 'Recording — tap to stop' : '0:00 · Tap to start'}
          </div>
          <div style={{ display: 'flex', gap: 2, marginTop: 8, height: 18, alignItems: 'flex-end' }}>
            {Array.from({ length: 22 }).map((_, i) => (
              <div key={i} style={{
                width: 3, borderRadius: 2,
                height: recording ? `${30 + Math.abs(Math.sin(i * 0.6)) * 70}%` : `${10 + (i % 4) * 6}%`,
                background: recording ? '#D93025' : T.borderDefault,
                opacity: recording ? 0.85 : 1,
              }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Screen 3 — Review (with "what we have / missing" pattern)
// ──────────────────────────────────────────────────────────
function ReviewScreen({ state, onBack, onSubmit }) {
  return (
    <div style={{ background: T.canvas, minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <TopBar onBack={onBack} title="Review & send" subtitle="Step 5 of 5" />
      <ProgressBar step={5} />

      <div style={{ padding: '20px 20px 100px', flex: 1 }}>
        <div style={{ font: `600 18px/1.3 ${T.font}`, color: T.pText, marginBottom: 14 }}>What we have</div>

        <FilledField label="Chief complaint">
          "{state.complaint || 'ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai'}"
        </FilledField>
        <FilledField label="Duration">{state.duration || '6 months'}</FilledField>
        <FilledField label="Pain · right now">{(state.pain ?? 7)} / 10</FilledField>
        <FilledField label="Aggravating factors">{(state.aggrav?.length ? state.aggrav : ['Stairs','Sitting long']).join(' · ')}</FilledField>
        <FilledField label="Existing condition">HTN · on Telmisartan 40 mg OD</FilledField>

        <div style={{ font: `600 18px/1.3 ${T.font}`, color: T.pText, margin: '22px 0 14px' }}>
          We're missing <span style={{ color: T.tText, fontWeight: 500, fontSize: 14 }}>· not required, but helpful</span>
        </div>

        <MissingField label="Family history" />
        <MissingField label="Past X-rays or reports" />

        <div style={{ padding: 14, borderRadius: 12, background: T.aiBg, borderLeft: `4px solid ${T.aiBorder}`, marginTop: 8, display: 'flex', gap: 10 }}>
          <div style={{ color: T.aiText, flex: 'none', marginTop: 2 }}>{Icon.sparkles(16)}</div>
          <div>
            <div style={{ font: `600 14px/1.3 ${T.font}`, color: T.aiText, marginBottom: 4 }}>What Dr. Sharma will see</div>
            <div style={{ font: `400 14px/1.5 ${T.font}`, color: T.aiText, opacity: 0.9 }}>
              A short AI summary of your answers, in clinical shorthand. Your own words are kept as quotes.
            </div>
          </div>
        </div>
      </div>

      <FooterCTA>
        <Button variant="primary" full onClick={onSubmit} icon={Icon.arrowRight()}>Send to Dr. Sharma</Button>
      </FooterCTA>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Screen 4 — Submitted confirmation
// ──────────────────────────────────────────────────────────
function SubmittedScreen({ onReset }) {
  return (
    <div style={{ background: T.canvas, minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '64px 24px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1 }}>
        <div style={{ width: 72, height: 72, borderRadius: '50%', background: T.verifiedBg, color: T.verifiedBorder, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
          {Icon.check(38)}
        </div>
        <div style={{ font: `700 26px/1.2 ${T.font}`, color: T.pText, letterSpacing: '-0.01em' }}>Sent to Dr. Sharma</div>
        <div style={{ font: `400 16px/1.5 ${T.font}`, color: T.sText, marginTop: 10, maxWidth: 300 }}>
          Your appointment is <strong style={{ color: T.pText }}>tomorrow at 10:30 AM</strong>. Please arrive 15 minutes early at the General Medicine OPD reception.
        </div>

        <div style={{ marginTop: 26, width: '100%', maxWidth: 320, padding: 16, borderRadius: 14, background: T.surface, border: `1px solid ${T.borderSubtle}`, textAlign: 'left' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            {Icon.calendar(18)}
            <div style={{ font: `600 16px/1 ${T.font}`, color: T.pText }}>Tomorrow · 10:30 AM</div>
          </div>
          <div style={{ font: `400 14px/1.4 ${T.font}`, color: T.sText, marginLeft: 28 }}>
            Dr. Arvind Sharma · General Medicine OPD<br />
            Uttara Hospital, OPD Block, Room 204
          </div>
        </div>

        <div style={{ marginTop: 22, font: `400 13px/1.5 ${T.font}`, color: T.tText, maxWidth: 320 }}>
          You'll get a WhatsApp reminder 1 hour before. If anything changes, message us back.
        </div>
      </div>

      <FooterCTA>
        <Button variant="secondary" full onClick={onReset}>Restart demo</Button>
      </FooterCTA>
    </div>
  );
}

Object.assign(window, { LandingScreen, IntakeFormScreen, ReviewScreen, SubmittedScreen });
