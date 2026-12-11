// Installing a script from the paired LandCat library.
//
// Since 3.5.0 this is the only way code enters the extension (ADR-0012 in the
// LandCat web repo). Since 3.6.0 there is no review step: after a verified
// sync (pinned signature, SHA-256 per script) the background worker turns
// each new or changed library entry into an `ImportCandidate`
// (`offerToCandidate` in `landcat/sync.ts`) and `installCandidate` writes it
// (`applyLibrary`). There is no import from a link, file, catalog or editor;
// storage itself refuses any source that is not the paired account.

import {ErrorCode, LandCatError} from './errors'
import {saveScript} from './storage'
import {LIMITS} from './validation'
import type {Script, ScriptDraft, SourceTrust} from './types'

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
  trust: SourceTrust
  contentHash: string
  sizeBytes: number
  status: CandidateStatus
  /** Existing local script this candidate matches, if any. */
  existing: Script | null
  /** Field-level problems (too long etc.). A candidate with problems cannot be installed. */
  problems: string[]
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

export type InstallAction = 'install' | 'update'

/** Persist a library offer. `update` overwrites `existing` in place and keeps its local settings, auto-run included. */
export async function installCandidate(c: ImportCandidate, action: InstallAction): Promise<Script> {
  if (c.trust !== 'paired' || !c.entry.remoteId) throw new LandCatError(ErrorCode.NOT_FROM_LANDCAT, 'Scripts can only be installed from your LandCat account.')
  if (c.problems.length > 0) throw new LandCatError(ErrorCode.INVALID_INPUT, c.problems[0])
  const draft: ScriptDraft = {
    name: c.entry.name,
    description: c.entry.description,
    urlPattern: c.entry.urlPattern,
    code: c.entry.code,
    source: {
      kind: 'remote',
      url: c.sourceUrl,
      remoteId: c.entry.remoteId,
      publisher: c.entry.publisher,
      version: c.entry.version,
      updatedAt: c.entry.updatedAt,
      trust: 'paired'
    }
  }
  if (action === 'update' && c.existing) return saveScript({...draft, id: c.existing.id})
  return saveScript(draft)
}
