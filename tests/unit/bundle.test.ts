import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {createBundle} = await import('../../src/lib/bundle')
const storage = await import('../../src/lib/storage')

beforeEach(() => mock.reset())

describe('bundle export', () => {
  it('exports the library in the documented format', async () => {
    await chrome.storage.local.set({landcat_scripts: [{id: 'a', name: 'A', description: '', urlPattern: '', code: 'return 1'}]})
    await storage.ensureMigrated()
    const bundle = createBundle(await storage.getAllScripts())
    expect(bundle).toMatchObject({format: 'landcat.scripts', schemaVersion: 2})
    expect(bundle.scripts.map((s) => s.id)).toEqual(['a'])
  })
})
