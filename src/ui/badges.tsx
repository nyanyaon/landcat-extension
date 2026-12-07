import React from 'react'
import {Ban, CheckCircle2, CircleSlash, Clock, Loader2, ShieldAlert, ShieldCheck, ShieldQuestion, SkipForward, XCircle} from 'lucide-react'
import type {RunStatus, SourceTrust} from '../lib/types'

type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'err'

const TONES: Record<Tone, string> = {
  neutral: 'border-border text-muted',
  accent: 'border-[#24385e] text-accent',
  ok: 'border-ok-border text-ok',
  warn: 'border-warn-border text-warn',
  err: 'border-err-border text-err'
}

export function Badge({tone = 'neutral', icon: Icon, children, title}: {tone?: Tone; icon?: typeof Clock; children: React.ReactNode; title?: string}) {
  return (
    <span title={title} className={`inline-flex shrink-0 items-center gap-1 rounded border px-1 py-px text-[10px] leading-4 font-medium ${TONES[tone]}`}>
      {Icon && <Icon className="size-2.5" aria-hidden="true" />}
      {children}
    </span>
  )
}

const STATUS: Record<RunStatus, {tone: Tone; icon: typeof Clock; label: string}> = {
  running: {tone: 'accent', icon: Loader2, label: 'Running'},
  success: {tone: 'ok', icon: CheckCircle2, label: 'Success'},
  error: {tone: 'err', icon: XCircle, label: 'Error'},
  timeout: {tone: 'err', icon: Clock, label: 'Timed out'},
  cancelled: {tone: 'neutral', icon: CircleSlash, label: 'Cancelled'},
  blocked: {tone: 'warn', icon: Ban, label: 'Blocked'},
  skipped: {tone: 'warn', icon: SkipForward, label: 'Skipped'}
}

export function RunStatusBadge({status}: {status: RunStatus}) {
  const s = STATUS[status]
  const Icon = s.icon
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${TONES[s.tone]}`}>
      <Icon className={`size-3 ${status === 'running' ? 'animate-spin' : ''}`} aria-hidden="true" />
      {s.label}
    </span>
  )
}

const TRUST: Record<SourceTrust, {tone: Tone; icon: typeof Clock; label: string; title: string}> = {
  signed: {tone: 'ok', icon: ShieldCheck, label: 'Signed', title: 'Catalog signature verified with a key you configured.'},
  allowlisted: {tone: 'accent', icon: ShieldCheck, label: 'Trusted origin', title: 'From an origin you marked as trusted. Not signed.'},
  unsigned: {tone: 'warn', icon: ShieldAlert, label: 'Unsigned', title: 'Origin and integrity are not verified. Review the code before running.'},
  'local-dev': {tone: 'neutral', icon: ShieldQuestion, label: 'Local dev', title: 'From a localhost development server.'}
}

export function TrustBadge({trust}: {trust: SourceTrust}) {
  const t = TRUST[trust]
  return (
    <Badge tone={t.tone} icon={t.icon} title={t.title}>
      {t.label}
    </Badge>
  )
}
