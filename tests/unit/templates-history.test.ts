import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {TEMPLATES, installTemplate, templateUpdates, updateFromTemplate, installedTemplateIds} = await import('../../src/lib/templates')
const {validateDraft} = await import('../../src/lib/validation')
const history = await import('../../src/lib/history')
const storage = await import('../../src/lib/storage')
import type {RunRecord} from '../../src/lib/types'

beforeEach(() => mock.reset())

describe('templates', () => {
  it('have unique ids, valid fields and parseable code', () => {
    const ids = new Set<string>()
    for (const t of TEMPLATES) {
      expect(ids.has(t.id), t.id).toBe(false)
      ids.add(t.id)
      expect(validateDraft(t), t.id).toEqual({})
      // Same wrapper the executor uses — must compile.
      expect(() => new Function('LandCat', '"use strict";\nreturn (async () => {\n' + t.code + '\n})()'), t.id).not.toThrow()
    }
    expect(TEMPLATES.filter((t) => t.group !== 'Starter')).toHaveLength(11)
  })

  it('every mutating template routes server writes through LandCat.mutate', () => {
    for (const t of TEMPLATES.filter((x) => x.mutates)) expect(t.code, t.id).toContain('LandCat.mutate(')
  })

  it('installs with version metadata and offers updates with a restore point', async () => {
    const t = TEMPLATES[0]
    const s = await installTemplate(t)
    expect(s.source).toEqual({kind: 'template', templateId: t.id, templateVersion: t.version})
    expect(installedTemplateIds(await storage.getAllScripts()).has(t.id)).toBe(true)
    expect(templateUpdates(await storage.getAllScripts())).toHaveLength(0)

    // The user edited the script locally, then a newer template version ships.
    await storage.saveScript({...s, code: 'return "edited"'})
    const next = {...t, version: t.version + 1, code: 'return "v2"'}
    TEMPLATES[0] = next
    try {
      const updates = templateUpdates(await storage.getAllScripts())
      expect(updates).toHaveLength(1)
      const updated = await updateFromTemplate(updates[0].script, next)
      expect(updated.code).toBe('return "v2"')
      expect(updated.source).toMatchObject({templateVersion: t.version + 1})
      expect((await storage.getRestorePoints(s.id))[0].script.code).toBe('return "edited"')
    } finally {
      TEMPLATES[0] = t
    }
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
