// The page bridge between the LandCat web app and this extension (ADR-0012,
// "Detecting the extension").
//
// The page sends `{source: 'landcat-web', type, nonce, ...payload}` either via
// `chrome.runtime.sendMessage(EXTENSION_ID, …)` (Chromium,
// `externally_connectable`) or via `window.postMessage`, relayed by the
// `content/landcat-bridge.ts` content script. Replies are
// `{source: 'landcat-extension', nonce, ...reply}`.
//
// Only the configured LandCat origins may use it, and it exposes exactly four
// requests. It never relays anything from or to other pages.

import {isPairingId, normalizePairingCode} from './pairing'

export const BRIDGE_TYPES = ['landcat.ping', 'landcat.pair.begin', 'landcat.open', 'landcat.sync'] as const
export type BridgeType = (typeof BRIDGE_TYPES)[number]

export type BridgeRequest =
  | {type: 'landcat.ping'; nonce: string}
  | {type: 'landcat.pair.begin'; nonce: string; pairingId: string; code: string; origin: string}
  | {type: 'landcat.open'; nonce: string}
  | {type: 'landcat.sync'; nonce: string}

/** The exact origin of a URL, or `null`. */
export function originOf(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const o = new URL(url).origin
    return o === 'null' ? null : o
  } catch {
    return null
  }
}

/** Exact-match check against the configured LandCat origins. */
export function isAllowedBridgeOrigin(origin: string | null | undefined, allowed: readonly string[]): origin is string {
  return typeof origin === 'string' && origin !== 'null' && allowed.includes(origin)
}

/**
 * Validate a message from the page. `senderOrigin` is what the browser says
 * sent it (never what the message claims); `null` when it is not allowed or
 * the message is malformed.
 */
export function parseBridgeRequest(data: unknown, senderOrigin: string | null | undefined, allowed: readonly string[]): BridgeRequest | null {
  if (!isAllowedBridgeOrigin(senderOrigin, allowed)) return null
  if (!data || typeof data !== 'object') return null
  const m = data as Record<string, unknown>
  if (m.source !== 'landcat-web') return null
  if (typeof m.nonce !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(m.nonce)) return null
  if (!(BRIDGE_TYPES as readonly string[]).includes(String(m.type))) return null
  const nonce = m.nonce
  switch (m.type as BridgeType) {
    case 'landcat.pair.begin': {
      const code = normalizePairingCode(typeof m.code === 'string' ? m.code : '')
      if (!code || !isPairingId(m.pairingId)) return null
      // The origin in the payload must be the page's own; a page cannot pair
      // this extension with some other server.
      if (m.origin !== undefined && m.origin !== senderOrigin) return null
      return {type: 'landcat.pair.begin', nonce, pairingId: m.pairingId, code, origin: senderOrigin}
    }
    case 'landcat.ping':
      return {type: 'landcat.ping', nonce}
    case 'landcat.open':
      return {type: 'landcat.open', nonce}
    case 'landcat.sync':
      return {type: 'landcat.sync', nonce}
  }
  return null
}

export function bridgeReply(nonce: string, reply: Record<string, unknown>): Record<string, unknown> {
  return {...reply, source: 'landcat-extension', nonce}
}
