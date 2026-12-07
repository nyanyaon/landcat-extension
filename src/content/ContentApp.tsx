import React, {useCallback, useState} from 'react'
import {Cat, CheckCircle2, ChevronDown, ChevronUp, FlaskConical, Loader2, Play, Square, XCircle, Zap} from 'lucide-react'
import {describeError} from '../lib/errors'
import {send} from '../lib/messages'
import type {RunRecord, Script} from '../lib/types'

export type PendingPrompt = {scriptId: string; scriptName: string; dryRun: boolean}

type Entry = {runId: string; record: RunRecord | null; error?: string}

function newRunId() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)
}

const btn =
  'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const primary = `${btn} border-accent-fill bg-accent-fill text-white hover:bg-accent-fill-hover`
const secondary = `${btn} border-border-strong bg-surface text-fg hover:bg-surface-2`

export default function ContentApp({scripts, pending, onDismissPrompt}: {scripts: Script[]; pending: PendingPrompt[]; onDismissPrompt: (id: string) => void}) {
  const [open, setOpen] = useState(pending.length > 0)
  const [runs, setRuns] = useState<Record<string, Entry>>({})

  const run = useCallback(
    (scriptId: string, dryRun: boolean, fromAutoRunPrompt = false) => {
      const runId = newRunId()
      setOpen(true)
      setRuns((r) => ({...r, [scriptId]: {runId, record: null}}))
      // The background binds this run to the tab that sent the message.
      send({type: 'page:run', runId, scriptId, dryRun, fromAutoRunPrompt}).then(
        (record) => setRuns((r) => ({...r, [scriptId]: {runId, record}})),
        (err) => setRuns((r) => ({...r, [scriptId]: {runId, record: null, error: err instanceof Error ? err.message : String(err)}}))
      )
    },
    []
  )

  const count = scripts.length
  const showPanel = open || pending.length > 0

  return (
    <div className="fixed right-3 bottom-3 z-[2147483000] flex flex-col items-end gap-1.5 font-sans text-[13px] text-fg">
      {showPanel && (
        <section aria-label="LandCat scripts for this page" className="w-72 overflow-hidden rounded-xl border border-border-strong bg-bg shadow-[0_16px_40px_rgb(0_0_0/0.45)]">
          {pending.length > 0 && (
            <div className="flex flex-col gap-2 border-b border-border bg-[#0f1726] px-3 py-2.5" role="alert">
              {pending.map((p) => (
                <div key={p.scriptId} className="flex flex-col gap-1.5">
                  <p className="m-0 flex items-center gap-1 text-[12px]">
                    <Zap className="size-3.5 text-accent" aria-hidden="true" />
                    <span>
                      Auto-run <strong className="font-semibold">{p.scriptName}</strong>
                      {p.dryRun ? ' (dry run)' : ''} on this page?
                    </span>
                  </p>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={primary}
                      onClick={() => {
                        onDismissPrompt(p.scriptId)
                        run(p.scriptId, p.dryRun, true)
                      }}
                    >
                      <Play className="size-3" aria-hidden="true" />
                      Run
                    </button>
                    <button type="button" className={secondary} onClick={() => onDismissPrompt(p.scriptId)}>
                      Skip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {count > 0 && (
            <>
              <h2 className="m-0 border-b border-border px-3 py-2 text-[11px] font-medium text-muted">
                {count} script{count === 1 ? '' : 's'} for this page
              </h2>
              <ul className="m-0 max-h-80 list-none overflow-y-auto p-0">
                {scripts.map((s) => {
                  const e = runs[s.id]
                  const busy = !!e && !e.record && !e.error
                  return (
                    <li key={s.id} className="border-b border-border px-3 py-2.5 last:border-0">
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{s.name}</span>
                        {busy ? (
                          <button type="button" className={secondary} onClick={() => send({type: 'run:cancel', runId: e!.runId})}>
                            <Square className="size-3" aria-hidden="true" />
                            Cancel
                          </button>
                        ) : (
                          <>
                            <button type="button" className={secondary} aria-label={`Dry run ${s.name}`} title="Dry run — report changes only" onClick={() => run(s.id, true)}>
                              <FlaskConical className="size-3" aria-hidden="true" />
                            </button>
                            <button type="button" className={primary} onClick={() => run(s.id, false)} aria-label={`Run ${s.name}`}>
                              <Play className="size-3" aria-hidden="true" />
                              Run
                            </button>
                          </>
                        )}
                      </div>
                      <Status entry={e} />
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          <div className="border-t border-border px-3 py-2">
            <button type="button" onClick={() => void chrome.runtime.sendMessage({type: 'openSidebar'})} className="cursor-pointer rounded text-[11px] text-muted hover:text-fg">
              Open LandCat manager →
            </button>
          </div>
        </section>
      )}
      <button
        type="button"
        aria-expanded={showPanel}
        aria-label={showPanel ? 'Hide LandCat panel' : 'Show LandCat panel'}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-bg px-3 py-1.5 text-[12px] font-semibold text-fg shadow-[0_6px_18px_rgb(0_0_0/0.35)] hover:bg-surface"
      >
        <Cat className="size-4" aria-hidden="true" />
        LandCat
        {count > 0 && <span className="rounded-full bg-accent-fill px-1.5 text-[10px] leading-4 font-bold text-white">{count}</span>}
        {showPanel ? <ChevronDown className="size-3.5 text-muted" aria-hidden="true" /> : <ChevronUp className="size-3.5 text-muted" aria-hidden="true" />}
      </button>
    </div>
  )
}

function Status({entry}: {entry?: Entry}) {
  if (!entry) return null
  if (!entry.record && !entry.error)
    return (
      <p className="m-0 mt-1 flex items-center gap-1 text-[11px] text-muted" aria-live="polite">
        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
        Running…
      </p>
    )
  const r = entry.record
  const ok = r?.status === 'success'
  const text = ok ? (r!.dryRun ? 'Dry run finished' : 'Done') : r ? r.error || describeError(r.errorCode) : entry.error
  return (
    <p className={`m-0 mt-1 flex items-start gap-1 text-[11px] ${ok ? 'text-ok' : 'text-err'}`} title={text} aria-live="polite">
      {ok ? <CheckCircle2 className="mt-px size-3 shrink-0" aria-hidden="true" /> : <XCircle className="mt-px size-3 shrink-0" aria-hidden="true" />}
      <span className="line-clamp-2 break-words">
        {text}
        {r?.durationMs != null && <span className="text-muted"> · {r.durationMs} ms</span>}
      </span>
    </p>
  )
}
