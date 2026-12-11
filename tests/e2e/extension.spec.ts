import {expect, history, message, seedScript, tabIdFor, test} from './fixtures'

test('fresh install: onboarding points to pairing, empty library, no page injection', async ({panel, context, server}) => {
  await expect(panel.getByRole('heading', {name: 'Welcome to LandCat'})).toBeVisible()
  await expect(panel.getByRole('button', {name: 'Hubungkan akun LandCat'})).toBeVisible()
  // Nothing is seeded: scripts only come from the paired LandCat account.
  const scripts = await panel.evaluate(async () => (await chrome.storage.local.get('landcat_scripts')).landcat_scripts ?? [])
  expect(scripts).toEqual([])
  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await expect(panel.getByText('No scripts yet')).toBeVisible()
  await expect(panel.getByRole('button', {name: 'Hubungkan akun LandCat'})).toBeVisible()

  // ATR/BPN page with no scripts: nothing is injected.
  const bpn = await context.newPage()
  await bpn.goto(server.atr('/DokumenPengukuran/SuratUkur'))
  await bpn.waitForTimeout(800)
  expect(await bpn.locator('[data-landcat-panel]').count()).toBe(0)

  // Other sites never get the content script.
  const other = await context.newPage()
  await other.goto(server.local('/anything'))
  await other.waitForTimeout(500)
  expect(await other.locator('[data-landcat-panel]').count()).toBe(0)
})

test('run from page panel, bound to that tab, history recorded', async ({panel, context, server}) => {
  await seedScript(panel, {id: 'su', name: 'Count Surat Ukur rows', urlPattern: '*://dokumen.atrbpn.go.id/DokumenPengukuran/SuratUkur*', code: "return {rows: document.querySelectorAll('#listsuplaceholder > tr').length}"})

  const page1 = await context.newPage()
  await page1.goto(server.atr('/DokumenPengukuran/SuratUkur?n=one'))
  const page2 = await context.newPage()
  await page2.goto(server.atr('/DokumenPengukuran/SuratUkur?n=two'))
  await page2.bringToFront()

  const runBtn = page1.locator('[data-landcat-panel]').getByRole('button', {name: 'Run Count Surat Ukur rows', exact: true})
  await page1.locator('[data-landcat-panel]').getByRole('button', {name: 'Show LandCat panel'}).click()
  await runBtn.click()
  await expect(page1.locator('[data-landcat-panel]').getByText('Done')).toBeVisible({timeout: 15_000})

  const [rec] = await history(panel)
  const tab1 = await tabIdFor(panel, server.atr('/DokumenPengukuran/SuratUkur?n=one'))
  expect(rec).toMatchObject({status: 'success', trigger: 'page', tabId: tab1, result: {rows: 3}, charged: false})
  expect(rec.targetUrl).toBe(server.atr('/DokumenPengukuran/SuratUkur'))
})

test('run:start targets the requested tab and refuses after navigation', async ({panel, context, server}) => {
  const target = await context.newPage()
  await target.goto(server.atr('/x'))
  const tabId = await tabIdFor(panel, server.atr('/x'))
  await panel.bringToFront() // the "active" tab is now the panel, not the target

  await seedScript(panel, {id: 'title', name: 't', urlPattern: '', code: 'return document.title'})
  const ok = await message<any>(panel, {type: 'run:start', request: {runId: 'r-ok', trigger: 'sidebar', tabId, expectedUrl: server.atr('/x'), scriptId: 'title'}})
  expect(ok).toMatchObject({status: 'success', result: 'Page /x', tabId})

  await target.goto(server.atr('/elsewhere'))
  const moved = await message<any>(panel, {type: 'run:start', request: {runId: 'r-moved', trigger: 'sidebar', tabId, expectedUrl: server.atr('/x'), scriptId: 'title'}})
  expect(moved).toMatchObject({status: 'blocked', errorCode: 'TAB_CHANGED', charged: false})
})

test('restricted pages are blocked; missing host access is reported, not run', async ({panel, context, server}) => {
  await seedScript(panel, {id: 'one', name: 't', urlPattern: '', code: 'return 1'})
  const restricted = await context.newPage()
  await restricted.goto('chrome://version')
  const rTab = await tabIdFor(panel, 'chrome://version')
  const r = await message<any>(panel, {type: 'run:start', request: {runId: 'r1', trigger: 'sidebar', tabId: rTab, expectedUrl: 'chrome://version/', scriptId: 'one'}})
  expect(r).toMatchObject({status: 'blocked', errorCode: 'RESTRICTED_PAGE'})

  const plain = await context.newPage()
  await plain.goto(server.local('/no-access'))
  const pTab = await tabIdFor(panel, server.local('/no-access'))
  const p = await message<any>(panel, {
    type: 'run:start',
    request: {runId: 'r2', trigger: 'sidebar', tabId: pTab, expectedUrl: server.local('/no-access'), scriptId: 'one'}
  })
  expect(p, JSON.stringify(p)).toMatchObject({status: 'blocked'})
  expect(p.errorCode).toBe('PERMISSION_DENIED')
})

test('concurrent runs keep separate logs; timeouts are reported', async ({panel, context, server}) => {
  const target = await context.newPage()
  await target.goto(server.atr('/c'))
  const tabId = await tabIdFor(panel, server.atr('/c'))
  const code = (tag: string, ms: number) => `for (let i = 0; i < 3; i++) { LandCat.log('${tag}' + i); await LandCat.wait(${ms}) } return '${tag}'`
  await seedScript(panel, {id: 'a', name: 'a', urlPattern: '', code: code('a', 60)})
  await seedScript(panel, {id: 'b', name: 'b', urlPattern: '', code: code('b', 20)})
  await seedScript(panel, {id: 'slow', name: 'slow', urlPattern: '', code: 'while (true) await LandCat.wait(50)', timeoutMs: 1000})
  const [a, b] = await Promise.all([
    message<any>(panel, {type: 'run:start', request: {runId: 'ra', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), scriptId: 'a'}}),
    message<any>(panel, {type: 'run:start', request: {runId: 'rb', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), scriptId: 'b'}})
  ])
  expect(a.logs.map((l: any) => l.message)).toEqual(['a0', 'a1', 'a2'])
  expect(b.logs.map((l: any) => l.message)).toEqual(['b0', 'b1', 'b2'])

  const t = await message<any>(panel, {type: 'run:start', request: {runId: 'rt', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), scriptId: 'slow'}})
  expect(t).toMatchObject({status: 'timeout', errorCode: 'TIMEOUT', charged: false})
})

test('auto-run: off by default, runs when opted in, asks in the page when confirmation is required', async ({panel, context, server}) => {
  await seedScript(panel, {id: 'auto-off', name: 'Not opted in', urlPattern: '*://dokumen.atrbpn.go.id/*', code: 'return 1'})
  await seedScript(panel, {
    id: 'auto-on',
    name: 'Auto title',
    urlPattern: '*://dokumen.atrbpn.go.id/auto*',
    code: 'return document.title',
    autoRun: {enabled: true, debounceMs: 60000, requireConfirm: false, dryRun: true}
  })
  await seedScript(panel, {
    id: 'auto-ask',
    name: 'Ask first',
    urlPattern: '*://dokumen.atrbpn.go.id/ask*',
    code: 'return 2',
    autoRun: {enabled: true, debounceMs: 60000, requireConfirm: true, dryRun: false}
  })

  const p = await context.newPage()
  await p.goto(server.atr('/auto'))
  await expect.poll(async () => (await history(panel)).find((r) => r.scriptId === 'auto-on')?.status, {timeout: 15_000}).toBe('success')
  const recs = await history(panel)
  expect(recs.find((r) => r.scriptId === 'auto-on')).toMatchObject({trigger: 'auto', dryRun: true, result: 'Page /auto'})
  expect(recs.some((r) => r.scriptId === 'auto-off')).toBe(false)

  const q = await context.newPage()
  await q.goto(server.atr('/ask'))
  const prompt = q.locator('[data-landcat-panel]').getByText('on this page?')
  await expect(prompt).toBeVisible({timeout: 15_000})
  expect((await history(panel)).some((r) => r.scriptId === 'auto-ask')).toBe(false)
  await q.locator('[data-landcat-panel]').getByRole('button', {name: 'Run', exact: true}).first().click()
  await expect.poll(async () => (await history(panel)).find((r) => r.scriptId === 'auto-ask')?.status, {timeout: 15_000}).toBe('success')
})

test('no local install path: no create, import or samples, and code sent with a run is ignored', async ({panel, context, server}) => {
  await seedScript(panel, {id: 'legacy', name: 'Old local script', urlPattern: '', code: 'return 1', source: {kind: 'local'}})
  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await expect(panel.getByRole('button', {name: 'Create script'})).toHaveCount(0)
  await panel.getByRole('button', {name: 'More library actions'}).click()
  await expect(panel.getByRole('menuitem', {name: /Import/})).toHaveCount(0)
  await expect(panel.getByRole('menuitem', {name: 'Export all scripts'})).toBeVisible()
  await panel.keyboard.press('Escape')

  // A script from before 3.5.0 keeps running, labelled as not from LandCat, with no way to edit its code.
  await expect(panel.getByText('Lama · bukan dari LandCat')).toBeVisible()
  await panel.getByRole('button', {name: 'Open Old local script'}).click()
  await panel.getByRole('button', {name: 'More script actions'}).click()
  await expect(panel.getByRole('menuitem', {name: /Edit|Duplicate/})).toHaveCount(0)
  await expect(panel.getByRole('menuitem', {name: 'Run options'})).toBeVisible()
  await panel.keyboard.press('Escape')

  await panel.getByRole('tab', {name: 'Settings'}).click()
  await expect(panel.getByRole('button', {name: /Import from/})).toHaveCount(0)
  await expect(panel.getByText('Trusted origins')).toHaveCount(0)

  // The background runs only installed scripts.
  const target = await context.newPage()
  await target.goto(server.atr('/x'))
  const tabId = await tabIdFor(panel, server.atr('/x'))
  const r = await message<any>(panel, {type: 'run:start', request: {runId: 'r-draft', trigger: 'sidebar', tabId, expectedUrl: server.atr('/x'), draft: {name: 'x', code: 'return 1', urlPattern: ''}}})
  expect(r).toMatchObject({errorCode: 'INVALID_INPUT'})
})

test('a script that changes data needs an explicit acknowledgement before it runs', async ({panel, context, server}) => {
  await seedScript(panel, {id: 'mut', name: 'Validate all', urlPattern: '*://dokumen.atrbpn.go.id/*', code: "await LandCat.mutate('x', () => 1); return 1"})
  await panel.evaluate(async () => {
    const r = await chrome.storage.local.get('landcat_settings')
    await chrome.storage.local.set({landcat_settings: {...(r.landcat_settings ?? {}), onboardingCompleted: true}})
  })
  const bpn = await context.newPage()
  await bpn.goto(server.atr('/DokumenPengukuran/SuratUkur'))
  await panel.reload()
  await panel.getByRole('button', {name: 'Run Validate all'}).click()
  const runBtn = panel.getByRole('button', {name: 'Run and change data'})
  await expect(runBtn).toBeDisabled()
  await panel.getByLabel(/I understand this will change records/).check()
  await expect(runBtn).toBeEnabled()
  await panel.keyboard.press('Escape')
  expect(await history(panel)).toHaveLength(0)
})
