// Pairing with a LandCat account (ADR-0012 in the LandCat web repo).
//
// Pure helpers: the code's shape (must match the web app's
// `src/lib/extension.ts`), PKCE S256, and the coarse browser label the
// server shows next to a device.

/** Six characters with no look-alikes (no 0/O, 1/I/L, 5/S, 2/Z, 8/B). Same as the server. */
export const PAIRING_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'
export const PAIRING_CODE_LENGTH = 6
/** A pairing lives five minutes on the server; the extension stops waiting after that. */
export const PAIRING_TTL_MS = 5 * 60_000
export const PAIRING_POLL_MS = 2_000

/**
 * What a person typed, reduced to the stored form: upper-case, spaces and
 * dashes dropped. `null` when it cannot be a code, so a typo fails locally
 * instead of spending one of the server's five claim attempts.
 */
export function normalizePairingCode(input: string): string | null {
  const s = String(input ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
  if (s.length !== PAIRING_CODE_LENGTH) return null
  for (const ch of s) if (!PAIRING_ALPHABET.includes(ch)) return null
  return s
}

/** `K7Q4M9` → `['K7Q', '4M9']`, the 3-3 split both screens show. */
export function splitPairingCode(code: string): [string, string] {
  return [code.slice(0, 3), code.slice(3, 6)]
}

/** Server pairing ids are UUIDs; accept any short URL-safe id and nothing else. */
export function isPairingId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)
}

export function base64url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** S256 challenge: base64url(SHA-256(ASCII verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest))
}

/** 32 random bytes → 43-character base64url verifier, plus its challenge. */
export async function createPkcePair(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): Promise<{
  codeVerifier: string
  codeChallenge: string
}> {
  const codeVerifier = base64url(random(32))
  return {codeVerifier, codeChallenge: await pkceChallenge(codeVerifier)}
}

/** `Chrome 131`, `Edge 131`, `Firefox 133` from a user-agent string. */
export function browserLabel(ua: string): string {
  const edge = /Edg\/(\d+)/.exec(ua)
  if (edge) return `Edge ${edge[1]}`
  const ff = /Firefox\/(\d+)/.exec(ua)
  if (ff) return `Firefox ${ff[1]}`
  const chrome = /Chrome\/(\d+)/.exec(ua)
  if (chrome) return `Chrome ${chrome[1]}`
  return 'Browser'
}
