// Minimal in-memory chrome.* surface for unit tests.
import {vi} from 'vitest'

type Listener = (changes: Record<string, {oldValue?: unknown; newValue?: unknown}>, area: string) => void

export function installChromeMock() {
  let store: Record<string, unknown> = {}
  const listeners: Listener[] = []
  const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v))

  const local = {
    async get(keys?: string | string[] | Record<string, unknown> | null) {
      if (keys == null) return clone(store)
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys)
      const out: Record<string, unknown> = {}
      for (const k of list) {
        if (k in store) out[k] = clone(store[k])
        else if (keys && typeof keys === 'object' && !Array.isArray(keys)) out[k] = (keys as Record<string, unknown>)[k]
      }
      // Yield like the real async API so interleavings are realistic.
      await Promise.resolve()
      return out
    },
    async set(items: Record<string, unknown>) {
      await Promise.resolve()
      const changes: Record<string, {oldValue?: unknown; newValue?: unknown}> = {}
      for (const [k, v] of Object.entries(items)) {
        changes[k] = {oldValue: store[k], newValue: clone(v)}
        store[k] = clone(v)
      }
      listeners.forEach((l) => l(changes, 'local'))
    },
    async remove(keys: string | string[]) {
      for (const k of typeof keys === 'string' ? [keys] : keys) delete store[k]
    },
    async clear() {
      store = {}
    }
  }

  const chromeMock = {
    storage: {
      local,
      onChanged: {
        addListener: (l: Listener) => listeners.push(l),
        removeListener: (l: Listener) => {
          const i = listeners.indexOf(l)
          if (i >= 0) listeners.splice(i, 1)
        }
      }
    },
    runtime: {id: 'test-extension', getURL: (p: string) => 'chrome-extension://test-extension/' + p, sendMessage: vi.fn()},
    permissions: {contains: vi.fn(async () => true), request: vi.fn(async () => true)}
  }
  ;(globalThis as unknown as {chrome: unknown}).chrome = chromeMock
  return {
    chrome: chromeMock,
    reset() {
      store = {}
    },
    raw: () => store
  }
}
