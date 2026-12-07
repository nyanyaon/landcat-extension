import {describe, expect, it} from 'vitest'
import {classifyInjectionError} from '../../src/lib/errors'

describe('classifyInjectionError (real browser messages)', () => {
  it.each([
    ['Cannot access contents of url "http://127.0.0.1:4000/x". Extension manifest must request permission to access this host.', 'PERMISSION_DENIED'],
    ['Missing host permission for the tab', 'PERMISSION_DENIED'],
    ['Cannot access a chrome:// URL', 'RESTRICTED_PAGE'],
    ['Cannot access a chrome-extension:// URL of different extension', 'RESTRICTED_PAGE'],
    ['The extensions gallery cannot be scripted.', 'RESTRICTED_PAGE'],
    ['No tab with id: 12.', 'TAB_GONE'],
    ['Frame with ID 0 was removed.', 'TAB_GONE'],
    ['Something else', 'INJECTION_FAILED']
  ])('%s → %s', (msg, code) => {
    expect(classifyInjectionError(msg)).toBe(code)
  })
})
