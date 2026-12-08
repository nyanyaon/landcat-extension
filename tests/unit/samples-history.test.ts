import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {SAMPLES, SAMPLES_SEEDED_KEY, addSamples, seedSamples} = await import('../../src/lib/samples')
const {validateDraft} = await import('../../src/lib/validation')
const {scriptSafety} = await import('../../src/lib/safety')
const history = await import('../../src/lib/history')
const storage = await import('../../src/lib/storage')
import type {RunRecord} from '../../src/lib/types'

beforeEach(() => mock.reset())

describe('sample scripts', () => {
  it('are valid, one read-only and one that changes through LandCat.mutate', () => {
    for (const s of SAMPLES) expect(validateDraft(s), s.name).toEqual({})
    expect(SAMPLES.map((s) => scriptSafety(s))).toEqual(['read-only', 'changes'])
    expect(SAMPLES[1].code).toContain('LandCat.mutate(')
  })

  it('seed an empty library once, even when called concurrently', async () => {
    await Promise.all([seedSamples(), seedSamples()])
    const list = await storage.getAllScripts()
    expect(list.map((s) => s.name)).toEqual(SAMPLES.map((s) => s.name))
    expect(list.every((s) => s.source.kind === 'sample')).toBe(true)

    // Deleted samples stay deleted.
    await storage.deleteScripts(list.map((s) => s.id))
    await seedSamples()
    expect(await storage.getAllScripts()).toHaveLength(0)
  })

  it('never touch an existing library', async () => {
    await storage.saveScript({name: 'Mine', description: '', urlPattern: '', code: 'return 1'})
    await seedSamples()
    expect((await storage.getAllScripts()).map((s) => s.name)).toEqual(['Mine'])
    expect((await chrome.storage.local.get(SAMPLES_SEEDED_KEY))[SAMPLES_SEEDED_KEY]).toBe(true)
  })

  it('can be added back on request without duplicates', async () => {
    expect(await addSamples()).toBe(2)
    expect(await addSamples()).toBe(0)
    expect(await storage.getAllScripts()).toHaveLength(2)
  })
})

function rec(id: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id,
    scriptId: 's',
    scriptName: 's',
    scriptRevision: 1,
    trigger: 'sidebar',
    dryRun: false,
    tabId: 1,
    targetUrl: 'https://a.com/',
    targetHost: 'a.com',
    startedAt: 1,
    finishedAt: null,
    durationMs: null,
    status: 'running',
    errorCode: null,
    error: null,
    result: null,
    resultTruncated: false,
    logs: [],
    charged: false,
    ...over
  }
}

describe('history', () => {
  it('upserts newest first and enforces the limit', async () => {
    for (let i = 0; i < 15; i++) await history.upsertRun(rec('r' + i), 10)
    const list = await history.getHistory()
    expect(list).toHaveLength(10)
    expect(list[0].id).toBe('r14')
    await history.upsertRun(rec('r14', {status: 'success'}), 10)
    expect((await history.getHistory())[0].status).toBe('success')
  })

  it('bounds results and logs', () => {
    const big = history.boundResult({s: 'x'.repeat(50_000)})
    expect(big.truncated).toBe(true)
    expect(String(big.result).length).toBeLessThanOrEqual(history.HISTORY_BOUNDS.maxResultChars + 1)
    const logs = history.boundLogs(Array.from({length: 500}, (_, i) => ({level: 'info' as const, message: 'm' + i, at: i})))
    expect(logs).toHaveLength(history.HISTORY_BOUNDS.maxLogLines + 1)
    expect(logs[0].message).toMatch(/dropped/)
  })

  it('marks runs interrupted by a worker restart', async () => {
    await history.upsertRun(rec('a'), 10)
    await history.upsertRun(rec('b', {status: 'success'}), 10)
    expect(await history.markInterruptedRuns()).toBe(1)
    const a = (await history.getHistory()).find((r) => r.id === 'a')!
    expect(a).toMatchObject({status: 'error', errorCode: 'INTERRUPTED'})
  })
})
