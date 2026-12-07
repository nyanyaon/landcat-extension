// Accessible confirmation dialog built on the native <dialog> element
// (focus trap, Escape, inert background come from the browser). Replaces
// window.confirm / window.alert. Used only where interruption is the point:
// destructive actions and risky runs.

import React, {createContext, useCallback, useContext, useEffect, useId, useRef, useState} from 'react'
import {AlertTriangle} from 'lucide-react'
import Button from './Button'

export type ConfirmOptions = {
  title: string
  body?: React.ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'default' | 'danger' | 'warn'
}

type Pending = ConfirmOptions & {resolve: (ok: boolean) => void}

const ConfirmContext = createContext<(opts: ConfirmOptions) => Promise<boolean>>(async () => false)

export function useConfirm() {
  return useContext(ConfirmContext)
}

export function ConfirmProvider({children}: {children: React.ReactNode}) {
  const [pending, setPending] = useState<Pending | null>(null)
  const ref = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const bodyId = useId()

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({...opts, resolve})
      }),
    []
  )

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (pending && !d.open) {
      d.showModal()
      // Destructive dialogs focus Cancel first so Enter does not destroy by accident.
      ;(pending.tone === 'danger' ? cancelRef : confirmRef).current?.focus()
    }
    if (!pending && d.open) d.close()
  }, [pending])

  const finish = (ok: boolean) => {
    pending?.resolve(ok)
    setPending(null)
  }

  const Icon = pending?.tone === 'danger' || pending?.tone === 'warn' ? AlertTriangle : null
  const iconTint = pending?.tone === 'danger' ? 'text-danger' : 'text-warn'

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        aria-describedby={pending?.body ? bodyId : undefined}
        onCancel={(e) => {
          e.preventDefault()
          finish(false)
        }}
        className="m-auto w-[min(92vw,360px)] rounded-xl border border-border-strong bg-surface p-0 text-fg shadow-[0_18px_48px_rgb(0_0_0/0.55)]"
      >
        {pending && (
          <form
            method="dialog"
            className="flex flex-col gap-3 p-4"
            onSubmit={(e) => {
              e.preventDefault()
              finish(true)
            }}
          >
            <div className="flex items-start gap-2">
              {Icon && <Icon className={`mt-0.5 size-4 shrink-0 ${iconTint}`} aria-hidden="true" />}
              <h2 id={titleId} className="m-0 text-sm leading-snug font-semibold">
                {pending.title}
              </h2>
            </div>
            {pending.body && (
              <div id={bodyId} className="text-[12px] leading-relaxed text-muted">
                {pending.body}
              </div>
            )}
            <div className="flex justify-end gap-1.5 pt-1">
              <Button ref={cancelRef} onClick={() => finish(false)}>
                {pending.cancelLabel ?? 'Cancel'}
              </Button>
              <Button ref={confirmRef} type="submit" variant={pending.tone === 'danger' ? 'danger' : 'primary'}>
                {pending.confirmLabel}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </ConfirmContext.Provider>
  )
}
