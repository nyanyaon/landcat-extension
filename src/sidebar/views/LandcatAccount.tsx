// "Akun LandCat": pairing this browser with a LandCat account and the library
// it syncs (ADR-0012). Copy is Indonesian, like the LandCat web app it pairs with.

import React, {useState} from 'react'
import {CheckCircle2, CircleSlash, Clock, KeyRound, Link2, Loader2, RefreshCw, TriangleAlert, Unlink} from 'lucide-react'
import {readBuildConfig} from '../../lib/config'
import {send, type PublicPairing} from '../../lib/messages'
import {normalizePairingCode, PAIRING_TTL_MS, splitPairingCode} from '../../lib/landcat/pairing'
import {requestLandcatConsent} from '../../lib/landcat/consent'
import {offerToCandidate, type LibraryDiff} from '../../lib/landcat/sync'
import type {LibrarySnapshot, LinkState} from '../../lib/landcat/store'
import {updateSettings} from '../../lib/settings'
import {Badge} from '../../ui/badges'
import Button from '../../ui/Button'
import {useConfirm} from '../../ui/Dialog'
import {SelectField, TextField, Toggle} from '../../ui/Field'
import {useLibraryDiff, usePairing, useSettings} from '../../ui/hooks'
import {Facts, Notice, ViewHeader} from '../../ui/kit'
import {useToast} from '../../ui/Toast'
import {useNav} from '../nav'

const ORIGINS = readBuildConfig().landcatOrigins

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

function hostOf(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return origin
  }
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

/** The whole account link: every state from "Tidak terhubung" to "Diputus". */
export function LandcatAccountPanel() {
  const pairing = usePairing()
  const {link, snapshot, diff} = useLibraryDiff()
  if (ORIGINS.length === 0) return <p className="m-0 text-[12.5px] text-muted">Build ini tidak dikonfigurasi dengan alamat LandCat.</p>
  if (pairing) return <PairingFlow pairing={pairing} />
  if (!link) return <NotConnected />
  if (link.status === 'revoked') return <Revoked link={link} />
  return <Connected link={link} snapshot={snapshot} diff={diff} />
}

// ── Not connected / manual code ────────────────────────────────────────────

function NotConnected({intro}: {intro?: React.ReactNode}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      {intro ?? (
        <p className="m-0 text-[13px] leading-relaxed text-muted">
          Hubungkan browser ini dengan akun LandCat untuk menerima skrip yang ditugaskan kepada Anda. Biasanya dimulai dari halaman{' '}
          <span className="font-medium text-fg">Extension Saya</span> di LandCat; kode baru diketik di sini kalau halaman itu tidak bisa menjangkau extension.
        </p>
      )}
      {open ? (
        <ManualCodeForm onCancel={() => setOpen(false)} />
      ) : (
        <Button className="self-start" onClick={() => setOpen(true)}>
          <KeyRound aria-hidden="true" />
          Hubungkan dengan kode
        </Button>
      )}
    </div>
  )
}

function ManualCodeForm({onCancel}: {onCancel: () => void}) {
  const toast = useToast()
  const [code, setCode] = useState('')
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
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <TextField
        label="Kode dari halaman LandCat"
        mono
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={9}
        value={code}
        onValue={(v) => setCode(v.toUpperCase())}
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
          {busy && <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />}
          Hubungkan
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Batal
        </Button>
      </div>
    </form>
  )
}

// ── Pairing ─────────────────────────────────────────────────────────────────

/** The code as both screens show it: two groups of three, monospace, on a tag. */
function CodeTag({code}: {code: string}) {
  const [a, b] = splitPairingCode(code)
  return (
    <div className="flex flex-col items-start gap-1.5">
      <span id="lc-code-label" className="text-[12px] font-medium text-muted">
        Kode pemasangan
      </span>
      <p
        aria-labelledby="lc-code-label"
        aria-label={`Kode pemasangan: ${code.split('').join(' ')}`}
        className="m-0 inline-flex items-center gap-3 rounded-xl border border-border-strong bg-surface-2 px-4 py-2.5 font-mono text-[26px] leading-none font-semibold tracking-[0.18em] text-fg tabular-nums"
      >
        <span>{a}</span>
        <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-faint" />
        <span>{b}</span>
      </p>
    </div>
  )
}

function PairingFlow({pairing}: {pairing: PublicPairing}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const act = async (type: 'landcat:confirm' | 'landcat:cancel') => {
    // First await in the handler: Firefox only shows the consent prompt for a user gesture.
    if (type === 'landcat:confirm' && !(await requestLandcatConsent())) {
      toast('err', describeLinkError('CONSENT_REQUIRED'))
      return
    }
    setBusy(true)
    try {
      await send({type})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  const host = hostOf(pairing.origin)

  if (pairing.phase === 'waiting') {
    const until = (pairing.claimedAt ?? pairing.startedAt) + PAIRING_TTL_MS
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <div className="flex items-start gap-2.5">
          <Loader2 className="mt-0.5 size-4 shrink-0 text-accent motion-safe:animate-spin" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="m-0 text-[14px] font-semibold">Izinkan perangkat ini di halaman LandCat</p>
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              Buka {host}, lalu pilih <span className="font-medium text-fg">Izinkan</span> pada perangkat baru. Menunggu sampai{' '}
              {new Date(until).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'})}.
            </p>
          </div>
        </div>
        <CodeTag code={pairing.code} />
        <Button className="self-start" disabled={busy} onClick={() => act('landcat:cancel')}>
          Batal
        </Button>
      </div>
    )
  }

  if (pairing.phase === 'failed') {
    const canRetry = retryable(pairing.errorCode)
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="err" role="alert" title="Belum terhubung">
          {describeLinkError(pairing.errorCode)} <span className="font-mono text-[11.5px] text-muted">({pairing.errorCode})</span>
        </Notice>
        <div className="flex flex-wrap gap-2">
          {canRetry && (
            <Button variant="primary" disabled={busy} onClick={() => act('landcat:confirm')}>
              <RefreshCw aria-hidden="true" />
              Coba lagi
            </Button>
          )}
          <Button disabled={busy} onClick={() => act('landcat:cancel')}>
            {canRetry ? 'Batal' : 'Tutup'}
          </Button>
        </div>
      </div>
    )
  }

  const claiming = pairing.phase === 'claiming'
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[14px] font-semibold">Hubungkan dengan akun LandCat?</p>
        <p className="m-0 text-[12.5px] leading-snug text-muted">
          Pastikan kode di bawah <span className="font-medium text-fg">sama persis</span> dengan kode di halaman LandCat. Jika berbeda, pilih Batal.
        </p>
      </div>
      <CodeTag code={pairing.code} />
      <Facts
        items={[
          {label: 'Akun di', value: <span className="font-mono text-[12.5px] break-all">{pairing.origin}</span>},
          {label: 'Dimulai', value: pairing.via === 'web' ? 'dari halaman LandCat' : 'kode diketik di sini'}
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy || claiming} onClick={() => act('landcat:confirm')}>
          {claiming ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
          {claiming ? 'Menghubungkan…' : 'Hubungkan'}
        </Button>
        <Button disabled={busy} onClick={() => act('landcat:cancel')}>
          Batal
        </Button>
      </div>
      <p className="m-0 text-[12px] leading-snug text-muted">Tidak ada kata sandi yang diminta di sini. LandCat hanya menerima skrip untuk ditinjau; tidak ada yang dipasang otomatis.</p>
    </div>
  )
}

// ── Connected ────────────────────────────────────────────────────────────────

type Health = {tone: 'ok' | 'err' | 'accent' | 'neutral'; icon: typeof Clock; label: string}

function health(link: LinkState, diff: LibraryDiff | null): Health {
  if (link.sync.status === 'outdated') return {tone: 'err', icon: TriangleAlert, label: 'Versi usang'}
  if (link.sync.status === 'failed') return {tone: 'err', icon: TriangleAlert, label: 'Sinkron gagal'}
  if (link.sync.status === 'never') return {tone: 'neutral', icon: Clock, label: 'Belum sinkron'}
  if (diff && diff.newCount + diff.updateCount > 0) return {tone: 'accent', icon: RefreshCw, label: 'Perlu ditinjau'}
  return {tone: 'ok', icon: CheckCircle2, label: 'Tersinkron'}
}

function Connected({link, snapshot, diff}: {link: LinkState; snapshot: LibrarySnapshot | null; diff: LibraryDiff | null}) {
  const nav = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const {settings} = useSettings()
  const [syncing, setSyncing] = useState(false)
  const h = health(link, diff)
  const pending = diff ? diff.offers.filter((o) => o.status !== 'current') : []
  const installed = diff ? diff.offers.filter((o) => o.existing).length : 0

  async function sync() {
    // A consent revoked in about:addons is asked for again here, on a user gesture.
    if (!(await requestLandcatConsent())) {
      toast('err', describeLinkError('CONSENT_REQUIRED'))
      return
    }
    setSyncing(true)
    try {
      await send({type: 'landcat:sync'})
    } catch (err) {
      toast('err', err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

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

  const review = () => nav.go({kind: 'review', candidates: pending.map((o) => offerToCandidate(o, link.origin)), origin: `Akun LandCat · ${hostOf(link.origin)}`})

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-semibold">Terhubung</span>
        <Badge tone={h.tone} icon={h.icon}>
          {h.label}
        </Badge>
      </div>

      {link.sync.status === 'outdated' && (
        <Notice tone="err" role="alert" title="Perbarui LandCat Extension">
          LandCat butuh versi {link.sync.minVersion ?? 'yang lebih baru'} atau lebih baru; browser ini memakai {chrome.runtime.getManifest().version}. Sinkron berhenti sampai
          extension diperbarui. Skrip yang terpasang tetap berjalan.
        </Notice>
      )}
      {link.sync.status === 'failed' && (
        <Notice
          tone="err"
          role="alert"
          title="Sinkron gagal"
          action={
            <Button size="sm" onClick={() => void sync()} disabled={syncing}>
              <RefreshCw aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : ''} />
              Coba lagi
            </Button>
          }
        >
          {describeLinkError(link.sync.errorCode)} <span className="font-mono text-[11.5px] text-muted">({link.sync.errorCode ?? 'UNKNOWN'})</span>
          {snapshot && snapshot.rejected.length > 0 && (
            <span className="mt-1 block text-[12px]">Ditahan: {snapshot.rejected.map((r) => r.name).join(', ')}.</span>
          )}
        </Notice>
      )}

      <Facts
        items={[
          {label: 'Akun', value: link.accountEmail ?? <span className="text-muted">memuat…</span>},
          {label: 'Server', value: <span className="font-mono text-[12.5px] break-all">{link.origin}</span>},
          {label: 'Sinkron', value: formatAgoId(link.sync.lastSuccessAt)},
          {
            label: 'Pustaka',
            value: snapshot ? `${snapshot.scripts.length} skrip ditugaskan · ${installed} terpasang` : <span className="text-muted">belum dimuat</span>
          }
        ]}
      />

      {pending.length > 0 && (
        <Notice
          tone="info"
          title={`${pending.length} skrip menunggu tinjauan`}
          action={
            <Button size="sm" variant="primary" onClick={review}>
              Tinjau
            </Button>
          }
        >
          {[diff!.newCount ? `${diff!.newCount} baru` : '', diff!.updateCount ? `${diff!.updateCount} pembaruan` : ''].filter(Boolean).join(' · ')}. Versi yang terpasang tetap
          dipakai sampai Anda menyetujui perubahannya.
        </Notice>
      )}
      {diff && diff.withdrawn.length > 0 && (
        <Notice tone="info" title={`${diff.withdrawn.length} skrip tidak lagi ditugaskan`}>
          {diff.withdrawn.map((s) => s.name).join(', ')}. Skrip ini tidak mendapat pembaruan lagi. Hapus dari halaman skripnya jika tidak diperlukan.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void sync()} disabled={syncing}>
          <RefreshCw aria-hidden="true" className={syncing ? 'motion-safe:animate-spin' : ''} />
          {syncing ? 'Menyinkronkan…' : 'Sinkron sekarang'}
        </Button>
        <Button variant="danger" onClick={disconnect}>
          <Unlink aria-hidden="true" />
          Putuskan
        </Button>
      </div>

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

function Revoked({link}: {link: LinkState}) {
  const [reconnect, setReconnect] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <Notice tone="err" role="alert" title="Perangkat ini diputus dari akun LandCat">
        {link.sync.errorCode === 'NOT_VERIFIED'
          ? 'Akun ini tidak lagi berstatus terverifikasi. '
          : 'Akses perangkat ini dicabut di LandCat. '}
        Skrip yang sudah terpasang tetap ada dan tetap bisa dijalankan; sinkron dan ringkasan run berhenti.
      </Notice>
      {reconnect ? (
        <NotConnected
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
