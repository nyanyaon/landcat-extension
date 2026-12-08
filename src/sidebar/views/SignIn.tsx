import React, {useState} from 'react'
import {Cloud, FolderLock, Mail, Save} from 'lucide-react'
import {auth, AuthError, validateEmail, type SignInMethod} from '../../lib/auth'
import Button from '../../ui/Button'
import {TextField} from '../../ui/Field'
import {Notice, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {useNav} from '../nav'

function GoogleMark() {
  // Google "G" mark, four brand colours, as required by its sign-in guidelines.
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  )
}

export default function SignIn({next}: {next?: 'create'}) {
  const nav = useNav()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<SignInMethod | null>(null)

  async function signIn(method: SignInMethod) {
    if (method === 'email') {
      const err = validateEmail(email)
      setError(err ?? undefined)
      if (err) return
    }
    setBusy(method)
    try {
      const account = await auth.signIn(method, method === 'email' ? email : undefined)
      toast('ok', `Signed in as ${account.email}.`)
      if (next === 'create') nav.replace({kind: 'create'})
      else nav.back()
    } catch (err) {
      if (err instanceof AuthError) setError(err.message)
      else toast('err', 'Sign-in didn’t work. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="signin-title" className="flex flex-col gap-5">
      <ViewHeader title="" onBack={nav.back} />
      <div className="-mt-3 flex flex-col gap-1.5">
        <h2 id="signin-title" className="m-0 text-[21px] leading-tight font-semibold tracking-[-0.02em]">
          {next === 'create' ? 'Sign in to create scripts' : 'Sign in to LandCat'}
        </h2>
        <p className="m-0 text-[13.5px] leading-relaxed text-muted">An account is optional. It adds:</p>
      </div>

      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        <Value icon={<Save />} title="Save your own scripts">
          Create automations with a guided, safety-checked setup.
        </Value>
        <Value icon={<Cloud />} title="Sync across devices">
          Your private scripts follow you to any browser you sign in to.
        </Value>
        <Value icon={<FolderLock />} title="Manage private automations">
          Keep your own scripts separate from shared templates.
        </Value>
      </ul>

      <div className="flex flex-col gap-3">
        <Button size="lg" onClick={() => signIn('google')} disabled={!!busy}>
          <GoogleMark />
          {busy === 'google' ? 'Signing in…' : 'Continue with Google'}
        </Button>
        <div className="flex items-center gap-3 text-[12px] text-faint" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          or
          <span className="h-px flex-1 bg-border" />
        </div>
        <form
          className="flex flex-col gap-2.5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void signIn('email')
          }}
        >
          <TextField label="Email" type="email" autoComplete="email" value={email} onValue={(v) => (setEmail(v), setError(undefined))} error={error} placeholder="name@atrbpn.go.id" />
          <Button type="submit" variant="primary" size="lg" disabled={!!busy}>
            <Mail aria-hidden="true" />
            {busy === 'email' ? 'Signing in…' : 'Continue with email'}
          </Button>
        </form>
      </div>

      {auth.isStub && (
        <Notice title="Preview sign-in">
          The LandCat account service isn’t connected yet. Signing in here creates a local account on this device only. Nothing is verified, sent, or synced.
        </Notice>
      )}

      <p className="m-0 text-center text-[12px] text-muted">Templates and your installed scripts work without an account.</p>
    </section>
  )
}

function Value({icon, title, children}: {icon: React.ReactNode; title: string; children: React.ReactNode}) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent [&_svg]:size-4">{icon}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 text-[13.5px] font-semibold">{title}</p>
        <p className="m-0 text-[12.5px] leading-snug text-muted">{children}</p>
      </div>
    </li>
  )
}
