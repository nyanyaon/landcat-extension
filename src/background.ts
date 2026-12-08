// Background worker (MV3 service worker on Chromium, event page on Firefox).
// Single owner of: script execution, entitlement state, run history, auto-run.

import {createAutoRunner} from './background/autorun'
import {createRunManager} from './background/run-manager'
import {isFirefoxBuild} from './lib/config'
import {recordDiagnostic} from './lib/diagnostics'
import {createEntitlementProvider} from './lib/entitlement'
import {cancelInTab, executeInTab} from './lib/executor'
import {markInterruptedRuns, upsertRun} from './lib/history'
import type {Message, TabMessage} from './lib/messages'
import {getSettings} from './lib/settings'
import {ensureMigrated, getAllScripts, getScript} from './lib/storage'
import {seedSamples} from './lib/samples'
import type {RunRecord} from './lib/types'

const firefox = isFirefoxBuild()
const provider = createEntitlementProvider()

const runs = createRunManager({
  provider,
  getScript,
  getSettings,
  async getTab(tabId) {
    try {
      const tab = await chrome.tabs.get(tabId)
      return tab && tab.id != null ? {id: tab.id, url: tab.url ?? tab.pendingUrl ?? ''} : null
    } catch {
      return null
    }
  },
  executeInTab,
  cancelInTab,
  saveRun: upsertRun,
  diagnostic: (event, data) => void recordDiagnostic(event, data)
})

// MV3 Chromium exposes `action`; MV2 Firefox exposes `browserAction`.
const actionApi = (chrome.action ?? (chrome as unknown as {browserAction?: typeof chrome.action}).browserAction) as typeof chrome.action | undefined

function reportAutoRun(tabId: number, record: RunRecord) {
  const failed = record.status !== 'success'
  try {
    void actionApi?.setBadgeText({tabId, text: failed ? '!' : ''})
    if (failed) void actionApi?.setBadgeBackgroundColor({tabId, color: '#d9534f'})
  } catch {
    /* badge is best-effort */
  }
  void (async () => {
    const settings = await getSettings()
    if (!settings.autoRunNotifications || !chrome.notifications) return
    const granted = await chrome.permissions.contains({permissions: ['notifications']}).catch(() => false)
    if (!granted) return
    chrome.notifications.create(`landcat-${record.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL(chrome.runtime.getManifest().icons?.['128'] ?? 'images/icons/icon-128.png'),
      title: `Auto-run ${record.status}: ${record.scriptName}`,
      message: record.error ? record.error.slice(0, 200) : `Finished on ${record.targetHost} in ${record.durationMs ?? 0} ms`
    })
  })()
}

const autoRunner = createAutoRunner({
  runs,
  getScripts: getAllScripts,
  getSettings,
  saveRun: upsertRun,
  report: reportAutoRun,
  async sendToTab(tabId, msg: TabMessage) {
    try {
      const res = await chrome.tabs.sendMessage(tabId, msg, {frameId: 0})
      return res === true
    } catch {
      return false
    }
  }
})

async function init() {
  await ensureMigrated()
  await seedSamples()
  await markInterruptedRuns()
}
chrome.runtime.onInstalled.addListener(() => void init())
chrome.runtime.onStartup?.addListener(() => void init())
void init()

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) return
  autoRunner.onTabComplete(tabId, tab.url).catch((err) => void recordDiagnostic('autorun.error', {reason: String(err)}))
})
chrome.tabs.onRemoved.addListener((tabId) => autoRunner.forgetTab(tabId))

function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false
  const base = chrome.runtime.getURL('')
  return !sender.tab || (typeof sender.url === 'string' && sender.url.startsWith(base))
}

function isOwnContentScript(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !!sender.tab && sender.tab.id != null && sender.frameId === 0 && !isExtensionPage(sender)
}

async function openSidebar(tabId?: number) {
  if (firefox) {
    // @ts-expect-error — Firefox-only API
    await browser.sidebarAction.open()
    return
  }
  if (chrome.sidePanel?.open && tabId != null) await chrome.sidePanel.open({tabId})
}

async function handle(message: Message, sender: chrome.runtime.MessageSender): Promise<unknown> {
  switch (message.type) {
    case 'run:start': {
      if (!isExtensionPage(sender)) throw new Error('run:start is only accepted from LandCat pages')
      const r = message.request
      return runs.start({
        runId: r.runId,
        trigger: r.trigger,
        tabId: r.tabId,
        expectedUrl: r.expectedUrl,
        scriptId: r.scriptId,
        draft: r.draft,
        dryRun: r.dryRun
      })
    }
    case 'page:run': {
      if (!isOwnContentScript(sender)) throw new Error('page:run is only accepted from the LandCat page panel')
      // Bound to the tab that sent the click; the content script cannot choose another tab.
      return runs.start({
        runId: message.runId,
        trigger: message.fromAutoRunPrompt ? 'auto' : 'page',
        tabId: sender.tab!.id!,
        expectedUrl: sender.url ?? sender.tab!.url,
        scriptId: message.scriptId,
        dryRun: message.dryRun
      })
    }
    case 'run:cancel':
      return {ok: await runs.cancel(message.runId)}
    case 'entitlement:status':
      return provider.getStatus()
    case 'entitlement:redeem':
      if (!isExtensionPage(sender)) throw new Error('Redeem is only accepted from LandCat pages')
      return provider.redeem(String(message.code ?? '').slice(0, 64))
    case 'openSidebar':
      await openSidebar(sender.tab?.id)
      return undefined
    default:
      return undefined
  }
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') return
  // openSidebar must call sidePanel.open synchronously to keep the user gesture.
  if (message.type === 'openSidebar') {
    void openSidebar(sender.tab?.id).catch(() => {})
    return
  }
  handle(message, sender).then(sendResponse, (err) => sendResponse({__error: err instanceof Error ? err.message : String(err)}))
  return true
})
