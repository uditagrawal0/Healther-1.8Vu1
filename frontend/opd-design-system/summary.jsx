// Summary.jsx — Suman's post-visit summary screen.
// Single mobile screen (390x844). What she sees when she taps the WhatsApp link
// after her OPD consult with Dr. Sharma.

// Portal-side data exposed via OPDBridge so the patient summary can be filled
// from the backend payload. Fallback literals preserve the original demo
// rendering when no bridge data is available.
const PORTAL_DRAFT = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('portal.consult.draft', {
      medications: [
        { name:'Tab. Diclofenac 50 mg', dose:'1 tab × 2 times/day · after food · 5 days', reason:'Sujan aur dard ke liye', reasonEn:'For swelling and pain' },
        { name:'Tab. Pantoprazole 40 mg', dose:'1 tab × morning · empty stomach · 5 days', reason:'Acidity se bachne ke liye', reasonEn:'To prevent acidity' },
        { name:'Tab. Calcium + Vit D3', dose:'1 tab × daily · 30 days', reason:'Bone strength ke liye', reasonEn:'For bone strength' },
      ],
      investigations: [
        'X-ray right knee (AP & Lateral view)',
        'Blood: CBC, ESR, CRP, Vitamin D, HbA1c, RFT',
      ],
      followup: '5 din baad',
      instructions: 'Ghutne mein dard aur stiffness ki problem ke liye check kiya. Examination mein right knee mein hala sa swelling aur tenderness mila. X-ray aur kuch blood tests likhe hain. Anti-inflammatory medicine bhi di hai 5 din ke liye. 5 din baad follow-up ke liye aana hai.',
      findings: 'Ghutne mein dard aur stiffness ki problem ke liye check kiya. Examination mein right knee mein hala sa swelling aur tenderness mila. X-ray aur kuch blood tests likhe hain. Anti-inflammatory medicine bhi di hai 5 din ke liye. 5 din baad follow-up ke liye aana hai.',
    })
  : {
      medications: [
        { name:'Tab. Diclofenac 50 mg', dose:'1 tab × 2 times/day · after food · 5 days', reason:'Sujan aur dard ke liye', reasonEn:'For swelling and pain' },
        { name:'Tab. Pantoprazole 40 mg', dose:'1 tab × morning · empty stomach · 5 days', reason:'Acidity se bachne ke liye', reasonEn:'To prevent acidity' },
        { name:'Tab. Calcium + Vit D3', dose:'1 tab × daily · 30 days', reason:'Bone strength ke liye', reasonEn:'For bone strength' },
      ],
      investigations: [
        'X-ray right knee (AP & Lateral view)',
        'Blood: CBC, ESR, CRP, Vitamin D, HbA1c, RFT',
      ],
      followup: '5 din baad',
      instructions: 'Ghutne mein dard aur stiffness ki problem ke liye check kiya. Examination mein right knee mein hala sa swelling aur tenderness mila. X-ray aur kuch blood tests likhe hain. Anti-inflammatory medicine bhi di hai 5 din ke liye. 5 din baad follow-up ke liye aana hai.',
      findings: 'Ghutne mein dard aur stiffness ki problem ke liye check kiya. Examination mein right knee mein hala sa swelling aur tenderness mila. X-ray aur kuch blood tests likhe hain. Anti-inflammatory medicine bhi di hai 5 din ke liye. 5 din baad follow-up ke liye aana hai.',
    };

const PORTAL_INTAKE = (window.OPDBridge && window.OPDBridge.pick)
  ? OPDBridge.pick('portal.intake', {
      chief_complaint: { verbatim: '"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"' },
      duration: '6 months',
      painAtIntake: '7 / 10',
      aggravating: 'Stairs · Sitting long',
      existingCondition: 'HTN · on Telmisartan 40 mg OD',
      allergies: 'None known',
    })
  : {
      chief_complaint: { verbatim: '"ghutne mein dard 6 mahine se hai, ab zyada ho gaya hai"' },
      duration: '6 months',
      painAtIntake: '7 / 10',
      aggravating: 'Stairs · Sitting long',
      existingCondition: 'HTN · on Telmisartan 40 mg OD',
      allergies: 'None known',
    };

// ──────────────────────────────────────────────────────────
// Icons specific to this screen (Lucide-style, 1.5–1.8 stroke)
// ──────────────────────────────────────────────────────────
const SIcon = {
  download: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  camera: (s = 24) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>,
  paperclip: (s = 24) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21.4 11l-9.6 9.6a5.5 5.5 0 0 1-7.8-7.8L13.6 3.4a3.7 3.7 0 0 1 5.2 5.2L9.2 18.2a1.8 1.8 0 1 1-2.6-2.6l8.5-8.5"/></svg>,
  chevronDown: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>,
  phone: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13 1.05.37 2.05.72 3a2 2 0 0 1-.45 2.11L8.09 10.13a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.95.35 1.95.59 3 .72A2 2 0 0 1 22 16.92z"/></svg>,
  pill: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 20.5L20.5 10.5a4.95 4.95 0 0 0-7-7L3.5 13.5a4.95 4.95 0 0 0 7 7z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/></svg>,
  flask: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V3"/><line x1="7" y1="15" x2="17" y2="15"/></svg>,
  globe: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>,
};

// ──────────────────────────────────────────────────────────
// Section card primitive
// ──────────────────────────────────────────────────────────
function Card({ children, style }) {
  return (
    <div style={{
      background: T.surface, borderRadius: 14,
      boxShadow: '0 1px 2px rgba(15,31,44,0.06)',
      ...style,
    }}>{children}</div>
  );
}

function SectionHeading({ children, icon }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
      {icon && <span style={{ color: T.sText, display: 'flex' }}>{icon}</span>}
      <div style={{ font: `600 17px/1.2 ${T.font}`, color: T.pText, letterSpacing: '-0.005em' }}>
        {children}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// HEADER — title + meta + language toggle
// ──────────────────────────────────────────────────────────
function SummaryHeader({ lang, onLang }) {
  return (
    <div style={{
      padding: '14px 20px 16px',
      background: T.canvas,
      display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
      gap: 12,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          font: `600 22px/1.25 ${T.font}`, color: T.pText, letterSpacing: '-0.015em',
        }}>
          Aapki visit ka summary
        </div>
        <div style={{
          font: `400 14px/1.4 ${T.font}`, color: T.sText, marginTop: 4,
        }}>
          Today, 10:42 AM with Dr. Arvind Sharma
        </div>
      </div>
      <LangToggle lang={lang} onLang={onLang} />
    </div>
  );
}

function LangToggle({ lang, onLang }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center',
      background: T.surface, border: `1px solid ${T.borderSubtle}`,
      borderRadius: 999, padding: 3, flex: 'none', marginTop: 4,
    }}>
      {[['EN','EN'],['हिं','HI']].map(([label, val]) => {
        const sel = lang === val;
        return (
          <button key={val} onClick={() => onLang(val)} style={{
            height: 28, padding: '0 12px', borderRadius: 999, border: 'none',
            background: sel ? T.primary600 : 'transparent',
            color: sel ? '#fff' : T.sText,
            font: `600 12px/1 ${T.font}`, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: 5,
          }}>
            {val === 'EN' && sel && SIcon.globe(12)}
            {label}
          </button>
        );
      })}
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// DOCTOR'S NOTE — verified card
// ──────────────────────────────────────────────────────────
function DoctorNote() {
  return (
    <div style={{
      background: T.verifiedBg,
      borderLeft: `4px solid ${T.verifiedBorder}`,
      borderRadius: 12,
      padding: '14px 16px 16px',
    }}>
      <div style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        background: T.verifiedChip, color: T.verifiedText,
        padding: '5px 10px', borderRadius: 999,
        font: `600 11.5px/1 ${T.font}`,
      }}>
        {Icon.check(13)}
        <span>Signed by Dr. Arvind Sharma</span>
        <span style={{ opacity: 0.55 }}>·</span>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>11:08 AM</span>
        <span style={{ opacity: 0.55 }}>·</span>
        {Icon.lock(11)}
      </div>

      <div style={{
        font: `600 16px/1.3 ${T.font}`, color: T.verifiedText,
        marginTop: 12, letterSpacing: '-0.005em',
      }}>
        Aaj kya hua
        <span style={{ font: `400 13px/1 ${T.font}`, color: T.verifiedText, opacity: 0.65, marginLeft: 8 }}>
          What happened today
        </span>
      </div>

      <div style={{
        font: `400 15.5px/1.55 ${T.font}`, color: T.pText,
        marginTop: 10,
      }}>
        Ghutne mein dard aur stiffness ki problem ke liye check kiya. Examination mein right knee mein <em style={{ fontStyle: 'normal', color: T.verifiedText, fontWeight: 500 }}>hala sa swelling aur tenderness</em> mila. X-ray aur kuch blood tests likhe hain. Anti-inflammatory medicine bhi di hai <span style={{ whiteSpace: 'nowrap' }}>5 din ke liye</span>. <strong style={{ fontWeight: 600, color: T.pText }}>5 din baad follow-up ke liye aana hai.</strong>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// PRESCRIPTION
// ──────────────────────────────────────────────────────────
function pdfDownloadUrl() {
  // Prefer the URL the bootstrap injected (carries an absolute host).
  const fromBridge = (window.OPDBridge && window.OPDBridge.pick)
    ? window.OPDBridge.pick('portal.portal.pdfUrl', null) : null;
  if (fromBridge) return fromBridge;
  // Otherwise build it from the current ?token= query string.
  const tok = new URLSearchParams(window.location.search).get('token');
  if (!tok) return null;
  return `/api/v1/opd/portal/prescription/pdf?token=${encodeURIComponent(tok)}`;
}

function PrescriptionCard() {
  const meds = PORTAL_DRAFT.medications;
  const tests = PORTAL_DRAFT.investigations;
  const pdfUrl = pdfDownloadUrl();
  return (
    <Card style={{ padding: '16px 16px 4px', border: `1px solid ${T.borderSubtle}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <SectionHeading icon={<span style={{ color: T.primary600 }}>{SIcon.pill(18)}</span>}>
          Aapki prescription
        </SectionHeading>
        <a
          href={pdfUrl || '#'}
          target="_blank"
          rel="noopener"
          download={pdfUrl ? `prescription.pdf` : undefined}
          data-opd-skip-route="true"
          aria-disabled={!pdfUrl}
          style={{
            height: 36, padding: '0 12px', borderRadius: 10,
            background: T.surface, color: pdfUrl ? T.primary600 : T.disabled,
            border: `1px solid ${T.borderDefault}`, textDecoration:'none',
            font: `600 13px/1 ${T.font}`, cursor: pdfUrl ? 'pointer' : 'not-allowed',
            display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none',
          }}>
          {SIcon.download(14)} Download PDF
        </a>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {meds.map((m, i) => (
          <div key={i} style={{
            padding: '12px 0',
            borderTop: i === 0 ? 'none' : `1px solid ${T.borderSubtle}`,
            display: 'flex', gap: 12,
          }}>
            <div style={{
              width: 22, height: 22, borderRadius: 6, flex: 'none',
              background: T.primary50, color: T.primary700,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              font: `700 11px/1 ${T.font}`, marginTop: 2,
              fontVariantNumeric: 'tabular-nums',
            }}>{i + 1}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ font: `600 15.5px/1.25 ${T.font}`, color: T.pText, letterSpacing: '-0.005em' }}>
                {m.name}
              </div>
              <div style={{
                font: `500 13.5px/1.4 ${T.font}`, color: T.sText, marginTop: 3,
                fontVariantNumeric: 'tabular-nums',
              }}>
                {m.dose}
              </div>
              <div style={{ font: `400 italic 13px/1.4 ${T.font}`, color: T.tText, marginTop: 4 }}>
                {m.reason}
                <span style={{ fontStyle: 'normal', marginLeft: 6, opacity: 0.7 }}>· {m.reasonEn}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div style={{
        margin: '4px -16px 0', padding: '14px 16px 16px',
        background: T.canvas, borderTop: `1px solid ${T.borderSubtle}`,
        borderRadius: '0 0 14px 14px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ color: T.sText, display: 'flex' }}>{SIcon.flask(16)}</span>
          <div style={{ font: `600 14px/1.2 ${T.font}`, color: T.pText, letterSpacing: '0.01em', textTransform: 'uppercase', fontSize: 12 }}>
            Tests to do
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tests.map((t, i) => (
            <div key={i} style={{
              display: 'flex', gap: 10, alignItems: 'flex-start',
              font: `500 14px/1.4 ${T.font}`, color: T.pText,
            }}>
              <div style={{
                width: 6, height: 6, borderRadius: '50%', background: T.primary600,
                marginTop: 8, flex: 'none',
              }} />
              <div>{t}</div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

// ──────────────────────────────────────────────────────────
// FOLLOW-UP
// ──────────────────────────────────────────────────────────
function FollowUpCard() {
  return (
    <div style={{
      background: T.primary50,
      border: `1px solid ${T.primary100}`,
      borderRadius: 14,
      padding: '14px 16px 14px',
    }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{
          width: 44, height: 44, borderRadius: 11, flex: 'none',
          background: T.surface, color: T.primary700,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: `1px solid ${T.primary100}`,
        }}>
          {Icon.calendar(20)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ font: `600 16px/1.2 ${T.font}`, color: T.primary700, letterSpacing: '-0.005em' }}>
            Follow-up: 5 din baad
          </div>
          <div style={{ font: `400 13.5px/1.4 ${T.font}`, color: T.sText, marginTop: 3 }}>
            After bringing test reports · Sat, 17 May
          </div>
        </div>
      </div>
      <button style={{
        marginTop: 12, width: '100%', height: 40, borderRadius: 10,
        background: T.surface, color: T.primary700,
        border: `1px solid ${T.primary100}`,
        font: `600 14px/1 ${T.font}`, cursor: 'pointer',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
      }}>
        {Icon.calendar(16)} Book follow-up appointment
      </button>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// UPLOAD REPORTS
// ──────────────────────────────────────────────────────────
function UploadReports() {
  return (
    <div>
      <SectionHeading>Test reports ho jaayein toh yahaan upload karein</SectionHeading>
      <div style={{ font: `400 13px/1.4 ${T.font}`, color: T.tText, marginTop: -6, marginBottom: 12 }}>
        Once reports are ready, upload them here
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <UploadTile icon={SIcon.camera(26)} title="Photo of report" sub="Use camera" />
        <UploadTile icon={SIcon.paperclip(26)} title="Upload PDF" sub="From your phone" />
      </div>
      <div style={{
        marginTop: 10, padding: '10px 12px',
        background: T.infoBg, color: T.info, borderRadius: 10,
        font: `400 12.5px/1.4 ${T.font}`,
        display: 'flex', gap: 8, alignItems: 'flex-start',
      }}>
        <span style={{ flex: 'none', marginTop: 1 }}>{Icon.shield(14)}</span>
        <span>Hum reports ko Dr. Sharma ke saath automatically share kar denge.</span>
      </div>
    </div>
  );
}

function UploadTile({ icon, title, sub }) {
  return (
    <button style={{
      minHeight: 96, background: T.surface,
      border: `1px solid ${T.borderSubtle}`,
      borderRadius: 14, padding: '14px 12px',
      display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'space-between',
      gap: 10, cursor: 'pointer', textAlign: 'left',
      boxShadow: '0 1px 2px rgba(15,31,44,0.04)',
    }}>
      <div style={{
        width: 40, height: 40, borderRadius: 10,
        background: T.primary50, color: T.primary600,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>{icon}</div>
      <div>
        <div style={{ font: `600 14px/1.2 ${T.font}`, color: T.pText }}>{title}</div>
        <div style={{ font: `400 12.5px/1.2 ${T.font}`, color: T.tText, marginTop: 2 }}>{sub}</div>
      </div>
    </button>
  );
}

// ──────────────────────────────────────────────────────────
// YOUR INFO (collapsible)
// ──────────────────────────────────────────────────────────
function YourInfo() {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{
      background: T.surface, borderRadius: 14,
      border: `1px solid ${T.borderSubtle}`,
      overflow: 'hidden',
    }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
          padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 10,
          textAlign: 'left',
        }}>
        <div style={{ flex: 1 }}>
          <div style={{ font: `600 15px/1.2 ${T.font}`, color: T.pText }}>
            Aapne kya share kiya tha?
          </div>
          <div style={{ font: `400 13px/1.3 ${T.font}`, color: T.tText, marginTop: 3 }}>
            What you shared before the visit
          </div>
        </div>
        <span style={{
          color: T.sText, transition: 'transform 200ms cubic-bezier(0.2,0,0,1)',
          transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
          display: 'flex',
        }}>{SIcon.chevronDown(18)}</span>
      </button>
      {open && (
        <div style={{
          padding: '4px 16px 16px',
          borderTop: `1px solid ${T.borderSubtle}`,
          display: 'flex', flexDirection: 'column', gap: 10,
        }}>
          <InfoRow label="Chief complaint">
            {PORTAL_INTAKE.chief_complaint.verbatim}
          </InfoRow>
          <InfoRow label="Duration">{PORTAL_INTAKE.duration}</InfoRow>
          <InfoRow label="Pain · at intake">{PORTAL_INTAKE.painAtIntake}</InfoRow>
          <InfoRow label="Aggravating factors">{PORTAL_INTAKE.aggravating}</InfoRow>
          <InfoRow label="Existing condition">{PORTAL_INTAKE.existingCondition}</InfoRow>
          <InfoRow label="Allergies">{PORTAL_INTAKE.allergies}</InfoRow>
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, children }) {
  return (
    <div style={{ display: 'flex', gap: 12, paddingTop: 10, borderTop: `1px dashed ${T.borderSubtle}` }}>
      <div style={{
        flex: '0 0 110px',
        font: `500 11.5px/1.3 ${T.font}`, color: T.tText,
        letterSpacing: '0.04em', textTransform: 'uppercase',
        paddingTop: 2,
      }}>{label}</div>
      <div style={{ flex: 1, font: `500 14px/1.4 ${T.font}`, color: T.pText }}>
        {children}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// FOOTER
// ──────────────────────────────────────────────────────────
function SummaryFooter() {
  return (
    <div style={{
      padding: '20px 20px 28px', marginTop: 4,
      borderTop: `1px solid ${T.borderSubtle}`,
    }}>
      <a href="tel:+919876543210" style={{
        display: 'flex', alignItems: 'center', gap: 10,
        textDecoration: 'none', color: T.pText,
        padding: '10px 0',
      }}>
        <span style={{ color: T.primary600 }}>{SIcon.phone(16)}</span>
        <div>
          <div style={{ font: `400 13px/1.2 ${T.font}`, color: T.tText }}>Koi sawaal? Reception</div>
          <div style={{ font: `600 15px/1.2 ${T.font}`, color: T.primary600, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            +91 291 247 9847
          </div>
        </div>
      </a>
      <div style={{
        font: `400 12px/1.5 ${T.font}`, color: T.tText, marginTop: 12,
      }}>
        This summary is valid for 30 days. Save the PDF for your records.
      </div>
      <div style={{
        marginTop: 14, paddingTop: 12, borderTop: `1px dashed ${T.borderSubtle}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <Wordmark size={13} />
        <div style={{ font: `400 11px/1.2 ${T.font}`, color: T.tText, fontVariantNumeric: 'tabular-nums' }}>
          MRN UH-2026-04-2103
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// PORTAL META — patient + visit anchor (always shown)
// ──────────────────────────────────────────────────────────
function portalVisitMeta() {
  const B = (window.OPDBridge && window.OPDBridge.pick) ? window.OPDBridge : null;
  const fallback = {
    visitDate: '2026-05-15',
    hospital: 'City Hospital',
    doctor: 'Dr. Arvind Sharma',
    patientName: 'Suman Devi',
  };
  if (!B) return fallback;
  const isoStart = B.pick('portal.encounter.openedAt', null);
  const visitDate = isoStart ? String(isoStart).slice(0, 10) : fallback.visitDate;
  const dept = B.pick('portal.patient.department', '');
  return {
    visitDate,
    hospital: dept || fallback.hospital,
    doctor: B.pick('portal.patient.doctor', fallback.doctor) || fallback.doctor,
    patientName: B.pick('portal.patient.displayName', fallback.patientName) || fallback.patientName,
  };
}

function VisitAnchorFooter() {
  const m = portalVisitMeta();
  return (
    <div style={{
      margin: '14px 16px 0',
      padding: '12px 14px',
      background: T.surface,
      border: `1px solid ${T.borderSubtle}`,
      borderRadius: 12,
      font: `400 13px/1.45 ${T.font}`,
      color: T.sText,
      display: 'flex', flexDirection: 'column', gap: 2,
    }}>
      <div style={{ font: `600 13px/1.3 ${T.font}`, color: T.pText }}>
        Visit recorded
      </div>
      <div style={{ fontVariantNumeric: 'tabular-nums' }}>
        {m.visitDate} · {m.hospital} · {m.doctor}
      </div>
      <div style={{ font: `400 12px/1.35 ${T.font}`, color: T.tText, marginTop: 2 }}>
        {m.patientName}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// PRE-SIGNED EMPTY STATE — visit recorded, prescription pending
// ──────────────────────────────────────────────────────────
function PreSignedCard() {
  return (
    <div style={{
      background: T.surface,
      border: `1px solid ${T.borderSubtle}`,
      borderLeft: `4px solid ${T.primary600}`,
      borderRadius: 14,
      padding: '20px 18px 22px',
      boxShadow: '0 1px 2px rgba(15,31,44,0.06)',
    }} data-portal-empty="pending-signature">
      <div style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        background: T.primary50, color: T.primary700,
        padding: '5px 10px', borderRadius: 999,
        font: `600 11.5px/1 ${T.font}`,
      }}>
        Visit in progress
      </div>
      <div style={{
        font: `600 19px/1.3 ${T.font}`, color: T.pText,
        marginTop: 14, letterSpacing: '-0.005em',
      }}>
        हमने आपकी समस्या नोट कर ली है
      </div>
      <div style={{
        font: `400 14.5px/1.5 ${T.font}`, color: T.sText, marginTop: 8,
      }}>
        Your visit is in progress. The doctor will share your prescription here shortly.
        Please wait for the SMS notification with the link.
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// MAIN SCREEN
// ──────────────────────────────────────────────────────────
function SummaryScreen() {
  const [lang, setLang] = React.useState('HI');
  // Pre-signed state: encounter exists but doctor hasn't signed yet.
  // OPDBridge.pick treats missing portal root as "not live" → falls back to true,
  // preserving the design-system demo. When live data arrives with signed=false,
  // we render the empty state instead of garbled cards.
  const signed = (window.OPDBridge && window.OPDBridge.pick)
    ? OPDBridge.pick('portal.consult.signed', true)
    : true;
  return (
    <div style={{
      background: T.canvas, minHeight: '100%',
      fontFamily: T.font,
    }} data-screen-label="01 Post-visit summary">
      <div style={{ height: 56 }} />

      <SummaryHeader lang={lang} onLang={setLang} />

      {signed ? (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <DoctorNote />
          <PrescriptionCard />
          <FollowUpCard />
          <UploadReports />
          <YourInfo />
        </div>
      ) : (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <PreSignedCard />
        </div>
      )}

      <VisitAnchorFooter />

      <SummaryFooter />

      <div style={{ height: 24 }} />
    </div>
  );
}

Object.assign(window, { SummaryScreen, PreSignedCard, VisitAnchorFooter });
