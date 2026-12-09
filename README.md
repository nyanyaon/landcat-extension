# LandCat

> Land Administrator Catalyst — a local-first browser extension for reviewing and running automation scripts on ATR/BPN (atrbpn.go.id) pages and other sites you explicitly allow.

Built with Extension.js, React 18, TypeScript, Tailwind CSS v4 and lucide-react. Chromium (MV3) and Firefox (MV2, 128+).

## Surfaces

- **Side panel** — the manager: script library (search, filters, tags, favorites, bulk actions), editor, run view with cancel, run history, onboarding, import review, settings.
- **Toolbar popup** — quick launcher for the current tab, with dry run and an inline destination check.
- **Page panel** — a floating panel on `*.atrbpn.go.id` pages only, shown only when at least one enabled script matches the page (or an auto-run waits for confirmation). Nothing is injected into other sites.

## First run

A fresh install puts two **sample scripts** in the library (`src/lib/samples.ts`), then opens the side panel on a welcome screen that:

1. shows which tab is the current target;
2. runs the read-only **Page check (safe test)** sample on the current page;
3. leads to the Scripts page.

| Sample | What it does | Changes data |
| --- | --- | --- |
| Page check (safe test) | Reads title, path, headings and the number of tables | no |
| Outline tables (change demo) | Outlines each table on the page, in the browser only, through `LandCat.mutate`, so **Dry run** only reports it | demo (page only) |

Samples are seeded once, and only into an empty library: deleting them keeps them deleted, and upgrades never touch an existing library. The empty Scripts page offers **Add sample scripts** to put them back.

LandCat no longer ships built-in templates (removed after 3.2.0). Scripts installed from templates in earlier versions keep working as ordinary scripts. Share scripts through import links, or assign them on LandCat web to accounts paired with this extension.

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

## Import and trust

Nothing fetched is installed without the **review screen**: name, description, target pattern (broad patterns highlighted), publisher, version, updated time, size, SHA-256, source URL, trust label, full code (or a diff for updates) and a safety warning.

- Sources must be `https://` (`http://localhost` allowed for development), parsed with `URL`; credentials in URLs are refused.
- Limits: 1 MB response (streamed, enforced while reading), 100 scripts, 15 s timeout, field lengths (name 120, description 1000, pattern 500, code 200 000).
- If the server does not allow cross-origin reads, LandCat offers **Allow and retry**, which asks for read access to that one origin.
- Each installed script stores source URL, remote id, publisher, version, updated time, trust label and content hash. Re-importing detects duplicates: *identical* (offer reinstall), *update* (diff + restore point), *conflict* (same name from elsewhere → install as copy).
- **Trust labels**: *Signed* (legacy: installed from a signed catalog before 3.5.0), *Trusted origin* (origin you allowlisted, not signed), *Unsigned*, *Local dev*, *Akun LandCat* (synced from the paired account; SHA-256 checked).
- **Catalogs** were removed in 3.5.0. LandCat web retired `/api/public/scripts` (it answers `410 Gone`); scripts from LandCat arrive only through the paired account's signed library below.

## LandCat account (pairing and sync)

Optional. Pairs this browser with a verified account on the LandCat web app (ADR-0012 there) so scripts assigned to that account are **offered** here.

- **Pairing** starts on the LandCat page (*Extension Saya*): the page relays a 6-character code to the extension, which shows it in the side panel (*Akun LandCat*) next to the account origin. Press **Hubungkan** only if it matches the page, then allow the device on the page. The code can also be typed in Settings → Akun LandCat → *Hubungkan dengan kode*. PKCE S256; no password ever reaches the extension.
- **Sync** (`GET /api/extension/v1/library`) runs on pairing, browser start, every 45 min, on request from the page and with *Sinkron sekarang*. The library must carry `signature: {keyId, alg: 'ES256', value}` — an ECDSA P-256/SHA-256 signature over the canonical JSON (keys sorted recursively) of `scripts` as received — made with a key pinned in the build (see *Signing keys*). A missing, unknown or invalid signature refuses the whole library (`SIGNATURE_MISSING`, `SIGNATURE_UNKNOWN_KEY`, `SIGNATURE_INVALID`, reported in the heartbeat); the last good library and every installed script stay as they were. Then each script's SHA-256 is verified. New scripts and new versions go through the review screen (diff for updates; auto-run stays off); until approved, the installed version keeps running. Withdrawn scripts are labelled *Tidak lagi ditugaskan* and are never deleted automatically.
- **Sent to LandCat:** heartbeat (extension version, browser name + major version, revision of the LandCat scripts installed, sync status/error code) and — unless switched off by you or the account — run summaries of LandCat scripts only: script id/version, outcome, error code, hostname, dry run, start time, duration. Never URLs, page content, form values, logs, results or cookies.
- **Tokens** live in `chrome.storage.local` (`landcat_link`); *Putuskan* deletes them (revoke the device on the web to cut it off server-side).
- **Signing keys:** `src/lib/config.ts` → `LANDCAT_SIGNING_KEYS`, or `EXTENSION_PUBLIC_LANDCAT_SIGNING_KEYS` (JSON `[{"keyId", "jwk": {"kty": "EC", "crv": "P-256", "x", "y"}}]`; only public members are kept). Never read from the server or from settings. Production builds always require a signature; development builds require one once any key is pinned, and otherwise accept an unsigned library from a local LandCat without a signing key. LandCat web shows the public key in this exact shape under *Scripts → Extension → Pengiriman script*. During rotation, pin the old and new keys together.
- **Origins:** `src/lib/config.ts` → `LANDCAT_PRODUCTION_ORIGINS` (`https://landcat.veeutech.app`) and `LANDCAT_DEV_ORIGIN` (`http://localhost:3000`, development builds; production builds only if listed in `EXTENSION_PUBLIC_LANDCAT_ORIGINS`). Each origin must also appear in `src/manifest.json` (bridge content script, `chromium:externally_connectable`, host permissions) — a unit test checks this.

## Library export / import

Export all or selected scripts as JSON (`format: "landcat.scripts"`, `schemaVersion: 2`). Importing a file shows a preview (new / changed / unchanged / invalid) and lets you **merge** (changed scripts keep a restore point) or **replace** (the previous library is backed up under `landcat_backup_before_import`). Imported auto-run is always switched off.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Scripts, settings, history — all local. |
| `scripting` | Inject the runner into the chosen tab. |
| `activeTab` | Popup runs on the current tab without a host prompt. |
| `tabs` | Read the target tab's URL to show the destination *before* running, bind runs to that tab and match auto-run patterns. |
| host `*://*.atrbpn.go.id/*` | Core domain: page panel and runs without prompts. |
| optional host `*://*/*` | Requested **per origin** the first time you run on (or import from) another site. |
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

`landcat_scripts` (schema 2), `landcat_schema_version`, `landcat_settings`, `landcat_run_history`, `landcat_restore_points`, `landcat_migration_notices`, `landcat_diagnostics`, `landcat_backup_before_import`, `landcat_link`, `landcat_link_library`, `landcat_link_run_queue` (and `landcat_link_pairing` in session storage while pairing); dev mode only: `landcat_dev_credits`, `landcat_dev_used_codes`. Migration v1 → v2 runs automatically from the background on install/startup and from every UI entry point; it is idempotent and covered by unit tests. See `CHANGELOG.md`.

## Project layout

```
src/
  background.ts            message routing, auto-run wiring, badge/notifications
  background/run-manager.ts  tab validation, entitlement authorize/settle, timeout, cancel, history
  background/autorun.ts    opt-in auto-run queue
  lib/                     executor, storage + migrations, validation, history, settings,
                           entitlement/, landcat/ (pairing, sync, signature), import-scripts, bundle, samples, url-match, errors, diagnostics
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
