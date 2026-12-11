// LandCat account link, owned by the background worker (ADR-0012).
//
//   pairing:   pair.begin (bridge) or typed code → user confirms → pair/claim
//              with a PKCE S256 challenge → poll pair/token until the user
//              allows the device on the web → tokens in storage.local
//   sync:      GET library → verify signature (pinned keys) → verify SHA-256 → snapshot
//              → install new / apply changed scripts (no review step, 3.6.0)
//              → delete scripts the user installed themselves that left (3.7.0)
//              → GET me → heartbeat → flush run summaries
//   triggers:  pairing, browser startup, a periodic alarm, `landcat.sync`
//              from the page, "Sinkron sekarang"
//
// Sync installs and updates scripts; it deletes only ones the user installed
// themselves from LandCat web, once they leave the library. An assigned script
// is never deleted.

import {readBuildConfig} from '../lib/config'
import {recordDiagnostic} from '../lib/diagnostics'
import {Mutex} from '../lib/mutex'
import {callApi, errorCodeOf, LinkApiError} from '../lib/landcat/api'
import {browserLabel, createPkcePair, normalizePairingCode, PAIRING_POLL_MS, PAIRING_TTL_MS} from '../lib/landcat/pairing'
import {RUN_QUEUE_MAX, runBatches, shouldShareRuns, summarizeRun} from '../lib/landcat/runs'
import {
  emptySync,
  LINK_LIBRARY_KEY,
  LINK_RUN_QUEUE_KEY,
  publicPairing,
  readLibrary,
  readLink,
  readPairing,
  writeLink,
  writePairing,
  type LinkState,
  type PairingState,
  type QueuedRun
} from '../lib/landcat/store'
import {createTokenManager, DeviceRevokedError} from '../lib/landcat/tokens'
import {LibrarySignatureError} from '../lib/landcat/signature'
import {applyLibrary, heldRevision, selfRemoved, verifyLibrary} from '../lib/landcat/sync'
import {getSettings} from '../lib/settings'
import {deleteScripts, getAllScripts, getScript} from '../lib/storage'
import type {RunRecord} from '../lib/types'

export const SYNC_ALARM = 'landcat-library-sync'
const SYNC_PERIOD_MIN = 45

const cfg = readBuildConfig()
export const landcatOrigins = cfg.landcatOrigins

function extensionVersion(): string {
  return chrome.runtime.getManifest().version
}

export function currentBrowser(): string {
  return browserLabel(typeof navigator !== 'undefined' ? navigator.userAgent : '')
}

const linkLock = new Mutex()
const syncLock = new Mutex()

/** Read-modify-write of the link, serialized. */
function updateLink(fn: (link: LinkState) => LinkState | null): Promise<LinkState | null> {
  return linkLock.run(async () => {
    const link = await readLink()
    if (!link) return null
    const next = fn(link)
    await writeLink(next)
    return next
  })
}

async function markRevoked(code: string) {
  await updateLink((l) => ({
    ...l,
    status: 'revoked',
    accessToken: null,
    refreshToken: null,
    accessExpiresAt: 0,
    sync: {...l.sync, errorCode: code}
  }))
  await chrome.storage.local.remove(LINK_RUN_QUEUE_KEY)
  void recordDiagnostic('landcat.revoked', {code})
}

const tokens = createTokenManager({
  load: readLink,
  // Token rotation writes through the same lock as every other link update.
  save: (next) => linkLock.run(() => writeLink(next)),
  onRevoked: markRevoked,
  extensionVersion: extensionVersion()
})

// ── Pairing ────────────────────────────────────────────────────────────────

/** Tell open extension pages; the verifier never leaves the background. */
async function setPairing(p: PairingState | null) {
  await writePairing(p)
  chrome.runtime.sendMessage({type: 'landcat:pairing-changed', pairing: publicPairing(p)}).catch(() => undefined)
}

export async function getPublicPairing() {
  return publicPairing(await readPairing())
}

function setAttentionBadge(on: boolean) {
  const action = (chrome.action ?? (chrome as unknown as {browserAction?: typeof chrome.action}).browserAction) as typeof chrome.action | undefined
  try {
    void action?.setBadgeText({text: on ? '1' : ''})
    if (on) void action?.setBadgeBackgroundColor({color: '#0e6f78'})
  } catch {
    /* best-effort */
  }
}

/** A pairing started on the LandCat page (bridge). Shown for confirmation; nothing is sent yet. */
export async function beginFromWeb(input: {pairingId: string; code: string; origin: string}) {
  if (!landcatOrigins.includes(input.origin)) throw new Error('Origin not allowed')
  await setPairing({
    origin: input.origin,
    code: input.code,
    pairingId: input.pairingId,
    via: 'web',
    phase: 'confirm',
    errorCode: null,
    startedAt: Date.now(),
    claimedAt: null,
    codeVerifier: null
  })
  setAttentionBadge(true)
}

/** The user typed a code in the extension (the page could not reach it). Claims right away. */
export async function beginManual(input: {code: string; origin: string}) {
  const code = normalizePairingCode(input.code)
  if (!code) throw new LinkApiError(400, 'INVALID_CODE', 'Kode tidak dikenali.')
  if (!landcatOrigins.includes(input.origin)) throw new Error('Origin not allowed')
  await setPairing({
    origin: input.origin,
    code,
    pairingId: null,
    via: 'manual',
    phase: 'confirm',
    errorCode: null,
    startedAt: Date.now(),
    claimedAt: null,
    codeVerifier: null
  })
  return confirmPairing()
}

export async function cancelPairing() {
  await setPairing(null)
  setAttentionBadge(false)
}

/** "Hubungkan": claim with a fresh PKCE pair, then wait for approval on the web. */
export async function confirmPairing() {
  const p = await readPairing()
  if (!p || (p.phase !== 'confirm' && p.phase !== 'failed')) return
  setAttentionBadge(false)
  const {codeVerifier, codeChallenge} = await createPkcePair()
  await setPairing({...p, phase: 'claiming', errorCode: null, codeVerifier})
  try {
    const res = await callApi<{pairingId?: unknown; status?: unknown}>(p.origin, 'pair/claim', {
      method: 'POST',
      body: {...(p.pairingId ? {pairingId: p.pairingId} : {}), code: p.code, codeChallenge, browser: currentBrowser(), extensionVersion: extensionVersion()}
    })
    if (typeof res.pairingId !== 'string') throw new LinkApiError(200, 'INVALID_RESPONSE', 'Jawaban klaim tidak lengkap.')
    await setPairing({...p, pairingId: res.pairingId, phase: 'waiting', errorCode: null, codeVerifier, claimedAt: Date.now()})
  } catch (err) {
    await setPairing({...p, phase: 'failed', errorCode: errorCodeOf(err), codeVerifier: null})
    return
  }
  void pollPairing()
}

let polling = false

/** Poll `pair/token` every ~2 s until paired, refused, or five minutes pass. */
export async function pollPairing() {
  if (polling) return
  polling = true
  try {
    for (;;) {
      const p = await readPairing()
      if (!p || p.phase !== 'waiting' || !p.pairingId || !p.codeVerifier) return
      if (Date.now() - (p.claimedAt ?? p.startedAt) > PAIRING_TTL_MS) {
        await setPairing({...p, phase: 'failed', errorCode: 'PAIRING_TIMEOUT', codeVerifier: null})
        return
      }
      let res: Record<string, unknown>
      try {
        res = await callApi<Record<string, unknown>>(p.origin, 'pair/token', {method: 'POST', body: {pairingId: p.pairingId, codeVerifier: p.codeVerifier}})
      } catch (err) {
        const code = errorCodeOf(err)
        // Transient failures keep waiting; the server's refusals end the pairing.
        if (code === 'NETWORK' || code === 'TIMEOUT' || /^HTTP_5\d\d$/.test(code)) {
          await sleep(PAIRING_POLL_MS * 2)
          continue
        }
        await setPairing({...p, phase: 'failed', errorCode: code, codeVerifier: null})
        return
      }
      if (res.status === 'paired' && typeof res.accessToken === 'string' && typeof res.refreshToken === 'string') {
        const expires = Date.parse(String(res.accessExpiresAt))
        await linkLock.run(() =>
          writeLink({
            origin: p.origin,
            deviceId: typeof res.deviceId === 'string' ? res.deviceId : null,
            accountEmail: null,
            accessToken: res.accessToken as string,
            accessExpiresAt: Number.isFinite(expires) ? expires : Date.now() + 15 * 60_000,
            refreshToken: res.refreshToken as string,
            status: 'connected',
            serverShareRuns: true,
            pairedAt: Date.now(),
            sync: emptySync()
          })
        )
        // A different account or server: the old snapshot and queue are not ours.
        await chrome.storage.local.remove([LINK_LIBRARY_KEY, LINK_RUN_QUEUE_KEY])
        await setPairing(null)
        void recordDiagnostic('landcat.paired', {via: p.via})
        void syncNow('paired')
        return
      }
      await sleep(PAIRING_POLL_MS)
    }
  } finally {
    polling = false
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

/** "Putuskan": forget tokens locally. Installed scripts stay. Server-side revoke is done on the web. */
export async function disconnect() {
  await linkLock.run(() => writeLink(null))
  await chrome.storage.local.remove([LINK_LIBRARY_KEY, LINK_RUN_QUEUE_KEY])
}

// ── Sync ───────────────────────────────────────────────────────────────────

async function refreshMe() {
  const me = await tokens.authed<{account?: {email?: unknown}; device?: {id?: unknown; shareRuns?: unknown}}>('me')
  await updateLink((l) => ({
    ...l,
    accountEmail: typeof me.account?.email === 'string' ? me.account.email.slice(0, 254) : l.accountEmail,
    deviceId: typeof me.device?.id === 'string' ? me.device.id : l.deviceId,
    serverShareRuns: me.device?.shareRuns !== false
  }))
}

async function heartbeat(status: 'ok' | 'failed', errorCode: string | null, origin: string) {
  const revision = heldRevision(await getAllScripts(), origin)
  await tokens.authed('heartbeat', {
    method: 'POST',
    body: {
      extensionVersion: extensionVersion(),
      browser: currentBrowser(),
      libraryRevision: revision,
      syncStatus: status,
      ...(errorCode ? {errorCode} : {})
    }
  })
}

function syncErrorCode(err: unknown): string {
  const code = errorCodeOf(err)
  return /^[A-Z][A-Z0-9_]{1,47}$/.test(code) ? code : 'UNKNOWN'
}

export type SyncReason = 'paired' | 'startup' | 'alarm' | 'web' | 'manual'

/** One sync attempt. Never throws; the outcome is recorded on the link. */
export function syncNow(reason: SyncReason): Promise<void> {
  return syncLock.run(async () => {
    const link = await readLink()
    if (!link || link.status !== 'connected') return
    // Refused as outdated: wait for a new extension version unless asked explicitly.
    if (link.sync.outdatedVersion === extensionVersion() && reason !== 'manual' && reason !== 'web') return

    const startedAt = Date.now()
    let status: 'ok' | 'failed' = 'ok'
    let errorCode: string | null = null
    let outdated = false
    let minVersion: string | null = link.sync.minVersion

    try {
      const raw = await tokens.authed<unknown>('library')
      // A refused signature throws before the snapshot is replaced: the last good
      // library and every installed script stay as they were.
      const snapshot = await verifyLibrary(raw, link.origin, {keys: cfg.landcatSigningKeys, required: cfg.requireLibrarySignature})
      minVersion = snapshot.minVersion
      // Apply before publishing the snapshot, so the side panel never shows a
      // just-synced script as "not installed" while it is being written.
      const previous = await readLibrary()
      const applied = await applyLibrary(snapshot, await getAllScripts())
      const removed = selfRemoved(previous, snapshot, await getAllScripts())
      if (removed.length > 0) await deleteScripts(removed.map((s) => s.id))
      await chrome.storage.local.set({[LINK_LIBRARY_KEY]: snapshot})
      void recordDiagnostic('landcat.apply', {installed: applied.installed, updated: applied.updated, removed: removed.length, failed: applied.failed.length})
      if (snapshot.rejected.length > 0) {
        status = 'failed'
        errorCode = 'HASH_MISMATCH'
      } else if (applied.failed.length > 0) {
        status = 'failed'
        errorCode = 'INSTALL_FAILED'
      }
      await refreshMe().catch((err) => {
        if (err instanceof DeviceRevokedError) throw err
      })
    } catch (err) {
      if (err instanceof DeviceRevokedError) return
      status = 'failed'
      errorCode =
        err instanceof LibrarySignatureError
          ? err.code
          : err instanceof Error && err.message === 'INVALID_RESPONSE'
            ? 'INVALID_RESPONSE'
            : syncErrorCode(err)
      if (err instanceof LinkApiError && err.code === 'EXTENSION_OUTDATED') {
        outdated = true
        const m = /Minimum\s+([\d.]+)/i.exec(err.message)
        if (m) minVersion = m[1]
      }
    }

    const after = await updateLink((l) => ({
      ...l,
      sync: {
        status: outdated ? 'outdated' : status,
        errorCode,
        lastAttemptAt: startedAt,
        lastSuccessAt: status === 'ok' ? Date.now() : l.sync.lastSuccessAt,
        minVersion,
        outdatedVersion: outdated ? extensionVersion() : null
      }
    }))
    void recordDiagnostic('landcat.sync', {reason, status, errorCode})
    if (!after || after.status !== 'connected') return

    try {
      await heartbeat(status, errorCode, after.origin)
    } catch (err) {
      if (!(err instanceof DeviceRevokedError)) void recordDiagnostic('landcat.heartbeat.error', {code: syncErrorCode(err)})
      return
    }
    await flushRuns()
  })
}

// ── Run summaries ──────────────────────────────────────────────────────────

const queueLock = new Mutex()
let flushTimer: ReturnType<typeof setTimeout> | null = null

/** Called for every saved run record; queues a summary for managed scripts. */
export async function onRunSaved(record: RunRecord) {
  if (record.status === 'running' || !record.scriptId) return
  const link = await readLink()
  if (!link || link.status !== 'connected') return
  const settings = await getSettings()
  if (!shouldShareRuns(link.serverShareRuns, settings.shareRunSummaries)) return
  const summary = summarizeRun(record, await getScript(record.scriptId), link.origin)
  if (!summary) return
  await queueLock.run(async () => {
    const r = await chrome.storage.local.get(LINK_RUN_QUEUE_KEY)
    const queue = Array.isArray(r[LINK_RUN_QUEUE_KEY]) ? (r[LINK_RUN_QUEUE_KEY] as QueuedRun[]) : []
    queue.push(summary)
    await chrome.storage.local.set({[LINK_RUN_QUEUE_KEY]: queue.slice(-RUN_QUEUE_MAX)})
  })
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushRuns()
  }, 5_000)
}

/** Send queued summaries in batches of ≤ 100. Drops the queue if sharing is off. */
export function flushRuns(): Promise<void> {
  return queueLock.run(async () => {
    const link = await readLink()
    const r = await chrome.storage.local.get(LINK_RUN_QUEUE_KEY)
    const queue = Array.isArray(r[LINK_RUN_QUEUE_KEY]) ? (r[LINK_RUN_QUEUE_KEY] as unknown[]) : []
    if (!queue.length) return
    const settings = await getSettings()
    if (!link || link.status !== 'connected' || !shouldShareRuns(link.serverShareRuns, settings.shareRunSummaries)) {
      await chrome.storage.local.remove(LINK_RUN_QUEUE_KEY)
      return
    }
    const batches = runBatches(queue)
    let sent = 0
    try {
      for (const runs of batches) {
        await tokens.authed('runs', {method: 'POST', body: {runs}})
        sent += runs.length
      }
    } catch (err) {
      void recordDiagnostic('landcat.runs.error', {code: syncErrorCode(err)})
    }
    const rest = batches.flat().slice(sent)
    if (rest.length) await chrome.storage.local.set({[LINK_RUN_QUEUE_KEY]: rest})
    else await chrome.storage.local.remove(LINK_RUN_QUEUE_KEY)
  })
}

// ── Lifecycle ──────────────────────────────────────────────────────────────

export function initLandcat(reason: 'startup' | 'load') {
  try {
    chrome.alarms?.create(SYNC_ALARM, {periodInMinutes: SYNC_PERIOD_MIN, delayInMinutes: 1})
  } catch {
    /* alarms unavailable */
  }
  // A pairing that was waiting when the worker stopped keeps waiting.
  void pollPairing()
  if (reason === 'startup') void syncNow('startup')
}

export async function bridgeStatus() {
  const link = await readLink()
  const paired = !!link && link.status === 'connected'
  return {
    version: extensionVersion(),
    browser: currentBrowser(),
    paired,
    // A revoked device still reports its id, so the page can say "diputus".
    deviceId: link?.deviceId ?? null
  }
}
