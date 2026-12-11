// "Akun LandCat": pairing this browser with a LandCat account and the library
// it syncs (ADR-0012). Copy is Indonesian, like the LandCat web app it pairs with.

import React, {useId, useState} from 'react'
import {Check, CircleSlash, Clock, Copy, KeyRound, Link2, ListChecks, Loader2, RefreshCw, Unlink} from 'lucide-react'
import {send, type PublicPairing} from '../../lib/messages'
import {normalizePairingCode, PAIRING_TTL_MS, splitPairingCode} from '../../lib/landcat/pairing'
import {requestLandcatConsent} from '../../lib/landcat/consent'
import {reviewSummary, type LinkHealth} from '../../lib/landcat/health'
import type {LibraryDiff} from '../../lib/landcat/sync'
import type {LibrarySnapshot, LinkState} from '../../lib/landcat/store'
import {updateSettings} from '../../lib/settings'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {SelectField, TextField, Toggle} from '../../ui/Field'
import {useSettings} from '../../ui/hooks'
import {Disclosure, Facts, Notice, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {hostOf, LANDCAT_ORIGINS, LinkHealthBadge, useLinkActions, useLinkHealth} from '../components/LinkStatus'
import {useNav} from '../nav'

const ORIGINS = LANDCAT_ORIGINS

/** Short Indonesian explanation for every code the pairing and sync can end with. */
export function describeLinkError(code: string | null | undefined): string {
  switch (code) {
    case 'INVALID_CODE':
      return 'Kode tidak dikenali. Periksa lagi keenam karakternya.'
    case 'CODE_MISMATCH':
      return 'Kode tidak cocok dengan yang tampil di halaman LandCat. Setelah lima kali salah, kode ini tidak berlaku lagi.'
    case 'PAIRING_NOT_FOUND':
    case 'PAIRING_STATE':
      return 'Kode tidak ditemukan atau sudah kedaluwarsa (berlaku 5 menit). Mulai lagi dari halaman Extension Saya di LandCat.'
    case 'PAIRING_REJECTED':
      return 'Permintaan ini ditolak di halaman LandCat.'
    case 'PAIRING_TIMEOUT':
      return 'Persetujuan tidak datang dalam 5 menit. Mulai lagi dari halaman Extension Saya di LandCat.'
    case 'PKCE_MISMATCH':
    case 'INVALID_CHALLENGE':
      return 'Verifikasi perangkat gagal. Mulai lagi dari halaman Extension Saya di LandCat.'
    case 'CONSENT_REQUIRED':
      return 'Firefox belum mengizinkan extension mengirim data ke LandCat. Pilih Hubungkan dan izinkan, atau aktifkan di about:addons → LandCat → Izin.'
    case 'NOT_VERIFIED':
      return 'Akun LandCat ini belum diverifikasi admin Kantah.'
    case 'NETWORK':
    case 'TIMEOUT':
      return 'LandCat tidak bisa dihubungi. Periksa koneksi internet, lalu coba lagi.'
    case 'HASH_MISMATCH':
      return 'Isi sebagian skrip tidak cocok dengan sidik SHA-256-nya. Skrip itu tidak ditawarkan; skrip lain tetap bisa ditinjau.'
    case 'SIGNATURE_INVALID':
    case 'SIGNATURE_MISSING':
      return 'Daftar skrip dari LandCat tidak lolos pemeriksaan tanda tangan, jadi tidak ada yang ditawarkan. Skrip yang sudah terpasang tetap bisa dijalankan. Laporkan ke admin Kantah.'
    case 'SIGNATURE_UNKNOWN_KEY':
      return 'Daftar skrip ditandatangani dengan kunci yang tidak dikenal versi extension ini. Skrip yang sudah terpasang tetap bisa dijalankan. Perbarui extension, atau laporkan ke admin Kantah.'
    case 'EXTENSION_OUTDATED':
      return 'Versi extension ini sudah tidak didukung LandCat.'
    case 'INVALID_RESPONSE':
      return 'Jawaban LandCat tidak bisa dibaca.'
    case 'DEVICE_REVOKED':
    case 'UNAUTHENTICATED':
      return 'Akses perangkat ini sudah dicabut dari akun LandCat.'
    default:
      if (code && /^HTTP_\d{3}$/.test(code)) return `Server LandCat menjawab HTTP ${code.slice(5)}. Coba lagi nanti.`
      return 'Terjadi kesalahan. Coba lagi.'
  }
}

const RETRYABLE = new Set(['NETWORK', 'TIMEOUT', 'INVALID_RESPONSE', 'CONSENT_REQUIRED'])
const retryable = (code: string | null) => !!code && (RETRYABLE.has(code) || /^HTTP_5\d\d$/.test(code))

export function formatAgoId(at: number | null, now = Date.now()): string {
  if (!at) return 'belum pernah'
  const d = Math.max(0, now - at)
  if (d < 45_000) return 'baru saja'
  if (d < 3_600_000) return `${Math.round(d / 60_000)} menit lalu`
  if (d < 86_400_000) return `${Math.round(d / 3_600_000)} jam lalu`
  return new Date(at).toLocaleString('id-ID', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})
}

/** Pushed screen; opened when the LandCat page starts a pairing. */
export function LandcatAccountView() {
  const nav = useNav()
  return (
    <section aria-labelledby="lc-acc-title" className="flex flex-col gap-4">
      <ViewHeader id="lc-acc-title" title="Akun LandCat" onBack={nav.back} />
      <LandcatAccountPanel />
    </section>
  )
}

/** The whole account link: every state from "Belum terhubung" to "Akses dicabut". */
export function LandcatAccountPanel() {
  const {health, link, snapshot, diff, pairing} = useLinkHealth()
  // Lifted so a failed pairing can hand its code back to the form ("Masukkan kode baru").
  const [manual, setManual] = useState<{open: boolean; code: string}>({open: false, code: ''})
  if (ORIGINS.length === 0) return <p className="m-0 text-[12.5px] text-muted">Build ini tidak dikonfigurasi dengan alamat LandCat.</p>
  if (pairing) return <PairingFlow pairing={pairing} onNewCode={(code) => setManual({open: true, code})} />
  if (!link) return <NotConnected manual={manual} setManual={setManual} />
  if (link.status === 'revoked') return <Revoked link={link} manual={manual} setManual={setManual} />
  return <Connected link={link} snapshot={snapshot} diff={diff} health={health} />
}

type ManualState = {open: boolean; code: string}

// ── Not connected / manual code ────────────────────────────────────────────

function NotConnected({intro, manual, setManual}: {intro?: React.ReactNode; manual: ManualState; setManual: (m: ManualState) => void}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <LinkHealthBadge health={{kind: 'not-connected', label: 'Belum terhubung', tone: 'neutral', action: null, detail: ''}} />
      </div>
      {intro ?? (
        <>
          <p className="m-0 text-[13px] leading-relaxed text-fg">Hubungkan browser ini agar skrip yang ditugaskan Kantah kepada Anda muncul di tab Scripts.</p>
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Mulai dari halaman <span className="font-medium text-fg">Extension Saya</span> di LandCat. Jika halaman itu tidak bisa menjangkau extension, ketik kode yang
            tampil di sana.
          </p>
        </>
      )}
      {manual.open ? (
        <ManualCodeForm initialCode={manual.code} onCancel={() => setManual({open: false, code: ''})} />
      ) : (
        <Button variant="primary" className="self-start" onClick={() => setManual({open: true, code: ''})}>
          <KeyRound aria-hidden="true" />
          Hubungkan dengan kode
        </Button>
      )}
    </div>
  )
}

/** Turn whatever the background threw into a short Indonesian sentence; the raw code stays out of sight. */
function messageFor(err: unknown): {text: string; code: string} {
  const raw = err instanceof Error ? err.message : String(err)
  const code = /^[A-Z][A-Z0-9_]+$/.test(raw) ? raw : 'UNKNOWN'
  return {text: code === 'UNKNOWN' ? 'Pemasangan tidak bisa dimulai. Coba lagi sebentar lagi.' : describeLinkError(code), code: code === 'UNKNOWN' ? raw : code}
}

function ManualCodeForm({onCancel, initialCode = ''}: {onCancel: () => void; initialCode?: string}) {
  const [code, setCode] = useState(() => (initialCode ? splitPairingCode(initialCode).join('-') : ''))
  const [origin, setOrigin] = useState(ORIGINS[0])
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const normalized = normalizePairingCode(code)
    if (!normalized) {
      setError('Periksa lagi: kode berisi 6 karakter, misalnya K7Q-4M9, dan tidak pernah memakai 0, 1, 2, 5, 8, B, I, L, O, S, atau Z.')
      return
    }
    // First await in the handler: Firefox only shows the consent prompt for a user gesture.
    if (!(await requestLandcatConsent())) {
      setError(describeLinkError('CONSENT_REQUIRED'))
      return
    }
    setError(undefined)
    setBusy(true)
    try {
      await send({type: 'landcat:pair-manual', code: normalized, origin})
    } catch (err) {
      // The code stays in the field so the person can retry without retyping it.
      setError(messageFor(err).text)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate aria-busy={busy}>
      <TextField
        label="Kode dari halaman LandCat"
        mono
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={9}
        value={code}
        onValue={(v) => {
          setCode(v.toUpperCase())
          if (error) setError(undefined)
        }}
        placeholder="K7Q-4M9"
        error={error}
        hint="Huruf besar atau kecil sama saja; tanda hubung dan spasi diabaikan."
        className="h-10 !text-[15px] tracking-[0.12em]"
      />
      {ORIGINS.length > 1 && (
        <SelectField label="Server LandCat" value={origin} onValue={setOrigin} options={ORIGINS.map((o) => ({value: o, label: hostOf(o)}))} />
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
          {busy ? 'Memeriksa kode…' : 'Hubungkan'}
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Batal
        </Button>
      </div>
    </form>
  )
}

// ── Pairing ─────────────────────────────────────────────────────────────────

const timeId = (at: number) => new Date(at).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'})

/** The code as both screens show it: two groups of three, monospace, on a well. Copyable. */
function CodeTag({code, validUntil}: {code: string; validUntil?: number}) {
  const [a, b] = splitPairingCode(code)
  const [copied, setCopied] = useState(false)
  const labelId = useId()
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${a}-${b}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-1.5">
      <span id={labelId} className="text-[12px] font-medium text-muted">
        Kode pemasangan
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <p
          aria-labelledby={labelId}
          aria-label={`Kode pemasangan: ${code.split('').join(' ')}`}
          className="m-0 inline-flex items-center gap-3 rounded-xl border border-border-strong bg-surface-2 px-4 py-2.5 font-mono text-[26px] leading-none font-semibold tracking-[0.18em] text-fg tabular-nums select-all"
        >
          <span>{a}</span>
          <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-faint" />
          <span>{b}</span>
        </p>
        <Button size="sm" variant="ghost" onClick={() => void copy()} aria-label={copied ? 'Kode tersalin' : 'Salin kode pemasangan'}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Tersalin' : 'Salin'}
        </Button>
        <span className="sr-only" role="status">
          {copied ? 'Kode tersalin.' : ''}
        </span>
      </div>
      {validUntil && (
        <p className="m-0 inline-flex items-center gap-1 text-[12px] text-muted">
          <Clock className="size-3.5" aria-hidden="true" />
          Berlaku sampai sekitar pukul {timeId(validUntil)}
        </p>
      )}
    </div>
  )
}

/** Code errors where the fix is a new or corrected code, not a retry. */
const NEEDS_NEW_CODE = new Set(['INVALID_CODE', 'CODE_MISMATCH', 'PAIRING_NOT_FOUND', 'PAIRING_STATE', 'PAIRING_TIMEOUT', 'PAIRING_REJECTED', 'PKCE_MISMATCH', 'INVALID_CHALLENGE'])

function PairingFlow({pairing, onNewCode}: {pairing: PublicPairing; onNewCode: (code: string) => void}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const act = async (type: 'landcat:confirm' | 'landcat:cancel') => {
    // First await in the handler: Firefox only shows the consent prompt for a user gesture.
    if (type === 'landcat:confirm' && !(await requestLandcatConsent())) {
      toast('err', describeLinkError('CONSENT_REQUIRED'))
      return false
    }
    setBusy(true)
    try {
      await send({type})
      return true
    } catch (err) {
      toast('err', messageFor(err).text)
      return false
    } finally {
      setBusy(false)
    }
  }
  const host = hostOf(pairing.origin)

  if (pairing.phase === 'waiting') {
    const until = (pairing.claimedAt ?? pairing.startedAt) + PAIRING_TTL_MS
    return (
      <div className="flex flex-col gap-4">
        <PairingSteps current={1} />
        <div className="flex items-start gap-2.5" role="status">
          <Loader2 className="mt-0.5 size-4 shrink-0 text-accent motion-safe:animate-spin" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="m-0 text-[14px] font-semibold">Kode diterima. Izinkan perangkat ini di LandCat</p>
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              Buka {host}, lalu pilih <span className="font-medium text-fg">Izinkan</span> pada perangkat baru. Panel ini menunggu sampai pukul {timeId(until)}.
            </p>
          </div>
        </div>
        <CodeTag code={pairing.code} />
        <Button className="self-start" disabled={busy} onClick={() => void act('landcat:cancel')}>
          Batalkan pemasangan
        </Button>
      </div>
    )
  }

  if (pairing.phase === 'failed') {
    const canRetry = retryable(pairing.errorCode)
    const newCode = !canRetry && NEEDS_NEW_CODE.has(pairing.errorCode ?? '')
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="err" role="alert" title="Belum terhubung">
          {describeLinkError(pairing.errorCode)}
        </Notice>
        <div className="flex flex-wrap gap-2">
          {canRetry && (
            <Button variant="primary" disabled={busy} onClick={() => void act('landcat:confirm')}>
              <RefreshCw aria-hidden="true" />
              Coba lagi
            </Button>
          )}
          {newCode && (
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                // A typed code is handed back for correction; a code relayed from the web page is not ours to edit.
                const code = pairing.via === 'manual' && pairing.errorCode === 'CODE_MISMATCH' ? pairing.code : ''
                if (await act('landcat:cancel')) onNewCode(code)
              }}
            >
              <KeyRound aria-hidden="true" />
              Masukkan kode baru
            </Button>
          )}
          <Button disabled={busy} onClick={() => void act('landcat:cancel')}>
            {canRetry || newCode ? 'Batal' : 'Tutup'}
          </Button>
        </div>
        <TechDetail code={pairing.errorCode} />
      </div>
    )
  }

  const claiming = pairing.phase === 'claiming'
  return (
    <div className="flex flex-col gap-4">
      <PairingSteps current={0} />
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[14px] font-semibold">Hubungkan dengan akun LandCat?</p>
        <p className="m-0 text-[12.5px] leading-snug text-muted">
          Pastikan kode di bawah <span className="font-medium text-fg">sama persis</span> dengan kode di halaman LandCat. Jika berbeda, pilih Batal.
        </p>
      </div>
      <CodeTag code={pairing.code} validUntil={pairing.startedAt + PAIRING_TTL_MS} />
      <Facts
        items={[
          {label: 'Server', value: <span className="font-mono text-[12.5px] break-all">{host}</span>},
          {label: 'Dimulai', value: pairing.via === 'web' ? 'dari halaman LandCat' : 'kode diketik di sini'}
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="lg" disabled={busy || claiming} onClick={() => void act('landcat:confirm')}>
          {claiming ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
          {claiming ? 'Mengirim kode…' : 'Hubungkan'}
        </Button>
        <Button size="lg" disabled={busy} onClick={() => void act('landcat:cancel')}>
          Batal
        </Button>
      </div>
      <p className="m-0 text-[12px] leading-snug text-muted">Tidak ada kata sandi yang diminta di sini. LandCat hanya mengirim skrip untuk ditinjau; tidak ada yang dipasang otomatis.</p>
    </div>
  )
}

/** Where the person is in the two-screen handshake. Words, not just dots. */
function PairingSteps({current}: {current: 0 | 1}) {
  const steps = ['Cocokkan kode', 'Izinkan di LandCat']
  return (
    <ol aria-label="Langkah pemasangan" className="m-0 flex list-none items-center gap-2 p-0 text-[12px]">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} className={`inline-flex items-center gap-1.5 ${i === current ? 'font-semibold text-fg' : 'text-muted'}`}>
          <span
            aria-hidden="true"
            className={`grid size-5 place-items-center rounded-full border text-[11px] tabular-nums ${
              i < current ? 'border-accent-fill bg-accent-fill text-white' : i === current ? 'border-accent text-accent' : 'border-border-strong text-faint'
            }`}
          >
            {i < current ? <Check className="size-3" strokeWidth={3} /> : i + 1}
          </span>
          {s}
          {i < current && <span className="sr-only"> (selesai)</span>}
          {i === 0 && <span aria-hidden="true" className="ml-0.5 h-px w-4 bg-border-strong" />}
        </li>
      ))}
    </ol>
  )
}

/** The raw code for whoever supports the person; closed by default. */
function TechDetail({code, extra}: {code: string | null; extra?: React.ReactNode}) {
  if (!code && !extra) return null
  return (
    <Disclosure summary="Detail teknis">
      {code && <p className="m-0 font-mono text-[12px] text-muted">Kode galat: {code}</p>}
      {extra}
    </Disclosure>
  )
}

// ── Connected ────────────────────────────────────────────────────────────────

function Connected({link, snapshot, diff, health}: {link: LinkState; snapshot: LibrarySnapshot | null; diff: LibraryDiff | null; health: LinkHealth}) {
  const nav = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const {settings} = useSettings()
  const actions = useLinkActions(link, diff)
  const syncing = actions.busy === 'sync'
  const pending = diff ? diff.offers.filter((o) => o.status !== 'current') : []
  const installed = diff ? diff.offers.filter((o) => o.existing).length : 0
  // Just paired: point at the useful next place instead of leaving the person on a settings screen.
  const justPaired = Date.now() - link.pairedAt < 15 * 60_000 && link.sync.status === 'ok'

  async function disconnect() {
    const ok = await confirm({
      title: 'Putuskan dari akun LandCat?',
      body: 'Token di browser ini dihapus dan sinkron berhenti. Skrip yang sudah terpasang tetap ada. Perangkat ini masih tercatat di akun sampai Anda mencabutnya di halaman Extension Saya.',
      confirmLabel: 'Putuskan',
      tone: 'danger'
    })
    if (!ok) return
    await send({type: 'landcat:disconnect'})
    toast('ok', 'Browser ini tidak lagi terhubung ke LandCat.')
  }

  const syncButton = (label: string, variant: 'primary' | 'secondary' = 'secondary') => (
    <Button size="sm" variant={variant} onClick={() => void actions.sync()} disabled={syncing}>
      <RefreshCw aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : ''} />
      {syncing ? 'Menyinkronkan…' : label}
    </Button>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="status">
        <span className="text-[13.5px] font-semibold">Terhubung</span>
        <LinkHealthBadge health={health} />
        <span className="text-[12px] text-muted">{syncing ? 'menyinkronkan…' : `sinkron ${formatAgoId(link.sync.lastSuccessAt)}`}</span>
      </div>

      {justPaired && snapshot && pending.length === 0 && (
        <Notice
          tone="safe"
          title="Browser ini sudah terhubung"
          action={
            <Button size="sm" variant="primary" onClick={() => nav.go({kind: 'tab', tab: 'library'})}>
              <ListChecks aria-hidden="true" />
              Lihat skrip tersedia
            </Button>
          }
        >
          {snapshot.scripts.length === 0
            ? 'Belum ada skrip yang ditugaskan Kantah kepada Anda. Skrip muncul di tab Scripts setelah admin menugaskannya.'
            : `${snapshot.scripts.length} skrip ditugaskan kepada Anda dan sudah terpasang.`}
        </Notice>
      )}

      {link.sync.status === 'never' && (
        <Notice tone="info" title="Belum sinkron" action={syncButton('Sinkronkan sekarang', 'primary')}>
          Daftar skrip tersedia belum diambil dari LandCat. Biasanya berjalan sendiri sesaat setelah terhubung.
        </Notice>
      )}

      {link.sync.status === 'outdated' && (
        <Notice
          tone="err"
          role="alert"
          title="Versi usang"
          action={
            <Button size="sm" onClick={() => void actions.update()} disabled={actions.busy === 'update'}>
              {actions.busy === 'update' ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
              {actions.busy === 'update' ? 'Memeriksa…' : 'Perbarui extension'}
            </Button>
          }
        >
          LandCat butuh versi {link.sync.minVersion ?? 'yang lebih baru'} atau lebih baru; browser ini memakai {chrome.runtime.getManifest().version}. Sinkron berhenti sampai
          extension diperbarui. Skrip yang terpasang tetap berjalan.
          {actions.updateMessage && (
            <span role="status" className="mt-1 block font-medium text-fg">
              {actions.updateMessage}
            </span>
          )}
        </Notice>
      )}
      {link.sync.status === 'failed' && (
        <Notice tone="err" role="alert" title="Sinkron gagal" action={syncButton('Coba sinkronkan lagi')}>
          {describeLinkError(link.sync.errorCode)} Skrip yang sudah terpasang tetap bisa dijalankan.
          {snapshot && snapshot.rejected.length > 0 && (
            <span className="mt-1 block text-[12px]">Ditahan: {snapshot.rejected.map((r) => r.name).join(', ')}.</span>
          )}
        </Notice>
      )}

      {pending.length > 0 && diff && (
        <Notice
          tone="info"
          title={`${pending.length} skrip menunggu tinjauan`}
          action={
            <Button size="sm" variant="primary" onClick={actions.review}>
              {diff.updateCount > 0 ? 'Tinjau pembaruan' : 'Tinjau skrip'}
            </Button>
          }
        >
          {reviewSummary(diff)}
        </Notice>
      )}
      {diff && diff.withdrawn.length > 0 && (
        <Notice tone="info" title={`${diff.withdrawn.length} skrip tidak lagi ditugaskan`}>
          {diff.withdrawn.map((s) => s.name).join(', ')}. Tetap bisa dijalankan, tetapi tidak mendapat pembaruan lagi. Hapus dari halaman skripnya jika tidak diperlukan.
        </Notice>
      )}

      <Facts
        items={[
          {label: 'Akun', value: link.accountEmail ?? <span className="text-muted">memuat…</span>},
          {label: 'Server', value: <span className="font-mono text-[12.5px] break-all">{hostOf(link.origin)}</span>},
          {label: 'Sinkron terakhir', value: formatAgoId(link.sync.lastSuccessAt)},
          {
            label: 'Pustaka',
            value: snapshot ? `${snapshot.scripts.length} skrip ditugaskan · ${installed} terpasang` : <span className="text-muted">belum dimuat</span>
          }
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {link.sync.status === 'ok' && syncButton('Sinkron sekarang')}
        <Button size="sm" variant="danger" onClick={disconnect}>
          <Unlink aria-hidden="true" />
          Putuskan
        </Button>
      </div>

      {link.sync.status === 'failed' && <TechDetail code={link.sync.errorCode} />}

      <div className="border-t border-border pt-3">
        <Toggle
          label="Kirim ringkasan run ke LandCat"
          description={
            link.serverShareRuns
              ? 'Hanya untuk skrip dari akun ini: skrip, versi, hasil, kode galat, nama host, dan durasi. Tanpa alamat lengkap, isi halaman, log, atau isian formulir.'
              : 'Dimatikan dari akun LandCat, jadi tidak ada yang dikirim apa pun pilihan di sini.'
          }
          checked={settings.shareRunSummaries}
          onChange={(v) => void updateSettings({shareRunSummaries: v})}
        />
      </div>
    </div>
  )
}

// ── Revoked ─────────────────────────────────────────────────────────────────

function Revoked({link, manual, setManual}: {link: LinkState; manual: ManualState; setManual: (m: ManualState) => void}) {
  const [reconnect, setReconnect] = useState(manual.open)
  return (
    <div className="flex flex-col gap-3">
      <Notice tone="err" role="alert" title="Akses perangkat ini dicabut">
        {link.sync.errorCode === 'NOT_VERIFIED' ? 'Akun ini tidak lagi berstatus terverifikasi. ' : 'Akses perangkat ini dicabut di LandCat. '}
        Skrip yang sudah terpasang tetap ada dan tetap bisa dijalankan; sinkron dan ringkasan run berhenti.
      </Notice>
      {reconnect ? (
        <NotConnected
          manual={manual}
          setManual={setManual}
          intro={
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              Mulai pemasangan baru dari halaman <span className="font-medium text-fg">Extension Saya</span> di {hostOf(link.origin)}, atau ketik kodenya di sini.
            </p>
          }
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setReconnect(true)}>
            <Link2 aria-hidden="true" />
            Hubungkan ulang
          </Button>
          <Button onClick={() => void send({type: 'landcat:disconnect'})}>
            <CircleSlash aria-hidden="true" />
            Lupakan akun ini
          </Button>
        </div>
      )}
    </div>
  )
}
