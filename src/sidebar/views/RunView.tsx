import React, {useState} from 'react'
import {ArrowLeft, Copy, FlaskConical, Play, Square} from 'lucide-react'
import {describeError} from '../../lib/errors'
import type {RunRecord} from '../../lib/types'
import {Badge, RunStatusBadge} from '../../ui/badges'
import Button from '../../ui/Button'
import {formatDateTime, formatDuration, formatResult} from '../../ui/format'
import {useHistory, useScripts} from '../../ui/hooks'
import {cancelRun} from '../../ui/run-client'
import {useToast} from '../../ui/Toast'
import {useNav, useRunAction} from '../nav'

const preCls = 'm-0 max-h-[240px] overflow-auto rounded-md border border-border bg-surface-2 p-2 font-mono text-[11px] leading-[1.5] whitespace-pre-wrap break-words'

const TRIGGER: Record<RunRecord['trigger'], string> = {
  sidebar: 'Side panel',
  popup: 'Toolbar popup',
  page: 'Page panel',
  auto: 'Auto-run',
  'editor-test': 'Editor test'
}

export default function RunView({runId, title}: {runId: string; title: string}) {
  const nav = useNav()
  const {value: history} = useHistory()
  const {value: scripts} = useScripts()
  const run = useRunAction()
  const toast = useToast()
  const [cancelling, setCancelling] = useState(false)
  const rec = history.find((r) => r.id === runId)
  const script = rec?.scriptId ? scripts.find((s) => s.id === rec.scriptId) : undefined
  const running = !rec || rec.status === 'running'

  async function onCancel() {
    setCancelling(true)
    const {ok} = await cancelRun(runId).catch(() => ({ok: false}))
    if (!ok) toast('info', 'The run had already finished.')
    setCancelling(false)
  }

  return (
    <section aria-labelledby="run-title" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="run-title" className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
          {rec?.scriptName || title || 'Run'}
        </h2>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
        {rec ? <RunStatusBadge status={rec.status} /> : <RunStatusBadge status="running" />}
        {rec?.dryRun && (
          <Badge tone="accent" icon={FlaskConical}>
            Dry run
          </Badge>
        )}
        {rec && rec.status !== 'running' && <span className="text-[11px] text-muted">{formatDuration(rec.durationMs)}</span>}
        <div className="ml-auto flex gap-1">
          {running ? (
            <Button variant="danger" onClick={onCancel} disabled={cancelling}>
              <Square className="size-3" aria-hidden="true" />
              {cancelling ? 'Stopping…' : 'Cancel'}
            </Button>
          ) : (
            script && (
              <>
                <Button onClick={() => run(script, {dryRun: true})} title="Report intended changes only">
                  <FlaskConical className="size-3.5" aria-hidden="true" />
                  Dry run
                </Button>
                <Button variant="primary" onClick={() => run(script)}>
                  <Play className="size-3.5" aria-hidden="true" />
                  Run again
                </Button>
              </>
            )
          )}
        </div>
      </div>

      {!rec ? (
        <p className="m-0 text-[12px] text-muted">Starting… checking the target tab and permissions.</p>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-border bg-surface px-2.5 py-2 text-[11px]">
            <dt className="text-muted">Target</dt>
            <dd className="m-0 min-w-0 break-all">{rec.targetUrl || rec.targetHost || '—'}</dd>
            <dt className="text-muted">Started</dt>
            <dd className="m-0">{formatDateTime(rec.startedAt)}</dd>
            <dt className="text-muted">From</dt>
            <dd className="m-0">
              {TRIGGER[rec.trigger]}
              {rec.scriptRevision != null ? ` · revision ${rec.scriptRevision}` : ' · unsaved code'}
            </dd>
            <dt className="text-muted">Charged</dt>
            <dd className="m-0">{rec.charged ? 'Yes — 1 run' : 'No'}</dd>
          </dl>

          {rec.error && (
            <div role="alert" className="flex flex-col gap-1 rounded-md border border-err-border bg-surface px-2.5 py-2">
              <p className="m-0 text-[12px] font-medium text-err">{describeError(rec.errorCode)}</p>
              <pre className="m-0 max-h-40 overflow-auto font-mono text-[11px] leading-[1.5] break-words whitespace-pre-wrap text-fg/85">{rec.error}</pre>
            </div>
          )}

          {rec.status === 'success' && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-[11px] font-medium text-muted">Result{rec.resultTruncated ? ' (truncated)' : ''}</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigator.clipboard.writeText(formatResult(rec.result)).then(() => toast('ok', 'Result copied.'))}
                >
                  <Copy className="size-3" aria-hidden="true" />
                  Copy
                </Button>
              </div>
              <pre className={preCls}>{formatResult(rec.result)}</pre>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[11px] font-medium text-muted">Logs ({rec.logs.length})</h3>
            {rec.logs.length === 0 ? (
              <p className="m-0 text-[11px] text-muted">{running ? 'Logs appear when the run finishes.' : 'The script did not log anything.'}</p>
            ) : (
              <ol className={`${preCls} list-none`}>
                {rec.logs.map((l, i) => (
                  <li key={i} className={l.level === 'warn' ? 'text-warn' : l.level === 'error' ? 'text-err' : ''}>
                    <span className="text-muted">{new Date(l.at).toLocaleTimeString()} </span>
                    {l.message}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </section>
  )
}
