// PatientIntake.jsx — UI kit for the OPD patient intake (mobile, WhatsApp-initiated).
// Self-contained components + four screen compositions, wired into a tiny state machine.

const { useState, useMemo } = React;

// ─────────────────────────────────────────────────────────────
// Tokens (mirror of colors_and_type.css for inline use)
// ─────────────────────────────────────────────────────────────
const T = {
  canvas: '#FAFBFC', surface: '#FFFFFF', subtle: '#F3F5F7', sunken: '#EDF0F3',
  pText: '#0F1F2C', sText: '#4A5968', tText: '#7A8896',
  primary50:'#EAF5FA', primary100:'#D6EDF5', primary600:'#0F6D8C', primary700:'#0A5570',
  aiBg:'#FEF7EC', aiBorder:'#E8A13D', aiChip:'#FCEBC8', aiText:'#8B5A0B',
  verifiedBg:'#EAF6F0', verifiedBorder:'#2E9D6B', verifiedChip:'#CBE8D7', verifiedText:'#0E5E3A',
  borderSubtle:'#E3E8ED', borderDefault:'#CDD5DD',
  criticalBg:'#FDECEA', criticalText:'#7A1E18',
  infoBg:'#E8F1FB', info:'#2D6FBF',
  font: '"Inter","Noto Sans Devanagari",-apple-system,BlinkMacSystemFont,system-ui,sans-serif',
};

// ─────────────────────────────────────────────────────────────
// Lucide-style inline icons (1.5 px stroke, currentColor)
// ─────────────────────────────────────────────────────────────
const Icon = {
  sparkles: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 4.6L19 9l-4.6 1.9L12 16l-1.9-4.6L5 9l4.6-1.9z" fill="currentColor" fillOpacity="0.15"/></svg>,
  mic: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>,
  arrowRight: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 5 19 12 13 19"/></svg>,
  arrowLeft: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 19 5 12 11 5"/></svg>,
  check: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  lock: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  cloud: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><polyline points="8 17 12 21 16 17"/><line x1="12" y1="12" x2="12" y2="21"/></svg>,
  calendar: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  user: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  shield: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
};

// ─────────────────────────────────────────────────────────────
// Building-block components (small, reusable across the kit)
// ─────────────────────────────────────────────────────────────

function Wordmark({ size = 18, light = false }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
      <div style={{
        width: size + 6, height: size + 6, borderRadius: 6,
        background: light ? 'rgba(255,255,255,0.15)' : T.primary600,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg width={size - 4} height={size - 4} viewBox="0 0 24 24" fill="none" stroke={light ? '#fff' : '#fff'} strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M4 12h16"/></svg>
      </div>
      <span style={{ font: `700 ${size}px/1 ${T.font}`, color: light ? '#fff' : T.pText, letterSpacing: '-0.01em' }}>
        Healther<span style={{ color: light ? '#fff' : T.primary600 }}>OPD</span>
      </span>
    </div>
  );
}

function Button({ children, variant = 'primary', onClick, disabled, full, icon, style }) {
  const variants = {
    primary:   { background: T.primary600, color: '#fff', border: 'none' },
    secondary: { background: 'transparent', color: T.pText, border: `1px solid ${T.borderDefault}` },
    tertiary:  { background: 'transparent', color: T.primary600, border: 'none' },
  };
  const v = variants[variant];
  return (
    <button onClick={disabled ? undefined : onClick} disabled={disabled} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
      height: 52, padding: variant === 'tertiary' ? '0 12px' : '0 20px',
      width: full ? '100%' : 'auto',
      borderRadius: 12, font: `600 17px/1 ${T.font}`,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.45 : 1, ...v, ...style,
    }}>
      {children} {icon}
    </button>
  );
}

function Chip({ children, tone = 'neutral' }) {
  const tones = {
    neutral:  { background: T.subtle, color: T.sText },
    primary:  { background: T.primary100, color: T.primary700 },
    ai:       { background: T.aiChip, color: T.aiText },
    verified: { background: T.verifiedChip, color: T.verifiedText },
    info:     { background: T.infoBg, color: T.info },
    critical: { background: T.criticalBg, color: T.criticalText },
  };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      height: 26, padding: '0 10px', borderRadius: 999,
      font: `600 12px/1 ${T.font}`, whiteSpace: 'nowrap',
      ...tones[tone],
    }}>{children}</span>
  );
}

function Field({ label, value, onChange, placeholder, multiline, helper, autoFocus, hi }) {
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label style={{ display: 'block', marginBottom: 18 }}>
      <div style={{ font: `500 14px/1 ${T.font}`, color: T.pText, marginBottom: 8 }}>
        {label} {hi && <span style={{ color: T.tText, fontWeight: 400 }}> · {hi}</span>}
      </div>
      <Tag
        value={value} onChange={e => onChange?.(e.target.value)} placeholder={placeholder}
        autoFocus={autoFocus} rows={multiline ? 4 : undefined}
        style={{
          width: '100%', boxSizing: 'border-box',
          padding: multiline ? '12px 14px' : '0 14px',
          height: multiline ? undefined : 52,
          background: T.sunken, border: '1px solid transparent', borderRadius: 12,
          font: `400 17px/1.4 ${T.font}`, color: T.pText, resize: 'none', outline: 'none',
        }}
      />
      {helper && <div style={{ font: `400 13px/1.4 ${T.font}`, color: T.tText, marginTop: 6 }}>{helper}</div>}
    </label>
  );
}

function ProgressBar({ step, total = 5, labels = ['You','Symptoms','History','Meds','Review'] }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '12px 16px', background: T.surface, borderBottom: `1px solid ${T.borderSubtle}` }}>
      {labels.map((l, i) => {
        const filled = i + 1 < step, current = i + 1 === step;
        const style = filled
          ? { background: T.primary600, color: '#fff', border: '1px solid transparent' }
          : current
          ? { background: T.primary50, color: T.primary700, border: `1px solid ${T.primary600}` }
          : { background: T.canvas, color: T.tText, border: `1px solid ${T.borderDefault}` };
        return (
          <React.Fragment key={l}>
            <span style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              height: 26, padding: '0 9px', borderRadius: 999, font: `600 11px/1 ${T.font}`,
              whiteSpace: 'nowrap', flex: '0 0 auto', ...style,
            }}>{i + 1}·{l}</span>
            {i < labels.length - 1 && <span style={{ flex: 1, height: 1, background: T.borderSubtle, minWidth: 4 }} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function PatientGreeting({ name, when, doctor, dept }) {
  return (
    <div style={{
      background: `linear-gradient(180deg, ${T.primary600} 0%, ${T.primary700} 100%)`,
      color: '#fff', padding: '24px 20px 28px', borderRadius: '0 0 20px 20px',
    }}>
      <Wordmark size={16} light />
      <div style={{ font: `400 16px/1.3 ${T.font}`, opacity: 0.85, marginTop: 22 }}>Namaste, {name.split(' ')[0]}</div>
      <div style={{ font: `700 26px/1.2 ${T.font}`, marginTop: 6, letterSpacing: '-0.01em' }}>
        {doctor} will see you {when}.
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: 'rgba(255,255,255,0.16)', borderRadius: 999, font: `500 13px/1 ${T.font}` }}>
          {Icon.calendar(14)} Tomorrow · 10:30 AM
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: 'rgba(255,255,255,0.16)', borderRadius: 999, font: `500 13px/1 ${T.font}` }}>
          {dept}
        </span>
      </div>
    </div>
  );
}

function MissingField({ label }) {
  return (
    <div style={{ padding: 14, borderRadius: 12, border: `1px dashed ${T.borderDefault}`, background: T.canvas, marginBottom: 12 }}>
      <div style={{ font: `500 12px/1 ${T.font}`, color: T.tText, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 6 }}>{label}</div>
      <div style={{ font: `400 16px/1.3 ${T.font}`, color: T.tText, fontStyle: 'italic' }}>Not provided</div>
    </div>
  );
}

function FilledField({ label, children }) {
  return (
    <div style={{ padding: 14, borderRadius: 12, background: T.subtle, marginBottom: 12 }}>
      <div style={{ font: `500 12px/1 ${T.font}`, color: T.tText, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 6 }}>{label}</div>
      <div style={{ font: `500 16px/1.35 ${T.font}`, color: T.pText }}>{children}</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Make available globally for index.html
// ─────────────────────────────────────────────────────────────
Object.assign(window, { T, Icon, Wordmark, Button, Chip, Field, ProgressBar, PatientGreeting, MissingField, FilledField });
