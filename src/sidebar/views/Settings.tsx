import React, {useEffect, useState} from 'react'
import {Copy, Upload} from 'lucide-react'
import {validateSourceUrl} from '../../lib/import-scripts'
import {DIAGNOSTICS_KEY} from '../../lib/diagnostics'
import {send} from '../../lib/messages'
import {updateSettings} from '../../lib/settings'
import type {Settings as SettingsT} from '../../lib/types'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {SelectField, TextAreaField, TextField, Toggle} from '../../ui/Field'
import {useEntitlement, useScripts, useSettings} from '../../ui/hooks'
import {useToast} from '../../ui/Toast'
import {exportScripts} from '../download'

function Section({title, children}: {title: string; children: React.ReactNode}) {
  return (
    <section className="flex flex-col gap-2.5 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <h3 className="m-0 text-[12px] font-semibold">{title}</h3>
      {children}
    </section>
  )
}

export default function Settings() {
  const {settings, loaded} = useSettings()
  const {value: scripts} = useScripts()
  const toast = useToast()
  const save = async (patch: Partial<SettingsT>) => {
    await updateSettings(patch)
  }

  if (!loaded) return <div className="h-20 animate-pulse rounded-md border border-border bg-surface" aria-busy="true" />

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-0.5">
      <h2 className="sr-only">Settings</h2>
      <Section title="Runs and entitlement">
        <EntitlementPanel />
      </Section>

      <Section title="Running scripts">
        <SelectField
          label="Default time limit"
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
        <p className="m-0 -mt-1 text-[11px] text-muted">A run that exceeds its limit is stopped and reported as timed out. Long BPN batches may need 15–30 minutes.</p>
        <Toggle
          label="Show the LandCat panel on ATR/BPN pages"
          description="The floating panel appears only on *.atrbpn.go.id pages that have at least one enabled script matching them. LandCat injects nothing into other sites."
          checked={settings.pageButtonEnabled}
          onChange={(v) => save({pageButtonEnabled: v})}
        />
      </Section>

      <Section title="Auto-run">
        <Toggle
          label="Allow auto-run"
          description="Master switch. When off, no script starts by itself, whatever its own setting."
          checked={settings.autoRunGloballyEnabled}
          onChange={(v) => save({autoRunGloballyEnabled: v})}
        />
        <SelectField
          label="Auto-runs at the same time"
          value={String(settings.autoRunConcurrency)}
          onValue={(v) => save({autoRunConcurrency: Number(v)})}
          options={[1, 2, 3, 5].map((n) => ({value: String(n), label: String(n)}))}
        />
        <Toggle
          label="Desktop notifications for auto-run results"
          description="Asks the browser for notification permission. Failures are always marked on the toolbar icon and recorded in History."
          checked={settings.autoRunNotifications}
          onChange={async (v) => {
            if (v) {
              const granted = await chrome.permissions.request({permissions: ['notifications']}).catch(() => false)
              if (!granted) {
                toast('err', 'Notification permission was not granted.')
                return
              }
            }
            await save({autoRunNotifications: v})
          }}
        />
      </Section>

      <Section title="Catalog and trusted sources">
        <CatalogSettings settings={settings} />
      </Section>

      <Section title="Library">
        <SelectField
          label="Runs kept in history"
          value={String(settings.historyLimit)}
          onValue={(v) => save({historyLimit: Number(v)})}
          options={[50, 100, 200, 500].map((n) => ({value: String(n), label: String(n)}))}
        />
        <div className="flex flex-wrap gap-1.5">
          <Button onClick={() => exportScripts(scripts)} disabled={scripts.length === 0}>
            <Upload className="size-3.5" aria-hidden="true" />
            Export all scripts ({scripts.length})
          </Button>
          <Button onClick={() => save({onboardingCompleted: false})}>Show welcome again</Button>
        </div>
      </Section>

      <Section title="Diagnostics">
        <p className="m-0 text-[11px] text-muted">
          LandCat keeps the last 50 technical events (status codes, hostnames, durations — no code, page content or full URLs) on this device. Nothing is sent
          anywhere. Copy them into a bug report if asked.
        </p>
        <Button
          className="self-start"
          onClick={async () => {
            const r = await chrome.storage.local.get(DIAGNOSTICS_KEY)
            await navigator.clipboard.writeText(JSON.stringify({version: chrome.runtime.getManifest().version, events: r[DIAGNOSTICS_KEY] ?? []}, null, 2))
            toast('ok', 'Diagnostics copied.')
          }}
        >
          <Copy className="size-3.5" aria-hidden="true" />
          Copy diagnostics
        </Button>
        <p className="m-0 text-[11px] text-muted">LandCat {chrome.runtime.getManifest().version}</p>
      </Section>
    </div>
  )
}

function EntitlementPanel() {
  const status = useEntitlement()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  if (!status) return <div className="h-10 animate-pulse rounded-md bg-surface" />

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
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        <span className="font-medium">{status.label}</span>
        {status.kind === 'dev-credits' && <Badge tone="warn">Development only</Badge>}
        {status.metered && status.balance != null && <Badge tone="accent">{status.balance} remaining</Badge>}
        {status.reserved > 0 && <Badge>{status.reserved} in progress</Badge>}
      </div>
      {status.notice && <p className="m-0 text-[11px] leading-snug text-muted">{status.notice}</p>}
      {status.metered && <p className="m-0 text-[11px] text-muted">Only successful runs count. Failed, timed-out, cancelled, blocked and dry runs are free.</p>}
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
        className="min-h-[56px] font-mono text-[11px]"
        placeholder='[{"keyId": "office-2026", "jwk": {"kty": "EC", "crv": "P-256", "x": "…", "y": "…"}}]'
        hint="Public ECDSA P-256 keys from your catalog operator. Signed catalogs are verified; a bad signature blocks the whole catalog."
      />
      <Button type="submit" variant="primary" className="self-start">
        Save catalog settings
      </Button>
    </form>
  )
}
