// Script execution in the page's MAIN world.
//
// `runInPage` is serialized by chrome.scripting and evaluated inside the page,
// so it must be fully self-contained (no imports, no outer references).
//
// Isolation: every run gets its own `LandCat` helper object and its own log
// buffer, keyed by runId under `window.__landcatRuns`. Concurrent runs in the
// same page never share or overwrite each other's logs.
//
// Timeouts and cancellation are cooperative inside the page (helpers throw
// once the run is cancelled, `LandCat.signal` aborts) and enforced from the
// background as well: the background stops waiting and records the outcome
// even if the page is stuck in a synchronous loop. JavaScript cannot be
// force-killed in a page, so code that ignores the signal may keep running.

import {classifyInjectionError, ErrorCode} from './errors'
import type {LogLine, PageRunResult} from './types'

export type PageRunOptions = {
  dryRun: boolean
  timeoutMs: number
  scriptName: string
}

export function runInPage(userCode: string, runId: string, opts: PageRunOptions): Promise<PageRunResult> {
  type Log = {level: 'info' | 'warn' | 'error'; message: string; at: number}
  type RunState = {logs: Log[]; cancelled: boolean; reason: string; controller: AbortController; onStop?: (reason: string) => void}

  const w = window as unknown as {__landcatRuns?: Record<string, RunState>}
  const runs = (w.__landcatRuns = w.__landcatRuns || {})
  const state: RunState = {logs: [], cancelled: false, reason: '', controller: new AbortController()}
  runs[runId] = state
  const started = Date.now()
  const MAX_LOGS = 1000

  const fmt = (args: unknown[]) =>
    args
      .map((a) => {
        if (typeof a === 'string') return a
        if (a instanceof Error) return a.stack || a.message
        try {
          return JSON.stringify(a)
        } catch {
          return String(a)
        }
      })
      .join(' ')

  const push = (level: Log['level'], args: unknown[]) => {
    if (state.logs.length >= MAX_LOGS) state.logs.shift()
    state.logs.push({level, message: fmt(args), at: Date.now()})
  }

  class CancelledError extends Error {
    constructor(reason: string) {
      super(reason === 'timeout' ? 'Run timed out' : 'Run cancelled')
      this.name = 'CancelledError'
    }
  }

  const check = () => {
    if (state.cancelled) throw new CancelledError(state.reason)
  }

  const sleep = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => {
        state.controller.signal.removeEventListener('abort', onAbort)
        resolve()
      }, ms)
      const onAbort = () => {
        clearTimeout(t)
        reject(new CancelledError(state.reason))
      }
      if (state.controller.signal.aborted) onAbort()
      else state.controller.signal.addEventListener('abort', onAbort, {once: true})
    })

  const $ = (sel: string, root?: ParentNode) => (root || document).querySelector(sel)
  const $$ = (sel: string, root?: ParentNode) => Array.from((root || document).querySelectorAll(sel))

  const LandCat = {
    runId,
    dryRun: opts.dryRun,
    signal: state.controller.signal,
    log: (...args: unknown[]) => push('info', args),
    warn: (...args: unknown[]) => push('warn', args),
    error: (...args: unknown[]) => push('error', args),
    /** Throws if the run has been cancelled or timed out. Call inside long loops. */
    checkCancelled: check,
    wait: async (ms: number) => {
      check()
      await sleep(ms)
    },
    getData(selector: string, attr?: string) {
      const el = $(selector)
      if (!el) return null
      return attr ? el.getAttribute(attr) : (el.textContent || '').trim()
    },
    getAll(selector: string, attr?: string) {
      return $$(selector).map((el) => (attr ? el.getAttribute(attr) : (el.textContent || '').trim()))
    },
    getValue(selector: string) {
      const el = $(selector) as HTMLInputElement | null
      return el ? el.value : null
    },
    getTable(selector?: string) {
      const table = selector ? $(selector) : document.querySelector('table')
      if (!table) return []
      return $$('tr', table).map((tr) => $$('th,td', tr).map((c) => (c.textContent || '').trim()))
    },
    async waitFor(selector: string, timeout?: number) {
      const limit = typeof timeout === 'number' ? timeout : 5000
      const t0 = Date.now()
      while (Date.now() - t0 < limit) {
        check()
        const el = $(selector)
        if (el) return el
        await sleep(100)
      }
      throw new Error('waitFor: timeout waiting for ' + selector)
    },
    /**
     * Run a side effect, or only report it in dry-run mode. Scripts should
     * wrap every server-mutating request in this.
     */
    async mutate<T>(label: string, fn: () => Promise<T> | T): Promise<T | null> {
      check()
      if (opts.dryRun) {
        push('info', ['[dry-run] would: ' + label])
        return null
      }
      return await fn()
    },
    async fillForm(map: Record<string, unknown>) {
      const entries = Object.entries(map || {})
      for (const [selector, value] of entries) {
        check()
        const el = $(selector) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
        if (!el) {
          push('warn', ['fillForm: selector not found ' + selector])
          continue
        }
        if (opts.dryRun) {
          push('info', ['[dry-run] would fill ' + selector])
          continue
        }
        ;(el as HTMLElement).focus()
        if (el.tagName === 'SELECT') (el as HTMLSelectElement).value = String(value)
        else if ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio')
          (el as HTMLInputElement).checked = Boolean(value)
        else {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
          const desc = Object.getOwnPropertyDescriptor(proto, 'value')
          if (desc && desc.set) desc.set.call(el, String(value))
          else (el as HTMLInputElement).value = String(value)
        }
        el.dispatchEvent(new Event('input', {bubbles: true}))
        el.dispatchEvent(new Event('change', {bubbles: true}))
      }
      return entries.length
    },
    click(selector: string) {
      check()
      const el = $(selector) as HTMLElement | null
      if (!el) throw new Error('click: selector not found ' + selector)
      if (opts.dryRun) {
        push('info', ['[dry-run] would click ' + selector])
        return false
      }
      el.click()
      return true
    },
    submit(selector?: string) {
      check()
      const el = $(selector || 'form') as HTMLFormElement | null
      if (!el) throw new Error('submit: form not found')
      if (opts.dryRun) {
        push('info', ['[dry-run] would submit ' + (selector || 'form')])
        return false
      }
      if (typeof el.requestSubmit === 'function') el.requestSubmit()
      else el.submit()
      return true
    },
    /** Scroll an infinite list until the page sets `window.hasReachedEndOfInfiniteScroll`. */
    async scrollUntilEnd(options?: {maxMs?: number; intervalMs?: number}) {
      const pw = window as unknown as {hasReachedEndOfInfiniteScroll?: boolean; inCallback?: boolean}
      const maxMs = options?.maxMs ?? 10 * 60_000
      const interval = options?.intervalMs ?? 100
      const t0 = Date.now()
      while (!pw.hasReachedEndOfInfiniteScroll) {
        check()
        if (Date.now() - t0 > maxMs) throw new Error('scrollUntilEnd: gave up after ' + maxMs + ' ms')
        if (!pw.inCallback) window.scrollTo(0, document.body.scrollHeight)
        await sleep(interval)
      }
    },
    /** Save `data` as a JSON (or text) file through the browser's download flow. */
    download(filename: string, data: unknown, mime?: string) {
      const isText = typeof data === 'string'
      const blob = new Blob([isText ? (data as string) : JSON.stringify(data)], {type: mime || (isText ? 'text/plain' : 'application/json')})
      const a = document.createElement('a')
      a.download = filename
      a.href = URL.createObjectURL(blob)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      push('info', ['downloaded ' + filename])
    },
    mountUI(selector: string, html: string, position?: InsertPosition) {
      const target = $(selector)
      if (!target) throw new Error('mountUI: selector not found ' + selector)
      const wrapper = document.createElement('div')
      wrapper.setAttribute('data-landcat-ui', 'true')
      wrapper.innerHTML = html
      target.insertAdjacentElement(position || 'beforeend', wrapper)
      return wrapper
    },
    unmountUI(selector?: string) {
      const root: ParentNode = (selector ? $(selector) : null) || document
      root.querySelectorAll('[data-landcat-ui]').forEach((el) => el.remove())
    }
  }

  const finish = (r: PageRunResult): PageRunResult => {
    delete runs[runId]
    return r
  }
  const safe = (v: unknown): unknown => {
    try {
      return JSON.parse(JSON.stringify(v === undefined ? null : v))
    } catch {
      return String(v)
    }
  }

  return new Promise<PageRunResult>((resolve) => {
    let settled = false
    const done = (r: PageRunResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(finish(r))
    }
    const stop = (reason: 'timeout' | 'cancel') => {
      state.cancelled = true
      state.reason = reason
      try {
        state.controller.abort()
      } catch {
        /* ignore */
      }
    }
    state.onStop = (reason: string) => {
      stop(reason === 'timeout' ? 'timeout' : 'cancel')
      done({
        ok: false,
        code: reason === 'timeout' ? 'TIMEOUT' : 'CANCELLED',
        error: reason === 'timeout' ? 'Timed out after ' + opts.timeoutMs + ' ms' : 'Cancelled by user',
        logs: state.logs.slice(),
        durationMs: Date.now() - started
      })
    }
    const timer = setTimeout(() => {
      state.onStop?.('timeout')
    }, opts.timeoutMs)

    let fn: (lc: typeof LandCat) => Promise<unknown>
    try {
      fn = new Function('LandCat', '"use strict";\nreturn (async () => {\n' + userCode + '\n})()') as typeof fn
    } catch (err) {
      const e = err as Error
      done({ok: false, code: 'SCRIPT_ERROR', error: e && e.stack ? e.stack : String(err), logs: state.logs.slice(), durationMs: Date.now() - started})
      return
    }
    Promise.resolve()
      .then(() => fn(LandCat))
      .then(
        (result) => done({ok: true, result: safe(result), logs: state.logs.slice(), durationMs: Date.now() - started}),
        (err) => {
          const e = err as Error
          if (state.cancelled) {
            done({
              ok: false,
              code: state.reason === 'timeout' ? 'TIMEOUT' : 'CANCELLED',
              error: state.reason === 'timeout' ? 'Timed out after ' + opts.timeoutMs + ' ms' : 'Cancelled by user',
              logs: state.logs.slice(),
              durationMs: Date.now() - started
            })
            return
          }
          done({ok: false, code: 'SCRIPT_ERROR', error: e && e.stack ? e.stack : String(err), logs: state.logs.slice(), durationMs: Date.now() - started})
        }
      )
  })
}

/** Injected to cancel a run. Self-contained. Returns whether the run was found. */
export function cancelInPage(runId: string): boolean {
  const w = window as unknown as {__landcatRuns?: Record<string, {onStop?: (r: string) => void}>}
  const st = w.__landcatRuns && w.__landcatRuns[runId]
  if (!st || !st.onStop) return false
  st.onStop('cancel')
  return true
}

export type TabExecution =
  | {kind: 'page'; result: PageRunResult}
  | {kind: 'injection-error'; code: string; error: string}

/** Inject `runInPage` into a specific tab (top frame only). */
export async function executeInTab(tabId: number, code: string, runId: string, opts: PageRunOptions): Promise<TabExecution> {
  try {
    const results = await chrome.scripting.executeScript({
      target: {tabId},
      world: 'MAIN',
      func: runInPage,
      args: [code, runId, opts]
    })
    const first = results && results[0]
    const result = first ? (first.result as PageRunResult | undefined) : undefined
    if (!result || typeof result !== 'object') {
      return {kind: 'injection-error', code: ErrorCode.INJECTION_FAILED, error: 'The page returned no result (it may have navigated or reloaded during the run).'}
    }
    return {kind: 'page', result}
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {kind: 'injection-error', code: classifyInjectionError(message), error: message}
  }
}

export async function cancelInTab(tabId: number, runId: string): Promise<boolean> {
  try {
    const results = await chrome.scripting.executeScript({target: {tabId}, world: 'MAIN', func: cancelInPage, args: [runId]})
    return Boolean(results && results[0] && results[0].result)
  } catch {
    return false
  }
}

export type {LogLine}
