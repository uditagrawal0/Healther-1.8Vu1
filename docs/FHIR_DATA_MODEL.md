# Healther IPD — FHIR Data Model

> Annotated FHIR R4 resources used with [Medplum](https://www.medplum.com/docs/api) (`/fhir/R4` base). The local demo server mirrors this shape so the HTML prototypes can migrate to a real Medplum project without schema churn.

Medplum API reference: [API overview](https://www.medplum.com/docs/api) — hosted base URL `https://api.medplum.com/fhir/R4`. Search returns a `Bundle` with `type: "searchset"` and results in `entry[]`.

---

## 1. Core identities

| Resource | Usage |
|----------|--------|
| `Patient` | Admitted person; identifiers include MRN. |
| `Encounter` | Current IPD stay; links to `Patient`, `Location` (bed). |
| `Location` | Ward + bed (`partOf` for hierarchy). |
| `Practitioner` | Attending and nurses referenced by name/`PractitionerRole` later. |

---

## 2. Clinical content

| Resource | Usage |
|----------|--------|
| `Observation` | Vitals, symptoms, scores (LOINC/SNOMED coded where possible). |
| `Condition` | Active problems (e.g. pneumonia). |
| `MedicationRequest` | IV/oral meds, PRN. |
| `DocumentReference` | Uploaded PDF reports (radiology). |
| `Media` | Photos (wound, cannula site). |
| `Communication` | Optional: round conversations before extraction (V1 may fold into notes). |
| `Composition` | Daily summary, handoff sections (`section` entries). |
| `Task` | Pending approvals, follow-ups. |

---

## 3. Trust & audit (non-negotiable per charter)

| Resource | Usage |
|----------|--------|
| `Provenance` | Human sign-off on AI-assisted content. |
| `AuditEvent` | AI suggestions, approvals, exports (Medplum logs these patterns). |

---

## 4. Prototype “view” layer

The bedside **timeline** is rendered from a small JSON array keyed by event id (`timeline-events.json`). In production this is derived from `DocumentReference`, `Composition`, `Observation`, and `Provenance` via Medplum Bots; the demo server exposes it at `GET /healther/v1/patient/{id}/context` alongside pure FHIR reads so the UI can load one round-trip.

---

## 5. Search parameters we rely on (Medplum-compatible)

- `GET /fhir/R4/Patient?_id={id}`
- `GET /fhir/R4/Patient?identifier={system}|{value}`
- `GET /fhir/R4/Encounter?patient=Patient/{id}&status=in-progress`
- `GET /fhir/R4/Location?_id={id}`

Pagination: `_count` (see [Medplum search](https://www.medplum.com/docs/search)).

---

## 6. Medplum wiring (prototype server)

The Node server (`npm start`) can call **Medplum’s** FHIR API using [client credentials](https://www.medplum.com/docs/auth/client-credentials): set `MEDPLUM_CLIENT_ID` and `MEDPLUM_CLIENT_SECRET` (see `.env.example`). When set, `GET /fhir/R4/...` and `GET /healther/v1/patient/{id}/context` read live `Patient`, `Encounter`, `Location`, `Condition`, and `AllergyIntolerance` from Medplum; **timeline** rows still come from `prototypes/data/timeline-events.json` until those events live in FHIR.

## 7. Extensions (future)

Namespace reserved for pilot: `http://healther.io/fhir/StructureDefinition/` — e.g. bed display label, consent recording flag. Optional on demo `Patient` when not inferrable from linked resources.
