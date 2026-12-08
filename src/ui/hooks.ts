import {useCallback, useEffect, useMemo, useState} from 'react'
import type {EntitlementStatus} from '../lib/entitlement/types'
import {getHistory, HISTORY_KEY} from '../lib/history'
import {send, type PairingBroadcast, type PublicPairing} from '../lib/messages'
import {LINK_KEY, LINK_LIBRARY_KEY, readLibrary, readLink, type LibrarySnapshot, type LinkState} from '../lib/landcat/store'
import {diffLibrary, type LibraryDiff} from '../lib/landcat/sync'
import {getSettings, SETTINGS_KEY, DEFAULT_SETTINGS} from '../lib/settings'
import {getAllScripts, SCRIPTS_KEY} from '../lib/storage'
import {hostnameOf, isRestrictedUrl, originPermissionPattern} from '../lib/url-match'
import type {RunRecord, Script, Settings, ThemePreference} from '../lib/types'
import {ACCOUNT_KEY, auth, type Account} from '../lib/auth'

/** Load a value and reload whenever one of `keys` changes in chrome.storage.local. */
export function useStored<T>(keys: string[] | 'any', load: () => Promise<T>, initial: T): {value: T; loaded: boolean; reload: () => void} {
  const [value, setValue] = useState<T>(initial)
  const [loaded, setLoaded] = useState(false)
  const reload = useCallback(() => {
    load()
      .then((v) => {
        setValue(v)
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    reload()
    const onChange = (changes: {[k: string]: chrome.storage.StorageChange}, area: string) => {
      if (area !== 'local') return
      if (keys === 'any' || keys.some((k) => k in changes)) reload()
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => chrome.storage.onChanged.removeListener(onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return {value, loaded, reload}
}

export function useScripts() {
  return useStored<Script[]>([SCRIPTS_KEY], getAllScripts, [])
}

export function useHistory() {
  return useStored<RunRecord[]>([HISTORY_KEY], getHistory, [])
}

export function useSettings(): {settings: Settings; loaded: boolean} {
  const {value, loaded} = useStored<Settings>([SETTINGS_KEY], getSettings, DEFAULT_SETTINGS)
  return {settings: value, loaded}
}

export function useEntitlement(): EntitlementStatus | null {
  const {value} = useStored<EntitlementStatus | null>('any', () => send({type: 'entitlement:status'}), null)
  return value
}

export type TargetTab = {
  tabId: number
  url: string
  host: string
  restricted: boolean
  /** Host permission already granted (activeTab grants are not visible here). */
  hasAccess: boolean
}

async function readTarget(): Promise<TargetTab | null> {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
  if (!tab || tab.id == null) return null
  const url = tab.url ?? tab.pendingUrl ?? ''
  const pattern = originPermissionPattern(url)
  let hasAccess = false
  if (pattern) {
    try {
      hasAccess = await chrome.permissions.contains({origins: [pattern]})
    } catch {
      hasAccess = false
    }
  }
  return {tabId: tab.id, url, host: hostnameOf(url), restricted: isRestrictedUrl(url), hasAccess}
}

/**
 * The tab a run would target: the active tab of the window this page lives in.
 * Tracked continuously so the UI always shows the destination before a click,
 * and so the click handler has it synchronously (needed for permission prompts).
 */
export function useTargetTab(): TargetTab | null {
  const [target, setTarget] = useState<TargetTab | null>(null)
  useEffect(() => {
    let alive = true
    const refresh = () =>
      void readTarget().then((t) => {
        if (alive) setTarget(t)
      })
    refresh()
    const onUpdated = (_id: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.url || info.status === 'complete') refresh()
    }
    chrome.tabs.onActivated.addListener(refresh)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.windows?.onFocusChanged?.addListener(refresh)
    const permEvents = [chrome.permissions.onAdded, chrome.permissions.onRemoved].filter(Boolean) as unknown as Array<chrome.events.Event<() => void>>
    permEvents.forEach((e) => e.addListener(refresh))
    return () => {
      alive = false
      chrome.tabs.onActivated.removeListener(refresh)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.windows?.onFocusChanged?.removeListener(refresh)
      permEvents.forEach((e) => e.removeListener(refresh))
    }
  }, [])
  return target
}

export function useAccount(): {account: Account | null; loaded: boolean} {
  const {value, loaded} = useStored<Account | null>([ACCOUNT_KEY], () => auth.getAccount(), null)
  return {account: value, loaded}
}

/** Mirror the theme preference onto <html data-theme>, which theme.css reads. */
export function useApplyTheme(theme: ThemePreference) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
}

// ── LandCat account link ────────────────────────────────────────────────────

export function useLink() {
  return useStored<LinkState | null>([LINK_KEY], readLink, null)
}

export function useLibrarySnapshot() {
  return useStored<LibrarySnapshot | null>([LINK_LIBRARY_KEY], readLibrary, null)
}

/** Offers and withdrawn scripts from the paired account, against the installed library. */
export function useLibraryDiff(): {link: LinkState | null; snapshot: LibrarySnapshot | null; diff: LibraryDiff | null} {
  const {value: link} = useLink()
  const {value: snapshot} = useLibrarySnapshot()
  const {value: scripts} = useScripts()
  const diff = useMemo(
    () => (link && snapshot && snapshot.origin === link.origin ? diffLibrary(snapshot, scripts) : null),
    [link, snapshot, scripts]
  )
  return {link, snapshot, diff}
}

/** The pairing in progress, as the background reports it (never includes the verifier). */
export function usePairing(): PublicPairing | null {
  const [pairing, setPairing] = useState<PublicPairing | null>(null)
  useEffect(() => {
    let alive = true
    send({type: 'landcat:pairing'})
      .then((p) => {
        if (alive) setPairing(p)
      })
      .catch(() => undefined)
    const onMessage = (msg: PairingBroadcast) => {
      if (msg && msg.type === 'landcat:pairing-changed') setPairing(msg.pairing)
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => {
      alive = false
      chrome.runtime.onMessage.removeListener(onMessage)
    }
  }, [])
  return pairing
}
