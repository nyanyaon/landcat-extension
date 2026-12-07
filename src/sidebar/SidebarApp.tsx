import React, {useCallback, useEffect, useMemo, useState} from 'react'
import {History as HistoryIcon, LayoutTemplate, ListChecks, Settings as SettingsIcon, X} from 'lucide-react'
import iconUrl from '../images/icons/icon-64.png'
import {dismissMigrationNotices, ensureMigrated, getMigrationNotices, type MigrationNotice} from '../lib/storage'
import {ConfirmProvider} from '../ui/Dialog'
import {useSettings, useTargetTab} from '../ui/hooks'
import {ToastProvider} from '../ui/Toast'
import EntitlementChip from './components/EntitlementChip'
import TargetBar from './components/TargetBar'
import {NavContext, TargetContext, type Nav, type Route, type Tab} from './nav'
import BundleImport from './views/BundleImport'
import Editor from './views/Editor'
import History from './views/History'
import ImportSource from './views/ImportSource'
import ImportReview from './views/ImportReview'
import Library from './views/Library'
import RestorePoints from './views/RestorePoints'
import RunView from './views/RunView'
import Settings from './views/Settings'
import Templates from './views/Templates'

const TABS: Array<{id: Tab; label: string; icon: typeof ListChecks}> = [
  {id: 'library', label: 'Scripts', icon: ListChecks},
  {id: 'history', label: 'History', icon: HistoryIcon},
  {id: 'templates', label: 'Templates', icon: LayoutTemplate},
  {id: 'settings', label: 'Settings', icon: SettingsIcon}
]

function Shell() {
  const target = useTargetTab()
  const {settings, loaded} = useSettings()
  const [stack, setStack] = useState<Route[]>([{kind: 'tab', tab: 'library'}])
  const [notices, setNotices] = useState<MigrationNotice[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    void ensureMigrated()
      .then(getMigrationNotices)
      .then((n) => {
        setNotices(n)
        setReady(true)
      })
  }, [])

  // First run: land on Templates (onboarding) until the user completes or skips it.
  useEffect(() => {
    if (loaded && !settings.onboardingCompleted) setStack([{kind: 'tab', tab: 'templates'}])
  }, [loaded, settings.onboardingCompleted])

  const route = stack[stack.length - 1]
  const nav: Nav = useMemo(
    () => ({
      route,
      go: (r: Route) => setStack((s) => (r.kind === 'tab' ? [r] : [...s, r])),
      back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
    }),
    [route]
  )

  const activeTab: Tab | null = route.kind === 'tab' ? route.tab : null
  const baseTab: Tab = (stack[0].kind === 'tab' ? stack[0].tab : 'library') as Tab

  const dismiss = useCallback(async () => {
    await dismissMigrationNotices()
    setNotices([])
  }, [])

  return (
    <NavContext.Provider value={nav}>
      <TargetContext.Provider value={target}>
        <header className="flex items-center gap-2.5">
          <img className="size-8 rounded-lg bg-[#f4f1e8] p-[3px]" src={iconUrl} alt="" />
          <div className="flex min-w-0 flex-col leading-tight">
            <h1 className="m-0 text-[15px] font-bold">LandCat</h1>
            <span className="truncate text-[11px] text-muted">Land Administrator Catalyst</span>
          </div>
          <div className="ml-auto">
            <EntitlementChip />
          </div>
        </header>

        <TargetBar target={target} />

        {notices.length > 0 && (
          <div role="status" className="flex items-start gap-2 rounded-md border border-warn-border bg-surface px-2.5 py-2 text-[12px]">
            <ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-1 p-0 text-fg">
              {notices.map((n) => (
                <li key={n.at + n.message}>{n.message}</li>
              ))}
            </ul>
            <button type="button" aria-label="Dismiss upgrade notes" onClick={dismiss} className="cursor-pointer rounded text-muted hover:text-fg">
              <X className="size-3.5" />
            </button>
          </div>
        )}

        <nav aria-label="LandCat sections">
          <ul role="tablist" className="m-0 grid list-none grid-cols-4 gap-0.5 rounded-lg border border-border bg-surface p-0.5">
            {TABS.map(({id, label, icon: Icon}) => {
              const selected = (activeTab ?? baseTab) === id
              return (
                <li key={id} className="contents">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => nav.go({kind: 'tab', tab: id})}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors duration-150 ${
                      selected ? 'bg-surface-3 text-fg' : 'text-muted hover:text-fg'
                    }`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {label}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <main className="flex min-h-0 flex-1 flex-col">
          {!ready ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-md border border-border bg-surface" />
              ))}
            </div>
          ) : (
            <View route={route} />
          )}
        </main>
      </TargetContext.Provider>
    </NavContext.Provider>
  )
}

function View({route}: {route: Route}) {
  switch (route.kind) {
    case 'tab':
      if (route.tab === 'history') return <History />
      if (route.tab === 'templates') return <Templates />
      if (route.tab === 'settings') return <Settings />
      return <Library />
    case 'edit':
      return <Editor key={route.draft.id ?? 'new'} draft={route.draft} />
    case 'run':
      return <RunView runId={route.runId} title={route.title} />
    case 'record':
      return <RunView runId={route.id} title="" />
    case 'import':
      return <ImportSource />
    case 'review':
      return <ImportReview candidates={route.candidates} origin={route.origin} />
    case 'bundle':
      return <BundleImport preview={route.preview} fileName={route.fileName} />
    case 'restore':
      return <RestorePoints script={route.script} />
  }
}

export default function SidebarApp() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Shell />
      </ConfirmProvider>
    </ToastProvider>
  )
}
