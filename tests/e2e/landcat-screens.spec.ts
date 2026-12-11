// Visual capture of the LandCat link journey (pairing, sync health, assigned
// library, run permit) at the side-panel widths, light and dark. Storage is
// seeded directly; nothing talks to a LandCat server. Skipped unless
// LANDCAT_SHOTS is set.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type {Page} from '@playwright/test'
import {test, expect, seedScript} from './fixtures'

const OUT = process.env.LANDCAT_SHOTS
test.skip(!OUT, 'screenshots only on demand')

const ORIGIN = 'https://landcat.veeutech.app'
const LIB_URL = ORIGIN + '/api/extension/v1/library'
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

const CODE_A = 'return document.querySelectorAll("#listsuplaceholder tr").length'
const CODE_B_OLD = 'LandCat.log("v1")\nreturn 1'
const CODE_B_NEW = 'LandCat.log("v2")\nreturn 2'
const CODE_C = 'return document.title'
const CODE_D = 'await LandCat.mutate("validasi", () => 1)'

function link(sync: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    origin: ORIGIN,
    deviceId: 'dev-1',
    accountEmail: 'petugas@kantah.go.id',
    accessToken: 't',
    accessExpiresAt: Date.now() + 600_000,
    refreshToken: 'r',
    status: 'connected',
    serverShareRuns: true,
    pairedAt: Date.now() - 86_400_000,
    sync: {status: 'ok', errorCode: null, lastAttemptAt: Date.now() - 120_000, lastSuccessAt: Date.now() - 120_000, minVersion: null, outdatedVersion: null, ...sync},
    ...extra
  }
}

function snapshot(scripts: Array<{id: string; name: string; code: string; version: string; description?: string; urlPattern?: string}>) {
  return {
    origin: ORIGIN,
    fetchedAt: Date.now() - 120_000,
    publisher: 'Kantah Kota Bandung',
    revision: '',
    minVersion: null,
    rejected: [],
    scripts: scripts.map((s) => ({
      description: '',
      urlPattern: '*://dokumen.atrbpn.go.id/*',
      publisher: 'Kantah Kota Bandung',
      updatedAt: '2026-12-01T08:00:00Z',
      sha256: sha(s.code),
      ...s
    }))
  }
}

async function managed(p: Page, id: string, remoteId: string, name: string, code: string, version: string, description = '') {
  await seedScript(p, {
    id,
    name,
    description,
    code,
    contentHash: sha(code),
    urlPattern: '*://dokumen.atrbpn.go.id/*',
    source: {kind: 'remote', url: LIB_URL, remoteId, publisher: 'Kantah Kota Bandung', version, trust: 'paired'}
  })
}

async function setStore(p: Page, local: Record<string, unknown>, remove: string[] = []) {
  await p.evaluate(
    async ({local, remove}) => {
      if (remove.length) await chrome.storage.local.remove(remove)
      await chrome.storage.local.set(local)
    },
    {local, remove}
  )
}

async function setPairing(p: Page, pairing: Record<string, unknown> | null) {
  await p.evaluate(async (pairing) => {
    const area = (chrome.storage as unknown as {session: chrome.storage.StorageArea}).session
    if (pairing) await area.set({landcat_link_pairing: pairing})
    else await area.remove('landcat_link_pairing')
  }, pairing)
}

test('capture landcat journey', async ({panel, context, server}) => {
  test.setTimeout(240_000)
  const suffix = process.env.LANDCAT_SHOTS_SUFFIX ?? ''
  fs.mkdirSync(OUT!, {recursive: true})
  const bpn = await context.newPage()
  await bpn.goto(server.atr('/DokumenPengukuran/SuratUkur'))

  await setStore(panel, {landcat_settings: {onboardingCompleted: true, theme: 'light'}})
  await managed(panel, 'm1', '11', 'Hitung baris Surat Ukur', CODE_A, '3', 'Menghitung baris pada daftar Surat Ukur.')
  await managed(panel, 'm2', '12', 'Validasi Persil', CODE_B_OLD, '1', 'Memvalidasi data persil satu per satu.')
  await managed(panel, 'm3', '13', 'Ekspor Buku Tanah lama', CODE_C, '2')
  await managed(panel, 'm4', '15', 'Mutakhirkan status Persil', CODE_D, '4', 'Menandai persil yang sudah divalidasi.')
  await seedScript(panel, {id: 'old1', name: 'Tabel lama (impor)', code: 'return 1', urlPattern: '*://dokumen.atrbpn.go.id/*', source: {kind: 'local'}})

  let stash: unknown = null
  const scenes: Array<{name: string; prepare: () => Promise<void>; open: () => Promise<void>}> = [
    {
      name: 'a-not-connected-library',
      prepare: async () => {
        if (stash) await setStore(panel, {landcat_scripts: stash})
        await setPairing(panel, null)
        await setStore(panel, {}, ['landcat_link', 'landcat_link_library'])
      },
      open: async () => {}
    },
    {
      name: 'b-not-connected-account',
      prepare: async () => {},
      open: async () => {
        await panel.getByRole('tab', {name: 'Settings'}).click()
        await panel.getByRole('heading', {name: /Akun LandCat/}).first().scrollIntoViewIfNeeded()
      }
    },
    {
      name: 'c-pairing-confirm',
      prepare: async () => {
        await setPairing(panel, {origin: ORIGIN, code: 'K7Q4M9', pairingId: 'p1', via: 'web', phase: 'confirm', errorCode: null, startedAt: Date.now(), claimedAt: null})
      },
      open: async () => {}
    },
    {
      name: 'd-pairing-failed',
      prepare: async () => {
        await setPairing(panel, {origin: ORIGIN, code: 'K7Q4M9', pairingId: 'p1', via: 'manual', phase: 'failed', errorCode: 'PAIRING_NOT_FOUND', startedAt: Date.now(), claimedAt: null})
      },
      open: async () => {
        await panel.getByRole('button', {name: 'Lihat'}).click()
      }
    },
    {
      name: 'e-synced-library',
      prepare: async () => {
        await setPairing(panel, null)
        await setStore(panel, {
          landcat_link: link({}),
          landcat_link_library: snapshot([
            {id: '11', name: 'Hitung baris Surat Ukur', code: CODE_A, version: '3'},
            {id: '12', name: 'Validasi Persil', code: CODE_B_NEW, version: '2'},
            {id: '14', name: 'Mutakhirkan Data Elektronik', code: CODE_D, version: '1', description: 'Memutakhirkan status Data Elektronik.'},
            {id: '15', name: 'Mutakhirkan status Persil', code: CODE_D, version: '4'}
          ])
        })
      },
      open: async () => {}
    },
    {
      name: 'f-synced-account',
      prepare: async () => {},
      open: async () => {
        await panel.getByRole('tab', {name: 'Settings'}).click()
        await panel.getByRole('heading', {name: /Akun LandCat/}).first().scrollIntoViewIfNeeded()
      }
    },
    {
      name: 'g-update-detail',
      prepare: async () => {},
      open: async () => {
        await panel.getByRole('button', {name: 'Open Validasi Persil'}).click()
      }
    },
    {
      name: 'h-sync-failed-library',
      prepare: async () => {
        await setStore(panel, {landcat_link: link({status: 'failed', errorCode: 'NETWORK', lastAttemptAt: Date.now() - 60_000})})
      },
      open: async () => {}
    },
    {
      name: 'i-outdated-library',
      prepare: async () => {
        await setStore(panel, {landcat_link: link({status: 'outdated', errorCode: 'EXTENSION_OUTDATED', minVersion: '9.0.0', outdatedVersion: '3.4.2'})})
      },
      open: async () => {}
    },
    {
      name: 'k-permit-change',
      prepare: async () => {
        await setStore(panel, {
          landcat_link: link({}),
          landcat_link_library: snapshot([
            {id: '11', name: 'Hitung baris Surat Ukur', code: CODE_A, version: '3'},
            {id: '12', name: 'Validasi Persil', code: CODE_B_OLD, version: '1'},
            {id: '13', name: 'Ekspor Buku Tanah lama', code: CODE_C, version: '2'},
            {id: '15', name: 'Mutakhirkan status Persil', code: CODE_D, version: '4'}
          ])
        })
      },
      open: async () => {
        await panel.getByRole('button', {name: 'Run Mutakhirkan status Persil'}).click()
        await panel.getByRole('dialog').waitFor()
      }
    },
    {
      name: 'j-empty-assigned',
      prepare: async () => {
        stash = await panel.evaluate(async () => (await chrome.storage.local.get('landcat_scripts')).landcat_scripts)
        await setStore(panel, {landcat_link: link({}), landcat_link_library: snapshot([]), landcat_scripts: []})
      },
      open: async () => {}
    }
  ]

  for (const theme of ['light', 'dark'] as const) {
    for (const width of [320, 400, 480]) {
      await panel.setViewportSize({width, height: 760})
      for (const scene of scenes) {
        await scene.prepare()
        await panel.evaluate(async (theme) => {
          const r = await chrome.storage.local.get('landcat_settings')
          await chrome.storage.local.set({landcat_settings: {...r.landcat_settings, onboardingCompleted: true, theme}})
        }, theme)
        await panel.reload()
        await panel.getByRole('tab', {name: 'Scripts'}).waitFor().catch(() => undefined)
        await panel.waitForTimeout(250)
        await scene.open().catch((e) => console.warn(scene.name, String(e).split('\n')[0]))
        await panel.waitForTimeout(350)
        await panel.screenshot({path: `${OUT}/${theme}-${width}-${scene.name}${suffix}.png`})
        await panel.keyboard.press('Escape')
      }
    }
  }
  expect(true).toBe(true)
})
