import { CARDS } from '../intake-prompts.mjs';

function textOf(value) {
  return JSON.stringify(value || {}).toLowerCase();
}

function has(payload) {
  if (!payload || payload.status === 'not_provided') return false;
  if (payload.text || payload.doctor || payload.patient) return true;
  if (Array.isArray(payload.items) && payload.items.length) return true;
  return Object.entries(payload).some(([k, v]) => !k.startsWith('_') && v && k !== 'confidence' && k !== 'status');
}

function durations(s) {
  const text = String(s || '');
  const found = Array.from(text.matchAll(/\b(\d+\s*(?:days?|weeks?|months?|years?)|[०-९0-9]+\s*(?:दिन|हफ्ते|महीने|साल)|one\s+(?:day|week|month|year)|two\s+(?:days?|weeks?|months?|years?)|three\s+(?:days?|weeks?|months?|years?)|four\s+(?:days?|weeks?|months?|years?)|five\s+(?:days?|weeks?|months?|years?)|six\s+(?:days?|weeks?|months?|years?)|seven\s+(?:days?|weeks?|months?|years?)|पाँच\s*दिन|छह\s*महीने)\b/ig)).map((m) => m[0].toLowerCase());
  if (/\b(yesterday|since yesterday|kal se|कल से)\b/i.test(text)) found.push('yesterday');
  if (/\b(today|aaj|आज)\b/i.test(text)) found.push('today');
  return found;
}

export function runClinicalSense({ transcript, sections = {}, evidence = {}, provenance = {} } = {}) {
  const issues = [];
  const checks = [];
  const all = String(transcript || '');
  const lower = all.toLowerCase();
  const chief = sections[CARDS.CHIEF] || {};
  const hpi = sections[CARDS.HPI] || {};
  const allergies = sections[CARDS.ALLERGIES] || {};

  const add = (severity, code, message, card = null) => issues.push({ severity, code, message, card });
  const ok = (code, message) => checks.push({ code, message });

  if (/(pain|dard|दर्द|घुटन|knee)/i.test(all)) {
    if (!has(chief)) add('high', 'chief-missing', 'Transcript mentions pain/problem but chief complaint is empty.', CARDS.CHIEF);
    else ok('chief-present', 'Chief complaint exists for a pain/problem transcript.');
    if (!/(since|for|दिन|हफ्ते|महीने|साल|खड़े|बैठने|worse|better|कब|कितना|बढ़ता)/i.test(all)) {
      add('medium', 'pain-dimension-missing', 'Pain is present but timing/severity/modifier details are not clearly stated.', CARDS.HPI);
    }
  }

  const allergyText = textOf(allergies);
  if (/(no known allergies|no allergies|एलर्जी नहीं|कोई एलर्जी नहीं)/i.test(all) && /"items":\s*\[\s*\{/.test(allergyText)) {
    add('high', 'allergy-contradiction', 'Allergy denial and allergy item both appear.', CARDS.ALLERGIES);
  }

  const chiefText = textOf(chief);
  const hpiText = textOf(hpi);
  if (has(chief) && has(hpi)) {
    const chiefMentionsKnee = /(knee|घुटन)/i.test(chiefText);
    const hpiMentionsKnee = /(knee|घुटन)/i.test(hpiText);
    if (chiefMentionsKnee && !hpiMentionsKnee && /(knee|घुटन)/i.test(all)) {
      add('medium', 'chief-hpi-mismatch', 'Chief complaint mentions knee but HPI does not preserve that location.', CARDS.HPI);
    } else {
      ok('chief-hpi-coherent', 'Chief complaint and HPI appear coherent.');
    }
  }

  const ds = new Set([...durations(all), ...durations(chiefText), ...durations(hpiText)]);
  if (ds.size > 1) {
    add('medium', 'duration-conflict', `Multiple durations found: ${Array.from(ds).join(', ')}.`, CARDS.HPI);
  }

  const evidenceCounts = Object.fromEntries(Object.entries(evidence || {}).map(([card, items]) => [card, items?.length || 0]));
  for (const [card, payload] of Object.entries(sections || {})) {
    if (has(payload) && !evidenceCounts[card]) {
      add('high', 'present-without-evidence', `Card ${card} is populated without evidence.`, card);
    }
  }

  const provenanceCounts = provenance?.counts || {};
  const prompted = (provenanceCounts.agent_prompted || 0) + (provenanceCounts.protocol_prompted || 0) + (provenanceCounts.agent_prompted_tier3 || 0);
  if (prompted > 0) ok('prompted-labeled', `${prompted} prompted transcript segment(s) are labeled.`);

  return {
    ok: !issues.some((i) => i.severity === 'high'),
    issues,
    checks,
    summary: issues.length
      ? `${issues.length} clinical sense issue(s) found.`
      : 'Clinical sense checks passed for this lab run.',
  };
}
