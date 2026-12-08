// Background worker (MV3 service worker on Chromium, event page on Firefox).
// Single owner of: script execution, entitlement state, run history, auto-run.

import {createAutoRunner} from './background/autorun'
import {
  beginFromWeb,
  beginManual,
  bridgeStatus,
  cancelPairing,
  confirmPairing,
  disconnect,
  getPublicPairing,
  initLandcat,
  landcatOrigins,
  onRunSaved,
  pollPairing,
  SYNC_ALARM,
  syncNow
} from './background/landcat'
import {createRunManager} from './background/run-manager'
import {isFirefoxBuild} from './lib/config'
import {bridgeReply, originOf, parseBridgeRequest, type BridgeRequest} from './lib/landcat/bridge'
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

// Every saved run also feeds the LandCat run-summary queue (managed scripts only).
async function saveRun(record: RunRecord, limit: number) {
  await upsertRun(record, limit)
  void onRunSaved(record).catch(() => undefined)
}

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
  saveRun,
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
  saveRun,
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
chrome.runtime.onStartup?.addListener(() => {
  void init()
  initLandcat('startup')
})
void init()
initLandcat('load')

chrome.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM) void syncNow('alarm')
})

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
    case 'landcat:pairing':
      void pollPairing()
      return getPublicPairing()
    case 'landcat:pair-manual':
    case 'landcat:confirm':
    case 'landcat:cancel':
    case 'landcat:sync':
    case 'landcat:disconnect':
      if (!isExtensionPage(sender)) throw new Error('LandCat account actions are only accepted from LandCat pages')
      if (message.type === 'landcat:pair-manual') await beginManual({code: String(message.code ?? ''), origin: String(message.origin ?? '')})
      else if (message.type === 'landcat:confirm') await confirmPairing()
      else if (message.type === 'landcat:cancel') await cancelPairing()
      else if (message.type === 'landcat:sync') await syncNow('manual')
      else await disconnect()
      return undefined
    default:
      return undefined
  }
}

// ── LandCat web bridge ──────────────────────────────────────────────────────
// Two doors, one handler: `onMessageExternal` (Chromium, externally_connectable)
// and the `content/landcat-bridge.ts` relay (Firefox and fallback). Both check
// the sender's real origin against the configured LandCat origins.

/** Start opening the panel synchronously, while any user gesture still counts. */
function tryOpenPanel(sender: chrome.runtime.MessageSender): Promise<boolean> {
  try {
    if (firefox) {
      // @ts-expect-error — Firefox-only API
      return Promise.resolve(browser.sidebarAction.open()).then(
        () => true,
        () => false
      )
    }
    const windowId = sender.tab?.windowId
    if (!chrome.sidePanel?.open || windowId == null) return Promise.resolve(false)
    return chrome.sidePanel.open({windowId}).then(
      () => true,
      () => false
    )
  } catch {
    return Promise.resolve(false)
  }
}

function handleBridge(req: BridgeRequest, sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) {
  // sidePanel.open must be called before any await to have a chance at the gesture.
  const opening = req.type === 'landcat.open' || req.type === 'landcat.pair.begin' ? tryOpenPanel(sender) : null
  const work = async (): Promise<Record<string, unknown>> => {
    switch (req.type) {
      case 'landcat.ping':
        return bridgeStatus()
      case 'landcat.pair.begin':
        await beginFromWeb({pairingId: req.pairingId, code: req.code, origin: req.origin})
        void opening
        return {ok: true}
      case 'landcat.open':
        return {ok: await opening!}
      case 'landcat.sync':
        void syncNow('web')
        return {ok: true}
    }
  }
  work().then(
    (reply) => sendResponse(bridgeReply(req.nonce, reply)),
    () => sendResponse(bridgeReply(req.nonce, {ok: false}))
  )
}

function senderOrigin(sender: chrome.runtime.MessageSender): string | null {
  return (sender as {origin?: string}).origin ?? originOf(sender.url) ?? originOf(sender.tab?.url)
}

chrome.runtime.onMessageExternal?.addListener((message: unknown, sender, sendResponse) => {
  // Web pages only (not other extensions), top frame, configured origin.
  if (sender.id && sender.id !== chrome.runtime.id) return
  if (sender.frameId != null && sender.frameId !== 0) return
  const req = parseBridgeRequest(message, senderOrigin(sender), landcatOrigins)
  if (!req) return
  handleBridge(req, sender, sendResponse)
  return true
})

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') return
  if ((message as {type: string}).type === 'landcat:bridge') {
    // Relayed by our own content script on a LandCat page, top frame only.
    if (!isOwnContentScript(sender)) return
    const req = parseBridgeRequest((message as unknown as {data: unknown}).data, senderOrigin(sender), landcatOrigins)
    if (!req) return
    handleBridge(req, sender, sendResponse)
    return true
  }
  // openSidebar must call sidePanel.open synchronously to keep the user gesture.
  if (message.type === 'openSidebar') {
    void openSidebar(sender.tab?.id).catch(() => {})
    return
  }
  handle(message, sender).then(sendResponse, (err) => sendResponse({__error: err instanceof Error ? err.message : String(err)}))
  return true
})
