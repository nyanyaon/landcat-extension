import {describe, expect, it} from 'vitest'
import {
  hostnameOf,
  isBroadPattern,
  isRestrictedUrl,
  matchesUrlPattern,
  originPermissionPattern,
  redactUrl,
  sameDocumentUrl,
  validatePattern
} from '../../src/lib/url-match'

describe('matchesUrlPattern', () => {
  it('matches host wildcard and path wildcard', () => {
    expect(matchesUrlPattern('*://*.atrbpn.go.id/*', 'https://dokumen.atrbpn.go.id/DokumenHak/HakAtasTanah')).toBe(true)
    expect(matchesUrlPattern('*://*.atrbpn.go.id/*', 'https://evil.com/?q=atrbpn.go.id/')).toBe(false)
  })
  it('treats regex metacharacters literally', () => {
    expect(matchesUrlPattern('https://a.com/x?y=1', 'https://a.com/x?y=1')).toBe(true)
    expect(matchesUrlPattern('https://a.com/x?y=1', 'https://a.com/xy=1')).toBe(false)
    expect(matchesUrlPattern('https://a.com/*', 'https://aXcom/')).toBe(false)
  })
  it('ignores the port unless the pattern names one (browser match-pattern semantics)', () => {
    expect(matchesUrlPattern('*://*.atrbpn.go.id/*', 'http://dokumen.atrbpn.go.id:8080/x')).toBe(true)
    expect(matchesUrlPattern('http://localhost:3000/*', 'http://localhost:3000/a')).toBe(true)
    expect(matchesUrlPattern('http://localhost:3000/*', 'http://localhost:4000/a')).toBe(false)
  })
  it('never matches an invalid or empty pattern', () => {
    expect(matchesUrlPattern('', 'https://a.com/')).toBe(false)
    expect(matchesUrlPattern('a.com', 'https://a.com/')).toBe(false)
  })
})

describe('validatePattern', () => {
  it('accepts empty and well-formed patterns', () => {
    expect(validatePattern('')).toBeNull()
    expect(validatePattern('https://example.com/*')).toBeNull()
    expect(validatePattern('*://*.example.com/path/*')).toBeNull()
  })
  it('rejects malformed patterns', () => {
    expect(validatePattern('example.com/*')).not.toBeNull()
    expect(validatePattern('ftp://example.com/*')).not.toBeNull()
    expect(validatePattern('https://ex*mple.com/*')).not.toBeNull()
    expect(validatePattern('https://user@example.com/*')).not.toBeNull()
    expect(validatePattern('https://example.com')).not.toBeNull()
  })
})

describe('isBroadPattern', () => {
  it('flags any-host and TLD-level wildcards', () => {
    expect(isBroadPattern('')).toBe(true)
    expect(isBroadPattern('*://*/*')).toBe(true)
    expect(isBroadPattern('*://*.com/*')).toBe(true)
    expect(isBroadPattern('*://*.go.id/*')).toBe(true)
  })
  it('accepts specific hosts', () => {
    expect(isBroadPattern('*://*.atrbpn.go.id/*')).toBe(false)
    expect(isBroadPattern('https://example.com/*')).toBe(false)
    expect(isBroadPattern('*://*.example.com/*')).toBe(false)
  })
})

describe('url helpers', () => {
  it('redacts query and fragment', () => {
    expect(redactUrl('https://a.com/p?token=secret#x')).toBe('https://a.com/p')
  })
  it('extracts hostname', () => {
    expect(hostnameOf('https://a.b.com:8080/x')).toBe('a.b.com')
    expect(hostnameOf('nope')).toBe('')
  })
  it('builds origin permission pattern', () => {
    expect(originPermissionPattern('https://a.com:8443/x')).toBe('https://a.com/*')
    expect(originPermissionPattern('chrome://settings')).toBeNull()
  })
  it('compares documents ignoring fragment only', () => {
    expect(sameDocumentUrl('https://a.com/p#1', 'https://a.com/p#2')).toBe(true)
    expect(sameDocumentUrl('https://a.com/p', 'https://a.com/q')).toBe(false)
    expect(sameDocumentUrl('https://a.com/p?x=1', 'https://a.com/p?x=2')).toBe(false)
  })
  it('detects restricted pages for Chromium and Firefox', () => {
    for (const u of [
      'chrome://extensions',
      'edge://settings',
      'about:blank',
      'chrome-extension://abc/x.html',
      'moz-extension://abc/x.html',
      'view-source:https://a.com',
      'https://chromewebstore.google.com/detail/x',
      'https://chrome.google.com/webstore/detail/x',
      'https://addons.mozilla.org/en-US/firefox/',
      ''
    ]) {
      expect(isRestrictedUrl(u), u).toBe(true)
    }
    expect(isRestrictedUrl('https://dokumen.atrbpn.go.id/')).toBe(false)
  })
})
