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
//
// Since 3.5.0 LandCat web is the only source of script code (ADR-0012). The
// one write that adds or changes code, `saveScript`, accepts only scripts
// released to the paired account (`source.trust === 'paired'`); everything a
// user may change locally (on/off, favourite, tags, time limit, auto-run) goes
// through `patchScripts`. Scripts installed before 3.5.0 from elsewhere stay
// and keep running, but nothing can add more or change their code.

import {LandCatError, ErrorCode} from './errors'
import {sha256Hex, uuid} from './hash'
import {Mutex} from './mutex'
import {hasErrors, normalizeAutoRun, normalizeSource, normalizeStoredScript, normalizeTags, validateDraft, type FieldErrors} from './validation'
import type {Script, ScriptDraft} from './types'

export const SCRIPTS_KEY = 'landcat_scripts'
export const SCHEMA_KEY = 'landcat_schema_version'
export const NOTICES_KEY = 'landcat_migration_notices'
/** Same as `settings.ts`; not imported, to keep this module free of the settings layer. */
const SETTINGS_KEY = 'landcat_settings'
export const CURRENT_SCHEMA = 2

const lock = new Mutex()

export class ValidationError extends LandCatError {
  readonly fields: FieldErrors
  constructor(fields: FieldErrors) {
    super(ErrorCode.INVALID_INPUT, Object.values(fields)[0] ?? 'Invalid input')
    this.fields = fields
  }
}

export type MigrationNotice = {at: number; message: string}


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

/**
 * Data written by features removed in 3.5.0 (local install paths, catalogs, the local
 * sign-in stub). Nothing reads it any more; it is deleted on upgrade so it doesn't sit
 * in the profile. `landcat_account` held the stub's fake sign-in.
 */
export const RETIRED_KEYS = ['landcat_restore_points', 'landcat_backup_before_import', 'landcat_samples_seeded', 'landcat_account'] as const
/** Settings fields of the removed catalog and import features. */
export const RETIRED_SETTINGS = ['catalogUrl', 'catalogKeys', 'trustedOrigins'] as const

/**
 * Delete retired keys and settings fields. Independent of the schema version, since
 * libraries already at schema 2 carry them too; reads first and writes only when
 * something is left, so calling it from every entry point stays cheap. Scripts and
 * their history are never touched.
 */
async function dropRetiredData(): Promise<void> {
  const r = await chrome.storage.local.get([...RETIRED_KEYS, SETTINGS_KEY])
  const present = RETIRED_KEYS.filter((k) => r[k] !== undefined)
  if (present.length > 0) await chrome.storage.local.remove([...present])
  const settings = r[SETTINGS_KEY]
  if (settings && typeof settings === 'object' && RETIRED_SETTINGS.some((k) => k in settings)) {
    const next = {...(settings as Record<string, unknown>)}
    for (const k of RETIRED_SETTINGS) delete next[k]
    await chrome.storage.local.set({[SETTINGS_KEY]: next})
  }
}

/** Bring storage to CURRENT_SCHEMA and drop retired data. Safe to call from every entry point. */
export function ensureMigrated(): Promise<void> {
  return lock.run(async () => {
    await dropRetiredData()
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
        message: `Auto-run was turned off for ${autoRunDisabled} script(s) during the upgrade. Auto-run now needs a specific URL pattern and your confirmation — re-enable it in the script's Run options.`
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

/** Released to the paired LandCat account: the only code this extension accepts. */
export function isFromLandcat(source: ScriptDraft['source']): boolean {
  return !!source && source.kind === 'remote' && source.trust === 'paired' && !!source.remoteId
}

/**
 * Install or update a script released to the paired LandCat account. Refuses
 * any other source. Validates input, bumps `revision` when code or pattern
 * change, and recomputes the content hash.
 */
export function saveScript(draft: ScriptDraft): Promise<Script> {
  if (!isFromLandcat(draft.source)) {
    return Promise.reject(new LandCatError(ErrorCode.NOT_FROM_LANDCAT, 'Scripts can only be installed from your LandCat account.'))
  }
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

/** Patch the fields a user may change locally, on many scripts at once. Never code, name or pattern. */
export function patchScripts(
  ids: string[],
  patch: Partial<Pick<Script, 'enabled' | 'favorite' | 'tags' | 'timeoutMs' | 'autoRun'>>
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
      if (patch.timeoutMs !== undefined) out.timeoutMs = patch.timeoutMs
      if (patch.autoRun !== undefined) out.autoRun = normalizeAutoRun({...out.autoRun, ...patch.autoRun})
      // Auto-run needs the script on.
      if (!out.enabled) out.autoRun = {...out.autoRun, enabled: false}
      return out
    })
    await writeScripts(next)
    return next
  })
}
