# LandCat

> Land Administrator Catalyst — a local-first browser extension for running automation scripts on ATR/BPN (atrbpn.go.id) pages and other sites you explicitly allow.

Built with Extension.js, React 18, TypeScript, Tailwind CSS v4 and lucide-react. Chromium (MV3) and Firefox (MV2, 128+).

## Surfaces

- **Side panel** — the manager: script library (search, filters, tags, favorites, bulk actions), run options, run view with cancel, run history, onboarding, settings.
- **Toolbar popup** — quick launcher for the current tab, with dry run and an inline destination check.
- **Page panel** — a floating panel on `*.atrbpn.go.id` pages only, shown only when at least one enabled script matches the page (or an auto-run waits for confirmation). Nothing is injected into other sites.

## Where scripts come from

Only from **LandCat web**. An admin publishes a script and assigns it to accounts there; this extension, once paired with a verified account, receives the signed library and installs every assigned script that passes verification (see *LandCat account* below). There is no other way in: no samples, no editor or wizard, no import from a link, file or catalog, no duplicate, no restore of an earlier version, and the background runs only installed scripts (a `run:start` carrying code is refused). `saveScript` itself refuses any source but the paired account (`NOT_FROM_LANDCAT`).

Locally a user can still turn a script on or off, favourite it, tag it, set its time limit and auto-run (**Run options**), export the library, and delete scripts.

Scripts installed before 3.5.0 from elsewhere (samples, written here, imported, catalog, templates) stay and keep running, labelled **Lama · bukan dari LandCat**. Their code can't be changed and nothing can add more.

## First run

The side panel opens on a welcome screen that explains scripts come from the admin, shows which tab is the current target, and offers **Hubungkan akun LandCat** or the (empty) Scripts page.

## Running scripts

Every run is bound to **one specific tab**, chosen when you click:

- side panel / popup: the active tab of that window, shown in the **Target** bar before you click; the background refuses the run if that tab has navigated since (`TAB_CHANGED`);
- page panel: the tab that sent the click — the background takes it from the message sender, never from "the active tab".

Before running, LandCat asks for confirmation and shows the destination when the script has no URL pattern, the pattern does not match the page, or the pattern is broad (`*://*/*`, `*.com`, …).

Each run gets an id and its own log buffer inside the page, so concurrent runs never mix logs. Runs have a time limit (default 5 min; per script or in Settings). Timeouts and **Cancel** are cooperative in the page (`LandCat.wait`, `waitFor`, `scrollUntilEnd`, `mutate` and `checkCancelled()` stop; `LandCat.signal` aborts fetches) and enforced by the background, which stops waiting and records the outcome even if the page is stuck. JavaScript cannot be force-killed inside a page, so code that ignores the signal may keep running until the page is closed.

### Run history

Every run — manual, page panel, auto-run, blocked or skipped — is stored locally (default last 100) with status, error code, target hostname and URL **without query string or fragment**, timestamps, duration, script revision, dry-run flag, whether it was charged, the result (capped at 16 KB) and logs (capped at 200 lines).

### Error codes

`RESTRICTED_PAGE`, `TAB_GONE`, `TAB_CHANGED`, `PERMISSION_DENIED`, `PATTERN_MISMATCH`, `SCRIPT_DISABLED`, `SCRIPT_ERROR`, `TIMEOUT`, `CANCELLED`, `INJECTION_FAILED`, `NO_ENTITLEMENT`, `ENTITLEMENT_UNAVAILABLE`, `INTERRUPTED` (worker restarted mid-run), `CONFIRMATION_UNAVAILABLE` (auto-run skipped), plus `IMPORT_*` codes. See `src/lib/errors.ts`.

## Auto-run

Off by default for every script. Turning it on requires a valid, **specific** URL pattern and an explicit confirmation. Per script: ask before running (default on — shows a Run/Skip prompt in the page panel), dry run, and frequency per tab (debounce). Globally: a master switch, a concurrency limit (default 2) and optional desktop notifications. Failures set a `!` badge on the toolbar icon for that tab and are always in History; an auto-run that needs confirmation where no page panel exists is recorded as *skipped*, never dropped. Failed auto-runs are never charged.

## Entitlement (run metering)

The background owns a pluggable provider (`src/lib/entitlement/`). Only a run that **succeeds** can be charged; failed, timed-out, cancelled, blocked, restricted-page and dry runs are free. All mutations are serialized in the background, and capacity is reserved at start so concurrent runs cannot overspend.

| Mode | Build env | What it is |
| --- | --- | --- |
| `free` (default) | — | Unmetered local mode. No credits, no codes. |
| `dev-credits` | `EXTENSION_PUBLIC_ENTITLEMENT=dev-credits`, `EXTENSION_PUBLIC_DEV_CREDIT_SECRET=…` | **Development only.** Local counter + 16-digit HMAC codes. The secret ships in the bundle and the balance lives in editable local storage, so this is *not* billing or enforcement. Refused in production builds. Mint codes with `pnpm mint-dev-code <amount> <secret>`. |
| `remote` | `EXTENSION_PUBLIC_ENTITLEMENT=remote`, `EXTENSION_PUBLIC_ENTITLEMENT_URL=https://…` | Server-owned entitlement. Contract documented in `src/lib/entitlement/remote.ts` (`/v1/entitlement`, `/v1/runs/authorize`, `/v1/runs/settle`, `/v1/redeem`). Sign-in is not implemented yet; without a token the provider refuses runs and says so. |

There is no admin API on `window` in any build.

## Trust

There is no review step in the extension (since 3.6.0). The user chooses on LandCat web: the admin decides who may install a script, and the user presses *Pasang* on *Script Tersedia* to add it to their library (*Lepas* removes it). After a sync whose library signature and per-script SHA-256 both verify, new assigned scripts are installed with auto-run off, and changed ones are replaced in place, keeping their local settings (on/off, tags, time limit, auto-run). Script detail shows name, description, target pattern, safety tag, publisher, version and trust label before any run.

- Each installed script stores source URL, remote id, publisher, version, updated time, trust label and content hash.
- **Trust labels**: *Akun LandCat* (from the paired account's signed library; SHA-256 checked). Scripts installed before 3.5.0 may still carry *Signed*, *Trusted origin*, *Unsigned* or *Local dev*.
- **Catalogs, link and file import** were removed in 3.5.0. LandCat web retired `/api/public/scripts` (it answers `410 Gone`).

## LandCat account (pairing and sync)

The only source of scripts. Pairs this browser with a verified account on the LandCat web app (ADR-0012 there) so scripts assigned to that account are **offered** here.

- **Pairing** starts on the LandCat page (*Extension Saya*): the page relays a 6-character code to the extension, which shows it in the side panel (*Akun LandCat*) next to the account origin. Press **Hubungkan** only if it matches the page, then allow the device on the page. The code can also be typed in Settings → Akun LandCat → *Hubungkan dengan kode*. PKCE S256; no password ever reaches the extension.
- **Sync** (`GET /api/extension/v1/library`) runs on pairing, browser start, every 45 min, on request from the page and with *Sinkron sekarang*. The library must carry `signature: {keyId, alg: 'ES256', value}` — an ECDSA P-256/SHA-256 signature over the canonical JSON (keys sorted recursively) of `scripts` as received — made with a key pinned in the build (see *Signing keys*). A missing, unknown or invalid signature refuses the whole library (`SIGNATURE_MISSING`, `SIGNATURE_UNKNOWN_KEY`, `SIGNATURE_INVALID`, reported in the heartbeat); the last good library and every installed script stay as they were. Then each script's SHA-256 is verified. Then new scripts are installed and new versions applied (`applyLibrary`). An entry that cannot be written stays *Belum dipasang* / *Pembaruan tertunda*, the installed version keeps running, and the sync reports `INSTALL_FAILED`; the next sync retries. Any script from the paired account that leaves the library — *Lepas* on the web, the admin dropped the user as a recipient, or withdrew it — is deleted on that sync (`removedFromLibrary`); a script whose download failed its hash check is never deleted. Entries carry `delivery` (`self` from current servers), kept for diagnostics only. Deleting a script that is still delivered lasts only until the next sync.
- **Sent to LandCat:** heartbeat (extension version, browser name + major version, revision of the LandCat scripts installed, sync status/error code) and — unless switched off by you or the account — run summaries of LandCat scripts only: script id/version, outcome, error code, hostname, dry run, start time, duration. Never URLs, page content, form values, logs, results or cookies.
- **Tokens** live in `chrome.storage.local` (`landcat_link`); *Putuskan* deletes them (revoke the device on the web to cut it off server-side).
- **Signing keys:** `src/lib/config.ts` → `LANDCAT_SIGNING_KEYS`, or `EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS` (JSON `[{"keyId", "jwk": {"kty": "EC", "crv": "P-256", "x", "y"}}]`; only public members are kept). Never read from the server or from settings. Production builds always require a signature; development builds require one once any key is pinned, and otherwise accept an unsigned library from a local LandCat without a signing key. LandCat web shows the public key in this exact shape under *Scripts → Extension → Pengiriman script*. During rotation, pin the old and new keys together.
- **Origins:** `src/lib/config.ts` → `LANDCAT_PRODUCTION_ORIGINS` (`https://landcat.veeutech.app`) and `LANDCAT_DEV_ORIGIN` (`http://localhost:3000`, development builds; production builds only if listed in `EXTENSION_PUBLIC_LANDCAT_ORIGINS`). Each origin must also appear in `src/manifest.json` (bridge content script, `chromium:externally_connectable`, host permissions) — a unit test checks this.

## Library export

Export all or selected scripts as JSON (`format: "landcat.scripts"`, `schemaVersion: 2`) for your records. An export can't be imported back.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Scripts, settings, history — all local. |
| `scripting` | Inject the runner into the chosen tab. |
| `activeTab` | Popup runs on the current tab without a host prompt. |
| `tabs` | Read the target tab's URL to show the destination *before* running, bind runs to that tab and match auto-run patterns. |
| host `*://*.atrbpn.go.id/*` | Core domain: page panel and runs without prompts. |
| optional host `*://*/*` | Requested **per origin** the first time you run on another site. |
| optional `notifications` | Only if you enable auto-run notifications. |
| `sidePanel` (Chromium) | The manager. |
| `alarms` | Periodic LandCat library sync. |
| host + content script on the LandCat origin(s), `externally_connectable` (Chromium) | Page bridge with the LandCat web app and its `/api/extension/v1` API. Nothing is injected elsewhere. |

Removed in 3.1: `<all_urls>` host access and the content script on every site.

### Restricted pages and browser differences

Scripts never run on: `chrome://`, `edge://`, `about:`, `chrome-extension://`, `moz-extension://`, `view-source:`, the Chrome Web Store (`chrome.google.com/webstore`, `chromewebstore.google.com`), Edge Add-ons, `addons.mozilla.org`. Pages whose CSP forbids `eval` also block scripts (the runner uses `new Function` in the page world).

- Firefox uses MV2 (`browser_action`, `sidebar_action`, `scripting` with `world: 'MAIN'` needs Firefox 128+). The toolbar badge uses `browserAction` there.
- Chromium MV3 service workers can be stopped by the browser; a run interrupted that way is marked `INTERRUPTED` on next start.
- Firefox runtime behaviour is **not** covered by automated E2E tests (Playwright cannot load Firefox extensions); CI builds it and runs `web-ext lint`.

## Helper API

| Call | Purpose |
| --- | --- |
| `LandCat.getData / getAll / getValue / getTable` | Read the page. |
| `await LandCat.mutate(label, fn)` | Run a side effect, or only log it in dry run. |
| `LandCat.fillForm / click / submit` | Interact (skipped in dry run). |
| `await LandCat.scrollUntilEnd({maxMs?})` | Scroll BPN infinite lists until `window.hasReachedEndOfInfiniteScroll`. |
| `await LandCat.waitFor(sel, ms?)`, `await LandCat.wait(ms)` | Wait (cancellable). |
| `LandCat.checkCancelled()`, `LandCat.signal` | Cooperative cancel / timeout. |
| `LandCat.download(name, data)` | Save JSON/text. |
| `LandCat.log / warn / error` | Per-run logs. |
| `LandCat.dryRun`, `LandCat.runId` | Run context. |
| `LandCat.mountUI / unmountUI` | Inject your own page UI. |

The returned value becomes the result.

## Development

```bash
pnpm install
pnpm dev                 # Chromium with hot reload
pnpm dev -- --browser=firefox
pnpm lint                # ESLint
pnpm typecheck           # tsc --noEmit
pnpm test                # unit tests (Vitest)
pnpm test:e2e            # builds dist/chrome, runs Playwright against the real extension
pnpm lint:firefox        # Firefox build + web-ext lint
pnpm check               # lint + typecheck + unit + both builds
```

E2E maps `dokumen.atrbpn.go.id` to a local fixture server (`--host-resolver-rules`), so the real content-script match and host permissions are exercised. Set `LANDCAT_CHROMIUM` to choose the Chromium binary (defaults to the one Extension.js downloads, else Playwright's).

CI (`.github/workflows/ci.yml`): install, `pnpm audit` (high+), lint, typecheck, unit tests, Chromium build, Firefox build + web-ext lint, Playwright E2E.

## Storage keys and migrations

`landcat_scripts` (schema 2), `landcat_schema_version`, `landcat_settings`, `landcat_run_history`, `landcat_migration_notices`, `landcat_diagnostics`, `landcat_link`, `landcat_link_library`, `landcat_link_run_queue` (and `landcat_link_pairing` in session storage while pairing); dev mode only: `landcat_dev_credits`, `landcat_dev_used_codes`. Keys left by earlier versions (`landcat_restore_points`, `landcat_backup_before_import`, `landcat_samples_seeded`, `landcat_account`) and the `catalogUrl` / `catalogKeys` / `trustedOrigins` settings fields are deleted by `ensureMigrated` on upgrade, regardless of schema version; scripts and history are never touched. Migration v1 → v2 runs automatically from the background on install/startup and from every UI entry point; it is idempotent and covered by unit tests. See `CHANGELOG.md`.

## Project layout

```
src/
  background.ts            message routing, auto-run wiring, badge/notifications
  background/run-manager.ts  tab validation, entitlement authorize/settle, timeout, cancel, history
  background/autorun.ts    opt-in auto-run queue
  lib/                     executor, storage + migrations, validation, history, settings,
                           entitlement/, landcat/ (pairing, sync, signature), import-scripts (install of library offers), bundle (export), url-match, errors, diagnostics
  ui/                      shared components (Button, Field, Dialog, Toast, badges), hooks, run client
  sidebar/                 manager app and views
  popup/                   toolbar popup
  content/                 ATR/BPN page panel (shadow DOM)
tests/unit/                Vitest
tests/e2e/                 Playwright against dist/chrome
tools/mint-dev-code.mjs    dev-credit code generator
example-script/            original BPN console snippets (reference material)
```

## License

MIT — see `LICENSE`.
