import {createHash} from 'node:crypto'
import {describe, expect, it} from 'vitest'
import {installChromeMock} from './chrome-mock'

installChromeMock()
const {linkHealth, assignmentOf, splitLibrary, assignedEmptyReason, isOfflineCode, reviewSummary} = await import('../../src/lib/landcat/health')
const {diffLibrary, libraryUrl} = await import('../../src/lib/landcat/sync')
const {emptySync} = await import('../../src/lib/landcat/store')
type Script = import('../../src/lib/types').Script
type LinkState = import('../../src/lib/landcat/store').LinkState
type LibrarySnapshot = import('../../src/lib/landcat/store').LibrarySnapshot
type PublicPairing = import('../../src/lib/messages').PublicPairing

const ORIGIN = 'https://landcat.veeutech.app'
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

function script(over: Partial<Script> & {id: string}): Script {
  const code = over.code ?? `return "${over.id}"`
  return {
    name: `Script ${over.id}`,
    description: '',
    urlPattern: 'https://*.atrbpn.go.id/*',
    code,
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    contentHash: sha(code),
    enabled: true,
    favorite: false,
    tags: [],
    timeoutMs: 0,
    autoRun: {enabled: false, debounceMs: 60_000, requireConfirm: true, dryRun: false},
    source: {kind: 'local'},
    installedAt: 1,
    ...over
  }
}

function managed(id: string, remoteId: string, version: string, code = `return ${remoteId}`, origin = ORIGIN): Script {
  return script({id, code, contentHash: sha(code), source: {kind: 'remote', url: libraryUrl(origin), remoteId, version, trust: 'paired'}})
}

function link(sync: Partial<LinkState['sync']> = {}, over: Partial<LinkState> = {}): LinkState {
  return {
    origin: ORIGIN,
    deviceId: 'd',
    accountEmail: 'a@b.id',
    accessToken: 't',
    accessExpiresAt: 0,
    refreshToken: 'r',
    status: 'connected',
    serverShareRuns: true,
    pairedAt: 1,
    sync: {...emptySync(), status: 'ok', lastSuccessAt: 1, ...sync},
    ...over
  }
}

function snap(entries: Array<{id: string; version: string; code?: string}>): LibrarySnapshot {
  return {
    origin: ORIGIN,
    fetchedAt: 1,
    publisher: 'Admin LandCat',
    revision: '',
    minVersion: null,
    rejected: [],
    scripts: entries.map((e) => {
      const code = e.code ?? `return ${e.id}`
      return {id: e.id, name: `Entry ${e.id}`, description: '', urlPattern: '', code, version: e.version, sha256: sha(code), publisher: 'Admin LandCat', updatedAt: ''}
    })
  }
}

const pairing = (phase: PublicPairing['phase'], errorCode: string | null = null): PublicPairing => ({
  origin: ORIGIN,
  code: 'K7Q4M9',
  pairingId: 'p',
  via: 'web',
  phase,
  errorCode,
  startedAt: 1,
  claimedAt: null
})

describe('linkHealth', () => {
  it('uses the shared vocabulary for every state, each non-healthy one with one action', () => {
    const installed = [managed('a', '1', '1')]
    const current = diffLibrary(snap([{id: '1', version: '1'}]), installed)
    const pending = diffLibrary(snap([{id: '1', version: '2'}]), installed)
    const cases: Array<[ReturnType<typeof linkHealth>, string, string, string | null]> = [
      [linkHealth(null, null), 'not-connected', 'Belum terhubung', 'Hubungkan'],
      [linkHealth(link(), current), 'synced', 'Tersinkron', null],
      [linkHealth(link(), pending), 'review', 'Perlu ditinjau', 'Tinjau pembaruan'],
      [linkHealth(link({status: 'failed', errorCode: 'NETWORK'}), current), 'failed', 'Sinkron gagal', 'Coba sinkronkan lagi'],
      [linkHealth(link({status: 'outdated', errorCode: 'EXTENSION_OUTDATED'}), current), 'outdated', 'Versi usang', 'Perbarui extension'],
      [linkHealth(link({status: 'never', lastSuccessAt: null}), null), 'never-synced', 'Belum sinkron', 'Sinkronkan sekarang'],
      [linkHealth(link({}, {status: 'revoked'}), null), 'revoked', 'Akses dicabut', 'Hubungkan ulang']
    ]
    for (const [h, kind, label, action] of cases) {
      expect(h.kind).toBe(kind)
      expect(h.label).toBe(label)
      expect(h.action?.label ?? null).toBe(action)
      expect(h.detail.length).toBeGreaterThan(0)
    }
  })

  it('says installed scripts keep running when sync fails, is outdated or revoked', () => {
    for (const l of [link({status: 'failed', errorCode: 'HTTP_500'}), link({status: 'outdated'}), link({}, {status: 'revoked'})]) {
      expect(linkHealth(l, null).detail).toMatch(/tetap bisa dijalankan/)
    }
    expect(linkHealth(link({status: 'failed', errorCode: 'NETWORK'}), null).detail).toMatch(/tidak bisa dihubungi/)
    expect(linkHealth(link({status: 'failed', errorCode: 'SIGNATURE_INVALID'}), null).detail).not.toMatch(/tidak bisa dihubungi/)
  })

  it('a pairing in progress wins over a stored link; a failed one asks to look', () => {
    expect(linkHealth(link(), null, pairing('confirm')).kind).toBe('pairing')
    expect(linkHealth(null, null, pairing('waiting')).label).toBe('Menunggu izin')
    expect(linkHealth(null, null, pairing('claiming')).action).toBeNull()
    const failed = linkHealth(null, null, pairing('failed', 'CODE_MISMATCH'))
    expect(failed.kind).toBe('pairing-failed')
    expect(failed.action?.intent).toBe('open')
  })

  it('outdated and revoked take precedence over pending reviews', () => {
    const pending = diffLibrary(snap([{id: '9', version: '1'}]), [])
    expect(linkHealth(link({status: 'outdated'}), pending).kind).toBe('outdated')
    expect(linkHealth(link({}, {status: 'revoked'}), pending).kind).toBe('revoked')
    expect(linkHealth(link(), pending).action?.label).toBe('Tinjau skrip')
  })
})

describe('assignment lifecycle', () => {
  it('distinguishes installed, update, withdrawn and legacy', () => {
    const a = managed('a', '1', '1')
    const b = managed('b', '2', '1')
    const c = managed('c', '3', '1')
    const old = script({id: 'old', source: {kind: 'local'}})
    const diff = diffLibrary(snap([{id: '1', version: '1'}, {id: '2', version: '2', code: 'return "new"'}, {id: '4', version: '1'}]), [a, b, c, old])
    expect(assignmentOf(a, diff, ORIGIN)).toBe('installed')
    expect(assignmentOf(b, diff, ORIGIN)).toBe('update')
    expect(assignmentOf(c, diff, ORIGIN)).toBe('withdrawn')
    expect(assignmentOf(old, diff, ORIGIN)).toBe('legacy')

    const {assigned, legacy} = splitLibrary([a, b, c, old], link(), diff)
    expect(legacy.map((s) => s.id)).toEqual(['old'])
    expect(assigned.map((i) => i.kind)).toEqual(['installed', 'update', 'withdrawn', 'available'])
    const available = assigned.find((i) => i.kind === 'available')
    expect(available && 'offer' in available && available.offer?.entry.id).toBe('4')
  })

  it('scripts from an earlier pairing with another server count as legacy', () => {
    const other = managed('x', '1', '1', 'return 1', 'https://other.example')
    expect(assignmentOf(other, null, ORIGIN)).toBe('legacy')
    expect(splitLibrary([other], link(), null).legacy).toHaveLength(1)
  })

  it('without a link everything is listed apart from the account', () => {
    const a = managed('a', '1', '1')
    expect(splitLibrary([a], null, null)).toEqual({assigned: [], legacy: [a]})
  })
})

describe('assignedEmptyReason', () => {
  it('says which empty it is', () => {
    expect(assignedEmptyReason(link({status: 'never', lastSuccessAt: null}), null)).toBe('never-synced')
    expect(assignedEmptyReason(link({status: 'failed', errorCode: 'NETWORK'}), null)).toBe('offline')
    expect(assignedEmptyReason(link({status: 'failed', errorCode: 'HTTP_503'}), snap([]))).toBe('offline')
    expect(assignedEmptyReason(link({status: 'failed', errorCode: 'SIGNATURE_INVALID'}), snap([]))).toBe('failed')
    expect(assignedEmptyReason(link(), snap([]))).toBe('none-assigned')
    expect(assignedEmptyReason(link(), null)).toBe('never-synced')
  })

  it('offline codes are network-shaped only', () => {
    expect(isOfflineCode('TIMEOUT')).toBe(true)
    expect(isOfflineCode('HTTP_502')).toBe(true)
    expect(isOfflineCode('HTTP_404')).toBe(false)
    expect(isOfflineCode(null)).toBe(false)
  })
})

it('reviewSummary never promises an install without approval', () => {
  expect(reviewSummary({newCount: 2, updateCount: 1})).toBe('2 skrip baru · 1 pembaruan menunggu tinjauan. Tidak ada yang dipasang atau diganti sebelum Anda menyetujuinya.')
})
