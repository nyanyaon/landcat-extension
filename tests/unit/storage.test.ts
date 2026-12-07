import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const storage = await import('../../src/lib/storage')
const {validateDraft} = await import('../../src/lib/validation')

const base = {name: 'A', description: '', urlPattern: 'https://example.com/*', code: 'return 1'}

beforeEach(() => mock.reset())

describe('validateDraft', () => {
  it('requires name and code', () => {
    const e = validateDraft({...base, name: ' ', code: ''})
    expect(e.name).toBeTruthy()
    expect(e.code).toBeTruthy()
  })
  it('rejects bad patterns and auto-run with broad or missing patterns', () => {
    expect(validateDraft({...base, urlPattern: 'example.com'}).urlPattern).toBeTruthy()
    expect(validateDraft({...base, urlPattern: '', autoRun: {enabled: true}}).autoRun).toBeTruthy()
    expect(validateDraft({...base, urlPattern: '*://*/*', autoRun: {enabled: true}}).autoRun).toBeTruthy()
    expect(validateDraft({...base, autoRun: {enabled: true}})).toEqual({})
  })
  it('bounds timeouts', () => {
    expect(validateDraft({...base, timeoutMs: 10}).timeoutMs).toBeTruthy()
    expect(validateDraft({...base, timeoutMs: 0})).toEqual({})
  })
})

describe('migration v1 → v2', () => {
  it('normalizes legacy records, disables auto-run and fixes the scroll helper', async () => {
    const oldScroll = `async function scrollUntilEnd() {
  while (!window.hasReachedEndOfInfiniteScroll && !window.inCallback) {
    window.scrollTo(0, document.body.scrollHeight)
    await new Promise((r) => setTimeout(r, 100))
  }
}`
    await chrome.storage.local.set({
      landcat_scripts: [
        {id: 'a', name: 'Auto', description: '', urlPattern: '*://x.com/*', code: 'return 1', createdAt: 1, updatedAt: 2, autoRun: true},
        {id: 'b', name: 'Market', description: '', urlPattern: '', code: oldScroll, createdAt: 1, updatedAt: 1, remoteId: 7, remoteBase: 'https://cat.example'},
        {id: '', code: 'broken'},
        'garbage'
      ]
    })
    await storage.ensureMigrated()
    const scripts = await storage.getAllScripts()
    expect(scripts.map((s) => s.id)).toEqual(['a', 'b'])
    const a = scripts[0]
    expect(a.autoRun.enabled).toBe(false)
    expect(a.revision).toBe(1)
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(a.enabled).toBe(true)
    const b = scripts[1]
    expect(b.code).toContain('if (!window.inCallback)')
    expect(b.source).toMatchObject({kind: 'remote', remoteId: '7', trust: 'unsigned'})
    const notices = await storage.getMigrationNotices()
    expect(notices.some((n) => n.message.includes('Auto-run was turned off for 1'))).toBe(true)
    expect(mock.raw().landcat_schema_version).toBe(2)
  })

  it('is idempotent', async () => {
    await chrome.storage.local.set({landcat_scripts: [{id: 'a', name: 'A', code: 'x', autoRun: true}]})
    await storage.ensureMigrated()
    await storage.ensureMigrated()
    expect((await storage.getMigrationNotices()).length).toBe(1)
  })
})

describe('saveScript', () => {
  it('creates with defaults and rejects invalid drafts', async () => {
    const s = await storage.saveScript(base)
    expect(s).toMatchObject({revision: 1, enabled: true, favorite: false, autoRun: {enabled: false, requireConfirm: true}})
    await expect(storage.saveScript({...base, code: ''})).rejects.toBeInstanceOf(storage.ValidationError)
  })

  it('bumps revision only when code or pattern change and keeps restore points on request', async () => {
    const s = await storage.saveScript(base)
    const renamed = await storage.saveScript({...base, id: s.id, name: 'B'})
    expect(renamed.revision).toBe(1)
    const changed = await storage.saveScript({...base, id: s.id, code: 'return 2'}, {restorePoint: 'Before update'})
    expect(changed.revision).toBe(2)
    const points = await storage.getRestorePoints(s.id)
    expect(points).toHaveLength(1)
    expect(points[0].script.code).toBe('return 1')
    const restored = await storage.restoreScript(s.id, points[0].savedAt)
    expect(restored.code).toBe('return 1')
    expect(restored.revision).toBe(3)
  })

  it('serializes concurrent saves without losing scripts', async () => {
    await Promise.all(Array.from({length: 20}, (_, i) => storage.saveScript({...base, name: 'S' + i})))
    expect(await storage.getAllScripts()).toHaveLength(20)
  })

  it('bulk disable also turns off auto-run', async () => {
    const s = await storage.saveScript({...base, autoRun: {enabled: true}})
    expect(s.autoRun.enabled).toBe(true)
    const [after] = await storage.patchScripts([s.id], {enabled: false})
    expect(after.enabled).toBe(false)
    expect(after.autoRun.enabled).toBe(false)
  })
})
