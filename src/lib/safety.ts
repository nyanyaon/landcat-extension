// What a script can do to the website, in words a clerk can act on.
//
// Templates declare it (`mutates`). For any other script it is inferred from
// the code: the LandCat helpers that change things, and fetch calls with a
// writing HTTP method. Inference errs towards "changes": an unknown script
// that writes is labelled, a read-only one that looks like it writes is only
// asked about once more.

import {getTemplate} from './templates'
import type {RunRecord, Script} from './types'

export type Safety = 'read-only' | 'changes'

const WRITES = [
  /\bLandCat\s*\.\s*(mutate|click|fillForm|submit)\s*\(/,
  /\bmethod\s*:\s*['"`](POST|PUT|PATCH|DELETE)['"`]/i,
  /\.\s*(submit|requestSubmit)\s*\(\s*\)/,
  /\bXMLHttpRequest\b/,
  /\bnavigator\s*\.\s*sendBeacon\s*\(/
]

export function codeSafety(code: string): Safety {
  return WRITES.some((re) => re.test(code)) ? 'changes' : 'read-only'
}

export function scriptSafety(script: Pick<Script, 'code' | 'source'>): Safety {
  if (script.source.kind === 'template') {
    const t = getTemplate(script.source.templateId)
    // A template script whose code was edited is judged by its code too.
    if (t && t.code === script.code) return t.mutates ? 'changes' : 'read-only'
  }
  return codeSafety(script.code)
}

export type AttentionReason = {id: 'changes' | 'update' | 'unsigned' | 'failed' | 'auto' | 'disabled'; text: string}

/** Reasons a script deserves a second look, most important first. */
export function attentionReasons(
  script: Script,
  ctx: {safety: Safety; hasUpdate: boolean; lastRun?: RunRecord}
): AttentionReason[] {
  const out: AttentionReason[] = []
  if (ctx.lastRun && ['error', 'timeout', 'blocked'].includes(ctx.lastRun.status)) out.push({id: 'failed', text: 'Last run failed'})
  if (ctx.safety === 'changes') out.push({id: 'changes', text: 'Changes website data'})
  if (ctx.hasUpdate) out.push({id: 'update', text: 'Update available'})
  if (script.source.kind === 'remote' && script.source.trust === 'unsigned') out.push({id: 'unsigned', text: 'From an unverified source'})
  if (script.autoRun.enabled) out.push({id: 'auto', text: script.autoRun.requireConfirm ? 'Runs automatically (asks first)' : 'Runs automatically'})
  return out
}

/** "dokumen.atrbpn.go.id" from "*://dokumen.atrbpn.go.id/*"; plain words for empty or broad patterns. */
export function patternSite(pattern: string): string {
  const p = pattern.trim()
  if (!p) return 'Any website'
  const m = p.match(/^(?:\*|https?|file):\/\/([^/]+)/)
  if (!m) return p
  const host = m[1]
  if (host === '*') return 'Any website'
  if (host.startsWith('*.')) return `${host.slice(2)} and subdomains`
  return host
}
