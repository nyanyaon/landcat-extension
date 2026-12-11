import React, {useState} from 'react'
import {Copy, FlaskConical, Globe, Play, Square} from 'lucide-react'
import {describeError} from '../../lib/errors'
import {scriptSafety} from '../../lib/safety'
import type {RunRecord} from '../../lib/types'
import {SafetyTag, StatusStamp} from '../../ui/badges'
import Button from '../../ui/Button'
import {formatDateTime, formatDuration, formatResult} from '../../ui/format'
import {useHistory, useScripts} from '../../ui/hooks'
import {Disclosure, Facts, Notice, ViewHeader} from '../../ui/kit'
import {cancelRun} from '../../ui/run-client'
import {useToast} from '../../ui/Toast'
import {useNav, useRunAction} from '../nav'

const preCls = 'm-0 max-h-[260px] overflow-auto rounded-lg border border-border bg-bg p-2.5 font-mono text-[11.5px] leading-[1.55] whitespace-pre-wrap break-words'

const TRIGGER: Record<RunRecord['trigger'], string> = {
  sidebar: 'Side panel',
  popup: 'Toolbar button',
  page: 'Page panel',
  auto: 'Ran automatically',
  'editor-test': 'Test from the editor'
}

/** What to do next, per error code. Concise; the raw message stays in the details. */
const ADVICE: Record<string, string> = {
  RESTRICTED_PAGE: 'Open an ATR/BPN page or another normal website and run it there.',
  TAB_GONE: 'Open the page again and run the script once more.',
  TAB_CHANGED: 'Wait until the page has finished loading, then run again.',
  PERMISSION_DENIED: 'Run again and choose Allow when the browser asks for access.',
  SCRIPT_ERROR: 'Check that you’re on the right page and the list has loaded, then try again.',
  TIMEOUT: 'Long batches may need more time. Raise the time limit in Settings → Script safety.',
  PATTERN_MISMATCH: 'Open the page this script is made for.',
  SCRIPT_DISABLED: 'Turn the script on in its options first.',
  NO_ENTITLEMENT: 'Add runs in Settings → Account.',
  INTERRUPTED: 'The browser stopped LandCat while it was running. Check the page, then run again.'
}

function headline(rec: RunRecord): {title: string; tone: 'safe' | 'err' | 'info'} {
  if (rec.status === 'success') return {title: rec.dryRun ? 'Dry run finished. Nothing was changed.' : 'Finished successfully', tone: 'safe'}
  if (rec.status === 'cancelled') return {title: 'You cancelled this run', tone: 'info'}
  if (rec.status === 'skipped') return {title: 'Skipped', tone: 'info'}
  return {title: describeError(rec.errorCode), tone: 'err'}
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

  const head = rec && !running ? headline(rec) : null
  const changes = script ? scriptSafety(script) === 'changes' : false

  return (
    <section aria-labelledby="run-title" className="flex flex-col gap-4">
      <ViewHeader id="run-title" title={rec?.scriptName || title || 'Run'} onBack={nav.back} />

      <div className="flex flex-col gap-3" aria-live="polite">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <StatusStamp status={rec?.status ?? 'running'} dryRun={rec?.dryRun} />
          {rec?.dryRun && rec.status !== 'success' && <span className="text-[12px] font-medium text-accent">Dry run</span>}
          {script && !rec?.dryRun && <SafetyTag safety={scriptSafety(script)} size="sm" />}
          {rec && rec.status !== 'running' && <span className="text-[12px] text-muted tabular-nums">{formatDuration(rec.durationMs)}</span>}
        </div>
        {rec?.targetHost && (
          <p className="m-0 flex min-w-0 items-center gap-1.5 text-[12px] text-muted" title={rec.targetUrl || rec.targetHost}>
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="shrink-0">{running ? 'Running on' : 'Ran on'}</span>
            <span className="min-w-0 truncate font-semibold text-fg">{rec.targetHost}</span>
          </p>
        )}

        {running ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface px-4 py-4 shadow-[var(--shadow-sheet)]">
            <div className="h-1 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full w-1/3 animate-[lc-indeterminate_1.4s_cubic-bezier(0.65,0,0.35,1)_infinite] rounded-full bg-accent-fill" />
            </div>
            <p className="m-0 text-[13px] text-muted">
              {rec ? 'Running on the page. Keep the tab open; you can keep working in other tabs.' : 'Starting… checking the page and permissions.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Button variant="danger" onClick={onCancel} disabled={cancelling || !rec}>
                <Square className="fill-current" aria-hidden="true" />
                {cancelling ? 'Stopping…' : 'Cancel run'}
              </Button>
              {changes && !rec?.dryRun && <span className="text-[12px] text-muted">Stops after the current step. Finished steps stay done.</span>}
            </div>
          </div>
        ) : (
          head && (
            <Notice tone={head.tone} title={head.title} role={head.tone === 'err' ? 'alert' : undefined}>
              {head.tone === 'err' && (ADVICE[rec!.errorCode ?? ''] ?? 'Try again. If it keeps failing, copy the technical details below for your Kantah admin.')}
              {rec!.status === 'cancelled' &&
                (changes && !rec!.dryRun
                  ? `Steps that finished before you cancelled stay done on ${rec!.targetHost || 'the page'}. Check the page before running again.`
                  : 'Nothing else runs. Website data stays as it is.')}
            </Notice>
          )
        )}
      </div>

      {rec && rec.status === 'success' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[12px] font-semibold text-muted">Result{rec.resultTruncated ? ' (shortened)' : ''}</h3>
            <Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(formatResult(rec.result)).then(() => toast('ok', 'Result copied.'))}>
              <Copy aria-hidden="true" />
              Copy
            </Button>
          </div>
          <pre className={preCls}>{formatResult(rec.result)}</pre>
        </div>
      )}

      {!running && script && (
        <div className="grid grid-cols-2 gap-2">
          {changes || rec?.dryRun ? (
            <>
              <Button variant={rec?.dryRun && rec.status === 'success' ? 'secondary' : 'primary'} onClick={() => run(script, {dryRun: true})}>
                <FlaskConical aria-hidden="true" />
                Dry run again
              </Button>
              <Button variant={rec?.dryRun && rec.status === 'success' ? 'primary' : 'secondary'} onClick={() => run(script)}>
                <Play className="fill-current" aria-hidden="true" />
                {rec?.dryRun ? 'Run for real' : 'Run again'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" onClick={() => run(script)}>
                <Play className="fill-current" aria-hidden="true" />
                Run again
              </Button>
              <Button onClick={() => nav.go({kind: 'script', id: script.id})}>Script details</Button>
            </>
          )}
        </div>
      )}

      {rec && (
        <Disclosure summary="Technical details" hint={rec.logs.length ? `${rec.logs.length} log line${rec.logs.length === 1 ? '' : 's'}` : undefined}>
          <Facts
            items={[
              {label: 'Page', value: <span className="break-all">{rec.targetUrl || rec.targetHost || '—'}</span>},
              {label: 'Started', value: formatDateTime(rec.startedAt)},
              {label: 'Started from', value: `${TRIGGER[rec.trigger]}${rec.scriptRevision != null ? ` · revision ${rec.scriptRevision}` : ' · unsaved code'}`},
              {label: 'Counted', value: rec.charged ? 'Yes, 1 run' : 'No'}
            ]}
          />
          {rec.error && (
            <div className="flex flex-col gap-1">
              <h4 className="m-0 text-[12px] font-semibold text-muted">Error message{rec.errorCode ? ` (${rec.errorCode})` : ''}</h4>
              <pre className={`${preCls} text-err`}>{rec.error}</pre>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <h4 className="m-0 text-[12px] font-semibold text-muted">Log</h4>
            {rec.logs.length === 0 ? (
              <p className="m-0 text-[12px] text-muted">{running ? 'Log lines appear when the run finishes.' : 'The script didn’t log anything.'}</p>
            ) : (
              <ol className={`${preCls} list-none`}>
                {rec.logs.map((l, i) => (
                  <li key={i} className={l.level === 'error' ? 'text-err' : l.level === 'warn' ? 'font-semibold' : ''}>
                    <span className="text-faint">{new Date(l.at).toLocaleTimeString()} </span>
                    {l.level === 'warn' && <span className="sr-only">Warning: </span>}
                    {l.message}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Disclosure>
      )}
    </section>
  )
}
