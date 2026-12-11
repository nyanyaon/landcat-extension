import React from 'react'
import {Ban, Check, Link2, CircleSlash, Clock, FlaskConical, History, Loader2, PenLine, ShieldAlert, ShieldCheck, ShieldQuestion, SkipForward, X} from 'lucide-react'
import type {Safety} from '../lib/safety'
import type {RunStatus, SourceTrust} from '../lib/types'

type Tone = 'neutral' | 'accent' | 'ok' | 'change' | 'err' | 'warn'

const TONES: Record<Tone, string> = {
  neutral: 'border-border bg-surface-2 text-muted',
  accent: 'border-accent-border bg-accent-soft text-accent',
  ok: 'border-ok-border bg-ok-soft text-ok',
  change: 'border-change-border bg-change-soft text-change',
  warn: 'border-err-border bg-err-soft text-err',
  err: 'border-err-border bg-err-soft text-err'
}

/** Small factual label. Always text, never colour alone. */
export function Badge({tone = 'neutral', icon: Icon, children, title}: {tone?: Tone; icon?: typeof Clock; children: React.ReactNode; title?: string}) {
  return (
    <span title={title} className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px] leading-none font-medium ${TONES[tone]}`}>
      {Icon && <Icon className="size-3" aria-hidden="true" />}
      {children}
    </span>
  )
}

/**
 * The consequence tag. A notched hang-tag with an eyelet: Read-only (quiet,
 * neutral-green) or Makes changes (amber — the only use of amber in the UI).
 */
export function SafetyTag({safety, size = 'md'}: {safety: Safety; size?: 'sm' | 'md'}) {
  const changes = safety === 'changes'
  const Icon = changes ? PenLine : ShieldCheck
  return (
    <span
      className={`lc-tag relative inline-flex shrink-0 items-center gap-1 border font-semibold leading-none ${
        size === 'sm' ? 'h-5 pr-1.5 pl-[15px] text-[10.5px]' : 'h-[22px] pr-2 pl-4 text-[11px]'
      } ${changes ? 'border-change-border bg-change-soft text-change' : 'border-ok-border bg-ok-soft text-ok'}`}
      title={changes ? 'This script can change data on the website (validate, update, submit).' : 'This script only reads the page. It does not change website data.'}
    >
      <span aria-hidden="true" className="lc-tag-eyelet" />
      <Icon className="size-3" aria-hidden="true" />
      {changes ? 'Makes changes' : 'Read-only'}
    </span>
  )
}

const STATUS: Record<RunStatus, {tone: Tone; icon: typeof Clock; label: string}> = {
  running: {tone: 'accent', icon: Loader2, label: 'Running'},
  success: {tone: 'ok', icon: Check, label: 'Done'},
  error: {tone: 'err', icon: X, label: 'Failed'},
  timeout: {tone: 'err', icon: Clock, label: 'Timed out'},
  cancelled: {tone: 'neutral', icon: CircleSlash, label: 'Cancelled'},
  blocked: {tone: 'err', icon: Ban, label: 'Blocked'},
  skipped: {tone: 'neutral', icon: SkipForward, label: 'Skipped'}
}

export function statusLabel(status: RunStatus, dryRun = false): string {
  if (dryRun && status === 'success') return 'Dry run done'
  return STATUS[status].label
}

/** Run outcome as a stamped word with an icon. Fixed width keeps history columns still. */
export function StatusStamp({status, dryRun = false, fixed = false}: {status: RunStatus; dryRun?: boolean; fixed?: boolean}) {
  const s = STATUS[status]
  const Icon = dryRun && status === 'success' ? FlaskConical : s.icon
  const tone = dryRun && status === 'success' ? 'accent' : s.tone
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[10.5px] leading-none font-semibold tracking-[0.04em] uppercase ${TONES[tone]} ${
        fixed ? 'w-[92px] justify-start' : ''
      }`}
    >
      <Icon className={`size-3 ${status === 'running' ? 'animate-spin' : ''}`} aria-hidden="true" />
      {dryRun && status === 'success' ? 'Dry run' : s.label}
    </span>
  )
}

/** @deprecated name kept for the import and popup views. */
export function RunStatusBadge({status}: {status: RunStatus}) {
  return <StatusStamp status={status} />
}

const TRUST: Record<SourceTrust, {tone: Tone; icon: typeof Clock; label: string; title: string}> = {
  signed: {tone: 'ok', icon: ShieldCheck, label: 'Signed', title: 'Installed from a signed catalog. Catalogs are no longer supported; LandCat scripts now arrive through Akun LandCat.'},
  allowlisted: {tone: 'accent', icon: ShieldCheck, label: 'Trusted origin', title: 'Imported before 3.5.0 from an origin marked as trusted. Not signed. Imports are no longer supported.'},
  unsigned: {tone: 'err', icon: ShieldAlert, label: 'Unsigned', title: 'Origin and integrity are not verified. Review the code before running.'},
  'local-dev': {tone: 'neutral', icon: ShieldQuestion, label: 'Local dev', title: 'From a localhost development server.'},
  paired: {
    tone: 'accent',
    icon: Link2,
    label: 'Akun LandCat',
    title: 'Dari pustaka akun LandCat yang terhubung. Tanda tangan pustaka dan SHA-256 setiap skrip diperiksa sebelum dipasang.'
  }
}

export function TrustBadge({trust}: {trust: SourceTrust}) {
  const t = TRUST[trust]
  return (
    <Badge tone={t.tone} icon={t.icon} title={t.title}>
      {t.label}
    </Badge>
  )
}

/**
 * A script installed before 3.5.0 from somewhere other than the paired LandCat account
 * (sample, written here, imported, catalog). It keeps running, but nothing can change its
 * code and no new ones can be added.
 */
export function LegacyBadge() {
  return (
    <Badge tone="neutral" icon={History} title="Dipasang sebelum LandCat 3.5.0 dari luar akun LandCat. Tetap bisa dijalankan, tetapi kodenya tidak bisa diubah. Skrip baru hanya datang dari admin lewat akun LandCat.">
      Lama · bukan dari LandCat
    </Badge>
  )
}
