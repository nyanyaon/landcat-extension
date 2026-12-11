import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const history = await import('../../src/lib/history')
import type {RunRecord} from '../../src/lib/types'

beforeEach(() => mock.reset())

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
