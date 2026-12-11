import {beforeEach, describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const imp = await import('../../src/lib/import-scripts')
const storage = await import('../../src/lib/storage')
type Candidate = import('../../src/lib/import-scripts').ImportCandidate

beforeEach(() => mock.reset())

const LIB = 'https://landcat.example/api/extension/v1/library'

function offer(over: Partial<Candidate> = {}, entry: Partial<Candidate['entry']> = {}): Candidate {
  const e = {remoteId: '7', name: 'Tool', description: '', urlPattern: 'https://a.com/*', code: 'return 1', version: '1', ...entry}
  return {entry: e, sourceUrl: LIB, trust: 'paired', contentHash: 'h', sizeBytes: e.code.length, status: 'new', existing: null, problems: imp.entryProblems(e), ...over}
}

describe('entryProblems', () => {
  it('flags oversized fields and empty code', () => {
    expect(imp.entryProblems({name: 'x'.repeat(500), description: '', urlPattern: '', code: 'x'})).not.toHaveLength(0)
    expect(imp.entryProblems({name: 'x', description: '', urlPattern: '', code: ''})).toContain('No code.')
  })
})

describe('installing a library offer', () => {
  it('installs a paired offer, then updates it in place keeping its local settings', async () => {
    const installed = await imp.installCandidate(offer(), 'install')
    expect(installed.source).toMatchObject({kind: 'remote', url: LIB, remoteId: '7', version: '1', trust: 'paired'})
    await storage.patchScripts([installed.id], {autoRun: {enabled: true}})

    const updated = await imp.installCandidate(offer({status: 'update', existing: (await storage.getScript(installed.id))!}, {code: 'return 2', version: '2'}), 'update')
    expect(updated.id).toBe(installed.id)
    expect(updated.revision).toBe(2)
    expect(updated.autoRun.enabled).toBe(true)
    expect(await storage.getAllScripts()).toHaveLength(1)
  })

  it('refuses anything that did not come from the paired library', async () => {
    for (const trust of ['unsigned', 'allowlisted', 'signed', 'local-dev'] as const) {
      await expect(imp.installCandidate(offer({trust}), 'install')).rejects.toMatchObject({code: 'NOT_FROM_LANDCAT'})
    }
    await expect(imp.installCandidate(offer({}, {remoteId: undefined}), 'install')).rejects.toMatchObject({code: 'NOT_FROM_LANDCAT'})
    expect(await storage.getAllScripts()).toHaveLength(0)
  })

  it('refuses offers with problems', async () => {
    await expect(imp.installCandidate(offer({}, {code: ''}), 'install')).rejects.toThrow()
  })
})
