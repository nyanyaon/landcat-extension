import React, {useMemo, useState} from 'react'
import {ChevronRight, History as HistoryIcon, Trash2} from 'lucide-react'
import {describeError} from '../../lib/errors'
import {clearHistory} from '../../lib/history'
import type {RunRecord} from '../../lib/types'
import {StatusStamp} from '../../ui/badges'
import {IconButton, TextButton} from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {formatDuration} from '../../ui/format'
import {useHistory, useSettings} from '../../ui/hooks'
import {EmptyState, Segmented} from '../../ui/kit'
import {useNav} from '../nav'

type Filter = 'all' | 'problems' | 'dry' | 'auto'

const PROBLEM = new Set(['error', 'timeout', 'blocked', 'skipped'])

function dayLabel(at: number): string {
  const d = new Date(at)
  const today = new Date()
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((start(today) - start(d)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})
}

const TRIGGER: Record<RunRecord['trigger'], string> = {
  sidebar: '',
  popup: 'from toolbar',
  page: 'from page panel',
  auto: 'automatic',
  'editor-test': 'test'
}

export default function History() {
  const {value: history, loaded} = useHistory()
  const {settings} = useSettings()
  const nav = useNav()
  const confirm = useConfirm()
  const [filter, setFilter] = useState<Filter>('all')

  const list = useMemo(
    () =>
      history.filter((r) => {
        if (filter === 'problems') return PROBLEM.has(r.status)
        if (filter === 'dry') return r.dryRun
        if (filter === 'auto') return r.trigger === 'auto'
        return true
      }),
    [history, filter]
  )

  const groups = useMemo(() => {
    const out: Array<{label: string; runs: RunRecord[]}> = []
    for (const r of list) {
      const label = dayLabel(r.startedAt)
      const g = out[out.length - 1]
      if (g && g.label === label) g.runs.push(r)
      else out.push({label, runs: [r]})
    }
    return out
  }, [list])

  const problems = history.filter((r) => PROBLEM.has(r.status)).length

  return (
    <section aria-labelledby="hist-title" className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h2 id="hist-title" className="m-0 mr-auto text-[17px] font-semibold tracking-[-0.015em]">
          History
        </h2>
        <IconButton
          label="Clear history"
          disabled={history.length === 0}
          onClick={async () => {
            if (await confirm({title: 'Clear run history?', body: 'Results and details of past runs are removed from this browser.', confirmLabel: 'Clear history', tone: 'danger'}))
              await clearHistory()
          }}
        >
          <Trash2 />
        </IconButton>
      </div>

      {history.length > 0 && (
        <Segmented
          label="Show runs"
          value={filter}
          onChange={setFilter}
          options={[
            {value: 'all', label: 'All'},
            {value: 'problems', label: 'Problems', count: problems},
            {value: 'dry', label: 'Dry runs'},
            {value: 'auto', label: 'Automatic'}
          ]}
        />
      )}

      {!loaded ? (
        <div className="h-16 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />
      ) : history.length === 0 ? (
        <EmptyState icon={<HistoryIcon />} title="No runs yet">
          Every run appears here, whether you start it, it starts from the page panel, or it runs automatically. Results stay on this device.
        </EmptyState>
      ) : list.length === 0 ? (
        <p className="m-0 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-[13px] text-muted">
          No runs match. <TextButton onClick={() => setFilter('all')}>Show all runs</TextButton>
        </p>
      ) : (
        groups.map((g) => (
          <div key={g.label} className="flex flex-col gap-1.5">
            <h3 className="m-0 pt-1 text-[12px] font-semibold text-muted">{g.label}</h3>
            <ul className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-[var(--shadow-sheet)]">
              {g.runs.map((r) => (
                <li key={r.id} className="border-t border-border first:border-t-0">
                  <button
                    type="button"
                    onClick={() => nav.go({kind: 'record', id: r.id})}
                    className="grid w-full cursor-pointer grid-cols-[92px_1fr_auto] items-start gap-x-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-2/60"
                  >
                    <span className="pt-px">
                      <StatusStamp status={r.status} dryRun={r.dryRun} fixed />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[13.5px] font-semibold">{r.scriptName}</span>
                      <span className="truncate text-[12px] text-muted">
                        {[r.targetHost || 'no page', TRIGGER[r.trigger], r.status !== 'running' ? formatDuration(r.durationMs) : 'in progress'].filter(Boolean).join(' · ')}
                      </span>
                      {r.errorCode && PROBLEM.has(r.status) && <span className="text-[12px] leading-snug text-err">{describeError(r.errorCode)}</span>}
                    </span>
                    <span className="flex items-center gap-1 pt-px text-[12px] text-muted tabular-nums">
                      {new Date(r.startedAt).toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'})}
                      <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {history.length > 0 && (
        <p className="m-0 text-center text-[12px] text-faint">The last {settings.historyLimit} runs are kept on this device. Page addresses are stored without query strings.</p>
      )}
    </section>
  )
}
