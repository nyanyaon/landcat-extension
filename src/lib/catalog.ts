// Script catalogs ("marketplace").
//
// A catalog is a user-configured HTTPS endpoint serving
//   GET {base}/api/public/scripts → {
//     publisher?: string,
//     scripts: [{id, name, description, urlPattern, code, version?, updatedAt?, publisher?}],
//     signature?: {keyId: string, alg: 'ES256', value: base64(r||s)}
//   }
//
// Signed manifests: `signature.value` is an ECDSA P-256/SHA-256 signature
// over `canonicalJson(scripts)`. A catalog is "signed" only when the keyId is
// one the user configured in Settings and the signature verifies. A present
// but invalid signature is rejected outright. Unsigned catalogs still work but
// every entry is labelled "unsigned" (or "allowlisted" if the origin is in the
// user's trusted list).
//
// No catalog is configured by default; the UI does not claim a marketplace
// exists until the user points it at one.

import {ErrorCode, LandCatError} from './errors'
import {buildCandidates, evaluateTrust, fetchBounded, parseImportBody, validateSourceUrl, type ImportCandidate} from './import-scripts'
import type {Script, Settings} from './types'

export type SignatureStatus = 'valid' | 'missing' | 'unknown-key'

export type CatalogResult = {
  endpoint: string
  publisher: string | null
  signature: SignatureStatus
  candidates: ImportCandidate[]
}

/** Deterministic JSON: object keys sorted recursively. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  const obj = value as Record<string, unknown>
  return '{' + Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}'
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

export function catalogEndpoint(base: string): URL {
  const u = validateSourceUrl(base)
  const path = u.pathname.replace(/\/+$/, '')
  return new URL(path.endsWith('/api/public/scripts') ? path : path + '/api/public/scripts', u.origin)
}

export async function fetchCatalog(
  base: string,
  ctx: {installed: Script[]; settings: Pick<Settings, 'trustedOrigins' | 'catalogKeys'>; fetchImpl?: typeof fetch}
): Promise<CatalogResult> {
  const endpoint = catalogEndpoint(base)
  const text = await fetchBounded(endpoint.href, {fetchImpl: ctx.fetchImpl})
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text)
  } catch {
    throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'The catalog did not return JSON.')
  }
  if (!raw || !Array.isArray(raw.scripts)) throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'The catalog response has no scripts list.')

  let signature: SignatureStatus = 'missing'
  const sig = raw.signature as {keyId?: unknown; value?: unknown} | undefined
  if (sig && typeof sig === 'object') {
    const key = ctx.settings.catalogKeys.find((k) => k.keyId === sig.keyId)
    if (!key) signature = 'unknown-key'
    else {
      const ok = typeof sig.value === 'string' && (await verifySignature(canonicalJson(raw.scripts), sig.value, key.jwk))
      if (!ok) throw new LandCatError(ErrorCode.SIGNATURE_INVALID, 'The catalog signature does not verify. Nothing was loaded.')
      signature = 'valid'
    }
  }

  const entries = parseImportBody(JSON.stringify({scripts: raw.scripts, publisher: raw.publisher}), endpoint)
  const trust = evaluateTrust(endpoint, ctx.settings, signature === 'valid')
  const candidates = await buildCandidates(entries, {sourceUrl: endpoint.href, catalog: endpoint.origin + endpoint.pathname, trust, installed: ctx.installed})
  return {
    endpoint: endpoint.href,
    publisher: typeof raw.publisher === 'string' ? raw.publisher.slice(0, 120) : null,
    signature,
    candidates
  }
}
