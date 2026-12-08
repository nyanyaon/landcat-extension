// Shared domain types. Every persisted shape carries enough metadata to be
// validated and migrated (see `validation.ts` and `storage.ts`).

export type LogLevel = 'info' | 'warn' | 'error'

export type LogLine = {
  level: LogLevel
  message: string
  at: number
}

/**
 * Where a script came from. Locally written scripts have `kind: 'local'`;
 * `sample` scripts ship with LandCat. `template` is kept for scripts installed
 * from the built-in templates of LandCat ≤ 3.2 (templates were removed).
 */
export type ScriptSource =
  | {kind: 'local'}
  | {kind: 'sample'}
  | {kind: 'template'; templateId: string; templateVersion: number}
  | {
      kind: 'remote'
      /** Exact URL the code was fetched from. */
      url: string
      /** Catalog base URL, when installed through the catalog view. */
      catalog?: string
      remoteId?: string
      publisher?: string
      version?: string
      updatedAt?: string
      /** Trust level evaluated at install time. */
      trust: SourceTrust
    }

/**
 * `paired`: from the library of the LandCat account this browser is paired
 * with (device token over HTTPS, SHA-256 of each script checked).
 */
export type SourceTrust = 'signed' | 'allowlisted' | 'unsigned' | 'local-dev' | 'paired'

export type AutoRunConfig = {
  /** Off by default. Turning it on requires a valid, non-broad URL pattern. */
  enabled: boolean
  /** Minimum gap between two auto-runs of the same script in the same tab. */
  debounceMs: number
  /** If true, the run waits for the user to confirm in the page panel. */
  requireConfirm: boolean
  /** Report intended actions only; helpers that mutate the page are no-ops. */
  dryRun: boolean
}

export type Script = {
  id: string
  name: string
  description: string
  urlPattern: string
  code: string
  createdAt: number
  updatedAt: number
  /** Monotonic, bumped on every code/pattern change. Recorded in run history. */
  revision: number
  /** SHA-256 hex of `code`, used for duplicate detection and integrity. */
  contentHash: string
  /** Disabled scripts are hidden from the page panel and never auto-run. */
  enabled: boolean
  favorite: boolean
  tags: string[]
  /** Per-run execution timeout. `0` = use the global default. */
  timeoutMs: number
  autoRun: AutoRunConfig
  source: ScriptSource
  installedAt: number
}

/** Fields a user (or importer) supplies. Everything else is derived. */
export type ScriptDraft = {
  id?: string
  name: string
  description: string
  urlPattern: string
  code: string
  enabled?: boolean
  favorite?: boolean
  tags?: string[]
  timeoutMs?: number
  autoRun?: Partial<AutoRunConfig>
  source?: ScriptSource
}

export type RunTrigger = 'sidebar' | 'popup' | 'page' | 'auto' | 'editor-test'

export type RunStatus =
  | 'running'
  | 'success'
  | 'error'
  | 'timeout'
  | 'cancelled'
  | 'blocked'
  | 'skipped'

export type RunRecord = {
  id: string
  scriptId: string | null
  scriptName: string
  /** Script revision at run time; `null` for unsaved drafts. */
  scriptRevision: number | null
  trigger: RunTrigger
  dryRun: boolean
  tabId: number | null
  /** Target URL with query string and fragment removed (privacy). */
  targetUrl: string
  targetHost: string
  startedAt: number
  finishedAt: number | null
  durationMs: number | null
  status: RunStatus
  errorCode: string | null
  error: string | null
  /** JSON-safe result, truncated to a bounded size. */
  result: unknown
  resultTruncated: boolean
  logs: LogLine[]
  /** Whether the entitlement provider charged for this run. */
  charged: boolean
}

/** Result returned by the in-page runner (executor.ts). */
export type PageRunResult =
  | {ok: true; result: unknown; logs: LogLine[]; durationMs: number}
  | {
      ok: false
      error: string
      code: 'SCRIPT_ERROR' | 'TIMEOUT' | 'CANCELLED'
      logs: LogLine[]
      durationMs: number
    }

export type ThemePreference = 'light' | 'dark' | 'system'

export type Settings = {
  /** Default per-run timeout when a script does not set its own. */
  defaultTimeoutMs: number
  /** Global kill switch for every auto-run. */
  autoRunGloballyEnabled: boolean
  /** Max auto-runs executing at the same time. */
  autoRunConcurrency: number
  /** Show the floating LandCat panel on supported pages with matching scripts. */
  pageButtonEnabled: boolean
  /** Desktop notifications for auto-run results (needs optional permission). */
  autoRunNotifications: boolean
  /** Number of run records kept locally. */
  historyLimit: number
  onboardingCompleted: boolean
  /** Colour theme of the extension pages. Light is the default. */
  theme: ThemePreference
  /** Configured catalog base URL; empty = no catalog. */
  catalogUrl: string
  /** Origins whose scripts are labelled "allowlisted" instead of "unsigned". */
  trustedOrigins: string[]
  /** Public keys (JWK, ECDSA P-256) for verifying signed catalog manifests. */
  catalogKeys: Array<{keyId: string; jwk: JsonWebKey}>
  /**
   * Send run summaries of LandCat-synced scripts to the paired account. Local
   * off overrides the account's setting; on only matters if the account
   * allows it too.
   */
  shareRunSummaries: boolean
}
