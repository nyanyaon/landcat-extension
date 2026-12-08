#!/usr/bin/env node
// Removes development-only hosts (localhost / loopback) from a built manifest so
// store builds don't request them. Run after `extension build`:
//   node tools/strip-dev-hosts.mjs dist/chrome [dist/firefox ...]
// src/manifest.json keeps localhost so `pnpm dev` and the e2e tests still work.
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const DEV_HOST = /^[a-z*]+:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i
const keep = (list) => (Array.isArray(list) ? list.filter((p) => typeof p !== 'string' || !DEV_HOST.test(p)) : list)

export function stripDevHosts(manifest) {
  const m = structuredClone(manifest)
  for (const key of ['permissions', 'host_permissions', 'optional_permissions', 'optional_host_permissions']) {
    if (m[key]) m[key] = keep(m[key])
  }
  if (m.externally_connectable?.matches) {
    m.externally_connectable.matches = keep(m.externally_connectable.matches)
    if (m.externally_connectable.matches.length === 0) delete m.externally_connectable
  }
  if (Array.isArray(m.content_scripts)) {
    m.content_scripts = m.content_scripts
      .map((cs) => ({...cs, matches: keep(cs.matches)}))
      .filter((cs) => cs.matches?.length > 0)
  }
  if (Array.isArray(m.web_accessible_resources)) {
    m.web_accessible_resources = m.web_accessible_resources
      .map((r) => (r && typeof r === 'object' && r.matches ? {...r, matches: keep(r.matches)} : r))
      .filter((r) => !(r && typeof r === 'object' && Array.isArray(r.matches) && r.matches.length === 0))
  }
  return m
}

const dirs = process.argv.slice(2)
if (dirs.length === 0) {
  console.error('usage: node tools/strip-dev-hosts.mjs <dist-dir> [...]')
  process.exit(1)
}
for (const dir of dirs) {
  const file = join(dir, 'manifest.json')
  const before = JSON.parse(readFileSync(file, 'utf8'))
  const after = stripDevHosts(before)
  writeFileSync(file, JSON.stringify(after, null, 2) + '\n')
  const leftover = JSON.stringify(after).match(/localhost|127\.0\.0\.1|\[::1\]/g)
  if (leftover) {
    console.error(`${file}: dev hosts still present: ${leftover.join(', ')}`)
    process.exit(1)
  }
  console.log(`${file}: dev hosts removed`)
}
