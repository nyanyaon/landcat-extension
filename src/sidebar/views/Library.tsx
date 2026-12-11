import React, {useMemo, useState} from 'react'
import {ArchiveX, CheckSquare, Clock, CloudOff, Inbox, Link2, PackagePlus, Play, Power, PowerOff, RefreshCw, Search, Star, Trash2, TriangleAlert, Upload, X} from 'lucide-react'
import {attentionReasons, codeSafety, patternSite, scriptSafety, type Safety} from '../../lib/safety'
import {deleteScripts, isFromLandcat, patchScripts} from '../../lib/storage'
import {matchesUrlPattern} from '../../lib/url-match'
import type {RunRecord, Script} from '../../lib/types'
import {assignedEmptyReason, assignmentOf, type Assignment} from '../../lib/landcat/health'
import {offerToCandidate, type Offer} from '../../lib/landcat/sync'
import {Badge, LegacyBadge, SafetyTag, StatusStamp} from '../../ui/badges'
import Button, {IconButton, TextButton} from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {inputCls} from '../../ui/Field'
import {formatAgo} from '../../ui/format'
import {useHistory, useLibraryDiff, useScripts} from '../../ui/hooks'
import {EmptyState, Menu, SectionTitle, Segmented} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {hostOf, LinkAttention, useLinkActions} from '../components/LinkStatus'
import {exportScripts} from '../download'
import {useNav, useRunAction, useTarget} from '../nav'

type Filter = 'all' | 'favorites' | 'safe' | 'attention'

type Row = {script: Script; safety: Safety; attention: string[]; lastRun?: RunRecord; here: boolean; assignment: Exclude<Assignment, 'available'>; offer: Offer | null}

export default function Library() {
  const {value: scripts, loaded} = useScripts()
  const {value: history} = useHistory()
  const {link, snapshot, diff} = useLibraryDiff()
  const linkActions = useLinkActions(link, diff)
  const target = useTarget()
  const nav = useNav()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const rows = useMemo<Row[]>(() => {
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
        assignment: assignmentOf(s, diff, link?.origin),
        offer: diff?.offers.find((o) => o.existing?.id === s.id) ?? null
      }
    })
  }, [scripts, history, target, diff, link])

  // Assigned on LandCat, not installed here yet: listed with a review action, never installed silently.
  const available = useMemo(() => {
    if (!diff || !link || link.status !== 'connected') return []
    const q = query.trim().toLowerCase()
    return diff.offers.filter((o) => o.status === 'new' && (!q || `${o.entry.name} ${o.entry.description} ${o.entry.urlPattern}`.toLowerCase().includes(q)))
  }, [diff, link, query])
  const reviewOne = (o: Offer) => {
    if (link) nav.go({kind: 'review', candidates: [offerToCandidate(o, link.origin)], origin: `Akun LandCat · ${hostOf(link.origin)}`})
  }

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

  // Scripts from the paired account and legacy installs are listed apart: they don't carry the same trust.
  const sections = useMemo(() => {
    const fromAccount = visible.filter((r) => r.assignment !== 'legacy')
    const legacy = visible.filter((r) => r.assignment === 'legacy')
    return [
      {id: 'account', title: 'Dari akun LandCat', rows: fromAccount},
      {id: 'legacy', title: 'Lama · bukan dari LandCat', rows: legacy}
    ].filter((sec) => sec.rows.length > 0)
  }, [visible])

  const titled = sections.length > 1 || (filter === 'all' && !selecting && available.length > 0)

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

  const availableList =
    available.length > 0 ? (
      <div className="flex flex-col gap-1.5">
        <SectionTitle id="lib-available">Ditugaskan, belum dipasang</SectionTitle>
        <ul aria-labelledby="lib-available" className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-[var(--shadow-sheet)]">
          {available.map((o) => (
            <OfferRow key={o.entry.id} offer={o} onReview={() => reviewOne(o)} />
          ))}
        </ul>
      </div>
    ) : null

  if (!loaded) return <div className="h-20 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />

  return (
    <section aria-labelledby="lib-title" className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h2 id="lib-title" className="m-0 mr-auto text-[17px] font-semibold tracking-[-0.015em]">
          My scripts
        </h2>
        <Menu
          label="More library actions"
          items={[
            {label: 'Export all scripts', icon: <Upload />, onSelect: () => exportScripts(scripts), disabled: scripts.length === 0},
            'sep',
            {label: 'Select several', icon: <CheckSquare />, onSelect: () => setSelecting(true), disabled: scripts.length === 0}
          ]}
        />
      </div>

      <LinkAttention />

      {scripts.length === 0 ? (
        available.length > 0 ? (
          availableList
        ) : link && link.status === 'connected' ? (
          <AssignedEmpty reason={assignedEmptyReason(link, snapshot)} syncing={linkActions.busy === 'sync'} onSync={() => void linkActions.sync()} />
        ) : (
          <EmptyState
            icon={<Inbox />}
            title="No scripts yet"
            actions={
              link ? undefined : (
                <Button variant="primary" onClick={() => nav.go({kind: 'landcat'})}>
                  <Link2 aria-hidden="true" />
                  Hubungkan akun LandCat
                </Button>
              )
            }
          >
            {link
              ? 'Scripts your Kantah assigns to your LandCat account appear here for review. Reconnect this browser to receive them again.'
              : 'Scripts come only from your Kantah, through your LandCat account. Connect this browser to receive the scripts assigned to you. Nothing runs until you press Run.'}
          </EmptyState>
        )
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

          {filter === 'all' && !selecting && availableList}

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
            <div className="flex flex-col gap-3">
              {sections.map((sec) => (
                <div key={sec.id} className="flex flex-col gap-1.5">
                  {titled && <SectionTitle id={`lib-${sec.id}`}>{sec.title}</SectionTitle>}
                  <ul
                    {...(titled ? {'aria-labelledby': `lib-${sec.id}`} : {'aria-label': 'Scripts'})}
                    className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-[var(--shadow-sheet)]"
                  >
                    {sec.rows.map((r) => (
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
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ScriptRow({
  row: {script: s, safety, attention, lastRun, here, assignment, offer},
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
  const version = s.source.kind === 'remote' && isFromLandcat(s.source) ? s.source.version : undefined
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
          {version && <span className="text-[12px] text-faint tabular-nums">v{version}</span>}
          {assignment === 'update' && (
            <Badge tone="accent" icon={RefreshCw} title={`Versi ${offer?.entry.version ?? 'baru'} siap ditinjau. Versi ${version ?? 'terpasang'} tetap dipakai sampai Anda menyetujuinya.`}>
              Pembaruan tersedia
            </Badge>
          )}
          {!isFromLandcat(s.source) && <LegacyBadge />}
          {assignment === 'withdrawn' && (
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

/** Assigned on LandCat but not installed here. The only action is review; nothing installs from the list. */
function OfferRow({offer: {entry: e}, onReview}: {offer: Offer; onReview: () => void}) {
  const safety = codeSafety(e.code)
  const nameId = `offer-${e.id}`
  return (
    <li aria-labelledby={nameId} className="flex items-start gap-3 border-t border-border px-3.5 py-3 first:border-t-0">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p id={nameId} className="m-0 truncate text-[14px] leading-snug font-semibold">
          {e.name}
        </p>
        {e.description.trim() && <p className="m-0 line-clamp-2 text-[12.5px] leading-snug text-muted">{e.description}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <SafetyTag safety={safety} size="sm" />
          <span className="min-w-0 truncate text-[12px] text-muted" title={e.urlPattern || 'Runs on any page'}>
            {patternSite(e.urlPattern)}
          </span>
          <Badge tone="neutral" icon={PackagePlus} title={`Dari ${e.publisher}. Belum ada di browser ini; tinjau kodenya sebelum dipasang.`}>
            Belum dipasang · v{e.version}
          </Badge>
        </div>
      </div>
      <Button className="shrink-0" onClick={onReview} aria-label={`Tinjau ${e.name}`}>
        Tinjau
      </Button>
    </li>
  )
}

const EMPTY: Record<ReturnType<typeof assignedEmptyReason>, {icon: typeof Inbox; title: string; body: string}> = {
  'never-synced': {icon: Clock, title: 'Belum sinkron', body: 'Daftar skrip tersedia belum diambil dari LandCat. Biasanya berjalan sendiri sesaat setelah terhubung.'},
  offline: {icon: CloudOff, title: 'LandCat tidak bisa dihubungi', body: 'Daftar skrip tersedia belum bisa diambil. Periksa koneksi internet, lalu coba sinkronkan lagi.'},
  failed: {icon: TriangleAlert, title: 'Daftar skrip belum bisa diambil', body: 'Sinkron terakhir gagal, jadi belum ada skrip yang bisa ditinjau. Penjelasannya ada di Akun LandCat.'},
  'none-assigned': {
    icon: Inbox,
    title: 'Belum ada skrip yang ditugaskan',
    body: 'Skrip yang ditugaskan Kantah ke akun LandCat Anda muncul di sini untuk ditinjau. Jika Anda menunggu skrip, minta admin Kantah menugaskannya di LandCat web.'
  }
}

/** Empty assigned library, saying which empty it is. Failed syncs carry their action in the notice above. */
function AssignedEmpty({reason, syncing, onSync}: {reason: ReturnType<typeof assignedEmptyReason>; syncing: boolean; onSync: () => void}) {
  const e = EMPTY[reason]
  const Icon = e.icon
  return (
    <EmptyState
      icon={<Icon />}
      title={e.title}
      actions={
        reason === 'never-synced' || reason === 'none-assigned' ? (
          <Button variant={reason === 'never-synced' ? 'primary' : 'secondary'} onClick={onSync} disabled={syncing}>
            <RefreshCw aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : ''} />
            {syncing ? 'Menyinkronkan…' : reason === 'never-synced' ? 'Sinkronkan sekarang' : 'Periksa lagi'}
          </Button>
        ) : undefined
      }
    >
      {e.body}
    </EmptyState>
  )
}
