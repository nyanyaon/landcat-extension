import {expect as baseExpect, test as base, chromium, type BrowserContext, type Page, type Worker} from '@playwright/test'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type {AddressInfo} from 'node:net'
import {fileURLToPath} from 'node:url'

const EXT_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/chrome')

/** Chromium that can load unpacked extensions. Override with LANDCAT_CHROMIUM. */
function chromiumPath(): string | undefined {
  if (process.env.LANDCAT_CHROMIUM) return process.env.LANDCAT_CHROMIUM
  const root = path.join(os.homedir(), '.cache/extension.js/browsers/chromium/chromium')
  if (fs.existsSync(root)) {
    for (const dir of fs.readdirSync(root)) {
      const p = path.join(root, dir, 'chrome-linux/chrome')
      if (fs.existsSync(p)) return p
    }
  }
  return undefined // Playwright's bundled Chromium (channel "chromium")
}

/** Fake ATR/BPN pages. Served on 127.0.0.1 and reached as http://dokumen.atrbpn.go.id via host mapping. */
function page(title: string, body: string) {
  return `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1>${body}
<script>window.hasReachedEndOfInfiniteScroll = true; window.inCallback = false;</script></body></html>`
}

const SU_ROWS = Array.from({length: 3}, (_, i) => `<tr data-du="du${i}" data-su="su${i}"><td></td><td></td><td></td><td>0${i + 10}/2024</td><td>Desa ${i}</td><td></td><td></td></tr>`).join('')

export function startServer(): Promise<{port: number; close: () => Promise<void>}> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === '/scripts.json' || url.pathname === '/nocors.json') {
      // Public catalogs are expected to allow cross-origin reads; /nocors.json does not.
      res.writeHead(200, {'content-type': 'application/json', ...(url.pathname === '/scripts.json' ? {'access-control-allow-origin': '*'} : {})})
      res.end(JSON.stringify({publisher: 'E2E Publisher', scripts: [{id: 'e1', name: 'Remote reader', urlPattern: '*://dokumen.atrbpn.go.id/*', code: 'return document.title', version: '1.0.0'}]}))
      return
    }
    res.writeHead(200, {'content-type': 'text/html'})
    if (url.pathname.startsWith('/DokumenPengukuran/SuratUkur')) res.end(page('Surat Ukur ' + (url.searchParams.get('n') ?? ''), `<table><tbody id="listsuplaceholder">${SU_ROWS}</tbody></table>`))
    else res.end(page('Page ' + url.pathname, '<p>plain</p>'))
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port
      resolve({port, close: () => new Promise((r) => server.close(() => r()))})
    })
  })
}

type Fixtures = {
  server: {port: number; atr: (p: string) => string; local: (p: string) => string}
  context: BrowserContext
  extensionId: string
  sw: Worker
  panel: Page
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  server: async ({}, use) => {
    const s = await startServer()
    await use({port: s.port, atr: (p) => `http://dokumen.atrbpn.go.id:${s.port}${p}`, local: (p) => `http://127.0.0.1:${s.port}${p}`})
    await s.close()
  },
  context: async ({server}, use) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'landcat-e2e-'))
    const context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: chromiumPath(),
      channel: chromiumPath() ? undefined : 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXT_PATH}`,
        `--load-extension=${EXT_PATH}`,
        `--host-resolver-rules=MAP dokumen.atrbpn.go.id 127.0.0.1`,
        ...(process.env.CI ? ['--no-sandbox'] : [])
      ]
    })
    void server
    await use(context)
    await context.close()
    fs.rmSync(userDataDir, {recursive: true, force: true})
  },
  sw: async ({context}, use) => {
    let [sw] = context.serviceWorkers()
    if (!sw) sw = await context.waitForEvent('serviceworker')
    await use(sw)
  },
  extensionId: async ({sw}, use) => {
    await use(new URL(sw.url()).host)
  },
  /** The side panel UI opened as a regular tab (same extension origin). */
  panel: async ({context, extensionId}, use) => {
    const p = await context.newPage()
    await p.goto(`chrome-extension://${extensionId}/sidebar/index.html`)
    // Let the first-install migration finish so tests that write storage don't race it.
    await baseExpect.poll(() => p.evaluate(async () => (await chrome.storage.local.get('landcat_schema_version')).landcat_schema_version)).toBe(2)
    await use(p)
  }
})


/** Evaluate in an extension page: send a runtime message and return the response. */
export function message<T>(p: Page, msg: unknown): Promise<T> {
  return p.evaluate((m) => chrome.runtime.sendMessage(m), msg) as Promise<T>
}

export async function tabIdFor(p: Page, urlPrefix: string): Promise<number> {
  return p.evaluate(async (prefix) => {
    const tabs = await chrome.tabs.query({})
    const t = tabs.find((x) => (x.url ?? '').startsWith(prefix))
    if (!t?.id) throw new Error('tab not found: ' + prefix)
    return t.id
  }, urlPrefix)
}

/**
 * Put a script straight into storage (bypassing UI) for focused tests. Defaults to a
 * script installed from the paired LandCat library, the only source since 3.5.0.
 */
export async function seedScript(p: Page, script: Record<string, unknown>) {
  await p.evaluate(async (s) => {
    const r = await chrome.storage.local.get('landcat_scripts')
    const list = Array.isArray(r.landcat_scripts) ? r.landcat_scripts : []
    list.push({
      description: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 1,
      contentHash: '',
      enabled: true,
      favorite: false,
      tags: [],
      timeoutMs: 0,
      source: {kind: 'remote', url: 'http://localhost:3000/api/extension/v1/library', remoteId: String(s.id), version: '1', trust: 'paired'},
      installedAt: Date.now(),
      autoRun: {enabled: false, debounceMs: 60000, requireConfirm: true, dryRun: false},
      ...s
    })
    await chrome.storage.local.set({landcat_scripts: list, landcat_schema_version: 2})
  }, script)
}

export async function history(p: Page): Promise<Array<Record<string, any>>> {
  return p.evaluate(async () => (await chrome.storage.local.get('landcat_run_history')).landcat_run_history ?? [])
}

export const expect = baseExpect
