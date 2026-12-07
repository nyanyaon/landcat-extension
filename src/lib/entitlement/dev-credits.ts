// DEVELOPMENT-ONLY local run credits.
//
// Codes are 16 digits: AAAAA NNNNN CCCCCC
//   A = amount  (5 digits, 00001–99999)
//   N = nonce   (5 digits)
//   C = 6 digits of HMAC-SHA256(A+N, secret)
//
// The secret is compiled into the extension bundle, so anyone can extract it
// and mint codes, and anyone can edit chrome.storage to change the balance.
// This scheme exists to exercise the metering UI during development. It is NOT
// billing and NOT entitlement enforcement; production builds refuse it
// (see config.ts). Use the `remote` provider for real entitlement.
//
// All mutations run through one mutex in the background worker, so concurrent
// runs and redemptions cannot lose updates. Capacity is reserved at authorize
// time, so N concurrent runs cannot all start on a balance of 1.

import {Mutex} from '../mutex'
import type {EntitlementProvider, EntitlementStatus} from './types'

export const DEV_KEYS = {
  balance: 'landcat_dev_credits',
  used: 'landcat_dev_used_codes',
  init: 'landcat_dev_credits_initialized'
} as const

export const INITIAL_DEV_CREDITS = 10

async function hmacSha256(secret: string, data: string): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)))
}

export async function checksum(secret: string, body: string): Promise<string> {
  const b = await hmacSha256(secret, body)
  const n = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0
  return (n % 1_000_000).toString().padStart(6, '0')
}

/** Mint a code. Used by tests and `tools/mint-dev-code.mjs`; never exposed in the extension UI or window. */
export async function mintDevCode(secret: string, amount: number, nonce = Math.floor(Math.random() * 100_000)): Promise<string> {
  const a = Math.max(1, Math.min(99_999, Math.trunc(amount)))
  const body = a.toString().padStart(5, '0') + nonce.toString().padStart(5, '0')
  return (body + (await checksum(secret, body))).replace(/(\d{4})(?=\d)/g, '$1-')
}

export function createDevCreditsProvider(secret: string): EntitlementProvider {
  const lock = new Mutex()
  const reservations = new Set<string>()

  async function readBalance(): Promise<number> {
    const r = await chrome.storage.local.get([DEV_KEYS.balance, DEV_KEYS.init])
    if (!r[DEV_KEYS.init]) {
      await chrome.storage.local.set({[DEV_KEYS.balance]: INITIAL_DEV_CREDITS, [DEV_KEYS.init]: true})
      return INITIAL_DEV_CREDITS
    }
    const v = r[DEV_KEYS.balance]
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0
  }

  async function status(): Promise<EntitlementStatus> {
    const balance = await readBalance()
    return {
      kind: 'dev-credits',
      label: 'Development credits',
      metered: true,
      balance,
      reserved: reservations.size,
      notice: 'Development only — local credits are not secure and are not billing.',
      canRedeem: true
    }
  }

  return {
    kind: 'dev-credits',
    getStatus: () => lock.run(status),

    authorize: (runId) =>
      lock.run(async () => {
        const balance = await readBalance()
        if (balance - reservations.size <= 0) {
          return {ok: false as const, code: 'NO_ENTITLEMENT' as const, error: 'No development credits left. Redeem a dev code to continue.'}
        }
        reservations.add(runId)
        return {ok: true as const, grantId: runId}
      }),

    settle: (grantId, outcome) =>
      lock.run(async () => {
        const held = reservations.delete(grantId)
        let charged = false
        if (held && outcome === 'success') {
          const balance = await readBalance()
          await chrome.storage.local.set({[DEV_KEYS.balance]: Math.max(0, balance - 1)})
          charged = true
        }
        return {charged, status: await status()}
      }),

    redeem: (raw) =>
      lock.run(async () => {
        const digits = (raw || '').replace(/\D/g, '')
        if (digits.length !== 16) return {ok: false as const, error: 'Code must be 16 digits.'}
        const body = digits.slice(0, 10)
        if ((await checksum(secret, body)) !== digits.slice(10)) return {ok: false as const, error: 'Invalid code.'}
        const amount = Number.parseInt(digits.slice(0, 5), 10)
        if (!Number.isFinite(amount) || amount < 1) return {ok: false as const, error: 'Invalid amount.'}
        const r = await chrome.storage.local.get(DEV_KEYS.used)
        const used: string[] = Array.isArray(r[DEV_KEYS.used]) ? r[DEV_KEYS.used] : []
        if (used.includes(digits)) return {ok: false as const, error: 'Code already used.'}
        const balance = await readBalance()
        await chrome.storage.local.set({[DEV_KEYS.balance]: balance + amount, [DEV_KEYS.used]: [...used, digits]})
        return {ok: true as const, amount, status: await status()}
      })
  }
}
