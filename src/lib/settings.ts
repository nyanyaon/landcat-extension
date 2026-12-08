import {LIMITS} from './validation'
import type {Settings} from './types'

export const SETTINGS_KEY = 'landcat_settings'

export const DEFAULT_SETTINGS: Settings = {
  defaultTimeoutMs: 5 * 60_000,
  autoRunGloballyEnabled: true,
  autoRunConcurrency: 2,
  pageButtonEnabled: true,
  autoRunNotifications: false,
  historyLimit: 100,
  onboardingCompleted: false,
  theme: 'light',
  catalogUrl: '',
  trustedOrigins: [],
  catalogKeys: [],
  shareRunSummaries: true
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback
}

export function normalizeSettings(raw: unknown): Settings {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>
  const d = DEFAULT_SETTINGS
  return {
    defaultTimeoutMs: clamp(v.defaultTimeoutMs, LIMITS.minTimeoutMs, LIMITS.maxTimeoutMs, d.defaultTimeoutMs),
    autoRunGloballyEnabled: v.autoRunGloballyEnabled !== false,
    autoRunConcurrency: clamp(v.autoRunConcurrency, 1, 5, d.autoRunConcurrency),
    pageButtonEnabled: v.pageButtonEnabled !== false,
    autoRunNotifications: v.autoRunNotifications === true,
    historyLimit: clamp(v.historyLimit, 10, 500, d.historyLimit),
    onboardingCompleted: v.onboardingCompleted === true,
    theme: v.theme === 'dark' || v.theme === 'system' ? v.theme : 'light',
    catalogUrl: typeof v.catalogUrl === 'string' ? v.catalogUrl.slice(0, 2048) : '',
    trustedOrigins: Array.isArray(v.trustedOrigins)
      ? v.trustedOrigins.filter((o): o is string => typeof o === 'string').slice(0, 50)
      : [],
    catalogKeys: Array.isArray(v.catalogKeys)
      ? v.catalogKeys
          .filter((k) => k && typeof k === 'object' && typeof k.keyId === 'string' && k.jwk && typeof k.jwk === 'object')
          .slice(0, 20)
      : [],
    shareRunSummaries: v.shareRunSummaries !== false
  }
}

export async function getSettings(): Promise<Settings> {
  const r = await chrome.storage.local.get(SETTINGS_KEY)
  return normalizeSettings(r[SETTINGS_KEY])
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = normalizeSettings({...(await getSettings()), ...patch})
  await chrome.storage.local.set({[SETTINGS_KEY]: next})
  return next
}
