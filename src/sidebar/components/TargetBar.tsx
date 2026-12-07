import React from 'react'
import {Ban, Globe, Lock, ShieldCheck} from 'lucide-react'
import type {TargetTab} from '../../ui/hooks'

/** Always-visible destination: the tab a Run click would target. */
export default function TargetBar({target}: {target: TargetTab | null}) {
  let Icon = Globe
  let label = 'No tab'
  let detail = 'Open a page to run scripts on it.'
  let tone = 'text-muted'
  if (target) {
    label = target.host || target.url || 'Untitled tab'
    if (target.restricted) {
      Icon = Ban
      detail = 'Browser page — scripts cannot run here'
      tone = 'text-warn'
    } else if (target.hasAccess) {
      Icon = ShieldCheck
      detail = 'Access granted'
      tone = 'text-ok'
    } else {
      Icon = Lock
      detail = 'Access requested on first run'
    }
  }
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12px]" aria-live="polite">
      <span className="text-[11px] text-muted">Target</span>
      <span className="min-w-0 flex-1 truncate font-medium text-fg" title={target?.url}>
        {label}
      </span>
      <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] ${tone}`}>
        <Icon className="size-3" aria-hidden="true" />
        {detail}
      </span>
    </div>
  )
}
