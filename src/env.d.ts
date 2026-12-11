// Build-time env injected by Extension.js (see src/lib/config.ts).
interface ImportMetaEnv {
  readonly EXTENSION_PUBLIC_BROWSER?: string
  readonly EXTENSION_PUBLIC_MODE?: string
  readonly EXTENSION_MODE?: string
  readonly EXTENSION_PUBLIC_ENTITLEMENT?: string
  readonly EXTENSION_PUBLIC_DEV_CREDIT_SECRET?: string
  readonly EXTENSION_PUBLIC_ENTITLEMENT_URL?: string
  readonly EXTENSION_PUBLIC_LANDCAT_ORIGINS?: string
  /** JSON list of {keyId, jwk} public keys the LandCat library must be signed with. */
  readonly EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS?: string
  readonly [key: string]: string | undefined
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
