// Connection health of the LandCat account link, wherever the side panel
// shows it: the header status line, the notice above the library, and the
// badge on the account screen. One state model (`linkHealth`), one next
// action per non-healthy state.

import React, {useCallback, useState} from 'react'
import {ArchiveRestore, CheckCircle2, Clock, Link2, Link2Off, Loader2, RefreshCw, ShieldOff, TriangleAlert, Unplug} from 'lucide-react'
import {readBuildConfig} from '../../lib/config'
import {linkHealth, type LinkHealth, type LinkHealthKind} from '../../lib/landcat/health'
import {requestLandcatConsent} from '../../lib/landcat/consent'
import {offerToCandidate, type LibraryDiff} from '../../lib/landcat/sync'
import type {LinkState} from '../../lib/landcat/store'
import {send} from '../../lib/messages'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {useLibraryDiff, usePairing} from '../../ui/hooks'
import {Notice} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {useNav} from '../nav'

export const LANDCAT_ORIGINS = readBuildConfig().landcatOrigins

export const HEALTH_ICON: Record<LinkHealthKind, typeof Clock> = {
  'not-connected': Unplug,
  pairing: Link2,
  'pairing-failed': Link2Off,
  'never-synced': Clock,
  synced: CheckCircle2,
  review: ArchiveRestore,
  failed: TriangleAlert,
  outdated: TriangleAlert,
  revoked: ShieldOff
}

export function hostOf(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return origin
  }
}

/** The link's state plus everything needed to act on it. */
export function useLinkHealth() {
  const pairing = usePairing()
  const {link, snapshot, diff} = useLibraryDiff()
  const health = linkHealth(link, diff, pairing)
  return {health, link, snapshot, diff, pairing}
}

type UpdateCheck = 'available' | 'none' | 'unsupported'

/** Ask the browser's extension store for a newer LandCat. Real check only; nothing is simulated. */
function requestUpdateCheck(): Promise<UpdateCheck> {
  const rt = chrome.runtime as typeof chrome.runtime & {requestUpdateCheck?: (cb: (status: string) => void) => void}
  if (typeof rt.requestUpdateCheck !== 'function') return Promise.resolve('unsupported')
  return new Promise((resolve) => {
    try {
      rt.requestUpdateCheck((status) => {
        if (chrome.runtime.lastError) return resolve('unsupported')
        resolve(status === 'update_available' ? 'available' : status === 'no_update' ? 'none' : 'unsupported')
      })
    } catch {
      resolve('unsupported')
    }
  })
}

const UPDATE_MESSAGE: Record<UpdateCheck, string> = {
  available: 'Versi baru ditemukan dan sedang diunduh. Browser memasangnya saat LandCat tidak dipakai atau setelah browser dibuka ulang.',
  none: 'Toko extension belum punya versi yang lebih baru. Hubungi admin Kantah.',
  unsupported: 'Perbarui LandCat dari halaman pengelola extension di browser ini (menu Extension), lalu buka lagi panel ini.'
}

/** Handlers for every `LinkIntent`. `busy` is true while a sync or update check is in flight. */
export function useLinkActions(link: LinkState | null, diff: LibraryDiff | null) {
  const nav = useNav()
  const toast = useToast()
  const [busy, setBusy] = useState<null | 'sync' | 'update'>(null)
  const [updateResult, setUpdateResult] = useState<UpdateCheck | null>(null)

  const sync = useCallback(async () => {
    // A consent revoked in about:addons is asked for again here, on a user gesture.
    if (!(await requestLandcatConsent())) {
      toast('err', 'Firefox belum mengizinkan extension mengirim data ke LandCat. Izinkan saat ditanya, lalu coba lagi.')
      return
    }
    setBusy('sync')
    try {
      // Resolves after the sync attempt is recorded on the link (or after one already running finishes).
      await send({type: 'landcat:sync'})
    } catch {
      toast('err', 'Sinkron tidak bisa dimulai. Tutup dan buka lagi panel ini, lalu coba lagi.')
    } finally {
      setBusy(null)
    }
  }, [toast])

  const review = useCallback(() => {
    if (!link || !diff) return
    const pending = diff.offers.filter((o) => o.status !== 'current')
    nav.go({kind: 'review', candidates: pending.map((o) => offerToCandidate(o, link.origin)), origin: `Akun LandCat · ${hostOf(link.origin)}`})
  }, [link, diff, nav])

  const update = useCallback(async () => {
    setBusy('update')
    try {
      setUpdateResult(await requestUpdateCheck())
    } finally {
      setBusy(null)
    }
  }, [])

  const open = useCallback(() => {
    if (nav.route.kind !== 'landcat') nav.go({kind: 'landcat'})
  }, [nav])

  const run = useCallback(
    (h: LinkHealth) => {
      switch (h.action?.intent) {
        case 'sync':
          return void sync()
        case 'review':
          return review()
        case 'update':
          return void update()
        case 'open':
          return open()
      }
    },
    [sync, review, update, open]
  )

  return {busy, sync, review, update, open, run, updateMessage: updateResult ? UPDATE_MESSAGE[updateResult] : null}
}

/** Status word with icon; never colour alone. */
export function LinkHealthBadge({health}: {health: LinkHealth}) {
  return (
    <Badge tone={health.tone} icon={HEALTH_ICON[health.kind]}>
      {health.label}
    </Badge>
  )
}

/**
 * Header chip: the link state in one glance, and the way into Akun LandCat.
 * Not connected, it is the action itself ("Hubungkan"); otherwise a status
 * word with its icon. Every non-healthy state's next action waits on the
 * account screen and in the notice above the library.
 */
export function LinkStatusChip() {
  const nav = useNav()
  const {health} = useLinkHealth()
  if (LANDCAT_ORIGINS.length === 0) return null
  const notConnected = health.kind === 'not-connected'
  const Icon = notConnected ? Link2 : HEALTH_ICON[health.kind]
  const tone = health.tone === 'err' ? 'text-err' : health.tone === 'ok' ? 'text-ok' : health.tone === 'accent' ? 'text-accent' : 'text-muted'
  return (
    <button
      type="button"
      onClick={() => nav.go({kind: 'landcat'})}
      title={notConnected ? health.detail : `Akun LandCat: ${health.label}. ${health.detail}`}
      className={`inline-flex h-8 max-w-[148px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors hover:bg-surface-3/70 ${
        notConnected ? 'text-muted hover:text-fg' : 'text-fg'
      }`}
    >
      <Icon className={`size-3.5 shrink-0 ${notConnected ? '' : tone}`} aria-hidden="true" />
      {notConnected ? (
        'Hubungkan'
      ) : (
        <>
          <span className="sr-only">Akun LandCat: </span>
          <span className="truncate">{health.label}</span>
        </>
      )}
    </button>
  )
}

/**
 * One notice above the library for a link that needs something: review,
 * a failed sync, an outdated extension, a revoked device or a failed
 * pairing. Healthy and not-connected links stay quiet.
 */
export function LinkAttention() {
  const {health, link, diff} = useLinkHealth()
  const actions = useLinkActions(link, diff)
  if (LANDCAT_ORIGINS.length === 0) return null
  if (health.kind === 'synced' || health.kind === 'not-connected' || health.kind === 'never-synced' || health.kind === 'pairing') return null

  const tone = health.kind === 'review' ? 'info' : 'err'
  const title =
    health.kind === 'review'
      ? `${(diff?.newCount ?? 0) + (diff?.updateCount ?? 0)} skrip dari LandCat menunggu tinjauan`
      : health.kind === 'failed'
        ? 'Sinkron gagal'
        : health.kind === 'outdated'
          ? 'Versi extension usang'
          : health.kind === 'revoked'
            ? 'Akses perangkat ini dicabut'
            : 'Belum terhubung ke LandCat'
  const pending = actions.busy !== null
  return (
    <Notice
      tone={tone}
      title={title}
      role={tone === 'err' ? 'status' : undefined}
      action={
        health.action && (
          <Button size="sm" variant={health.kind === 'review' ? 'primary' : 'secondary'} disabled={pending} onClick={() => actions.run(health)}>
            {pending ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : health.action.intent === 'sync' ? <RefreshCw aria-hidden="true" /> : null}
            {actions.busy === 'sync' ? 'Menyinkronkan…' : actions.busy === 'update' ? 'Memeriksa…' : health.action.label}
          </Button>
        )
      }
    >
      {health.detail}
      {actions.updateMessage && (
        <span role="status" className="mt-1 block font-medium text-fg">
          {actions.updateMessage}
        </span>
      )}
    </Notice>
  )
}
