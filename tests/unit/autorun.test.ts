import {describe, expect, it, vi} from 'vitest'
import {installChromeMock} from './chrome-mock'

installChromeMock()
const {createAutoRunner, isAutoRunEligible} = await import('../../src/background/autorun')
const {DEFAULT_SETTINGS} = await import('../../src/lib/settings')
const {normalizeStoredScript} = await import('../../src/lib/validation')
import type {RunManager, RunRequest} from '../../src/background/run-manager'
import type {RunRecord, Script, Settings} from '../../src/lib/types'

function script(over: Partial<Script> & {id: string}): Script {
  const base = normalizeStoredScript({id: over.id, name: over.id, code: 'return 1', urlPattern: 'https://a.com/*'})!
  return {...base, ...over, autoRun: {...base.autoRun, ...(over.autoRun ?? {})}}
}

function record(req: RunRequest, status: RunRecord['status'] = 'success'): RunRecord {
  return {
    id: req.runId,
    scriptId: req.scriptId ?? null,
    scriptName: '',
    scriptRevision: 1,
    trigger: req.trigger,
    dryRun: !!req.dryRun,
    tabId: req.tabId,
    targetUrl: '',
    targetHost: '',
    startedAt: 0,
    finishedAt: 0,
    durationMs: 0,
    status,
    errorCode: status === 'success' ? null : 'SCRIPT_ERROR',
    error: null,
    result: null,
    resultTruncated: false,
    logs: [],
    charged: false
  }
}

function setup(scripts: Script[], opts: {settings?: Partial<Settings>; delivered?: boolean; runImpl?: (req: RunRequest) => Promise<RunRecord>} = {}) {
  let t = 1_000_000
  const starts: RunRequest[] = []
  const runs: RunManager = {
    start: vi.fn(async (req: RunRequest) => {
      starts.push(req)
      return opts.runImpl ? opts.runImpl(req) : record(req)
    }),
    cancel: vi.fn(async () => true),
    activeRuns: () => []
  }
  const saved: RunRecord[] = []
  const reported: RunRecord[] = []
  const sendToTab = vi.fn(async () => opts.delivered ?? false)
  const runner = createAutoRunner({
    runs,
    getScripts: async () => scripts,
    getSettings: async () => ({...DEFAULT_SETTINGS, ...opts.settings}),
    sendToTab,
    saveRun: async (r) => void saved.push(r),
    report: (_tab, r) => void reported.push(r),
    now: () => t
  })
  return {runner, starts, saved, reported, sendToTab, advance: (ms: number) => (t += ms)}
}

const URL_A = 'https://a.com/page'

describe('auto-run eligibility', () => {
  it('is off by default', () => {
    expect(isAutoRunEligible(script({id: 'x'}))).toBe(false)
  })
  it('requires enabled script, enabled auto-run and a specific pattern', () => {
    expect(isAutoRunEligible(script({id: 'x', autoRun: {enabled: true, requireConfirm: false, debounceMs: 60000, dryRun: false}}))).toBe(true)
    expect(isAutoRunEligible(script({id: 'x', enabled: false, autoRun: {enabled: true, requireConfirm: false, debounceMs: 60000, dryRun: false}}))).toBe(false)
    expect(isAutoRunEligible(script({id: 'x', urlPattern: '*://*/*', autoRun: {enabled: true, requireConfirm: false, debounceMs: 60000, dryRun: false}}))).toBe(false)
    expect(isAutoRunEligible(script({id: 'x', urlPattern: '', autoRun: {enabled: true, requireConfirm: false, debounceMs: 60000, dryRun: false}}))).toBe(false)
  })
})

const AUTO = {enabled: true, requireConfirm: false, debounceMs: 60_000, dryRun: false}

describe('auto-runner', () => {
  it('runs nothing for scripts that did not opt in', async () => {
    const {runner, starts} = setup([script({id: 'a'})])
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(0)
  })

  it('runs opted-in matching scripts bound to the tab and URL', async () => {
    const {runner, starts, reported} = setup([script({id: 'a', autoRun: AUTO}), script({id: 'b', urlPattern: 'https://other.com/*', autoRun: AUTO})])
    await runner.onTabComplete(7, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(1)
    expect(starts[0]).toMatchObject({trigger: 'auto', tabId: 7, expectedUrl: URL_A, scriptId: 'a'})
    expect(reported).toHaveLength(1)
  })

  it('respects the global kill switch', async () => {
    const {runner, starts} = setup([script({id: 'a', autoRun: AUTO})], {settings: {autoRunGloballyEnabled: false}})
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(0)
  })

  it('debounces per script and tab', async () => {
    const {runner, starts, advance} = setup([script({id: 'a', autoRun: AUTO})])
    await runner.onTabComplete(1, URL_A)
    await runner.onTabComplete(1, URL_A)
    await runner.onTabComplete(2, URL_A)
    await runner.idle()
    expect(starts.map((s) => s.tabId)).toEqual([1, 2])
    advance(61_000)
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(3)
  })

  it('passes dry-run through', async () => {
    const {runner, starts} = setup([script({id: 'a', autoRun: {...AUTO, dryRun: true}})])
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(starts[0].dryRun).toBe(true)
  })

  it('limits concurrency', async () => {
    let active = 0
    let peak = 0
    const scripts = Array.from({length: 6}, (_, i) => script({id: 's' + i, autoRun: AUTO}))
    const {runner, starts} = setup(scripts, {
      settings: {autoRunConcurrency: 2},
      runImpl: async (req) => {
        active++
        peak = Math.max(peak, active)
        await new Promise((r) => setTimeout(r, 5))
        active--
        return record(req)
      }
    })
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(6)
    expect(peak).toBe(2)
  })

  it('reports failures instead of dropping them', async () => {
    const {runner, reported} = setup([script({id: 'a', autoRun: AUTO})], {runImpl: async (req) => record(req, 'error')})
    await runner.onTabComplete(1, URL_A)
    await runner.idle()
    expect(reported[0].status).toBe('error')
  })

  it('asks the page panel when confirmation is required', async () => {
    const {runner, starts, sendToTab, saved} = setup([script({id: 'a', autoRun: {...AUTO, requireConfirm: true}})], {delivered: true})
    await runner.onTabComplete(3, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(0)
    expect(sendToTab).toHaveBeenCalledWith(3, expect.objectContaining({type: 'autorun:pending', scriptId: 'a'}))
    expect(saved).toHaveLength(0)
  })

  it('records a skipped run when confirmation cannot be shown', async () => {
    const {runner, starts, saved, reported} = setup([script({id: 'a', autoRun: {...AUTO, requireConfirm: true}})], {delivered: false})
    await runner.onTabComplete(3, URL_A)
    await runner.idle()
    expect(starts).toHaveLength(0)
    expect(saved[0]).toMatchObject({status: 'skipped', errorCode: 'CONFIRMATION_UNAVAILABLE', charged: false, targetHost: 'a.com'})
    expect(reported).toHaveLength(1)
  })
})
