// Firefox built-in data consent (Firefox 140+) for the LandCat account link.
//
// The extension works without an account, so nothing is *required* at install
// (`required: ["none"]`). Pairing is the moment data starts leaving the browser —
// the account it links to, run summaries naming the site, sync and device
// metadata — so the categories that covers are declared *optional* in the
// manifest and requested when the user chooses "Hubungkan". The user can revoke
// them later in about:addons; `callApi` checks before every request, so a revoked
// consent stops all traffic to LandCat rather than some of it.
//
// Chromium has no such API (the Chrome Web Store discloses this in the listing),
// so outside Firefox both functions answer yes.

import {isFirefoxBuild} from '../config'

export const LANDCAT_DATA_COLLECTION = ['personallyIdentifyingInfo', 'browsingActivity', 'technicalAndInteraction'] as const

type DataPermissions = {data_collection: string[]}
export type PermissionsApi = {
  request: (p: DataPermissions) => Promise<boolean>
  contains: (p: DataPermissions) => Promise<boolean>
}

function firefoxPermissions(): PermissionsApi | null {
  if (!isFirefoxBuild()) return null
  const api = (globalThis as {browser?: {permissions?: Partial<PermissionsApi>}}).browser?.permissions
  return api?.request && api.contains ? (api as PermissionsApi) : null
}

const wanted = (): DataPermissions => ({data_collection: [...LANDCAT_DATA_COLLECTION]})

/**
 * Ask for the data-collection consent. Call it first in a click handler, before any
 * other `await`, or Firefox rejects the request for lack of a user gesture.
 * Resolves `false` only when the user declines.
 */
export async function requestLandcatConsent(api: PermissionsApi | null = firefoxPermissions()): Promise<boolean> {
  if (!api) return true
  try {
    return await api.request(wanted())
  } catch {
    // A Firefox without built-in consent has nothing to ask; do not block pairing on it.
    return true
  }
}

/** Whether the link may talk to LandCat right now. */
export async function hasLandcatConsent(api: PermissionsApi | null = firefoxPermissions()): Promise<boolean> {
  if (!api) return true
  try {
    return await api.contains(wanted())
  } catch {
    return true
  }
}
