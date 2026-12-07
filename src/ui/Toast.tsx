// Non-blocking notifications announced through an aria-live region.
import React, {createContext, useCallback, useContext, useRef, useState} from 'react'
import {CheckCircle2, Info, X, XCircle} from 'lucide-react'

type Tone = 'ok' | 'err' | 'info'
type Toast = {id: number; tone: Tone; text: string}

const ToastContext = createContext<(tone: Tone, text: string) => void>(() => {})

export function useToast() {
  return useContext(ToastContext)
}

const TONE: Record<Tone, {icon: typeof Info; cls: string}> = {
  ok: {icon: CheckCircle2, cls: 'border-ok-border text-ok'},
  err: {icon: XCircle, cls: 'border-err-border text-err'},
  info: {icon: Info, cls: 'border-border-strong text-accent'}
}

export function ToastProvider({children}: {children: React.ReactNode}) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const push = useCallback(
    (tone: Tone, text: string) => {
      const id = next.current++
      setToasts((t) => [...t.slice(-2), {id, tone, text}])
      setTimeout(() => dismiss(id), tone === 'err' ? 8000 : 4000)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-stretch gap-1.5">
        {toasts.map((t) => {
          const {icon: Icon, cls} = TONE[t.tone]
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2 rounded-lg border bg-surface-2 px-3 py-2 text-[12px] shadow-[0_8px_24px_rgb(0_0_0/0.45)] ${cls}`}
            >
              <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-fg">{t.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="cursor-pointer rounded text-muted hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
