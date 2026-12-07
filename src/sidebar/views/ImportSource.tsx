import React, {useState} from 'react'
import {ArrowLeft, Link2, Store} from 'lucide-react'
import {catalogEndpoint, fetchCatalog} from '../../lib/catalog'
import {ErrorCode, LandCatError} from '../../lib/errors'
import {fetchImportCandidates, validateSourceUrl} from '../../lib/import-scripts'
import {getAllScripts} from '../../lib/storage'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {TextField} from '../../ui/Field'
import {useSettings} from '../../ui/hooks'
import {useNav} from '../nav'

/** Choose where to import from. Nothing is installed here — every path ends in the review screen. */
export default function ImportSource() {
  const nav = useNav()
  const {settings} = useSettings()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<'url' | 'catalog' | null>(null)
  const [error, setError] = useState<string | undefined>()
  const [catalogError, setCatalogError] = useState<string | undefined>()
  /** Origin whose fetch failed at the network level; offer a host-access grant. */
  const [blockedOrigin, setBlockedOrigin] = useState<{origin: string; retry: 'url' | 'catalog'} | null>(null)

  const isNetwork = (err: unknown) => err instanceof LandCatError && err.code === ErrorCode.IMPORT_NETWORK

  async function grantAndRetry() {
    if (!blockedOrigin) return
    // Called straight from the click so the permission prompt keeps the user gesture.
    const granted = await chrome.permissions.request({origins: [blockedOrigin.origin + '/*']}).catch(() => false)
    const retry = blockedOrigin.retry
    setBlockedOrigin(null)
    if (!granted) {
      ;(retry === 'url' ? setError : setCatalogError)('Access was not granted, so LandCat cannot read this source.')
      return
    }
    if (retry === 'url') void doFromUrl()
    else void fromCatalog()
  }

  async function fromUrl(e: React.FormEvent) {
    e.preventDefault()
    await doFromUrl()
  }

  async function doFromUrl() {
    setBusy('url')
    setBlockedOrigin(null)
    setError(undefined)
    try {
      const candidates = await fetchImportCandidates(url, {installed: await getAllScripts(), settings})
      nav.go({kind: 'review', candidates, origin: new URL(candidates[0].sourceUrl).origin})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      if (isNetwork(err)) setBlockedOrigin({origin: validateSourceUrl(url).origin, retry: 'url'})
    } finally {
      setBusy(null)
    }
  }

  async function fromCatalog() {
    setBusy('catalog')
    setCatalogError(undefined)
    setBlockedOrigin(null)
    try {
      const res = await fetchCatalog(settings.catalogUrl, {installed: await getAllScripts(), settings})
      if (res.candidates.length === 0) {
        setCatalogError('The catalog is empty.')
        return
      }
      nav.go({kind: 'review', candidates: res.candidates, origin: `${res.publisher ?? new URL(res.endpoint).hostname} (signature: ${res.signature})`})
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : String(err))
      if (isNetwork(err)) setBlockedOrigin({origin: catalogEndpoint(settings.catalogUrl).origin, retry: 'catalog'})
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="imp-title" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      <div className="flex items-center gap-2">
        <Button variant="ghost" onClick={nav.back} aria-label="Back">
          <ArrowLeft className="size-3.5" />
        </Button>
        <h2 id="imp-title" className="m-0 text-sm font-semibold">
          Import scripts
        </h2>
      </div>
      <p className="m-0 text-[12px] leading-relaxed text-muted">
        Imported code runs with your login on the sites it targets. You will see the full code, its source and a trust label before anything is saved.
      </p>

      <form onSubmit={fromUrl} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-2.5">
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
        <Button type="submit" variant="primary" className="self-start" disabled={busy !== null || !url.trim()}>
          {busy === 'url' ? 'Fetching…' : 'Fetch and review'}
        </Button>
      </form>

      {blockedOrigin && (
        <div className="flex flex-col gap-1.5 rounded-md border border-warn-border bg-surface p-2.5 text-[12px]">
          <p className="m-0">
            LandCat can read <span className="font-mono text-[11px]">{blockedOrigin.origin}</span> if you allow it. This only lets LandCat download from that
            address; nothing is installed until you review it.
          </p>
          <Button className="self-start" onClick={grantAndRetry}>
            Allow and retry
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-md border border-border bg-surface p-2.5">
        <h3 className="m-0 inline-flex items-center gap-1.5 text-[12px] font-semibold">
          <Store className="size-3.5 text-accent" aria-hidden="true" />
          From a catalog
        </h3>
        {settings.catalogUrl ? (
          <>
            <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
              <span className="break-all font-mono text-[11px] text-fg">{settings.catalogUrl}</span>
              {settings.catalogKeys.length > 0 ? <Badge tone="ok">{settings.catalogKeys.length} signing key(s)</Badge> : <Badge tone="warn">No signing keys</Badge>}
            </p>
            {catalogError && (
              <p className="m-0 text-[11px] text-err" role="alert">
                {catalogError}
              </p>
            )}
            <Button variant="primary" className="self-start" onClick={fromCatalog} disabled={busy !== null}>
              {busy === 'catalog' ? 'Loading catalog…' : 'Browse catalog'}
            </Button>
          </>
        ) : (
          <p className="m-0 text-[12px] leading-relaxed text-muted">
            No catalog is configured. If your office runs a LandCat catalog, add its address in{' '}
            <button type="button" className="cursor-pointer text-accent underline underline-offset-2" onClick={() => nav.go({kind: 'tab', tab: 'settings'})}>
              Settings
            </button>
            .
          </p>
        )}
      </div>
    </section>
  )
}
