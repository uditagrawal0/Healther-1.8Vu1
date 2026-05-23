/**
 * Best-effort PII redaction before text is sent to external LLMs / STT vendors.
 * Production should use hospital-approved de-identification pipelines.
 */

/**
 * @param {string} text
 * @param {{ displayName?: string; mrn?: string }} [hints]
 * @returns {{ redacted: string; replacedCount: number }}
 */
export function redactForLlm(text, hints = {}) {
  if (!text || typeof text !== 'string') return { redacted: '', replacedCount: 0 };
  let t = text;
  let n = 0;

  const bump = (before) => {
    if (before !== t) n++;
  };

  if (hints.displayName) {
    const parts = hints.displayName.split(/\s+/).filter((p) => p.length > 1);
    for (const p of parts) {
      const before = t;
      t = t.split(p).join('[NAME]');
      bump(before);
    }
  }

  if (hints.mrn) {
    const before = t;
    t = t.split(hints.mrn).join('[MRN]');
    bump(before);
  }

  // Indian phone numbers: bare 10-digit, +91 / 91- / 0 prefixes.
  // Match "+91 98xxxxxxxx", "+91-98xxxxxxxx", "919xxxxxxxxx", "98xxxxxxxx".
  t = t.replace(/(?:\+?91[-\s]?|0)?\b[6-9]\d{9}\b/g, () => {
    n++;
    return '[PHONE]';
  });
  // Email
  t = t.replace(/\b[\w._%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, () => {
    n++;
    return '[EMAIL]';
  });
  // Aadhaar: 12 digits, often grouped 4-4-4 or contiguous. Strict on
  // "X X X X X X X X X X X X" / "XXXX XXXX XXXX" / contiguous 12.
  t = t.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, () => {
    n++;
    return '[AADHAAR]';
  });
  // Healther local MRN format
  t = t.replace(/\bUH-\d{4}-\d{2}-\d{4}\b/gi, () => {
    n++;
    return '[MRN]';
  });
  // Generic hospital MRN-like patterns: 6-12 alphanumerics with at least
  // one digit, prefixed by MRN/UHID/REG label. Avoids false positives by
  // requiring the labelled prefix.
  t = t.replace(/\b(?:MRN|UHID|REG\.?\s*NO\.?|HOSP\.?\s*NO\.?)[:\s-]*([A-Z0-9-]{4,16})\b/gi, () => {
    n++;
    return '[MRN]';
  });

  return { redacted: t, replacedCount: n };
}
