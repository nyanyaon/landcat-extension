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
  /**
   * LandCat web origins allowed to use the page bridge and to be paired with
   * (ADR-0012). Exact origins, no trailing slash. Development builds also allow
   * `http://localhost:3000`.
   */
  landcatOrigins: string[]
}

/**
 * Production LandCat web origin(s). PLACEHOLDER — replace with the real
 * deployment before release. Every origin here must also be listed in
 * `src/manifest.json` (`chromium:externally_connectable.matches`, the bridge
 * content script's `matches`, and the host permissions); `tests/unit/landcat-*.test.ts`
 * checks that the two lists agree.
 */
export const LANDCAT_PRODUCTION_ORIGINS = ['https://landcat.veeutech.app'] as const
/** Dev server of the LandCat web app (`vite dev`). Refused in production builds. */
export const LANDCAT_DEV_ORIGIN = 'http://localhost:3000'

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
  out.EXTENSION_PUBLIC_LANDCAT_ORIGINS = read(() => import.meta.env.EXTENSION_PUBLIC_LANDCAT_ORIGINS)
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
    browser: source.EXTENSION_PUBLIC_BROWSER ?? 'chrome',
    landcatOrigins: landcatOriginsFrom(source.EXTENSION_PUBLIC_LANDCAT_ORIGINS, isProduction)
  }
}

/**
 * Allowed LandCat origins. `EXTENSION_PUBLIC_LANDCAT_ORIGINS` (comma-separated)
 * may narrow or replace the default list, but an origin only works end to end
 * if the manifest also matches it. Anything that is not a bare https origin
 * is dropped, except the dev origin: included by default in development
 * builds, and in production builds only when listed explicitly (e.g. to test
 * a packed build against a local LandCat).
 */
export function landcatOriginsFrom(raw: string | undefined, isProduction: boolean): string[] {
  const listed = (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const candidates = listed.length ? listed : [...LANDCAT_PRODUCTION_ORIGINS, ...(isProduction ? [] : [LANDCAT_DEV_ORIGIN])]
  const out: string[] = []
  for (const c of candidates) {
    let u: URL
    try {
      u = new URL(c)
    } catch {
      continue
    }
    if (u.origin !== c.replace(/\/+$/, '')) continue
    const dev = u.origin === LANDCAT_DEV_ORIGIN
    if (u.protocol !== 'https:' && !dev) continue
    if (dev && isProduction && !listed.length) continue
    if (!out.includes(u.origin)) out.push(u.origin)
  }
  return out
}

export function isFirefoxBuild(cfg: BuildConfig = readBuildConfig()): boolean {
  return cfg.browser === 'firefox' || cfg.browser === 'gecko-based'
}
