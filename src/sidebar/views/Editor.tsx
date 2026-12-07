import React, {useEffect, useMemo, useState} from 'react'
import {ArrowLeft, FlaskConical, History as HistoryIcon, Play, Save, Trash2, Zap} from 'lucide-react'
import {deleteScript, getRestorePoints, saveScript, ValidationError} from '../../lib/storage'
import {isBroadPattern} from '../../lib/url-match'
import {DEFAULT_AUTORUN, hasErrors, LIMITS, normalizeAutoRun, validateDraft, type FieldErrors} from '../../lib/validation'
import type {AutoRunConfig, Script, ScriptDraft} from '../../lib/types'
import {TrustBadge} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {SelectField, TextAreaField, TextField, Toggle} from '../../ui/Field'
import {useSettings} from '../../ui/hooks'
import {useToast} from '../../ui/Toast'
import Cheatsheet from '../components/Cheatsheet'
import {useNav, useRunAction, useTarget} from '../nav'

const DEBOUNCE_OPTIONS = [
  {value: String(60_000), label: 'At most once a minute'},
  {value: String(5 * 60_000), label: 'At most every 5 minutes'},
  {value: String(30 * 60_000), label: 'At most every 30 minutes'},
  {value: String(60 * 60_000), label: 'At most once an hour'}
]

export default function Editor({draft}: {draft: ScriptDraft | Script}) {
  const nav = useNav()
  const target = useTarget()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()
  const {settings} = useSettings()
  const existing = 'revision' in draft ? (draft as Script) : null

  const [name, setName] = useState(draft.name)
  const [description, setDescription] = useState(draft.description)
  const [urlPattern, setUrlPattern] = useState(draft.urlPattern)
  const [code, setCode] = useState(draft.code)
  const [tags, setTags] = useState((draft.tags ?? []).join(', '))
  const [timeoutSec, setTimeoutSec] = useState(draft.timeoutMs ? String(Math.round(draft.timeoutMs / 1000)) : '')
  const [enabled, setEnabled] = useState(draft.enabled ?? true)
  const [autoRun, setAutoRun] = useState<AutoRunConfig>(normalizeAutoRun(draft.autoRun ?? DEFAULT_AUTORUN))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [restoreCount, setRestoreCount] = useState(0)

  useEffect(() => {
    if (existing) void getRestorePoints(existing.id).then((p) => setRestoreCount(p.length))
  }, [existing])

  const build = (): ScriptDraft => ({
    id: draft.id,
    name,
    description,
    urlPattern: urlPattern.trim(),
    code,
    enabled,
    tags: tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    timeoutMs: timeoutSec.trim() ? Math.round(Number(timeoutSec) * 1000) : 0,
    autoRun,
    source: draft.source
  })

  const dirty = useMemo(
    () =>
      name !== draft.name ||
      description !== draft.description ||
      urlPattern !== draft.urlPattern ||
      code !== draft.code ||
      enabled !== (draft.enabled ?? true) ||
      JSON.stringify(autoRun) !== JSON.stringify(normalizeAutoRun(draft.autoRun ?? DEFAULT_AUTORUN)),
    [name, description, urlPattern, code, enabled, autoRun, draft]
  )

  async function onSave() {
    const d = build()
    const errs = validateDraft(d)
    setErrors(errs)
    if (hasErrors(errs)) {
      toast('err', 'Fix the highlighted fields before saving.')
      return
    }
    setSaving(true)
    try {
      await saveScript(d)
      toast('ok', `Saved “${d.name.trim()}”.`)
      nav.back()
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fields)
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
    const p = urlPattern.trim()
    if (!p || isBroadPattern(p)) {
      setErrors({...errors, autoRun: !p ? 'Set a URL pattern first — auto-run only works on pages you name.' : 'Use a specific host in the URL pattern before enabling auto-run.'})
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

  async function onDelete() {
    if (!existing) return
    const ok = await confirm({title: `Delete “${existing.name}”?`, body: 'This cannot be undone. Export it first if you may need it again.', confirmLabel: 'Delete', tone: 'danger'})
    if (!ok) return
    await deleteScript(existing.id)
    toast('ok', `Deleted “${existing.name}”.`)
    nav.back()
  }

  async function onBack() {
    if (dirty && !(await confirm({title: 'Discard unsaved changes?', confirmLabel: 'Discard', tone: 'danger'}))) return
    nav.back()
  }

  const runTest = (dryRun: boolean) => run({id: draft.id, name: name || 'Unsaved draft', urlPattern, code, timeoutMs: build().timeoutMs}, {dryRun, trigger: 'editor-test', saved: false})

  return (
    <section aria-labelledby="ed-title" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" onClick={onBack} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="ed-title" className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
          {existing ? 'Edit script' : 'New script'}
        </h2>
        {existing && <span className="text-[11px] text-muted">rev {existing.revision}</span>}
      </div>

      {existing?.source.kind === 'remote' && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-2 text-[11px] text-muted">
          <TrustBadge trust={existing.source.trust} />
          <span className="min-w-0 break-all">
            From {existing.source.url}
            {existing.source.version ? ` · v${existing.source.version}` : ''}
          </span>
        </div>
      )}
      {existing?.source.kind === 'template' && (
        <p className="m-0 text-[11px] text-muted">
          From template “{existing.source.templateId}” v{existing.source.templateVersion}.
        </p>
      )}

      <TextField label="Name" value={name} onValue={setName} maxLength={LIMITS.name} error={errors.name} placeholder="e.g. Extract SU rows" />
      <TextField label="Description" value={description} onValue={setDescription} maxLength={LIMITS.description} error={errors.description} placeholder="What it does, in one line" />
      <div className="flex flex-col gap-1">
        <TextField
          label="URL pattern"
          mono
          value={urlPattern}
          onValue={setUrlPattern}
          error={errors.urlPattern}
          placeholder="*://dokumen.atrbpn.go.id/*"
          hint={
            <>
              Where the script belongs. <code>*</code> matches anything. Examples: <code>*://*.atrbpn.go.id/*</code>,{' '}
              <code>https://dokumen.atrbpn.go.id/DokumenPengukuran/*</code>. Leave empty for a script you run by hand anywhere.
            </>
          }
        />
        {target && !target.restricted && target.host && (
          <button
            type="button"
            className="w-fit cursor-pointer text-[11px] text-accent underline underline-offset-2"
            onClick={() => setUrlPattern(`*://${target.host}/*`)}
          >
            Use current site ({target.host})
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Tags" value={tags} onValue={setTags} placeholder="persil, export" hint="Comma-separated" />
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

      <TextAreaField
        label="Code"
        value={code}
        onValue={setCode}
        error={errors.code}
        spellCheck={false}
        className="min-h-[220px] resize-y font-mono text-[12px] leading-[1.5]"
        hint="Runs inside the page with your session. Use LandCat.* helpers; top-level await works; the returned value is shown as the result."
      />

      <Toggle
        label="Enabled"
        description="Disabled scripts stay in the library but are hidden from the page panel and never auto-run."
        checked={enabled}
        onChange={(v) => {
          setEnabled(v)
          if (!v) setAutoRun({...autoRun, enabled: false})
        }}
      />

      <fieldset className="m-0 flex flex-col gap-2.5 rounded-md border border-border p-2.5">
        <legend className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-muted">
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
          <p className="m-0 text-[11px] text-err" role="alert">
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
              description="Only report what the script would change. Templates skip server updates; clicks and form submits are skipped."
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

      <div className="sticky bottom-0 -mx-0.5 flex flex-wrap items-center gap-1.5 border-t border-border bg-bg px-0.5 pt-2.5 pb-0.5">
        <Button variant="primary" onClick={onSave} disabled={saving}>
          <Save className="size-3.5" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button onClick={() => runTest(false)} disabled={!code.trim()} title="Run the code in the editor on the current tab without saving">
          <Play className="size-3.5" aria-hidden="true" />
          Test on page
        </Button>
        <Button onClick={() => runTest(true)} disabled={!code.trim()} title="Run without changes: mutate(), clicks and submits are only reported">
          <FlaskConical className="size-3.5" aria-hidden="true" />
          Dry run
        </Button>
        {existing && restoreCount > 0 && (
          <Button variant="ghost" onClick={() => nav.go({kind: 'restore', script: existing})}>
            <HistoryIcon className="size-3.5" aria-hidden="true" />
            Versions ({restoreCount})
          </Button>
        )}
        {existing && (
          <Button variant="danger" className="ml-auto" onClick={onDelete} aria-label={`Delete ${existing.name}`}>
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>

      <Cheatsheet />
    </section>
  )
}
