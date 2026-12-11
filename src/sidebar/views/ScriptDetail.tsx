import React, {useMemo} from 'react'
import {ChevronRight, FlaskConical, Play, SlidersHorizontal, Star, Trash2} from 'lucide-react'
import {attentionReasons, patternSite, scriptSafety} from '../../lib/safety'
import {deleteScript, isFromLandcat, patchScripts} from '../../lib/storage'
import {matchesUrlPattern} from '../../lib/url-match'
import {LegacyBadge, SafetyTag, StatusStamp, TrustBadge} from '../../ui/badges'
import Button, {IconButton} from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {Toggle} from '../../ui/Field'
import {formatAgo, formatDuration} from '../../ui/format'
import {isManagedScript} from '../../lib/landcat/sync'
import {useHistory, useLibraryDiff, useScripts} from '../../ui/hooks'
import {Disclosure, EmptyState, Facts, Menu, Notice, SectionTitle, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {hostOf} from '../components/LinkStatus'
import {useNav, useRunAction, useTarget} from '../nav'

export default function ScriptDetail({id}: {id: string}) {
  const {value: scripts, loaded} = useScripts()
  const {value: history} = useHistory()
  const nav = useNav()
  const target = useTarget()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()

  const {link, diff} = useLibraryDiff()
  const s = scripts.find((x) => x.id === id)
  const landcatUpdate = diff?.offers.find((o) => o.status === 'update' && o.existing?.id === id) ?? null
  const landcatWithdrawn = !!diff?.withdrawn.some((w) => w.id === id)
  const runs = useMemo(() => history.filter((r) => r.scriptId === id).slice(0, 5), [history, id])

  if (!loaded) return <div className="h-40 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />
  if (!s)
    return (
      <div className="flex flex-col gap-3">
        <ViewHeader title="Script" onBack={nav.back} />
        <EmptyState title="This script no longer exists">It may have been deleted in another window.</EmptyState>
      </div>
    )

  const safety = scriptSafety(s)
  const reasons = attentionReasons(s, {safety, lastRun: runs[0]}).filter((r) => r.id !== 'changes')
  const installedVersion = s.source.kind === 'remote' ? s.source.version : undefined
  const here = !!target && (!s.urlPattern || matchesUrlPattern(s.urlPattern, target.url))

  async function onDelete() {
    if (!s) return
    // Sync installs every assigned script, so deleting one that is still assigned only lasts until the next sync.
    const stillAssigned = !!link && link.status === 'connected' && isManagedScript(s, link.origin) && !landcatWithdrawn
    const ok = await confirm({
      title: `Delete “${s.name}”?`,
      body: stillAssigned
        ? 'Skrip ini masih terpasang di akun LandCat Anda, jadi dipasang lagi pada sinkron berikutnya. Pilih Lepas di Script Tersedia pada LandCat web agar tidak kembali. Riwayat run tetap disimpan.'
        : 'This can’t be undone. Export it first if you may need it again. Its run history is kept.',
      confirmLabel: 'Delete',
      tone: 'danger'
    })
    if (!ok) return
    await deleteScript(s.id)
    toast('ok', `Deleted “${s.name}”.`)
    nav.back()
  }

  return (
    <section aria-labelledby="sd-title" className="flex flex-col gap-5">
      <ViewHeader title="" onBack={nav.back}>
        <IconButton label={s.favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={s.favorite} onClick={() => patchScripts([s.id], {favorite: !s.favorite})}>
          <Star className={s.favorite ? 'fill-current text-fg' : ''} />
        </IconButton>
        <Menu
          label="More script actions"
          items={[
            {label: 'Run options', icon: <SlidersHorizontal />, onSelect: () => nav.go({kind: 'options', id: s.id})},
            'sep',
            {label: 'Delete', icon: <Trash2 />, tone: 'danger', onSelect: onDelete}
          ]}
        />
      </ViewHeader>

      <div className="-mt-3 flex flex-col items-start gap-2">
        <SafetyTag safety={safety} />
        <h2 id="sd-title" className="m-0 text-[19px] leading-tight font-semibold tracking-[-0.02em] text-balance">
          {s.name}
        </h2>
        <p className="m-0 text-[13.5px] leading-relaxed text-muted">{s.description.trim() || 'No description.'}</p>
      </div>

      {landcatUpdate && (
        <Notice tone="info" title="Pembaruan tertunda">
          Versi {landcatUpdate.entry.version} belum bisa dipasang{installedVersion ? `; versi ${installedVersion} tetap dipakai` : ''}. Sinkron berikutnya mencoba lagi.
        </Notice>
      )}
      {landcatWithdrawn && (
        <Notice
          tone="info"
          title="Tidak lagi di pustaka"
          action={
            <Button size="sm" variant="danger" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              Hapus dari browser ini
            </Button>
          }
        >
          Skrip ini sudah tidak ada di pustaka akun LandCat Anda dan tidak mendapat pembaruan lagi. Masih bisa dijalankan sampai Anda menghapusnya.
        </Notice>
      )}

      {safety === 'changes' ? (
        <Notice tone="change" title="This script changes website data">
          It can validate, update or submit records on the site with your logged-in session. You’ll be asked to confirm each run. Try a dry run first to see what would change.
        </Notice>
      ) : (
        <Notice tone="safe" title="Read-only">
          It only reads the page. Website data stays as it is.
        </Notice>
      )}

      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="lg" onClick={() => run(s)} disabled={!s.enabled} aria-label={`Run ${s.name}`}>
            <Play className="fill-current" aria-hidden="true" />
            Run
          </Button>
          <Button size="lg" onClick={() => run(s, {dryRun: true})} disabled={!s.enabled}>
            <FlaskConical aria-hidden="true" />
            Dry run
          </Button>
        </div>
        <p className="m-0 text-[12px] text-muted">
          {!s.enabled
            ? 'This script is turned off. Turn it on below to run it.'
            : here
              ? `Runs on ${target?.host}, the page you have open.`
              : target?.host
                ? `The page you have open (${target.host}) is not where this script belongs. You’ll be asked before it runs.`
                : 'Open the page where this script belongs.'}
        </p>
      </div>

      {reasons.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
          {reasons.map((r) => (
            <li key={r.id} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-1.5 rounded-full ${r.id === 'failed' || r.id === 'unsigned' ? 'bg-err' : 'bg-faint'}`} />
              {r.text}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1">
        <SectionTitle>Where it runs</SectionTitle>
        <Facts
          items={[
            {label: 'Website', value: patternSite(s.urlPattern)},
            {label: 'Pages', value: <code className="break-all text-[12px] text-muted">{s.urlPattern || 'Any page you run it on'}</code>},
            {
              label: 'Source',
              value: !isFromLandcat(s.source) ? (
                <span className="flex flex-col items-start gap-1">
                  <LegacyBadge />
                  <span className="text-muted">
                    {s.source.kind === 'sample'
                      ? 'Sample included with LandCat'
                      : s.source.kind === 'template'
                        ? `Built-in template, version ${s.source.templateVersion}`
                        : s.source.kind === 'remote'
                          ? s.source.publisher || new URL(s.source.url).host
                          : 'Created in this browser'}
                  </span>
                </span>
              ) : s.source.kind === 'sample' ? (
                  'Sample included with LandCat'
                ) : s.source.kind === 'template' ? (
                  `Built-in template, version ${s.source.templateVersion}`
                ) : s.source.kind === 'remote' ? (
                  <span className="flex flex-col items-start gap-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <TrustBadge trust={s.source.trust} />
                      <span className="break-all text-muted">{s.source.publisher || hostOf(s.source.url)}</span>
                    </span>
                    {s.source.version && <span className="text-[12px] text-muted tabular-nums">Versi {s.source.version}</span>}
                  </span>
                ) : (
                  'Created in this browser'
                )
            }
          ]}
        />
      </div>

      <div className="flex flex-col gap-1">
        <SectionTitle
          action={
            runs.length > 0 && (
              <button type="button" className="cursor-pointer text-[12px] font-medium text-accent hover:underline" onClick={() => nav.go({kind: 'tab', tab: 'history'})}>
                All history
              </button>
            )
          }
        >
          Recent runs
        </SectionTitle>
        {runs.length === 0 ? (
          <p className="m-0 py-2 text-[13px] text-muted">Not run yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {runs.map((r) => (
              <li key={r.id} className="border-t border-border first:border-t-0">
                <button
                  type="button"
                  onClick={() => nav.go({kind: 'record', id: r.id})}
                  className="-mx-2 flex h-10 w-[calc(100%+16px)] cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-[13px] hover:bg-surface-2"
                >
                  <StatusStamp status={r.status} dryRun={r.dryRun} fixed />
                  <span className="min-w-0 flex-1 truncate text-muted">{r.targetHost || '—'}</span>
                  <span className="shrink-0 text-[12px] text-muted">{formatAgo(r.startedAt)}</span>
                  <span className="sr-only">, took {formatDuration(r.durationMs)}</span>
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Disclosure summary="Options" hint={s.autoRun.enabled ? 'Auto-run on' : undefined}>
        <Toggle
          label="Turned on"
          description="Scripts that are off stay in your library but can’t run and never run automatically."
          checked={s.enabled}
          onChange={(v) => patchScripts([s.id], v ? {enabled: true} : {enabled: false})}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => nav.go({kind: 'options', id: s.id})}>
            <SlidersHorizontal aria-hidden="true" />
            Run options
          </Button>
          <Button size="sm" variant="danger" onClick={onDelete}>
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
        </div>
      </Disclosure>
    </section>
  )
}
