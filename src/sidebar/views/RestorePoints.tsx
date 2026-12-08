import React, {useEffect, useState} from 'react'
import {ArrowLeft, RotateCcw} from 'lucide-react'
import {diffStats, lineDiff} from '../../lib/diff'
import {getRestorePoints, restoreScript, type RestorePoint} from '../../lib/storage'
import type {Script} from '../../lib/types'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {formatDateTime} from '../../ui/format'
import {useToast} from '../../ui/Toast'
import DiffView from '../components/DiffView'
import {useNav} from '../nav'

export default function RestorePoints({script}: {script: Script}) {
  const nav = useNav()
  const confirm = useConfirm()
  const toast = useToast()
  const [points, setPoints] = useState<RestorePoint[] | null>(null)

  useEffect(() => {
    void getRestorePoints(script.id).then(setPoints)
  }, [script.id])

  async function restore(p: RestorePoint) {
    if (!(await confirm({title: 'Restore this version?', body: 'The current code becomes a restore point, so you can switch back.', confirmLabel: 'Restore'}))) return
    await restoreScript(script.id, p.savedAt)
    toast('ok', 'Version restored.')
    nav.back()
    nav.back()
  }

  return (
    <section aria-labelledby="rp-title" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" className="-ml-1.5 !w-8 !px-0" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="rp-title" className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
          Earlier versions of {script.name}
        </h2>
      </div>
      {points === null ? (
        <div className="h-16 animate-pulse rounded-xl border border-border bg-surface" aria-busy="true" />
      ) : points.length === 0 ? (
        <p className="m-0 text-[12px] text-muted">No earlier versions. Versions are saved before updates from templates, imports and catalogs.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {points.map((p) => {
            const diff = lineDiff(script.code, p.script.code)
            const s = diffStats(diff)
            return (
              <li key={p.savedAt} className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-2.5">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-[12px] font-semibold">{p.reason}</p>
                    <p className="m-0 text-[12px] text-muted">
                      {formatDateTime(p.savedAt)} · revision {p.script.revision} · +{s.added} / −{s.removed} vs. current
                    </p>
                  </div>
                  <Button onClick={() => restore(p)}>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Restore
                  </Button>
                </div>
                <details>
                  <summary className="cursor-pointer text-[12px] text-accent">Show differences</summary>
                  <div className="mt-1">
                    <DiffView lines={diff} />
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
