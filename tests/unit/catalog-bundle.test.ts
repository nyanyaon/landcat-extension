import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {canonicalJson, catalogEndpoint, fetchCatalog} = await import('../../src/lib/catalog')
const {createBundle, parseBundle} = await import('../../src/lib/bundle')
const storage = await import('../../src/lib/storage')
const {lineDiff, diffStats} = await import('../../src/lib/diff')

beforeEach(() => mock.reset())

async function keyPair() {
  const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey)
  const sign = async (payload: string) => {
    const sig = new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, kp.privateKey, new TextEncoder().encode(payload)))
    return btoa(String.fromCharCode(...sig))
  }
  return {jwk, sign}
}

const scripts = [{id: 1, name: 'A', description: '', urlPattern: 'https://a.com/*', code: 'return 1'}]
const respond = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch

describe('catalog', () => {
  it('builds the endpoint from a base URL', () => {
    expect(catalogEndpoint('https://cat.example/').href).toBe('https://cat.example/api/public/scripts')
    expect(catalogEndpoint('https://cat.example/api/public/scripts').href).toBe('https://cat.example/api/public/scripts')
    expect(() => catalogEndpoint('http://cat.example')).toThrow()
  })

  it('canonical JSON is key-order independent', () => {
    expect(canonicalJson({b: 1, a: [{d: 1, c: 2}]})).toBe(canonicalJson({a: [{c: 2, d: 1}], b: 1}))
  })

  it('labels a verified signature as signed', async () => {
    const {jwk, sign} = await keyPair()
    const body = {scripts, signature: {keyId: 'k1', alg: 'ES256', value: await sign(canonicalJson(scripts))}}
    const res = await fetchCatalog('https://cat.example', {installed: [], settings: {trustedOrigins: [], catalogKeys: [{keyId: 'k1', jwk}]}, fetchImpl: respond(body)})
    expect(res.signature).toBe('valid')
    expect(res.candidates[0].trust).toBe('signed')
  })

  it('rejects a catalog whose signature does not verify', async () => {
    const {jwk, sign} = await keyPair()
    const tampered = [{...scripts[0], code: 'steal()'}]
    const body = {scripts: tampered, signature: {keyId: 'k1', value: await sign(canonicalJson(scripts))}}
    await expect(
      fetchCatalog('https://cat.example', {installed: [], settings: {trustedOrigins: [], catalogKeys: [{keyId: 'k1', jwk}]}, fetchImpl: respond(body)})
    ).rejects.toMatchObject({code: 'SIGNATURE_INVALID'})
  })

  it('labels unsigned / unknown-key catalogs as unsigned', async () => {
    const res = await fetchCatalog('https://cat.example', {installed: [], settings: {trustedOrigins: [], catalogKeys: []}, fetchImpl: respond({scripts})})
    expect(res.signature).toBe('missing')
    expect(res.candidates[0].trust).toBe('unsigned')
    const res2 = await fetchCatalog('https://cat.example', {
      installed: [],
      settings: {trustedOrigins: [], catalogKeys: []},
      fetchImpl: respond({scripts, signature: {keyId: 'nope', value: 'AA=='}})
    })
    expect(res2.signature).toBe('unknown-key')
    expect(res2.candidates[0].trust).toBe('unsigned')
  })
})

describe('bundle export/import', () => {
  it('round-trips and classifies changes', async () => {
    const a = await storage.saveScript({name: 'A', description: '', urlPattern: '', code: 'return 1'})
    const b = await storage.saveScript({name: 'B', description: '', urlPattern: 'https://b.com/*', code: 'return 2', autoRun: {enabled: true}})
    const bundle = createBundle(await storage.getAllScripts())
    expect(bundle).toMatchObject({format: 'landcat.scripts', schemaVersion: 2})

    const modified = JSON.parse(JSON.stringify(bundle))
    modified.scripts[1].code = 'return 3'
    modified.scripts.push({id: 'new', name: 'C', code: 'return 4'})
    modified.scripts.push({id: 'bad', name: 'D', code: ''})
    const preview = await parseBundle(JSON.stringify(modified), await storage.getAllScripts())
    expect(preview.unchanged.map((s) => s.id)).toEqual([a.id])
    expect(preview.changed.map((c) => c.incoming.id)).toEqual([b.id])
    expect(preview.added.map((s) => s.id)).toEqual(['new'])
    expect(preview.rejected.map((r) => r.name)).toEqual(['D'])
    // Imported auto-run never arrives enabled.
    expect(preview.scripts.every((s) => !s.autoRun.enabled)).toBe(true)

    await storage.bulkImport(preview.scripts, 'merge')
    const after = await storage.getAllScripts()
    expect(after).toHaveLength(3)
    expect(after.find((s) => s.id === b.id)?.code).toBe('return 3')
    expect((await storage.getRestorePoints(b.id))[0].script.code).toBe('return 2')
    expect(mock.raw().landcat_backup_before_import).toBeTruthy()

    await storage.bulkImport([preview.added[0]], 'replace')
    expect((await storage.getAllScripts()).map((s) => s.id)).toEqual(['new'])
  })

  it('rejects foreign and future-schema files', async () => {
    await expect(parseBundle('not json', [])).rejects.toThrow(/JSON/)
    await expect(parseBundle(JSON.stringify({format: 'other', scripts: []}), [])).rejects.toThrow(/format/)
    await expect(parseBundle(JSON.stringify({format: 'landcat.scripts', schemaVersion: 99, scripts: []}), [])).rejects.toThrow(/newer/)
  })

  it('accepts v1 bundles (plain {scripts}) and migrates them', async () => {
    const preview = await parseBundle(JSON.stringify({scripts: [{id: 'x', name: 'Old', code: 'return 1', autoRun: true}]}), [])
    expect(preview.added[0]).toMatchObject({id: 'x', autoRun: {enabled: false}})
  })
})

describe('lineDiff', () => {
  it('reports added and removed lines', () => {
    const d = lineDiff('a\nb\nc', 'a\nc\nd')
    expect(diffStats(d)).toEqual({added: 1, removed: 1})
    expect(d.map((l) => l.type)).toEqual(['same', 'del', 'same', 'add'])
  })
})
