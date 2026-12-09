import {beforeEach, describe, expect, it, vi} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {createRunManager} = await import('../../src/background/run-manager')
const {createDevCreditsProvider, DEV_KEYS} = await import('../../src/lib/entitlement/dev-credits')
const {DEFAULT_SETTINGS} = await import('../../src/lib/settings')
const {normalizeStoredScript} = await import('../../src/lib/validation')
import type {TabExecution} from '../../src/lib/executor'
import type {RunRecord, Script} from '../../src/lib/types'

function script(over: Partial<Script> = {}): Script {
  return {...normalizeStoredScript({id: 's1', name: 'S1', code: 'return 1', urlPattern: 'https://a.com/*'})!, ...over}
}

function ok(result: unknown, logs: string[] = []): TabExecution {
  return {kind: 'page', result: {ok: true, result, logs: logs.map((m) => ({level: 'info', message: m, at: 1})), durationMs: 5}}
}

function setup(opts: {tabs?: Record<number, string>; scripts?: Script[]; exec?: (tabId: number, code: string, runId: string) => Promise<TabExecution>} = {}) {
  const tabs = opts.tabs ?? {1: 'https://a.com/page'}
  const scripts = opts.scripts ?? [script()]
  const history: RunRecord[] = []
  const provider = createDevCreditsProvider('s')
  const exec = vi.fn(opts.exec ?? (async () => ok(42)))
  const cancelInTab = vi.fn(async () => true)
  const authorize = vi.spyOn(provider, 'authorize')
  const manager = createRunManager({
    provider,
    getScript: async (id) => scripts.find((s) => s.id === id) ?? null,
    getSettings: async () => ({...DEFAULT_SETTINGS, defaultTimeoutMs: 1000}),
    getTab: async (id) => (tabs[id] !== undefined ? {id, url: tabs[id]} : null),
    executeInTab: exec,
    cancelInTab,
    saveRun: async (r) => {
      const i = history.findIndex((h) => h.id === r.id)
      if (i >= 0) history[i] = r
      else history.unshift(r)
    },
    graceMs: 10
  })
  return {manager, provider, exec, history, authorize, cancelInTab}
}

const balance = async () => (await chrome.storage.local.get(DEV_KEYS.balance))[DEV_KEYS.balance] as number

beforeEach(() => mock.reset())

describe('run manager — charging', () => {
  it('charges a successful run exactly once', async () => {
    const {manager, history} = setup()
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, expectedUrl: 'https://a.com/page', scriptId: 's1'})
    expect(rec).toMatchObject({status: 'success', charged: true, result: 42, targetHost: 'a.com', scriptRevision: 1})
    expect(await balance()).toBe(9)
    expect(history).toHaveLength(1)
    expect(history[0].status).toBe('success')
  })

  it('does not charge a failed script', async () => {
    const {manager} = setup({exec: async () => ({kind: 'page', result: {ok: false, code: 'SCRIPT_ERROR', error: 'boom', logs: [], durationMs: 1}})})
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec).toMatchObject({status: 'error', errorCode: 'SCRIPT_ERROR', charged: false})
    expect(await balance()).toBe(10)
  })

  it('blocks restricted pages before authorizing or injecting', async () => {
    const {manager, exec, authorize} = setup({tabs: {1: 'chrome://extensions'}})
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec).toMatchObject({status: 'blocked', errorCode: 'RESTRICTED_PAGE', charged: false})
    expect(exec).not.toHaveBeenCalled()
    expect(authorize).not.toHaveBeenCalled()
  })

  it('does not charge injection failures (e.g. missing permission)', async () => {
    const {manager} = setup({exec: async () => ({kind: 'injection-error', code: 'PERMISSION_DENIED', error: 'Cannot access contents of url'})})
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec).toMatchObject({status: 'blocked', errorCode: 'PERMISSION_DENIED', charged: false})
    expect(await balance()).toBe(10)
  })

  it('does not authorize or charge dry runs', async () => {
    const {manager, authorize} = setup()
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1', dryRun: true})
    expect(rec).toMatchObject({status: 'success', dryRun: true, charged: false})
    expect(authorize).not.toHaveBeenCalled()
  })

  it('records a blocked run when credits are exhausted', async () => {
    await chrome.storage.local.set({[DEV_KEYS.balance]: 0, [DEV_KEYS.init]: true})
    const {manager, exec, history} = setup()
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec).toMatchObject({status: 'blocked', errorCode: 'NO_ENTITLEMENT'})
    expect(exec).not.toHaveBeenCalled()
    expect(history[0].errorCode).toBe('NO_ENTITLEMENT')
  })
})

describe('run manager — target tab binding', () => {
  it('runs in the exact tab requested, never another', async () => {
    const {manager, exec} = setup({tabs: {1: 'https://a.com/page', 2: 'https://a.com/other'}})
    await manager.start({runId: 'r1', trigger: 'popup', tabId: 2, expectedUrl: 'https://a.com/other', scriptId: 's1'})
    expect(exec.mock.calls[0][0]).toBe(2)
  })

  it('refuses when the tab navigated after the user confirmed', async () => {
    const {manager, exec} = setup({tabs: {1: 'https://evil.com/'}})
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, expectedUrl: 'https://a.com/page', scriptId: 's1'})
    expect(rec).toMatchObject({status: 'blocked', errorCode: 'TAB_CHANGED', charged: false})
    expect(exec).not.toHaveBeenCalled()
  })

  it('refuses when the tab is gone', async () => {
    const {manager} = setup({tabs: {}})
    expect((await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 9, scriptId: 's1'})).errorCode).toBe('TAB_GONE')
  })

  it('page-triggered runs require a pattern match and an enabled script', async () => {
    const {manager} = setup({tabs: {1: 'https://b.com/'}})
    expect((await manager.start({runId: 'r1', trigger: 'page', tabId: 1, scriptId: 's1'})).errorCode).toBe('PATTERN_MISMATCH')
    const s2 = setup({scripts: [script({enabled: false})]})
    expect((await s2.manager.start({runId: 'r2', trigger: 'page', tabId: 1, scriptId: 's1'})).errorCode).toBe('SCRIPT_DISABLED')
  })

  it('runs only installed scripts: code sent with the request is ignored', async () => {
    const {manager, exec} = setup()
    for (const trigger of ['sidebar', 'page'] as const) {
      // A pre-3.5 caller passing `draft` gets nothing run.
      const rec = await manager.start({runId: 'r-' + trigger, trigger, tabId: 1, ...({draft: {name: 'x', code: 'return 1', urlPattern: ''}} as object)})
      expect(rec.errorCode).toBe('INVALID_INPUT')
    }
    expect(exec).not.toHaveBeenCalled()
  })

  it('redacts query strings from recorded URLs', async () => {
    const {manager} = setup({tabs: {1: 'https://a.com/page?token=abc#frag'}})
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec.targetUrl).toBe('https://a.com/page')
  })
})

describe('run manager — isolation, timeout and cancel', () => {
  it('keeps concurrent runs separate', async () => {
    const {manager, history} = setup({
      exec: async (_t, _c, runId) => {
        await new Promise((r) => setTimeout(r, runId === 'slow' ? 20 : 1))
        return ok(runId, ['log from ' + runId])
      }
    })
    const [a, b] = await Promise.all([
      manager.start({runId: 'slow', trigger: 'sidebar', tabId: 1, scriptId: 's1'}),
      manager.start({runId: 'fast', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    ])
    expect(a.logs.map((l) => l.message)).toEqual(['log from slow'])
    expect(b.logs.map((l) => l.message)).toEqual(['log from fast'])
    expect(history.map((h) => h.id).sort()).toEqual(['fast', 'slow'])
    expect(await balance()).toBe(8)
  })

  it('times out a hung page without charging and asks the page to stop', async () => {
    const {manager, cancelInTab} = setup({
      scripts: [script({timeoutMs: 1000})],
      exec: () => new Promise(() => {})
    })
    const rec = await manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(rec).toMatchObject({status: 'timeout', errorCode: 'TIMEOUT', charged: false})
    expect(cancelInTab).toHaveBeenCalledWith(1, 'r1')
    expect(await balance()).toBe(10)
  }, 5000)

  it('cancels an in-flight run', async () => {
    const {manager} = setup({exec: () => new Promise(() => {})})
    const p = manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    await new Promise((r) => setTimeout(r, 5))
    expect(manager.activeRuns()).toEqual(['r1'])
    expect(await manager.cancel('r1')).toBe(true)
    const rec = await p
    expect(rec).toMatchObject({status: 'cancelled', charged: false})
    expect(manager.activeRuns()).toEqual([])
  })

  it('writes a "running" record before executing', async () => {
    let seen: RunRecord | undefined
    const ctx = setup({
      exec: async () => {
        seen = {...ctx.history[0]}
        return ok(1)
      }
    })
    await ctx.manager.start({runId: 'r1', trigger: 'sidebar', tabId: 1, scriptId: 's1'})
    expect(seen?.status).toBe('running')
  })
})
