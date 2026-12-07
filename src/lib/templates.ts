// Curated starter templates.
//
// Policy:
//   - Templates are never installed silently. The first-run screen and the
//     Templates view let the user pick which to install.
//   - Each template has a stable `id` and an integer `version`. Installed
//     scripts record both in `source`.
//   - When a newer template version ships, the library shows "Update
//     available". Updating shows a diff, keeps a restore point and never
//     changes auto-run settings. Local edits are never overwritten silently.
//   - BPN templates wrap every server-mutating request in `LandCat.mutate`,
//     so running them with "Dry run" only reports what would happen.
//
// The BPN templates are converted from the console snippets in
// `example-script/`. Endpoints are the ones those snippets used; if ATR/BPN
// changes them, the templates need a new version.

import {saveScript} from './storage'
import type {Script} from './types'

export type Template = {
  id: string
  version: number
  group: 'Starter' | 'Buku Tanah' | 'Data Elektronik' | 'Persil' | 'Surat Ukur'
  name: string
  description: string
  urlPattern: string
  /** True when the script changes data on the server (validation, updates). */
  mutates: boolean
  code: string
}

const POST_FORM = `async function postForm(url, body, referrer) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded; charset=UTF-8'},
    body,
    referrer,
    credentials: 'include'
  })
  if (!res.ok) throw new Error(url + ' → HTTP ' + res.status)
  return res
}`

const HAK_ROWS = `function readHakRows() {
  return Array.from(document.querySelectorAll('#listhakplaceholder > tr')).map((row) => ({
    dh: row.dataset.dh,
    vld: row.dataset.vld,
    tipe: row.dataset.tipe,
    el: row.dataset.el,
    bt: row.dataset.bt,
    nomor: row.children[3]?.textContent?.trim(),
    wilayah: row.children[4]?.textContent?.trim(),
    berlakuSejak: row.children[5]?.textContent?.trim(),
    berlakuSampai: row.children[6]?.textContent?.trim()
  }))
}`

const PERSIL_ROWS = `function readPersilRows() {
  return Array.from(document.querySelectorAll('#listpersilplaceholder > tr')).map((row) => ({
    persilId: row.dataset.persil,
    nomor: row.children[0]?.textContent?.trim(),
    validasi: row.children[2]?.children[0] ? 'Sudah Validasi' : 'Belum Validasi',
    nib: row.children[3]?.textContent?.trim(),
    wilayah: row.children[4]?.textContent?.trim(),
    luas: row.children[5]?.textContent?.trim(),
    alamat: row.children[6]?.textContent?.trim(),
    validSejak: row.children[7]?.textContent?.trim(),
    validSampai: row.children[8]?.textContent?.trim()
  }))
}`

const SU_ROWS = `function readSuRows() {
  return Array.from(document.querySelectorAll('#listsuplaceholder > tr')).map((row) => ({
    du: row.dataset.du,
    su: row.dataset.su,
    tipe: row.dataset.tipe,
    tipeValidasi: row.children[2]?.childElementCount ?? 0,
    nomor: row.children[3]?.textContent?.trim() || '',
    wilayah: row.children[4]?.textContent?.trim(),
    berlakuSejak: row.children[5]?.textContent?.trim(),
    berlakuSampai: row.children[6]?.textContent?.trim()
  }))
}

// Skip SU numbers that are placeholders or malformed (e.g. "0/2020", "00000/2020", "12/20").
function isValidSuNomor(nomor) {
  const [no, tahun] = String(nomor).split('/')
  if (!no || no.length < 2 || no === '00000') return false
  return !!tahun && tahun.length === 4
}`

const DESA_DOWNLOAD = (endpoint: string, prefix: string) => `const LIMIT = 2000
const desaList = document.querySelector('#detaildesa')
if (!desaList) throw new Error('Desa table (#detaildesa) not found — open the Data Elektronik page first.')

const summary = []
for (const desa of Array.from(desaList.children)) {
  LandCat.checkCancelled()
  const idDesa = desa.children[1]?.innerText.trim()
  const namaDesa = desa.children[2]?.innerText.trim()
  const total = Number.parseInt((desa.children[3]?.innerText || '0').replaceAll('.', ''), 10) || 0
  if (!idDesa) continue
  const rows = []
  for (let offset = 0; offset < total; offset += LIMIT) {
    const res = await fetch('${endpoint}', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({desaid: idDesa, limit: LIMIT, offset}),
      credentials: 'include',
      signal: LandCat.signal
    })
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + namaDesa)
    const json = await res.json()
    rows.push(...(json.data || []))
  }
  LandCat.download('${prefix}_Kel ' + namaDesa + '.json', rows)
  LandCat.log(namaDesa + ': ' + rows.length + ' rows')
  summary.push({desa: namaDesa, rows: rows.length})
}
return summary`

export const TEMPLATES: Template[] = [
  {
    id: 'starter-page-info',
    version: 1,
    group: 'Starter',
    name: 'Page info (safe test)',
    description: 'Reads the page title, URL path and headings. Changes nothing — use it to test LandCat on any page.',
    urlPattern: '',
    mutates: false,
    code: `const headings = LandCat.getAll('h1, h2').slice(0, 10)
LandCat.log('Found ' + headings.length + ' heading(s)')
return {title: document.title, path: location.pathname, headings}`
  },
  {
    id: 'starter-first-table',
    version: 1,
    group: 'Starter',
    name: 'Extract first table',
    description: 'Returns the first <table> on the page as rows × cells. Read-only.',
    urlPattern: '',
    mutates: false,
    code: `const rows = LandCat.getTable()
LandCat.log(rows.length + ' row(s)')
return rows`
  },
  {
    id: 'bt-extract',
    version: 1,
    group: 'Buku Tanah',
    name: 'Buku Tanah — Extract & download rows',
    description: 'Scrolls the Hak Atas Tanah list to the end, collects every row and downloads it as JSON. Read-only.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenHak/HakAtasTanah*',
    mutates: false,
    code: `${HAK_ROWS}

await LandCat.scrollUntilEnd()
const data = readHakRows()
LandCat.download('buku-tanah.json', data)
return {rows: data.length}`
  },
  {
    id: 'bt-buka-validasi',
    version: 1,
    group: 'Buku Tanah',
    name: 'Buku Tanah — Buka Validasi all',
    description: 'Scrolls the list, then calls BukaValidasiDokumenHak for every row. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenHak/HakAtasTanah*',
    mutates: true,
    code: `${POST_FORM}
${HAK_ROWS}

await LandCat.scrollUntilEnd()
const data = readHakRows()
let ok = 0
for (const d of data) {
  const res = await LandCat.mutate('BukaValidasiDokumenHak ' + d.nomor, () =>
    postForm('https://dokumen.atrbpn.go.id/DokumenHak/BukaValidasiDokumenHak', 'dh=' + encodeURIComponent(d.dh) + '&tp=' + encodeURIComponent(d.tipe), 'https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah')
  )
  if (res && (await res.json()).Status) ok++
}
return {rows: data.length, opened: ok, dryRun: LandCat.dryRun}`
  },
  {
    id: 'bt-mutakhir-wilayah',
    version: 1,
    group: 'Buku Tanah',
    name: 'Buku Tanah — Mutakhirkan Wilayah all',
    description: 'For each hak: loads the detail, takes the first persil and calls MutahirkanWilayahSpaPersil. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenHak/HakAtasTanah*',
    mutates: true,
    code: `${POST_FORM}
${HAK_ROWS}

const REF = 'https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah'
await LandCat.scrollUntilEnd()
const data = readHakRows()
let ok = 0
let noPersil = 0
for (const d of data) {
  LandCat.checkCancelled()
  const detail = await postForm('https://dokumen.atrbpn.go.id/DokumenHak/DetilDokumenHak',
    'dh=' + encodeURIComponent(d.dh) + '&tipe=' + encodeURIComponent(d.tipe) + '&el=' + encodeURIComponent(d.el) + '&bt=' + encodeURIComponent(d.bt), REF)
  const div = document.createElement('div')
  div.innerHTML = await detail.text()
  const persil = div.querySelector('#tblPersilBT > tbody > tr')
  if (!persil || !persil.dataset.pid) { noPersil++; continue }
  const res = await LandCat.mutate('MutahirkanWilayahSpaPersil ' + d.nomor, () =>
    postForm('https://dokumen.atrbpn.go.id/DokumenHak/MutahirkanWilayahSpaPersil', 'pid=' + encodeURIComponent(persil.dataset.pid) + '&tid=7', REF)
  )
  if (res && (await res.json()).Status) ok++
}
return {rows: data.length, updated: ok, withoutPersil: noPersil, dryRun: LandCat.dryRun}`
  },
  {
    id: 'de-sertel',
    version: 1,
    group: 'Data Elektronik',
    name: 'Data Elektronik — Download DataSERTEL per Desa',
    description: 'Pages through DataSERTEL for every village in #detaildesa and downloads one JSON file per village. Read-only.',
    urlPattern: '*://*.atrbpn.go.id/dashboard/dataelektronik/*',
    mutates: false,
    code: DESA_DOWNLOAD('https://aplikasi.atrbpn.go.id/dashboard/dataelektronik/SiapElektronik/DataSERTEL', 'DataSertel')
  },
  {
    id: 'de-suel',
    version: 1,
    group: 'Data Elektronik',
    name: 'Data Elektronik — Download DataSUEL per Desa',
    description: 'Pages through DataSUEL for every village in #detaildesa and downloads one JSON file per village. Read-only.',
    urlPattern: '*://*.atrbpn.go.id/dashboard/dataelektronik/*',
    mutates: false,
    code: DESA_DOWNLOAD('https://aplikasi.atrbpn.go.id/dashboard/dataelektronik/SiapElektronik/DataSUEL', 'DataSUEl')
  },
  {
    id: 'persil-validasi',
    version: 1,
    group: 'Persil',
    name: 'Persil — Validasi all',
    description: 'Scrolls the Persil list and runs ValidasiBidang for every persil. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/Persil*',
    mutates: true,
    code: `${POST_FORM}
${PERSIL_ROWS}

await LandCat.scrollUntilEnd()
const data = readPersilRows()
let ok = 0
for (const d of data) {
  const res = await LandCat.mutate('ValidasiBidang ' + d.nomor, () =>
    postForm('https://aplikasi.atrbpn.go.id/dokumen/spasial/DataSpasial/ValidasiBidang', 'pid=' + encodeURIComponent(d.persilId), 'https://aplikasi.atrbpn.go.id/dokumen/spasial/DataSpasial/PetaPendaftaran')
  )
  if (res && (await res.json()).Status) ok++
}
return {rows: data.length, validated: ok, dryRun: LandCat.dryRun}`
  },
  {
    id: 'persil-buka-validasi',
    version: 1,
    group: 'Persil',
    name: 'Persil — Buka Validasi all',
    description: 'Re-opens validation (BukaValidasiPersil) for every persil in the list. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/Persil*',
    mutates: true,
    code: `${POST_FORM}
${PERSIL_ROWS}

await LandCat.scrollUntilEnd()
const data = readPersilRows()
let ok = 0
for (const d of data) {
  const res = await LandCat.mutate('BukaValidasiPersil ' + d.nomor, () =>
    postForm('https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/BukaValidasiPersil', 'pid=' + encodeURIComponent(d.persilId), 'https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil')
  )
  if (res && (await res.json()).Status) ok++
}
return {rows: data.length, opened: ok, dryRun: LandCat.dryRun}`
  },
  {
    id: 'persil-mutakhir-wilayah',
    version: 1,
    group: 'Persil',
    name: 'Persil — Mutakhirkan Wilayah (tanpa buka)',
    description: 'For each persil: loads the detail form, looks up the spatial wilayah and submits UpdatePersil with the merged values. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/Persil*',
    mutates: true,
    code: `${POST_FORM}
${PERSIL_ROWS}

const REF = 'https://dokumen.atrbpn.go.id/DokumenPengukuran/Persil'
await LandCat.scrollUntilEnd()
const data = readPersilRows()
let ok = 0
let skipped = 0
for (const d of data) {
  LandCat.checkCancelled()
  const pid = 'pid=' + encodeURIComponent(d.persilId)
  const detailHtml = await (await postForm('https://dokumen.atrbpn.go.id/DokumenPengukuran/DetilPersil', pid, REF)).text()
  const spasial = await (await postForm('https://dokumen.atrbpn.go.id/DokumenPengukuran/CariWilayahSpasialPersil', pid + '&tid=7', REF)).json()
  if (!spasial.Status || !spasial.Wilayah) { skipped++; LandCat.warn('No spatial wilayah for ' + d.nomor); continue }
  const div = document.createElement('div')
  div.innerHTML = detailHtml
  const form = div.querySelector('#frmDetilPersil')
  if (!form) { skipped++; LandCat.warn('No detail form for ' + d.nomor); continue }
  const params = new URLSearchParams(new FormData(form))
  params.set('NamaWilayahSpasial', spasial.Wilayah.nama)
  params.set('WilayahidSpa', spasial.Wilayah.wilayahid)
  const res = await LandCat.mutate('UpdatePersil ' + d.nomor + ' → ' + spasial.Wilayah.nama, () =>
    postForm('https://dokumen.atrbpn.go.id/DokumenPengukuran/UpdatePersil', params, REF)
  )
  if (res && (await res.json()).Status) ok++
}
return {rows: data.length, updated: ok, skipped, dryRun: LandCat.dryRun}`
  },
  {
    id: 'su-validasi',
    version: 1,
    group: 'Surat Ukur',
    name: 'Surat Ukur — Validasi all',
    description: 'Validates every Surat Ukur whose nomor passes the format filter (skips 00000, short numbers and bad years). Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/SuratUkur*',
    mutates: true,
    code: `${POST_FORM}
${SU_ROWS}

await LandCat.scrollUntilEnd()
const data = readSuRows().filter((d) => isValidSuNomor(d.nomor))
let ok = 0
for (const d of data) {
  const res = await LandCat.mutate('ValidasiSuratUkur ' + d.nomor, () =>
    postForm('https://dokumen.atrbpn.go.id/DokumenPengukuran/ValidasiSuratUkur', 'duid=' + encodeURIComponent(d.du) + '&suid=' + encodeURIComponent(d.su), 'https://dokumen.atrbpn.go.id/DokumenPengukuran/SuratUkur')
  )
  if (res && res.status === 200) ok++
}
return {eligible: data.length, validated: ok, dryRun: LandCat.dryRun}`
  },
  {
    id: 'su-buka-validasi',
    version: 1,
    group: 'Surat Ukur',
    name: 'Surat Ukur — Buka Validasi all',
    description: 'Re-opens validation for every Surat Ukur with a valid nomor. Changes server data — try Dry run first.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/SuratUkur*',
    mutates: true,
    code: `${POST_FORM}
${SU_ROWS}

await LandCat.scrollUntilEnd()
const data = readSuRows().filter((d) => isValidSuNomor(d.nomor))
let ok = 0
for (const d of data) {
  const res = await LandCat.mutate('BukaValidasiSuratUkur ' + d.nomor, () =>
    postForm('https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/BukaValidasiSuratUkur', 'suid=' + encodeURIComponent(d.du), 'https://aplikasi.atrbpn.go.id/dokumen/tekstual/DokumenPengukuran/SuratUkur')
  )
  if (res && res.status === 200) ok++
}
return {eligible: data.length, opened: ok, dryRun: LandCat.dryRun}`
  },
  {
    id: 'su-extract',
    version: 1,
    group: 'Surat Ukur',
    name: 'Surat Ukur — Extract & download rows',
    description: 'Scrolls the Surat Ukur list to the end and downloads every row as JSON. Read-only.',
    urlPattern: '*://*.atrbpn.go.id/*DokumenPengukuran/SuratUkur*',
    mutates: false,
    code: `${SU_ROWS}

await LandCat.scrollUntilEnd()
const data = readSuRows()
LandCat.download('surat-ukur.json', data)
return {rows: data.length}`
  }
]

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id)
}

/** Installed scripts whose template has a newer version. */
export function templateUpdates(scripts: Script[]): Array<{script: Script; template: Template}> {
  const out: Array<{script: Script; template: Template}> = []
  for (const s of scripts) {
    if (s.source.kind !== 'template') continue
    const t = getTemplate(s.source.templateId)
    if (t && t.version > s.source.templateVersion) out.push({script: s, template: t})
  }
  return out
}

export function installedTemplateIds(scripts: Script[]): Set<string> {
  const ids = new Set<string>()
  for (const s of scripts) if (s.source.kind === 'template') ids.add(s.source.templateId)
  return ids
}

export function installTemplate(t: Template): Promise<Script> {
  return saveScript({
    name: t.name,
    description: t.description,
    urlPattern: t.urlPattern,
    code: t.code,
    tags: [t.group.toLowerCase(), ...(t.mutates ? ['mutates'] : ['read-only'])],
    source: {kind: 'template', templateId: t.id, templateVersion: t.version}
  })
}

/** Apply a newer template version to an installed script, keeping a restore point. */
export function updateFromTemplate(script: Script, t: Template): Promise<Script> {
  return saveScript(
    {
      id: script.id,
      name: script.name,
      description: t.description,
      urlPattern: t.urlPattern,
      code: t.code,
      source: {kind: 'template', templateId: t.id, templateVersion: t.version}
    },
    {restorePoint: `Before template update to v${t.version}`}
  )
}
