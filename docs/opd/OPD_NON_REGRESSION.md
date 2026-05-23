# Healther OPD — Non-Regression Protocol (Protecting IPD)

> How we make sure shipping OPD doesn't break IPD. This is the discipline that keeps the existing pilot value safe.

---

## The Promise

**IPD continues working identically on every commit, on every deploy, throughout OPD development.**

If a developer breaks IPD while building OPD, we want to know within minutes, not after a clinician complains.

---

## Three Layers of Protection

### 1. Code Isolation
- **Folder split:** `server/opd/*` and `frontend/opd/*` are separate from `server/ipd/*` and `frontend/ipd/*`. Shared code lives in `server/shared/*` and `frontend/shared/*`.
- **API namespace split:** `/api/v1/ipd/*`, `/api/v1/opd/*`, `/api/v1/shared/*`. No mixing.
- **Feature flags:** Every OPD route, every OPD-side effect, every OPD background job gated by `FEATURE_OPD_ENABLED`. Default `false` until ready.

### 2. Shared Code Discipline
When OPD development requires changes to shared code (e.g., the audio capture module, the design system, the PII redaction layer), the change is treated as a **shared infrastructure change**, not an OPD feature:
- Tested independently against both IPD and OPD use cases
- Backward-compatible by default (new params optional, old behavior preserved)
- Reviewed with both pilots in mind
- Documented in the shared module's changelog

### 3. Continuous Verification
- **IPD smoke test suite** runs on every commit
- **Visual regression tests** on IPD design system components
- **Production canary** — OPD rolls out via feature flag, percent-by-percent

---

## IPD Smoke Test Suite

A focused set of automated tests that verify the IPD critical paths. These run in CI on every push.

### Backend smoke tests
1. **Create IPD encounter** — POST a new admission, verify `Encounter` resource with `class = IMP` and bed `Location`
2. **Capture audio chunk (IPD bedside)** — upload a chunk via `/api/v1/shared/audio/chunk`, verify storage
3. **AI extraction roundtrip** — send a sample IPD transcript through the extraction pipeline, verify structured output shape
4. **Daily summary generation** — trigger daily summary on an existing IPD patient, verify Composition created
5. **Doctor sign-off** — sign a draft, verify `Provenance` resource created with correct evidence references
6. **Audit log query** — verify the last N AuditEvents are accessible and unchanged in shape
7. **Medplum retry queue** — verify a queued operation processes correctly
8. **PII redaction** — verify a sample text is redacted before reaching the LLM mock

### Frontend smoke tests
1. **Render IPD bedside live capture screen** — load, verify key components present (record button, transcript panel, extraction panel)
2. **Render IPD AI summary review screen** — verify amber-state AI draft card present, verify "Approve & sign" button present and functional
3. **Render IPD timeline view** — load with mock data, verify filter chips work, verify events render
4. **Render IPD daily summary** — verify 4-section card layout present
5. **Render IPD nurse dashboard** — verify multi-bed grid renders, status dots correct
6. **Render IPD admin panel** — verify analytics, audit log, devices sections render

### Visual regression tests
- Screenshot diff on the 18 IPD screens at standard viewports
- Snapshot diff on the design system tile
- Fail if any pixel-level diff exceeds a threshold without intentional opt-in

### Acceptance criteria for CI
- All smoke tests pass
- No new errors in the IPD error monitoring (Sentry or equivalent) above baseline
- Visual regression diffs reviewed before merge

---

## Feature Flag Strategy

```javascript
// Env-driven flags, can be flipped without redeploy
FEATURE_OPD_ENABLED=false          // master switch
FEATURE_OPD_WHATSAPP=false         // WhatsApp integration
FEATURE_OPD_PATIENT_INTAKE=false   // patient surface
FEATURE_OPD_CONSULT=false          // doctor surface
FEATURE_OPD_PORTAL=false           // patient portal
FEATURE_OPD_RECEPTION=false        // reception stubs
```

**Rules:**
- Every OPD route checks the relevant flag at request time
- Every OPD UI is hidden when flag is off
- IPD code paths never reference OPD flags
- Flags can be flipped per environment (dev / staging / production)
- Flags can be flipped per hospital (multi-tenant pilots eventually)

---

## Shared Code Changelog

A `SHARED_CHANGELOG.md` tracks every change to shared modules. Format:

```
## 2026-04-23 — audio-capture.js
**Change:** Added `sessionType` parameter to distinguish IPD bedside vs OPD intake sessions
**Affects:** IPD bedside capture (backward compatible default), OPD intake (new)
**Tested:** IPD smoke test suite passed; new OPD test cases added
**Risk:** Low — backward compatible
```

Every shared-code commit must include an entry here.

---

## Database Migration Discipline

OPD will require new FHIR profiles, new fields, new resources. Migrations follow these rules:

1. **Additive only.** New resources, new fields, new indexes. Never alter or remove anything IPD uses.
2. **Reversible.** Every migration has a `down` that reverses it cleanly.
3. **Tested on a copy of IPD production data** before merging.
4. **Deployed during low-traffic windows** with rollback plan.
5. **Monitored** for 24h after deploy for unexpected query patterns or errors.

---

## Deployment Procedure

Each OPD release goes through:

1. **Local dev verification** — developer runs IPD + OPD locally, both work
2. **CI smoke test pass** — IPD + OPD suites both green
3. **Staging deploy** — OPD enabled in staging, IPD smoke tests run against staging
4. **Internal team test** — team uses IPD in staging for a working day, no regressions
5. **Production deploy with feature flag OFF** — code is live but invisible
6. **Production smoke test** — IPD smoke tests run in production (read-only against test patients)
7. **Feature flag flip per hospital** — start with one hospital, monitor 48h
8. **Roll forward** — flip flag for additional hospitals

If anything fails: flip the flag off, fix, re-test.

---

## Rollback Plan

If OPD code in production breaks IPD:

1. **Flip `FEATURE_OPD_ENABLED=false` immediately.** This disables all OPD routes and UI but keeps IPD running. (~30 seconds to take effect.)
2. **Verify IPD smoke tests pass against production.** Confirm IPD is healthy.
3. **Investigate without rush.** OPD users see a "temporarily unavailable" message; IPD users see no change.
4. **Fix in staging, retest, redeploy, re-enable.** Standard release loop.

**The key insight:** because OPD is gated by a flag, a bad OPD deploy never has to be reverted via git. We just turn it off.

---

## Monitoring & Alerts

### Critical alerts (page someone immediately)
- IPD smoke test failure in production
- IPD error rate spike above 2× baseline
- Medplum backend health check failure
- Audio capture chunk loss rate > 0.1%

### Warning alerts (Slack notification)
- OPD error rate spike (investigation but not panic)
- Shared module changelog entry without test coverage
- IPD response time p99 above 800ms

### Daily reports
- IPD smoke test result for the day
- OPD feature flag states across environments
- Shared code change summary

---

## Cultural Discipline

These are the soft rules that matter as much as the technical ones:

1. **No "quick fixes" to IPD while OPD work is in flight.** Even tiny IPD changes go through full IPD smoke tests + visual regression. The pilot is in production; nothing is "quick."

2. **When in doubt about whether a change affects IPD: assume yes.** Then prove no via tests.

3. **OPD developers actively run IPD locally during their work.** Not just "it builds." They click through bedside tablet flows weekly.

4. **The IPD pilot hospital(s) are notified of every production deploy.** Even if it's "just OPD." Communication > surprise.

5. **Pre-deploy checklist** is mandatory for every release. Even small ones.

---

## Pre-deploy Checklist (Mandatory)

```
[ ] IPD smoke tests pass in CI
[ ] OPD smoke tests pass in CI
[ ] Visual regression diffs reviewed
[ ] Shared code changelog updated (if applicable)
[ ] Feature flags set correctly for target environment
[ ] Database migrations reviewed and reversible
[ ] Rollback plan documented for this release
[ ] IPD pilot site notified (if production)
[ ] On-call engineer aware of deploy window
[ ] Post-deploy monitoring set up
```

---

## Honest Risk Acknowledgement

Even with all this discipline, there are residual risks:

1. **Shared modules have shared bugs.** A bug in `audio-capture.js` that affects both IPD and OPD is technically OPD development that broke IPD. We accept this risk and mitigate via thorough shared-code testing.

2. **Performance regressions are hard to catch in smoke tests.** A new OPD feature might slow down a shared database query. We monitor p99 latencies and treat regressions as bugs.

3. **Visual regression tests can be flaky.** Pixel diffs trigger false alarms. We accept some manual review burden to keep them.

4. **Production load patterns change.** OPD adds new traffic patterns (WhatsApp inbound spikes, patient mobile traffic). Infrastructure may need scaling. Monitor closely in pilot launches.

Acknowledging these honestly is better than pretending they don't exist.
