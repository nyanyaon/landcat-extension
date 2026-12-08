import React, {useMemo, useState} from 'react'
import {Check, ChevronRight, Download, RefreshCw} from 'lucide-react'
import {diffStats, lineDiff} from '../../lib/diff'
import {patternSite} from '../../lib/safety'
import {installTemplate, installedTemplateIds, TEMPLATES, templateUpdates, updateFromTemplate, type Template} from '../../lib/templates'
import type {Script} from '../../lib/types'
import {SafetyTag} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {useScripts} from '../../ui/hooks'
import {Segmented} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import DiffView from '../components/DiffView'
import {useNav} from '../nav'

type Task = {id: string; title: string; blurb: string; ids: string[]}

/** Templates grouped by the job they do, not by where they came from. */
const TASKS: Task[] = [
  {id: 'start', title: 'Get started', blurb: 'A harmless test to see how LandCat works on any page.', ids: ['starter-page-info']},
  {
    id: 'extract',
    title: 'Extract table data',
    blurb: 'Collect the rows of a list into a file you can open in Excel.',
    ids: ['starter-first-table', 'bt-extract', 'su-extract']
  },
  {id: 'download', title: 'Download files', blurb: 'Fetch data files for every desa, one after another.', ids: ['de-sertel', 'de-suel']},
  {id: 'validate', title: 'Validate records', blurb: 'Mark every record in the list as validated.', ids: ['persil-validasi', 'su-validasi']},
  {
    id: 'reopen',
    title: 'Reopen validation',
    blurb: 'Undo validation (Buka Validasi) for every record in the list.',
    ids: ['bt-buka-validasi', 'persil-buka-validasi', 'su-buka-validasi']
  },
  {id: 'region', title: 'Update region data', blurb: 'Refresh the wilayah of every record (Mutakhirkan Wilayah).', ids: ['bt-mutakhir-wilayah', 'persil-mutakhir-wilayah']}
]

type Kind = 'all' | 'read' | 'changes'

export default function Templates() {
  const {value: scripts} = useScripts()
  const [kind, setKind] = useState<Kind>('all')
  const installed = useMemo(() => installedTemplateIds(scripts), [scripts])
  const updates = useMemo(() => new Map(templateUpdates(scripts).map((u) => [u.template.id, u.script])), [scripts])
  const byId = useMemo(() => new Map(TEMPLATES.map((t) => [t.id, t])), [])
  const listed = new Set(TASKS.flatMap((t) => t.ids))
  const tasks: Task[] = [...TASKS]
  const rest = TEMPLATES.filter((t) => !listed.has(t.id)).map((t) => t.id)
  if (rest.length) tasks.push({id: 'other', title: 'More', blurb: '', ids: rest})

  return (
    <section aria-labelledby="tpl-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 id="tpl-title" className="m-0 text-[17px] font-semibold tracking-[-0.015em]">
          Templates
        </h2>
        <p className="m-0 text-[13px] leading-relaxed text-muted">
          Ready-made scripts for ATR/BPN pages. Installing adds a copy to your scripts. Nothing runs until you press Run. No account needed.
        </p>
      </div>
      <Segmented
        label="Show templates"
        value={kind}
        onChange={setKind}
        options={[
          {value: 'all', label: 'All'},
          {value: 'read', label: 'Read-only'},
          {value: 'changes', label: 'Makes changes'}
        ]}
      />
      {tasks.map((task) => {
        const items = task.ids
          .map((id) => byId.get(id))
          .filter((t): t is Template => !!t && (kind === 'all' || (kind === 'changes') === t.mutates))
        if (!items.length) return null
        return (
          <div key={task.id} className="flex flex-col gap-2" role="group" aria-labelledby={`task-${task.id}`}>
            <div className="flex flex-col gap-0.5 pt-1">
              <h3 id={`task-${task.id}`} className="m-0 text-[14px] font-semibold">
                {task.title}
              </h3>
              {task.blurb && <p className="m-0 text-[12.5px] text-muted">{task.blurb}</p>}
            </div>
            <ul className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-[var(--shadow-sheet)]">
              {items.map((t) => (
                <TemplateRow key={t.id} t={t} installed={installed.has(t.id)} outdated={updates.get(t.id)} scripts={scripts} />
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

function splitName(name: string): {area: string | null; action: string} {
  const i = name.indexOf(' — ')
  return i > 0 ? {area: name.slice(0, i), action: name.slice(i + 3)} : {area: null, action: name}
}

function TemplateRow({t, installed, outdated, scripts}: {t: Template; installed: boolean; outdated?: Script; scripts: Script[]}) {
  const toast = useToast()
  const confirm = useConfirm()
  const nav = useNav()
  const [busy, setBusy] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const {area, action} = splitName(t.name)
  const installedScript = scripts.find((s) => s.source.kind === 'template' && s.source.templateId === t.id)

  async function install() {
    setBusy(true)
    try {
      await installTemplate(t)
      toast('ok', `Installed “${t.name}”.`)
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function update(script: Script) {
    const diff = lineDiff(script.code, t.code)
    const {added, removed} = diffStats(diff)
    const ok = await confirm({
      title: `Update “${script.name}” to version ${t.version}?`,
      confirmLabel: 'Update',
      body: (
        <div className="flex flex-col gap-2">
          <p className="m-0">
            {added} lines added, {removed} removed. Your current version is kept, so you can switch back. Auto-run settings stay as they are.
          </p>
          <DiffView lines={diff} />
        </div>
      )
    })
    if (!ok) return
    await updateFromTemplate(script, t)
    toast('ok', `Updated “${script.name}”.`)
  }

  return (
    <li className="flex flex-col gap-2 border-t border-border px-3.5 py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <p className="m-0 min-w-0 flex-1 pt-1.5 text-[14px] leading-snug font-semibold">{action}</p>
        {outdated ? (
          <Button size="sm" variant="primary" onClick={() => update(outdated)} aria-label={`Update ${t.name}`}>
            <RefreshCw aria-hidden="true" />
            Update
          </Button>
        ) : installed ? (
          <button
            type="button"
            onClick={() => installedScript && nav.go({kind: 'script', id: installedScript.id})}
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-ok hover:bg-ok-soft"
            aria-label={`Installed: open ${t.name}`}
          >
            <Check className="size-3.5" aria-hidden="true" />
            Installed
            <ChevronRight className="size-3.5 text-faint" aria-hidden="true" />
          </button>
        ) : (
          <Button size="sm" onClick={install} disabled={busy} aria-label={`Install ${t.name}`}>
            <Download aria-hidden="true" />
            {busy ? 'Installing…' : 'Install'}
          </Button>
        )}
      </div>
      <p className="m-0 text-[12.5px] leading-snug text-muted">{t.description}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <SafetyTag safety={t.mutates ? 'changes' : 'read-only'} size="sm" />
        <span className="text-[12px] text-muted">{area ? `${area} · ` : ''}{patternSite(t.urlPattern)}</span>
        <button
          type="button"
          aria-expanded={showCode}
          onClick={() => setShowCode((v) => !v)}
          className="ml-auto cursor-pointer rounded px-1 text-[12px] font-medium text-accent hover:underline"
        >
          {showCode ? 'Hide code' : 'View code'}
        </button>
      </div>
      {showCode && (
        <pre className="m-0 max-h-56 overflow-auto rounded-lg border border-border bg-bg p-2.5 font-mono text-[11.5px] leading-[1.55] whitespace-pre">{t.code}</pre>
      )}
    </li>
  )
}
