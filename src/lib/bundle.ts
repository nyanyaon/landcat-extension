// JSON export / import of the script library.
//
// Format (schemaVersion 2):
//   {format: 'landcat.scripts', schemaVersion: 2, exportedAt: ISO, scripts: Script[]}
// Version 1 bundles ({scripts:[…]} with v1 script records) are accepted and
// migrated through `normalizeStoredScript`.

import {ErrorCode, LandCatError} from './errors'
import {sha256Hex} from './hash'
import {CURRENT_SCHEMA} from './storage'
import {hasErrors, normalizeStoredScript, validateDraft} from './validation'
import type {Script} from './types'

export const BUNDLE_FORMAT = 'landcat.scripts'
export const MAX_BUNDLE_BYTES = 5_000_000
export const MAX_BUNDLE_SCRIPTS = 500

export type Bundle = {format: typeof BUNDLE_FORMAT; schemaVersion: number; exportedAt: string; scripts: Script[]}

export function createBundle(scripts: Script[]): Bundle {
  return {format: BUNDLE_FORMAT, schemaVersion: CURRENT_SCHEMA, exportedAt: new Date().toISOString(), scripts}
}

export type BundlePreview = {
  scripts: Script[]
  added: Script[]
  changed: Array<{incoming: Script; existing: Script}>
  unchanged: Script[]
  rejected: Array<{name: string; reason: string}>
}

export async function parseBundle(text: string, current: Script[]): Promise<BundlePreview> {
  if (text.length > MAX_BUNDLE_BYTES) throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, 'The file is larger than 5 MB.')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'The file is not valid JSON.')
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as {scripts?: unknown}).scripts))
    throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'Not a LandCat export: missing "scripts".')
  const obj = raw as {format?: unknown; schemaVersion?: unknown; scripts: unknown[]}
  if (obj.format !== undefined && obj.format !== BUNDLE_FORMAT) throw new LandCatError(ErrorCode.IMPORT_FORMAT, 'Unknown export format.')
  const version = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1
  if (version > CURRENT_SCHEMA) throw new LandCatError(ErrorCode.IMPORT_FORMAT, `This export was made by a newer LandCat (schema ${version}). Update the extension first.`)
  if (obj.scripts.length > MAX_BUNDLE_SCRIPTS) throw new LandCatError(ErrorCode.IMPORT_TOO_LARGE, `The file has more than ${MAX_BUNDLE_SCRIPTS} scripts.`)

  const byId = new Map(current.map((s) => [s.id, s]))
  const preview: BundlePreview = {scripts: [], added: [], changed: [], unchanged: [], rejected: []}
  const seen = new Set<string>()
  for (const item of obj.scripts) {
    const s = normalizeStoredScript(item)
    const name = item && typeof item === 'object' && typeof (item as {name?: unknown}).name === 'string' ? (item as {name: string}).name : 'Unnamed'
    if (!s) {
      preview.rejected.push({name, reason: 'Missing id or code.'})
      continue
    }
    if (seen.has(s.id)) {
      preview.rejected.push({name, reason: 'Duplicate id in file.'})
      continue
    }
    const errors = validateDraft({...s, autoRun: {...s.autoRun, enabled: false}})
    if (hasErrors(errors)) {
      preview.rejected.push({name, reason: Object.values(errors)[0] ?? 'Invalid'})
      continue
    }
    seen.add(s.id)
    s.contentHash = await sha256Hex(s.code)
    s.autoRun = {...s.autoRun, enabled: false}
    preview.scripts.push(s)
    const existing = byId.get(s.id)
    if (!existing) preview.added.push(s)
    else if (existing.contentHash === s.contentHash && existing.urlPattern === s.urlPattern && existing.name === s.name) preview.unchanged.push(s)
    else preview.changed.push({incoming: s, existing})
  }
  return preview
}
