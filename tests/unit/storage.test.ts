import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const storage = await import('../../src/lib/storage')
const {validateDraft} = await import('../../src/lib/validation')

const base = {name: 'A', description: '', urlPattern: 'https://example.com/*', code: 'return 1'}
/** A script released to the paired LandCat account: the only kind `saveScript` accepts. */
const paired = (remoteId = '1') =>
  ({kind: 'remote', url: 'https://landcat.example/api/extension/v1/library', remoteId, version: '1', trust: 'paired'}) as const
const released = {...base, source: paired()}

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

describe('retired data', () => {
  it('is deleted on upgrade, even when the library is already at schema 2', async () => {
    await chrome.storage.local.set({
      landcat_schema_version: 2,
      landcat_scripts: [{id: 'keep', name: 'Mine', description: '', urlPattern: '', code: 'return 1', source: {kind: 'local'}}],
      landcat_run_history: [{id: 'r1'}],
      landcat_restore_points: {keep: [{savedAt: 1, reason: 'x', script: {}}]},
      landcat_backup_before_import: {savedAt: 1, scripts: []},
      landcat_samples_seeded: true,
      landcat_account: {email: 'clerk@example.org'},
      landcat_settings: {theme: 'dark', catalogUrl: 'https://cat.example', catalogKeys: [], trustedOrigins: ['https://x.example']}
    })
    await storage.ensureMigrated()
    const raw = mock.raw()
    for (const k of storage.RETIRED_KEYS) expect(raw).not.toHaveProperty(k)
    expect(raw.landcat_settings).toEqual({theme: 'dark'})
    // Scripts, including legacy ones, and history stay.
    expect((await storage.getAllScripts()).map((s) => s.id)).toEqual(['keep'])
    expect(raw.landcat_run_history).toEqual([{id: 'r1'}])
  })

  it('writes nothing when there is nothing to drop', async () => {
    await chrome.storage.local.set({landcat_schema_version: 2, landcat_settings: {theme: 'light'}})
    const before = JSON.stringify(mock.raw())
    await storage.ensureMigrated()
    await storage.ensureMigrated()
    expect(JSON.stringify(mock.raw())).toBe(before)
  })
})

describe('saveScript', () => {
  it('creates with defaults and rejects invalid drafts', async () => {
    const s = await storage.saveScript(released)
    expect(s).toMatchObject({revision: 1, enabled: true, favorite: false, autoRun: {enabled: false, requireConfirm: true}})
    await expect(storage.saveScript({...released, code: ''})).rejects.toBeInstanceOf(storage.ValidationError)
  })

  it('accepts code only from the paired LandCat account', async () => {
    for (const source of [
      undefined,
      {kind: 'local'} as const,
      {kind: 'sample'} as const,
      {kind: 'remote', url: 'https://x.example/s.js', remoteId: '1', trust: 'unsigned'} as const,
      {kind: 'remote', url: 'https://x.example/s.js', remoteId: '1', trust: 'signed'} as const,
      {kind: 'remote', url: 'https://landcat.example/api/extension/v1/library', trust: 'paired'} as const
    ]) {
      await expect(storage.saveScript({...base, source})).rejects.toMatchObject({code: 'NOT_FROM_LANDCAT'})
    }
    expect(await storage.getAllScripts()).toHaveLength(0)
  })

  it('cannot change the code of a script installed before 3.5.0 from elsewhere', async () => {
    await chrome.storage.local.set({landcat_scripts: [{id: 'old', name: 'Mine', description: '', urlPattern: '', code: 'return 1', source: {kind: 'local'}}]})
    await storage.ensureMigrated()
    await expect(storage.saveScript({...base, id: 'old', code: 'steal()'})).rejects.toMatchObject({code: 'NOT_FROM_LANDCAT'})
    // It stays and keeps running; only local options change.
    const [after] = await storage.patchScripts(['old'], {favorite: true})
    expect(after).toMatchObject({code: 'return 1', favorite: true})
  })

  it('bumps revision only when code or pattern change', async () => {
    const s = await storage.saveScript(released)
    const renamed = await storage.saveScript({...released, id: s.id, name: 'B'})
    expect(renamed.revision).toBe(1)
    const changed = await storage.saveScript({...released, id: s.id, code: 'return 2'})
    expect(changed.revision).toBe(2)
  })

  it('serializes concurrent saves without losing scripts', async () => {
    await Promise.all(Array.from({length: 20}, (_, i) => storage.saveScript({...base, name: 'S' + i, source: paired(String(i))})))
    expect(await storage.getAllScripts()).toHaveLength(20)
  })

  it('patches local run options, never code, and keeps auto-run off for a disabled script', async () => {
    const s = await storage.saveScript({...released, autoRun: {enabled: true}})
    expect(s.autoRun.enabled).toBe(true)
    const [opts] = await storage.patchScripts([s.id], {timeoutMs: 60_000, tags: ['a'], autoRun: {enabled: true, dryRun: true}})
    expect(opts).toMatchObject({code: 'return 1', timeoutMs: 60_000, tags: ['a'], autoRun: {enabled: true, dryRun: true}})
    const [after] = await storage.patchScripts([s.id], {enabled: false})
    expect(after.enabled).toBe(false)
    expect(after.autoRun.enabled).toBe(false)
    const [still] = await storage.patchScripts([s.id], {autoRun: {enabled: true}})
    expect(still.autoRun.enabled).toBe(false)
  })
})
