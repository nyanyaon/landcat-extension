import React from 'react'
import {BookOpen, ChevronDown} from 'lucide-react'

const ENTRIES: {label: string; lines: string[]}[] = [
  {
    label: 'Read the page',
    lines: [
      'LandCat.getData(selector, attr?) — text or attribute',
      'LandCat.getAll(selector, attr?) — array of values',
      'LandCat.getValue(selector) — form field value',
      'LandCat.getTable(selector?) — rows × cells'
    ]
  },
  {
    label: 'Change things (skipped in dry run)',
    lines: [
      'await LandCat.mutate(label, () => fetch(…)) — wrap server writes',
      'LandCat.fillForm({selector: value, …})',
      'LandCat.click(selector)',
      'LandCat.submit(selector?)'
    ]
  },
  {
    label: 'Long-running work',
    lines: [
      'await LandCat.scrollUntilEnd() — infinite lists on BPN pages',
      'await LandCat.waitFor(selector, timeoutMs?)',
      'await LandCat.wait(ms)',
      'LandCat.checkCancelled() — call in loops so Cancel works',
      'LandCat.signal — pass to fetch(url, {signal})'
    ]
  },
  {
    label: 'Output',
    lines: [
      "LandCat.download('file.json', data)",
      'LandCat.log(…) · LandCat.warn(…) · LandCat.error(…)',
      'LandCat.dryRun — true during a dry run',
      'return value — shown as the result'
    ]
  },
  {
    label: 'Page UI',
    lines: ['LandCat.mountUI(selector, html, position?) — returns the wrapper', 'LandCat.unmountUI(selector?)']
  }
]

export default function Cheatsheet() {
  return (
    <details className="group rounded-xl border border-border bg-surface px-3 py-2.5 text-[12px] open:pb-3">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-muted marker:hidden">
        <BookOpen className="size-3.5" aria-hidden="true" />
        Helper reference
        <ChevronDown className="ml-auto size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {ENTRIES.map((group) => (
          <div key={group.label}>
            <h4 className="m-0 mb-0.5 text-[11.5px] font-medium text-fg/70">{group.label}</h4>
            <ul className="m-0 list-none p-0 font-mono text-[11.5px] leading-[1.6] text-muted">
              {group.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  )
}
