import React, {useMemo, useState} from 'react'
import {Save, Zap} from 'lucide-react'
import {patchScripts} from '../../lib/storage'
import {isBroadPattern} from '../../lib/url-match'
import {DEFAULT_AUTORUN, hasErrors, normalizeAutoRun, validateDraft, type FieldErrors} from '../../lib/validation'
import type {AutoRunConfig, Script} from '../../lib/types'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {SelectField, TextField, Toggle} from '../../ui/Field'
import {useScripts, useSettings} from '../../ui/hooks'
import {EmptyState, Facts, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {useNav} from '../nav'

const DEBOUNCE_OPTIONS = [
  {value: String(60_000), label: 'At most once a minute'},
  {value: String(5 * 60_000), label: 'At most every 5 minutes'},
  {value: String(30 * 60_000), label: 'At most every 30 minutes'},
  {value: String(60 * 60_000), label: 'At most once an hour'}
]

/**
 * How this browser runs one script: on/off, tags, time limit, auto-run. The code, name
 * and URL pattern are not editable here or anywhere else: they come from the release
 * the Kantah published on LandCat web (ADR-0012).
 */
export default function ScriptOptions({id}: {id: string}) {
  const {value: scripts, loaded} = useScripts()
  const nav = useNav()
  const s = scripts.find((x) => x.id === id)
  if (!loaded) return <div className="h-40 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />
  if (!s)
    return (
      <div className="flex flex-col gap-3">
        <ViewHeader title="Run options" onBack={nav.back} />
        <EmptyState title="This script no longer exists">It may have been deleted in another window.</EmptyState>
      </div>
    )
  return <OptionsForm key={s.id} script={s} />
}

function OptionsForm({script}: {script: Script}) {
  const nav = useNav()
  const confirm = useConfirm()
  const toast = useToast()
  const {settings} = useSettings()

  const [tags, setTags] = useState(script.tags.join(', '))
  const [timeoutSec, setTimeoutSec] = useState(script.timeoutMs ? String(Math.round(script.timeoutMs / 1000)) : '')
  const [enabled, setEnabled] = useState(script.enabled)
  const [autoRun, setAutoRun] = useState<AutoRunConfig>(normalizeAutoRun(script.autoRun ?? DEFAULT_AUTORUN))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  const tagList = tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  const timeoutMs = timeoutSec.trim() ? Math.round(Number(timeoutSec) * 1000) : 0

  const dirty = useMemo(
    () =>
      tags !== script.tags.join(', ') ||
      timeoutMs !== script.timeoutMs ||
      enabled !== script.enabled ||
      JSON.stringify(autoRun) !== JSON.stringify(normalizeAutoRun(script.autoRun ?? DEFAULT_AUTORUN)),
    [tags, timeoutMs, enabled, autoRun, script]
  )

  async function onSave() {
    // The script's own name, pattern and code are checked with the new options, so
    // auto-run is refused for a missing or broad pattern exactly as before.
    const errs = validateDraft({...script, tags: tagList, timeoutMs, enabled, autoRun})
    setErrors(errs)
    if (hasErrors(errs)) {
      toast('err', 'Fix the highlighted fields before saving.')
      return
    }
    setSaving(true)
    try {
      await patchScripts([script.id], {tags: tagList, timeoutMs, enabled, autoRun})
      toast('ok', `Saved options for “${script.name}”.`)
      nav.back()
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  async function onToggleAutoRun(on: boolean) {
    if (!on) {
      setAutoRun({...autoRun, enabled: false})
      return
    }
    const p = script.urlPattern.trim()
    if (!p || isBroadPattern(p)) {
      setErrors({...errors, autoRun: !p ? 'This script has no URL pattern, so it cannot auto-run. Auto-run only works on pages the script names.' : 'This script’s URL pattern is too broad for auto-run. Ask your Kantah admin for a version with a specific host.'})
      return
    }
    const ok = await confirm({
      title: 'Turn on auto-run?',
      tone: 'warn',
      confirmLabel: 'Turn on auto-run',
      body: (
        <div className="flex flex-col gap-2">
          <p className="m-0">
            This script will start by itself whenever a page matching <code className="break-all text-fg">{p}</code> finishes loading.
          </p>
          <p className="m-0">
            Auto-run uses your logged-in session on that site. Scripts that validate, update or submit data will do so without a click unless you keep “Ask before
            running” on. Results appear in History.
          </p>
        </div>
      )
    })
    if (ok) {
      setErrors({...errors, autoRun: undefined})
      setAutoRun({...autoRun, enabled: true})
    }
  }

  async function onBack() {
    if (dirty && !(await confirm({title: 'Discard unsaved changes?', confirmLabel: 'Discard', tone: 'danger'}))) return
    nav.back()
  }

  return (
    <section aria-labelledby="opt-title" className="flex flex-col gap-4">
      <ViewHeader id="opt-title" title="Run options" onBack={onBack} />

      <div className="flex flex-col gap-1">
        <p className="m-0 text-[14px] font-semibold">{script.name}</p>
        <Facts items={[{label: 'Pages', value: <code className="break-all text-[12px] text-muted">{script.urlPattern || 'Any page you run it on'}</code>}]} />
        <p className="m-0 text-[12px] leading-snug text-muted">
          The code, name and pages come from your Kantah on LandCat web and can’t be changed here. These options only affect how this browser runs it.
        </p>
      </div>

      <Toggle
        label="Turned on"
        description="Scripts that are off stay in your library but can’t run and never run automatically."
        checked={enabled}
        onChange={(v) => {
          setEnabled(v)
          if (!v) setAutoRun({...autoRun, enabled: false})
        }}
      />

      <div className="grid grid-cols-2 gap-2">
        <TextField label="Tags" value={tags} onValue={setTags} placeholder="persil, export" hint="Comma-separated" error={errors.tags} />
        <TextField
          label="Time limit (seconds)"
          inputMode="numeric"
          value={timeoutSec}
          onValue={(v) => setTimeoutSec(v.replace(/[^\d]/g, ''))}
          error={errors.timeoutMs}
          placeholder={String(Math.round(settings.defaultTimeoutMs / 1000))}
          hint="Empty = default"
        />
      </div>

      <fieldset className="m-0 flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <legend className="inline-flex items-center gap-1 px-1 text-[12px] font-semibold text-muted">
          <Zap className="size-3" aria-hidden="true" />
          Auto-run
        </legend>
        <Toggle
          label="Run automatically on matching pages"
          description="Off by default. Needs a specific URL pattern."
          checked={autoRun.enabled}
          disabled={!enabled}
          onChange={onToggleAutoRun}
        />
        {errors.autoRun && (
          <p className="m-0 text-[12px] text-err" role="alert">
            {errors.autoRun}
          </p>
        )}
        {autoRun.enabled && (
          <div className="flex flex-col gap-2.5 border-t border-border pt-2.5">
            <Toggle
              label="Ask before running"
              description="Shows a Run / Skip prompt in the LandCat page panel instead of running immediately. Works on ATR/BPN pages, where the panel is available."
              checked={autoRun.requireConfirm}
              onChange={(v) => setAutoRun({...autoRun, requireConfirm: v})}
            />
            <Toggle
              label="Dry run"
              description="Only report what the script would change. Changes wrapped in LandCat.mutate are skipped; clicks and form submits are skipped."
              checked={autoRun.dryRun}
              onChange={(v) => setAutoRun({...autoRun, dryRun: v})}
            />
            <SelectField
              label="Frequency per tab"
              value={String(DEBOUNCE_OPTIONS.some((o) => o.value === String(autoRun.debounceMs)) ? autoRun.debounceMs : 60_000)}
              onValue={(v) => setAutoRun({...autoRun, debounceMs: Number(v)})}
              options={DEBOUNCE_OPTIONS}
            />
          </div>
        )}
      </fieldset>

      <div className="sticky -bottom-6 -mx-4 flex flex-wrap items-center gap-2 border-t border-border bg-bg/95 px-4 pt-3 pb-6 backdrop-blur-sm">
        <Button variant="primary" onClick={onSave} disabled={saving || !dirty}>
          <Save className="size-3.5" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save options'}
        </Button>
      </div>
    </section>
  )
}
