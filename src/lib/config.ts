// Build-time configuration. Extension.js replaces `import.meta.env.EXTENSION_PUBLIC_*`
// at build time from the environment / `.env` files. Values here are PUBLIC:
// they end up in the shipped bundle, so never put secrets in them.

export type EntitlementMode = 'free' | 'dev-credits' | 'remote'

export type BuildConfig = {
  entitlementMode: EntitlementMode
  /** Only honoured in non-production builds. Public — not a real secret. */
  devCreditSecret: string
  /** Base URL of a server-owned entitlement service (mode `remote`). */
  entitlementUrl: string
  isProduction: boolean
  browser: string
}

// Each key is read with a literal `import.meta.env.KEY` expression so the
// bundler's define-replacement can substitute it.
function env(): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  const read = (fn: () => string | undefined): string | undefined => {
    try {
      return fn()
    } catch {
      return undefined
    }
  }
  out.EXTENSION_PUBLIC_ENTITLEMENT = read(() => import.meta.env.EXTENSION_PUBLIC_ENTITLEMENT)
  out.EXTENSION_PUBLIC_DEV_CREDIT_SECRET = read(() => import.meta.env.EXTENSION_PUBLIC_DEV_CREDIT_SECRET)
  out.EXTENSION_PUBLIC_ENTITLEMENT_URL = read(() => import.meta.env.EXTENSION_PUBLIC_ENTITLEMENT_URL)
  out.EXTENSION_PUBLIC_MODE = read(() => import.meta.env.EXTENSION_PUBLIC_MODE)
  out.EXTENSION_MODE = read(() => import.meta.env.EXTENSION_MODE)
  out.EXTENSION_PUBLIC_BROWSER = read(() => import.meta.env.EXTENSION_PUBLIC_BROWSER)
  return out
}

export function readBuildConfig(source: Record<string, string | undefined> = env()): BuildConfig {
  const rawMode = (source.EXTENSION_PUBLIC_ENTITLEMENT ?? '').trim()
  const isProduction = (source.EXTENSION_PUBLIC_MODE ?? source.EXTENSION_MODE) === 'production'
  let entitlementMode: EntitlementMode = 'free'
  if (rawMode === 'remote') entitlementMode = 'remote'
  // The client-side HMAC credit scheme is forgeable by anyone who reads the
  // bundle. It is refused in production builds.
  else if (rawMode === 'dev-credits' && !isProduction) entitlementMode = 'dev-credits'
  return {
    entitlementMode,
    devCreditSecret: source.EXTENSION_PUBLIC_DEV_CREDIT_SECRET || 'landcat-dev-only',
    entitlementUrl: (source.EXTENSION_PUBLIC_ENTITLEMENT_URL ?? '').trim(),
    isProduction,
    browser: source.EXTENSION_PUBLIC_BROWSER ?? 'chrome'
  }
}

export function isFirefoxBuild(cfg: BuildConfig = readBuildConfig()): boolean {
  return cfg.browser === 'firefox' || cfg.browser === 'gecko-based'
}
