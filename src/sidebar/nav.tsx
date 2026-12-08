import {createContext, useCallback, useContext, useMemo} from 'react'
import type {ImportCandidate} from '../lib/import-scripts'
import type {BundlePreview} from '../lib/bundle'
import {LandCatError} from '../lib/errors'
import type {DraftCode} from '../lib/messages'
import {codeSafety, scriptSafety} from '../lib/safety'
import type {Script, ScriptDraft, ScriptSource} from '../lib/types'
import {useHistory} from '../ui/hooks'
import type {TargetTab} from '../ui/hooks'
import {preflight, requestHostAccess, startRun} from '../ui/run-client'
import {useToast} from '../ui/Toast'
import {usePermit} from './components/RunPermit'

export type Tab = 'library' | 'templates' | 'history' | 'settings'

export type Route =
  | {kind: 'tab'; tab: Tab}
  | {kind: 'script'; id: string}
  | {kind: 'edit'; draft: ScriptDraft}
  | {kind: 'create'}
  | {kind: 'signin'; next?: 'create'}
  | {kind: 'run'; runId: string; title: string}
  | {kind: 'record'; id: string}
  | {kind: 'import'}
  | {kind: 'review'; candidates: ImportCandidate[]; origin: string}
  | {kind: 'bundle'; preview: BundlePreview; fileName: string}
  | {kind: 'restore'; script: Script}

export type Nav = {
  route: Route
  go: (r: Route) => void
  /** Replace the current pushed view (e.g. sign-in → wizard). */
  replace: (r: Route) => void
  back: () => void
}

export const NavContext = createContext<Nav>({route: {kind: 'tab', tab: 'library'}, go: () => {}, replace: () => {}, back: () => {}})
export const useNav = () => useContext(NavContext)

export const TargetContext = createContext<TargetTab | null>(null)
export const useTarget = () => useContext(TargetContext)

export type RunnableScript = {id?: string; name: string; urlPattern: string; code: string; timeoutMs?: number; source?: ScriptSource}

/**
 * Shared "Run" action for the side panel:
 * pre-flight → run permit when the run is sensitive → host-access prompt →
 * start → open the live run view.
 *
 * A run is sensitive when the script makes changes (and this is not a dry
 * run), or when the target does not clearly match the script's pattern.
 */
export function useRunAction() {
  const nav = useNav()
  const target = useTarget()
  const permit = usePermit()
  const toast = useToast()
  const {value: history} = useHistory()

  const lastDryRun = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of history) if (r.scriptId && r.dryRun && r.status === 'success' && !m.has(r.scriptId)) m.set(r.scriptId, r.startedAt)
    return m
  }, [history])

  return useCallback(
    async (script: RunnableScript, opts: {dryRun?: boolean; trigger?: 'sidebar' | 'editor-test'; saved?: boolean; openRun?: boolean} = {}) => {
      const t = target
      const check = preflight(script.urlPattern, t)
      if (check.blocked || !t) {
        toast('err', check.blocked ?? 'No target tab.')
        return null
      }
      const safety = script.source ? scriptSafety({code: script.code, source: script.source}) : codeSafety(script.code)
      let dryRun = !!opts.dryRun
      if (check.warnings.length > 0 || (safety === 'changes' && !dryRun)) {
        const choice = await permit({
          name: script.name,
          target: t,
          warnings: check.warnings,
          safety,
          dryRun,
          lastDryRunAt: script.id ? lastDryRun.get(script.id) : undefined
        })
        if (!choice) return null
        dryRun = choice === 'dry'
      }
      const granted = await requestHostAccess(t)
      if (!granted) {
        toast('err', `LandCat needs access to ${t.host} to run scripts there. Nothing was run.`)
        return null
      }
      const draft: DraftCode | undefined =
        opts.saved === false || !script.id ? {name: script.name, code: script.code, urlPattern: script.urlPattern, timeoutMs: script.timeoutMs} : undefined
      const {runId, done} = startRun({
        trigger: opts.trigger ?? 'sidebar',
        target: t,
        scriptId: draft ? undefined : script.id,
        draft,
        dryRun
      })
      if (opts.openRun !== false) nav.go({kind: 'run', runId, title: script.name})
      done.catch((err) => toast('err', err instanceof LandCatError || err instanceof Error ? err.message : String(err)))
      return {runId, done}
    },
    [target, permit, toast, nav, lastDryRun]
  )
}
