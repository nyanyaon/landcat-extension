import React, {useMemo, useState} from 'react'
import {Check, Download, Play, RefreshCw} from 'lucide-react'
import {diffStats, lineDiff} from '../../lib/diff'
import {updateSettings} from '../../lib/settings'
import {getTemplate, installTemplate, installedTemplateIds, TEMPLATES, templateUpdates, updateFromTemplate, type Template} from '../../lib/templates'
import type {Script} from '../../lib/types'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {useScripts, useSettings} from '../../ui/hooks'
import {useToast} from '../../ui/Toast'
import DiffView from '../components/DiffView'
import {useNav, useRunAction} from '../nav'

const GROUPS: Template['group'][] = ['Starter', 'Buku Tanah', 'Persil', 'Surat Ukur', 'Data Elektronik']

export default function Templates() {
  const {value: scripts} = useScripts()
  const {settings, loaded} = useSettings()
  const installed = useMemo(() => installedTemplateIds(scripts), [scripts])
  const updates = useMemo(() => new Map(templateUpdates(scripts).map((u) => [u.template.id, u.script])), [scripts])

  return (
    <section aria-labelledby="tpl-title" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      {loaded && !settings.onboardingCompleted && <Welcome scripts={scripts} />}
      <div className="flex flex-col gap-1">
        <h2 id="tpl-title" className="m-0 text-sm font-semibold">
          Templates
        </h2>
        <p className="m-0 text-[12px] leading-relaxed text-muted">
          Curated, versioned starting points. Installing copies the script into your library — nothing runs until you press Run. Templates marked{' '}
          <strong className="font-medium text-warn">changes data</strong> validate or update records on ATR/BPN servers; try <em>Dry run</em> first.
        </p>
      </div>
      {GROUPS.map((g) => (
        <div key={g} className="flex flex-col gap-1.5">
          <h3 className="m-0 text-[11px] font-medium text-muted">{g}</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {TEMPLATES.filter((t) => t.group === g).map((t) => (
              <TemplateRow key={t.id} t={t} installed={installed.has(t.id)} outdated={updates.get(t.id)} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function TemplateRow({t, installed, outdated}: {t: Template; installed: boolean; outdated?: Script}) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)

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
      title: `Update “${script.name}” to v${t.version}?`,
      confirmLabel: 'Update',
      body: (
        <div className="flex flex-col gap-2">
          <p className="m-0">
            +{added} / −{removed} lines. Your current version is kept as a restore point (Edit → Versions). Auto-run settings are unchanged.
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
    <li className="flex flex-col gap-1.5 rounded-md border border-border bg-surface p-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[13px] font-semibold">{t.name}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {t.mutates ? <Badge tone="warn">Changes data</Badge> : <Badge tone="ok">Read-only</Badge>}
            <Badge>v{t.version}</Badge>
          </div>
        </div>
        {outdated ? (
          <Button variant="primary" onClick={() => update(outdated)}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Update
          </Button>
        ) : installed ? (
          <span className="inline-flex items-center gap-1 px-1 py-1 text-[11px] text-ok">
            <Check className="size-3.5" aria-hidden="true" />
            Installed
          </span>
        ) : (
          <Button variant="primary" onClick={install} disabled={busy} aria-label={`Install ${t.name}`}>
            <Download className="size-3.5" aria-hidden="true" />
            {busy ? 'Installing…' : 'Install'}
          </Button>
        )}
      </div>
      <p className="m-0 text-[12px] leading-relaxed text-muted">{t.description}</p>
      <p className="m-0 truncate font-mono text-[11px] text-muted" title={t.urlPattern}>
        {t.urlPattern || 'Any page'}
      </p>
      <details className="text-[11px]">
        <summary className="cursor-pointer text-accent">View code</summary>
        <pre className="mt-1 max-h-56 overflow-auto rounded-md border border-border bg-surface-2 p-2 font-mono text-[11px] leading-[1.5] whitespace-pre">{t.code}</pre>
      </details>
    </li>
  )
}

function Welcome({scripts}: {scripts: Script[]}) {
  const run = useRunAction()
  const nav = useNav()
  const toast = useToast()
  const starter = getTemplate('starter-page-info')!
  const installedStarter = scripts.find((s) => s.source.kind === 'template' && s.source.templateId === starter.id)

  async function finish() {
    await updateSettings({onboardingCompleted: true})
    nav.go({kind: 'tab', tab: 'library'})
  }

  async function installAndTest() {
    try {
      const s = installedStarter ?? (await installTemplate(starter))
      await run(s)
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-[#24385e] bg-[#0f1726] p-3">
      <h2 className="m-0 text-[15px] font-semibold">Welcome to LandCat</h2>
      <p className="m-0 text-[12px] leading-relaxed text-[#b4bfd3]">
        LandCat runs small scripts on the page you have open — for example, collecting every row of the Surat Ukur list into a file. Scripts stay in this browser.
      </p>
      <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-4 text-[12px] leading-relaxed text-fg">
        <li>Open any web page in this window. LandCat shows it as the target above.</li>
        <li>
          Try the safe test script. It only reads the title and headings.
          <div className="mt-1.5">
            <Button variant="primary" onClick={installAndTest}>
              <Play className="size-3.5" aria-hidden="true" />
              {installedStarter ? 'Test on current page' : 'Install & test on current page'}
            </Button>
          </div>
        </li>
        <li>Install the BPN templates you need below, open the matching ATR/BPN page and press Run — or Dry run to preview changes.</li>
      </ol>
      <div className="flex justify-end">
        <Button variant="ghost" onClick={finish}>
          Done — go to my scripts
        </Button>
      </div>
    </div>
  )
}
