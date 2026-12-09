import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {createBundle, parseBundle} = await import('../../src/lib/bundle')
const storage = await import('../../src/lib/storage')
const {lineDiff, diffStats} = await import('../../src/lib/diff')

beforeEach(() => mock.reset())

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
