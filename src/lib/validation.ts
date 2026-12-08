// Validation and normalization for every persisted or imported shape.
// Nothing reaches storage without passing through `validateDraft` (user input)
// or `normalizeStoredScript` (data already in storage / import bundles).

import {isBroadPattern, validatePattern} from './url-match'
import type {AutoRunConfig, Script, ScriptDraft, ScriptSource, SourceTrust} from './types'

export const LIMITS = {
  name: 120,
  description: 1000,
  urlPattern: 500,
  code: 200_000,
  tag: 32,
  tags: 12,
  minTimeoutMs: 1_000,
  maxTimeoutMs: 30 * 60_000,
  minDebounceMs: 5_000,
  maxDebounceMs: 24 * 60 * 60_000
} as const

export const DEFAULT_AUTORUN: AutoRunConfig = {
  enabled: false,
  debounceMs: 60_000,
  requireConfirm: true,
  dryRun: false
}

export type FieldErrors = Partial<Record<'name' | 'description' | 'urlPattern' | 'code' | 'tags' | 'timeoutMs' | 'autoRun', string>>

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback
  return Math.min(max, Math.max(min, n))
}

export function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const out: string[] = []
  for (const t of input) {
    if (typeof t !== 'string') continue
    const tag = t.trim().toLowerCase().slice(0, LIMITS.tag)
    if (tag && !out.includes(tag)) out.push(tag)
    if (out.length >= LIMITS.tags) break
  }
  return out
}

export function normalizeAutoRun(input: unknown): AutoRunConfig {
  const v = (input && typeof input === 'object' ? input : {}) as Partial<AutoRunConfig>
  return {
    enabled: v.enabled === true,
    debounceMs: clampInt(v.debounceMs, LIMITS.minDebounceMs, LIMITS.maxDebounceMs, DEFAULT_AUTORUN.debounceMs),
    requireConfirm: v.requireConfirm !== false,
    dryRun: v.dryRun === true
  }
}

/** Validate user-supplied fields. Returns an empty object when valid. */
export function validateDraft(draft: ScriptDraft): FieldErrors {
  const errors: FieldErrors = {}
  const name = (draft.name ?? '').trim()
  if (!name) errors.name = 'Name is required.'
  else if (name.length > LIMITS.name) errors.name = `Name must be at most ${LIMITS.name} characters.`

  if ((draft.description ?? '').length > LIMITS.description)
    errors.description = `Description must be at most ${LIMITS.description} characters.`

  const pattern = (draft.urlPattern ?? '').trim()
  const patternError = validatePattern(pattern)
  if (patternError) errors.urlPattern = patternError

  const code = draft.code ?? ''
  if (!code.trim()) errors.code = 'Code is required.'
  else if (code.length > LIMITS.code) errors.code = `Code must be at most ${LIMITS.code.toLocaleString()} characters.`

  if (draft.timeoutMs != null && draft.timeoutMs !== 0) {
    if (!Number.isFinite(draft.timeoutMs) || draft.timeoutMs < LIMITS.minTimeoutMs || draft.timeoutMs > LIMITS.maxTimeoutMs)
      errors.timeoutMs = `Timeout must be between ${LIMITS.minTimeoutMs / 1000}s and ${LIMITS.maxTimeoutMs / 60_000} min.`
  }

  if (draft.autoRun?.enabled) {
    if (!pattern) errors.autoRun = 'Auto-run needs a URL pattern.'
    else if (patternError) errors.autoRun = 'Fix the URL pattern before enabling auto-run.'
    else if (isBroadPattern(pattern)) errors.autoRun = 'Auto-run is not allowed with a broad pattern. Name a specific host.'
  }
  return errors
}

export function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0
}

const TRUST_VALUES: SourceTrust[] = ['signed', 'allowlisted', 'unsigned', 'local-dev', 'paired']

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : ''
}

export function normalizeSource(input: unknown): ScriptSource {
  if (!input || typeof input !== 'object') return {kind: 'local'}
  const v = input as Record<string, unknown>
  if (v.kind === 'sample') return {kind: 'sample'}
  if (v.kind === 'template' && typeof v.templateId === 'string') {
    return {kind: 'template', templateId: v.templateId, templateVersion: clampInt(v.templateVersion, 1, 1_000_000, 1)}
  }
  if (v.kind === 'remote' && typeof v.url === 'string') {
    return {
      kind: 'remote',
      url: str(v.url, 2048),
      catalog: typeof v.catalog === 'string' ? str(v.catalog, 2048) : undefined,
      remoteId: v.remoteId != null ? str(String(v.remoteId), 128) : undefined,
      publisher: typeof v.publisher === 'string' ? str(v.publisher, 120) : undefined,
      version: typeof v.version === 'string' ? str(v.version, 64) : undefined,
      updatedAt: typeof v.updatedAt === 'string' ? str(v.updatedAt, 64) : undefined,
      trust: TRUST_VALUES.includes(v.trust as SourceTrust) ? (v.trust as SourceTrust) : 'unsigned'
    }
  }
  return {kind: 'local'}
}

/**
 * Coerce anything found in storage (any schema version) into a valid Script.
 * Returns `null` when the record is unusable (no id or no code). `contentHash`
 * is preserved when present; callers recompute it when code changes.
 */
export function normalizeStoredScript(raw: unknown): Script | null {
  if (!raw || typeof raw !== 'object') return null
  const v = raw as Record<string, unknown>
  if (typeof v.id !== 'string' || !v.id) return null
  if (typeof v.code !== 'string') return null
  const now = Date.now()
  const createdAt = typeof v.createdAt === 'number' ? v.createdAt : now
  // v1 stored `autoRun: boolean`; v2 stores an object.
  const autoRun = typeof v.autoRun === 'object' ? normalizeAutoRun(v.autoRun) : normalizeAutoRun({})
  let source = normalizeSource(v.source)
  // v1 marketplace installs carried `remoteId` + `remoteBase`.
  if (source.kind === 'local' && (typeof v.remoteId === 'number' || typeof v.remoteId === 'string') && typeof v.remoteBase === 'string') {
    source = {
      kind: 'remote',
      url: v.remoteBase.replace(/\/+$/, '') + '/api/public/scripts',
      catalog: v.remoteBase,
      remoteId: String(v.remoteId),
      trust: 'unsigned'
    }
  }
  return {
    id: v.id,
    name: str(v.name, LIMITS.name).trim() || 'Untitled',
    description: str(v.description, LIMITS.description),
    urlPattern: str(v.urlPattern, LIMITS.urlPattern).trim(),
    code: v.code.slice(0, LIMITS.code),
    createdAt,
    updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : createdAt,
    revision: clampInt(v.revision, 1, Number.MAX_SAFE_INTEGER, 1),
    contentHash: typeof v.contentHash === 'string' ? v.contentHash : '',
    enabled: v.enabled !== false,
    favorite: v.favorite === true,
    tags: normalizeTags(v.tags),
    timeoutMs: v.timeoutMs === 0 || v.timeoutMs == null ? 0 : clampInt(v.timeoutMs, LIMITS.minTimeoutMs, LIMITS.maxTimeoutMs, 0),
    autoRun,
    source,
    installedAt: typeof v.installedAt === 'number' ? v.installedAt : createdAt
  }
}
