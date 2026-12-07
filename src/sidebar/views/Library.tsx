import React, {useMemo, useRef, useState} from 'react'
import {Download, FileUp, LayoutTemplate, Pencil, Play, Plus, Power, PowerOff, Search, Star, Trash2, Upload, Zap} from 'lucide-react'
import {parseBundle} from '../../lib/bundle'
import {deleteScripts, patchScripts} from '../../lib/storage'
import {templateUpdates} from '../../lib/templates'
import {matchesUrlPattern} from '../../lib/url-match'
import type {RunRecord, Script} from '../../lib/types'
import {Badge, RunStatusBadge} from '../../ui/badges'
import Button, {IconButton} from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {inputCls, SelectField} from '../../ui/Field'
import {formatAgo} from '../../ui/format'
import {useHistory, useScripts} from '../../ui/hooks'
import {useToast} from '../../ui/Toast'
import Cheatsheet from '../components/Cheatsheet'
import {exportScripts} from '../download'
import {useNav, useRunAction, useTarget} from '../nav'

type Filter = 'all' | 'here' | 'favorites' | 'enabled' | 'disabled' | 'auto' | 'updates'
type Sort = 'name' | 'updated' | 'recent-run'

const NEW_DRAFT = {name: '', description: '', urlPattern: '', code: '// Read something from the page and return it.\nreturn document.title'}

export default function Library() {
  const {value: scripts, loaded} = useScripts()
  const {value: history} = useHistory()
  const target = useTarget()
  const nav = useNav()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('name')
  const [tag, setTag] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const lastRun = useMemo(() => {
    const m = new Map<string, RunRecord>()
    for (const r of history) if (r.scriptId && !m.has(r.scriptId)) m.set(r.scriptId, r)
    return m
  }, [history])

  const updates = useMemo(() => new Set(templateUpdates(scripts).map((u) => u.script.id)), [scripts])
  const allTags = useMemo(() => Array.from(new Set(scripts.flatMap((s) => s.tags))).sort(), [scripts])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = scripts.filter((s) => {
      if (q && !`${s.name} ${s.description} ${s.urlPattern} ${s.tags.join(' ')}`.toLowerCase().includes(q)) return false
      if (tag && !s.tags.includes(tag)) return false
      switch (filter) {
        case 'here':
          return !!target && !!s.urlPattern && matchesUrlPattern(s.urlPattern, target.url)
        case 'favorites':
          return s.favorite
        case 'enabled':
          return s.enabled
        case 'disabled':
          return !s.enabled
        case 'auto':
          return s.autoRun.enabled
        case 'updates':
          return updates.has(s.id)
        default:
          return true
      }
    })
    list.sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
      if (sort === 'updated') return b.updatedAt - a.updatedAt
      if (sort === 'recent-run') return (lastRun.get(b.id)?.startedAt ?? 0) - (lastRun.get(a.id)?.startedAt ?? 0)
      return a.name.localeCompare(b.name)
    })
    return list
  }, [scripts, query, tag, filter, sort, target, updates, lastRun])

  const selectedScripts = scripts.filter((s) => selected.has(s.id))
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.id))

  async function bulkDelete() {
    const n = selectedScripts.length
    const ok = await confirm({
      title: `Delete ${n} script${n === 1 ? '' : 's'}?`,
      body: 'Deleted scripts cannot be recovered unless you exported them. Run history is kept.',
      confirmLabel: 'Delete',
      tone: 'danger'
    })
    if (!ok) return
    await deleteScripts(selectedScripts.map((s) => s.id))
    setSelected(new Set())
    toast('ok', `Deleted ${n} script${n === 1 ? '' : 's'}.`)
  }

  async function bulkEnable(enabled: boolean) {
    await patchScripts(Array.from(selected), {enabled})
    toast('ok', `${enabled ? 'Enabled' : 'Disabled'} ${selected.size} script${selected.size === 1 ? '' : 's'}.`)
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const preview = await parseBundle(await file.text(), scripts)
      nav.go({kind: 'bundle', preview, fileName: file.name})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    }
  }

  if (!loaded) return <div className="h-20 animate-pulse rounded-md border border-border bg-surface" aria-busy="true" />

  return (
    <section aria-labelledby="lib-title" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <h2 id="lib-title" className="m-0 mr-auto text-sm font-semibold">
          Scripts <span className="font-normal text-muted">{scripts.length}</span>
        </h2>
        <IconButton label="Import from file (.json export)" onClick={() => fileRef.current?.click()}>
          <FileUp className="size-3.5" />
        </IconButton>
        <Button onClick={() => nav.go({kind: 'import'})}>
          <Download className="size-3.5" aria-hidden="true" />
          Import
        </Button>
        <Button variant="primary" onClick={() => nav.go({kind: 'edit', draft: NEW_DRAFT})}>
          <Plus className="size-3.5" aria-hidden="true" />
          New
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} aria-hidden="true" tabIndex={-1} />
      </div>

      {scripts.length === 0 ? (
        <EmptyLibrary />
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
              <label htmlFor="lib-search" className="sr-only">
                Search scripts
              </label>
              <input
                id="lib-search"
                type="search"
                placeholder="Search name, pattern, tag…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={`${inputCls} pl-7`}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <SelectField
                label="Show"
                hideLabel
                value={filter}
                onValue={(v) => setFilter(v as Filter)}
                options={[
                  {value: 'all', label: 'All scripts'},
                  {value: 'here', label: 'Matching this page'},
                  {value: 'favorites', label: 'Favorites'},
                  {value: 'enabled', label: 'Enabled'},
                  {value: 'disabled', label: 'Disabled'},
                  {value: 'auto', label: 'Auto-run on'},
                  {value: 'updates', label: `Updates available (${updates.size})`}
                ]}
              />
              <SelectField
                label="Sort by"
                hideLabel
                value={sort}
                onValue={(v) => setSort(v as Sort)}
                options={[
                  {value: 'name', label: 'Sort: name'},
                  {value: 'updated', label: 'Sort: last edited'},
                  {value: 'recent-run', label: 'Sort: last run'}
                ]}
              />
            </div>
            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by tag">
                {allTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tag === t}
                    onClick={() => setTag(tag === t ? null : t)}
                    className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                      tag === t ? 'border-accent-fill bg-accent-fill text-white' : 'border-border text-muted hover:text-fg'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                className="size-3.5 cursor-pointer accent-accent-fill"
                checked={allVisibleSelected}
                onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((s) => s.id)))}
              />
              {selected.size > 0 ? `${selected.size} selected` : `Select (${visible.length} shown)`}
            </label>
            {selected.size > 0 && (
              <div className="ml-auto flex gap-1" role="group" aria-label="Bulk actions">
                <IconButton size="sm" label="Enable selected" onClick={() => bulkEnable(true)}>
                  <Power className="size-3" />
                </IconButton>
                <IconButton size="sm" label="Disable selected" onClick={() => bulkEnable(false)}>
                  <PowerOff className="size-3" />
                </IconButton>
                <IconButton size="sm" label="Export selected" onClick={() => exportScripts(selectedScripts)}>
                  <Upload className="size-3" />
                </IconButton>
                <IconButton size="sm" variant="danger" label="Delete selected" onClick={bulkDelete}>
                  <Trash2 className="size-3" />
                </IconButton>
              </div>
            )}
          </div>

          {visible.length === 0 ? (
            <p className="m-0 rounded-md border border-dashed border-border px-3 py-5 text-center text-[12px] text-muted">
              No scripts match these filters.{' '}
              <button
                type="button"
                className="cursor-pointer text-accent underline underline-offset-2"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                  setTag(null)
                }}
              >
                Clear filters
              </button>
            </p>
          ) : (
            <ul className="m-0 flex min-h-0 list-none flex-col gap-1.5 overflow-y-auto p-0 pr-0.5" aria-label="Scripts">
              {visible.map((s) => (
                <ScriptRow
                  key={s.id}
                  script={s}
                  selected={selected.has(s.id)}
                  onSelect={() => toggleSelect(s.id)}
                  lastRun={lastRun.get(s.id)}
                  hasUpdate={updates.has(s.id)}
                  matchesHere={!!target && !!s.urlPattern && matchesUrlPattern(s.urlPattern, target.url)}
                  onRun={() => run(s)}
                  onEdit={() => nav.go({kind: 'edit', draft: s})}
                />
              ))}
            </ul>
          )}
        </>
      )}
      <Cheatsheet />
    </section>
  )
}

function ScriptRow({
  script: s,
  selected,
  onSelect,
  lastRun,
  hasUpdate,
  matchesHere,
  onRun,
  onEdit
}: {
  script: Script
  selected: boolean
  onSelect: () => void
  lastRun?: RunRecord
  hasUpdate: boolean
  matchesHere: boolean
  onRun: () => void
  onEdit: () => void
}) {
  const nameId = `script-${s.id}`
  return (
    <li
      aria-labelledby={nameId}
      className={`flex items-start gap-2 rounded-md border bg-surface p-2 ${selected ? 'border-accent-fill' : 'border-border'} ${s.enabled ? '' : 'opacity-70'}`}
    >
      <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${s.name}`} className="mt-1 size-3.5 cursor-pointer accent-accent-fill" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={s.favorite}
            aria-label={s.favorite ? `Unfavorite ${s.name}` : `Favorite ${s.name}`}
            onClick={() => patchScripts([s.id], {favorite: !s.favorite})}
            className="cursor-pointer rounded text-muted hover:text-warn"
          >
            <Star className={`size-3.5 ${s.favorite ? 'fill-warn text-warn' : ''}`} />
          </button>
          <span id={nameId} className="truncate text-[13px] font-semibold">
            {s.name}
          </span>
        </div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-muted" title={s.urlPattern || 'No URL pattern'}>
          {s.urlPattern || 'any page'}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {matchesHere && <Badge tone="accent">Matches this page</Badge>}
          {!s.enabled && <Badge>Disabled</Badge>}
          {s.autoRun.enabled && (
            <Badge tone="accent" icon={Zap} title={s.autoRun.requireConfirm ? 'Auto-run asks before running' : 'Auto-runs on matching pages'}>
              Auto{s.autoRun.requireConfirm ? ' · ask' : ''}
              {s.autoRun.dryRun ? ' · dry' : ''}
            </Badge>
          )}
          {s.source.kind === 'remote' && s.source.trust === 'unsigned' && <Badge tone="warn">Unsigned source</Badge>}
          {hasUpdate && <Badge tone="warn">Update available</Badge>}
          {lastRun && (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted">
              <RunStatusBadge status={lastRun.status} />
              {formatAgo(lastRun.startedAt)}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
        <Button variant="primary" onClick={onRun} aria-label={`Run ${s.name}`}>
          <Play className="size-3.5" aria-hidden="true" />
          Run
        </Button>
        <IconButton label={`Edit ${s.name}`} onClick={onEdit}>
          <Pencil className="size-3.5" />
        </IconButton>
      </div>
    </li>
  )
}

function EmptyLibrary() {
  const nav = useNav()
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-dashed border-border-strong p-3.5">
      <p className="m-0 text-[13px] font-semibold">No scripts yet</p>
      <p className="m-0 text-[12px] leading-relaxed text-muted">
        Scripts are small pieces of JavaScript that read or fill the page you are on. Start from a template — the BPN ones cover Buku Tanah, Persil, Surat
        Ukur and Data Elektronik — or write your own.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="primary" onClick={() => nav.go({kind: 'tab', tab: 'templates'})}>
          <LayoutTemplate className="size-3.5" aria-hidden="true" />
          Browse templates
        </Button>
        <Button onClick={() => nav.go({kind: 'edit', draft: NEW_DRAFT})}>
          <Plus className="size-3.5" aria-hidden="true" />
          Write a script
        </Button>
        <Button onClick={() => nav.go({kind: 'import'})}>
          <Download className="size-3.5" aria-hidden="true" />
          Import
        </Button>
      </div>
    </div>
  )
}
