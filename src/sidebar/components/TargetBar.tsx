import React from 'react'
import {Ban, Globe, Lock, ShieldCheck} from 'lucide-react'
import type {TargetTab} from '../../ui/hooks'

/**
 * The destination band: the tab a Run click would act on, always visible
 * above the content so nobody has to guess where a script will run.
 */
export default function TargetBar({target}: {target: TargetTab | null}) {
  let Icon = Globe
  let label = 'No page open'
  let detail = 'Open a page to run scripts on it'
  let short = 'No page'
  let tone = 'text-muted'
  if (target) {
    label = target.host || target.url || 'Untitled tab'
    if (target.restricted) {
      Icon = Ban
      detail = 'Browser page: scripts can’t run here'
      short = 'Blocked'
      tone = 'text-err'
    } else if (target.hasAccess) {
      Icon = ShieldCheck
      detail = 'Access granted'
      short = 'Allowed'
      tone = 'text-ok'
    } else {
      Icon = Lock
      detail = 'Asks for access on first run'
      short = 'Asks first'
    }
  }
  return (
    <div className="flex h-9 items-center gap-2 border-b border-border bg-surface-2/70 px-4 text-[12px]" aria-live="polite" aria-label="Target page">
      <span className="shrink-0 text-muted">Acting on</span>
      <span className="min-w-0 flex-1 truncate font-semibold text-fg" title={target?.url}>
        {label}
      </span>
      <span className={`inline-flex shrink-0 items-center gap-1 ${tone}`} title={detail}>
        <Icon className="size-3.5" aria-hidden="true" />
        <span className="max-[360px]:hidden">{detail}</span>
        <span className="hidden max-[360px]:inline">{short}</span>
      </span>
    </div>
  )
}
