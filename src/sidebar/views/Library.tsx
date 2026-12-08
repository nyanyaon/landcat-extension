import React, {useMemo, useRef, useState} from 'react'
import {ArchiveX, CheckSquare, RefreshCw, Download, FileUp, FlaskConical, Inbox, Play, Plus, Power, PowerOff, Search, Star, Trash2, Upload, X} from 'lucide-react'
import {parseBundle} from '../../lib/bundle'
import {attentionReasons, patternSite, scriptSafety, type Safety} from '../../lib/safety'
import {deleteScripts, patchScripts} from '../../lib/storage'
import {addSamples} from '../../lib/samples'
import {matchesUrlPattern} from '../../lib/url-match'
import type {RunRecord, Script} from '../../lib/types'
import {offerToCandidate} from '../../lib/landcat/sync'
import {Badge, SafetyTag, StatusStamp} from '../../ui/badges'
import Button, {IconButton, TextButton} from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {inputCls} from '../../ui/Field'
import {formatAgo} from '../../ui/format'
import {useHistory, useLibraryDiff, useScripts} from '../../ui/hooks'
import {EmptyState, Menu, Notice, Segmented} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {useCreateScript} from '../components/CreateGate'
import {exportScripts} from '../download'
import {useNav, useRunAction, useTarget} from '../nav'

type Filter = 'all' | 'favorites' | 'safe' | 'attention'

type Row = {script: Script; safety: Safety; attention: string[]; lastRun?: RunRecord; here: boolean; landcat?: 'update' | 'withdrawn'}

export default function Library() {
  const {value: scripts, loaded} = useScripts()
  const {value: history} = useHistory()
  const {link, diff} = useLibraryDiff()
  const target = useTarget()
  const nav = useNav()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()
  const {create} = useCreateScript()
  const fileRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const rows = useMemo<Row[]>(() => {
    const updates = new Set(diff?.offers.filter((o) => o.status === 'update' && o.existing).map((o) => o.existing!.id))
    const withdrawn = new Set(diff?.withdrawn.map((s) => s.id))
    const last = new Map<string, RunRecord>()
    for (const r of history) if (r.scriptId && !last.has(r.scriptId)) last.set(r.scriptId, r)
    return scripts.map((s) => {
      const safety = scriptSafety(s)
      const lastRun = last.get(s.id)
      return {
        script: s,
        safety,
        lastRun,
        attention: attentionReasons(s, {safety, lastRun}).map((r) => r.text),
        here: !!target && !!s.urlPattern && matchesUrlPattern(s.urlPattern, target.url),
        landcat: updates.has(s.id) ? ('update' as const) : withdrawn.has(s.id) ? ('withdrawn' as const) : undefined
      }
    })
  }, [scripts, history, target, diff])

  const pending = diff && link ? diff.offers.filter((o) => o.status !== 'current') : []

  const counts = useMemo(
    () => ({
      all: rows.length,
      favorites: rows.filter((r) => r.script.favorite).length,
      safe: rows.filter((r) => r.safety === 'read-only').length,
      attention: rows.filter((r) => r.attention.length > 0).length
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows
      .filter(({script: s, safety, attention}) => {
        if (q && !`${s.name} ${s.description} ${s.urlPattern} ${s.tags.join(' ')}`.toLowerCase().includes(q)) return false
        if (filter === 'favorites') return s.favorite
        if (filter === 'safe') return safety === 'read-only'
        if (filter === 'attention') return attention.length > 0
        return true
      })
      .sort(
        (a, b) =>
          Number(b.here) - Number(a.here) ||
          Number(b.script.favorite) - Number(a.script.favorite) ||
          Number(b.script.enabled) - Number(a.script.enabled) ||
          a.script.name.localeCompare(b.script.name)
      )
  }, [rows, query, filter])

  const selectedScripts = scripts.filter((s) => selected.has(s.id))
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const endSelect = () => {
    setSelecting(false)
    setSelected(new Set())
  }

  async function bulkDelete() {
    const n = selectedScripts.length
    const ok = await confirm({
      title: `Delete ${n} script${n === 1 ? '' : 's'}?`,
      body: 'Deleted scripts can’t be recovered unless you exported them. Their run history is kept.',
      confirmLabel: 'Delete',
      tone: 'danger'
    })
    if (!ok) return
    await deleteScripts(selectedScripts.map((s) => s.id))
    endSelect()
    toast('ok', `Deleted ${n} script${n === 1 ? '' : 's'}.`)
  }

  async function bulkEnable(enabled: boolean) {
    await patchScripts(Array.from(selected), {enabled})
    toast('ok', `${enabled ? 'Turned on' : 'Turned off'} ${selected.size} script${selected.size === 1 ? '' : 's'}.`)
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

  if (!loaded) return <div className="h-20 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />

  return (
    <section aria-labelledby="lib-title" className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h2 id="lib-title" className="m-0 mr-auto text-[17px] font-semibold tracking-[-0.015em]">
          My scripts
        </h2>
        <Button size="sm" onClick={create}>
          <Plus aria-hidden="true" />
          Create script
        </Button>
        <Menu
          label="More library actions"
          items={[
            {label: 'Import from a link', icon: <Download />, onSelect: () => nav.go({kind: 'import'})},
            {label: 'Import from a file', icon: <FileUp />, onSelect: () => fileRef.current?.click()},
            {label: 'Export all scripts', icon: <Upload />, onSelect: () => exportScripts(scripts), disabled: scripts.length === 0},
            'sep',
            {label: 'Select several', icon: <CheckSquare />, onSelect: () => setSelecting(true), disabled: scripts.length === 0}
          ]}
        />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} aria-hidden="true" tabIndex={-1} />
      </div>

      {pending.length > 0 && link && (
        <Notice
          tone="info"
          title={`${pending.length} skrip dari LandCat menunggu tinjauan`}
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                nav.go({kind: 'review', candidates: pending.map((o) => offerToCandidate(o, link.origin)), origin: `Akun LandCat · ${new URL(link.origin).host}`})
              }
            >
              Tinjau
            </Button>
          }
        >
          Tidak ada yang dipasang atau diganti sebelum Anda menyetujuinya.
        </Notice>
      )}

      {scripts.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title="No scripts yet"
          actions={
            <>
              <Button
                variant="primary"
                onClick={async () => {
                  const n = await addSamples()
                  toast('ok', n === 1 ? 'Added 1 sample script.' : `Added ${n} sample scripts.`)
                }}
              >
                <FlaskConical aria-hidden="true" />
                Add sample scripts
              </Button>
              <Button onClick={() => nav.go({kind: 'import'})}>
                <Download aria-hidden="true" />
                Import from a link
              </Button>
            </>
          }
        >
          Add the two sample scripts to try LandCat safely, import scripts your office shares, or create your own. Nothing runs until you press Run.
        </EmptyState>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden="true" />
            <label htmlFor="lib-search" className="sr-only">
              Search scripts
            </label>
            <input
              id="lib-search"
              type="search"
              placeholder="Search scripts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`${inputCls} h-9 pl-9`}
            />
          </div>
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              {value: 'all', label: 'All', count: counts.all},
              {value: 'favorites', label: 'Favorites', count: counts.favorites},
              {value: 'safe', label: 'Safe', count: counts.safe},
              {value: 'attention', label: 'Requires attention', count: counts.attention}
            ]}
          />

          {selecting && (
            <div role="toolbar" aria-label="Selected scripts" className="flex h-10 items-center gap-1 rounded-xl border border-border bg-surface-2 pr-1 pl-3 text-[12.5px]">
              <span className="mr-auto font-medium">{selected.size === 0 ? 'Select scripts below' : `${selected.size} selected`}</span>
              <IconButton size="sm" label="Turn on selected" disabled={!selected.size} onClick={() => bulkEnable(true)}>
                <Power />
              </IconButton>
              <IconButton size="sm" label="Turn off selected" disabled={!selected.size} onClick={() => bulkEnable(false)}>
                <PowerOff />
              </IconButton>
              <IconButton size="sm" label="Export selected" disabled={!selected.size} onClick={() => exportScripts(selectedScripts)}>
                <Upload />
              </IconButton>
              <IconButton size="sm" label="Delete selected" disabled={!selected.size} onClick={bulkDelete} className="text-err">
                <Trash2 />
              </IconButton>
              <IconButton size="sm" label="Stop selecting" onClick={endSelect}>
                <X />
              </IconButton>
            </div>
          )}

          {visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-[13px] text-muted">
              {filter === 'attention' && !query ? 'Nothing needs your attention right now.' : 'No scripts match.'}{' '}
              <TextButton
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                Show all scripts
              </TextButton>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-[var(--shadow-sheet)]" aria-label="Scripts">
              {visible.map((r) => (
                <ScriptRow
                  key={r.script.id}
                  row={r}
                  selecting={selecting}
                  selected={selected.has(r.script.id)}
                  onSelect={() => toggleSelect(r.script.id)}
                  onOpen={() => nav.go({kind: 'script', id: r.script.id})}
                  onRun={() => run(r.script)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

function ScriptRow({
  row: {script: s, safety, attention, lastRun, here, landcat},
  selecting,
  selected,
  onSelect,
  onOpen,
  onRun
}: {
  row: Row
  selecting: boolean
  selected: boolean
  onSelect: () => void
  onOpen: () => void
  onRun: () => void
}) {
  const nameId = `script-${s.id}`
  const purpose = s.description.trim() || (safety === 'changes' ? 'Changes records on the page.' : 'Reads data from the page.')
  return (
    <li
      aria-labelledby={nameId}
      className={`group relative flex items-start gap-3 border-t border-border px-3.5 py-3 first:border-t-0 transition-colors hover:bg-surface-2/60 ${selected ? 'bg-accent-soft/60' : ''}`}
    >
      {selecting && (
        <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${s.name}`} className="relative z-10 mt-1 size-4 shrink-0 cursor-pointer" />
      )}
      <div className={`flex min-w-0 flex-1 flex-col gap-1 ${s.enabled ? '' : 'opacity-60'}`}>
        <div className="flex items-center gap-1.5">
          {s.favorite && <Star className="size-3.5 shrink-0 fill-current text-faint" aria-label="Favorite" />}
          <button
            type="button"
            id={nameId}
            onClick={selecting ? onSelect : onOpen}
            className="min-w-0 cursor-pointer truncate text-left text-[14px] leading-snug font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
            aria-label={selecting ? `Select ${s.name}` : `Open ${s.name}`}
          >
            {s.name}
          </button>
        </div>
        <p className="m-0 line-clamp-2 text-[12.5px] leading-snug text-muted">{purpose}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <SafetyTag safety={safety} size="sm" />
          <span className="min-w-0 truncate text-[12px] text-muted" title={s.urlPattern || 'Runs on any page'}>
            {here ? <span className="font-medium text-accent">This page</span> : patternSite(s.urlPattern)}
          </span>
          {!s.enabled && <span className="text-[12px] text-muted">· Off</span>}
          {landcat === 'update' && (
            <Badge tone="accent" icon={RefreshCw}>
              Pembaruan tersedia
            </Badge>
          )}
          {landcat === 'withdrawn' && (
            <Badge tone="neutral" icon={ArchiveX}>
              Tidak lagi ditugaskan
            </Badge>
          )}
        </div>
        {(attention.some((a) => a !== 'Changes website data') || lastRun) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
            {lastRun && (
              <span className="inline-flex items-center gap-1.5">
                <StatusStamp status={lastRun.status} dryRun={lastRun.dryRun} />
                {formatAgo(lastRun.startedAt)}
              </span>
            )}
            {attention
              .filter((a) => a !== 'Changes website data' && a !== 'Last run failed')
              .map((a, i) => (
                <span key={a} className="font-medium text-fg">
                  {i > 0 && <span aria-hidden="true" className="mr-2 font-normal text-faint">·</span>}
                  {a}
                </span>
              ))}
          </div>
        )}
      </div>
      {!selecting && (
        <Button variant="primary" className="relative z-10 shrink-0" onClick={onRun} aria-label={`Run ${s.name}`} disabled={!s.enabled} title={s.enabled ? undefined : 'Turned off'}>
          <Play className="fill-current" aria-hidden="true" />
          Run
        </Button>
      )}
    </li>
  )
}
