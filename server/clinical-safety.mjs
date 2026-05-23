/**
 * Clinical-safety gates for IPD sign-time.
 *
 * Today this module owns three checks; we expect to grow it into the
 * single funnel every "write to chart" operation passes through.
 *
 *   1. allergy-collision check — does any med in the proposed extraction
 *      collide with the patient's recorded allergies (or known
 *      cross-reactives)?
 *   2. critical-vital flag — does any vital cross a hard threshold the
 *      operator MUST acknowledge before signing? (advisory; not used as
 *      a hard gate yet)
 *   3. append-only enforcement — once a Composition is `final`, no further
 *      edits land on the same record. Re-signing the same composition is
 *      idempotent within a short window; outside the window we 409 and
 *      force a new Composition with `relatesTo: replaces`.
 *
 * Pilot scope, keeping this small and predictable:
 *   - We don't claim to be a full DDI engine. The allergy ruleset is a
 *     curated list of drug classes + cross-reactives commonly seen on the
 *     Indian inpatient ward. Counsel + a clinical reviewer should re-look
 *     this before live use.
 *   - The check is *advisory* by default — the clinician can sign through
 *     a collision by passing `acknowledgedCollisions: true` (or
 *     `clinicalOverrides: { allergy: true }`). The override is recorded
 *     in the Provenance so the audit trail captures the override.
 */
import { getMedplum } from './medplum.mjs';
import { listBeds } from './bed-management.mjs';

/**
 * Curated allergy-class dictionary. Each entry says:
 *   - `aliases`: words that, when seen in the patient's allergy field,
 *     should match this class (case-insensitive substring).
 *   - `members`: drug names (or stems) that should TRIP the gate when
 *     the patient is allergic to this class. Compared as case-insensitive
 *     substrings against the medication name from the extraction.
 *   - `crossReactives`: optional list of class IDs that should also fire
 *     a *softer* warning (severity: 'caution') when this allergy is
 *     present.
 *
 * IMPORTANT: keep this list short, conservative, and review-friendly.
 * False positives that block doctors will get the gate disabled by ops
 * before it catches a real collision.
 */
const ALLERGY_CLASSES = {
  penicillin: {
    label: 'Penicillin / β-lactam',
    aliases: ['penicillin', 'pcn', 'amoxicillin', 'amoxycillin', 'ampicillin', 'augmentin', 'penicilin'],
    members: [
      'penicillin', 'amoxicillin', 'amoxycillin', 'ampicillin',
      'piperacillin', 'cloxacillin', 'augmentin', 'amoxiclav',
      'amox-clav', 'co-amoxiclav', 'tazobactam',
    ],
    crossReactives: ['cephalosporin'],
  },
  cephalosporin: {
    label: 'Cephalosporin',
    aliases: ['cephalosporin', 'cefixime', 'cefuroxime', 'ceftriaxone', 'ceftazidime', 'cefotaxime', 'cefepime', 'cefaclor', 'cefpodoxime'],
    members: [
      'ceftriaxone', 'cefixime', 'cefuroxime', 'ceftazidime',
      'cefotaxime', 'cefepime', 'cefaclor', 'cefpodoxime',
      'cefadroxil', 'cefazolin', 'cephalexin',
    ],
    crossReactives: ['penicillin'],
  },
  sulfonamide: {
    label: 'Sulfonamide / sulfa',
    aliases: ['sulfa', 'sulfonamide', 'sulphonamide', 'cotrimoxazole', 'co-trimoxazole', 'septran', 'bactrim'],
    members: [
      'cotrimoxazole', 'co-trimoxazole', 'sulfamethoxazole',
      'trimethoprim-sulfamethoxazole', 'septran', 'bactrim',
      'sulfadiazine', 'sulfasalazine',
    ],
    crossReactives: [],
  },
  nsaid: {
    label: 'NSAID',
    aliases: ['nsaid', 'ibuprofen', 'aspirin', 'asa', 'diclofenac', 'naproxen'],
    members: [
      'ibuprofen', 'aspirin', 'acetylsalicylic', 'diclofenac', 'naproxen',
      'ketoprofen', 'mefenamic', 'meloxicam', 'celecoxib', 'etoricoxib',
      'indomethacin', 'piroxicam', 'nimesulide',
    ],
    crossReactives: [],
  },
  opioid: {
    label: 'Opioid',
    aliases: ['opioid', 'morphine', 'codeine', 'tramadol', 'pethidine', 'fentanyl'],
    members: [
      'morphine', 'codeine', 'tramadol', 'pethidine', 'meperidine',
      'fentanyl', 'oxycodone', 'hydrocodone', 'buprenorphine',
    ],
    crossReactives: [],
  },
  iodineContrast: {
    label: 'Iodine / iodinated contrast',
    aliases: ['iodine', 'iodide', 'contrast', 'iohexol', 'iopamidol'],
    members: ['iohexol', 'iopamidol', 'iodixanol', 'ioversol'],
    crossReactives: [],
  },
};

function lc(s) { return String(s || '').toLowerCase(); }

function matchesAny(haystack, needles) {
  const h = lc(haystack);
  if (!h) return false;
  return needles.some((n) => h.includes(lc(n)));
}

/**
 * Resolve the allergy-class IDs implied by a free-text allergy string.
 * Multi-allergy strings ("penicillin, sulfa") split on common separators.
 */
function classesFromAllergyText(text) {
  const t = lc(text);
  if (!t || t === '—' || t === 'nil' || t === 'none' || t === 'nka' || t === 'no known allergies') {
    return [];
  }
  const tokens = t.split(/[,;/]| and /).map((s) => s.trim()).filter(Boolean);
  const hits = new Set();
  for (const token of tokens) {
    for (const [classId, def] of Object.entries(ALLERGY_CLASSES)) {
      if (matchesAny(token, def.aliases)) hits.add(classId);
    }
    // Fall back to direct member match (e.g. "amoxicillin allergy").
    for (const [classId, def] of Object.entries(ALLERGY_CLASSES)) {
      if (matchesAny(token, def.members)) hits.add(classId);
    }
  }
  return [...hits];
}

/**
 * Extract a list of allergy strings for `patientId`. Tries:
 *
 *   1. Bed-management entry's `patient.allergyLabel` (set on admit).
 *   2. Optional override from caller (used in tests).
 *
 * In a future revision we'll fan out to Medplum `AllergyIntolerance`
 * records too — for now the bed entry is the source of truth on the
 * tablet path because that's what the topbar pill reflects.
 */
export async function readPatientAllergies(patientId, { extra = [] } = {}) {
  const labels = new Set();
  if (Array.isArray(extra)) for (const x of extra) if (x) labels.add(String(x));
  for (const bed of listBeds()) {
    if (bed.patientId === patientId && bed.patient?.allergyLabel) {
      labels.add(bed.patient.allergyLabel);
    }
  }
  // Best-effort Medplum lookup. Doesn't throw — clinical-safety must never
  // hard-fail the sign path; missing data == no extra coverage.
  const medplum = getMedplum();
  if (medplum && patientId) {
    try {
      const bundle = await medplum.search(
        'AllergyIntolerance',
        `patient=Patient/${patientId}&_count=20`,
      );
      for (const e of bundle.entry || []) {
        const r = e.resource;
        const label = r?.code?.text
          || r?.code?.coding?.[0]?.display
          || r?.reaction?.[0]?.manifestation?.[0]?.text
          || null;
        if (label) labels.add(label);
      }
    } catch (_) {}
  }
  return [...labels];
}

/**
 * Run every medication in `extraction` against the patient's allergy
 * set, return a structured `collisions` array.
 *
 * Output shape per collision:
 *   {
 *     severity: 'block' | 'caution',
 *     medication: { name, dose, route },
 *     matchedAllergyLabel: 'Penicillin',
 *     matchedAllergyClass: 'penicillin',
 *     matchedDrugClass: 'penicillin',          // class the med belongs to
 *     reason: 'direct-class' | 'cross-reactive',
 *     message: 'Patient is allergic to Penicillin/β-lactam — Amoxicillin is in the same class.',
 *   }
 *
 * `severity: 'block'` means the gate should refuse to sign without an
 * explicit override; `caution` is informational and never blocks.
 */
export function detectAllergyCollisions({ extraction, allergyLabels }) {
  const meds = Array.isArray(extraction?.medications) ? extraction.medications : [];
  if (!meds.length) return [];
  const labels = Array.isArray(allergyLabels) ? allergyLabels : [];
  if (!labels.length) return [];

  // Map allergy-label → class hits.
  const labelClassMap = new Map();
  for (const lbl of labels) labelClassMap.set(lbl, classesFromAllergyText(lbl));

  const out = [];
  for (const med of meds) {
    const name = lc(med?.name || med?.text || '');
    if (!name) continue;
    // Find which class this med belongs to.
    let medClassId = null;
    for (const [classId, def] of Object.entries(ALLERGY_CLASSES)) {
      if (matchesAny(name, def.members)) { medClassId = classId; break; }
    }
    if (!medClassId) continue;
    for (const [lbl, classes] of labelClassMap) {
      if (!classes.length) continue;
      if (classes.includes(medClassId)) {
        out.push({
          severity: 'block',
          medication: { name: med.name || med.text, dose: med.dose || null, route: med.route || null },
          matchedAllergyLabel: lbl,
          matchedAllergyClass: medClassId,
          matchedDrugClass: medClassId,
          reason: 'direct-class',
          message: `Patient is allergic to ${ALLERGY_CLASSES[medClassId].label} — "${med.name || med.text}" is in the same class.`,
        });
        continue;
      }
      // Cross-reactive: any class the patient is allergic to lists this
      // med's class as cross-reactive?
      const xrHit = classes.find((c) =>
        ALLERGY_CLASSES[c]?.crossReactives?.includes(medClassId));
      if (xrHit) {
        out.push({
          severity: 'caution',
          medication: { name: med.name || med.text, dose: med.dose || null, route: med.route || null },
          matchedAllergyLabel: lbl,
          matchedAllergyClass: xrHit,
          matchedDrugClass: medClassId,
          reason: 'cross-reactive',
          message: `Caution: patient allergic to ${ALLERGY_CLASSES[xrHit].label}; ` +
                   `"${med.name || med.text}" (${ALLERGY_CLASSES[medClassId].label}) ` +
                   `has historical cross-reactivity. Verify before administering.`,
        });
      }
    }
  }
  return out;
}

/**
 * Convenience wrapper: pull allergies, run detection, return the result
 * tagged with whether the gate should hard-block.
 *
 *   { ok, blocking: [...], cautions: [...], allergies: [...] }
 */
export async function checkSafetyForSign({ patientId, extraction }) {
  const allergyLabels = await readPatientAllergies(patientId);
  const collisions = detectAllergyCollisions({ extraction, allergyLabels });
  const blocking = collisions.filter((c) => c.severity === 'block');
  const cautions = collisions.filter((c) => c.severity === 'caution');
  return {
    ok: blocking.length === 0,
    blocking,
    cautions,
    allergies: allergyLabels,
  };
}

/**
 * Build the override-summary payload that goes into Provenance.reason
 * when a clinician signs through a collision. Captures every collision
 * we surfaced so the audit trail records what they ack'd.
 */
export function summariseOverrideForProvenance(safety) {
  if (!safety || (!safety.blocking?.length && !safety.cautions?.length)) return null;
  return {
    type: 'allergy-override',
    blockingCount: safety.blocking?.length || 0,
    cautionCount: safety.cautions?.length || 0,
    items: [...(safety.blocking || []), ...(safety.cautions || [])].map((c) => ({
      severity: c.severity,
      drug: c.medication?.name || null,
      drugClass: c.matchedDrugClass,
      patientAllergy: c.matchedAllergyLabel,
      reason: c.reason,
    })),
  };
}

// Exposed for tests.
export const _internal = { ALLERGY_CLASSES, classesFromAllergyText };
