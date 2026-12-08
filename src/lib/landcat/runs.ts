// Run summaries sent to LandCat (`POST runs`), opt-out.
//
// Only runs of scripts installed from the paired account are reported, and
// only the fields ADR-0012 allows: server script id + version, outcome, error
// code, hostname, dry-run flag, start time and duration. Never the URL path,
// query or fragment, logs, results, form values or cookies.

import type {RunRecord, RunStatus, Script} from '../types'
import {isManagedScript} from './sync'
import type {QueuedRun} from './store'

export const RUN_BATCH_MAX = 100
/** Oldest summaries are dropped beyond this while offline. */
export const RUN_QUEUE_MAX = 500

const OUTCOME: Record<Exclude<RunStatus, 'running'>, QueuedRun['outcome']> = {
  success: 'success',
  error: 'failure',
  cancelled: 'cancelled',
  timeout: 'timeout',
  blocked: 'blocked',
  skipped: 'skipped'
}

const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,47}$/
const HOSTNAME = /^[a-z0-9.-]{1,253}$/

/** Hostname only: anything URL-shaped is reduced to its host; junk becomes ''. */
export function hostnameOnly(input: string): string {
  let host = String(input ?? '')
    .trim()
    .toLowerCase()
  if (host.includes('/') || host.includes(':') || host.includes('?') || host.includes('#')) {
    try {
      host = new URL(host.includes('://') ? host : `https://${host}`).hostname
    } catch {
      host = ''
    }
  }
  return HOSTNAME.test(host) ? host : ''
}

function nonNegInt(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null
}

/**
 * The allow-listed summary of one finished run, or `null` when the run is not
 * reportable (still running, not a managed script, no server id).
 */
export function summarizeRun(record: RunRecord, script: Script | null, origin: string): QueuedRun | null {
  if (record.status === 'running') return null
  if (!script || !isManagedScript(script, origin) || script.source.kind !== 'remote') return null
  const scriptId = nonNegInt(script.source.remoteId)
  if (scriptId == null) return null
  const out: QueuedRun = {
    scriptId,
    scriptName: (record.scriptName || script.name).trim().slice(0, 120) || script.name.slice(0, 120),
    scriptVersion: nonNegInt(script.source.version),
    outcome: OUTCOME[record.status],
    hostname: hostnameOnly(record.targetHost || record.targetUrl),
    dryRun: record.dryRun === true,
    startedAt: new Date(record.startedAt).toISOString(),
    durationMs: Math.max(0, Math.min(Math.round(record.durationMs ?? 0), 24 * 3_600_000))
  }
  if (record.errorCode && ERROR_CODE.test(record.errorCode)) out.errorCode = record.errorCode
  return out
}

/** Re-apply the allow-list to anything read back from storage before it is sent. */
export function sanitizeQueued(raw: unknown): QueuedRun | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const scriptId = nonNegInt(r.scriptId)
  const outcome = Object.values(OUTCOME).find((o) => o === r.outcome)
  const startedAt = typeof r.startedAt === 'string' ? Date.parse(r.startedAt) : NaN
  const scriptName = typeof r.scriptName === 'string' ? r.scriptName.trim().slice(0, 120) : ''
  if (scriptId == null || !outcome || !Number.isFinite(startedAt) || !scriptName) return null
  const out: QueuedRun = {
    scriptId,
    scriptName,
    scriptVersion: nonNegInt(r.scriptVersion),
    outcome,
    hostname: hostnameOnly(typeof r.hostname === 'string' ? r.hostname : ''),
    dryRun: r.dryRun === true,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Math.max(0, Math.min(nonNegInt(r.durationMs) ?? 0, 24 * 3_600_000))
  }
  if (typeof r.errorCode === 'string' && ERROR_CODE.test(r.errorCode)) out.errorCode = r.errorCode
  return out
}

/** Split a queue into `POST runs` bodies of at most RUN_BATCH_MAX. */
export function runBatches(queue: unknown[]): QueuedRun[][] {
  const clean = queue.map(sanitizeQueued).filter((r): r is QueuedRun => r !== null)
  const out: QueuedRun[][] = []
  for (let i = 0; i < clean.length; i += RUN_BATCH_MAX) out.push(clean.slice(i, i + RUN_BATCH_MAX))
  return out
}

/** Whether summaries may be sent: the server switch AND the local switch. */
export function shouldShareRuns(serverShareRuns: boolean, localShareRuns: boolean): boolean {
  return serverShareRuns && localShareRuns
}
