// HTTP client for `<LandCat origin>/api/extension/v1/*`.
//
// JSON in and out, no cookies (`credentials: 'omit'`): authority comes only
// from the device token in `Authorization`. Errors from the server look like
// `{error: {code, message}}`; everything else is mapped to a short uppercase
// code (`NETWORK`, `TIMEOUT`, `HTTP_502`, `INVALID_RESPONSE`).

import {hasLandcatConsent} from './consent'

export const API_PREFIX = '/api/extension/v1/'
const TIMEOUT_MS = 15_000
/** A library of 100 scripts at the 200 000-character limit fits comfortably. */
const MAX_RESPONSE_CHARS = 25_000_000

export class LinkApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'LinkApiError'
    this.status = status
    this.code = code
  }
}

export function apiUrl(origin: string, path: string): string {
  return new URL(API_PREFIX + path.replace(/^\/+/, ''), origin).href
}

export type ApiRequest = {
  method?: 'GET' | 'POST'
  body?: unknown
  accessToken?: string
  extensionVersion?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

const CODE_RE = /^[A-Z][A-Z0-9_]{1,47}$/

export async function callApi<T>(origin: string, path: string, req: ApiRequest = {}): Promise<T> {
  if (!(await hasLandcatConsent())) {
    throw new LinkApiError(0, 'CONSENT_REQUIRED', 'Firefox belum mengizinkan extension mengirim data ke LandCat.')
  }
  const headers: Record<string, string> = {Accept: 'application/json'}
  if (req.body !== undefined) headers['Content-Type'] = 'application/json'
  if (req.accessToken) headers.Authorization = `Bearer ${req.accessToken}`
  if (req.extensionVersion) headers['X-LandCat-Extension-Version'] = req.extensionVersion
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), req.timeoutMs ?? TIMEOUT_MS)
  let res: Response
  try {
    res = await (req.fetchImpl ?? fetch)(apiUrl(origin, path), {
      method: req.method ?? 'GET',
      headers,
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: ctrl.signal
    })
  } catch (err) {
    clearTimeout(timer)
    if (ctrl.signal.aborted) throw new LinkApiError(0, 'TIMEOUT', 'LandCat tidak menjawab tepat waktu.')
    throw new LinkApiError(0, 'NETWORK', 'LandCat tidak bisa dihubungi. ' + (err instanceof Error ? err.message : String(err)))
  }
  let text: string
  try {
    text = await res.text()
  } catch {
    throw new LinkApiError(res.status, 'NETWORK', 'Jawaban LandCat terputus.')
  } finally {
    clearTimeout(timer)
  }
  if (text.length > MAX_RESPONSE_CHARS) throw new LinkApiError(res.status, 'TOO_LARGE', 'Jawaban LandCat terlalu besar.')
  let json: unknown
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!res.ok) {
    const e = json && typeof json === 'object' ? (json as {error?: {code?: unknown; message?: unknown}}).error : undefined
    const code = typeof e?.code === 'string' && CODE_RE.test(e.code) ? e.code : `HTTP_${res.status}`
    const message = typeof e?.message === 'string' ? e.message.slice(0, 300) : `LandCat menjawab HTTP ${res.status}.`
    throw new LinkApiError(res.status, code, message)
  }
  if (!json || typeof json !== 'object') throw new LinkApiError(res.status, 'INVALID_RESPONSE', 'Jawaban LandCat bukan JSON yang dikenali.')
  return json as T
}

export function errorCodeOf(err: unknown): string {
  if (err instanceof LinkApiError) return err.code
  return 'UNKNOWN'
}
