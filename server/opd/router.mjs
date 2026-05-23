/**
 * /api/v1/opd/* — Healther OPD routes.
 *
 * Every route here is gated by FEATURE_OPD_ENABLED via requireFlag below.
 * Sub-modules attach their handlers in init().
 */

import express from 'express';
import { isEnabled, snapshot } from '../shared/feature-flags.mjs';
import { mountStateMachineRoutes } from './state-machine.mjs';
import { mountAppointmentRoutes } from './appointment-ingestion.mjs';
import { mountIntakeRoutes } from './intake.mjs';
import { mountPrescriptionRoutes } from './prescription.mjs';
import { mountPaperRxRoutes } from './paper-rx.mjs';
import { mountPortalRoutes } from './patient-portal.mjs';
import { mountReceptionRoutes } from './reception-queue.mjs';
import { mountConsultRoutes } from './consult.mjs';
import { mountVoiceExtractRoutes } from './voice-extract.mjs';
import { mountSeedRoutes } from './seed-demo.mjs';
import { mountViewAdapter } from './view-adapter.mjs';
import { mountDiagnosticRoutes } from './diagnostic.mjs';
import { mountAgentHarnessRoutes } from './agent-harness/routes.mjs';

export function createOpdRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!isEnabled('FEATURE_OPD_ENABLED')) {
      return res
        .status(404)
        .json({ error: 'feature-disabled', flag: 'FEATURE_OPD_ENABLED' });
    }
    next();
  });

  router.get('/_health', (req, res) => {
    res.json({ ok: true, surface: 'opd', flags: snapshot() });
  });

  // Token → encounterId resolver (no body required, used by patient SPA).
  router.get('/_resolve-token', async (req, res) => {
    const { verifyToken } = await import('./magic-link.mjs');
    const r = verifyToken(req.query.token);
    if (!r.ok) return res.status(401).json({ error: 'invalid-token', reason: r.reason });
    res.json({ encounterId: r.payload.encounterId, patientId: r.payload.patientId, exp: r.payload.exp });
  });

  mountStateMachineRoutes(router);
  mountAppointmentRoutes(router);
  mountIntakeRoutes(router);
  mountConsultRoutes(router);
  mountPrescriptionRoutes(router);
  mountPaperRxRoutes(router);
  mountPortalRoutes(router);
  mountReceptionRoutes(router);
  mountVoiceExtractRoutes(router);
  mountSeedRoutes(router);
  mountViewAdapter(router);
  mountDiagnosticRoutes(router);
  mountAgentHarnessRoutes(router);

  return router;
}
