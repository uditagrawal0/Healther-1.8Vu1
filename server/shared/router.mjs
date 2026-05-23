/**
 * /api/v1/shared/* — shared routes (feature flags, audio chunk endpoints).
 *
 * Unlike /api/v1/opd/* these are NOT gated by FEATURE_OPD_ENABLED so that
 * IPD can adopt the offline-audio module later without flipping the OPD
 * master flag.
 */

import express from 'express';
import { snapshot } from './feature-flags.mjs';
import { mountAudioRoutes } from './audio-routes.mjs';

export function createSharedRouter() {
  const router = express.Router();
  router.get('/feature-flags', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(snapshot());
  });
  mountAudioRoutes(router);
  return router;
}
