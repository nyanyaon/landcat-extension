import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const imp = await import('../../src/lib/import-scripts')
const storage = await import('../../src/lib/storage')

const settings = {trustedOrigins: ['https://trusted.example']}

function fetchReturning(body: string, init: ResponseInit = {}): typeof fetch {
  return (async () => new Response(body, init)) as unknown as typeof fetch
}

beforeEach(() => mock.reset())

describe('validateSourceUrl', () => {
  it('requires https except for localhost', () => {
    expect(() => imp.validateSourceUrl('http://example.com/x.js')).toThrow(/https/)
    expect(imp.validateSourceUrl('http://localhost:3000/x.js').hostname).toBe('localhost')
    expect(imp.validateSourceUrl('https://example.com/x.js').protocol).toBe('https:')
  })
  it('rejects non-URLs, credentials and other schemes', () => {
    expect(() => imp.validateSourceUrl('example.com/x.js')).toThrow()
    expect(() => imp.validateSourceUrl('https://user:pw@example.com/x')).toThrow(/credentials/)
    expect(() => imp.validateSourceUrl('javascript:alert(1)')).toThrow()
    expect(() => imp.validateSourceUrl('file:///etc/passwd')).toThrow()
  })
})

describe('trust labels', () => {
  it('labels local, allowlisted, unsigned and signed sources', () => {
    expect(imp.evaluateTrust(new URL('http://localhost/x'), settings)).toBe('local-dev')
    expect(imp.evaluateTrust(new URL('https://trusted.example/x'), settings)).toBe('allowlisted')
    expect(imp.evaluateTrust(new URL('https://random.example/x'), settings)).toBe('unsigned')
    expect(imp.evaluateTrust(new URL('https://random.example/x'), settings, true)).toBe('signed')
  })
})

describe('fetchBounded', () => {
  it('rejects bodies over the byte cap while streaming', async () => {
    const big = 'x'.repeat(2000)
    await expect(imp.fetchBounded('https://a/x', {maxBytes: 1000, fetchImpl: fetchReturning(big)})).rejects.toMatchObject({code: 'IMPORT_TOO_LARGE'})
  })
  it('rejects early on a large declared content-length', async () => {
    await expect(
      imp.fetchBounded('https://a/x', {maxBytes: 10, fetchImpl: fetchReturning('ok', {headers: {'content-length': '999999'}})})
    ).rejects.toMatchObject({code: 'IMPORT_TOO_LARGE'})
  })
  it('times out', async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch
    await expect(imp.fetchBounded('https://a/x', {timeoutMs: 20, fetchImpl: hang})).rejects.toMatchObject({code: 'IMPORT_TIMEOUT'})
  })
  it('reports HTTP errors', async () => {
    await expect(imp.fetchBounded('https://a/x', {fetchImpl: fetchReturning('no', {status: 404})})).rejects.toMatchObject({code: 'IMPORT_HTTP'})
  })
})

describe('parseImportBody', () => {
  const url = new URL('https://example.com/scripts/my-tool.js')
  it('accepts raw JS', () => {
    const [e] = imp.parseImportBody('return 1', url)
    expect(e).toMatchObject({name: 'my-tool', code: 'return 1'})
  })
  it('accepts list, single and flat shapes with metadata', () => {
    expect(imp.parseImportBody(JSON.stringify({publisher: 'P', scripts: [{id: 3, name: 'A', code: 'x', version: '1.2'}]}), url)[0]).toMatchObject({
      remoteId: '3',
      publisher: 'P',
      version: '1.2'
    })
    expect(imp.parseImportBody(JSON.stringify({script: {name: 'B', code: 'y'}}), url)[0].name).toBe('B')
    expect(imp.parseImportBody(JSON.stringify({name: 'C', code: 'z'}), url)[0].name).toBe('C')
  })
  it('bounds script count and rejects unknown shapes', () => {
    const many = {scripts: Array.from({length: imp.IMPORT_LIMITS.maxScripts + 1}, () => ({code: 'x'}))}
    expect(() => imp.parseImportBody(JSON.stringify(many), url)).toThrow(/limit/)
    expect(() => imp.parseImportBody(JSON.stringify({foo: 1}), url)).toThrow(/Unrecognized/)
    expect(() => imp.parseImportBody('', url)).toThrow()
  })
  it('flags oversized fields as problems', () => {
    expect(imp.entryProblems({name: 'x'.repeat(500), description: '', urlPattern: '', code: 'x'})).not.toHaveLength(0)
    expect(imp.entryProblems({name: 'x', description: '', urlPattern: '', code: ''})).toContain('No code.')
  })
})

describe('review → install flow', () => {
  it('never saves while fetching and detects duplicates on re-import', async () => {
    const body = JSON.stringify({scripts: [{id: 1, name: 'Tool', code: 'return 1', urlPattern: 'https://a.com/*'}]})
    const ctx = {installed: [] as Awaited<ReturnType<typeof storage.getAllScripts>>, settings, fetchImpl: fetchReturning(body)}
    const [c] = await imp.fetchImportCandidates('https://cat.example/scripts', ctx)
    expect(await storage.getAllScripts()).toHaveLength(0)
    expect(c).toMatchObject({status: 'new', trust: 'unsigned', sizeBytes: 8})
    expect(c.contentHash).toMatch(/^[0-9a-f]{64}$/)

    const installed = await imp.installCandidate(c, 'install')
    expect(installed.source).toMatchObject({kind: 'remote', url: 'https://cat.example/scripts', remoteId: '1', trust: 'unsigned'})
    expect(installed.contentHash).toBe(c.contentHash)

    const again = await imp.fetchImportCandidates('https://cat.example/scripts', {...ctx, installed: await storage.getAllScripts()})
    expect(again[0].status).toBe('identical')

    const changed = JSON.stringify({scripts: [{id: 1, name: 'Tool', code: 'return 2', urlPattern: 'https://a.com/*'}]})
    const [upd] = await imp.fetchImportCandidates('https://cat.example/scripts', {...ctx, installed: await storage.getAllScripts(), fetchImpl: fetchReturning(changed)})
    expect(upd.status).toBe('update')
    const updated = await imp.installCandidate(upd, 'update')
    expect(updated.id).toBe(installed.id)
    expect(updated.revision).toBe(2)
    expect((await storage.getRestorePoints(installed.id))[0].script.code).toBe('return 1')
    expect(await storage.getAllScripts()).toHaveLength(1)
  })

  it('flags same-name scripts from other sources as conflicts', async () => {
    await storage.saveScript({name: 'Tool', description: '', urlPattern: '', code: 'local'})
    const [c] = await imp.fetchImportCandidates('https://x.example/t.js', {
      installed: await storage.getAllScripts(),
      settings,
      fetchImpl: fetchReturning(JSON.stringify({name: 'Tool', code: 'remote'}))
    })
    expect(c.status).toBe('conflict')
  })

  it('refuses to install candidates with problems', async () => {
    const [c] = await imp.buildCandidates([{name: 'x', description: '', urlPattern: '', code: ''}], {sourceUrl: 'https://a/x', trust: 'unsigned', installed: []})
    await expect(imp.installCandidate(c, 'install')).rejects.toThrow()
  })
})
