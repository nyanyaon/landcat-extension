// Device tokens: a 15-minute access token (`lce_…`) and a refresh token
// (`lcr_…`) that rotates on every use. A refresh token works exactly once, so
// two concurrent refreshes would burn the device: every refresh goes through
// one mutex, concurrent callers share the in-flight refresh, and a caller that
// saw a now-stale access token reuses whatever the winner stored.
//
// The device is treated as cut off (tokens cleared, scripts kept) on:
//   - 401 DEVICE_REVOKED from token/refresh,
//   - 401 UNAUTHENTICATED with a token that was just refreshed,
//   - 403 NOT_VERIFIED from anywhere.

import {Mutex} from '../mutex'
import {callApi, LinkApiError, type ApiRequest} from './api'
import type {LinkState} from './store'

/** Refresh a little before the server's expiry to absorb clock skew and latency. */
export const ACCESS_SKEW_MS = 60_000

export type TokenDeps = {
  load: () => Promise<LinkState | null>
  save: (link: LinkState) => Promise<void>
  /** Called once when the server says this device is no longer allowed. */
  onRevoked: (code: string) => Promise<void>
  fetchImpl?: typeof fetch
  now?: () => number
  extensionVersion: string
}

type RefreshReply = {deviceId?: unknown; accessToken?: unknown; accessExpiresAt?: unknown; refreshToken?: unknown}

export class DeviceRevokedError extends LinkApiError {
  constructor(code: string) {
    super(401, code, 'Perangkat ini diputus dari akun LandCat.')
    this.name = 'DeviceRevokedError'
  }
}

export function createTokenManager(deps: TokenDeps) {
  const lock = new Mutex()
  const now = deps.now ?? Date.now
  let inflight: Promise<LinkState> | null = null

  function usable(link: LinkState | null): link is LinkState {
    return !!link && link.status === 'connected' && !!link.refreshToken
  }

  async function revoke(code: string): Promise<never> {
    await deps.onRevoked(code)
    throw new DeviceRevokedError(code)
  }

  /**
   * Rotate tokens. `staleAccess` is the access token the caller found wanting;
   * if the stored one already differs, someone else refreshed and it is reused.
   */
  function refresh(staleAccess?: string | null): Promise<LinkState> {
    if (inflight) return inflight
    const p = lock.run(async () => {
      const link = await deps.load()
      if (!usable(link)) throw new DeviceRevokedError('NOT_PAIRED')
      if (staleAccess !== undefined && link.accessToken && link.accessToken !== staleAccess && link.accessExpiresAt - ACCESS_SKEW_MS > now()) return link
      let reply: RefreshReply
      try {
        reply = await callApi<RefreshReply>(link.origin, 'token/refresh', {method: 'POST', body: {refreshToken: link.refreshToken}, fetchImpl: deps.fetchImpl})
      } catch (err) {
        if (err instanceof LinkApiError && (err.code === 'DEVICE_REVOKED' || err.code === 'NOT_VERIFIED' || (err.status === 401 && err.code !== 'NETWORK'))) {
          return revoke(err.code)
        }
        throw err
      }
      if (typeof reply.accessToken !== 'string' || typeof reply.refreshToken !== 'string')
        throw new LinkApiError(200, 'INVALID_RESPONSE', 'Jawaban token tidak lengkap.')
      const expires = Date.parse(String(reply.accessExpiresAt))
      // Both tokens are replaced in one write.
      const next: LinkState = {
        ...link,
        deviceId: typeof reply.deviceId === 'string' ? reply.deviceId : link.deviceId,
        accessToken: reply.accessToken,
        accessExpiresAt: Number.isFinite(expires) ? expires : now() + 15 * 60_000,
        refreshToken: reply.refreshToken
      }
      await deps.save(next)
      return next
    })
    inflight = p
    const clear = () => {
      if (inflight === p) inflight = null
    }
    p.then(clear, clear)
    return p
  }

  async function accessToken(): Promise<{link: LinkState; token: string; fresh: boolean}> {
    // Wait for any refresh in progress before reading.
    if (inflight) await inflight.catch(() => undefined)
    const link = await deps.load()
    if (!usable(link)) throw new DeviceRevokedError('NOT_PAIRED')
    if (link.accessToken && link.accessExpiresAt - ACCESS_SKEW_MS > now()) return {link, token: link.accessToken, fresh: false}
    const next = await refresh(link.accessToken)
    return {link: next, token: next.accessToken!, fresh: true}
  }

  /** An authenticated call with one transparent refresh-and-retry on 401. */
  async function authed<T>(path: string, req: Omit<ApiRequest, 'accessToken' | 'fetchImpl' | 'extensionVersion'> = {}): Promise<T> {
    const first = await accessToken()
    const call = (token: string, origin: string) =>
      callApi<T>(origin, path, {...req, accessToken: token, extensionVersion: deps.extensionVersion, fetchImpl: deps.fetchImpl})
    try {
      return await call(first.token, first.link.origin)
    } catch (err) {
      if (!(err instanceof LinkApiError)) throw err
      if (err.code === 'NOT_VERIFIED' || err.code === 'DEVICE_REVOKED') return revoke(err.code)
      if (err.status !== 401) throw err
      if (first.fresh) return revoke(err.code)
      const next = await refresh(first.token)
      try {
        return await call(next.accessToken!, next.origin)
      } catch (err2) {
        if (err2 instanceof LinkApiError && (err2.status === 401 || err2.code === 'NOT_VERIFIED')) return revoke(err2.code)
        throw err2
      }
    }
  }

  return {refresh, accessToken, authed}
}

export type TokenManager = ReturnType<typeof createTokenManager>
