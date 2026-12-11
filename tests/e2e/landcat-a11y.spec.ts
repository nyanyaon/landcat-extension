// Keyboard and accessible-name checks for the LandCat link surfaces and the run permit.
import crypto from 'node:crypto'
import {test, expect, seedScript} from './fixtures'

const ORIGIN = 'https://landcat.veeutech.app'
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const CHANGE = 'await LandCat.mutate("validasi", () => 1)'

test('link health is reachable by keyboard and named in words; the permit traps and returns focus', async ({panel, context, server}) => {
  const bpn = await context.newPage()
  await bpn.goto(server.atr('/DokumenPengukuran/SuratUkur'))
  await seedScript(panel, {
    id: 'm1',
    name: 'Mutakhirkan status Persil',
    code: CHANGE,
    contentHash: sha(CHANGE),
    urlPattern: '*://dokumen.atrbpn.go.id/*',
    source: {kind: 'remote', url: ORIGIN + '/api/extension/v1/library', remoteId: '1', version: '1', publisher: 'Admin LandCat', trust: 'paired'}
  })
  await panel.evaluate(async (origin) => {
    const r = await chrome.storage.local.get('landcat_settings')
    await chrome.storage.local.set({
      landcat_settings: {...r.landcat_settings, onboardingCompleted: true},
      landcat_link: {
        origin,
        deviceId: 'd',
        accountEmail: 'a@b.id',
        accessToken: 't',
        accessExpiresAt: Date.now() + 600_000,
        refreshToken: 'r',
        status: 'connected',
        serverShareRuns: true,
        pairedAt: 1,
        sync: {status: 'failed', errorCode: 'NETWORK', lastAttemptAt: Date.now(), lastSuccessAt: 1, minVersion: null, outdatedVersion: null}
      }
    })
  }, ORIGIN)
  await panel.reload()

  // Header chip: first stop, status in words.
  await panel.keyboard.press('Tab')
  const chip = panel.getByRole('button', {name: /^Akun LandCat:/})
  await expect(chip).toBeFocused()
  await expect(chip).toHaveAccessibleName(/Akun LandCat: Sinkron gagal/)

  // The one next action for a failed sync, and the truth about installed scripts.
  await expect(panel.getByRole('button', {name: 'Coba sinkronkan lagi'})).toBeVisible()
  await expect(panel.getByText('Skrip yang sudah terpasang tetap bisa dijalankan.')).toBeVisible()

  // The target band reads the full state, not the narrow abbreviation.
  await panel.setViewportSize({width: 320, height: 700})
  await expect(panel.getByRole('status').filter({hasText: 'Acting on'})).toContainText('Access granted')

  // Permit: Cancel focused first, Run and change data disarmed, Escape closes and focus returns to Run.
  const run = panel.getByRole('button', {name: 'Run Mutakhirkan status Persil'})
  await run.focus()
  await panel.keyboard.press('Enter')
  const dialog = panel.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', {name: 'Cancel'})).toBeFocused()
  await expect(dialog.getByRole('button', {name: 'Run and change data'})).toBeDisabled()
  const box = await dialog.getByRole('button', {name: 'Run and change data'}).boundingBox()
  expect(box && box.y + box.height).toBeLessThanOrEqual(700)
  await panel.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(run).toBeFocused()

  // Chip opens Akun LandCat with the same state and a retry.
  await chip.click()
  await expect(panel.getByRole('heading', {name: 'Akun LandCat'})).toBeVisible()
  await expect(panel.getByRole('button', {name: 'Coba sinkronkan lagi'})).toBeVisible()
  await expect(panel.getByText('Kode galat: NETWORK')).toBeHidden()
})
