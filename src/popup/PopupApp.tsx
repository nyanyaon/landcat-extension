import React, {useEffect, useMemo, useState} from 'react'
import {AlertTriangle, CheckCircle2, ExternalLink, FlaskConical, Loader2, PanelRight, Play, Search, Square, XCircle} from 'lucide-react'
import iconUrl from '../images/icons/icon-64.png'
import {describeError} from '../lib/errors'
import {patternSite} from '../lib/safety'
import {ensureMigrated} from '../lib/storage'
import {matchesUrlPattern} from '../lib/url-match'
import type {RunRecord, Script} from '../lib/types'
import Button, {IconButton} from '../ui/Button'
import {inputCls} from '../ui/Field'
import {formatDuration, formatResult} from '../ui/format'
import {useApplyTheme, useScripts, useSettings, useTargetTab, type TargetTab} from '../ui/hooks'
import {cancelRun, preflight, startRun} from '../ui/run-client'

// Called synchronously from a click so the browser sees the user gesture.
function openSidePanel(tabId?: number) {
  try {
    if (chrome.sidePanel?.open && tabId != null) {
      void chrome.sidePanel.open({tabId}).finally(() => window.close())
      return
    }
    // @ts-expect-error — Firefox
    if (typeof browser !== 'undefined') void browser.sidebarAction.open()
  } catch (err) {
    console.error(err)
  }
  window.close()
}

type RunState = {scriptId: string; runId: string; record: RunRecord | null; error?: string}

export default function PopupApp() {
  const {value: scripts, loaded} = useScripts()
  const target = useTargetTab()
  const {settings} = useSettings()
  useApplyTheme(settings.theme)
  const [query, setQuery] = useState('')
  const [run, setRun] = useState<RunState | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    void ensureMigrated()
  }, [])

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = (s: Script) => !!target && !!s.urlPattern && matchesUrlPattern(s.urlPattern, target.url)
    return scripts
      .filter((s) => s.enabled && (!q || `${s.name} ${s.description}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(matches(b)) - Number(matches(a)) || Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name))
      .map((s) => ({script: s, here: matches(s)}))
  }, [scripts, query, target])

  function go(script: Script, dryRun = false) {
    if (!target) return
    setConfirming(null)
    // activeTab is granted by opening this popup, so no extra host prompt here.
    const {runId, done} = startRun({trigger: 'popup', target, scriptId: script.id, dryRun})
    setRun({scriptId: script.id, runId, record: null})
    done.then(
      (record) => setRun((r) => (r && r.runId === runId ? {...r, record} : r)),
      (err) => setRun((r) => (r && r.runId === runId ? {...r, error: err instanceof Error ? err.message : String(err)} : r))
    )
  }

  function onRun(script: Script, dryRun = false) {
    const check = preflight(script.urlPattern, target)
    if (check.blocked) return
    if (check.warnings.length > 0 && confirming !== script.id + (dryRun ? ':dry' : '')) {
      setConfirming(script.id + (dryRun ? ':dry' : ''))
      return
    }
    go(script, dryRun)
  }

  const blocked = preflight('', target).blocked

  return (
    <>
      <header className="flex items-center gap-2">
        <img className="size-7 rounded-md bg-[#f4f1e8] p-[2px]" src={iconUrl} alt="" />
        <h1 className="m-0 text-sm font-bold">LandCat</h1>
        <IconButton variant="ghost" className="ml-auto" label="Open the full manager" onClick={() => openSidePanel(target?.tabId)}>
          <PanelRight className="size-3.5" />
        </IconButton>
      </header>

      <TargetLine target={target} blocked={blocked} />

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <label htmlFor="popup-search" className="sr-only">
          Search scripts
        </label>
        <input id="popup-search" type="search" className={`${inputCls} py-1 pl-7 text-[12px]`} placeholder="Search scripts…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {!loaded ? (
        <div className="flex items-center justify-center gap-1.5 py-6 text-xs text-muted" aria-busy="true">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Loading…
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-5 text-center text-[12px] text-muted">
          {scripts.length === 0 ? 'No scripts yet. Scripts assigned to your LandCat account appear here after you install them from the side panel.' : query ? 'No scripts match your search.' : 'All scripts are disabled.'}
          <Button onClick={() => openSidePanel(target?.tabId)}>
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Open manager
          </Button>
        </div>
      ) : (
        <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0 pr-0.5">
          {list.map(({script: s, here}) => {
            const active = run?.scriptId === s.id ? run : null
            const busy = !!active && !active.record && !active.error
            const check = preflight(s.urlPattern, target)
            const askingDry = confirming === s.id + ':dry'
            const asking = confirming === s.id || askingDry
            return (
              <li key={s.id} className="rounded-md border border-border bg-surface p-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-[12px] font-semibold">{s.name}</p>
                    <p className={`m-0 mt-0.5 truncate text-[10px] ${here ? 'text-accent' : 'text-muted'}`}>{here ? 'Matches this page' : patternSite(s.urlPattern)}</p>
                  </div>
                  {busy ? (
                    <Button variant="danger" size="sm" onClick={() => cancelRun(active!.runId)}>
                      <Square className="size-3" aria-hidden="true" />
                      Cancel
                    </Button>
                  ) : (
                    <div className="flex gap-1">
                      <IconButton size="sm" label={`Dry run ${s.name}`} disabled={!!check.blocked} onClick={() => onRun(s, true)}>
                        <FlaskConical className="size-3" />
                      </IconButton>
                      <Button size="sm" variant="primary" disabled={!!check.blocked} onClick={() => onRun(s)} aria-label={`Run ${s.name}`}>
                        <Play className="size-3" aria-hidden="true" />
                        Run
                      </Button>
                    </div>
                  )}
                </div>

                {asking && (
                  <div role="alert" className="mt-2 flex flex-col gap-1.5 border-t border-border pt-2 text-[11px]">
                    {check.warnings.map((w) => (
                      <p key={w} className="m-0 flex items-start gap-1 text-warn">
                        <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden="true" />
                        {w}
                      </p>
                    ))}
                    <div className="flex gap-1">
                      <Button size="sm" variant="primary" onClick={() => go(s, askingDry)}>
                        {askingDry ? 'Dry run' : 'Run'} on {target?.host}
                      </Button>
                      <Button size="sm" onClick={() => setConfirming(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {active && (active.record || active.error) && <RunSummary record={active.record} error={active.error} />}
                {busy && (
                  <p className="m-0 mt-1.5 flex items-center gap-1 text-[11px] text-muted" aria-live="polite">
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    Running on {target?.host}… it keeps going if you close this popup.
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <footer className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted">
        <span>{scripts.length} saved</span>
        <button type="button" className="inline-flex cursor-pointer items-center gap-1 rounded text-muted hover:text-fg" onClick={() => openSidePanel(target?.tabId)}>
          History & editing
          <ExternalLink className="size-3" aria-hidden="true" />
        </button>
      </footer>
    </>
  )
}

function TargetLine({target, blocked}: {target: TargetTab | null; blocked: string | null}) {
  return (
    <p className="m-0 flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[11px]" title={target?.url}>
      <span className="text-muted">Target</span>
      <span className={`min-w-0 flex-1 truncate font-medium ${blocked ? 'text-warn' : 'text-fg'}`}>{blocked ? blocked : target?.host || '—'}</span>
    </p>
  )
}

function RunSummary({record, error}: {record: RunRecord | null; error?: string}) {
  const [expanded, setExpanded] = useState(false)
  if (!record) {
    return (
      <p role="alert" className="m-0 mt-2 border-t border-border pt-2 text-[11px] text-err">
        {error}
      </p>
    )
  }
  const ok = record.status === 'success'
  const body = ok ? formatResult(record.result) : record.error ?? describeError(record.errorCode)
  return (
    <div className="mt-2 flex flex-col gap-1 border-t border-border pt-2 text-[11px]" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 ${ok ? 'text-ok' : 'text-err'}`}>
          {ok ? <CheckCircle2 className="size-3" aria-hidden="true" /> : <XCircle className="size-3" aria-hidden="true" />}
          {ok ? (record.dryRun ? 'Dry run finished' : 'Success') : describeError(record.errorCode)}
        </span>
        <span className="text-muted">{formatDuration(record.durationMs)}</span>
        <button type="button" className="ml-auto cursor-pointer rounded text-muted hover:text-fg" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Less' : 'More'}
        </button>
      </div>
      <pre
        className={`m-0 overflow-auto rounded border border-border bg-surface-2 p-1.5 font-mono text-[10px] leading-[1.45] break-words whitespace-pre-wrap ${ok ? '' : 'text-err'} ${
          expanded ? 'max-h-48' : 'max-h-16'
        }`}
      >
        {body}
      </pre>
      {record.logs.length > 0 && expanded && (
        <pre className="m-0 max-h-32 overflow-auto rounded border border-border bg-surface-2 p-1.5 font-mono text-[10px] leading-[1.45] whitespace-pre-wrap">
          {record.logs.map((l) => l.message).join('\n')}
        </pre>
      )}
    </div>
  )
}
