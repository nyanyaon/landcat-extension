import React, {useState} from 'react'
import {ArrowLeft} from 'lucide-react'
import type {BundlePreview} from '../../lib/bundle'
import {bulkImport} from '../../lib/storage'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {useToast} from '../../ui/Toast'
import {useNav} from '../nav'

/** Preview of a .json export before it merges into or replaces the library. */
export default function BundleImport({preview, fileName}: {preview: BundlePreview; fileName: string}) {
  const nav = useNav()
  const confirm = useConfirm()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const {added, changed, unchanged, rejected, scripts} = preview

  async function apply(mode: 'merge' | 'replace') {
    if (mode === 'replace') {
      const ok = await confirm({
        title: 'Replace your whole library?',
        body: `All current scripts are removed and replaced by the ${scripts.length} script(s) in ${fileName}. A backup of the current library is kept in this browser.`,
        confirmLabel: 'Replace library',
        tone: 'danger'
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      await bulkImport(scripts, mode)
      toast('ok', mode === 'merge' ? `Merged ${added.length + changed.length} script(s).` : `Library replaced with ${scripts.length} script(s).`)
      nav.go({kind: 'tab', tab: 'library'})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const Group = ({title, items, tone}: {title: string; items: string[]; tone: string}) =>
    items.length === 0 ? null : (
      <div className="flex flex-col gap-1">
        <h3 className={`m-0 text-[12px] font-medium ${tone}`}>
          {title} ({items.length})
        </h3>
        <ul className="m-0 list-disc pl-4 text-[12px]">
          {items.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </div>
    )

  return (
    <section aria-labelledby="bun-title" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" className="-ml-1.5 !w-8 !px-0" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="bun-title" className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
          Import {fileName}
        </h2>
      </div>
      <Group title="New" items={added.map((s) => s.name)} tone="text-accent" />
      <Group title="Changed — your version is kept as a restore point" items={changed.map((c) => c.incoming.name)} tone="text-fg" />
      <Group title="Unchanged" items={unchanged.map((s) => s.name)} tone="text-muted" />
      <Group title="Skipped (invalid)" items={rejected.map((r) => `${r.name}: ${r.reason}`)} tone="text-err" />
      <p className="m-0 text-[12px] text-muted">Auto-run is switched off on every imported script; turn it on again per script after checking it.</p>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="primary" disabled={busy || scripts.length === 0} onClick={() => apply('merge')}>
          Merge into library
        </Button>
        <Button variant="danger" disabled={busy || scripts.length === 0} onClick={() => apply('replace')}>
          Replace library
        </Button>
      </div>
    </section>
  )
}
