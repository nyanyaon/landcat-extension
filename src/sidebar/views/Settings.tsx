import React, {useEffect, useId, useRef, useState} from 'react'
import {Copy, Download, FileUp, LogOut, Monitor, Moon, Sun, Upload} from 'lucide-react'
import {auth} from '../../lib/auth'
import {parseBundle} from '../../lib/bundle'
import {validateSourceUrl} from '../../lib/import-scripts'
import {DIAGNOSTICS_KEY} from '../../lib/diagnostics'
import {send} from '../../lib/messages'
import {updateSettings} from '../../lib/settings'
import type {Settings as SettingsT, ThemePreference} from '../../lib/types'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {SelectField, TextAreaField, TextField, Toggle} from '../../ui/Field'
import {useConfirm} from '../../ui/Dialog'
import {useAccount, useEntitlement, useScripts, useSettings} from '../../ui/hooks'
import {Avatar, Disclosure} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {exportScripts} from '../download'
import {useNav} from '../nav'
import {LandcatAccountPanel} from './LandcatAccount'

function Section({title, description, children}: {title: string; description?: string; children: React.ReactNode}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 id={id} className="m-0 text-[14px] font-semibold">
          {title}
        </h3>
        {description && <p className="m-0 text-[12.5px] text-muted">{description}</p>}
      </div>
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-sheet)]">{children}</div>
    </section>
  )
}

const THEMES: Array<{value: ThemePreference; label: string; icon: typeof Sun}> = [
  {value: 'light', label: 'Light', icon: Sun},
  {value: 'dark', label: 'Dark', icon: Moon},
  {value: 'system', label: 'Match system', icon: Monitor}
]

export default function Settings() {
  const {settings, loaded} = useSettings()
  const {value: scripts} = useScripts()
  const nav = useNav()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const save = async (patch: Partial<SettingsT>) => {
    await updateSettings(patch)
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const preview = await parseBundle(await file.text(), scripts)
      nav.go({kind: 'bundle', preview, fileName: file.name})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    }
  }

  if (!loaded) return <div className="h-20 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />

  return (
    <div className="flex flex-col gap-6">
      <h2 className="m-0 text-[17px] font-semibold tracking-[-0.015em]">Settings</h2>

      <Section title="General">
        <div className="flex flex-col gap-2">
          <span id="theme-label" className="text-[12px] font-medium">
            Appearance
          </span>
          <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
            {THEMES.map(({value, label, icon: Icon}) => {
              const on = settings.theme === value
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => save({theme: value})}
                  className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                    on ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.1)]' : 'text-muted hover:text-fg'
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </div>
        </div>
        <Toggle
          label="Show the LandCat panel on ATR/BPN pages"
          description="A small panel appears on *.atrbpn.go.id pages that have a matching script. LandCat adds nothing to other websites."
          checked={settings.pageButtonEnabled}
          onChange={(v) => save({pageButtonEnabled: v})}
        />
        <SelectField
          label="Runs kept in History"
          value={String(settings.historyLimit)}
          onValue={(v) => save({historyLimit: Number(v)})}
          options={[50, 100, 200, 500].map((n) => ({value: String(n), label: `Last ${n} runs`}))}
        />
        <div>
          <Button size="sm" onClick={() => save({onboardingCompleted: false})}>
            Show the welcome screen again
          </Button>
        </div>
      </Section>

      <Section title="Script safety" description="Limits that apply to every script.">
        <SelectField
          label="Time limit per run"
          value={String(settings.defaultTimeoutMs)}
          onValue={(v) => save({defaultTimeoutMs: Number(v)})}
          options={[
            {value: String(30_000), label: '30 seconds'},
            {value: String(2 * 60_000), label: '2 minutes'},
            {value: String(5 * 60_000), label: '5 minutes'},
            {value: String(15 * 60_000), label: '15 minutes'},
            {value: String(30 * 60_000), label: '30 minutes'}
          ]}
        />
        <p className="m-0 -mt-2 text-[12px] leading-snug text-muted">A run that takes longer is stopped. Long BPN batches may need 15–30 minutes.</p>
        <Toggle
          label="Allow scripts to run automatically"
          description="Master switch. When off, no script starts by itself, whatever its own setting."
          checked={settings.autoRunGloballyEnabled}
          onChange={(v) => save({autoRunGloballyEnabled: v})}
        />
        {settings.autoRunGloballyEnabled && (
          <>
            <SelectField
              label="Automatic runs at the same time"
              value={String(settings.autoRunConcurrency)}
              onValue={(v) => save({autoRunConcurrency: Number(v)})}
              options={[1, 2, 3, 5].map((n) => ({value: String(n), label: String(n)}))}
            />
            <Toggle
              label="Notify me about automatic runs"
              description="Uses desktop notifications. Failures are always marked on the toolbar icon and in History."
              checked={settings.autoRunNotifications}
              onChange={async (v) => {
                if (v) {
                  const granted = await chrome.permissions.request({permissions: ['notifications']}).catch(() => false)
                  if (!granted) {
                    toast('err', 'Notifications weren’t allowed, so they stay off.')
                    return
                  }
                }
                await save({autoRunNotifications: v})
              }}
            />
          </>
        )}
      </Section>

      <Section title="Imports" description="Add scripts shared by your office, or move your library between browsers.">
        <div className="flex flex-col gap-2">
          <Button onClick={() => nav.go({kind: 'import'})} className="justify-start">
            <Download aria-hidden="true" />
            Import from a link
          </Button>
          <Button onClick={() => fileRef.current?.click()} className="justify-start">
            <FileUp aria-hidden="true" />
            Import from a file
          </Button>
          <Button onClick={() => exportScripts(scripts)} disabled={scripts.length === 0} className="justify-start">
            <Upload aria-hidden="true" />
            Export all scripts ({scripts.length})
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} aria-hidden="true" tabIndex={-1} />
        </div>
        <p className="m-0 text-[12px] leading-snug text-muted">Everything you import is shown for review before it’s installed.</p>
      </Section>

      <Section title="Akun LandCat" description="Skrip yang ditugaskan kepada Anda di LandCat, ditawarkan untuk ditinjau.">
        <LandcatAccountPanel />
      </Section>

      <Section title="Account">
        <AccountPanel />
      </Section>

      <Disclosure summary="Advanced" hint="for administrators">
        <h4 className="m-0 text-[13px] font-semibold">Catalog and trusted sources</h4>
        <CatalogSettings settings={settings} />
        <div className="h-px bg-border" />
        <h4 className="m-0 text-[13px] font-semibold">Run credits</h4>
        <EntitlementPanel />
        <div className="h-px bg-border" />
        <h4 className="m-0 text-[13px] font-semibold">Diagnostics</h4>
        <p className="m-0 text-[12px] leading-snug text-muted">
          LandCat keeps the last 50 technical events (status codes, hostnames, durations; no code, page content or full addresses) on this device. Nothing is sent anywhere. Copy
          them into a bug report if asked.
        </p>
        <Button
          size="sm"
          className="self-start"
          onClick={async () => {
            const r = await chrome.storage.local.get(DIAGNOSTICS_KEY)
            await navigator.clipboard.writeText(JSON.stringify({version: chrome.runtime.getManifest().version, events: r[DIAGNOSTICS_KEY] ?? []}, null, 2))
            toast('ok', 'Diagnostics copied.')
          }}
        >
          <Copy aria-hidden="true" />
          Copy diagnostics
        </Button>
      </Disclosure>

      <p className="m-0 text-center text-[12px] text-faint">LandCat {chrome.runtime.getManifest().version}</p>
    </div>
  )
}

function AccountPanel() {
  const {account, loaded} = useAccount()
  const status = useEntitlement()
  const nav = useNav()
  const confirm = useConfirm()
  const toast = useToast()
  if (!loaded) return <div className="h-10 animate-pulse rounded-lg bg-surface-2" />
  return (
    <div className="flex flex-col gap-3">
      {account ? (
        <div className="flex items-center gap-3">
          <Avatar name={account.name} size={36} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13.5px] font-semibold">{account.name}</span>
            <span className="truncate text-[12px] text-muted">
              {account.email} · {account.method === 'google' ? 'Google' : 'Email'}
            </span>
          </div>
          <Button
            size="sm"
            onClick={async () => {
              if (!(await confirm({title: 'Sign out?', body: 'Your scripts stay in this browser. You’ll need to sign in again to create new ones.', confirmLabel: 'Sign out'})))
                return
              await auth.signOut()
              toast('ok', 'Signed out.')
            }}
          >
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className="m-0 text-[13px] leading-relaxed text-muted">
            You’re using LandCat without an account. Installed scripts work fully. Sign in to create your own scripts and sync them across devices.
          </p>
          <Button variant="primary" className="self-start" onClick={() => nav.go({kind: 'signin'})}>
            Sign in
          </Button>
        </div>
      )}
      {auth.isStub && (
        <p className="m-0 text-[12px] leading-snug text-muted">Preview: accounts are local to this device until the LandCat account service is connected. Nothing is synced yet.</p>
      )}
      {status && (
        <div className="flex items-center gap-2 border-t border-border pt-3 text-[12.5px]">
          <span className="text-muted">Runs</span>
          <span className="font-medium">{status.kind === 'free' ? 'Free' : status.label}</span>
          {status.metered && status.balance != null && <Badge tone="accent">{status.balance} remaining</Badge>}
        </div>
      )}
    </div>
  )
}

function EntitlementPanel() {
  const status = useEntitlement()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  if (!status) return <div className="h-10 animate-pulse rounded-lg bg-surface-2" />

  async function redeem(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await send({type: 'entitlement:redeem', code})
      if (res.ok) {
        toast('ok', `Added ${res.amount} run${res.amount === 1 ? '' : 's'}.`)
        setCode('')
      } else toast('err', res.error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <span className="font-medium">{status.label}</span>
        {status.kind === 'dev-credits' && <Badge tone="err">Development only</Badge>}
        {status.metered && status.balance != null && <Badge tone="accent">{status.balance} remaining</Badge>}
        {status.reserved > 0 && <Badge>{status.reserved} in progress</Badge>}
      </div>
      {status.notice && <p className="m-0 text-[12px] leading-snug text-muted">{status.notice}</p>}
      {status.metered && <p className="m-0 text-[12px] text-muted">Only successful runs count. Failed, timed-out, cancelled, blocked and dry runs are free.</p>}
      {status.canRedeem && (
        <form onSubmit={redeem} className="flex items-end gap-1.5">
          <div className="flex-1">
            <TextField
              label={status.kind === 'dev-credits' ? 'Development code' : 'Top-up code'}
              mono
              inputMode="numeric"
              autoComplete="off"
              value={code}
              onValue={setCode}
              placeholder="0000-0000-0000-0000"
            />
          </div>
          <Button type="submit" variant="primary" disabled={busy || !code.trim()}>
            Redeem
          </Button>
        </form>
      )}
    </div>
  )
}

function CatalogSettings({settings}: {settings: SettingsT}) {
  const toast = useToast()
  const [catalogUrl, setCatalogUrl] = useState(settings.catalogUrl)
  const [origins, setOrigins] = useState(settings.trustedOrigins.join('\n'))
  const [keys, setKeys] = useState(settings.catalogKeys.length ? JSON.stringify(settings.catalogKeys, null, 2) : '')
  const [errors, setErrors] = useState<{url?: string; origins?: string; keys?: string}>({})

  useEffect(() => setCatalogUrl(settings.catalogUrl), [settings.catalogUrl])

  async function onSave(e: React.FormEvent) {
    e.preventDefault()
    const next: {url?: string; origins?: string; keys?: string} = {}
    let url = ''
    if (catalogUrl.trim()) {
      try {
        url = validateSourceUrl(catalogUrl).href
      } catch (err) {
        next.url = err instanceof Error ? err.message : String(err)
      }
    }
    const originList: string[] = []
    for (const line of origins.split('\n').map((l) => l.trim()).filter(Boolean)) {
      try {
        const u = validateSourceUrl(line)
        originList.push(u.origin)
      } catch {
        next.origins = `“${line}” is not an https:// origin.`
      }
    }
    let keyList: SettingsT['catalogKeys'] = []
    if (keys.trim()) {
      try {
        const parsed = JSON.parse(keys)
        if (!Array.isArray(parsed) || !parsed.every((k) => k && typeof k.keyId === 'string' && k.jwk && k.jwk.kty === 'EC' && k.jwk.crv === 'P-256'))
          throw new Error()
        keyList = parsed.map((k) => ({keyId: k.keyId, jwk: {kty: 'EC', crv: 'P-256', x: k.jwk.x, y: k.jwk.y}}))
      } catch {
        next.keys = 'Expected a JSON list like [{"keyId": "office-2026", "jwk": {"kty": "EC", "crv": "P-256", "x": "…", "y": "…"}}].'
      }
    }
    setErrors(next)
    if (Object.keys(next).length) return
    await updateSettings({catalogUrl: url, trustedOrigins: originList, catalogKeys: keyList})
    toast('ok', 'Catalog settings saved.')
  }

  return (
    <form onSubmit={onSave} className="flex flex-col gap-2.5">
      <TextField
        label="Catalog address"
        type="url"
        mono
        value={catalogUrl}
        onValue={setCatalogUrl}
        error={errors.url}
        placeholder="https://catalog.your-office.example"
        hint="Leave empty if you do not use a catalog. LandCat reads {address}/api/public/scripts."
      />
      <TextAreaField
        label="Trusted origins"
        value={origins}
        onValue={setOrigins}
        error={errors.origins}
        className="min-h-[56px] font-mono text-[12px]"
        placeholder="https://scripts.your-office.example"
        hint="One per line. Scripts from these origins are labelled “Trusted origin” instead of “Unsigned”. They are still reviewed before install."
      />
      <TextAreaField
        label="Catalog signing keys"
        value={keys}
        onValue={setKeys}
        error={errors.keys}
        spellCheck={false}
        className="min-h-[56px] font-mono text-[12px]"
        placeholder='[{"keyId": "office-2026", "jwk": {"kty": "EC", "crv": "P-256", "x": "…", "y": "…"}}]'
        hint="Public ECDSA P-256 keys from your catalog operator. Signed catalogs are verified; a bad signature blocks the whole catalog."
      />
      <Button type="submit" size="sm" className="self-start">
        Save catalog settings
      </Button>
    </form>
  )
}
