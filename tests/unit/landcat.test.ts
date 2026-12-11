import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {describe, expect, it, vi} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {normalizePairingCode, splitPairingCode, createPkcePair, pkceChallenge, browserLabel, PAIRING_ALPHABET} = await import('../../src/lib/landcat/pairing')
const {revisionKey, heldRevision, verifyLibrary, diffLibrary, offerToCandidate, libraryUrl, applyLibrary, selfRemoved} = await import('../../src/lib/landcat/sync')
const storage = await import('../../src/lib/storage')
const {summarizeRun, sanitizeQueued, runBatches, hostnameOnly, shouldShareRuns, RUN_BATCH_MAX} = await import('../../src/lib/landcat/runs')
const {createTokenManager, DeviceRevokedError} = await import('../../src/lib/landcat/tokens')
const {parseBridgeRequest, isAllowedBridgeOrigin, originOf, bridgeReply} = await import('../../src/lib/landcat/bridge')
const {landcatOriginsFrom, readBuildConfig, LANDCAT_PRODUCTION_ORIGINS, LANDCAT_DEV_ORIGIN, LANDCAT_SIGNING_KEYS} = await import('../../src/lib/config')
const {canonicalJson, checkLibrarySignature, parseSigningKeys, LibrarySignatureError} = await import('../../src/lib/landcat/signature')
const {requestLandcatConsent, hasLandcatConsent, LANDCAT_DATA_COLLECTION} = await import('../../src/lib/landcat/consent')
type Script = import('../../src/lib/types').Script
type RunRecord = import('../../src/lib/types').RunRecord
type LinkState = import('../../src/lib/landcat/store').LinkState

const ORIGIN = 'https://landcat.veeutech.app'
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

function managed(over: {id?: string; remoteId: string; version: string; code?: string; origin?: string}): Script {
  const code = over.code ?? `return ${over.remoteId}`
  return {
    id: over.id ?? `local-${over.remoteId}`,
    name: `Script ${over.remoteId}`,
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
    source: {kind: 'remote', url: libraryUrl(over.origin ?? ORIGIN), remoteId: over.remoteId, version: over.version, trust: 'paired'},
    installedAt: 1
  }
}

/** A development build with no pinned key: unsigned libraries are accepted. */
const DEV = {keys: [], required: false}

async function signingKey(keyId = 'lc-2026') {
  const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify'])
  const pub = await crypto.subtle.exportKey('jwk', kp.publicKey)
  const sign = async (scripts: unknown) => {
    const sig = new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, kp.privateKey, new TextEncoder().encode(canonicalJson(scripts))))
    return {keyId, alg: 'ES256', value: btoa(String.fromCharCode(...sig))}
  }
  return {key: {keyId, jwk: {kty: 'EC', crv: 'P-256', x: pub.x!, y: pub.y!}}, sign}
}

function lib(scripts: Array<{id: number; version: number; code: string; sha256?: string; delivery?: 'assigned' | 'self'}>) {
  return {
    publisher: 'Admin LandCat',
    revision: scripts.map((s) => `${s.id}.${s.version}`).sort().join(','),
    minVersion: '3.3.0',
    scripts: scripts.map((s) => ({
      id: s.id,
      name: `Script ${s.id}`,
      description: 'd',
      urlPattern: 'https://*.atrbpn.go.id/*',
      code: s.code,
      version: String(s.version),
      sha256: s.sha256 ?? sha(s.code),
      publisher: 'Admin LandCat',
      updatedAt: '2026-12-01T00:00:00.000Z',
      ...(s.delivery ? {delivery: s.delivery} : {})
    }))
  }
}

describe('pairing code', () => {
  it('normalizes case, spaces and dashes', () => {
    expect(normalizePairingCode('k7q-4m9')).toBe('K7Q4M9')
    expect(normalizePairingCode(' K7Q 4M9 ')).toBe('K7Q4M9')
    expect(normalizePairingCode('k-7-q-4-m-9')).toBe('K7Q4M9')
  })
  it('rejects wrong length and look-alike characters', () => {
    expect(normalizePairingCode('K7Q4M')).toBeNull()
    expect(normalizePairingCode('K7Q4M99')).toBeNull()
    expect(normalizePairingCode('K7Q4M0')).toBeNull() // 0 is not in the alphabet
    expect(normalizePairingCode('O1ILSZ')).toBeNull()
    expect(normalizePairingCode('')).toBeNull()
  })
  it('accepts every alphabet character and splits 3-3', () => {
    expect(normalizePairingCode(PAIRING_ALPHABET.slice(0, 6))).toBe(PAIRING_ALPHABET.slice(0, 6))
    expect(splitPairingCode('K7Q4M9')).toEqual(['K7Q', '4M9'])
  })
})

describe('PKCE', () => {
  it('makes a 43-char base64url verifier whose S256 challenge matches', async () => {
    const {codeVerifier, codeChallenge} = await createPkcePair()
    expect(codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // Same computation as the server's verifyPkce (node crypto).
    expect(codeChallenge).toBe(createHash('sha256').update(codeVerifier).digest('base64url'))
    expect(await pkceChallenge(codeVerifier)).toBe(codeChallenge)
  })
  it('uses fresh randomness each time', async () => {
    const a = await createPkcePair()
    const b = await createPkcePair()
    expect(a.codeVerifier).not.toBe(b.codeVerifier)
  })
  it('matches the RFC 7636 appendix B vector', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})

describe('browser label', () => {
  it('names Chrome, Edge and Firefox with their major version', () => {
    expect(browserLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36')).toBe('Chrome 131')
    expect(browserLabel('Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toBe('Edge 131')
    expect(browserLabel('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox 133')
  })
})

describe('library revision key', () => {
  it('sorts id.version pairs as strings, like the server', () => {
    expect(revisionKey([{id: 12, version: 3}, {id: 2, version: 10}, {id: 2, version: 9}])).toBe('12.3,2.10,2.9')
    expect(revisionKey([])).toBe('')
  })
  it('reports what is installed from this origin only', () => {
    const installed = [managed({remoteId: '7', version: '2'}), managed({remoteId: '3', version: '1'}), managed({remoteId: '9', version: '1', origin: 'https://other.example'})]
    expect(heldRevision(installed, ORIGIN)).toBe('3.1,7.2')
  })
  it('equals the server revision when everything is installed and current', async () => {
    const body = lib([{id: 3, version: 1, code: 'a'}, {id: 7, version: 2, code: 'b'}])
    const installed = [managed({remoteId: '3', version: '1', code: 'a'}), managed({remoteId: '7', version: '2', code: 'b'})]
    expect(heldRevision(installed, ORIGIN)).toBe(body.revision)
  })
})

describe('library signature', () => {
  it('canonical JSON matches the server byte for byte', () => {
    // Same fixture as `src/lib/catalog-signing.test.ts` in the LandCat web repo.
    expect(canonicalJson([{b: 1, a: {d: undefined, c: 'x'}}])).toBe('[{"a":{"c":"x"},"b":1}]')
  })

  it('accepts a library signed with a pinned key and marks it signed', async () => {
    const {key, sign} = await signingKey()
    const body = lib([{id: 1, version: 1, code: 'one'}])
    const snapshot = await verifyLibrary({...body, signature: await sign(body.scripts)}, ORIGIN, {keys: [key], required: true})
    expect(snapshot.signed).toBe(true)
    expect(snapshot.scripts.map((s) => s.id)).toEqual(['1'])
  })

  it('refuses the whole library when the code was changed after signing', async () => {
    const {key, sign} = await signingKey()
    const body = lib([{id: 1, version: 1, code: 'one'}])
    const signature = await sign(body.scripts)
    // Code and hash both swapped, so only the signature can catch it.
    const tampered = lib([{id: 1, version: 1, code: 'steal()'}])
    await expect(verifyLibrary({...tampered, signature}, ORIGIN, {keys: [key], required: true})).rejects.toMatchObject({code: 'SIGNATURE_INVALID'})
  })

  it('refuses a signature from a key this build does not pin', async () => {
    const pinned = await signingKey('lc-2026')
    const other = await signingKey('lc-2026')
    const body = lib([{id: 1, version: 1, code: 'one'}])
    await expect(verifyLibrary({...body, signature: await other.sign(body.scripts)}, ORIGIN, {keys: [pinned.key], required: true})).rejects.toMatchObject({
      code: 'SIGNATURE_INVALID'
    })
    await expect(verifyLibrary({...body, signature: {...(await other.sign(body.scripts)), keyId: 'nope'}}, ORIGIN, {keys: [pinned.key], required: true})).rejects.toMatchObject({
      code: 'SIGNATURE_UNKNOWN_KEY'
    })
  })

  it('refuses an unsigned library when a signature is required', async () => {
    await expect(verifyLibrary(lib([{id: 1, version: 1, code: 'one'}]), ORIGIN, {keys: [], required: true})).rejects.toBeInstanceOf(LibrarySignatureError)
    await expect(checkLibrarySignature({scripts: []}, {keys: [], required: true})).rejects.toMatchObject({code: 'SIGNATURE_MISSING'})
  })

  it('accepts an unsigned library only in a development build with no pinned key', async () => {
    const snapshot = await verifyLibrary(lib([{id: 1, version: 1, code: 'one'}]), ORIGIN, DEV)
    expect(snapshot.signed).toBe(false)
    // A present signature is still checked, even when none is required.
    await expect(verifyLibrary({...lib([]), signature: {keyId: 'x', value: 'AA=='}}, ORIGIN, DEV)).rejects.toMatchObject({code: 'SIGNATURE_UNKNOWN_KEY'})
  })

  it('production builds, and any build with a pinned key, require a signature', async () => {
    const {key} = await signingKey()
    const keys = JSON.stringify([{keyId: key.keyId, jwk: {...key.jwk, d: 'private-must-be-dropped'}}])
    expect(readBuildConfig({EXTENSION_PUBLIC_MODE: 'production'}).requireLibrarySignature).toBe(true)
    // The production key is pinned in the build, so development builds require a signature too.
    expect(readBuildConfig({EXTENSION_PUBLIC_MODE: 'development'}).requireLibrarySignature).toBe(true)
    const dev = readBuildConfig({EXTENSION_PUBLIC_MODE: 'development', EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS: keys})
    expect(dev.requireLibrarySignature).toBe(true)
    expect(dev.landcatSigningKeys[0].jwk).not.toHaveProperty('d')
  })

  it('pins only the public half of the production key', () => {
    expect(LANDCAT_SIGNING_KEYS.map((k) => k.keyId)).toContain('landcat-2026-12')
    for (const k of LANDCAT_SIGNING_KEYS) {
      expect(Object.keys(k.jwk).sort()).toEqual(['crv', 'kty', 'x', 'y'])
      expect(parseSigningKeys(JSON.stringify([k]))).toEqual([k])
    }
    expect(readBuildConfig({EXTENSION_PUBLIC_MODE: 'production'}).landcatSigningKeys).toEqual([...LANDCAT_SIGNING_KEYS])
  })

  it('parses only well-formed public P-256 keys', () => {
    expect(parseSigningKeys('not json')).toEqual([])
    expect(parseSigningKeys('[{"keyId":"a","jwk":{"kty":"RSA"}}]')).toEqual([])
    expect(parseSigningKeys('[{"keyId":"a","jwk":{"kty":"EC","crv":"P-256","x":"X","y":"Y"}}]')).toEqual([{keyId: 'a', jwk: {kty: 'EC', crv: 'P-256', x: 'X', y: 'Y'}}])
  })
})

describe('sync diffing', () => {
  it('classifies new, update, current and withdrawn scripts', async () => {
    const snapshot = await verifyLibrary(
      lib([
        {id: 1, version: 1, code: 'one'},
        {id: 2, version: 3, code: 'two v3'},
        {id: 3, version: 1, code: 'three'}
      ]),
      ORIGIN,
      DEV
    )
    const installed = [
      managed({remoteId: '2', version: '2', code: 'two v2'}),
      managed({remoteId: '3', version: '1', code: 'three'}),
      managed({remoteId: '4', version: '1', code: 'four'}),
      // A same-named local script is never matched.
      {...managed({remoteId: '1', version: '1', code: 'one'}), id: 'local', source: {kind: 'local'} as const}
    ]
    const diff = diffLibrary(snapshot, installed)
    expect(diff.offers.map((o) => [o.entry.id, o.status])).toEqual([
      ['1', 'new'],
      ['2', 'update'],
      ['3', 'current']
    ])
    expect(diff.newCount).toBe(1)
    expect(diff.updateCount).toBe(1)
    expect(diff.withdrawn.map((s) => s.source.kind === 'remote' && s.source.remoteId)).toEqual(['4'])
  })

  it('offers a version bump even when the code is identical', async () => {
    const snapshot = await verifyLibrary(lib([{id: 5, version: 2, code: 'same'}]), ORIGIN, DEV)
    const diff = diffLibrary(snapshot, [managed({remoteId: '5', version: '1', code: 'same'})])
    expect(diff.offers[0].status).toBe('update')
  })

  it('refuses scripts whose SHA-256 does not match and does not call them withdrawn', async () => {
    const snapshot = await verifyLibrary(
      lib([
        {id: 1, version: 1, code: 'good'},
        {id: 2, version: 2, code: 'tampered', sha256: sha('original')}
      ]),
      ORIGIN,
      DEV
    )
    expect(snapshot.scripts.map((s) => s.id)).toEqual(['1'])
    expect(snapshot.rejected).toEqual([{id: '2', name: 'Script 2', code: 'HASH_MISMATCH'}])
    const diff = diffLibrary(snapshot, [managed({remoteId: '2', version: '1', code: 'old'})])
    expect(diff.offers.map((o) => o.entry.id)).toEqual(['1'])
    expect(diff.withdrawn).toEqual([])
  })

  it('rejects a body without a scripts list', async () => {
    await expect(verifyLibrary({nope: true}, ORIGIN, DEV)).rejects.toThrow('INVALID_RESPONSE')
  })

  it('turns offers into install candidates that keep the server id and version', async () => {
    const snapshot = await verifyLibrary(lib([{id: 2, version: 3, code: 'two v3'}]), ORIGIN, DEV)
    const existing = managed({remoteId: '2', version: '2', code: 'two v2'})
    const [offer] = diffLibrary(snapshot, [existing]).offers
    const c = offerToCandidate(offer, ORIGIN)
    expect(c.status).toBe('update')
    expect(c.existing?.id).toBe(existing.id)
    expect(c.trust).toBe('paired')
    expect(c.sourceUrl).toBe('https://landcat.veeutech.app/api/extension/v1/library')
    expect(c.entry).toMatchObject({remoteId: '2', version: '3', code: 'two v3'})
    expect(c.problems).toEqual([])
  })
})

describe('applyLibrary', () => {
  it('installs new scripts and applies updates without a review step, never deleting', async () => {
    mock.reset()
    const v1 = await verifyLibrary(lib([{id: 1, version: 1, code: 'one'}, {id: 2, version: 1, code: 'two'}]), ORIGIN, DEV)
    expect(await applyLibrary(v1, await storage.getAllScripts())).toEqual({installed: 2, updated: 0, failed: []})
    const first = await storage.getAllScripts()
    expect(first.map((s) => s.code).sort()).toEqual(['one', 'two'])
    expect(first.every((s) => s.source.kind === 'remote' && s.source.trust === 'paired' && !s.autoRun.enabled)).toBe(true)

    const one = first.find((s) => s.code === 'one')!
    await storage.patchScripts([one.id], {autoRun: {enabled: true}})
    // Script 2 leaves the library; script 1 gets a new version.
    const v2 = await verifyLibrary(lib([{id: 1, version: 2, code: 'one v2'}]), ORIGIN, DEV)
    expect(await applyLibrary(v2, await storage.getAllScripts())).toEqual({installed: 0, updated: 1, failed: []})
    const after = await storage.getAllScripts()
    expect(after).toHaveLength(2)
    const updated = after.find((s) => s.id === one.id)!
    expect(updated.code).toBe('one v2')
    expect(updated.source).toMatchObject({remoteId: '1', version: '2'})
    expect(updated.autoRun.enabled).toBe(true)
    expect(diffLibrary(v2, after).offers.every((o) => o.status === 'current')).toBe(true)

    // Applying the same snapshot again changes nothing.
    expect(await applyLibrary(v2, after)).toEqual({installed: 0, updated: 0, failed: []})
  })

  it('reports entries it cannot write and still applies the rest', async () => {
    mock.reset()
    const snapshot = await verifyLibrary(lib([{id: 1, version: 1, code: ''}, {id: 2, version: 1, code: 'two'}]), ORIGIN, DEV)
    const r = await applyLibrary(snapshot, [])
    expect(r.installed).toBe(1)
    expect(r.failed.map((f) => f.id)).toEqual(['1'])
    expect((await storage.getAllScripts()).map((s) => s.code)).toEqual(['two'])
  })
})

describe('selfRemoved', () => {
  it('reads delivery from the library, defaulting to assigned', async () => {
    const snapshot = await verifyLibrary(lib([{id: 1, version: 1, code: 'a'}, {id: 2, version: 1, code: 'b', delivery: 'self'}]), ORIGIN, DEV)
    expect(snapshot.scripts.map((s) => s.delivery)).toEqual(['assigned', 'self'])
  })

  it('deletes only scripts the user installed themselves that left the library', async () => {
    const before = await verifyLibrary(
      lib([
        {id: 1, version: 1, code: 'assigned'},
        {id: 2, version: 1, code: 'mine', delivery: 'self'},
        {id: 3, version: 1, code: 'kept', delivery: 'self'}
      ]),
      ORIGIN,
      DEV
    )
    const installed = [
      managed({remoteId: '1', version: '1', code: 'assigned'}),
      managed({remoteId: '2', version: '1', code: 'mine'}),
      managed({remoteId: '3', version: '1', code: 'kept'}),
      managed({remoteId: '4', version: '1', origin: 'https://other.example'})
    ]
    const after = await verifyLibrary(lib([{id: 3, version: 1, code: 'kept', delivery: 'self'}]), ORIGIN, DEV)
    expect(selfRemoved(before, after, installed).map((s) => s.source.kind === 'remote' && s.source.remoteId)).toEqual(['2'])
  })

  it('keeps everything without a previous library from the same server', async () => {
    const next = await verifyLibrary(lib([]), ORIGIN, DEV)
    const installed = [managed({remoteId: '2', version: '1'})]
    expect(selfRemoved(null, next, installed)).toEqual([])
    const other = {...(await verifyLibrary(lib([{id: 2, version: 1, code: 'x', delivery: 'self'}]), ORIGIN, DEV)), origin: 'https://other.example'}
    expect(selfRemoved(other, next, installed)).toEqual([])
  })
})

describe('run summaries', () => {
  const record = (over: Partial<RunRecord> = {}): RunRecord => ({
    id: 'r1',
    scriptId: 'local-7',
    scriptName: 'Script 7',
    scriptRevision: 1,
    trigger: 'sidebar',
    dryRun: false,
    tabId: 1,
    targetUrl: 'https://dokumen.atrbpn.go.id/path/x',
    targetHost: 'dokumen.atrbpn.go.id',
    startedAt: Date.UTC(2026, 11, 8, 1, 2, 3),
    finishedAt: Date.UTC(2026, 11, 8, 1, 2, 4),
    durationMs: 1000,
    status: 'error',
    errorCode: 'SCRIPT_ERROR',
    error: 'secret page text',
    result: {nik: '123'},
    resultTruncated: false,
    logs: [{level: 'info', message: 'form value', at: 1}],
    charged: false,
    ...over
  })

  it('keeps only the allow-listed fields', () => {
    const s = summarizeRun(record(), managed({remoteId: '7', version: '4'}), ORIGIN)
    expect(s).toEqual({
      scriptId: 7,
      scriptName: 'Script 7',
      scriptVersion: 4,
      outcome: 'failure',
      errorCode: 'SCRIPT_ERROR',
      hostname: 'dokumen.atrbpn.go.id',
      dryRun: false,
      startedAt: '2026-12-08T01:02:03.000Z',
      durationMs: 1000
    })
  })

  it('reports hostname only, never a path, query or fragment', () => {
    expect(hostnameOnly('https://dokumen.atrbpn.go.id/a/b?nik=1#x')).toBe('dokumen.atrbpn.go.id')
    expect(hostnameOnly('dokumen.atrbpn.go.id:8443/x')).toBe('dokumen.atrbpn.go.id')
    expect(hostnameOnly('not a host!')).toBe('')
    const s = summarizeRun(record({targetHost: '', targetUrl: 'https://a.atrbpn.go.id/p?q=1'}), managed({remoteId: '7', version: '4'}), ORIGIN)
    expect(s?.hostname).toBe('a.atrbpn.go.id')
  })

  it('skips running, local and other-origin scripts', () => {
    expect(summarizeRun(record({status: 'running'}), managed({remoteId: '7', version: '4'}), ORIGIN)).toBeNull()
    expect(summarizeRun(record(), {...managed({remoteId: '7', version: '4'}), source: {kind: 'local'}}, ORIGIN)).toBeNull()
    expect(summarizeRun(record(), managed({remoteId: '7', version: '4', origin: 'https://other.example'}), ORIGIN)).toBeNull()
    expect(summarizeRun(record(), null, ORIGIN)).toBeNull()
  })

  it('re-sanitizes stored entries and drops unknown fields', () => {
    const dirty = {
      scriptId: 7,
      scriptName: 'x',
      scriptVersion: 1,
      outcome: 'success',
      hostname: 'https://h.example/path?q',
      dryRun: true,
      startedAt: '2026-12-08T00:00:00Z',
      durationMs: 5,
      url: 'https://h.example/path?q',
      logs: ['nope'],
      errorCode: 'lower case'
    }
    expect(sanitizeQueued(dirty)).toEqual({
      scriptId: 7,
      scriptName: 'x',
      scriptVersion: 1,
      outcome: 'success',
      hostname: 'h.example',
      dryRun: true,
      startedAt: '2026-12-08T00:00:00.000Z',
      durationMs: 5
    })
    expect(sanitizeQueued({...dirty, outcome: 'exploded'})).toBeNull()
  })

  it('batches at most 100 per call', () => {
    const one = summarizeRun(record(), managed({remoteId: '7', version: '4'}), ORIGIN)!
    const batches = runBatches(Array.from({length: 250}, () => one))
    expect(batches.map((b) => b.length)).toEqual([RUN_BATCH_MAX, RUN_BATCH_MAX, 50])
  })

  it('local off overrides server on', () => {
    expect(shouldShareRuns(true, false)).toBe(false)
    expect(shouldShareRuns(false, true)).toBe(false)
    expect(shouldShareRuns(true, true)).toBe(true)
  })
})

describe('token refresh', () => {
  function setup(opts: {expired?: boolean; respond?: (url: string, init: RequestInit) => Response | Promise<Response>} = {}) {
    let link: LinkState = {
      origin: ORIGIN,
      deviceId: 'dev-1',
      accountEmail: 'a@b.c',
      accessToken: 'lce_old',
      accessExpiresAt: opts.expired === false ? Date.now() + 10 * 60_000 : Date.now() - 1,
      refreshToken: 'lcr_1',
      status: 'connected',
      serverShareRuns: true,
      pairedAt: 1,
      sync: {status: 'never', errorCode: null, lastAttemptAt: null, lastSuccessAt: null, minVersion: null, outdatedVersion: null}
    }
    let n = 0
    const revoked: string[] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (opts.respond) return opts.respond(url, init)
      if (url.endsWith('/token/refresh')) {
        const body = JSON.parse(String(init.body))
        await new Promise((r) => setTimeout(r, 10))
        if (body.refreshToken !== link.refreshToken) return new Response(JSON.stringify({error: {code: 'DEVICE_REVOKED', message: 'x'}}), {status: 401})
        n++
        return new Response(
          JSON.stringify({deviceId: 'dev-1', accessToken: `lce_${n}`, accessExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), refreshToken: `lcr_${n + 1}`})
        )
      }
      const auth = (init.headers as Record<string, string>).Authorization
      return new Response(JSON.stringify({ok: true, auth, version: (init.headers as Record<string, string>)['X-LandCat-Extension-Version']}))
    })
    const tm = createTokenManager({
      load: async () => structuredClone(link),
      save: async (next) => {
        link = structuredClone(next)
      },
      onRevoked: async (code) => {
        revoked.push(code)
        link = {...link, status: 'revoked', accessToken: null, refreshToken: null}
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      extensionVersion: '3.4.0'
    })
    return {tm, fetchImpl, revoked, get link() {
      return link
    }}
  }

  const refreshCalls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.filter(([u]) => String(u).endsWith('/token/refresh')).length

  it('two concurrent refreshes make one network call and share the result', async () => {
    const t = setup()
    const [a, b] = await Promise.all([t.tm.refresh(), t.tm.refresh()])
    expect(refreshCalls(t.fetchImpl)).toBe(1)
    expect(a.accessToken).toBe('lce_1')
    expect(b.accessToken).toBe('lce_1')
    expect(t.link.refreshToken).toBe('lcr_2')
    expect(t.revoked).toEqual([])
  })

  it('concurrent authed calls with an expired token refresh once', async () => {
    const t = setup()
    const results = await Promise.all([t.tm.authed<{auth: string}>('me'), t.tm.authed<{auth: string}>('library'), t.tm.authed<{auth: string}>('me')])
    expect(refreshCalls(t.fetchImpl)).toBe(1)
    expect(results.every((r) => r.auth === 'Bearer lce_1')).toBe(true)
  })

  it('a caller holding a stale token reuses the one another caller stored', async () => {
    const t = setup()
    await t.tm.refresh()
    await t.tm.refresh('lce_old')
    expect(refreshCalls(t.fetchImpl)).toBe(1)
  })

  it('sends the bearer token and extension version, never cookies', async () => {
    const t = setup({expired: false})
    const r = await t.tm.authed<{auth: string; version: string}>('me')
    expect(r).toMatchObject({auth: 'Bearer lce_old', version: '3.4.0'})
    const init = t.fetchImpl.mock.calls[0][1] as RequestInit
    expect(init.credentials).toBe('omit')
  })

  it('marks the device revoked on DEVICE_REVOKED', async () => {
    const t = setup({respond: () => new Response(JSON.stringify({error: {code: 'DEVICE_REVOKED', message: 'x'}}), {status: 401})})
    await expect(t.tm.authed('me')).rejects.toBeInstanceOf(DeviceRevokedError)
    expect(t.revoked).toEqual(['DEVICE_REVOKED'])
    expect(t.link.refreshToken).toBeNull()
  })

  it('marks the device revoked on 401 right after a fresh refresh, and on NOT_VERIFIED', async () => {
    const t = setup({
      respond: (url) =>
        url.endsWith('/token/refresh')
          ? new Response(JSON.stringify({accessToken: 'lce_n', refreshToken: 'lcr_n', accessExpiresAt: new Date(Date.now() + 9e5).toISOString()}))
          : new Response(JSON.stringify({error: {code: 'UNAUTHENTICATED', message: 'x'}}), {status: 401})
    })
    await expect(t.tm.authed('me')).rejects.toBeInstanceOf(DeviceRevokedError)
    expect(t.revoked).toEqual(['UNAUTHENTICATED'])

    const v = setup({expired: false, respond: () => new Response(JSON.stringify({error: {code: 'NOT_VERIFIED', message: 'x'}}), {status: 403})})
    await expect(v.tm.authed('me')).rejects.toBeInstanceOf(DeviceRevokedError)
    expect(v.revoked).toEqual(['NOT_VERIFIED'])
  })

  it('keeps the device on network errors', async () => {
    const t = setup({
      respond: () => {
        throw new TypeError('Failed to fetch')
      }
    })
    await expect(t.tm.authed('me')).rejects.toMatchObject({code: 'NETWORK'})
    expect(t.revoked).toEqual([])
    expect(t.link.refreshToken).toBe('lcr_1')
  })
})

describe('bridge', () => {
  const allowed = [ORIGIN, 'http://localhost:3000']
  const msg = (over: Record<string, unknown> = {}) => ({source: 'landcat-web', type: 'landcat.ping', nonce: 'abc123', ...over})

  it('accepts only exact configured origins', () => {
    expect(isAllowedBridgeOrigin(ORIGIN, allowed)).toBe(true)
    expect(isAllowedBridgeOrigin('http://localhost:3000', allowed)).toBe(true)
    expect(isAllowedBridgeOrigin('http://localhost:3001', allowed)).toBe(false)
    expect(isAllowedBridgeOrigin('https://landcat.veeutech.app.evil.com', allowed)).toBe(false)
    expect(isAllowedBridgeOrigin('http://landcat.veeutech.app', allowed)).toBe(false)
    expect(isAllowedBridgeOrigin('null', allowed)).toBe(false)
    expect(isAllowedBridgeOrigin(undefined, allowed)).toBe(false)
    expect(originOf('https://landcat.veeutech.app/extension?x=1')).toBe(ORIGIN)
    expect(originOf('not a url')).toBeNull()
  })

  it('ignores messages from other origins or with the wrong shape', () => {
    expect(parseBridgeRequest(msg(), 'https://dokumen.atrbpn.go.id', allowed)).toBeNull()
    expect(parseBridgeRequest(msg({source: 'someone'}), ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest(msg({type: 'landcat.install'}), ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest(msg({nonce: ''}), ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest(null, ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest(msg(), ORIGIN, allowed)).toEqual({type: 'landcat.ping', nonce: 'abc123'})
  })

  it('validates pair.begin and pins the origin to the sender', () => {
    const begin = msg({type: 'landcat.pair.begin', pairingId: '0193-abcd', code: 'k7q-4m9', origin: ORIGIN})
    expect(parseBridgeRequest(begin, ORIGIN, allowed)).toEqual({type: 'landcat.pair.begin', nonce: 'abc123', pairingId: '0193-abcd', code: 'K7Q4M9', origin: ORIGIN})
    expect(parseBridgeRequest({...begin, origin: 'https://evil.example'}, ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest({...begin, code: 'K7Q4M0'}, ORIGIN, allowed)).toBeNull()
    expect(parseBridgeRequest({...begin, pairingId: '../x'}, ORIGIN, allowed)).toBeNull()
  })

  it('tags replies with the nonce', () => {
    expect(bridgeReply('n1', {ok: true, nonce: 'forged', source: 'x'})).toEqual({ok: true, source: 'landcat-extension', nonce: 'n1'})
  })
})

describe('LandCat origins config', () => {
  it('drops the dev origin in production and anything that is not a bare https origin', () => {
    expect(landcatOriginsFrom(undefined, false)).toEqual([...LANDCAT_PRODUCTION_ORIGINS, LANDCAT_DEV_ORIGIN])
    expect(landcatOriginsFrom(undefined, true)).toEqual([...LANDCAT_PRODUCTION_ORIGINS])
    expect(landcatOriginsFrom('https://a.example, http://b.example, https://c.example/path, http://localhost:3001', true)).toEqual(['https://a.example'])
    // Explicitly listed, the dev origin is honoured even in a production build.
    expect(landcatOriginsFrom('http://localhost:3000', true)).toEqual(['http://localhost:3000'])
  })

  it('every default origin is matched by the manifest bridge, externally_connectable and host permissions', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../src/manifest.json', import.meta.url), 'utf8'))
    const pattern = (o: string) => `${new URL(o).protocol}//${new URL(o).hostname}/*`
    const bridge = manifest.content_scripts.find((c: {js: string[]}) => c.js.includes('content/landcat-bridge.ts'))
    for (const o of [...LANDCAT_PRODUCTION_ORIGINS, LANDCAT_DEV_ORIGIN]) {
      expect(bridge.matches).toContain(pattern(o))
      expect(manifest['chromium:externally_connectable'].matches).toContain(pattern(o))
      expect(manifest['chromium:host_permissions']).toContain(pattern(o))
      expect(manifest['firefox:permissions']).toContain(pattern(o))
    }
    expect(manifest['chromium:permissions']).toContain('alarms')
    expect(manifest['firefox:permissions']).toContain('alarms')
  })
})

describe('Firefox data-collection consent', () => {
  const api = (granted: boolean | Error) => {
    const answer = () => (granted instanceof Error ? Promise.reject(granted) : Promise.resolve(granted))
    return {request: vi.fn(answer), contains: vi.fn(answer)}
  }

  it('asks for exactly the declared optional categories', async () => {
    const a = api(true)
    expect(await requestLandcatConsent(a)).toBe(true)
    expect(a.request).toHaveBeenCalledWith({data_collection: [...LANDCAT_DATA_COLLECTION]})
  })

  it('reports a declined or revoked consent', async () => {
    expect(await requestLandcatConsent(api(false))).toBe(false)
    expect(await hasLandcatConsent(api(false))).toBe(false)
  })

  it('does not block where the API is absent or unsupported (Chromium, old Firefox)', async () => {
    expect(await requestLandcatConsent(null)).toBe(true)
    expect(await hasLandcatConsent(null)).toBe(true)
    expect(await requestLandcatConsent(api(new TypeError('unknown data_collection')))).toBe(true)
  })

  it('the manifest declares no required collection and the same optional categories', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../src/manifest.json', import.meta.url), 'utf8'))
    const gecko = manifest['firefox:browser_specific_settings'].gecko
    expect(gecko.data_collection_permissions.required).toEqual(['none'])
    expect([...gecko.data_collection_permissions.optional].sort()).toEqual([...LANDCAT_DATA_COLLECTION].sort())
    expect(parseFloat(gecko.strict_min_version)).toBeGreaterThanOrEqual(140)
  })
})
