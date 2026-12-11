// The run permit: the confirmation step for sensitive runs. It reads like a
// short permit-to-work — where it runs, what it does, whether it was tried
// as a dry run — and a run that changes data is armed only after the person
// acknowledges the consequence in words.

import React, {createContext, useCallback, useContext, useId, useRef, useState} from 'react'
import {FlaskConical, Play, ShieldCheck} from 'lucide-react'
import type {Safety} from '../../lib/safety'
import {SafetyTag} from '../../ui/badges'
import Button from '../../ui/Button'
import {Modal} from '../../ui/Dialog'
import {formatAgo} from '../../ui/format'
import type {TargetTab} from '../../ui/hooks'
import {CheckLine} from '../../ui/kit'

export type PermitRequest = {
  name: string
  target: TargetTab
  warnings: string[]
  safety: Safety
  dryRun: boolean
  lastDryRunAt?: number
}

export type PermitChoice = 'run' | 'dry' | null

const PermitContext = createContext<(req: PermitRequest) => Promise<PermitChoice>>(async () => null)
export const usePermit = () => useContext(PermitContext)

export function PermitProvider({children}: {children: React.ReactNode}) {
  const [req, setReq] = useState<(PermitRequest & {resolve: (c: PermitChoice) => void}) | null>(null)
  const permit = useCallback((r: PermitRequest) => new Promise<PermitChoice>((resolve) => setReq({...r, resolve})), [])
  const finish = (c: PermitChoice) => {
    req?.resolve(c)
    setReq(null)
  }
  return (
    <PermitContext.Provider value={permit}>
      {children}
      <PermitDialog req={req} onFinish={finish} />
    </PermitContext.Provider>
  )
}

function PermitDialog({req, onFinish}: {req: PermitRequest | null; onFinish: (c: PermitChoice) => void}) {
  const [ack, setAck] = useState(false)
  const ackId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [lastReq, setLastReq] = useState<PermitRequest | null>(null)
  if (req && req !== lastReq) {
    setLastReq(req)
    setAck(false)
  }
  const r = req ?? lastReq
  if (!r) return <Modal open={false} onClose={() => onFinish(null)} title="" />

  const changes = r.safety === 'changes' && !r.dryRun
  const host = r.target.host || 'this page'
  const path = URL.canParse?.(r.target.url) ? new URL(r.target.url).pathname : ''
  const title = r.dryRun ? `Dry run “${r.name}”?` : changes ? `Change data on ${host}?` : `Run “${r.name}” here?`

  return (
    <Modal
      open={!!req}
      onClose={() => onFinish(null)}
      title={title}
      description={changes ? `“${r.name}” will act on the live website with your logged-in session.` : undefined}
      initialFocus={cancelRef}
      width={400}
      footer={
        <>
          {changes ? (
            <>
              <Button variant="change" size="lg" disabled={!ack} className={ack ? 'animate-arm' : ''} onClick={() => onFinish('run')}>
                <Play aria-hidden="true" />
                Run and change data
              </Button>
              <Button size="lg" onClick={() => onFinish('dry')}>
                <FlaskConical aria-hidden="true" />
                Dry run first (no changes)
              </Button>
            </>
          ) : (
            <Button variant="primary" size="lg" onClick={() => onFinish('run')}>
              {r.dryRun ? <FlaskConical aria-hidden="true" /> : <Play aria-hidden="true" />}
              {r.dryRun ? 'Dry run here' : 'Run here'}
            </Button>
          )}
          <Button ref={cancelRef} variant="ghost" onClick={() => onFinish(null)}>
            Cancel
          </Button>
        </>
      }
    >
      <ul className="m-0 list-none divide-y divide-border rounded-xl border border-border bg-bg px-3.5 py-0.5">
        <CheckLine ok={r.warnings.length === 0} warn={r.warnings.length > 0 && 'caution'}>
          <p className="m-0 font-medium break-words">
            Runs on <span className="break-all">{host}</span>
          </p>
          <p className="m-0 mt-0.5 text-[12px] text-muted">The tab you have open now. If it navigates away before the run starts, nothing runs.</p>
          {path && path !== '/' && (
            <p className="m-0 mt-0.5 truncate font-mono text-[11.5px] text-muted" title={path}>
              {path}
            </p>
          )}
          {r.warnings.map((w) => (
            <p key={w} className="m-0 mt-1 text-[12px] font-medium text-err">
              {w}
            </p>
          ))}
        </CheckLine>
        <CheckLine ok={!changes} warn={changes && 'change'} delay={80}>
          <div className="flex flex-wrap items-center gap-2">
            <SafetyTag safety={r.safety} size="sm" />
            {r.dryRun && <span className="text-[12px] text-muted">as a dry run</span>}
          </div>
          <p className="m-0 mt-1 text-[12px] leading-snug text-muted">
            {r.dryRun
              ? 'Nothing is changed. The run only reports what it would do.'
              : changes
                ? 'It can validate, update or submit records. This cannot be undone from LandCat.'
                : 'It only reads the page.'}
          </p>
        </CheckLine>
        {changes && (
          <CheckLine ok={!!r.lastDryRunAt} delay={160}>
            {r.lastDryRunAt ? (
              <p className="m-0">
                Dry run passed <span className="text-muted">{formatAgo(r.lastDryRunAt)}</span>
              </p>
            ) : (
              <>
                <p className="m-0 font-medium">Not tried as a dry run yet</p>
                <p className="m-0 mt-0.5 text-[12px] text-muted">Recommended: a dry run shows what would change, without changing anything.</p>
              </>
            )}
          </CheckLine>
        )}
      </ul>
      {changes && (
        <label
          htmlFor={ackId}
          className={`mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-snug transition-colors ${
            ack ? 'border-change-border bg-change-soft' : 'border-border-strong bg-surface hover:bg-surface-2'
          }`}
        >
          <input id={ackId} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 size-4 shrink-0 cursor-pointer" />
          <span>
            I understand this will change records on <strong className="font-semibold">{host}</strong>.
          </span>
        </label>
      )}
      {!changes && !r.dryRun && r.safety === 'read-only' && (
        <p className="m-0 mt-3 flex items-center gap-1.5 text-[12px] text-muted">
          <ShieldCheck className="size-3.5 text-ok" aria-hidden="true" />
          Safe to run: website data stays as it is.
        </p>
      )}
    </Modal>
  )
}
