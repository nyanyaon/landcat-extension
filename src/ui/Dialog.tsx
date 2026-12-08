// Dialogs built on the native <dialog> element (focus trap, Escape and inert
// background come from the browser). Used only where interruption is the
// point: destructive actions, sensitive runs and the sign-in gate.

import React, {createContext, useCallback, useContext, useEffect, useId, useRef, useState} from 'react'
import {AlertTriangle, X} from 'lucide-react'
import Button, {IconButton} from './Button'

type ModalProps = {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  /** Short supporting line under the title. */
  description?: React.ReactNode
  icon?: React.ReactNode
  children?: React.ReactNode
  footer?: React.ReactNode
  /** Element to focus on open. Defaults to the first focusable element. */
  initialFocus?: React.RefObject<HTMLElement | null>
  width?: number
  labelledBy?: string
}

/** Controlled modal sheet. Closes on Escape and on the close button. */
export function Modal({open, onClose, title, description, icon, children, footer, initialFocus, width = 380}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      initialFocus?.current?.focus()
    }
    if (!open && d.open) d.close()
  }, [open, initialFocus])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      style={{width: `min(calc(100vw - 24px), ${width}px)`}}
      className="m-auto max-h-[calc(100vh-24px)] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-fg shadow-[var(--shadow-dialog)] open:animate-rise"
    >
      {open && (
        <div className="flex max-h-[calc(100vh-24px)] flex-col">
          <div className="flex items-start gap-3 px-5 pt-5">
            {icon}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 id={titleId} className="m-0 text-[16px] leading-snug font-semibold tracking-[-0.01em] text-balance">
                {title}
              </h2>
              {description && (
                <p id={descId} className="m-0 text-[13px] leading-relaxed text-muted">
                  {description}
                </p>
              )}
            </div>
            <IconButton label="Close" size="sm" className="-mt-1 -mr-2" onClick={onClose}>
              <X />
            </IconButton>
          </div>
          {children && <div className="min-h-0 overflow-y-auto px-5 pt-4">{children}</div>}
          {footer && <div className="flex flex-col gap-2 px-5 pt-5 pb-5">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}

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

  const warn = pending?.tone === 'danger' || pending?.tone === 'warn'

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
        className="m-auto w-[min(calc(100vw-24px),360px)] rounded-2xl border border-border bg-surface p-0 text-fg shadow-[var(--shadow-dialog)] open:animate-rise"
      >
        {pending && (
          <form
            method="dialog"
            className="flex flex-col gap-3 p-5"
            onSubmit={(e) => {
              e.preventDefault()
              finish(true)
            }}
          >
            <div className="flex items-start gap-2.5">
              {warn && (
                <span
                  className={`mt-px grid size-7 shrink-0 place-items-center rounded-full ${pending.tone === 'danger' ? 'bg-err-soft text-err' : 'bg-change-soft text-change'}`}
                >
                  <AlertTriangle className="size-4" aria-hidden="true" />
                </span>
              )}
              <h2 id={titleId} className="m-0 pt-1 text-[15px] leading-snug font-semibold text-balance">
                {pending.title}
              </h2>
            </div>
            {pending.body && (
              <div id={bodyId} className="text-[13px] leading-relaxed text-muted">
                {pending.body}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button ref={cancelRef} onClick={() => finish(false)}>
                {pending.cancelLabel ?? 'Cancel'}
              </Button>
              <Button ref={confirmRef} type="submit" variant={pending.tone === 'danger' ? 'danger' : pending.tone === 'warn' ? 'change' : 'primary'}>
                {pending.confirmLabel}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </ConfirmContext.Provider>
  )
}
