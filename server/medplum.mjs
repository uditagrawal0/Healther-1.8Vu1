/**
 * Medplum backend wiring — see https://www.medplum.com/docs/sdk/core.medplumclient
 * Server-side auth: https://www.medplum.com/docs/auth/client-credentials
 */
import { MedplumClient } from '@medplum/core';

/** @type {MedplumClient | null} */
let client = null;

export function getMedplum() {
  return client;
}

export function isMedplumEnabled() {
  return client !== null;
}

/**
 * @returns {Promise<MedplumClient | null>}
 */
export async function initMedplum() {
  const id = process.env.MEDPLUM_CLIENT_ID;
  const secret = process.env.MEDPLUM_CLIENT_SECRET;
  const baseUrl = process.env.MEDPLUM_BASE_URL || 'https://api.medplum.com';

  if (!id || !secret) {
    console.log('[medplum] Offline demo mode — set MEDPLUM_CLIENT_ID + MEDPLUM_CLIENT_SECRET for api.medplum.com FHIR');
    return null;
  }

  const medplum = new MedplumClient({ baseUrl });
  await medplum.startClientLogin(id, secret);
  client = medplum;
  console.log('[medplum] Client credentials login OK →', baseUrl);
  return medplum;
}
