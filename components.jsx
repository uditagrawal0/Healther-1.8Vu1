// Shared components for every Healther UI kit.
// Loaded as a Babel script. Exposes helpers to window so subsequent
// Babel scripts can use them.

const { useState, useEffect, useRef, useMemo } = React;

/* ---------------- Lucide icon helper ---------------- */
function Icon({ name, size = 20, strokeWidth = 1.75, color, style, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (window.lucide && ref.current) {
      ref.current.innerHTML = '';
      const svg = window.lucide.icons[toPascal(name)]
        ? window.lucide.createElement(window.lucide.icons[toPascal(name)])
        : null;
      if (svg) {
        svg.setAttribute('width', size);
        svg.setAttribute('height', size);
        svg.setAttribute('stroke-width', strokeWidth);
        ref.current.appendChild(svg);
      }
    }
  }, [name, size, strokeWidth]);
  return <span ref={ref} aria-hidden="true" className={className}
    style={{ display: 'inline-flex', color: color || 'currentColor', lineHeight: 0, ...style }} />;
}
function toPascal(s){ return s.split('-').map(p => p[0].toUpperCase()+p.slice(1)).join(''); }

/* ---------------- Chip ---------------- */
// variant: 'ai' | 'verified' | 'neutral' | 'warning' | 'critical' | 'info' | 'recording'
function Chip({ variant = 'neutral', icon, children, size = 'md', style }) {
  const palettes = {
    ai:        { bg: 'var(--ai-chip-bg)',       fg: 'var(--ai-text)',      bd: 'transparent' },
    verified:  { bg: 'var(--verified-chip-bg)', fg: 'var(--verified-text)',bd: 'transparent' },
    neutral:   { bg: 'var(--bg-subtle)',        fg: 'var(--text-secondary)',bd: 'var(--border-subtle)' },
    warning:   { bg: '#FCEBC8',                 fg: 'var(--warning-600)',  bd: 'transparent' },
    critical:  { bg: 'var(--critical-bg)',      fg: 'var(--critical-600)', bd: 'transparent' },
    info:      { bg: 'var(--primary-50)',       fg: 'var(--primary-700)',  bd: 'transparent' },
    recording: { bg: 'var(--critical-bg)',      fg: 'var(--recording)',    bd: 'transparent' },
  };
  const p = palettes[variant] || palettes.neutral;
  const sizes = {
    sm: { h: 20, fs: 11, px: 8, gap: 4, icon: 12 },
    md: { h: 24, fs: 12, px: 10, gap: 6, icon: 14 },
    lg: { h: 28, fs: 13, px: 12, gap: 6, icon: 16 },
  };
  const s = sizes[size] || sizes.md;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: s.gap,
      height: s.h, padding: `0 ${s.px}px`, borderRadius: 999,
      background: p.bg, color: p.fg, border: `1px solid ${p.bd}`,
      fontSize: s.fs, fontWeight: 600, whiteSpace: 'nowrap',
      letterSpacing: '0.01em',
      ...style,
    }}>
      {icon && <Icon name={icon} size={s.icon} strokeWidth={2}/>}
      {children}
    </span>
  );
}

/* ---------------- Button ---------------- */
// variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'verified'
function Button({ variant = 'primary', size = 'md', icon, iconRight, children, onClick, disabled, style, type='button', fullWidth }) {
  const sizes = {
    sm: { h: 36, fs: 14, px: 12, gap: 6, icon: 16 },
    md: { h: 44, fs: 15, px: 16, gap: 8, icon: 18 },
    lg: { h: 48, fs: 16, px: 20, gap: 8, icon: 20 },
    xl: { h: 56, fs: 17, px: 24, gap: 10, icon: 22 },
  };
  const s = sizes[size];
  const [pressed, setPressed] = useState(false);
  const [hover, setHover] = useState(false);

  const styles = {
    primary: {
      bg: pressed ? 'var(--primary-700)' : hover ? '#0C6180' : 'var(--primary-600)',
      fg: '#fff', bd: 'transparent',
    },
    secondary: {
      bg: pressed ? 'var(--bg-sunken)' : hover ? 'var(--bg-subtle)' : 'var(--bg-surface)',
      fg: 'var(--text-primary)', bd: 'var(--border-default)',
    },
    ghost: {
      bg: pressed ? 'var(--bg-sunken)' : hover ? 'var(--bg-subtle)' : 'transparent',
      fg: 'var(--text-primary)', bd: 'transparent',
    },
    danger: {
      bg: pressed ? '#A52A22' : hover ? '#B72E26' : 'var(--critical-600)',
      fg: '#fff', bd: 'transparent',
    },
    verified: {
      bg: pressed ? '#24805A' : hover ? '#288C62' : 'var(--verified-border)',
      fg: '#fff', bd: 'transparent',
    },
  }[variant];

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => { setPressed(false); setHover(false); }}
      onMouseEnter={() => setHover(true)}
      style={{
        height: s.h, padding: `0 ${s.px}px`, borderRadius: 10,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: s.gap,
        background: styles.bg, color: styles.fg, border: `1px solid ${styles.bd}`,
        fontSize: s.fs, fontWeight: 600, fontFamily: 'inherit',
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
        transition: 'background 140ms ease-out, color 140ms ease-out',
        width: fullWidth ? '100%' : undefined,
        letterSpacing: '-0.005em',
        ...style,
      }}
    >
      {icon && <Icon name={icon} size={s.icon} strokeWidth={2}/>}
      {children}
      {iconRight && <Icon name={iconRight} size={s.icon} strokeWidth={2}/>}
    </button>
  );
}

/* ---------------- Card (plain) ---------------- */
function Card({ children, style, padding = 20, elevated = false, as: As = 'div' }) {
  return (
    <As style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 14,
      padding,
      boxShadow: elevated ? 'var(--shadow-md)' : 'none',
      ...style,
    }}>
      {children}
    </As>
  );
}

/* ---------------- AI Card / Verified Card ---------------- */
// The core pattern. State: 'ai' | 'verified' (or 'critical' for flagged).
function StatefulCard({ state = 'ai', chip, actions, children, style, padding = 20 }) {
  const palette = {
    ai:       { bd: 'var(--ai-border)',       bg: 'var(--ai-bg)' },
    verified: { bd: 'var(--verified-border)', bg: 'var(--verified-bg)' },
    critical: { bd: 'var(--critical-600)',    bg: 'var(--critical-bg)' },
    neutral:  { bd: 'var(--border-default)',  bg: 'var(--bg-surface)' },
  }[state];
  return (
    <div style={{
      position: 'relative',
      background: palette.bg,
      border: '1px solid var(--border-subtle)',
      borderLeft: `4px solid ${palette.bd}`,
      borderRadius: 14,
      padding,
      transition: 'background 240ms ease-out, border-color 240ms ease-out',
      ...style,
    }}>
      {(chip || actions) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 12 }}>
          <div>{chip}</div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>{actions}</div>
        </div>
      )}
      {children}
    </div>
  );
}

function AIChip({ size = 'md' })       { return <Chip variant="ai"       icon="sparkles"     size={size}>AI draft</Chip>; }
function VerifiedChip({ by = 'Dr. Arvind Sharma', at = '07:46', size = 'md' }) {
  return (
    <Chip variant="verified" icon="check-circle" size={size}>
      <span>Signed by {by} · {at} · </span>
      <Icon name="lock" size={size === 'lg' ? 14 : 12} strokeWidth={2} style={{ marginLeft: 2 }}/>
    </Chip>
  );
}

/* ---------------- Vital ---------------- */
function Vital({ label, value, unit, trend, state = 'normal', size = 'md' }) {
  const stateColor = {
    normal: 'var(--text-primary)',
    good:   'var(--verified-text)',
    warn:   'var(--warning-600)',
    bad:    'var(--critical-600)',
  }[state];
  const sizes = {
    sm: { label: 12, value: 20, unit: 12 },
    md: { label: 13, value: 28, unit: 14 },
    lg: { label: 14, value: 36, unit: 16 },
  }[size];
  const trendIcon = { up: 'chevron-right', down: 'chevron-right', flat: 'chevron-right' }[trend];
  return (
    <div>
      <div style={{
        fontSize: sizes.label, fontWeight: 600, color: 'var(--text-tertiary)',
        textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4,
      }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, color: stateColor, fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ fontSize: sizes.value, fontWeight: 600, letterSpacing: '-0.01em' }}>{value}</span>
        {unit && <span style={{ fontSize: sizes.unit, color: 'var(--text-secondary)', fontWeight: 500 }}>{unit}</span>}
        {trend && (
          <span style={{
            marginLeft: 4, display: 'inline-flex', alignItems: 'center',
            color: trend === 'down' ? 'var(--verified-text)' : trend === 'up' ? 'var(--critical-600)' : 'var(--text-tertiary)',
            transform: trend === 'up' ? 'rotate(-90deg)' : trend === 'down' ? 'rotate(90deg)' : 'rotate(0deg)',
          }}>
            <Icon name="chevron-right" size={sizes.unit + 2} strokeWidth={2.5}/>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------------- Input ---------------- */
function Input({ label, value, onChange, placeholder, type = 'text', style, hint }) {
  return (
    <label style={{ display: 'block', ...style }}>
      {label && <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>{label}</div>}
      <input
        type={type} value={value} onChange={e => onChange && onChange(e.target.value)}
        placeholder={placeholder}
        style={{
          width: '100%', height: 44, padding: '0 14px',
          background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle)',
          borderRadius: 10, fontSize: 16, fontFamily: 'inherit', color: 'var(--text-primary)',
          outline: 'none', boxSizing: 'border-box',
        }}
      />
      {hint && <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 6 }}>{hint}</div>}
    </label>
  );
}

/* ---------------- Allergy badge ---------------- */
function AllergyBadge({ allergen = 'Penicillin' }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 8,
      padding: '6px 12px 6px 8px',
      background: 'var(--critical-bg)',
      border: '1px solid #F4B9B4',
      borderRadius: 999, color: 'var(--critical-600)',
      fontSize: 13, fontWeight: 600,
    }}>
      <Icon name="alert-triangle" size={16} strokeWidth={2.25}/>
      Allergy · {allergen}
    </div>
  );
}

/* ---------------- Recording dot ---------------- */
function RecordingDot({ size = 10 }) {
  return (
    <span style={{
      display: 'inline-block', width: size, height: size,
      background: 'var(--recording)', borderRadius: '50%',
      animation: 'healtherPulse 1.4s ease-in-out infinite',
    }}/>
  );
}

/* ---------------- Patient header (shared across surfaces) ---------------- */
function PatientHeader({ compact = false }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: compact ? '12px 20px' : '18px 28px',
      background: 'var(--bg-surface)',
      borderBottom: '1px solid var(--border-subtle)',
      gap: 24,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 16 : 24, minWidth: 0 }}>
        <div style={{
          width: compact ? 44 : 56, height: compact ? 44 : 56,
          borderRadius: 999, background: 'var(--primary-50)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'var(--primary-700)', fontWeight: 600, fontSize: compact ? 16 : 20,
          flex: 'none',
        }}>RS</div>
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: compact ? 20 : 32, fontWeight: 600, letterSpacing: '-0.01em',
            color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>Ramesh Kumar Sharma</div>
          <div style={{
            marginTop: 2, display: 'flex', gap: compact ? 12 : 18,
            fontSize: compact ? 12 : 14, color: 'var(--text-secondary)',
            fontVariantNumeric: 'tabular-nums',
          }}>
            <span>58 / M</span>
            <span>·</span>
            <span>MRN UH-2026-04-1847</span>
            <span>·</span>
            <span>Bed 12 · Ward 3B</span>
            <span>·</span>
            <span>Day 3</span>
          </div>
        </div>
      </div>
      <AllergyBadge/>
    </div>
  );
}

/* ---------------- keyframes (one-time) ---------------- */
(function injectKeyframes(){
  if (document.getElementById('healther-keyframes')) return;
  const s = document.createElement('style');
  s.id = 'healther-keyframes';
  s.textContent = `
    @keyframes healtherPulse { 0%,100%{opacity:1} 50%{opacity:0.45} }
    *:focus-visible { outline: 2px solid var(--primary-600); outline-offset: 2px; border-radius: inherit; }
    button { font-family: inherit; }
    input, textarea { font-family: inherit; }
  `;
  document.head.appendChild(s);
})();

/* ---------------- expose to window ---------------- */
Object.assign(window, {
  HIcon: Icon, Chip, Button, Card, StatefulCard,
  AIChip, VerifiedChip, Vital, Input, AllergyBadge, RecordingDot, PatientHeader,
});
