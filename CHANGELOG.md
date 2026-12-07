# Changelog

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
- `pnpm test`, `test:e2e`, `lint`, `lint:firefox`, `check`; GitHub Actions CI with `pnpm audit`; ESLint; error taxonomy (`errors.ts`) and privacy-preserving diagnostics (`diagnostics.ts`); package/manifest versions aligned at 3.1.0; author metadata; MIT `LICENSE`; removed unrelated Extension.js screenshots.

### Known gaps
- LandCat logo (`src/images/landcat-logo-v1.png`) replaces the Extension.js placeholder, but one large PNG serves every size; dedicated 16/32/48/128 px exports would render sharper.
- `remote` entitlement has no sign-in flow and has not been tested against a real server.
- Firefox runtime behaviour is verified by build + `web-ext lint` only.
- No Indonesian localization yet (UI is consistently English).
