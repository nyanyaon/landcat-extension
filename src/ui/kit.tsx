// Layout and messaging primitives shared by the side panel views.

import React, {useEffect, useId, useRef, useState} from 'react'
import {AlertTriangle, ArrowLeft, Check, ChevronDown, Info, MoreHorizontal, ShieldCheck} from 'lucide-react'
import Button, {IconButton} from './Button'

/** Screen header for pushed views: back, title, optional trailing actions. */
export function ViewHeader({title, onBack, children, id}: {title: React.ReactNode; onBack?: () => void; children?: React.ReactNode; id?: string}) {
  return (
    <div className="flex min-h-9 items-center gap-1.5">
      {onBack && (
        <IconButton label="Back" onClick={onBack} className="-ml-1.5">
          <ArrowLeft />
        </IconButton>
      )}
      <h2 id={id} className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {children}
    </div>
  )
}

/** Small section heading inside a view. */
export function SectionTitle({children, action, id}: {children: React.ReactNode; action?: React.ReactNode; id?: string}) {
  return (
    <div className="flex items-baseline gap-2 pt-1">
      <h3 id={id} className="m-0 flex-1 text-[12px] font-semibold text-muted">
        {children}
      </h3>
      {action}
    </div>
  )
}

/** Guidance when a list has nothing to show. One primary next step, optional secondary. */
export function EmptyState({
  icon,
  title,
  children,
  actions
}: {
  icon?: React.ReactNode
  title: string
  children?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border-strong px-5 py-6">
      {icon && <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-muted [&_svg]:size-5">{icon}</span>}
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[14px] font-semibold">{title}</p>
        {children && <div className="m-0 max-w-[46ch] text-[13px] leading-relaxed text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
    </div>
  )
}

type NoticeTone = 'info' | 'change' | 'err' | 'safe'

const NOTICE: Record<NoticeTone, {cls: string; icon: typeof Info}> = {
  info: {cls: 'border-border bg-surface-2 [&>svg]:text-accent', icon: Info},
  change: {cls: 'border-change-border bg-change-soft [&>svg]:text-change', icon: AlertTriangle},
  err: {cls: 'border-err-border bg-err-soft [&>svg]:text-err', icon: AlertTriangle},
  safe: {cls: 'border-ok-border bg-ok-soft [&>svg]:text-ok', icon: ShieldCheck}
}

/** Inline safety or status notice. Title says what; body says what to do. */
export function Notice({tone = 'info', title, children, action, role}: {tone?: NoticeTone; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; role?: string}) {
  const {cls, icon: Icon} = NOTICE[tone]
  return (
    <div role={role} className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-snug ${cls}`}>
      <Icon className="mt-px size-4 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title && <p className="m-0 font-semibold text-fg">{title}</p>}
        {children && <div className="text-fg/80">{children}</div>}
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  )
}

/** Single-choice filter as a row of toggle buttons. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: Array<{value: T; label: string; count?: number}>
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors duration-150 ${
              on ? 'border-fg bg-fg text-bg' : 'border-border-strong bg-surface text-muted hover:border-faint hover:text-fg'
            }`}
          >
            {o.label}
            {o.count != null && <span className={`text-[11px] tabular-nums ${on ? 'text-bg/70' : 'text-faint'}`}>{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Show-more region. Closed by default; for logs, code and advanced settings. */
export function Disclosure({summary, children, defaultOpen = false, hint}: {summary: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; hint?: React.ReactNode}) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-border bg-surface">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3.5 text-[13px] font-medium marker:hidden hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{summary}</span>
        {hint && <span className="text-[12px] font-normal text-muted">{hint}</span>}
        <ChevronDown className="size-4 text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-border px-3.5 pt-3 pb-3.5">{children}</div>
    </details>
  )
}

/** Key/value facts, e.g. a script's target and source. */
export function Facts({items}: {items: Array<{label: string; value: React.ReactNode}>}) {
  return (
    <dl className="m-0 grid grid-cols-[minmax(84px,auto)_1fr] gap-x-4 text-[13px]">
      {items.map((it, i) => (
        <React.Fragment key={it.label}>
          <dt className={`py-2 text-muted ${i ? 'border-t border-border' : ''}`}>{it.label}</dt>
          <dd className={`m-0 min-w-0 py-2 break-words ${i ? 'border-t border-border' : ''}`}>{it.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  )
}

/** Overflow menu for secondary actions. Arrow keys move, Escape closes. */
export function Menu({label, items, icon}: {label: string; icon?: React.ReactNode; items: Array<{label: string; icon?: React.ReactNode; onSelect: () => void; tone?: 'danger'; disabled?: boolean} | 'sep'>}) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    wrap.current?.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function onKey(e: React.KeyboardEvent) {
    const els = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])
    const i = els.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      setOpen(false)
      wrap.current?.querySelector<HTMLElement>('button[aria-haspopup]')?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      els[(i + 1) % els.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      els[(i - 1 + els.length) % els.length]?.focus()
    }
  }

  return (
    <div ref={wrap} className="relative" onKeyDown={onKey}>
      <IconButton label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen((o) => !o)}>
        {icon ?? <MoreHorizontal />}
      </IconButton>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute top-full right-0 z-40 mt-1 flex min-w-[200px] animate-rise flex-col rounded-xl border border-border bg-surface p-1 shadow-[var(--shadow-dialog)]"
        >
          {items.map((it, i) =>
            it === 'sep' ? (
              <div key={i} role="separator" className="my-1 h-px bg-border" />
            ) : (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.onSelect()
                }}
                className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] outline-none hover:bg-surface-2 focus-visible:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-4 [&_svg]:text-muted ${
                  it.tone === 'danger' ? 'text-err [&_svg]:!text-err' : 'text-fg'
                }`}
              >
                {it.icon}
                {it.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}

/** Numbered progress for the create-script wizard. */
export function Steps({steps, current}: {steps: string[]; current: number}) {
  return (
    <ol aria-label="Steps" className="m-0 flex list-none gap-1 p-0">
      {steps.map((s, i) => {
        const done = i < current
        const on = i === current
        return (
          <li key={s} aria-current={on ? 'step' : undefined} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={`h-1 rounded-full transition-colors duration-300 ${done || on ? 'bg-accent-fill' : 'bg-surface-3'}`} />
            <span className={`sr-only`}>
              Step {i + 1} of {steps.length}: {s}
              {done ? ' (done)' : ''}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Round initial for an account. */
export function Avatar({name, size = 24}: {name: string; size?: number}) {
  return (
    <span
      aria-hidden="true"
      style={{width: size, height: size, fontSize: Math.round(size * 0.44)}}
      className="grid shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent uppercase"
    >
      {name.trim().charAt(0) || '?'}
    </span>
  )
}

/** A checklist line in the run permit; ticks in when `ok`. */
export function CheckLine({ok, warn, children, delay = 0}: {ok: boolean; warn?: 'change' | 'caution' | false; children: React.ReactNode; delay?: number}) {
  return (
    <li className="flex items-start gap-2.5 py-2.5">
      <span
        className={`mt-px grid size-5 shrink-0 place-items-center rounded-full border ${
          ok
            ? 'border-accent-fill bg-accent-fill text-white'
            : warn === 'change'
              ? 'border-change-border bg-change-soft text-change'
              : warn === 'caution'
                ? 'border-err-border bg-err-soft text-err'
                : 'border-border-strong bg-surface text-faint'
        }`}
      >
        {ok ? (
          <Check className="size-3 animate-tick" strokeWidth={3} style={{animationDelay: `${delay}ms`}} aria-hidden="true" />
        ) : warn ? (
          <AlertTriangle className="size-3" aria-hidden="true" />
        ) : (
          <span className="size-1.5 rounded-full bg-current" />
        )}
      </span>
      <div className="min-w-0 flex-1 text-[13px] leading-snug">{children}</div>
    </li>
  )
}

export {Button}
