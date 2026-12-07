// URL pattern handling.
//
// Pattern syntax: `<scheme>://<host><path>` where `*` matches any run of
// characters. `scheme` may be `*`, `http` or `https`. Examples:
//   *://dokumen.atrbpn.go.id/*
//   https://*.atrbpn.go.id/DokumenHak/*

const MAX_PATTERN_LENGTH = 500

function escapeRegExp(s: string): string {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Like browser match patterns, a pattern without an explicit port matches the
 * host on any port. Query and fragment are part of the matched string.
 */
export function matchesUrlPattern(pattern: string, url: string): boolean {
  if (!pattern || !url) return false
  if (validatePattern(pattern) !== null) return false
  let target = url
  const parsed = parsePattern(pattern)
  if (parsed && !parsed.host.includes(':')) {
    try {
      const u = new URL(url)
      if (u.port) target = `${u.protocol}//${u.hostname}${u.pathname}${u.search}${u.hash}`
    } catch {
      return false
    }
  }
  const re = new RegExp('^' + escapeRegExp(pattern).replace(/\*/g, '.*') + '$', 'i')
  return re.test(target)
}

export type ParsedPattern = {scheme: string; host: string; path: string}

export function parsePattern(pattern: string): ParsedPattern | null {
  const m = /^(\*|https?):\/\/([^/]+)(\/.*)$/i.exec(pattern.trim())
  if (!m) return null
  return {scheme: m[1].toLowerCase(), host: m[2].toLowerCase(), path: m[3]}
}

/** Returns an error message, or `null` when the pattern is valid. Empty is valid (= no target). */
export function validatePattern(pattern: string): string | null {
  const p = pattern.trim()
  if (!p) return null
  if (p.length > MAX_PATTERN_LENGTH) return `Pattern is longer than ${MAX_PATTERN_LENGTH} characters.`
  const parsed = parsePattern(p)
  if (!parsed) return 'Use the form scheme://host/path, e.g. *://dokumen.atrbpn.go.id/*'
  const {host} = parsed
  if (/\s/.test(p)) return 'Pattern must not contain spaces.'
  if (host.includes('*') && !(host === '*' || /^\*\.[^*]+$/.test(host)))
    return 'In the host, * is only allowed alone or as a leading "*." subdomain wildcard.'
  if (host.includes('@')) return 'Host must not contain credentials.'
  return null
}

/**
 * A pattern is "broad" when it can match sites the user probably did not
 * intend: any host, a bare TLD wildcard, or a missing pattern.
 */
export function isBroadPattern(pattern: string): boolean {
  const p = pattern.trim()
  if (!p) return true
  const parsed = parsePattern(p)
  if (!parsed) return true
  const {host} = parsed
  if (host === '*') return true
  if (host.startsWith('*.')) {
    const rest = host.slice(2).split(':')[0]
    // `*.com`, `*.go.id`, `*.co.uk` — wildcard directly under a public suffix-ish
    // label. Two labels or fewer after the wildcard are treated as broad unless
    // the remaining domain has 3+ labels (e.g. *.atrbpn.go.id is fine).
    const labels = rest.split('.').filter(Boolean)
    if (labels.length <= 1) return true
    if (labels.length === 2 && labels[0].length <= 3) return true
  }
  return false
}

/** Hostname for display; empty string when the URL cannot be parsed. */
export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/** URL without query string and fragment — safe to keep in run history. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return ''
  }
}

/** Origin match pattern for chrome.permissions, e.g. `https://example.com/*`. */
export function originPermissionPattern(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return `${u.protocol}//${u.hostname}/*`
  } catch {
    return null
  }
}

/**
 * URLs browsers never let extensions script. Chromium and Firefox differ; this
 * list is the union, documented in README "Restricted pages".
 */
export function isRestrictedUrl(url: string): boolean {
  if (!url) return true
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return true
  }
  const scheme = u.protocol
  if (scheme !== 'http:' && scheme !== 'https:' && scheme !== 'file:') return true
  const host = u.hostname
  if (host === 'chrome.google.com' && u.pathname.startsWith('/webstore')) return true
  if (host === 'chromewebstore.google.com') return true
  if (host === 'microsoftedge.microsoft.com' && u.pathname.startsWith('/addons')) return true
  if (host === 'addons.mozilla.org') return true
  if (host === 'accounts-static.cdn.mozilla.net') return true
  return false
}

/** Two URLs refer to the same page for tab-binding purposes (fragment ignored). */
export function sameDocumentUrl(a: string, b: string): boolean {
  try {
    const ua = new URL(a)
    const ub = new URL(b)
    ua.hash = ''
    ub.hash = ''
    return ua.href === ub.href
  } catch {
    return false
  }
}
