// Optional account.
//
// Product rule: an account gates only creating your own scripts and cloud
// capabilities (syncing private scripts). Templates, installed and imported
// scripts, running, history and settings work without one.
//
// There is no identity backend yet. `AuthProvider` is the seam a real one
// plugs into; the default `localStubProvider` keeps a development-only
// "account" in local storage so the UI flows can be built and tested. It
// verifies nothing and syncs nothing, and the UI says so.

export const ACCOUNT_KEY = 'landcat_account'

export type SignInMethod = 'google' | 'email'

export type Account = {
  id: string
  email: string
  name: string
  method: SignInMethod
  signedInAt: number
}

export interface AuthProvider {
  /** Shown in Settings → Account. */
  readonly label: string
  /** True when sign-in is simulated and nothing is verified or synced. */
  readonly isStub: boolean
  /** Cloud sync of private scripts is available. */
  readonly canSync: boolean
  getAccount(): Promise<Account | null>
  signIn(method: SignInMethod, email?: string): Promise<Account>
  signOut(): Promise<void>
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class AuthError extends Error {}

export function validateEmail(email: string): string | null {
  const e = email.trim()
  if (!e) return 'Enter your email address.'
  if (e.length > 254 || !EMAIL_RE.test(e)) return 'That doesn’t look like an email address. Check for typos.'
  return null
}

function normalizeAccount(raw: unknown): Account | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Partial<Account>
  if (typeof a.id !== 'string' || typeof a.email !== 'string') return null
  return {
    id: a.id,
    email: a.email,
    name: typeof a.name === 'string' && a.name ? a.name : a.email.split('@')[0],
    method: a.method === 'google' ? 'google' : 'email',
    signedInAt: typeof a.signedInAt === 'number' ? a.signedInAt : Date.now()
  }
}

export const localStubProvider: AuthProvider = {
  label: 'Local preview account',
  isStub: true,
  canSync: false,
  async getAccount() {
    const r = await chrome.storage.local.get(ACCOUNT_KEY)
    return normalizeAccount(r[ACCOUNT_KEY])
  },
  async signIn(method, email) {
    let address = (email ?? '').trim()
    if (method === 'email') {
      const err = validateEmail(address)
      if (err) throw new AuthError(err)
    } else if (!address) {
      address = 'you@gmail.com'
    }
    const account: Account = {
      id: `local-${Math.random().toString(36).slice(2, 10)}`,
      email: address.toLowerCase(),
      name: address.split('@')[0],
      method,
      signedInAt: Date.now()
    }
    await chrome.storage.local.set({[ACCOUNT_KEY]: account})
    return account
  },
  async signOut() {
    await chrome.storage.local.remove(ACCOUNT_KEY)
  }
}

/** The provider in use. Swap for a real backend when one exists. */
export const auth: AuthProvider = localStubProvider
