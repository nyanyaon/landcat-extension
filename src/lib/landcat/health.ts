// Explicit states for the LandCat account link and for each assigned script,
// derived from what is stored (link, pairing, library snapshot, installed
// scripts). Pure: the UI maps each state to an icon and an action handler.
//
// Copy is Indonesian, matching the LandCat web app's vocabulary.

import type {PublicPairing} from '../messages'
import type {Script} from '../types'
import type {LinkState, LibrarySnapshot} from './store'
import {isManagedScript, type LibraryDiff, type Offer} from './sync'

export type LinkHealthKind =
  | 'not-connected'
  | 'pairing'
  | 'pairing-failed'
  | 'never-synced'
  | 'synced'
  | 'review'
  | 'failed'
  | 'outdated'
  | 'revoked'

/** What the one next action does; the UI binds the handler. */
export type LinkIntent = 'open' | 'sync' | 'review' | 'update'

export type LinkHealth = {
  kind: LinkHealthKind
  /** Short status word for the badge (never colour alone). */
  label: string
  tone: 'ok' | 'err' | 'accent' | 'neutral'
  /** One precise next action for every non-healthy state. */
  action: {label: string; intent: LinkIntent} | null
  /** Plain consequence, one sentence. */
  detail: string
}

/** Sync failures that mean "LandCat could not be reached" rather than a refusal. */
export const OFFLINE_CODES: ReadonlySet<string> = new Set(['NETWORK', 'TIMEOUT'])

export function isOfflineCode(code: string | null | undefined): boolean {
  return !!code && (OFFLINE_CODES.has(code) || /^HTTP_5\d\d$/.test(code))
}

const INSTALLED_KEEP_RUNNING = 'Skrip yang sudah terpasang tetap bisa dijalankan.'

/**
 * The account link as one state. Order matters: a pairing in progress wins
 * over a stored link (it is what the person is doing now), and a refusal by
 * the server wins over pending reviews.
 */
export function linkHealth(link: LinkState | null, diff: LibraryDiff | null, pairing: PublicPairing | null = null): LinkHealth {
  if (pairing && pairing.phase === 'failed')
    return {kind: 'pairing-failed', label: 'Belum terhubung', tone: 'err', action: {label: 'Lihat', intent: 'open'}, detail: 'Pemasangan terakhir tidak berhasil.'}
  if (pairing)
    return {
      kind: 'pairing',
      label: pairing.phase === 'waiting' ? 'Menunggu izin' : 'Menghubungkan',
      tone: 'accent',
      action: pairing.phase === 'confirm' ? {label: 'Lanjutkan', intent: 'open'} : null,
      detail: pairing.phase === 'waiting' ? 'Menunggu Anda memilih Izinkan di halaman LandCat.' : 'Pemasangan sedang berlangsung.'
    }
  if (!link)
    return {
      kind: 'not-connected',
      label: 'Belum terhubung',
      tone: 'neutral',
      action: {label: 'Hubungkan', intent: 'open'},
      detail: 'Skrip yang ditugaskan Kantah belum diterima di browser ini.'
    }
  if (link.status === 'revoked')
    return {
      kind: 'revoked',
      label: 'Akses dicabut',
      tone: 'err',
      action: {label: 'Hubungkan ulang', intent: 'open'},
      detail: `Sinkron berhenti. ${INSTALLED_KEEP_RUNNING}`
    }
  if (link.sync.status === 'outdated')
    return {
      kind: 'outdated',
      label: 'Versi usang',
      tone: 'err',
      action: {label: 'Perbarui extension', intent: 'update'},
      detail: `Sinkron berhenti sampai extension diperbarui. ${INSTALLED_KEEP_RUNNING}`
    }
  if (link.sync.status === 'failed')
    return {
      kind: 'failed',
      label: 'Sinkron gagal',
      tone: 'err',
      action: {label: 'Coba sinkronkan lagi', intent: 'sync'},
      detail: `${isOfflineCode(link.sync.errorCode) ? 'LandCat tidak bisa dihubungi.' : 'Daftar skrip tersedia tidak bisa diperbarui.'} ${INSTALLED_KEEP_RUNNING}`
    }
  if (link.sync.status === 'never')
    return {
      kind: 'never-synced',
      label: 'Belum sinkron',
      tone: 'neutral',
      action: {label: 'Sinkronkan sekarang', intent: 'sync'},
      detail: 'Daftar skrip tersedia belum diambil dari LandCat.'
    }
  const pending = diff ? diff.newCount + diff.updateCount : 0
  if (pending > 0)
    return {
      kind: 'review',
      label: 'Perlu ditinjau',
      tone: 'accent',
      action: {label: diff && diff.updateCount > 0 ? 'Tinjau pembaruan' : 'Tinjau skrip', intent: 'review'},
      detail: reviewSummary(diff!)
    }
  return {kind: 'synced', label: 'Tersinkron', tone: 'ok', action: null, detail: 'Skrip tersedia sama dengan yang ditugaskan di LandCat.'}
}

/** "2 skrip baru · 1 pembaruan menunggu tinjauan." */
export function reviewSummary(diff: Pick<LibraryDiff, 'newCount' | 'updateCount'>): string {
  const parts = [diff.newCount ? `${diff.newCount} skrip baru` : '', diff.updateCount ? `${diff.updateCount} pembaruan` : ''].filter(Boolean)
  return `${parts.join(' · ')} menunggu tinjauan. Tidak ada yang dipasang atau diganti sebelum Anda menyetujuinya.`
}

// ── Assigned-script lifecycle ──────────────────────────────────────────────

/**
 * - `available`: assigned on LandCat, not installed here yet.
 * - `installed`: installed and identical to the assigned version.
 * - `update`: installed; a different version is assigned (installed keeps running).
 * - `withdrawn`: installed from the account, no longer assigned.
 * - `legacy`: not from the paired account (installed before 3.5.0, or from an earlier pairing's server).
 */
export type Assignment = 'available' | 'installed' | 'update' | 'withdrawn' | 'legacy'

export type AssignedItem =
  | {kind: 'available'; offer: Offer}
  | {kind: 'installed' | 'update' | 'withdrawn'; script: Script; offer: Offer | null}

/** Lifecycle of one installed script against the current diff. */
export function assignmentOf(script: Script, diff: LibraryDiff | null, origin?: string | null): Exclude<Assignment, 'available'> {
  if (!isManagedScript(script)) return 'legacy'
  if (!diff) return origin && !isManagedScript(script, origin) ? 'legacy' : 'installed'
  if (diff.withdrawn.some((w) => w.id === script.id)) return 'withdrawn'
  const offer = diff.offers.find((o) => o.existing?.id === script.id)
  if (offer?.status === 'update') return 'update'
  return 'installed'
}

/**
 * Split the library into what the account assigned (installed or not) and
 * what is legacy (not from this account). Managed scripts from another origin (an
 * earlier pairing) count as legacy: they no longer have a source to sync from.
 */
export function splitLibrary(scripts: Script[], link: LinkState | null, diff: LibraryDiff | null): {assigned: AssignedItem[]; legacy: Script[]} {
  const origin = link?.origin ?? null
  const assigned: AssignedItem[] = []
  const legacy: Script[] = []
  for (const s of scripts) {
    if (!origin || !isManagedScript(s, origin)) {
      legacy.push(s)
      continue
    }
    const kind = assignmentOf(s, diff, origin)
    const offer = diff?.offers.find((o) => o.existing?.id === s.id) ?? null
    assigned.push({kind: kind === 'legacy' ? 'installed' : kind, script: s, offer})
  }
  for (const o of diff?.offers ?? []) if (o.status === 'new') assigned.push({kind: 'available', offer: o})
  return {assigned, legacy}
}

/** Why the assigned list is empty, so the empty state can say which it is. */
export type AssignedEmpty = 'never-synced' | 'offline' | 'failed' | 'none-assigned'

export function assignedEmptyReason(link: LinkState, snapshot: LibrarySnapshot | null): AssignedEmpty {
  if (link.sync.status === 'failed' || link.sync.status === 'outdated') return isOfflineCode(link.sync.errorCode) ? 'offline' : 'failed'
  if (link.sync.status === 'never' || !snapshot) return 'never-synced'
  return 'none-assigned'
}
