import {createBundle} from '../lib/bundle'
import type {Script} from '../lib/types'

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'})
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export function exportScripts(scripts: Script[]) {
  const stamp = new Date().toISOString().slice(0, 10)
  downloadJson(`landcat-scripts-${stamp}.json`, createBundle(scripts))
}
