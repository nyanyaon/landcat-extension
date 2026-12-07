// Opt-in auto-run. Triggered when a tab finishes loading.
//
// Safety rules:
//   - only scripts with `enabled && autoRun.enabled` and a valid, non-broad pattern;
//   - global kill switch in settings;
//   - per (script, tab) debounce;
//   - bounded concurrency through a queue;
//   - `requireConfirm` scripts are offered in the page panel instead of run;
//     if the page panel is unavailable the skip is recorded, not dropped;
//   - every outcome is written to history (by the run manager) and surfaced
//     through the badge and, if allowed, a notification.

import {uuid} from '../lib/hash'
import type {TabMessage} from '../lib/messages'
import {hostnameOf, isBroadPattern, matchesUrlPattern, redactUrl, validatePattern} from '../lib/url-match'
import type {RunRecord, Script, Settings} from '../lib/types'
import type {RunManager} from './run-manager'

export type AutoRunDeps = {
  runs: RunManager
  getScripts: () => Promise<Script[]>
  getSettings: () => Promise<Settings>
  /** Deliver a prompt to the page panel. Resolves false if no panel is listening. */
  sendToTab: (tabId: number, msg: TabMessage) => Promise<boolean>
  saveRun: (record: RunRecord, limit: number) => Promise<void>
  report: (tabId: number, record: RunRecord) => void
  now?: () => number
}

export type AutoRunner = {
  onTabComplete(tabId: number, url: string): Promise<void>
  /** Resolves when every queued job has finished (tests). */
  idle(): Promise<void>
  forgetTab(tabId: number): void
}

export function isAutoRunEligible(script: Script): boolean {
  if (!script.enabled || !script.autoRun.enabled) return false
  const p = script.urlPattern
  return !!p && validatePattern(p) === null && !isBroadPattern(p)
}

export function createAutoRunner(deps: AutoRunDeps): AutoRunner {
  const now = deps.now ?? Date.now
  const lastRun = new Map<string, number>()
  const queue: Array<() => Promise<void>> = []
  let running = 0
  let idleWaiters: Array<() => void> = []

  function pump(limit: number) {
    while (running < limit && queue.length > 0) {
      const job = queue.shift()!
      running++
      job().finally(() => {
        running--
        pump(limit)
        if (running === 0 && queue.length === 0) {
          const w = idleWaiters
          idleWaiters = []
          w.forEach((f) => f())
        }
      })
    }
  }

  async function onTabComplete(tabId: number, url: string): Promise<void> {
    const settings = await deps.getSettings()
    if (!settings.autoRunGloballyEnabled) return
    const scripts = (await deps.getScripts()).filter((s) => isAutoRunEligible(s) && matchesUrlPattern(s.urlPattern, url))
    for (const s of scripts) {
      const key = `${s.id}:${tabId}`
      const t = now()
      const prev = lastRun.get(key)
      if (prev !== undefined && t - prev < s.autoRun.debounceMs) continue
      lastRun.set(key, t)

      if (s.autoRun.requireConfirm) {
        const delivered = await deps.sendToTab(tabId, {type: 'autorun:pending', scriptId: s.id, scriptName: s.name, dryRun: s.autoRun.dryRun})
        if (!delivered) {
          const record: RunRecord = {
            id: uuid(),
            scriptId: s.id,
            scriptName: s.name,
            scriptRevision: s.revision,
            trigger: 'auto',
            dryRun: s.autoRun.dryRun,
            tabId,
            targetUrl: redactUrl(url),
            targetHost: hostnameOf(url),
            startedAt: t,
            finishedAt: t,
            durationMs: 0,
            status: 'skipped',
            errorCode: 'CONFIRMATION_UNAVAILABLE',
            error: 'Auto-run needs your confirmation, but the LandCat page panel is not available on this site. Run it manually or turn off "Ask before running".',
            result: null,
            resultTruncated: false,
            logs: [],
            charged: false
          }
          await deps.saveRun(record, settings.historyLimit)
          deps.report(tabId, record)
        }
        continue
      }

      queue.push(async () => {
        const record = await deps.runs.start({runId: uuid(), trigger: 'auto', tabId, expectedUrl: url, scriptId: s.id, dryRun: s.autoRun.dryRun})
        deps.report(tabId, record)
      })
    }
    pump(settings.autoRunConcurrency)
  }

  return {
    onTabComplete,
    idle: () => (running === 0 && queue.length === 0 ? Promise.resolve() : new Promise<void>((r) => idleWaiters.push(r))),
    forgetTab(tabId) {
      for (const k of Array.from(lastRun.keys())) if (k.endsWith(`:${tabId}`)) lastRun.delete(k)
    }
  }
}
