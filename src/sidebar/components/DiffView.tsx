import React from 'react'
import type {DiffLine} from '../../lib/diff'

/** Unified line diff. Long unchanged runs collapse to keep changes visible. */
export default function DiffView({lines, maxHeight = 'max-h-56'}: {lines: DiffLine[]; maxHeight?: string}) {
  const rows: Array<DiffLine | {type: 'gap'; count: number}> = []
  let i = 0
  while (i < lines.length) {
    if (lines[i].type !== 'same') {
      rows.push(lines[i++])
      continue
    }
    let j = i
    while (j < lines.length && lines[j].type === 'same') j++
    const run = j - i
    if (run > 6) {
      rows.push(...lines.slice(i, i + 2))
      rows.push({type: 'gap', count: run - 4})
      rows.push(...lines.slice(j - 2, j))
    } else rows.push(...lines.slice(i, j))
    i = j
  }
  return (
    <pre className={`m-0 ${maxHeight} overflow-auto rounded-md border border-border bg-surface-2 py-1 font-mono text-[11px] leading-[1.5]`} aria-label="Code changes">
      {rows.map((r, k) =>
        r.type === 'gap' ? (
          <div key={k} className="px-2 text-muted">
            ⋯ {r.count} unchanged lines
          </div>
        ) : (
          <div
            key={k}
            className={`px-2 whitespace-pre ${r.type === 'add' ? 'bg-[#10261a] text-ok' : r.type === 'del' ? 'bg-[#2a1216] text-err' : 'text-fg/70'}`}
          >
            <span aria-hidden="true">{r.type === 'add' ? '+ ' : r.type === 'del' ? '- ' : '  '}</span>
            <span className="sr-only">{r.type === 'add' ? 'added: ' : r.type === 'del' ? 'removed: ' : ''}</span>
            {r.text}
          </div>
        )
      )}
    </pre>
  )
}
