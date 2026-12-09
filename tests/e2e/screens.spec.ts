// Visual capture for manual review; skipped unless LANDCAT_SHOTS is set.
import {test, expect, seedScript, message, tabIdFor} from './fixtures'
const OUT = process.env.LANDCAT_SHOTS
test.skip(!OUT, 'screenshots only on demand')

test('capture', async ({panel, context, server}) => {
  const shot = async (name: string) => {
    await panel.waitForTimeout(350)
    await panel.screenshot({path: `${OUT}/${name}.png`})
  }
  await panel.setViewportSize({width: 400, height: 820})
  const bpn = await context.newPage()
  await bpn.goto(server.atr('/DokumenPengukuran/SuratUkur'))
  await panel.reload()
  await panel.waitForTimeout(300)
  await shot('01-welcome')

  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await shot('02-library-empty')

  await seedScript(panel, {
    id: 'a1',
    name: 'Auto title',
    description: 'Reads the page title when a Surat Ukur page opens.',
    favorite: true,
    urlPattern: '*://dokumen.atrbpn.go.id/*',
    code: 'return document.title',
    autoRun: {enabled: true, debounceMs: 60000, requireConfirm: true, dryRun: false}
  })
  const tabId = await tabIdFor(panel, server.atr('/DokumenPengukuran/SuratUkur'))
  await seedScript(panel, {id: 'broken', name: 'Broken', urlPattern: '', code: 'LandCat.log("start"); throw new Error("Row 3 has no persil id")'})
  await seedScript(panel, {id: 'mut', name: 'Outline tables', urlPattern: '', code: "await LandCat.mutate('outline', () => 1); return 1"})
  await seedScript(panel, {id: 'old', name: 'Old local script', urlPattern: '', code: 'return 1', source: {kind: 'local'}})
  await message(panel, {type: 'run:start', request: {runId: 'x1', trigger: 'sidebar', tabId, expectedUrl: server.atr('/DokumenPengukuran/SuratUkur'), scriptId: 'broken'}})
  await message(panel, {type: 'run:start', request: {runId: 'x2', trigger: 'sidebar', tabId, expectedUrl: server.atr('/DokumenPengukuran/SuratUkur'), scriptId: 'a1'}})
  await message(panel, {type: 'run:start', request: {runId: 'x3', trigger: 'sidebar', tabId, expectedUrl: server.atr('/DokumenPengukuran/SuratUkur'), scriptId: 'a1', dryRun: true}})
  await panel.getByRole('tab', {name: 'Scripts'}).click()
  await panel.waitForTimeout(300)
  await shot('05-library')

  await panel.getByRole('button', {name: 'Open Outline tables'}).click()
  await shot('06-detail')
  await panel.getByRole('button', {name: 'More script actions'}).click()
  await panel.getByRole('menuitem', {name: 'Run options'}).click()
  await shot('06b-run-options')
  await panel.getByRole('button', {name: 'Back'}).first().click()
  await panel.getByRole('button', {name: 'Run Outline tables'}).click()
  await panel.waitForTimeout(500)
  await shot('07-permit')
  await panel.getByLabel(/I understand/).check()
  await shot('07b-permit-armed')
  await panel.keyboard.press('Escape')

  await panel.getByRole('tab', {name: 'History'}).click()
  await panel.waitForTimeout(200)
  await shot('08-history')
  await panel.getByText('Broken').first().click()
  await shot('09-run-failed')
  await panel.getByRole('tab', {name: 'History'}).click()
  await panel.getByText('Auto title').first().click()
  await shot('10-run-success')

  await panel.getByRole('tab', {name: 'Settings'}).click()
  await shot('11-settings')

  await panel.evaluate(async () => {
    const r = await chrome.storage.local.get('landcat_settings')
    await chrome.storage.local.set({landcat_settings: {...r.landcat_settings, theme: 'dark'}})
  })
  await panel.reload()
  await panel.getByRole('tab', {name: 'Scripts'}).click()
  await panel.waitForTimeout(300)
  await shot('18-dark-library')
  await panel.getByRole('button', {name: 'Run Outline tables'}).click()
  await panel.waitForTimeout(500)
  await shot('19-dark-permit')
  await panel.keyboard.press('Escape')

  await panel.setViewportSize({width: 320, height: 720})
  await shot('20-dark-narrow')

  const popup = await context.newPage()
  await popup.setViewportSize({width: 360, height: 520})
  await popup.goto(panel.url().replace('sidebar/index.html', 'action/index.html'))
  await popup.screenshot({path: `${OUT}/21-popup.png`})
  expect(true).toBe(true)
})
