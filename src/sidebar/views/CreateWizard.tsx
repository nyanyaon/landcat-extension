// Guided creation of a custom script (signed-in only):
//   1 Name · 2 Target website · 3 What to automate · 4 Safety review · 5 Dry run
// The script can be saved turned on only after a successful dry run.

import React, {useMemo, useState} from 'react'
import {ArrowLeft, ArrowRight, Check, FileSpreadsheet, FlaskConical, Globe, Lock, MousePointerClick, ScanText, Square, Timer} from 'lucide-react'
import {codeSafety, patternSite} from '../../lib/safety'
import {saveScript} from '../../lib/storage'
import {isBroadPattern} from '../../lib/url-match'
import {LIMITS, validateDraft} from '../../lib/validation'
import type {RunRecord} from '../../lib/types'
import {SafetyTag, StatusStamp} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {TextAreaField, TextField} from '../../ui/Field'
import {formatResult} from '../../ui/format'
import {Disclosure, Notice, Steps, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import Cheatsheet from '../components/Cheatsheet'
import {useNav, useRunAction, useTarget} from '../nav'

const STEPS = ['Name your script', 'Choose the target website', 'Describe what to automate', 'Review safety', 'Test with a dry run']

type Start = 'read' | 'table' | 'change' | 'blank'

const STARTS: Array<{id: Start; title: string; text: string; icon: typeof ScanText; code: string}> = [
  {
    id: 'read',
    title: 'Read something from the page',
    text: 'Pick up values, like a number or a name.',
    icon: ScanText,
    code: "// Read values from the page and return them.\nconst title = document.title\nreturn {title}\n"
  },
  {
    id: 'table',
    title: 'Collect a table into a file',
    text: 'Save the rows of a list as a file.',
    icon: FileSpreadsheet,
    code: "// Collect the first table on the page and download it.\nconst rows = LandCat.getTable('table')\nLandCat.download('rows.json', rows)\nreturn {rows: rows.length}\n"
  },
  {
    id: 'change',
    title: 'Fill in or click on the page',
    text: 'Enter values or press buttons for you.',
    icon: MousePointerClick,
    code: "// Click a button on the page. A dry run only reports the click.\nLandCat.click('#save')\nreturn 'done'\n"
  },
  {id: 'blank', title: 'Start from scratch', text: 'Write the steps yourself.', icon: Square, code: '// Write your steps here. The returned value is shown as the result.\nreturn null\n'}
]

type Site = 'here' | 'bpn' | 'custom'

export default function CreateWizard() {
  const nav = useNav()
  const target = useTarget()
  const run = useRunAction()
  const confirm = useConfirm()
  const toast = useToast()

  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('')
  const hereHost = target && !target.restricted && target.host ? target.host : ''
  const [site, setSite] = useState<Site>(hereHost ? 'here' : 'bpn')
  const [customPattern, setCustomPattern] = useState('')
  const [start, setStart] = useState<Start | null>(null)
  const [steps, setSteps] = useState('')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [test, setTest] = useState<{state: 'idle' | 'running' | 'done'; record?: RunRecord; error?: string}>({state: 'idle'})
  const [saving, setSaving] = useState(false)

  const urlPattern = site === 'here' ? `*://${hereHost}/*` : site === 'bpn' ? '*://*.atrbpn.go.id/*' : customPattern.trim()
  const fullCode = useMemo(() => {
    const note = steps.trim() ? steps.trim().split('\n').map((l) => `// ${l}`).join('\n') + '\n' : ''
    return note + code
  }, [steps, code])
  const safety = codeSafety(code)
  const dirty = !!(name || purpose || steps || code)

  function next() {
    const d = validateDraft({name, description: purpose, urlPattern, code: code || 'return null'})
    let e: Record<string, string | undefined> = {}
    if (step === 0) e = {name: d.name, description: d.description}
    if (step === 1) e = {urlPattern: site === 'custom' && !urlPattern ? 'Enter the address the script is for.' : d.urlPattern}
    if (step === 2) e = {start: start ? undefined : 'Choose how the script starts.', code: start && !code.trim() ? 'The steps can’t be empty.' : undefined}
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  async function leave() {
    if (dirty && !(await confirm({title: 'Discard this script?', body: 'What you entered so far is not saved.', confirmLabel: 'Discard', tone: 'danger'}))) return
    nav.back()
  }

  async function dryRun() {
    setTest({state: 'running'})
    const started = await run({name: name || 'New script', urlPattern, code: fullCode}, {dryRun: true, trigger: 'editor-test', saved: false, openRun: false})
    if (!started) {
      setTest({state: 'idle'})
      return
    }
    try {
      const record = await started.done
      setTest({state: 'done', record})
    } catch (err) {
      setTest({state: 'done', error: err instanceof Error ? err.message : String(err)})
    }
  }

  async function save(enabled: boolean) {
    setSaving(true)
    try {
      const s = await saveScript({name, description: purpose, urlPattern, code: fullCode, enabled, autoRun: {enabled: false}, source: {kind: 'local'}})
      toast('ok', enabled ? `“${s.name}” is ready to run.` : `Saved “${s.name}”. It’s turned off until you turn it on.`)
      nav.replace({kind: 'script', id: s.id})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const passed = test.state === 'done' && test.record?.status === 'success'

  return (
    <section aria-labelledby="wiz-title" className="flex flex-col gap-5">
      <ViewHeader title="Create script" onBack={leave}>
        <span className="text-[12px] text-muted tabular-nums">
          Step {step + 1} of {STEPS.length}
        </span>
      </ViewHeader>
      <Steps steps={STEPS} current={step} />

      <div key={step} className="flex animate-rise flex-col gap-4">
        <h2 id="wiz-title" className="m-0 text-[19px] leading-tight font-semibold tracking-[-0.02em]">
          {STEPS[step]}
        </h2>

        {step === 0 && (
          <>
            <TextField label="Name" value={name} onValue={setName} maxLength={LIMITS.name} error={errors.name} placeholder="e.g. Export Persil list" autoFocus />
            <TextField
              label="What it’s for (optional)"
              value={purpose}
              onValue={setPurpose}
              maxLength={200}
              error={errors.description}
              placeholder="One line your colleagues will understand"
              hint="Shown under the name in your script list."
            />
          </>
        )}

        {step === 1 && (
          <>
            <p className="m-0 -mt-2 text-[13px] leading-relaxed text-muted">The script will only be offered, and only run without a warning, on this website.</p>
            <div role="radiogroup" aria-label="Target website" className="flex flex-col gap-2">
              {hereHost && (
                <Choice checked={site === 'here'} onSelect={() => setSite('here')} icon={<Globe />} title="The page I have open" text={hereHost} />
              )}
              <Choice checked={site === 'bpn'} onSelect={() => setSite('bpn')} icon={<Globe />} title="Any ATR/BPN page" text="atrbpn.go.id and its subdomains" />
              <Choice checked={site === 'custom'} onSelect={() => setSite('custom')} icon={<Globe />} title="A specific address" text="For advanced use" />
            </div>
            {site === 'custom' && (
              <TextField
                label="Address pattern"
                mono
                value={customPattern}
                onValue={setCustomPattern}
                error={errors.urlPattern}
                placeholder="https://dokumen.atrbpn.go.id/DokumenPengukuran/*"
                hint={
                  <>
                    <code>*</code> matches anything. Example: <code>*://dokumen.atrbpn.go.id/*</code>
                  </>
                }
                autoFocus
              />
            )}
            {site !== 'custom' && errors.urlPattern && <p className="m-0 text-[12px] text-err">{errors.urlPattern}</p>}
            {site === 'custom' && urlPattern && isBroadPattern(urlPattern) && (
              <Notice title="This matches many websites">LandCat will ask before every run. Name one website if you can.</Notice>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div role="radiogroup" aria-label="How the script starts" className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
              {STARTS.map((s) => (
                <Choice
                  key={s.id}
                  compact
                  checked={start === s.id}
                  onSelect={() => {
                    setStart(s.id)
                    if (!code.trim() || STARTS.some((x) => x.code === code)) setCode(s.code)
                  }}
                  icon={<s.icon />}
                  title={s.title}
                  text={s.text}
                />
              ))}
            </div>
            {errors.start && <p className="m-0 text-[12px] text-err">{errors.start}</p>}
            <TextAreaField
              label="Describe the steps in your own words"
              value={steps}
              onValue={setSteps}
              placeholder={'e.g. Open each row in the Persil list\nand copy the NIB and luas into a file.'}
              className="min-h-[84px] resize-y"
              hint="Saved with the script as a note, so whoever maintains it knows what it should do."
            />
            {start && (
              <Disclosure summary="Script steps (JavaScript)" defaultOpen={start === 'blank'} hint={code.split('\n').length + ' lines'}>
                <TextAreaField
                  label="Code"
                  value={code}
                  onValue={setCode}
                  error={errors.code}
                  spellCheck={false}
                  className="min-h-[180px] resize-y font-mono text-[12px] leading-[1.55]"
                  hint="Runs inside the page with your session. Use the LandCat helpers below."
                />
                <Cheatsheet />
              </Disclosure>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-sheet)]">
              <div className="flex items-center gap-2">
                <SafetyTag safety={safety} />
                <span className="text-[12px] text-muted">detected from the steps</span>
              </div>
              <p className="m-0 text-[13px] leading-relaxed">
                {safety === 'changes'
                  ? 'This script can change data on the website: it clicks, fills in, submits or sends changes. Every run will ask you to confirm, and you can always dry run it first.'
                  : 'This script only reads the page. It won’t change website data.'}
              </p>
            </div>
            <ul className="m-0 flex list-none flex-col gap-0 p-0 text-[13px]">
              <Permission icon={<Globe />} title={`Runs on ${patternSite(urlPattern)}`}>
                Uses your logged-in session there, exactly as if you clicked yourself.
              </Permission>
              <Permission icon={<Lock />} title="Asks the browser for access the first time">
                LandCat requests access to that website once, when you first run the script.
              </Permission>
              <Permission icon={<Timer />} title="Only runs when you press Run">
                Automatic running stays off. You can turn it on later in the script’s settings.
              </Permission>
            </ul>
          </>
        )}

        {step === 4 && (
          <>
            <p className="m-0 -mt-2 text-[13px] leading-relaxed text-muted">
              A dry run tries the script on {target?.host ? <strong className="font-semibold text-fg">{target.host}</strong> : 'the page you have open'} without changing anything. Clicks,
              form submits and changes are only reported.
            </p>
            <Button size="lg" variant={passed ? 'secondary' : 'primary'} onClick={dryRun} disabled={test.state === 'running'}>
              <FlaskConical aria-hidden="true" />
              {test.state === 'running' ? 'Running dry run…' : test.state === 'done' ? 'Dry run again' : 'Start dry run'}
            </Button>
            <div aria-live="polite">
              {test.state === 'done' && test.record && (
                <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-sheet)]">
                  <div className="flex items-center gap-2">
                    <StatusStamp status={test.record.status} dryRun />
                    <span className="text-[12px] text-muted">{test.record.targetHost}</span>
                  </div>
                  {passed ? (
                    <>
                      <p className="m-0 text-[13px]">The dry run worked. Here’s what the script returned:</p>
                      <pre className="m-0 max-h-40 overflow-auto rounded-lg border border-border bg-bg p-2.5 font-mono text-[11.5px] leading-[1.55] whitespace-pre-wrap">
                        {formatResult(test.record.result)}
                      </pre>
                    </>
                  ) : (
                    <p className="m-0 text-[13px] text-err">{test.record.error || 'The dry run didn’t finish.'} Go back to change the steps, or open the right page and try again.</p>
                  )}
                </div>
              )}
              {test.state === 'done' && test.error && <Notice tone="err" title="The dry run couldn’t start">{test.error}</Notice>}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        {step < STEPS.length - 1 ? (
          <div className="flex gap-2">
            {step > 0 && (
              <Button size="lg" variant="ghost" onClick={() => setStep(step - 1)}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
            )}
            <Button size="lg" variant="primary" className="flex-1" onClick={next}>
              Continue
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <>
            <Button size="lg" variant="primary" onClick={() => save(true)} disabled={!passed || saving}>
              <Check aria-hidden="true" />
              Save and turn on
            </Button>
            {!passed && <p className="m-0 text-center text-[12px] text-muted">Run a successful dry run to turn the script on.</p>}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setStep(step - 1)}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
              <Button variant="ghost" className="ml-auto" onClick={() => save(false)} disabled={saving}>
                Save turned off
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function Choice({checked, onSelect, icon, title, text, compact}: {checked: boolean; onSelect: () => void; icon: React.ReactNode; title: string; text: string; compact?: boolean}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-surface text-left ${
        compact ? 'px-3 py-3' : 'px-3.5 py-3'
      } ${checked ? 'border-accent-fill bg-accent-soft/50 shadow-[0_0_0_1px_var(--color-accent-fill)]' : 'border-border-strong hover:bg-surface-2'}`}
    >
      <span className={`mt-px grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4 ${checked ? 'bg-accent-fill text-white' : 'bg-surface-2 text-muted'}`}>{icon}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13.5px] leading-snug font-semibold">{title}</span>
        <span className="text-[12px] leading-snug break-words text-muted">{text}</span>
      </span>
    </button>
  )
}

function Permission({icon, title, children}: {icon: React.ReactNode; title: string; children: React.ReactNode}) {
  return (
    <li className="flex items-start gap-3 border-t border-border py-3 first:border-t-0">
      <span className="mt-px grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted [&_svg]:size-4">{icon}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 font-semibold">{title}</p>
        <p className="m-0 text-[12.5px] leading-snug text-muted">{children}</p>
      </div>
    </li>
  )
}
