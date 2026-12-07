// Script library persistence (chrome.storage.local).
//
// Schema history:
//   v1 (LandCat ≤ 3.0): Script {id,name,description,urlPattern,code,createdAt,
//       updatedAt,remoteId?,remoteBase?,autoRun?: boolean}
//   v2: adds revision, contentHash, enabled, favorite, tags, timeoutMs,
//       autoRun object, source metadata, installedAt.
//
// Migration v1 → v2 is automatic and idempotent. Auto-run is switched OFF for
// every migrated script (it now requires explicit confirmation) and a notice
// is recorded so the UI can tell the user.

import {LandCatError, ErrorCode} from './errors'
import {sha256Hex, uuid} from './hash'
import {Mutex} from './mutex'
import {hasErrors, normalizeAutoRun, normalizeSource, normalizeStoredScript, normalizeTags, validateDraft, type FieldErrors} from './validation'
import type {Script, ScriptDraft} from './types'

export const SCRIPTS_KEY = 'landcat_scripts'
export const SCHEMA_KEY = 'landcat_schema_version'
export const NOTICES_KEY = 'landcat_migration_notices'
export const RESTORE_KEY = 'landcat_restore_points'
export const CURRENT_SCHEMA = 2
const MAX_RESTORE_POINTS = 5

const lock = new Mutex()

export class ValidationError extends LandCatError {
  readonly fields: FieldErrors
  constructor(fields: FieldErrors) {
    super(ErrorCode.INVALID_INPUT, Object.values(fields)[0] ?? 'Invalid input')
    this.fields = fields
  }
}

export type MigrationNotice = {at: number; message: string}

export type RestorePoint = {
  savedAt: number
  reason: string
  script: Script
}

async function readRaw(): Promise<unknown[]> {
  const r = await chrome.storage.local.get(SCRIPTS_KEY)
  const v = r[SCRIPTS_KEY]
  return Array.isArray(v) ? v : []
}

async function writeScripts(scripts: Script[]): Promise<void> {
  await chrome.storage.local.set({[SCRIPTS_KEY]: scripts})
}

const OLD_SCROLL_BLOCK = `async function scrollUntilEnd() {
  while (!window.hasReachedEndOfInfiniteScroll && !window.inCallback) {
    window.scrollTo(0, document.body.scrollHeight)
    await new Promise((r) => setTimeout(r, 100))
  }
}`

const NEW_SCROLL_BLOCK = `async function scrollUntilEnd() {
  while (!window.hasReachedEndOfInfiniteScroll) {
    if (!window.inCallback) {
      window.scrollTo(0, document.body.scrollHeight)
    }
    await new Promise((r) => setTimeout(r, 100))
  }
}`

/** Bring storage to CURRENT_SCHEMA. Safe to call from every entry point. */
export function ensureMigrated(): Promise<void> {
  return lock.run(async () => {
    const r = await chrome.storage.local.get([SCHEMA_KEY, NOTICES_KEY])
    const version = typeof r[SCHEMA_KEY] === 'number' ? (r[SCHEMA_KEY] as number) : 1
    if (version >= CURRENT_SCHEMA) return

    const raw = await readRaw()
    const notices: MigrationNotice[] = Array.isArray(r[NOTICES_KEY]) ? (r[NOTICES_KEY] as MigrationNotice[]) : []
    let autoRunDisabled = 0
    let scrollFixed = 0
    const next: Script[] = []
    for (const item of raw) {
      const s = normalizeStoredScript(item)
      if (!s) continue
      if (item && typeof item === 'object' && (item as {autoRun?: unknown}).autoRun === true) autoRunDisabled++
      if (s.code.includes(OLD_SCROLL_BLOCK)) {
        s.code = s.code.split(OLD_SCROLL_BLOCK).join(NEW_SCROLL_BLOCK)
        scrollFixed++
      }
      s.contentHash = await sha256Hex(s.code)
      next.push(s)
    }
    if (autoRunDisabled > 0) {
      notices.push({
        at: Date.now(),
        message: `Auto-run was turned off for ${autoRunDisabled} script(s) during the upgrade. Auto-run now needs a specific URL pattern and your confirmation — re-enable it from the script editor.`
      })
    }
    if (scrollFixed > 0) {
      notices.push({at: Date.now(), message: `Updated the scrollUntilEnd helper in ${scrollFixed} script(s).`})
    }
    await chrome.storage.local.set({[SCRIPTS_KEY]: next, [SCHEMA_KEY]: CURRENT_SCHEMA, [NOTICES_KEY]: notices})
  })
}

export async function getAllScripts(): Promise<Script[]> {
  const raw = await readRaw()
  const out: Script[] = []
  for (const item of raw) {
    const s = normalizeStoredScript(item)
    if (s) out.push(s)
  }
  return out
}

export async function getScript(id: string): Promise<Script | null> {
  return (await getAllScripts()).find((s) => s.id === id) ?? null
}

export async function getMigrationNotices(): Promise<MigrationNotice[]> {
  const r = await chrome.storage.local.get(NOTICES_KEY)
  return Array.isArray(r[NOTICES_KEY]) ? (r[NOTICES_KEY] as MigrationNotice[]) : []
}

export async function dismissMigrationNotices(): Promise<void> {
  await chrome.storage.local.set({[NOTICES_KEY]: []})
}

async function pushRestorePoint(script: Script, reason: string): Promise<void> {
  const r = await chrome.storage.local.get(RESTORE_KEY)
  const all = (r[RESTORE_KEY] && typeof r[RESTORE_KEY] === 'object' ? r[RESTORE_KEY] : {}) as Record<string, RestorePoint[]>
  const list = Array.isArray(all[script.id]) ? all[script.id] : []
  list.unshift({savedAt: Date.now(), reason, script})
  all[script.id] = list.slice(0, MAX_RESTORE_POINTS)
  await chrome.storage.local.set({[RESTORE_KEY]: all})
}

export async function getRestorePoints(id: string): Promise<RestorePoint[]> {
  const r = await chrome.storage.local.get(RESTORE_KEY)
  const all = (r[RESTORE_KEY] && typeof r[RESTORE_KEY] === 'object' ? r[RESTORE_KEY] : {}) as Record<string, RestorePoint[]>
  return Array.isArray(all[id]) ? all[id] : []
}

export type SaveOptions = {
  /** Store the previous version as a restore point before overwriting. */
  restorePoint?: string
}

/**
 * Create or update a script. Validates input, bumps `revision` when code or
 * pattern change, and recomputes the content hash.
 */
export function saveScript(draft: ScriptDraft, opts: SaveOptions = {}): Promise<Script> {
  const errors = validateDraft(draft)
  if (hasErrors(errors)) return Promise.reject(new ValidationError(errors))
  return lock.run(async () => {
    const scripts = await getAllScripts()
    const now = Date.now()
    const contentHash = await sha256Hex(draft.code)
    const idx = draft.id ? scripts.findIndex((s) => s.id === draft.id) : -1

    if (idx >= 0) {
      const prev = scripts[idx]
      const changed = prev.code !== draft.code || prev.urlPattern !== draft.urlPattern.trim()
      if (opts.restorePoint && changed) await pushRestorePoint(prev, opts.restorePoint)
      const next: Script = {
        ...prev,
        name: draft.name.trim(),
        description: draft.description.trim(),
        urlPattern: draft.urlPattern.trim(),
        code: draft.code,
        enabled: draft.enabled ?? prev.enabled,
        favorite: draft.favorite ?? prev.favorite,
        tags: draft.tags ? normalizeTags(draft.tags) : prev.tags,
        timeoutMs: draft.timeoutMs ?? prev.timeoutMs,
        autoRun: draft.autoRun ? normalizeAutoRun({...prev.autoRun, ...draft.autoRun}) : prev.autoRun,
        source: draft.source ? normalizeSource(draft.source) : prev.source,
        revision: changed ? prev.revision + 1 : prev.revision,
        contentHash,
        updatedAt: now
      }
      scripts[idx] = next
      await writeScripts(scripts)
      return next
    }

    const created: Script = {
      id: draft.id || uuid(),
      name: draft.name.trim(),
      description: draft.description.trim(),
      urlPattern: draft.urlPattern.trim(),
      code: draft.code,
      createdAt: now,
      updatedAt: now,
      installedAt: now,
      revision: 1,
      contentHash,
      enabled: draft.enabled ?? true,
      favorite: draft.favorite ?? false,
      tags: normalizeTags(draft.tags),
      timeoutMs: draft.timeoutMs ?? 0,
      autoRun: normalizeAutoRun(draft.autoRun),
      source: normalizeSource(draft.source)
    }
    scripts.push(created)
    await writeScripts(scripts)
    return created
  })
}

export function deleteScripts(ids: string[]): Promise<Script[]> {
  return lock.run(async () => {
    const set = new Set(ids)
    const next = (await getAllScripts()).filter((s) => !set.has(s.id))
    await writeScripts(next)
    return next
  })
}

export function deleteScript(id: string): Promise<Script[]> {
  return deleteScripts([id])
}

/** Patch non-code fields on many scripts at once (enable, favorite, tags). */
export function patchScripts(
  ids: string[],
  patch: Partial<Pick<Script, 'enabled' | 'favorite' | 'tags'>>
): Promise<Script[]> {
  return lock.run(async () => {
    const set = new Set(ids)
    const now = Date.now()
    const next = (await getAllScripts()).map((s) => {
      if (!set.has(s.id)) return s
      const out = {...s, updatedAt: now}
      if (patch.enabled !== undefined) {
        out.enabled = patch.enabled
        // Disabling a script also stops its auto-run.
        if (!patch.enabled) out.autoRun = {...out.autoRun, enabled: false}
      }
      if (patch.favorite !== undefined) out.favorite = patch.favorite
      if (patch.tags !== undefined) out.tags = normalizeTags(patch.tags)
      return out
    })
    await writeScripts(next)
    return next
  })
}

/** Roll a script back to a stored restore point (the current version becomes a new restore point). */
export function restoreScript(id: string, savedAt: number): Promise<Script> {
  return lock.run(async () => {
    const points = await getRestorePoints(id)
    const point = points.find((p) => p.savedAt === savedAt)
    if (!point) throw new LandCatError(ErrorCode.SCRIPT_NOT_FOUND, 'Restore point not found')
    const scripts = await getAllScripts()
    const idx = scripts.findIndex((s) => s.id === id)
    if (idx < 0) throw new LandCatError(ErrorCode.SCRIPT_NOT_FOUND, 'Script not found')
    await pushRestorePoint(scripts[idx], 'Before restore')
    const restored: Script = {
      ...point.script,
      id,
      revision: scripts[idx].revision + 1,
      updatedAt: Date.now()
    }
    scripts[idx] = restored
    await writeScripts(scripts)
    return restored
  })
}

/**
 * Replace or merge many scripts at once (bundle import). Validates every
 * script first; nothing is written if any is invalid. A full backup of the
 * previous library is kept under `landcat_backup_before_import`.
 */
export function bulkImport(incoming: Script[], mode: 'merge' | 'replace'): Promise<Script[]> {
  return lock.run(async () => {
    for (const s of incoming) {
      const errors = validateDraft({...s, autoRun: {...s.autoRun, enabled: false}})
      if (hasErrors(errors)) throw new ValidationError(errors)
    }
    const current = await getAllScripts()
    await chrome.storage.local.set({landcat_backup_before_import: {savedAt: Date.now(), scripts: current}})
    const now = Date.now()
    const prepared: Script[] = []
    for (const s of incoming) {
      prepared.push({
        ...s,
        // Imported auto-run is never active until the user re-confirms it.
        autoRun: {...s.autoRun, enabled: false},
        contentHash: await sha256Hex(s.code),
        installedAt: now
      })
    }
    let next: Script[]
    if (mode === 'replace') {
      next = prepared
    } else {
      const byId = new Map(current.map((s) => [s.id, s]))
      for (const s of prepared) {
        const prev = byId.get(s.id)
        if (prev && (prev.code !== s.code || prev.urlPattern !== s.urlPattern)) await pushRestorePoint(prev, 'Before bundle import')
        byId.set(s.id, prev ? {...s, revision: Math.max(prev.revision + 1, s.revision)} : s)
      }
      next = Array.from(byId.values())
    }
    await writeScripts(next)
    return next
  })
}
