// Library sync: verify `GET library`, then make the installed scripts match it.
//
// There is no review step (3.6.0). Once the library passes the signature and
// SHA-256 checks, `applyLibrary` installs every new assigned script and
// replaces every installed one whose version or code changed. A new script
// installs with auto-run off; an update keeps the script's local settings.
// A script the admin assigned that left the library is "Tidak lagi ditugaskan"
// and is never deleted by sync; one the user installed themselves from LandCat
// web (`delivery: 'self'` in the previous library) is deleted when it leaves
// (`selfRemoved`), since removing it on the web is how the user uninstalls it. An entry that cannot be installed stays "available" and
// the sync is reported failed (`INSTALL_FAILED`).

import {sha256Hex} from '../hash'
import {entryProblems, installCandidate, type ImportCandidate} from '../import-scripts'
import type {Script} from '../types'
import {API_PREFIX} from './api'
import {checkLibrarySignature, type SigningKey} from './signature'
import type {LibraryScript, LibrarySnapshot} from './store'

export const LIBRARY_LIMITS = {maxScripts: 100} as const

/** Source URL recorded on scripts installed from a paired account. */
export function libraryUrl(origin: string): string {
  return new URL(API_PREFIX + 'library', origin).href
}

/** A script installed from the library of the account paired at `origin`. */
export function isManagedScript(s: Script, origin?: string | null): boolean {
  if (s.source.kind !== 'remote' || s.source.trust !== 'paired' || !s.source.remoteId) return false
  if (!origin) return true
  try {
    return new URL(s.source.url).origin === origin
  } catch {
    return false
  }
}

/**
 * Sorted `id.version` pairs joined by `,` — the same key the server computes
 * for what an account should hold. Plain string sort, like the server.
 */
export function revisionKey(items: ReadonlyArray<{id: string | number; version: string | number}>): string {
  return items
    .map((i) => `${i.id}.${i.version}`)
    .sort()
    .join(',')
}

/** What this device actually holds: installed (therefore approved) managed scripts. */
export function heldRevision(installed: Script[], origin: string): string {
  return revisionKey(
    installed
      .filter((s) => isManagedScript(s, origin))
      .map((s) => ({id: (s.source as {remoteId: string}).remoteId, version: (s.source as {version?: string}).version ?? '0'}))
  )
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '')

export type LibraryTrust = {keys: readonly SigningKey[]; required: boolean}

/**
 * Parse the library response, check its signature against the pinned keys,
 * then check every script's code against its SHA-256. A bad or missing
 * (when required) signature refuses the whole library with a
 * `LibrarySignatureError`; hash mismatches are returned separately and never
 * offered.
 */
export async function verifyLibrary(raw: unknown, origin: string, trust: LibraryTrust, now = Date.now()): Promise<LibrarySnapshot> {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as {scripts?: unknown}).scripts)) throw new Error('INVALID_RESPONSE')
  const body = raw as {publisher?: unknown; revision?: unknown; minVersion?: unknown; scripts: unknown[]; signature?: unknown}
  // Over the array as received, before anything below trims or coerces it.
  const signed = await checkLibrarySignature(body, trust)
  const publisher = str(body.publisher, 120) || 'LandCat'
  const scripts: LibraryScript[] = []
  const rejected: LibrarySnapshot['rejected'] = []
  for (const item of body.scripts.slice(0, LIBRARY_LIMITS.maxScripts)) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const id = str(r.id, 64)
    const code = typeof r.code === 'string' ? r.code : ''
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) continue
    const entry: LibraryScript = {
      id,
      name: str(r.name, 120).trim() || `Skrip ${id}`,
      description: str(r.description, 1000),
      urlPattern: str(r.urlPattern, 500).trim(),
      code,
      version: str(r.version, 32) || '0',
      sha256: str(r.sha256, 64).toLowerCase(),
      publisher: str(r.publisher, 120) || publisher,
      updatedAt: str(r.updatedAt, 64),
      delivery: r.delivery === 'self' ? 'self' : 'assigned'
    }
    if ((await sha256Hex(code)) !== entry.sha256) {
      rejected.push({id, name: entry.name, code: 'HASH_MISMATCH'})
      continue
    }
    scripts.push(entry)
  }
  return {
    origin,
    fetchedAt: now,
    publisher,
    revision: str(body.revision, 4000),
    minVersion: str(body.minVersion, 32) || null,
    signed,
    scripts,
    rejected
  }
}

export type OfferStatus = 'new' | 'update' | 'current'

export type Offer = {entry: LibraryScript; status: OfferStatus; existing: Script | null}

export type LibraryDiff = {
  offers: Offer[]
  /** Installed managed scripts that are no longer in the library. */
  withdrawn: Script[]
  newCount: number
  updateCount: number
}

/**
 * Compare a verified library with the installed scripts. Matching is by
 * server id (+ version and content hash), never by name. Scripts whose hash
 * did not verify are neither offered nor reported as withdrawn.
 */
export function diffLibrary(snapshot: LibrarySnapshot, installed: Script[]): LibraryDiff {
  const managed = installed.filter((s) => isManagedScript(s, snapshot.origin))
  const byId = new Map<string, Script>()
  for (const s of managed) if (s.source.kind === 'remote' && s.source.remoteId && !byId.has(s.source.remoteId)) byId.set(s.source.remoteId, s)
  const offers: Offer[] = snapshot.scripts.map((entry) => {
    const existing = byId.get(entry.id) ?? null
    if (!existing) return {entry, status: 'new' as const, existing}
    const version = existing.source.kind === 'remote' ? existing.source.version : undefined
    const same = version === entry.version && existing.contentHash === entry.sha256
    return {entry, status: same ? ('current' as const) : ('update' as const), existing}
  })
  const present = new Set([...snapshot.scripts.map((s) => s.id), ...snapshot.rejected.map((r) => r.id)])
  const withdrawn = managed.filter((s) => s.source.kind === 'remote' && !present.has(s.source.remoteId!))
  return {
    offers,
    withdrawn,
    newCount: offers.filter((o) => o.status === 'new').length,
    updateCount: offers.filter((o) => o.status === 'update').length
  }
}

/** An offer as an import candidate, the shape `installCandidate` writes. */
export function offerToCandidate(offer: Offer, origin: string): ImportCandidate {
  const e = offer.entry
  const entry = {
    remoteId: e.id,
    name: e.name,
    description: e.description,
    urlPattern: e.urlPattern,
    code: e.code,
    publisher: e.publisher,
    version: e.version,
    updatedAt: e.updatedAt
  }
  return {
    entry,
    sourceUrl: libraryUrl(origin),
    trust: 'paired',
    contentHash: e.sha256,
    sizeBytes: new TextEncoder().encode(e.code).length,
    status: offer.status === 'new' ? 'new' : offer.status === 'update' ? 'update' : 'identical',
    existing: offer.existing,
    problems: entryProblems(entry)
  }
}

export type ApplyResult = {installed: number; updated: number; failed: Array<{id: string; name: string}>}

/**
 * Install every new offer and apply every update from a verified snapshot.
 * Never throws: an entry that cannot be written is returned in `failed` and
 * the rest still apply. Only called with a snapshot `verifyLibrary` produced.
 */
export async function applyLibrary(snapshot: LibrarySnapshot, installed: Script[]): Promise<ApplyResult> {
  const result: ApplyResult = {installed: 0, updated: 0, failed: []}
  for (const offer of diffLibrary(snapshot, installed).offers) {
    if (offer.status === 'current') continue
    try {
      await installCandidate(offerToCandidate(offer, snapshot.origin), offer.status === 'update' ? 'update' : 'install')
      if (offer.status === 'update') result.updated++
      else result.installed++
    } catch {
      result.failed.push({id: offer.entry.id, name: offer.entry.name})
    }
  }
  return result
}

/**
 * Installed scripts to delete after a verified sync: those that left the library and
 * that the previous library delivered as `self` (installed by the user from LandCat
 * web). Anything the admin assigned, anything from an earlier pairing's server, and
 * anything with no previous library to compare against, is kept.
 */
export function selfRemoved(previous: LibrarySnapshot | null, next: LibrarySnapshot, installed: Script[]): Script[] {
  if (!previous || previous.origin !== next.origin) return []
  const wasSelf = new Set(previous.scripts.filter((s) => s.delivery === 'self').map((s) => s.id))
  return diffLibrary(next, installed).withdrawn.filter((s) => s.source.kind === 'remote' && wasSelf.has(s.source.remoteId!))
}
