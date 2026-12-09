// Structured error taxonomy. Every failure that crosses a module boundary
// carries one of these codes so the UI can explain it and run history can
// record it without parsing free-form strings.

export const ErrorCode = {
  /** Browser forbids scripting this URL (chrome://, web store, …). */
  RESTRICTED_PAGE: 'RESTRICTED_PAGE',
  /** Target tab no longer exists. */
  TAB_GONE: 'TAB_GONE',
  /** Target tab navigated away from the URL the user confirmed. */
  TAB_CHANGED: 'TAB_CHANGED',
  /** Extension lacks host permission for the target origin. */
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  /** Script threw. */
  SCRIPT_ERROR: 'SCRIPT_ERROR',
  TIMEOUT: 'TIMEOUT',
  CANCELLED: 'CANCELLED',
  /** chrome.scripting failed for a reason other than the above. */
  INJECTION_FAILED: 'INJECTION_FAILED',
  /** Entitlement provider refused the run. */
  NO_ENTITLEMENT: 'NO_ENTITLEMENT',
  /** Entitlement provider unreachable / misconfigured. */
  ENTITLEMENT_UNAVAILABLE: 'ENTITLEMENT_UNAVAILABLE',
  SCRIPT_NOT_FOUND: 'SCRIPT_NOT_FOUND',
  SCRIPT_DISABLED: 'SCRIPT_DISABLED',
  PATTERN_MISMATCH: 'PATTERN_MISMATCH',
  INVALID_INPUT: 'INVALID_INPUT',
  IMPORT_INSECURE_URL: 'IMPORT_INSECURE_URL',
  IMPORT_TOO_LARGE: 'IMPORT_TOO_LARGE',
  IMPORT_TIMEOUT: 'IMPORT_TIMEOUT',
  IMPORT_HTTP: 'IMPORT_HTTP',
  /** Network failure — offline, DNS, or the server does not allow cross-origin reads (CORS). */
  IMPORT_NETWORK: 'IMPORT_NETWORK',
  IMPORT_FORMAT: 'IMPORT_FORMAT',
  SIGNATURE_INVALID: 'SIGNATURE_INVALID',
  /** A write tried to add or change script code that did not come from the paired LandCat account. */
  NOT_FROM_LANDCAT: 'NOT_FROM_LANDCAT',
  STORAGE: 'STORAGE',
  UNKNOWN: 'UNKNOWN'
} as const

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

export class LandCatError extends Error {
  readonly code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = 'LandCatError'
    this.code = code
  }
}

export function toLandCatError(err: unknown, fallback: ErrorCode = ErrorCode.UNKNOWN): LandCatError {
  if (err instanceof LandCatError) return err
  const message = err instanceof Error ? err.message : String(err)
  return new LandCatError(fallback, message)
}

/** Short, user-facing explanation for each code. */
export function describeError(code: string | null | undefined): string {
  switch (code) {
    case ErrorCode.RESTRICTED_PAGE:
      return 'The browser does not allow extensions to run on this page.'
    case ErrorCode.TAB_GONE:
      return 'The target tab was closed.'
    case ErrorCode.TAB_CHANGED:
      return 'The target tab navigated to a different page after you started the run.'
    case ErrorCode.PERMISSION_DENIED:
      return 'LandCat does not have access to this site. Grant access and try again.'
    case ErrorCode.SCRIPT_ERROR:
      return 'The script threw an error.'
    case ErrorCode.TIMEOUT:
      return 'The script exceeded its time limit.'
    case ErrorCode.CANCELLED:
      return 'The run was cancelled.'
    case ErrorCode.INJECTION_FAILED:
      return 'LandCat could not inject the script into the page.'
    case ErrorCode.NO_ENTITLEMENT:
      return 'No run credits left.'
    case ErrorCode.ENTITLEMENT_UNAVAILABLE:
      return 'The entitlement service is unavailable.'
    case ErrorCode.SCRIPT_NOT_FOUND:
      return 'The script no longer exists.'
    case ErrorCode.SCRIPT_DISABLED:
      return 'The script is disabled.'
    case ErrorCode.PATTERN_MISMATCH:
      return 'The page does not match the script URL pattern.'
    default:
      return 'Something went wrong.'
  }
}

/**
 * Map a raw chrome.scripting failure message to a code. The browser does not
 * expose structured errors, so this matches the known message shapes.
 */
export function classifyInjectionError(message: string): ErrorCode {
  const m = message.toLowerCase()
  // Chromium: 'Cannot access contents of url "…". Extension manifest must request permission to access this host.'
  // Firefox:  'Missing host permission for the tab'
  if (m.includes('permission to access') || m.includes('missing host permission') || m.includes('host permission')) return ErrorCode.PERMISSION_DENIED
  // Chromium: 'Cannot access a chrome:// URL', 'The extensions gallery cannot be scripted.'
  if (m.includes('cannot be scripted') || m.includes('extensions gallery') || /cannot access a [a-z-]+:\/\/ url/.test(m)) return ErrorCode.RESTRICTED_PAGE
  if (m.includes('cannot access') && m.includes('contents of')) return ErrorCode.PERMISSION_DENIED
  if (m.includes('no tab with id') || m.includes('invalid tab id')) return ErrorCode.TAB_GONE
  if (m.includes('frame with id 0 was removed') || m.includes('tab was closed')) return ErrorCode.TAB_GONE
  return ErrorCode.INJECTION_FAILED
}
