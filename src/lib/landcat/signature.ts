// Signature on the LandCat library (ADR-0012, amended: the public catalog is
// retired and its signature moved onto `GET library`).
//
//   signature: {keyId: string, alg: 'ES256', value: base64(r||s)}
//
// `value` is an ECDSA P-256/SHA-256 signature over `canonicalJson(scripts)`,
// computed on the `scripts` array exactly as received (before any parsing or
// trimming here). The server signs with `src/lib/catalog-signing.ts` in the
// LandCat web repo; the two `canonicalJson` implementations must agree byte
// for byte.
//
// The public keys are pinned in the build (`src/lib/config.ts`), never read
// from the server or from settings: a key fetched over the same channel as the
// library would prove nothing.

export type SigningKey = {keyId: string; jwk: JsonWebKey}

/** Why a library was refused. Short uppercase codes, reported in the heartbeat. */
export type SignatureFailure = 'SIGNATURE_MISSING' | 'SIGNATURE_UNKNOWN_KEY' | 'SIGNATURE_INVALID'

export class LibrarySignatureError extends Error {
  readonly code: SignatureFailure
  constructor(code: SignatureFailure) {
    super(code)
    this.name = 'LibrarySignatureError'
    this.code = code
  }
}

/** Deterministic JSON: object keys sorted recursively, `undefined` members dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  const obj = value as Record<string, unknown>
  return (
    '{' +
    Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k]))
      .join(',') +
    '}'
  )
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function verifySignature(payload: string, signatureB64: string, jwk: JsonWebKey): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify'])
    return await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, b64ToBytes(signatureB64) as BufferSource, new TextEncoder().encode(payload))
  } catch {
    return false
  }
}

/**
 * Check the library's signature against the pinned keys. Returns `true` when
 * it verified, `false` when the library is unsigned and that is allowed.
 * Throws `LibrarySignatureError` otherwise; the caller then keeps the last
 * good snapshot, so installed scripts keep running.
 *
 * - A signature that is present is always checked, even when not required.
 * - `required` (production builds, or any build with a pinned key) refuses an
 *   unsigned library.
 */
export async function checkLibrarySignature(body: {scripts: unknown; signature?: unknown}, opts: {keys: readonly SigningKey[]; required: boolean}): Promise<boolean> {
  const sig = body.signature
  if (sig === undefined || sig === null) {
    if (opts.required) throw new LibrarySignatureError('SIGNATURE_MISSING')
    return false
  }
  if (typeof sig !== 'object') throw new LibrarySignatureError('SIGNATURE_INVALID')
  const {keyId, alg, value} = sig as {keyId?: unknown; alg?: unknown; value?: unknown}
  if (alg !== undefined && alg !== 'ES256') throw new LibrarySignatureError('SIGNATURE_INVALID')
  const key = opts.keys.find((k) => k.keyId === keyId)
  if (!key) throw new LibrarySignatureError('SIGNATURE_UNKNOWN_KEY')
  if (typeof value !== 'string' || !(await verifySignature(canonicalJson(body.scripts), value, key.jwk))) {
    throw new LibrarySignatureError('SIGNATURE_INVALID')
  }
  return true
}

/**
 * Parse `EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS`: a JSON list of
 * `{keyId, jwk: {kty: 'EC', crv: 'P-256', x, y}}`. Only the public members are
 * kept; anything malformed is dropped.
 */
export function parseSigningKeys(raw: string | undefined): SigningKey[] {
  if (!raw || !raw.trim()) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out: SigningKey[] = []
  for (const k of parsed) {
    if (!k || typeof k !== 'object') continue
    const {keyId, jwk} = k as {keyId?: unknown; jwk?: Record<string, unknown>}
    if (typeof keyId !== 'string' || !keyId || keyId.length > 128) continue
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') continue
    if (out.some((o) => o.keyId === keyId)) continue
    out.push({keyId, jwk: {kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y}})
  }
  return out
}
