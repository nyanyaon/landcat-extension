import React, {useMemo, useState} from 'react'
import {FlaskConical, Trash2} from 'lucide-react'
import {clearHistory} from '../../lib/history'
import type {RunStatus} from '../../lib/types'
import {RunStatusBadge} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {SelectField} from '../../ui/Field'
import {formatAgo, formatDuration} from '../../ui/format'
import {useHistory, useSettings} from '../../ui/hooks'
import {useNav} from '../nav'

type Filter = 'all' | 'problems' | 'auto' | RunStatus

export default function History() {
  const {value: history, loaded} = useHistory()
  const {settings} = useSettings()
  const nav = useNav()
  const confirm = useConfirm()
  const [filter, setFilter] = useState<Filter>('all')

  const list = useMemo(
    () =>
      history.filter((r) => {
        if (filter === 'all') return true
        if (filter === 'problems') return r.status !== 'success' && r.status !== 'running'
        if (filter === 'auto') return r.trigger === 'auto'
        return r.status === filter
      }),
    [history, filter]
  )

  return (
    <section aria-labelledby="hist-title" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <h2 id="hist-title" className="m-0 mr-auto text-sm font-semibold">
          Run history <span className="font-normal text-muted">{history.length}</span>
        </h2>
        <Button
          variant="ghost"
          disabled={history.length === 0}
          onClick={async () => {
            if (await confirm({title: 'Clear run history?', body: 'Results and logs of past runs are removed from this browser.', confirmLabel: 'Clear', tone: 'danger'}))
              await clearHistory()
          }}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Clear
        </Button>
      </div>
      <p className="m-0 text-[11px] text-muted">The last {settings.historyLimit} runs are kept on this device. URLs are stored without query strings.</p>
      <SelectField
        label="Show runs"
        hideLabel
        value={filter}
        onValue={(v) => setFilter(v as Filter)}
        options={[
          {value: 'all', label: 'All runs'},
          {value: 'problems', label: 'Problems only'},
          {value: 'auto', label: 'Auto-runs'},
          {value: 'success', label: 'Successful'},
          {value: 'running', label: 'Running'}
        ]}
      />
      {!loaded ? (
        <div className="h-16 animate-pulse rounded-md border border-border bg-surface" aria-busy="true" />
      ) : list.length === 0 ? (
        <p className="m-0 rounded-md border border-dashed border-border px-3 py-5 text-center text-[12px] text-muted">
          {history.length === 0 ? 'No runs yet. Every run — manual, page panel or auto-run — is recorded here.' : 'No runs match this filter.'}
        </p>
      ) : (
        <ul className="m-0 flex min-h-0 list-none flex-col gap-1 overflow-y-auto p-0 pr-0.5">
          {list.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => nav.go({kind: 'record', id: r.id})}
                className="flex w-full cursor-pointer flex-col gap-1 rounded-md border border-border bg-surface px-2.5 py-2 text-left hover:border-border-strong"
              >
                <span className="flex items-center gap-1.5">
                  <RunStatusBadge status={r.status} />
                  {r.dryRun && <FlaskConical className="size-3 text-accent" aria-label="Dry run" />}
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{r.scriptName}</span>
                  <span className="shrink-0 text-[11px] text-muted">{formatAgo(r.startedAt)}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="min-w-0 flex-1 truncate">{r.targetHost || '—'}</span>
                  <span>{r.trigger === 'auto' ? 'auto' : r.trigger === 'page' ? 'page panel' : r.trigger === 'editor-test' ? 'test' : r.trigger}</span>
                  <span>·</span>
                  <span>{formatDuration(r.durationMs)}</span>
                </span>
                {r.error && <span className="truncate text-[11px] text-err">{r.error}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
