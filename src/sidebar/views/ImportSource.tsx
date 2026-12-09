import React, {useState} from 'react'
import {ArrowLeft, Link2} from 'lucide-react'
import {ErrorCode, LandCatError} from '../../lib/errors'
import {fetchImportCandidates, validateSourceUrl} from '../../lib/import-scripts'
import {getAllScripts} from '../../lib/storage'
import Button from '../../ui/Button'
import {TextField} from '../../ui/Field'
import {useSettings} from '../../ui/hooks'
import {useNav} from '../nav'

/** Choose where to import from. Nothing is installed here — every path ends in the review screen. */
export default function ImportSource() {
  const nav = useNav()
  const {settings} = useSettings()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  /** Origin whose fetch failed at the network level; offer a host-access grant. */
  const [blockedOrigin, setBlockedOrigin] = useState<string | null>(null)

  const isNetwork = (err: unknown) => err instanceof LandCatError && err.code === ErrorCode.IMPORT_NETWORK

  async function grantAndRetry() {
    if (!blockedOrigin) return
    // Called straight from the click so the permission prompt keeps the user gesture.
    const granted = await chrome.permissions.request({origins: [blockedOrigin + '/*']}).catch(() => false)
    setBlockedOrigin(null)
    if (!granted) {
      setError('Access was not granted, so LandCat cannot read this source.')
      return
    }
    void doFromUrl()
  }

  async function fromUrl(e: React.FormEvent) {
    e.preventDefault()
    await doFromUrl()
  }

  async function doFromUrl() {
    setBusy(true)
    setBlockedOrigin(null)
    setError(undefined)
    try {
      const candidates = await fetchImportCandidates(url, {installed: await getAllScripts(), settings})
      nav.go({kind: 'review', candidates, origin: new URL(candidates[0].sourceUrl).origin})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      if (isNetwork(err)) setBlockedOrigin(validateSourceUrl(url).origin)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="imp-title" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" className="-ml-1.5 !w-8 !px-0" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="imp-title" className="m-0 text-sm font-semibold">
          Import scripts
        </h2>
      </div>
      <p className="m-0 text-[12px] leading-relaxed text-muted">
        Imported code runs with your login on the sites it targets. You will see the full code, its source and a trust label before anything is saved. Scripts assigned to you by your Kantah arrive through Akun LandCat in Settings, not here.
      </p>

      <form onSubmit={fromUrl} className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-2.5">
        <h3 className="m-0 inline-flex items-center gap-1.5 text-[12px] font-semibold">
          <Link2 className="size-3.5 text-accent" aria-hidden="true" />
          From a link
        </h3>
        <TextField
          label="Script or list URL"
          type="url"
          mono
          required
          value={url}
          onValue={setUrl}
          error={error}
          placeholder="https://example.org/scripts/export-su.js"
          hint="HTTPS only (http://localhost is allowed for development). Accepts raw .js, {script:{…}} or {scripts:[…]}; up to 1 MB and 100 scripts."
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" variant="primary" className="self-start" disabled={busy || !url.trim()}>
          {busy ? 'Fetching…' : 'Fetch and review'}
        </Button>
      </form>

      {blockedOrigin && (
        <div className="flex flex-col gap-1.5 rounded-md border border-warn-border bg-surface p-2.5 text-[12px]">
          <p className="m-0">
            LandCat can read <span className="font-mono text-[12px]">{blockedOrigin}</span> if you allow it. This only lets LandCat download from that
            address; nothing is installed until you review it.
          </p>
          <Button className="self-start" onClick={grantAndRetry}>
            Allow and retry
          </Button>
        </div>
      )}

    </section>
  )
}
