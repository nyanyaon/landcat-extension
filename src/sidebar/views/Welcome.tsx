import React from 'react'
import {Crosshair, HardDrive, ListChecks, Play, ShieldCheck, Tag} from 'lucide-react'
import {updateSettings} from '../../lib/settings'
import {addSamples, SAMPLES} from '../../lib/samples'
import {getAllScripts} from '../../lib/storage'
import {SafetyTag} from '../../ui/badges'
import Button from '../../ui/Button'
import {useToast} from '../../ui/Toast'
import {useNav, useRunAction, useTarget} from '../nav'

/** First-run screen. Two sample scripts are already in the library to try. */
export default function Welcome() {
  const run = useRunAction()
  const nav = useNav()
  const toast = useToast()
  const target = useTarget()

  const complete = () => updateSettings({onboardingCompleted: true})

  async function tryStarter() {
    try {
      const find = async () => (await getAllScripts()).find((x) => x.source.kind === 'sample' && x.name === SAMPLES[0].name)
      let s = await find()
      if (!s) {
        await addSamples()
        s = await find()
      }
      await complete()
      if (!s) return
      await run(s)
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section aria-labelledby="welcome-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 pt-2">
        <h2 id="welcome-title" className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.02em] text-balance">
          Welcome to LandCat
        </h2>
        <p className="m-0 max-w-[42ch] text-[14px] leading-relaxed text-muted">
          Run small, checked automations on the ATR/BPN page you have open. For example, collect every row of the Surat Ukur list into a file.
        </p>
      </div>

      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        <Point icon={<Crosshair />} title="It always shows where it acts">
          The page above, <strong className="font-semibold text-fg">{target?.host || 'your current tab'}</strong>, is where a script runs. Switch tabs and it follows.
        </Point>
        <Point icon={<Tag />} title="Every script wears a tag">
          <span className="my-1 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5">
            <SafetyTag safety="read-only" size="sm" />
            <span>only reads the page</span>
            <SafetyTag safety="changes" size="sm" />
            <span>can update records</span>
          </span>
          Scripts that make changes ask you first, and you can dry run them to preview.
        </Point>
        <Point icon={<HardDrive />} title="Everything stays in this browser">
          No account needed to run scripts. Sign in only to create your own.
        </Point>
      </ul>

      <div className="flex flex-col gap-2">
        <Button variant="primary" size="lg" onClick={tryStarter}>
          <Play aria-hidden="true" />
          Try a safe test on this page
        </Button>
        <p className="m-0 flex items-center justify-center gap-1.5 text-[12px] text-muted">
          <ShieldCheck className="size-3.5 text-ok" aria-hidden="true" />
          Reads the page title and headings. Changes nothing.
        </p>
        <Button
          size="lg"
          className="mt-2"
          onClick={async () => {
            await complete()
            nav.go({kind: 'tab', tab: 'library'})
          }}
        >
          <ListChecks aria-hidden="true" />
          Go to my scripts
        </Button>
      </div>
    </section>
  )
}

function Point({icon, title, children}: {icon: React.ReactNode; title: string; children: React.ReactNode}) {
  return (
    <li className="flex gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted [&_svg]:size-4">{icon}</span>
      <div className="flex min-w-0 flex-col gap-1 pt-1">
        <p className="m-0 text-[14px] font-semibold">{title}</p>
        <div className="text-[13px] leading-relaxed text-muted">{children}</div>
      </div>
    </li>
  )
}
