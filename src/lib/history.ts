// Bounded local run history. Written only by the background worker (single
// writer + mutex), read by every UI surface via chrome.storage.

import {Mutex} from './mutex'
import type {LogLine, RunRecord} from './types'

export const HISTORY_KEY = 'landcat_run_history'

export const HISTORY_BOUNDS = {
  maxResultChars: 16_000,
  maxLogLines: 200,
  maxLogChars: 2_000,
  maxErrorChars: 4_000
} as const

const lock = new Mutex()

export function boundResult(result: unknown): {result: unknown; truncated: boolean} {
  let text: string
  try {
    text = JSON.stringify(result === undefined ? null : result) ?? 'null'
  } catch {
    return {result: String(result).slice(0, HISTORY_BOUNDS.maxResultChars), truncated: false}
  }
  if (text.length <= HISTORY_BOUNDS.maxResultChars) return {result: JSON.parse(text), truncated: false}
  return {result: text.slice(0, HISTORY_BOUNDS.maxResultChars) + '…', truncated: true}
}

export function boundLogs(logs: LogLine[]): LogLine[] {
  const list = Array.isArray(logs) ? logs : []
  const kept = list.slice(-HISTORY_BOUNDS.maxLogLines).map((l) => ({
    level: l.level === 'warn' || l.level === 'error' ? l.level : 'info',
    message: String(l.message ?? '').slice(0, HISTORY_BOUNDS.maxLogChars),
    at: typeof l.at === 'number' ? l.at : Date.now()
  })) as LogLine[]
  if (list.length > HISTORY_BOUNDS.maxLogLines) {
    kept.unshift({level: 'warn', message: `${list.length - HISTORY_BOUNDS.maxLogLines} earlier log line(s) dropped`, at: kept[0]?.at ?? Date.now()})
  }
  return kept
}

export async function getHistory(): Promise<RunRecord[]> {
  const r = await chrome.storage.local.get(HISTORY_KEY)
  return Array.isArray(r[HISTORY_KEY]) ? (r[HISTORY_KEY] as RunRecord[]) : []
}

/** Insert or replace a record (matched by id), newest first, bounded to `limit`. */
export function upsertRun(record: RunRecord, limit: number): Promise<void> {
  return lock.run(async () => {
    const list = await getHistory()
    const idx = list.findIndex((r) => r.id === record.id)
    if (idx >= 0) list[idx] = record
    else list.unshift(record)
    await chrome.storage.local.set({[HISTORY_KEY]: list.slice(0, limit)})
  })
}

export function clearHistory(): Promise<void> {
  return lock.run(async () => {
    await chrome.storage.local.set({[HISTORY_KEY]: []})
  })
}

/** Mark records left "running" by a worker that was terminated mid-run. */
export function markInterruptedRuns(): Promise<number> {
  return lock.run(async () => {
    const list = await getHistory()
    let n = 0
    for (const r of list) {
      if (r.status === 'running') {
        r.status = 'error'
        r.errorCode = 'INTERRUPTED'
        r.error = 'The extension restarted before this run finished. The page may still have completed it.'
        r.finishedAt = r.finishedAt ?? Date.now()
        n++
      }
    }
    if (n > 0) await chrome.storage.local.set({[HISTORY_KEY]: list})
    return n
  })
}
