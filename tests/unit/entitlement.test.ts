import {beforeEach, describe, expect, it, vi} from 'vitest'
import {installChromeMock} from './chrome-mock'

const mock = installChromeMock()
const {createDevCreditsProvider, mintDevCode, DEV_KEYS, INITIAL_DEV_CREDITS} = await import('../../src/lib/entitlement/dev-credits')
const {createFreeProvider} = await import('../../src/lib/entitlement/free')
const {createRemoteProvider, TOKEN_KEY} = await import('../../src/lib/entitlement/remote')
const {readBuildConfig} = await import('../../src/lib/config')

const SECRET = 'test-secret'

beforeEach(() => mock.reset())

describe('build config', () => {
  it('defaults to free mode', () => {
    expect(readBuildConfig({}).entitlementMode).toBe('free')
  })
  it('refuses dev-credits in production builds', () => {
    expect(readBuildConfig({EXTENSION_PUBLIC_ENTITLEMENT: 'dev-credits', EXTENSION_PUBLIC_MODE: 'development'}).entitlementMode).toBe('dev-credits')
    expect(readBuildConfig({EXTENSION_PUBLIC_ENTITLEMENT: 'dev-credits', EXTENSION_PUBLIC_MODE: 'production'}).entitlementMode).toBe('free')
  })
})

describe('free provider', () => {
  it('never meters or charges', async () => {
    const p = createFreeProvider()
    const auth = await p.authorize('r1')
    expect(auth.ok).toBe(true)
    const settled = await p.settle('r1', 'success')
    expect(settled.charged).toBe(false)
    expect((await p.getStatus()).metered).toBe(false)
  })
})

describe('dev-credits provider', () => {
  it('starts with initial credits and charges only successful runs', async () => {
    const p = createDevCreditsProvider(SECRET)
    expect((await p.getStatus()).balance).toBe(INITIAL_DEV_CREDITS)

    const a = await p.authorize('ok-run')
    expect(a.ok).toBe(true)
    const s1 = await p.settle('ok-run', 'success')
    expect(s1.charged).toBe(true)
    expect(s1.status.balance).toBe(INITIAL_DEV_CREDITS - 1)

    await p.authorize('failed-run')
    const s2 = await p.settle('failed-run', 'failure')
    expect(s2.charged).toBe(false)
    expect(s2.status.balance).toBe(INITIAL_DEV_CREDITS - 1)
  })

  it('does not charge a settle without a reservation', async () => {
    const p = createDevCreditsProvider(SECRET)
    const s = await p.settle('never-authorized', 'success')
    expect(s.charged).toBe(false)
  })

  it('reserves capacity so concurrent runs cannot overspend', async () => {
    await chrome.storage.local.set({[DEV_KEYS.balance]: 1, [DEV_KEYS.init]: true})
    const p = createDevCreditsProvider(SECRET)
    const results = await Promise.all(Array.from({length: 5}, (_, i) => p.authorize('r' + i)))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.find((r) => !r.ok)).toMatchObject({code: 'NO_ENTITLEMENT'})
  })

  it('serializes concurrent successes without lost updates', async () => {
    const p = createDevCreditsProvider(SECRET)
    const ids = Array.from({length: 5}, (_, i) => 'c' + i)
    for (const id of ids) await p.authorize(id)
    await Promise.all(ids.map((id) => p.settle(id, 'success')))
    expect((await p.getStatus()).balance).toBe(INITIAL_DEV_CREDITS - 5)
  })

  it('redeems valid codes once, rejects tampered codes, and survives concurrent redeems', async () => {
    const p = createDevCreditsProvider(SECRET)
    const code = await mintDevCode(SECRET, 25, 123)
    const r1 = await p.redeem(code)
    expect(r1).toMatchObject({ok: true, amount: 25})
    expect(await p.redeem(code)).toMatchObject({ok: false, error: 'Code already used.'})

    const tampered = code.replace(/^0/, '9')
    expect((await p.redeem(tampered)).ok).toBe(false)
    expect((await p.redeem('123')).ok).toBe(false)
    expect((await p.redeem(await mintDevCode('other-secret', 5))).ok).toBe(false)

    const [c1, c2] = await Promise.all([mintDevCode(SECRET, 3, 1), mintDevCode(SECRET, 4, 2)])
    await Promise.all([p.redeem(c1), p.redeem(c2), p.redeem(c1)])
    expect((await p.getStatus()).balance).toBe(INITIAL_DEV_CREDITS + 25 + 3 + 4)
  })
})

describe('remote provider', () => {
  it('refuses runs when not signed in instead of pretending', async () => {
    const fetchImpl = vi.fn()
    const p = createRemoteProvider('https://ent.example', fetchImpl as unknown as typeof fetch)
    const auth = await p.authorize('r1')
    expect(auth).toMatchObject({ok: false, code: 'ENTITLEMENT_UNAVAILABLE'})
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects non-HTTPS endpoints', async () => {
    await chrome.storage.local.set({[TOKEN_KEY]: 't'})
    const p = createRemoteProvider('http://ent.example')
    expect((await p.authorize('r1')).ok).toBe(false)
  })

  it('authorizes and settles through the server contract', async () => {
    await chrome.storage.local.set({[TOKEN_KEY]: 'tok'})
    const calls: Array<{url: string; body: unknown}> = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({url, body: init.body ? JSON.parse(String(init.body)) : null})
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
      if (url.endsWith('/v1/runs/authorize')) return new Response(JSON.stringify({granted: true, grantId: 'g1'}))
      if (url.endsWith('/v1/runs/settle')) return new Response(JSON.stringify({charged: true}))
      return new Response(JSON.stringify({balance: 9}))
    })
    const p = createRemoteProvider('https://ent.example/', fetchImpl as unknown as typeof fetch)
    const auth = await p.authorize('r1')
    expect(auth).toEqual({ok: true, grantId: 'g1'})
    const settled = await p.settle('g1', 'failure')
    expect(settled.charged).toBe(true) // server is authoritative
    expect(calls.find((c) => c.url.endsWith('settle'))?.body).toEqual({grantId: 'g1', outcome: 'failure'})
    expect(settled.status.balance).toBe(9)
  })
})
