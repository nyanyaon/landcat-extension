// Client side of a run: pre-flight checks shown to the user, host-access
// request, and the run:start / run:cancel messages.

import {uuid} from '../lib/hash'
import {send, type DraftCode} from '../lib/messages'
import {isBroadPattern, matchesUrlPattern, originPermissionPattern} from '../lib/url-match'
import type {RunRecord} from '../lib/types'
import type {TargetTab} from './hooks'

export type Preflight = {
  /** Run is impossible; show this instead of a Run button. */
  blocked: string | null
  /** Reasons to show the destination and ask before running. */
  warnings: string[]
}

export function preflight(urlPattern: string, target: TargetTab | null): Preflight {
  if (!target) return {blocked: 'No active tab found in this window.', warnings: []}
  if (target.restricted) return {blocked: `The browser does not allow extensions to run on ${target.host || 'this page'}.`, warnings: []}
  const host = target.host || 'this page'
  const p = urlPattern.trim()
  const warnings: string[] = []
  if (!p) warnings.push(`This script has no URL pattern. It will run on ${host}.`)
  else if (!matchesUrlPattern(p, target.url)) warnings.push(`${host} does not match the script pattern ${p}.`)
  else if (isBroadPattern(p)) warnings.push(`The pattern ${p} matches many sites. It will run on ${host}.`)
  return {blocked: null, warnings}
}

/**
 * Ask for host access to the target origin. Must be called directly from a
 * click handler (before any other await) to keep the user gesture.
 * Returns true when access is already granted or the user grants it.
 */
export function requestHostAccess(target: TargetTab): Promise<boolean> {
  if (target.hasAccess) return Promise.resolve(true)
  const pattern = originPermissionPattern(target.url)
  if (!pattern) return Promise.resolve(false)
  return chrome.permissions.request({origins: [pattern]}).catch(() => false)
}

export type StartArgs = {
  trigger: 'sidebar' | 'popup' | 'editor-test'
  target: TargetTab
  scriptId?: string
  draft?: DraftCode
  dryRun?: boolean
}

export function startRun(args: StartArgs): {runId: string; done: Promise<RunRecord>} {
  const runId = uuid()
  const done = send({
    type: 'run:start',
    request: {
      runId,
      trigger: args.trigger,
      tabId: args.target.tabId,
      expectedUrl: args.target.url,
      scriptId: args.scriptId,
      draft: args.draft,
      dryRun: args.dryRun
    }
  })
  return {runId, done}
}

export function cancelRun(runId: string): Promise<{ok: boolean}> {
  return send({type: 'run:cancel', runId})
}
