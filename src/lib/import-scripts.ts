// Installing a script offered by the paired LandCat library, after review.
//
// Since 3.5.0 this is the only way code enters the extension (ADR-0012 in the
// LandCat web repo): sync turns each library entry into an `ImportCandidate`
// (`offerToCandidate` in `landcat/sync.ts`), the review screen shows it, and
// `installCandidate` writes it. There is no import from a link, file, catalog
// or editor. Fetching never saves anything; only `installCandidate` writes
// storage, and storage itself refuses any source that is not the paired account.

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

export type InstallAction = 'install' | 'update' | 'reinstall'

/** Persist a reviewed library offer. `update`/`reinstall` overwrite `existing` and switch its auto-run off. */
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
  if ((action === 'update' || action === 'reinstall') && c.existing) {
    return saveScript({...draft, id: c.existing.id, autoRun: {...c.existing.autoRun, enabled: false}})
  }
  return saveScript(draft)
}
