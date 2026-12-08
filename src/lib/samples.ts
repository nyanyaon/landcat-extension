// Sample scripts put in the library on first install, so there is something
// safe to try straight away. One reads, one shows what a script that changes
// things looks like (it only outlines tables in the browser; nothing is sent).
//
// Seeded once: a flag records it, so deleting the samples keeps them deleted,
// and an existing library (an upgrade) is never touched.

import {Mutex} from './mutex'
import {getAllScripts, saveScript} from './storage'
import type {ScriptDraft} from './types'

export const SAMPLES_SEEDED_KEY = 'landcat_samples_seeded'

export const SAMPLES: ScriptDraft[] = [
  {
    name: 'Page check (safe test)',
    description: 'Reads the page title, address, headings and how many tables it has. Changes nothing, so you can try it on any page.',
    urlPattern: '',
    code: `const headings = LandCat.getAll('h1, h2').slice(0, 10)
const tables = document.querySelectorAll('table').length
LandCat.log('Found ' + headings.length + ' heading(s) and ' + tables + ' table(s)')
return {title: document.title, path: location.pathname, tables, headings}`,
    tags: ['sample', 'read-only'],
    source: {kind: 'sample'}
  },
  {
    name: 'Outline tables (change demo)',
    description:
      'Shows how a script that changes things works. It draws an outline around each table on the page, in your browser only; nothing is sent to the website. Try Dry run first.',
    urlPattern: '',
    code: `// Every change goes through LandCat.mutate, so Dry run only reports it.
const tables = Array.from(document.querySelectorAll('table'))
for (const [i, table] of tables.entries()) {
  await LandCat.mutate('Outline table ' + (i + 1), () => {
    table.style.outline = '3px solid #b45309'
  })
}
LandCat.log(tables.length + ' table(s) on this page')
return {outlined: tables.length}`,
    tags: ['sample', 'demo'],
    source: {kind: 'sample'}
  }
]

const lock = new Mutex()

/** Add the samples to an empty library, once per install. Safe to call repeatedly. */
export function seedSamples(): Promise<void> {
  return lock.run(async () => {
    const r = await chrome.storage.local.get(SAMPLES_SEEDED_KEY)
    if (r[SAMPLES_SEEDED_KEY]) return
    if ((await getAllScripts()).length === 0) {
      for (const s of SAMPLES) await saveScript(s)
    }
    await chrome.storage.local.set({[SAMPLES_SEEDED_KEY]: true})
  })
}

/** Put the samples back on request (the library's empty state). Skips any already present. */
export async function addSamples(): Promise<number> {
  const names = new Set((await getAllScripts()).map((s) => s.name))
  const missing = SAMPLES.filter((s) => !names.has(s.name))
  for (const s of missing) await saveScript(s)
  return missing.length
}
