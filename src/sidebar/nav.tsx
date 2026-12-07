import React, {createContext, useCallback, useContext} from 'react'
import type {ImportCandidate} from '../lib/import-scripts'
import type {BundlePreview} from '../lib/bundle'
import {LandCatError} from '../lib/errors'
import type {DraftCode} from '../lib/messages'
import type {Script, ScriptDraft} from '../lib/types'
import {useConfirm} from '../ui/Dialog'
import type {TargetTab} from '../ui/hooks'
import {preflight, requestHostAccess, startRun} from '../ui/run-client'
import {useToast} from '../ui/Toast'

export type Tab = 'library' | 'history' | 'templates' | 'settings'

export type Route =
  | {kind: 'tab'; tab: Tab}
  | {kind: 'edit'; draft: ScriptDraft}
  | {kind: 'run'; runId: string; title: string}
  | {kind: 'record'; id: string}
  | {kind: 'import'}
  | {kind: 'review'; candidates: ImportCandidate[]; origin: string}
  | {kind: 'bundle'; preview: BundlePreview; fileName: string}
  | {kind: 'restore'; script: Script}

export type Nav = {
  route: Route
  go: (r: Route) => void
  back: () => void
}

export const NavContext = createContext<Nav>({route: {kind: 'tab', tab: 'library'}, go: () => {}, back: () => {}})
export const useNav = () => useContext(NavContext)

export const TargetContext = createContext<TargetTab | null>(null)
export const useTarget = () => useContext(TargetContext)

export type RunnableScript = {id?: string; name: string; urlPattern: string; code: string; timeoutMs?: number}

/**
 * Shared "Run" action for the sidebar: pre-flight → confirm destination when
 * needed → host-access prompt → start → open the live run view.
 */
export function useRunAction() {
  const nav = useNav()
  const target = useTarget()
  const confirm = useConfirm()
  const toast = useToast()

  return useCallback(
    async (script: RunnableScript, opts: {dryRun?: boolean; trigger?: 'sidebar' | 'editor-test'; saved?: boolean} = {}) => {
      const t = target
      const check = preflight(script.urlPattern, t)
      if (check.blocked || !t) {
        toast('err', check.blocked ?? 'No target tab.')
        return
      }
      if (check.warnings.length > 0) {
        const ok = await confirm({
          title: `Run “${script.name}” on ${t.host}?`,
          tone: 'warn',
          confirmLabel: opts.dryRun ? 'Dry run here' : 'Run here',
          body: (
            <div className="flex flex-col gap-2">
              <ul className="m-0 flex list-disc flex-col gap-1 pl-4">
                {check.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="m-0 break-all font-mono text-[11px] text-fg/80">{t.url}</p>
            </div>
          )
        })
        if (!ok) return
      }
      const granted = await requestHostAccess(t)
      if (!granted) {
        toast('err', `LandCat needs access to ${t.host} to run scripts there. Nothing was run.`)
        return
      }
      const draft: DraftCode | undefined =
        opts.saved === false || !script.id ? {name: script.name, code: script.code, urlPattern: script.urlPattern, timeoutMs: script.timeoutMs} : undefined
      const {runId, done} = startRun({
        trigger: opts.trigger ?? 'sidebar',
        target: t,
        scriptId: draft ? undefined : script.id,
        draft,
        dryRun: opts.dryRun
      })
      nav.go({kind: 'run', runId, title: script.name})
      done.catch((err) => toast('err', err instanceof LandCatError || err instanceof Error ? err.message : String(err)))
    },
    [target, confirm, toast, nav]
  )
}
