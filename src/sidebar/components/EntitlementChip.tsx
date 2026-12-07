import React from 'react'
import {Coins, FlaskConical, Infinity as InfinityIcon} from 'lucide-react'
import {useEntitlement} from '../../ui/hooks'
import {useNav} from '../nav'

/** Compact entitlement state in the header; opens Settings for details. */
export default function EntitlementChip() {
  const status = useEntitlement()
  const nav = useNav()
  if (!status) return <span className="h-6 w-20 animate-pulse rounded-md bg-surface" aria-hidden="true" />

  let Icon = InfinityIcon
  let text = 'Free'
  let tone = 'text-muted'
  if (status.kind === 'dev-credits') {
    Icon = FlaskConical
    text = `${status.balance ?? 0} dev credits`
    tone = (status.balance ?? 0) === 0 ? 'text-danger' : 'text-warn'
  } else if (status.kind === 'remote') {
    Icon = Coins
    text = status.balance == null ? (status.notice ? 'Unavailable' : status.label) : `${status.balance} runs`
    tone = status.notice ? 'text-warn' : 'text-fg'
  }

  return (
    <button
      type="button"
      onClick={() => nav.go({kind: 'tab', tab: 'settings'})}
      title={[status.label, status.notice].filter(Boolean).join(' — ')}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium hover:border-border-strong ${tone}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      <span>{text}</span>
      <span className="sr-only">— open entitlement settings</span>
    </button>
  )
}
