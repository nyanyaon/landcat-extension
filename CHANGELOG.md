# Changelog

## 3.7.1 — 2026-12-11

- **You choose what is installed.** LandCat web no longer delivers every script the admin assigns: the admin decides who *may* install a script, and each user presses *Pasang* on *Script Tersedia* to add it (*Lepas* removes it). The library is exactly that choice.
- **Leaving the library deletes.** Any script from the paired account that leaves the library is deleted on that sync (`removedFromLibrary`, replacing 3.7.0's `selfRemoved`), whatever its `delivery`. So scripts that 3.6.0/3.7.0 installed automatically are removed on the first sync after the server change; install again what you need. A script whose download failed its hash check is never deleted; legacy scripts and scripts from another server are never touched.
- **Copy.** *Tidak lagi ditugaskan* → *Tidak lagi di pustaka* (shown only if a delete failed); empty states, account and settings texts point to *Pasang* on LandCat web.
- **Tests:** `removedFromLibrary` (deletes assigned and self alike, keeps other-origin, never deletes a hash-rejected script).

## 3.7.0 — 2026-12-11

- **Self-installed scripts follow LandCat web.** LandCat web now lets an admin open a script to self-install, and users install it themselves with *Pasang* (or remove it with *Lepas*) on *Script Tersedia*. The library marks each entry `delivery: 'assigned' | 'self'` (signed with the rest). When a `self` script leaves the library, sync deletes it from this browser (`selfRemoved` in `src/lib/landcat/sync.ts`); assigned scripts are still never deleted. The comparison is against the previous stored library from the same server, so nothing is deleted on a first sync, after re-pairing to another server, or for libraries stored by 3.6.0 (read as `assigned`).
- **Tests:** `delivery` parsing and default; `selfRemoved` deletes only self scripts that left, keeps assigned, foreign-origin and no-previous-library cases.

## 3.6.0 — 2026-12-11

- **No review step.** Assigned scripts install and update automatically. After a sync whose library signature (pinned keys) and per-script SHA-256 both verify, the background worker installs every new assigned script (auto-run off) and replaces every installed one whose version or code changed, keeping its local settings, auto-run included (`applyLibrary` in `src/lib/landcat/sync.ts`). The snapshot is published only after applying, so the panel never shows a just-synced script as not installed. Withdrawn scripts are still never deleted.
- **Removed:** the review screen (`ImportReview`, `DiffView`, `lib/diff.ts`), the *Perlu ditinjau* link state and its *Tinjau skrip* / *Tinjau pembaruan* actions, the *Tinjau* button on assigned rows, the *Tinjau perubahan* notice in script detail, `reviewSummary`, and the `reinstall` install action. `linkHealth(link, pairing)` no longer takes the diff.
- **Install failures.** An entry that cannot be written stays listed (*Belum dipasang* / *Pembaruan tertunda*, no action), the installed version keeps running, and the sync is reported failed with `INSTALL_FAILED`; the next sync retries.
- **Copy.** Account, settings, trust badge, empty states and error texts no longer promise a review. Deleting a script that is still assigned warns that the next sync installs it again.
- **Tests:** `applyLibrary` (install, in-place update keeping auto-run, idempotent, partial failure); health tests drop the review state; install test expects auto-run kept on update.

## 3.5.1 — 2026-12-11

- **Production signing key pinned.** 3.5.0 shipped with no library signing key, so store builds refused every library (`SIGNATURE_MISSING` / `SIGNATURE_UNKNOWN_KEY`) and could not sync. `LANDCAT_SIGNING_KEYS` now pins the public half of `landcat-2026-12` (P-256, `kty`/`crv`/`x`/`y` only). Development builds now also require a signed library unless `EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS` pins a local key, as documented.
- **Tests:** the pinned key carries no private member and round-trips through `parseSigningKeys`.

## 3.5.0 — 2026-12-11

Web ↔ extension UX: the LandCat link and the run journey are easier to read at 320–480 px.

- **Link health everywhere.** New pure state model `src/lib/landcat/health.ts` (`linkHealth`, `splitLibrary`, `assignmentOf`, `assignedEmptyReason`) replaces ad-hoc checks. The header button became a status chip (*Hubungkan* / *Tersinkron* / *Perlu ditinjau* / *Sinkron gagal* / *Versi usang* / *Akses dicabut* …, icon + word). A single notice above the library carries the one next action for each non-healthy state (*Tinjau pembaruan*, *Coba sinkronkan lagi*, *Perbarui extension*, *Hubungkan ulang*) and says installed scripts keep running. *Perbarui extension* asks the browser's store via `runtime.requestUpdateCheck` and reports its answer; nothing is simulated.
- **Pairing.** One-sentence why; copyable code with *Tersalin* feedback and approximate validity; a two-step strip (*Cocokkan kode* → *Izinkan di LandCat*); failures lead with the explanation and one recovery (*Coba lagi* or *Masukkan kode baru*, keeping a typed code for correction), raw codes behind *Detail teknis*; manual-code errors stay inline instead of a raw toast. After pairing, *Lihat skrip tersedia* or a clear "nothing assigned" message.
- **Assigned library.** Scripts assigned but not installed are listed (*Belum dipasang · vN*, action *Tinjau*); installed ones show their version; *Dari akun LandCat* and *Lama · bukan dari LandCat* are separate sheets. An empty assigned library says whether it is not synced yet, offline, failed or simply empty. Script detail: update notice names both versions and promises nothing is replaced silently; *Tidak lagi ditugaskan* gets an explicit *Hapus dari browser ini* (with confirmation).
- **Run.** Run view shows the consequence tag and *Running on / Ran on {host}*; cancel explains that finished steps stay done; a cancelled data-changing run says to check the page. The permit states the run is bound to the open tab. The *Acting on* band reads its full state to screen readers.
- **Tests:** `tests/unit/landcat-health.test.ts` (state vocabulary, precedence, lifecycle, empty reasons); `tests/e2e/landcat-a11y.spec.ts` (keyboard order, accessible names, permit focus trap and return, 320 px fit); `tests/e2e/landcat-screens.spec.ts` (on-demand captures at 320/400/480, light and dark).

LandCat web retired its public script catalog (ADR-0012, amended): `/api/public/scripts` answers `410 Gone` and the catalog signature moved onto the paired library.

- **Signed library.** Sync now checks `signature` on `GET /api/extension/v1/library` — ECDSA P-256/SHA-256 over `canonicalJson(scripts)` as received, the same scheme the catalog used — against keys pinned in the build (`LANDCAT_SIGNING_KEYS` in `src/lib/config.ts`, or `EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS`). A present signature is always checked; production builds, and any build with a pinned key, also refuse an unsigned library. A refused library is not stored: nothing new is offered, the last good library and every installed script stay, and the sync is reported as failed with `SIGNATURE_MISSING`, `SIGNATURE_UNKNOWN_KEY` or `SIGNATURE_INVALID`. *Akun LandCat* explains each in Indonesian. Per-script SHA-256 checks are unchanged and run after the signature.
- **Public catalog removed.** The *From a catalog* section of Import, the *Catalog address* and *Catalog signing keys* settings, and `src/lib/catalog.ts` are gone; stored `catalogUrl` / `catalogKeys` values are ignored. Scripts installed from a catalog keep working and keep their *Signed* label. Import from a link and library file import are unchanged.
- **No local install path.** LandCat web is the only source of scripts; this extension is a paired execution client. Removed: sample scripts and their seeding, the create wizard and code editor, *Duplicate*, restore points (*Earlier versions*), import from a link, library file import, trusted origins, and the local sign-in stub that gated creation. `saveScript` refuses any source but the paired account (`NOT_FROM_LANDCAT`); `installCandidate` accepts only paired library offers; the background runs only installed scripts (`run:start` with `draft` is refused). New **Run options** view edits only local settings (on/off, tags, time limit, auto-run) through `patchScripts`. Welcome and the empty library point to **Hubungkan akun LandCat**; the header button opens *Akun LandCat*. Export stays (export only).
- **Existing scripts kept.** Scripts installed before 3.5.0 from elsewhere keep running, labelled *Lama · bukan dari LandCat*; their code can't be changed. Retired data is deleted on upgrade (`ensureMigrated`, independent of schema version, writes only when something is left): `landcat_restore_points`, `landcat_backup_before_import`, `landcat_samples_seeded`, `landcat_account` (the old sign-in stub's account), and the `catalogUrl` / `catalogKeys` / `trustedOrigins` settings fields. Scripts and run history are untouched.
- **Tests:** signed / tampered / foreign-key / unknown-key / unsigned-required / unsigned-dev libraries, build-config key parsing (private members dropped), and the `canonicalJson` fixture shared with the web repo. `catalog-bundle.test.ts` → `bundle.test.ts`. Storage and install tests assert `NOT_FROM_LANDCAT` for every non-paired source; E2E asserts no create/import/sample UI and that a run carrying code is refused; samples/import tests removed, history tests moved to `history.test.ts`.

## 3.4.2 — 2026-12-08

- **Firefox data-collection consent.** The manifest declared `data_collection_permissions: {required: ["none"]}` although a paired extension sends account-linked data to LandCat. It now keeps `required: ["none"]` (the extension works without an account) and declares `optional: ["personallyIdentifyingInfo", "browsingActivity", "technicalAndInteraction"]`, matching the LandCat privacy policy (`/privacy?lang=en`) and the Chrome Web Store disclosure. Firefox asks for them when the user presses **Hubungkan**, **Coba lagi**, a manual code, or **Sinkron sekarang** (first `await` in the click handler, so the prompt has its user gesture). Declining stops pairing with `CONSENT_REQUIRED`; `callApi` checks consent before every request, so revoking it in about:addons stops all traffic to LandCat. Chromium has no such API and is unchanged.
- **Firefox minimum version 140** (`strict_min_version`), the first with built-in data consent; current ESR.
- **Tests:** consent request/decline/revoke/unsupported, and manifest ↔ `LANDCAT_DATA_COLLECTION` agreement.

## 3.4.1 — 2026-12-08

- **Store builds without development hosts.** New `pnpm build:store:chrome`, `build:store:edge` and `build:store:firefox` build as usual, then `tools/strip-dev-hosts.mjs` removes `localhost` / `127.0.0.1` / `[::1]` from the built manifest (permissions, host permissions, `externally_connectable`, content-script and web-accessible-resource matches) and fails if any remain. `src/manifest.json` keeps localhost, so `pnpm dev`, `build:chrome` and the E2E tests are unchanged. Release zips are built from the store builds.

## 3.4.0 — 2026-12-08

Extension side of LandCat ADR-0012, "extension pairing and sync" (web side: `docs/adr/0012-extension-pairing-and-sync.md` in the LandCat web repo).

- **Pairing with a LandCat account (per device, PKCE S256).** The LandCat page's *Extension Saya* starts a pairing and relays it over the page bridge; the side panel opens *Akun LandCat* with the 6-character code (3-3, monospace) and the account origin, and nothing is sent until the user compares the codes and presses **Hubungkan**. A code can also be typed by hand (normalized: upper-case, spaces/dashes dropped, alphabet `ACDEFGHJKMNPQRTUVWXY34679`). The extension claims with a fresh 32-byte verifier's S256 challenge, then polls `pair/token` every 2 s for up to 5 minutes while the user allows the device on the web. The verifier stays in `chrome.storage.session` and never reaches a UI page.
- **Device tokens.** 15-minute access token and a rotating refresh token in `chrome.storage.local` (`landcat_link`). Refresh is serialized (one network call for any number of concurrent callers; a stale caller reuses the winner's tokens). `DEVICE_REVOKED`, `UNAUTHENTICATED` right after a refresh, or `NOT_VERIFIED` mark the device **Diputus**: tokens cleared, installed scripts kept, "Hubungkan ulang" offered. **Putuskan** forgets the tokens locally; revoking the device on the server is done on the web.
- **Library sync.** On pairing, browser startup, every 45 minutes (`alarms`), `landcat.sync` from the page and **Sinkron sekarang**. Every script's SHA-256 is checked; mismatches are held back and reported as `HASH_MISMATCH`. `426 EXTENSION_OUTDATED` pauses sync until the extension is updated ("Perbarui LandCat Extension"). Sync only *offers*: new scripts and new versions ("Pembaruan tersedia") go through the ordinary review screen with the diff, keep auto-run off, and the installed version keeps running until approved; scripts that leave the library are labelled "Tidak lagi ditugaskan" and never deleted. Synced scripts carry the new trust label **Akun LandCat**. The public catalog flow (`/api/public/scripts`, ES256 signatures) is unchanged.
- **Heartbeat and run summaries.** `POST heartbeat` after every sync attempt with the extension version, browser (`Chrome 131`), the revision actually held (installed scripts' `id.version`, sorted) and the sync status/error code. Finished runs of LandCat-synced scripts are queued as allow-listed summaries (server id + version, outcome, error code, **hostname only**, dry run, start, duration) and sent in batches of ≤ 100 — only when both the account (`device.shareRuns`) and the new local switch **Kirim ringkasan run ke LandCat** allow it.
- **Page bridge.** `landcat.ping` / `pair.begin` / `open` / `sync`, accepted only from the configured LandCat origins: Chromium via `externally_connectable` + `runtime.onMessageExternal`, Firefox (and fallback) via a content script on those origins that relays `window.postMessage` (checks `event.source === window` and the exact origin). The background re-checks the sender's real origin; a `pair.begin` naming another origin is refused.
- **Permissions:** `alarms`; host access, `externally_connectable` (Chromium only) and the bridge content script for the LandCat origin(s). The production origin is `https://landcat.veeutech.app` (see `src/lib/config.ts`); `http://localhost:3000` is allowed in development builds.
- **Tests:** `tests/unit/landcat.test.ts` — code normalization, PKCE (incl. RFC 7636 vector), revision key, run-summary allow-list/hostname/cap, refresh serialization and revocation, sync diffing (new / update / current / withdrawn / hash mismatch), bridge origin checks, manifest ↔ config origin agreement.

## 3.1.0 — 2026-12-07

Implements `audit-improve-12072026.md`. Each entry: user problem → change → security → migration → tests → browser limits.

### P0 — Token correctness and entitlement boundary
- **Problem:** a token was deducted *before* execution although the docs promised success-only charging; concurrent runs/redeems could lose updates; `window.LandCatAdmin.generateCode/resetTokenState` were exposed in every build; the client-side HMAC scheme was presented as a credit system.
- **Change:** pluggable entitlement provider owned by the background (`free` default, `dev-credits`, `remote`). `authorize` reserves capacity, `settle` charges only on success. All mutations serialized by a mutex in one context. Admin helpers removed; dev codes minted with `tools/mint-dev-code.mjs`. `dev-credits` refused in production builds. `remote` defines the server contract and refuses runs without sign-in.
- **Security:** no forgeable credits presented as billing; no admin API on `window`; UI can no longer write balances.
- **Migration:** old `landcat_tokens*` keys are no longer read. Default builds run in free mode.
- **Tests:** `entitlement.test.ts` (success/failure/no-reservation/concurrent authorize/concurrent settle/redeem/tampered/replayed/production guard/remote contract), `run-manager.test.ts` (failed, restricted, permission, dry-run, exhausted), E2E `charged: false` assertions.
- **Limits:** none browser-specific.

### P0 — Target-tab binding
- **Problem:** the background resolved "the active tab" when the message arrived, so a page-panel click could run in a different tab after a focus change.
- **Change:** UI sends the exact `tabId` + the URL the user saw; background rejects `TAB_CHANGED`/`TAB_GONE`. Page-panel runs use `sender.tab`. Page/auto triggers must match the script pattern and may only run stored, enabled scripts (no arbitrary code from content scripts).
- **Tests:** unit tab-binding suite; E2E "run:start targets the requested tab…" and page-panel run while another tab is focused.

### P0 — Auto-run charging and silent failures
- **Problem:** auto-run charged before running and swallowed errors (`.catch(() => {})`).
- **Change:** auto-run goes through the run manager (success-only charging, history), badge + optional notification on failure, skipped confirmations recorded.
- **Tests:** `autorun.test.ts`, E2E auto-run.

### P1 — Execution isolation, history, timeout, cancel
- Per-run log buffers keyed by run id (previous global `__landcatLogs` swapped buffers between concurrent runs). Configurable timeout, cooperative cancel + background deadline, bounded local history with redacted URLs, `INTERRUPTED` recovery. Tests: `executor.test.ts` (jsdom), run-manager, E2E concurrency/timeout. Limit: page JS cannot be force-killed.

### P1 — Auto-run rebuilt as opt-in
- Off by default; requires a specific pattern and confirmation; per-script ask-first (page-panel prompt), dry run, debounce; global switch and concurrency limit. Migration: every v1 script with `autoRun: true` is switched off and a notice explains it.

### P1 — Import trust controls
- Review screen before any install; HTTPS-only (`URL` parsing); size/count/field/time bounds; content hash + source metadata; duplicate/update/conflict detection with diff and restore points; trust labels; signed catalog manifests (ECDSA P-256) and allowlisted origins; no default "marketplace" claim; explicit per-origin grant when a source lacks CORS. Tests: `import.test.ts`, `catalog-bundle.test.ts`, E2E import review.

### P1 — Permissions and page impact
- Removed `<all_urls>` host access and the all-sites content script. Static access only to `*.atrbpn.go.id`; other origins requested per origin at run/import time. Page panel injects nothing unless an enabled script matches (or a confirmation is pending) and can be turned off. URL patterns ignore ports like browser match patterns. Firefox: added `scripting` permission, gecko id, min version 128, `browserAction` badge. E2E verifies no injection on fresh install and on other sites.

### P1 — First-run consistency
- The README claimed 11 scripts were seeded automatically; nothing was. Now: no silent seeding; welcome flow with a safe test script on the current page; 11 BPN + 2 starter templates, versioned, dry-run aware, explicit install, update with diff + restore point.

### P2 — Library at scale, export/import
- Search, filters (matching page, favorites, enabled, auto-run, updates), sort, tags, favorites, bulk enable/disable/export/delete; JSON export/import with schema version, validation and merge/replace preview; revisions and restore points; validation at every boundary (`validation.ts`).

### P2 — UX, accessibility, language
- Native `alert`/`confirm` replaced by an accessible `<dialog>` and an `aria-live` toast region; every input labelled, icon buttons named, visible focus rings, switches with `role="switch"`; loading/empty/error states; consistent English UI (BPN terms kept); accent fill darkened to meet 4.5:1 with white text.

### Engineering
- `pnpm test`, `test:e2e`, `lint`, `lint:firefox`, `check`; GitHub Actions CI with `pnpm audit`; ESLint; error taxonomy (`errors.ts`) and privacy-preserving diagnostics (`diagnostics.ts`); package/manifest versions aligned at 3.1.0; author metadata; MIT `LICENSE`; removed unrelated Extension.js screenshots; LandCat logo replaces the Extension.js placeholder, with trimmed per-size icons generated by `tools/make-icons.py` from the master `src/images/landcat-logo-v1.png`.

### Known gaps
- `remote` entitlement has no sign-in flow and has not been tested against a real server.
- Firefox runtime behaviour is verified by build + `web-ext lint` only.
- No Indonesian localization yet (UI is consistently English).
