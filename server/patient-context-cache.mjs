/**
 * Tiny negative cache for Medplum Patient lookups.
 *
 * Why: `/healther/v1/patient/:id/context` is polled every 30 s by every
 * iframe that has the bedside shell open (Timeline, Context, Daily,
 * Trends, AI Review). For an unknown patient (e.g. someone typed a
 * free-text id into the launcher and Medplum has no Patient by that id),
 * each poll hits Medplum, gets a 404, and logs a warning. With four
 * iframes that's 8 warnings per minute. Spam.
 *
 * This module remembers "Medplum says this patient does not exist" with a
 * 5-minute TTL so the next /context request short-circuits without a
 * network round-trip. The cache is invalidated explicitly when:
 *   - /api/v1/patient/ensure successfully creates the Patient
 *   - /api/v1/beds/:bedId/admit creates the Patient
 *   - /api/v1/record/sign-composition succeeds against this id
 *
 * The cache is in-process only — a server restart re-checks Medplum.
 */
const NEGATIVE_TTL_MS = 5 * 60 * 1000;
const _negative = new Map();

/**
 * Returns true if Medplum was recently confirmed to NOT have this patient.
 */
export function isPatientKnownMissing(patientId) {
  if (!patientId) return false;
  const exp = _negative.get(patientId);
  if (!exp) return false;
  if (exp < Date.now()) {
    _negative.delete(patientId);
    return false;
  }
  return true;
}

/** Mark a patient as missing (Medplum 404). */
export function markPatientMissing(patientId) {
  if (!patientId) return;
  _negative.set(patientId, Date.now() + NEGATIVE_TTL_MS);
}

/** Drop a patient from the negative cache (after admit / ensure / sign). */
export function invalidatePatientNegativeCache(patientId) {
  if (!patientId) return;
  _negative.delete(patientId);
}

/** Clear everything — handy in tests. */
export function _clearAll() {
  _negative.clear();
}
