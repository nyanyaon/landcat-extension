// Owns every script execution: target-tab validation, entitlement
// authorize/settle, timeout, cancellation and history. Dependencies are
// injected so the whole flow is unit-testable without a browser.

import type {EntitlementProvider} from '../lib/entitlement/types'
import {ErrorCode} from '../lib/errors'
import type {PageRunOptions, TabExecution} from '../lib/executor'
import {boundLogs, boundResult, HISTORY_BOUNDS} from '../lib/history'
import type {DraftCode} from '../lib/messages'
import {hostnameOf, isRestrictedUrl, matchesUrlPattern, redactUrl, sameDocumentUrl} from '../lib/url-match'
import type {RunRecord, RunTrigger, Script, Settings} from '../lib/types'

export type RunRequest = {
  runId: string
  trigger: RunTrigger
  tabId: number
  /** When set, the run is refused if the tab is no longer on this document. */
  expectedUrl?: string
  scriptId?: string
  draft?: DraftCode
  dryRun?: boolean
}

export type RunManagerDeps = {
  provider: EntitlementProvider
  getScript: (id: string) => Promise<Script | null>
  getSettings: () => Promise<Settings>
  getTab: (tabId: number) => Promise<{id: number; url: string} | null>
  executeInTab: (tabId: number, code: string, runId: string, opts: PageRunOptions) => Promise<TabExecution>
  cancelInTab: (tabId: number, runId: string) => Promise<boolean>
  saveRun: (record: RunRecord, limit: number) => Promise<void>
  now?: () => number
  /** Extra time the background waits beyond the page-side timeout. */
  graceMs?: number
  /** Optional sink for privacy-preserving diagnostics (no code, no full URLs). */
  diagnostic?: (event: string, data: Record<string, unknown>) => void
}

export type RunManager = {
  start(req: RunRequest): Promise<RunRecord>
  cancel(runId: string): Promise<boolean>
  activeRuns(): string[]
}

type Active = {tabId: number; cancel: () => void}

export function createRunManager(deps: RunManagerDeps): RunManager {
  const now = deps.now ?? Date.now
  const grace = deps.graceMs ?? 2_000
  const active = new Map<string, Active>()
  const diag = deps.diagnostic ?? (() => {})

  async function start(req: RunRequest): Promise<RunRecord> {
    const settings = await deps.getSettings()
    const limit = settings.historyLimit
    const startedAt = now()

    const record: RunRecord = {
      id: req.runId,
      scriptId: req.scriptId ?? null,
      scriptName: req.draft?.name ?? '',
      scriptRevision: null,
      trigger: req.trigger,
      dryRun: req.dryRun === true,
      tabId: req.tabId,
      targetUrl: '',
      targetHost: '',
      startedAt,
      finishedAt: null,
      durationMs: null,
      status: 'running',
      errorCode: null,
      error: null,
      result: null,
      resultTruncated: false,
      logs: [],
      charged: false
    }

    const finish = async (patch: Partial<RunRecord>): Promise<RunRecord> => {
      const finishedAt = now()
      Object.assign(record, {finishedAt, durationMs: finishedAt - startedAt}, patch)
      if (record.error) record.error = record.error.slice(0, HISTORY_BOUNDS.maxErrorChars)
      await deps.saveRun({...record}, limit)
      diag('run.finished', {trigger: record.trigger, status: record.status, errorCode: record.errorCode, host: record.targetHost, durationMs: record.durationMs, charged: record.charged})
      return {...record}
    }
    const block = (code: string, error: string, status: RunRecord['status'] = 'blocked') => finish({status, errorCode: code, error})

    // 1. Resolve code.
    let code: string
    let pattern: string
    let timeoutMs = settings.defaultTimeoutMs
    if (req.scriptId) {
      const script = await deps.getScript(req.scriptId)
      if (!script) return block(ErrorCode.SCRIPT_NOT_FOUND, 'Script not found.', 'error')
      record.scriptName = script.name
      record.scriptRevision = script.revision
      if (!script.enabled && (req.trigger === 'page' || req.trigger === 'auto')) {
        return block(ErrorCode.SCRIPT_DISABLED, 'The script is disabled.')
      }
      code = script.code
      pattern = script.urlPattern
      if (script.timeoutMs > 0) timeoutMs = script.timeoutMs
    } else if (req.draft) {
      if (req.trigger === 'page' || req.trigger === 'auto') return block(ErrorCode.INVALID_INPUT, 'Unsaved code cannot run from the page.')
      record.scriptName = req.draft.name || 'Unsaved draft'
      code = req.draft.code
      pattern = req.draft.urlPattern
      if (req.draft.timeoutMs && req.draft.timeoutMs > 0) timeoutMs = req.draft.timeoutMs
    } else {
      return block(ErrorCode.INVALID_INPUT, 'Nothing to run.', 'error')
    }
    if (!code.trim()) return block(ErrorCode.INVALID_INPUT, 'The script has no code.', 'error')

    // 2. Validate the bound tab. Never fall back to "the active tab".
    const tab = await deps.getTab(req.tabId)
    if (!tab) return block(ErrorCode.TAB_GONE, 'The target tab no longer exists.')
    record.targetUrl = redactUrl(tab.url)
    record.targetHost = hostnameOf(tab.url)
    if (isRestrictedUrl(tab.url)) return block(ErrorCode.RESTRICTED_PAGE, 'The browser does not allow scripts on this page.')
    if (req.expectedUrl && !sameDocumentUrl(req.expectedUrl, tab.url)) {
      return block(ErrorCode.TAB_CHANGED, `The tab moved to ${hostnameOf(tab.url) || 'another page'} after the run was requested.`)
    }
    if ((req.trigger === 'page' || req.trigger === 'auto') && !matchesUrlPattern(pattern, tab.url)) {
      return block(ErrorCode.PATTERN_MISMATCH, 'This page does not match the script URL pattern.')
    }

    // 3. Reserve entitlement (dry runs report only and are never charged).
    let grantId: string | null = null
    if (!record.dryRun) {
      const auth = await deps.provider.authorize(req.runId)
      if (!auth.ok) return block(auth.code, auth.error)
      grantId = auth.grantId
    }

    await deps.saveRun({...record}, limit)

    // 4. Execute with a background-enforced deadline and cancel hook.
    let cancelResolve: () => void = () => {}
    const cancelled = new Promise<'cancel'>((r) => (cancelResolve = () => r('cancel')))
    active.set(req.runId, {tabId: req.tabId, cancel: () => cancelResolve()})
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<'timeout'>((r) => {
      timer = setTimeout(() => r('timeout'), timeoutMs + grace)
    })

    let outcome: TabExecution | 'timeout' | 'cancel'
    try {
      outcome = await Promise.race([
        deps.executeInTab(req.tabId, code, req.runId, {dryRun: record.dryRun, timeoutMs, scriptName: record.scriptName}),
        deadline,
        cancelled
      ])
    } catch (err) {
      outcome = {kind: 'injection-error', code: ErrorCode.INJECTION_FAILED, error: err instanceof Error ? err.message : String(err)}
    } finally {
      if (timer) clearTimeout(timer)
      active.delete(req.runId)
    }

    let patch: Partial<RunRecord>
    if (outcome === 'timeout') {
      void deps.cancelInTab(req.tabId, req.runId)
      patch = {status: 'timeout', errorCode: ErrorCode.TIMEOUT, error: `No result within ${Math.round(timeoutMs / 1000)}s. The page may be unresponsive; the script was asked to stop.`}
    } else if (outcome === 'cancel') {
      patch = {status: 'cancelled', errorCode: ErrorCode.CANCELLED, error: 'Cancelled by user.'}
    } else if (outcome.kind === 'injection-error') {
      patch = {status: outcome.code === ErrorCode.RESTRICTED_PAGE || outcome.code === ErrorCode.PERMISSION_DENIED ? 'blocked' : 'error', errorCode: outcome.code, error: outcome.error}
    } else {
      const r = outcome.result
      const logs = boundLogs(r.logs)
      if (r.ok) {
        const bounded = boundResult(r.result)
        patch = {status: 'success', result: bounded.result, resultTruncated: bounded.truncated, logs}
      } else {
        const status = r.code === 'TIMEOUT' ? 'timeout' : r.code === 'CANCELLED' ? 'cancelled' : 'error'
        patch = {status, errorCode: r.code, error: r.error, logs}
      }
    }

    // 5. Charge only successful, non-dry runs.
    if (grantId) {
      const settled = await deps.provider.settle(grantId, patch.status === 'success' ? 'success' : 'failure')
      patch.charged = settled.charged
    }
    return finish(patch)
  }

  async function cancel(runId: string): Promise<boolean> {
    const a = active.get(runId)
    if (!a) return false
    await deps.cancelInTab(a.tabId, runId)
    a.cancel()
    return true
  }

  return {start, cancel, activeRuns: () => Array.from(active.keys())}
}
