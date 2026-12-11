// Persisted state of the LandCat account link.
//
// Tokens and the link live in `chrome.storage.local` (never `sync`). The
// in-progress pairing — including the PKCE verifier — lives in
// `chrome.storage.session`, which is kept in memory only and is not readable
// by content scripts; when the browser has no session storage it falls back
// to memory in this context.
//
// Only the background worker writes these keys.

export const LINK_KEY = 'landcat_link'
export const LINK_LIBRARY_KEY = 'landcat_link_library'
export const LINK_RUN_QUEUE_KEY = 'landcat_link_run_queue'
export const PAIRING_KEY = 'landcat_link_pairing'

export type SyncStatus = 'never' | 'ok' | 'failed' | 'outdated'

export type LinkState = {
  origin: string
  deviceId: string | null
  accountEmail: string | null
  accessToken: string | null
  /** Epoch ms. */
  accessExpiresAt: number
  refreshToken: string | null
  /** `connected` while tokens are held; `revoked` after the server cut the device off. */
  status: 'connected' | 'revoked'
  /** The account's per-device switch on the web (`device.shareRuns` from `GET me`). */
  serverShareRuns: boolean
  pairedAt: number
  sync: {
    status: SyncStatus
    errorCode: string | null
    lastAttemptAt: number | null
    lastSuccessAt: number | null
    /** Minimum version the server asked for (on `426 EXTENSION_OUTDATED`, or from the library). */
    minVersion: string | null
    /** Version that was refused as outdated; syncing pauses until the extension changes version. */
    outdatedVersion: string | null
  }
}

/** One script from `GET library`, after its SHA-256 has been checked. */
export type LibraryScript = {
  id: string
  name: string
  description: string
  urlPattern: string
  code: string
  version: string
  sha256: string
  publisher: string
  updatedAt: string
  /**
   * How the account receives it (LandCat web 2026-12): `self` when the user installed it
   * from LandCat web, `assigned` otherwise. A `self` script that leaves the library is
   * deleted by sync; an `assigned` one never is. Missing (older servers) = `assigned`.
   */
  delivery: 'assigned' | 'self'
}

export type LibrarySnapshot = {
  origin: string
  fetchedAt: number
  publisher: string
  /** The server's revision key (what the account should hold). */
  revision: string
  minVersion: string | null
  /** The library's signature verified against a key pinned in this build. */
  signed: boolean
  scripts: LibraryScript[]
  /** Scripts refused because their code did not match the stated SHA-256. */
  rejected: Array<{id: string; name: string; code: string}>
}

export type PairingPhase = 'confirm' | 'claiming' | 'waiting' | 'failed'

export type PairingState = {
  origin: string
  code: string
  /** Set when the web page relayed the pairing; `null` when the user typed the code. */
  pairingId: string | null
  via: 'web' | 'manual'
  phase: PairingPhase
  errorCode: string | null
  startedAt: number
  /** Set once the claim succeeded; polling stops after PAIRING_TTL_MS from here. */
  claimedAt: number | null
  /** PKCE verifier; only between "Hubungkan" and the token exchange. */
  codeVerifier: string | null
}

export type QueuedRun = {
  scriptId: number
  scriptName: string
  scriptVersion: number | null
  outcome: 'success' | 'failure' | 'cancelled' | 'timeout' | 'blocked' | 'skipped'
  errorCode?: string
  hostname: string
  dryRun: boolean
  startedAt: string
  durationMs: number
}

export function emptySync(): LinkState['sync'] {
  return {status: 'never', errorCode: null, lastAttemptAt: null, lastSuccessAt: null, minVersion: null, outdatedVersion: null}
}

export function normalizeLink(raw: unknown): LinkState | null {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Partial<LinkState>
  if (typeof v.origin !== 'string' || !v.origin) return null
  const sync = (v.sync && typeof v.sync === 'object' ? v.sync : {}) as Partial<LinkState['sync']>
  const str = (x: unknown) => (typeof x === 'string' && x ? x : null)
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  return {
    origin: v.origin,
    deviceId: str(v.deviceId),
    accountEmail: str(v.accountEmail),
    accessToken: str(v.accessToken),
    accessExpiresAt: num(v.accessExpiresAt) ?? 0,
    refreshToken: str(v.refreshToken),
    status: v.status === 'revoked' ? 'revoked' : 'connected',
    serverShareRuns: v.serverShareRuns !== false,
    pairedAt: num(v.pairedAt) ?? Date.now(),
    sync: {
      status: sync.status === 'ok' || sync.status === 'failed' || sync.status === 'outdated' ? sync.status : 'never',
      errorCode: str(sync.errorCode),
      lastAttemptAt: num(sync.lastAttemptAt),
      lastSuccessAt: num(sync.lastSuccessAt),
      minVersion: str(sync.minVersion),
      outdatedVersion: str(sync.outdatedVersion)
    }
  }
}

export async function readLink(): Promise<LinkState | null> {
  const r = await chrome.storage.local.get(LINK_KEY)
  return normalizeLink(r[LINK_KEY])
}

export async function writeLink(link: LinkState | null): Promise<void> {
  if (link) await chrome.storage.local.set({[LINK_KEY]: link})
  else await chrome.storage.local.remove(LINK_KEY)
}

export async function readLibrary(): Promise<LibrarySnapshot | null> {
  const r = await chrome.storage.local.get(LINK_LIBRARY_KEY)
  const v = r[LINK_LIBRARY_KEY] as LibrarySnapshot | undefined
  if (!v || typeof v !== 'object' || !Array.isArray(v.scripts)) return null
  return {
    ...v,
    // Snapshots stored by 3.6.0 carry no `delivery`: they were all assigned.
    scripts: v.scripts.map((s) => ({...s, delivery: s.delivery === 'self' ? 'self' : 'assigned'})),
    rejected: Array.isArray(v.rejected) ? v.rejected : []
  }
}

// ── Session area (pairing in progress) ─────────────────────────────────────

let memorySession: Record<string, unknown> = {}

function sessionArea(): chrome.storage.StorageArea | null {
  const area = (chrome.storage as unknown as {session?: chrome.storage.StorageArea}).session
  return area ?? null
}

export async function readPairing(): Promise<PairingState | null> {
  const area = sessionArea()
  const v = area ? (await area.get(PAIRING_KEY))[PAIRING_KEY] : memorySession[PAIRING_KEY]
  return v && typeof v === 'object' ? (v as PairingState) : null
}

export async function writePairing(p: PairingState | null): Promise<void> {
  const area = sessionArea()
  if (area) {
    if (p) await area.set({[PAIRING_KEY]: p})
    else await area.remove(PAIRING_KEY)
    return
  }
  if (p) memorySession = {...memorySession, [PAIRING_KEY]: p}
  else {
    const rest = {...memorySession}
    delete rest[PAIRING_KEY]
    memorySession = rest
  }
}

/** The pairing as the UI may see it: without the verifier. */
export function publicPairing(p: PairingState | null): Omit<PairingState, 'codeVerifier'> | null {
  if (!p) return null
  const {codeVerifier: _v, ...rest} = p
  return rest
}
