import React, {useCallback, useEffect, useMemo, useState} from 'react'
import {History as HistoryIcon, ListChecks, Settings as SettingsIcon, X} from 'lucide-react'
import iconUrl from '../images/icons/icon-64.png'
import {dismissMigrationNotices, ensureMigrated, getMigrationNotices, type MigrationNotice} from '../lib/storage'
import {IconButton} from '../ui/Button'
import {ConfirmProvider} from '../ui/Dialog'
import {useAccount, useApplyTheme, usePairing, useSettings, useTargetTab} from '../ui/hooks'
import {Avatar} from '../ui/kit'
import {ToastProvider} from '../ui/Toast'
import {CreateGateProvider} from './components/CreateGate'
import {PermitProvider} from './components/RunPermit'
import TargetBar from './components/TargetBar'
import {NavContext, TargetContext, useNav, type Nav, type Route, type Tab} from './nav'
import BundleImport from './views/BundleImport'
import CreateWizard from './views/CreateWizard'
import Editor from './views/Editor'
import History from './views/History'
import ImportSource from './views/ImportSource'
import ImportReview from './views/ImportReview'
import {LandcatAccountView} from './views/LandcatAccount'
import Library from './views/Library'
import RestorePoints from './views/RestorePoints'
import RunView from './views/RunView'
import ScriptDetail from './views/ScriptDetail'
import Settings from './views/Settings'
import SignIn from './views/SignIn'
import Welcome from './views/Welcome'

const TABS: Array<{id: Tab; label: string; icon: typeof ListChecks}> = [
  {id: 'library', label: 'Scripts', icon: ListChecks},
  {id: 'history', label: 'History', icon: HistoryIcon},
  {id: 'settings', label: 'Settings', icon: SettingsIcon}
]

function Shell() {
  const target = useTargetTab()
  const {settings, loaded} = useSettings()
  const [stack, setStack] = useState<Route[]>([{kind: 'tab', tab: 'library'}])
  const [notices, setNotices] = useState<MigrationNotice[]>([])
  const [ready, setReady] = useState(false)
  useApplyTheme(settings.theme)

  useEffect(() => {
    void ensureMigrated()
      .then(getMigrationNotices)
      .then((n) => {
        setNotices(n)
        setReady(true)
      })
  }, [])

  const route = stack[stack.length - 1]

  // A pairing started on the LandCat page opens the account screen for confirmation.
  const pairing = usePairing()
  const pairingKey = pairing && pairing.phase === 'confirm' ? `${pairing.origin}|${pairing.code}` : null
  useEffect(() => {
    if (!pairingKey) return
    setStack((s) => (s[s.length - 1].kind === 'landcat' || (s[0].kind === 'tab' && s[0].tab === 'settings' && s.length === 1) ? s : [...s, {kind: 'landcat'}]))
  }, [pairingKey])
  const nav: Nav = useMemo(
    () => ({
      route,
      go: (r: Route) => setStack((s) => (r.kind === 'tab' ? [r] : [...s, r])),
      replace: (r: Route) => setStack((s) => (r.kind === 'tab' ? [r] : [...s.slice(0, -1), r])),
      back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
    }),
    [route]
  )

  const activeTab: Tab = (stack[0].kind === 'tab' ? stack[0].tab : 'library') as Tab
  const welcome = loaded && !settings.onboardingCompleted && stack.length === 1 && !pairingKey

  const dismiss = useCallback(async () => {
    await dismissMigrationNotices()
    setNotices([])
  }, [])

  // Pushed views scroll back to the top when they change.
  const mainRef = React.useRef<HTMLElement>(null)
  useEffect(() => {
    mainRef.current?.scrollTo({top: 0})
  }, [route])

  return (
    <NavContext.Provider value={nav}>
      <TargetContext.Provider value={target}>
        <PermitProvider>
          <CreateGateProvider>
            <header className="flex h-14 shrink-0 items-center gap-2.5 px-4">
              <img className="size-8 rounded-[9px] border border-border bg-[#f4f1e8] p-[3px]" src={iconUrl} alt="" />
              <div className="flex min-w-0 flex-col leading-tight">
                <h1 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">LandCat</h1>
                <span className="truncate text-[11.5px] text-muted">Land Administrator Catalyst</span>
              </div>
              <div className="ml-auto">
                <AccountButton />
              </div>
            </header>

            <TargetBar target={target} />

            {!welcome && (
              <nav aria-label="LandCat sections" className="shrink-0 border-b border-border px-2">
                <ul role="tablist" className="m-0 grid list-none grid-cols-3 p-0">
                  {TABS.map(({id, label, icon: Icon}) => {
                    const selected = activeTab === id
                    return (
                      <li key={id} className="contents">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => nav.go({kind: 'tab', tab: id})}
                          className={`relative inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-t-lg px-1 text-[12.5px] font-medium transition-colors duration-150 after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full ${
                            selected ? 'text-fg after:bg-accent-fill' : 'text-muted after:bg-transparent hover:text-fg'
                          }`}
                        >
                          <Icon className="size-4 max-[340px]:hidden" aria-hidden="true" />
                          {label}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            )}

            {notices.length > 0 && (
              <div role="status" className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-change-border bg-change-soft px-3.5 py-2.5 text-[12.5px]">
                <ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-1 p-0 text-fg">
                  {notices.map((n) => (
                    <li key={n.at + n.message}>{n.message}</li>
                  ))}
                </ul>
                <IconButton size="sm" label="Dismiss upgrade notes" onClick={dismiss} className="-my-1 -mr-1.5">
                  <X />
                </IconButton>
              </div>
            )}

            <main ref={mainRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-4 pb-6">
              {!ready || !loaded ? (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-2" />
                  ))}
                </div>
              ) : welcome ? (
                <Welcome />
              ) : (
                <View route={route} />
              )}
            </main>
          </CreateGateProvider>
        </PermitProvider>
      </TargetContext.Provider>
    </NavContext.Provider>
  )
}

function AccountButton() {
  const {account, loaded} = useAccount()
  const nav = useNav()
  if (!loaded) return <span className="block h-8 w-16" aria-hidden="true" />
  if (!account)
    return (
      <button
        type="button"
        onClick={() => nav.go({kind: 'signin'})}
        className="h-8 cursor-pointer rounded-lg px-2.5 text-[12.5px] font-medium text-muted transition-colors hover:bg-surface-3/70 hover:text-fg"
      >
        Sign in
      </button>
    )
  return (
    <button
      type="button"
      onClick={() => nav.go({kind: 'tab', tab: 'settings'})}
      title={`Signed in as ${account.email}`}
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-[12.5px] font-medium hover:bg-surface-3/70"
    >
      <Avatar name={account.name} size={24} />
      <span className="max-w-[96px] truncate max-[360px]:sr-only">{account.name}</span>
      <span className="sr-only">: account settings</span>
    </button>
  )
}

function View({route}: {route: Route}) {
  switch (route.kind) {
    case 'tab':
      if (route.tab === 'history') return <History />
      if (route.tab === 'settings') return <Settings />
      return <Library />
    case 'script':
      return <ScriptDetail key={route.id} id={route.id} />
    case 'edit':
      return <Editor key={route.draft.id ?? 'new'} draft={route.draft} />
    case 'create':
      return <CreateWizard />
    case 'signin':
      return <SignIn next={route.next} />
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
    case 'landcat':
      return <LandcatAccountView />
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
