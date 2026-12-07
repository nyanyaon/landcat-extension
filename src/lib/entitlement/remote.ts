// Server-owned entitlement provider (configuration boundary).
//
// Enabled with EXTENSION_PUBLIC_ENTITLEMENT=remote and
// EXTENSION_PUBLIC_ENTITLEMENT_URL=https://… . The server is the source of
// truth; the extension never holds a balance it can edit.
//
// Expected HTTP contract (JSON, HTTPS only, bearer token):
//   GET  {base}/v1/entitlement           → {balance: number|null, label?: string}
//   POST {base}/v1/runs/authorize {runId} → {granted: true, grantId} | {granted: false, reason}
//   POST {base}/v1/runs/settle {grantId, outcome: 'success'|'failure'} → {charged: boolean, balance: number|null}
//   POST {base}/v1/redeem {code}          → {ok: true, amount, balance} | {ok: false, error}
//
// The access token is read from `landcat_entitlement_token` in
// chrome.storage.local. Obtaining that token (sign-in) is intentionally not
// implemented yet — without it the provider reports itself unavailable and
// refuses runs rather than pretending.

import type {EntitlementProvider, EntitlementStatus} from './types'

export const TOKEN_KEY = 'landcat_entitlement_token'
const TIMEOUT_MS = 10_000

type FetchLike = typeof fetch

export function createRemoteProvider(baseUrl: string, fetchImpl: FetchLike = fetch): EntitlementProvider {
  let base: URL | null = null
  try {
    const u = new URL(baseUrl)
    if (u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') base = u
  } catch {
    base = null
  }

  function unavailable(notice: string): EntitlementStatus {
    return {kind: 'remote', label: 'Entitlement service', metered: true, balance: null, reserved: 0, notice, canRedeem: false}
  }

  async function call<T>(path: string, init?: {method?: string; body?: unknown}): Promise<T> {
    if (!base) throw new Error('Entitlement URL is not configured or not HTTPS.')
    const r = await chrome.storage.local.get(TOKEN_KEY)
    const token = typeof r[TOKEN_KEY] === 'string' ? (r[TOKEN_KEY] as string) : ''
    if (!token) throw new Error('Not signed in to the entitlement service.')
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    try {
      const res = await fetchImpl(new URL(path, base).href, {
        method: init?.method ?? 'GET',
        headers: {'content-type': 'application/json', authorization: `Bearer ${token}`},
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
        signal: ctrl.signal,
        cache: 'no-store'
      })
      if (!res.ok) throw new Error(`Entitlement service HTTP ${res.status}`)
      return (await res.json()) as T
    } finally {
      clearTimeout(timer)
    }
  }

  async function status(): Promise<EntitlementStatus> {
    try {
      const body = await call<{balance?: number | null; label?: string}>('v1/entitlement')
      return {
        kind: 'remote',
        label: typeof body.label === 'string' ? body.label.slice(0, 60) : 'Entitlement service',
        metered: true,
        balance: typeof body.balance === 'number' ? body.balance : null,
        reserved: 0,
        notice: null,
        canRedeem: true
      }
    } catch (err) {
      return unavailable(err instanceof Error ? err.message : String(err))
    }
  }

  return {
    kind: 'remote',
    getStatus: status,
    async authorize(runId) {
      try {
        const body = await call<{granted?: boolean; grantId?: string; reason?: string}>('v1/runs/authorize', {method: 'POST', body: {runId}})
        if (body.granted && typeof body.grantId === 'string') return {ok: true, grantId: body.grantId}
        return {ok: false, code: 'NO_ENTITLEMENT', error: body.reason || 'The entitlement service refused this run.'}
      } catch (err) {
        return {ok: false, code: 'ENTITLEMENT_UNAVAILABLE', error: err instanceof Error ? err.message : String(err)}
      }
    },
    async settle(grantId, outcome) {
      try {
        const body = await call<{charged?: boolean}>('v1/runs/settle', {method: 'POST', body: {grantId, outcome}})
        return {charged: body.charged === true, status: await status()}
      } catch {
        // Server decides charging; if settle fails we report "not charged" locally
        // and the server reconciles the open grant.
        return {charged: false, status: await status()}
      }
    },
    async redeem(code) {
      try {
        const body = await call<{ok?: boolean; amount?: number; error?: string}>('v1/redeem', {method: 'POST', body: {code}})
        if (body.ok && typeof body.amount === 'number') return {ok: true, amount: body.amount, status: await status()}
        return {ok: false, error: body.error || 'Code rejected.'}
      } catch (err) {
        return {ok: false, error: err instanceof Error ? err.message : String(err)}
      }
    }
  }
}
