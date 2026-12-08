import {expect, history, message, seedScript, tabIdFor, test} from './fixtures'

test('fresh install: onboarding, two sample scripts, no page injection', async ({panel, context, server}) => {
  await expect(panel.getByRole('heading', {name: 'Welcome to LandCat'})).toBeVisible()
  const scripts = await panel.evaluate(async () => (await chrome.storage.local.get('landcat_scripts')).landcat_scripts ?? [])
  expect(scripts.map((s: {name: string; source: {kind: string}}) => [s.name, s.source.kind])).toEqual([
    ['Page check (safe test)', 'sample'],
    ['Outline tables (change demo)', 'sample']
  ])
  // The samples sit on the Scripts page with their safety tags; there is no Templates tab.
  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await expect(panel.getByRole('button', {name: 'Run Page check (safe test)'})).toBeVisible()
  await expect(panel.getByRole('button', {name: 'Run Outline tables (change demo)'})).toBeVisible()
  await expect(panel.getByRole('tab', {name: 'Templates'})).toHaveCount(0)
  // No account is needed for the core utility: the header offers sign-in, nothing forces it.
  await expect(panel.getByRole('button', {name: 'Sign in', exact: true})).toBeVisible()

  // ATR/BPN page with no site-specific scripts (samples have no pattern): nothing is injected.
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

  const ok = await message<any>(panel, {
    type: 'run:start',
    request: {runId: 'r-ok', trigger: 'sidebar', tabId, expectedUrl: server.atr('/x'), draft: {name: 't', code: 'return document.title', urlPattern: ''}}
  })
  expect(ok).toMatchObject({status: 'success', result: 'Page /x', tabId})

  await target.goto(server.atr('/elsewhere'))
  const moved = await message<any>(panel, {
    type: 'run:start',
    request: {runId: 'r-moved', trigger: 'sidebar', tabId, expectedUrl: server.atr('/x'), draft: {name: 't', code: 'return 1', urlPattern: ''}}
  })
  expect(moved).toMatchObject({status: 'blocked', errorCode: 'TAB_CHANGED', charged: false})
})

test('restricted pages are blocked; missing host access is reported, not run', async ({panel, context, server}) => {
  const restricted = await context.newPage()
  await restricted.goto('chrome://version')
  const rTab = await tabIdFor(panel, 'chrome://version')
  const r = await message<any>(panel, {type: 'run:start', request: {runId: 'r1', trigger: 'sidebar', tabId: rTab, expectedUrl: 'chrome://version/', draft: {name: 't', code: 'return 1', urlPattern: ''}}})
  expect(r).toMatchObject({status: 'blocked', errorCode: 'RESTRICTED_PAGE'})

  const plain = await context.newPage()
  await plain.goto(server.local('/no-access'))
  const pTab = await tabIdFor(panel, server.local('/no-access'))
  const p = await message<any>(panel, {
    type: 'run:start',
    request: {runId: 'r2', trigger: 'sidebar', tabId: pTab, expectedUrl: server.local('/no-access'), draft: {name: 't', code: 'return 1', urlPattern: ''}}
  })
  expect(p, JSON.stringify(p)).toMatchObject({status: 'blocked'})
  expect(p.errorCode).toBe('PERMISSION_DENIED')
})

test('concurrent runs keep separate logs; timeouts are reported', async ({panel, context, server}) => {
  const target = await context.newPage()
  await target.goto(server.atr('/c'))
  const tabId = await tabIdFor(panel, server.atr('/c'))
  const code = (tag: string, ms: number) => `for (let i = 0; i < 3; i++) { LandCat.log('${tag}' + i); await LandCat.wait(${ms}) } return '${tag}'`
  const [a, b] = await Promise.all([
    message<any>(panel, {type: 'run:start', request: {runId: 'ra', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), draft: {name: 'a', code: code('a', 60), urlPattern: ''}}}),
    message<any>(panel, {type: 'run:start', request: {runId: 'rb', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), draft: {name: 'b', code: code('b', 20), urlPattern: ''}}})
  ])
  expect(a.logs.map((l: any) => l.message)).toEqual(['a0', 'a1', 'a2'])
  expect(b.logs.map((l: any) => l.message)).toEqual(['b0', 'b1', 'b2'])

  const t = await message<any>(panel, {
    type: 'run:start',
    request: {runId: 'rt', trigger: 'sidebar', tabId, expectedUrl: server.atr('/c'), draft: {name: 'slow', code: 'while (true) await LandCat.wait(50)', urlPattern: '', timeoutMs: 1000}}
  })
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

test('remote import requires review and labels the source', async ({panel, server}) => {
  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await panel.getByRole('button', {name: 'More library actions'}).click()
  await panel.getByRole('menuitem', {name: 'Import from a link'}).click()
  // A source without CORS: the user is offered an explicit access grant, nothing is fetched or saved.
  await panel.getByLabel('Script or list URL').fill(server.local('/nocors.json'))
  await panel.getByRole('button', {name: 'Fetch and review'}).click()
  await expect(panel.getByRole('button', {name: 'Allow and retry'})).toBeVisible()

  await panel.getByLabel('Script or list URL').fill(server.local('/scripts.json'))
  await panel.getByRole('button', {name: 'Fetch and review'}).click()
  await expect(panel.getByRole('heading', {name: 'Review 1 script'})).toBeVisible()
  await expect(panel.getByText('Local dev')).toBeVisible()
  await expect(panel.getByText('E2E Publisher')).toBeVisible()
  await expect(panel.locator('pre', {hasText: 'return document.title'})).toBeVisible()
  const mine = () => panel.evaluate(async () => ((await chrome.storage.local.get('landcat_scripts')).landcat_scripts ?? []).filter((s: {source: {kind: string}}) => s.source.kind !== 'sample'))
  expect(await mine()).toHaveLength(0)
  await panel.getByRole('button', {name: 'Install', exact: true}).click()
  await expect(panel.getByText(/Installed as “Remote reader”/)).toBeVisible()
  const [s] = await mine()
  expect(s.source).toMatchObject({kind: 'remote', trust: 'local-dev', publisher: 'E2E Publisher', version: '1.0.0'})
  expect(s.contentHash).toMatch(/^[0-9a-f]{64}$/)
})

test('creating a script needs an account; running does not', async ({panel}) => {
  await panel.getByRole('button', {name: 'Go to my scripts'}).click()
  await panel.getByRole('button', {name: 'Create script'}).first().click()
  await expect(panel.getByRole('heading', {name: 'Create your own automation'})).toBeVisible()
  await expect(panel.getByText('Running, importing and the sample scripts work without an account.')).toBeVisible()
  await panel.getByRole('button', {name: 'Sign in to create'}).click()
  await panel.getByLabel('Email').fill('clerk@example.org')
  await panel.getByRole('button', {name: 'Continue with email'}).click()
  await expect(panel.getByRole('heading', {name: 'Name your script'})).toBeVisible()
  const account = await panel.evaluate(async () => (await chrome.storage.local.get('landcat_account')).landcat_account)
  expect(account).toMatchObject({email: 'clerk@example.org', method: 'email'})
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
