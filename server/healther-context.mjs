/**
 * Builds /healther/v1/patient/:id/context — UI payload + FHIR slices.
 * Demo timeline rows stay in prototypes/data until stored as FHIR in Medplum.
 */

export const FILTER_COUNTS = {
  rounds: 5,
  notes: 4,
  meds: 12,
  symptoms: 7,
  vitals: 9,
  tests: 3,
  uploads: 4,
  procedures: 2,
};

function ageFromBirthDate(birthDate) {
  if (!birthDate || typeof birthDate !== 'string') return null;
  const [y, mo, d] = birthDate.split('-').map(Number);
  const t = new Date();
  let age = t.getFullYear() - y;
  if (t.getMonth() + 1 < mo || (t.getMonth() + 1 === mo && t.getDate() < d)) age--;
  return age;
}

function initialsFromPatient(patient) {
  const name = patient?.name?.[0];
  if (!name) return '—';
  const g = (name.given || []).map((x) => x[0]).join('');
  const f = name.family?.[0] || '';
  return (g + f).toUpperCase().slice(0, 2) || '—';
}

function ext(patient, url) {
  return (
    (patient.extension || []).find((e) => e.url === url)?.valueString ??
    (patient.extension || []).find((e) => e.url === url)?.valueInteger
  );
}

function formatAdmissionLabel(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function admissionDayNumber(periodStart) {
  if (!periodStart) return null;
  const a = new Date(periodStart);
  if (Number.isNaN(a.getTime())) return null;
  const now = new Date();
  return Math.max(1, Math.floor((now - a) / 86400000) + 1);
}

/** @param {import('@medplum/core').MedplumClient} medplum */
export async function buildMedplumContext(medplum, patientId, timelineEvents) {
  const patient = await medplum.readResource('Patient', patientId);

  const encBundle = await medplum.search('Encounter', `patient=Patient/${patientId}&_count=5&_sort=-date`);
  const encounter = encBundle.entry?.[0]?.resource ?? null;

  let bed = null;
  let ward = null;
  const locRef = encounter?.location?.[0]?.location?.reference;
  if (locRef?.startsWith('Location/')) {
    const lid = locRef.split('/')[1];
    try {
      bed = await medplum.readResource('Location', lid);
      const wardRef = bed?.partOf?.reference;
      if (wardRef?.startsWith('Location/')) {
        ward = await medplum.readResource('Location', wardRef.split('/')[1]);
      }
    } catch {
      /* optional refs */
    }
  }

  const allergyBundle = await medplum.search(
    'AllergyIntolerance',
    `patient=Patient/${patientId}&_count=5`
  );
  const allergy = allergyBundle.entry?.[0]?.resource ?? null;

  const condBundle = await medplum.search(
    'Condition',
    `patient=Patient/${patientId}&category=encounter-diagnosis&_count=1`
  );
  const condition = condBundle.entry?.[0]?.resource ?? null;

  const primaryCondition =
    condition?.code?.text ||
    condition?.code?.coding?.[0]?.display ||
    ext(patient, 'http://healther.io/fhir/StructureDefinition/primary-condition-summary') ||
    '';

  let attending =
    ext(patient, 'http://healther.io/fhir/StructureDefinition/attending-practitioner-name') || '';
  const part = encounter?.participant?.find((p) =>
    p.type?.some((t) => t.coding?.some((c) => c.code === 'ATND'))
  );
  if (!attending && part?.individual?.display) attending = part.individual.display;

  const bedLabel = bed?.name?.trim() ? (bed.name.toLowerCase().startsWith('bed') ? bed.name : `Bed ${bed.name}`) : 'Bed';
  const wardLabel = ward?.name?.trim() || '—';

  return {
    patientId,
    patient,
    encounter,
    location: { bed, ward },
    allergy,
    timelineEvents,
    filterCounts: { all: timelineEvents.length, ...FILTER_COUNTS },
    header: {
      displayName: patient.name?.[0]?.text || 'Patient',
      initials: initialsFromPatient(patient),
      ageYears: ageFromBirthDate(patient.birthDate) ?? undefined,
      sex: patient.gender === 'male' ? 'M' : patient.gender === 'female' ? 'F' : '—',
      mrn:
        (patient.identifier || []).find((i) => i.type?.coding?.[0]?.code === 'MR')?.value ||
        patient.identifier?.[0]?.value ||
        '',
      bedLabel,
      wardLabel: wardLabel || '—',
      department: wardLabel.split('·')[0]?.trim() || 'General Medicine',
      admissionDay:
        ext(patient, 'http://healther.io/fhir/StructureDefinition/admission-day') ??
        admissionDayNumber(encounter?.period?.start) ??
        1,
      admissionDateLabel:
        formatAdmissionLabel(encounter?.period?.start) ||
        ext(patient, 'http://healther.io/fhir/StructureDefinition/admission-date-label') ||
        '',
      primaryCondition,
      attending: attending || '—',
      allergyLabel: allergy?.code?.coding?.[0]?.display || allergy?.code?.text || '—',
    },
  };
}
