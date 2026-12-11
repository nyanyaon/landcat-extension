import React from 'react'
import {Building2, Crosshair, Link2, ListChecks, Tag} from 'lucide-react'
import {updateSettings} from '../../lib/settings'
import {SafetyTag} from '../../ui/badges'
import Button from '../../ui/Button'
import {useNav, useTarget} from '../nav'

/** First-run screen. Scripts arrive only from the paired LandCat account, so the first step is pairing. */
export default function Welcome() {
  const nav = useNav()
  const target = useTarget()

  const complete = () => updateSettings({onboardingCompleted: true})

  return (
    <section aria-labelledby="welcome-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 pt-2">
        <h2 id="welcome-title" className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.02em] text-balance">
          Welcome to LandCat
        </h2>
        <p className="m-0 max-w-[42ch] text-[14px] leading-relaxed text-muted">
          Run the automations your Kantah assigned to you on the ATR/BPN page you have open. For example, collect every row of the Surat Ukur list into a file.
        </p>
      </div>

      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        <Point icon={<Building2 />} title="Scripts come from your Kantah">
          Your Kantah admin publishes and assigns scripts on LandCat web. Connect this browser to your LandCat account to receive them. You review each one before it is installed.
        </Point>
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
      </ul>

      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          size="lg"
          onClick={async () => {
            await complete()
            nav.go({kind: 'landcat'})
          }}
        >
          <Link2 aria-hidden="true" />
          Hubungkan akun LandCat
        </Button>
        <Button
          size="lg"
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
