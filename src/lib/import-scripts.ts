// Remote script import with an explicit review step.
//
// Nothing is saved by fetching. `fetchImportCandidates` downloads and parses a
// source into candidates (with hash, size, trust and duplicate status); the
// UI shows them in a review screen; only `installCandidate` writes storage.
//
// Accepted response shapes:
//   {scripts: [...]}   list (catalog or bundle-like)
//   {script: {...}}    single script
//   {code: "...", …}   single script, flat
//   raw text           JavaScript source for a single script

import {ErrorCode, LandCatError} from './errors'
import {sha256Hex} from './hash'
import {saveScript} from './storage'
import {LIMITS} from './validation'
import type {Script, ScriptDraft, Settings, SourceTrust} from './types'

export const IMPORT_LIMITS = {
  maxBytes: 1_000_000,
  maxScripts: 100,
  timeoutMs: 15_000
} as const

export type RemoteEntry = {
  remoteId?: string
  name: string
  description: string
  urlPattern: string
  code: string
  publisher?: string
  version?: string
  updatedAt?: string
}

export type CandidateStatus = 'new' | 'identical' | 'update' | 'conflict'

export type ImportCandidate = {
  entry: RemoteEntry
  sourceUrl: string
  catalog?: string
  trust: SourceTrust
  contentHash: string
  sizeBytes: number
  status: CandidateStatus
  /** Existing local script this candidate matches, if any. */
  existing: Script | null
  /** Field-level problems (too long etc.). A candidate with problems cannot be installed. */
  problems: string[]
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

export function isLocalDevHost(u: URL): boolean {
  return LOCAL_HOSTS.has(u.hostname) || u.hostname.endsWith('.localhost')
}

/** Parse and check a source URL. HTTPS is required except for local development hosts. */
export function validateSourceUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    throw new LandCatError(ErrorCode.INVALID_INPUT, 'Enter a full URL starting with https://')
  }
  if (u.username || u.password) throw new LandCatError(ErrorCode.INVALID_INPUT, 'URLs with embedded credentials are not allowed.')
  if (u.protocol === 'https:') return u
  if (u.protocol === 'http:' && isLocalDevHost(u)) return u
  throw new LandCatError(ErrorCode.IMPORT_INSECURE_URL, 'Only https:// sources are allowed (http:// is accepted for localhost during development).')
}

export function evaluateTrust(url: URL, settings: Pick<Settings, 'trustedOrigins'>, signatureValid = false): SourceTrust {
  if (signatureValid) return 'signed'
  if (isLocalDevHost(url)) return 'local-dev'
  if (settings.trustedOrigins.some((o) => o === url.origin)) return 'allowlisted'
  return 'unsigned'
}

/** Fetch with a timeout and a hard byte cap on the body. */
export async function fetchBounded(url: string, opts: {maxBytes?: number; timeoutMs?: number; fetchImpl?: typeof fetch} = {}): Promise<string> {
  const maxBytes = opts.maxBytes ?? IMPORT_LIMITS.maxBytes
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? IMPORT_LIMITS.timeoutMs)
  try {
    let res: Response
    try {
      res = await (opts.fetchImpl ?? fetch)(url, {cache: 'no-store', credentials: 'omit', redirect: 'follow', signal: ctrl.signal})
    } catch (err) {
      if (ctrl.signal.aborted) throw new LandCatError(ErrorCode.IMPORT_TIMEOUT, 'The source did not respond in time.')
      throw new LandCatError(ErrorCode.IMPORT_NETWORK, 'Could not read the source. It may be offline, or it does not allow other sites to read it (CORS). ' + (err instanceof Error ? err.message : String(err)))
    }
    if (!res.ok) throw new LandCatError(ErrorCode.IMPORT_HTTP, `The source answered HTTP ${res.status}.`)
    const declared = Number(res.headers.get('content-length') || '0')
    if (declared > maxBytes) throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, `Response is larger than ${Math.round(maxBytes / 1000)} KB.`)
    if (!res.body) {
      const text = await res.text()
      if (new TextEncoder().encode(text).length > maxBytes) throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, `Response is larger than ${Math.round(maxBytes / 1000)} KB.`)
      return text
    }
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, `Response is larger than ${Math.round(maxBytes / 1000)} KB.`)
      }
      chunks.push(value)
    }
    const all = new Uint8Array(total)
    let off = 0
    for (const c of chunks) {
      all.set(c, off)
      off += c.byteLength
    }
    return new TextDecoder().decode(all)
  } catch (err) {
    if (err instanceof LandCatError) throw err
    if (ctrl.signal.aborted) throw new LandCatError(ErrorCode.IMPORT_TIMEOUT, 'The source did not respond in time.')
    throw new LandCatError(ErrorCode.IMPORT_HTTP, err instanceof Error ? err.message : String(err))
  } finally {
    clearTimeout(timer)
  }
}

function s(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''
}

function toEntry(raw: Record<string, unknown>, fallbackName: string, defaults: {publisher?: string} = {}): RemoteEntry {
  return {
    remoteId: raw.id != null ? s(raw.id) : undefined,
    name: s(raw.name).trim() || fallbackName,
    description: s(raw.description),
    urlPattern: s(raw.urlPattern).trim(),
    code: s(raw.code),
    publisher: s(raw.publisher) || defaults.publisher || undefined,
    version: s(raw.version) || undefined,
    updatedAt: s(raw.updatedAt) || undefined
  }
}

export function nameFromUrl(url: URL): string {
  const last = url.pathname.split('/').filter(Boolean).pop() || url.hostname
  try {
    return decodeURIComponent(last).replace(/\.(js|json)$/i, '') || 'Imported script'
  } catch {
    return 'Imported script'
  }
}

export function parseImportBody(text: string, url: URL): RemoteEntry[] {
  if (!text.trim()) throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'The source returned an empty response.')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return [{name: nameFromUrl(url), description: 'Imported from ' + url.origin, urlPattern: '', code: text}]
  }
  if (!body || typeof body !== 'object') throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'Unrecognized response format.')
  const obj = body as Record<string, unknown>
  const publisher = s(obj.publisher) || undefined
  let entries: RemoteEntry[]
  if (Array.isArray(obj.scripts)) {
    if (obj.scripts.length > IMPORT_LIMITS.maxScripts)
      throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, `The source lists ${obj.scripts.length} scripts; the limit is ${IMPORT_LIMITS.maxScripts}.`)
    entries = obj.scripts
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x, i) => toEntry(x, `Script ${i + 1}`, {publisher}))
  } else if (obj.script && typeof obj.script === 'object') {
    entries = [toEntry(obj.script as Record<string, unknown>, nameFromUrl(url), {publisher})]
  } else if (typeof obj.code === 'string') {
    entries = [toEntry(obj, nameFromUrl(url))]
  } else {
    throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'Unrecognized response format: expected {scripts:[…]}, {script:{…}}, {code:"…"} or raw JavaScript.')
  }
  if (entries.length === 0) throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'The source contains no scripts.')
  return entries
}

export function entryProblems(e: RemoteEntry): string[] {
  const p: string[] = []
  if (!e.code.trim()) p.push('No code.')
  if (e.code.length > LIMITS.code) p.push(`Code exceeds ${LIMITS.code.toLocaleString()} characters.`)
  if (e.name.length > LIMITS.name) p.push(`Name exceeds ${LIMITS.name} characters.`)
  if (e.description.length > LIMITS.description) p.push(`Description exceeds ${LIMITS.description} characters.`)
  if (e.urlPattern.length > LIMITS.urlPattern) p.push(`URL pattern exceeds ${LIMITS.urlPattern} characters.`)
  return p
}

/** Match an incoming entry against the local library. */
export function classify(entry: RemoteEntry, hash: string, sourceUrl: string, installed: Script[]): {status: CandidateStatus; existing: Script | null} {
  const sameSource = installed.find(
    (s) => s.source.kind === 'remote' && s.source.url === sourceUrl && (entry.remoteId ? s.source.remoteId === entry.remoteId : true)
  )
  if (sameSource) return {status: sameSource.contentHash === hash ? 'identical' : 'update', existing: sameSource}
  const sameHash = installed.find((s) => s.contentHash === hash)
  if (sameHash) return {status: 'identical', existing: sameHash}
  const sameName = installed.find((s) => s.name.trim().toLowerCase() === entry.name.trim().toLowerCase() && s.urlPattern === entry.urlPattern)
  if (sameName) return {status: 'conflict', existing: sameName}
  return {status: 'new', existing: null}
}

export async function buildCandidates(
  entries: RemoteEntry[],
  opts: {sourceUrl: string; catalog?: string; trust: SourceTrust; installed: Script[]}
): Promise<ImportCandidate[]> {
  const out: ImportCandidate[] = []
  for (const entry of entries) {
    const hash = await sha256Hex(entry.code)
    const {status, existing} = classify(entry, hash, opts.sourceUrl, opts.installed)
    out.push({
      entry,
      sourceUrl: opts.sourceUrl,
      catalog: opts.catalog,
      trust: opts.trust,
      contentHash: hash,
      sizeBytes: new TextEncoder().encode(entry.code).length,
      status,
      existing,
      problems: entryProblems(entry)
    })
  }
  return out
}

export async function fetchImportCandidates(rawUrl: string, ctx: {installed: Script[]; settings: Pick<Settings, 'trustedOrigins'>; fetchImpl?: typeof fetch}): Promise<ImportCandidate[]> {
  const url = validateSourceUrl(rawUrl)
  const text = await fetchBounded(url.href, {fetchImpl: ctx.fetchImpl})
  const entries = parseImportBody(text, url)
  return buildCandidates(entries, {sourceUrl: url.href, trust: evaluateTrust(url, ctx.settings), installed: ctx.installed})
}

export type InstallAction = 'install' | 'update' | 'reinstall' | 'install-copy'

/** Persist a reviewed candidate. `update`/`reinstall` overwrite `existing` and keep a restore point. */
export async function installCandidate(c: ImportCandidate, action: InstallAction): Promise<Script> {
  if (c.problems.length > 0) throw new LandCatError(ErrorCode.INVALID_INPUT, c.problems[0])
  const draft: ScriptDraft = {
    name: action === 'install-copy' ? `${c.entry.name} (copy)`.slice(0, LIMITS.name) : c.entry.name,
    description: c.entry.description,
    urlPattern: c.entry.urlPattern,
    code: c.entry.code,
    source: {
      kind: 'remote',
      url: c.sourceUrl,
      catalog: c.catalog,
      remoteId: c.entry.remoteId,
      publisher: c.entry.publisher,
      version: c.entry.version,
      updatedAt: c.entry.updatedAt,
      trust: c.trust
    }
  }
  if ((action === 'update' || action === 'reinstall') && c.existing) {
    const host = (() => {
      try {
        return new URL(c.sourceUrl).hostname
      } catch {
        return 'source'
      }
    })()
    return saveScript(
      {...draft, id: c.existing.id, autoRun: {...c.existing.autoRun, enabled: false}},
      {restorePoint: `Before ${action} from ${host}`}
    )
  }
  return saveScript(draft)
}
