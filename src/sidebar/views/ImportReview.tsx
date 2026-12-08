import React, {useState} from 'react'
import {AlertTriangle, ArrowLeft, Check} from 'lucide-react'
import {diffStats, lineDiff} from '../../lib/diff'
import {installCandidate, type ImportCandidate, type InstallAction} from '../../lib/import-scripts'
import {isBroadPattern} from '../../lib/url-match'
import {Badge, TrustBadge} from '../../ui/badges'
import Button from '../../ui/Button'
import {formatBytes, describePattern} from '../../ui/format'
import {useToast} from '../../ui/Toast'
import DiffView from '../components/DiffView'
import {useNav} from '../nav'

const STATUS_LABEL: Record<ImportCandidate['status'], string> = {
  new: 'New',
  identical: 'Already installed (identical)',
  update: 'Update to an installed script',
  conflict: 'Same name as a local script'
}

/** Review every candidate before anything is written. */
export default function ImportReview({candidates, origin}: {candidates: ImportCandidate[]; origin: string}) {
  const nav = useNav()
  const [done, setDone] = useState<Record<number, string>>({})
  const anyUnsigned = candidates.some((c) => c.trust === 'unsigned')

  return (
    <section aria-labelledby="rev-title" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" className="-ml-1.5 !w-8 !px-0" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="rev-title" className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
          Review {candidates.length} script{candidates.length === 1 ? '' : 's'}
        </h2>
      </div>
      <p className="m-0 text-[12px] break-all text-muted">Source: {origin}</p>

      <div role="note" className="flex items-start gap-2 rounded-md border border-warn-border bg-surface px-2.5 py-2 text-[12px] leading-relaxed">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden="true" />
        <p className="m-0">
          Only install code you understand or that comes from someone you trust. A script can read anything on the pages it runs on and act with your login —
          including validating or changing land records.
          {anyUnsigned && ' Unsigned sources are not verified: anyone who controls that server could change the code.'}
        </p>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {candidates.map((c, i) => (
          <CandidateCard key={i} c={c} result={done[i]} onDone={(msg) => setDone((d) => ({...d, [i]: msg}))} />
        ))}
      </ul>

      <Button className="self-start" onClick={() => nav.go({kind: 'tab', tab: 'library'})}>
        Finish
      </Button>
    </section>
  )
}

function CandidateCard({c, result, onDone}: {c: ImportCandidate; result?: string; onDone: (msg: string) => void}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const e = c.entry
  const diff = c.existing && c.status !== 'identical' ? lineDiff(c.existing.code, e.code) : null
  const stats = diff ? diffStats(diff) : null

  async function act(action: InstallAction) {
    setBusy(true)
    try {
      const s = await installCandidate(c, action)
      const verb = action === 'update' ? 'Updated' : action === 'reinstall' ? 'Reinstalled' : 'Installed'
      onDone(`${verb} as “${s.name}”`)
      toast('ok', `${verb} “${s.name}”.`)
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="min-w-0 flex-1 text-[13px] font-semibold">{e.name}</span>
        <TrustBadge trust={c.trust} />
        <Badge tone={c.status === 'new' ? 'accent' : c.status === 'identical' ? 'neutral' : 'warn'}>
          {c.trust === 'paired' && c.status === 'update' ? 'Pembaruan tersedia' : STATUS_LABEL[c.status]}
        </Badge>
      </div>
      {e.description && <p className="m-0 text-[12px] text-muted">{e.description}</p>}
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]">
        <dt className="text-muted">Runs on</dt>
        <dd className={`m-0 font-mono break-all ${isBroadPattern(e.urlPattern) ? 'text-warn' : ''}`}>{describePattern(e.urlPattern)}</dd>
        <dt className="text-muted">Publisher</dt>
        <dd className="m-0">{e.publisher || 'Not stated'}</dd>
        <dt className="text-muted">Version</dt>
        <dd className="m-0">
          {c.status === 'update' && c.existing?.source.kind === 'remote' && c.existing.source.version && c.existing.source.version !== e.version
            ? `${c.existing.source.version} → ${e.version || '—'}`
            : e.version || '—'}
        </dd>
        <dt className="text-muted">Updated</dt>
        <dd className="m-0">{e.updatedAt || '—'}</dd>
        <dt className="text-muted">Size</dt>
        <dd className="m-0">{formatBytes(c.sizeBytes)}</dd>
        <dt className="text-muted">From</dt>
        <dd className="m-0 break-all">{c.sourceUrl}</dd>
        <dt className="text-muted">SHA-256</dt>
        <dd className="m-0 font-mono break-all text-muted">{c.contentHash.slice(0, 16)}…</dd>
      </dl>

      {c.problems.length > 0 && (
        <ul className="m-0 list-disc pl-4 text-[12px] text-err" role="alert">
          {c.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {diff && stats ? (
        <details open>
          <summary className="cursor-pointer text-[12px] text-accent">
            Changes vs. your “{c.existing!.name}” (+{stats.added} / −{stats.removed})
          </summary>
          <div className="mt-1">
            <DiffView lines={diff} />
          </div>
        </details>
      ) : (
        <details open={c.status === 'new'}>
          <summary className="cursor-pointer text-[12px] text-accent">Full code ({e.code.split('\n').length} lines)</summary>
          <pre className="mt-1 max-h-64 overflow-auto rounded-xl border border-border bg-surface-2 p-2 font-mono text-[12px] leading-[1.5] whitespace-pre">{e.code}</pre>
        </details>
      )}

      {result ? (
        <p className="m-0 inline-flex items-center gap-1 text-[12px] text-ok">
          <Check className="size-3.5" aria-hidden="true" />
          {result}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {c.status === 'new' && (
            <Button variant="primary" disabled={busy || c.problems.length > 0} onClick={() => act('install')}>
              Install
            </Button>
          )}
          {c.status === 'update' && (
            <Button variant="primary" disabled={busy || c.problems.length > 0} onClick={() => act('update')}>
              {c.trust === 'paired' ? 'Setujui pembaruan' : 'Update installed script'}
            </Button>
          )}
          {c.status === 'identical' && c.existing && (
            <Button disabled={busy} onClick={() => act('reinstall')} title="Overwrite local edits with this version">
              Reinstall
            </Button>
          )}
          {(c.status === 'conflict' || c.status === 'update') && c.trust !== 'paired' && (
            <Button disabled={busy || c.problems.length > 0} onClick={() => act('install-copy')}>
              Install as copy
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
