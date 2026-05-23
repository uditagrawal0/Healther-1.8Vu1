# MedClump IPD — Design System ("Calm Clinical")

> Visual language, tokens, components. This is the source of truth for every pixel.

---

## 1. Design Principles

1. **Quiet until it matters.** Hospitals are loud and stressful. The UI is calm by default and only raises its voice for real clinical concerns.
2. **Readable at arm's length, with gloves, at 3am.** Large type, high contrast, generous touch targets, no hover-dependent interactions.
3. **AI state is always visible.** A doctor should never have to wonder "is this machine-generated or human-signed?" The answer is visual, instant, consistent.
4. **Progressive disclosure.** Summary first, drill-down on tap. Never dump raw data.
5. **One system, four surfaces.** Same tokens, same components, contextual layouts.

---

## 2. Color Tokens

### Base palette
```
--bg-canvas:       #FAFBFC   /* off-white, softer than pure white */
--bg-surface:      #FFFFFF   /* cards, elevated surfaces */
--bg-subtle:       #F3F5F7   /* secondary surfaces, hover states */
--bg-sunken:       #EDF0F3   /* input fields, recessed areas */
```

### Text
```
--text-primary:    #0F1F2C   /* headings, primary content */
--text-secondary:  #4A5968   /* body, supporting */
--text-tertiary:   #7A8896   /* metadata, timestamps */
--text-disabled:   #B4BEC8
--text-inverse:    #FFFFFF
```

### Brand & Primary
```
--primary-600:     #0F6D8C   /* primary CTA, active states */
--primary-700:     #0A5570   /* pressed, hover-darker */
--primary-500:     #1689AE   /* lighter variant */
--primary-100:     #D6EDF5   /* subtle tint backgrounds */
--primary-50:      #EAF5FA   /* lightest tint */
```

### Semantic
```
/* AI Draft — amber family */
--ai-border:       #E8A13D
--ai-bg:           #FEF7EC
--ai-text:         #8B5A0B
--ai-chip-bg:      #FCEBC8

/* Approved / Verified — green family */
--verified-border: #2E9D6B
--verified-bg:     #EAF6F0
--verified-text:   #0E5E3A
--verified-chip-bg:#CBE8D7

/* Warning — soft amber, less alarming than AI */
--warning-600:     #C9810F
--warning-bg:      #FFF4E0

/* Critical — red, used sparingly */
--critical-600:    #C8342B
--critical-bg:     #FDECEA
--critical-text:   #7A1E18

/* Info */
--info-600:        #2D6FBF
--info-bg:         #E8F1FB

/* Recording — pulsing red, distinct from critical */
--recording:       #D93025
```

### Borders & dividers
```
--border-subtle:   #E3E8ED
--border-default:  #CDD5DD
--border-strong:   #9AA7B4
--border-focus:    #0F6D8C
```

### Dark mode (night-shift friendly)
```
--bg-canvas:       #0F1419
--bg-surface:      #1A212A
--bg-subtle:       #232B35
--text-primary:    #E8EDF2
--text-secondary:  #B0BAC4
/* Primary/semantic colors shift to slightly lighter variants */
```

---

## 3. Typography

**Font family:** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
For Hindi: `Inter, "Noto Sans Devanagari", sans-serif`

### Scale
```
--text-xs:   12px / 16px   /* metadata only */
--text-sm:   14px / 20px   /* secondary labels */
--text-base: 16px / 24px   /* body, minimum on tablet */
--text-md:   18px / 28px   /* body on tablet (preferred) */
--text-lg:   20px / 28px   /* subheadings */
--text-xl:   24px / 32px   /* section headings */
--text-2xl:  28px / 36px   /* page titles */
--text-3xl:  36px / 44px   /* patient name in header */
```

### Weights
- Regular 400 — body text
- Medium 500 — labels, subheadings
- Semibold 600 — section headings, emphasis
- Bold 700 — page titles, critical alerts (sparingly)

---

## 4. Spacing

8px grid. Use these tokens:
```
--space-1:  4px
--space-2:  8px
--space-3:  12px
--space-4:  16px
--space-5:  20px
--space-6:  24px
--space-8:  32px
--space-10: 40px
--space-12: 48px
--space-16: 64px
```

**Touch targets:** minimum 44×44px. Preferred 48×48px for primary actions.

---

## 5. Radii & Shadows

```
--radius-sm:  6px   /* chips, small buttons */
--radius-md:  10px  /* cards, inputs */
--radius-lg:  14px  /* modal, large cards */
--radius-xl:  20px  /* hero cards */
--radius-full: 999px

--shadow-sm:  0 1px 2px rgba(15, 31, 44, 0.06)
--shadow-md:  0 4px 12px rgba(15, 31, 44, 0.08)
--shadow-lg:  0 12px 32px rgba(15, 31, 44, 0.12)
--shadow-focus: 0 0 0 3px rgba(15, 109, 140, 0.25)
```

---

## 6. Core Components

### 6.1 Patient Context Header
Persistent across all patient-focused screens.

**Structure (expanded):**
- Patient photo (avatar) or initials
- Name (text-2xl, semibold)
- Sub-row: Age/Sex · MRN · Bed · Ward · Day N of admission
- Active allergies chip (red if critical, otherwise subtle)
- Attending doctor chip
- Primary diagnosis line

**Structure (collapsed):**
- Small avatar + name + bed number only
- Tap to expand

### 6.2 Record Button (Hero component)
- Default: primary color, circular, 88px on tablet
- Icon: mic
- Label: "Start round recording" (or similar, context-aware)
- Active state: pulsing red ring, label changes to "Recording — tap to stop"
- Paused state: amber ring, "Paused"

### 6.3 Transcription Bubble
- Speaker label (editable): "Dr. Sharma", "Patient", "Nurse"
- Speaker color: consistent per-speaker color coding
- Text appears word-by-word during live transcription
- Timestamp on hover/long-press

### 6.4 AI Draft Card
The most important pattern in the entire product.

```
┌──────────────────────────────────────────┐
│ ▌ ✨ AI draft · Generated 09:42          │  ← amber left border
│ ▌                                        │  ← amber chip at top
│ ▌ [content]                              │
│ ▌                                        │
│ ▌ [Edit] [Approve & sign]                │
└──────────────────────────────────────────┘
```

- Left border: 4px `--ai-border`
- Background: `--ai-bg`
- Chip top-left: "✨ AI draft" with `--ai-chip-bg`
- Edit inline (all fields editable, no modal)
- "Approve & sign" button is the primary CTA, always visible

### 6.5 Approved Card
After sign-off, the AI card transforms:

```
┌──────────────────────────────────────────┐
│ ▌ ✓ Signed by Dr. Sharma · 09:44 · 🔒    │  ← green border
│ ▌                                        │
│ ▌ [content — no longer editable]         │
│ ▌                                        │
│ ▌ [View history] [Amend]                 │
└──────────────────────────────────────────┘
```

- Left border: 4px `--verified-border`
- Background: `--verified-bg`
- Signature chip with doctor name, timestamp, lock icon
- Amendments create new `Provenance` records, original is preserved

### 6.6 Timeline Event Item
```
┌───┬────────────────────────────────────────┐
│   │ 09:42 · Morning round                  │
│ ●─┤ Dr. Sharma · 4 min                     │
│   │ "Fever down to 99.2, starting oral     │
│   │  antibiotics, d/c IV..."               │
│   │ [3 meds updated] [Plan updated]        │
└───┴────────────────────────────────────────┘
```

- Left rail: timeline dot + connector line
- Time stamp prominent
- One-line AI summary
- Chips below showing structured extractions
- Tap to expand full detail

### 6.7 Chips
- Filter chips: pill shape, toggleable
- Status chips: small, semantic color
- Action chips: with icon, tappable
- All chips minimum 32px height on tablet, 28px on mobile

### 6.8 Buttons
```
Primary:    bg --primary-600, text white, 48px height (tablet)
Secondary:  bg transparent, border --border-default, text --text-primary
Tertiary:   bg transparent, no border, text --primary-600
Danger:     bg --critical-600, text white (used for permanent deletions only)
```

Minimum padding: 12px vertical, 20px horizontal on tablet.

### 6.9 Inputs
- 48px height on tablet
- `--radius-md`
- Background `--bg-sunken`, border on focus only
- Label above, placeholder inside, helper text below
- Error state: red border + helper text

### 6.10 Alerts & Banners
- **Recording active banner:** full-width, pulsing red left edge, "🔴 Recording — patient & family informed"
- **Offline banner:** amber, "Offline — changes will sync when connected"
- **Critical alert:** red top banner, dismissible only by tap, never auto

### 6.11 Empty States
- Friendly line illustration (sparse, linear style)
- Short explanation
- One clear action

### 6.12 Loading States
- Skeleton screens, never spinners as primary
- Transcription: animated dots while waiting for AI response
- Approval: button state transitions, not full-screen blocks

---

## 7. Icons

**Library:** Lucide (outlined, consistent weight).
**Rule:** Icons always paired with text labels for primary actions. Icon-only allowed for secondary actions (close, expand, etc.) with aria-labels.

Key icons used:
- `mic`, `mic-off` — recording
- `camera`, `image` — photo capture
- `file-text` — notes, reports
- `clock` — timeline, timestamps
- `check-circle` — approved
- `sparkles` — AI-generated
- `alert-circle` — warnings
- `alert-triangle` — critical
- `user`, `user-plus` — patient, assign
- `calendar` — admission date
- `pill` — medications
- `activity` — vitals
- `clipboard` — plan
- `lock` — signed/locked
- `pencil` — edit
- `signature` — sign-off

---

## 8. Layout Grids

### Bedside tablet (10" landscape, 1280×800)
- 12-column grid
- Gutter: 24px
- Margin: 32px
- Max content width: full viewport

### Doctor mobile (390×844 reference, iPhone 14)
- 4-column grid
- Gutter: 16px
- Margin: 16px

### Nurse station (1440×900 desktop)
- 12-column grid
- Gutter: 24px
- Margin: 32px
- Side panel: 320px fixed left nav

### Admin web (1440×900+ desktop)
- 12-column grid
- Gutter: 24px
- Sidebar: 240px collapsible

---

## 9. Interaction Patterns

### Tapping
- Primary tap: executes action
- Long-press: contextual menu (edit, delete, history)
- Double-tap: reserved for zoom (photos, charts)

### Swiping
- Timeline items: swipe left for quick actions (approve, flag)
- Patient list on mobile: swipe for status actions

### Confirmations
- Destructive actions: confirmation dialog with explicit "Delete" wording
- Sign-off: no confirmation dialog — the button itself is the confirmation
- Undo: 5-second undo toast for non-destructive changes

---

## 10. Accessibility

- WCAG AA minimum, AAA where possible for text contrast
- All interactive elements keyboard accessible (for admin panel)
- Screen reader labels for all icons
- Color never the only signal (AI state also has chip + label)
- High contrast mode toggle
- Font size scaling (100% / 110% / 125%)
- Reduced motion preference respected

---

## 11. Voice & Tone (UX writing)

- **Direct, not cute.** "Approve & sign" not "Looks good! ✨"
- **Clinical but human.** "Fever trending down since Day 3" not "Pyrexia resolving"
- **Respectful of clinician time.** Short labels, no jargon-as-branding.
- **Hindi/English code-switching allowed in content.** UI chrome stays in one language at a time (user-selected).
- **Time-first.** Timestamps are always visible and prominent. Time is the most important data point.
- **Never apologize for AI output.** State what it is: "AI draft — review required."
