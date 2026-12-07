// Content script — declared only for *.atrbpn.go.id (see manifest.json).
//
// It injects nothing until there is something to show: at least one enabled
// script matching this page (and the panel is enabled in Settings), or an
// auto-run waiting for confirmation. The host element is removed again when
// that stops being true.

import React from 'react'
import {createRoot, type Root} from 'react-dom/client'
import type {TabMessage} from '../lib/messages'
import {getSettings, SETTINGS_KEY} from '../lib/settings'
import {getAllScripts, SCRIPTS_KEY} from '../lib/storage'
import {matchesUrlPattern} from '../lib/url-match'
import type {Script} from '../lib/types'
import ContentApp, {type PendingPrompt} from './ContentApp'

async function fetchCSS(): Promise<string> {
  const response = await fetch(new URL('./styles.css', import.meta.url))
  const text = await response.text()
  if (!response.ok) throw new Error(text)
  return text
}

type State = {scripts: Script[]; pending: PendingPrompt[]; panelEnabled: boolean}

export default function initial() {
  const state: State = {scripts: [], pending: [], panelEnabled: true}
  let host: HTMLElement | null = null
  let root: Root | null = null

  const dismiss = (scriptId: string) => {
    state.pending = state.pending.filter((p) => p.scriptId !== scriptId)
    render()
  }

  function render() {
    const show = state.panelEnabled && (state.scripts.length > 0 || state.pending.length > 0)
    if (!show) {
      root?.unmount()
      host?.remove()
      root = null
      host = null
      return
    }
    if (!host) {
      host = document.createElement('div')
      host.setAttribute('data-extension-root', 'true')
      host.setAttribute('data-landcat-panel', 'true')
      document.body.appendChild(host)
      const shadow = host.attachShadow({mode: 'open'})
      const style = document.createElement('style')
      shadow.appendChild(style)
      fetchCSS()
        .then((css) => (style.textContent = css))
        .catch((err) => console.error('[LandCat] failed to load styles:', err))
      const mount = document.createElement('div')
      shadow.appendChild(mount)
      root = createRoot(mount)
    }
    root!.render(<ContentApp scripts={state.scripts} pending={state.pending} onDismissPrompt={dismiss} />)
  }

  async function refresh() {
    const [all, settings] = await Promise.all([getAllScripts(), getSettings()])
    const url = location.href
    state.panelEnabled = settings.pageButtonEnabled
    state.scripts = all.filter((s) => s.enabled && s.urlPattern && matchesUrlPattern(s.urlPattern, url))
    render()
  }

  const onStorage = (changes: {[k: string]: chrome.storage.StorageChange}, area: string) => {
    if (area === 'local' && (SCRIPTS_KEY in changes || SETTINGS_KEY in changes)) void refresh()
  }

  const onMessage = (msg: TabMessage, _sender: chrome.runtime.MessageSender, sendResponse: (r: boolean) => void) => {
    if (!msg || msg.type !== 'autorun:pending') return
    if (!state.panelEnabled) {
      sendResponse(false)
      return
    }
    if (!state.pending.some((p) => p.scriptId === msg.scriptId)) {
      state.pending = [...state.pending, {scriptId: msg.scriptId, scriptName: msg.scriptName, dryRun: msg.dryRun}]
    }
    render()
    sendResponse(true)
  }

  chrome.storage.onChanged.addListener(onStorage)
  chrome.runtime.onMessage.addListener(onMessage)
  void refresh()

  return () => {
    chrome.storage.onChanged.removeListener(onStorage)
    chrome.runtime.onMessage.removeListener(onMessage)
    root?.unmount()
    host?.remove()
  }
}
