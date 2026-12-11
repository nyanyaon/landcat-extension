import React, {useId, useState} from 'react'
import {Copy, Monitor, Moon, Sun, Upload} from 'lucide-react'
import {DIAGNOSTICS_KEY} from '../../lib/diagnostics'
import {send} from '../../lib/messages'
import {updateSettings} from '../../lib/settings'
import type {Settings as SettingsT, ThemePreference} from '../../lib/types'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {SelectField, TextField, Toggle} from '../../ui/Field'
import {useEntitlement, useScripts, useSettings} from '../../ui/hooks'
import {Disclosure} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {exportScripts} from '../download'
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
  const toast = useToast()
  const save = async (patch: Partial<SettingsT>) => {
    await updateSettings(patch)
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

      <Section title="Akun LandCat" description="Satu-satunya sumber skrip: yang Anda pasang di Script Tersedia pada LandCat web, terpasang di sini saat sinkron.">
        <LandcatAccountPanel />
      </Section>

      <Section title="Library" description="Keep a copy of your installed scripts for your records.">
        <Button onClick={() => exportScripts(scripts)} disabled={scripts.length === 0} className="justify-start">
          <Upload aria-hidden="true" />
          Export all scripts ({scripts.length})
        </Button>
        <p className="m-0 text-[12px] leading-snug text-muted">An export can’t be imported back. Scripts are installed only from your LandCat account.</p>
        <RunsSummary />
      </Section>

      <Disclosure summary="Advanced" hint="for administrators">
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

function RunsSummary() {
  const status = useEntitlement()
  if (!status) return <div className="h-6 animate-pulse rounded-lg bg-surface-2" />
  return (
    <div className="flex items-center gap-2 text-[12.5px]">
      <span className="text-muted">Runs</span>
      <span className="font-medium">{status.kind === 'free' ? 'Free' : status.label}</span>
      {status.metered && status.balance != null && <Badge tone="accent">{status.balance} remaining</Badge>}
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
