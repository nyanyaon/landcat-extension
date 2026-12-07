# LandCat Improvement Implementation Prompt

You are a senior browser-extension engineer, security engineer, product designer, and QA engineer. Improve the existing LandCat extension without changing its core purpose: it is a local-first browser automation tool for BPN/ATR land-administration workflows.

Work in small, reviewable commits. Preserve React, TypeScript, Extension.js, Tailwind, and the current popup/sidebar/content-script architecture unless a change below requires an explicit, justified exception. Do not introduce a backend unless implementing the server-owned entitlement option is specifically approved.

## Non-negotiable outcomes

### 1. Fix token semantics and remove false security claims

- The current implementation deducts a token before execution, but the documented behavior says only successful runs are charged. Make behavior and documentation agree.
- Serialize all local token mutations so concurrent runs/redeems cannot lose updates or create inconsistent balances.
- Remove production exposure of `LandCatAdmin.generateCode` and `LandCatAdmin.resetTokenState`.
- Treat the current client-side HMAC scheme as development-only. Do not claim it is secure billing or entitlement enforcement.
- Provide a clear configuration boundary for a future authenticated, server-owned entitlement provider. If no provider is configured, use an explicitly local/free development mode rather than a pretend-secure credit system.
- Add tests for successful, failed, restricted-page, concurrent, and redemption flows.

### 2. Make script execution safe, attributable, and predictable

- Bind every user-initiated run to the exact originating tab. Do not resolve a later `activeTab` in the background worker.
- Display the destination hostname and script URL pattern before execution when they differ or the pattern is broad.
- Create a per-run ID and isolated log collector. Concurrent scripts must never overwrite or restore another run's logs.
- Add a configurable execution timeout and a user-visible cancel action where browser APIs permit it. Clearly report timeouts.
- Preserve results, logs, status, target URL/hostname, timestamps, duration, and script revision in a bounded local run history.
- Never silently discard auto-run failures.

### 3. Rebuild auto-run as an opt-in safe automation feature

- Keep auto-run disabled by default.
- Require a valid URL pattern and an explicit warning/confirmation before enabling it.
- Add per-script controls for enabled state, execution timeout, run frequency/debounce, and whether user confirmation is required.
- Queue matching auto-runs with a concurrency limit. Show notifications and write every result to run history.
- Provide a dry-run mode for templates that only reports intended actions.
- Do not charge failed auto-runs.

### 4. Establish a trustworthy script-import and marketplace flow

- Do not install remotely fetched code without a review screen. Show source URL, publisher, target pattern, full code, size, version, updated time, and a safety warning.
- Require HTTPS for non-local development sources. Validate parsed URLs with `URL`, not string heuristics.
- Bound response size, script count, field lengths, and request timeouts.
- Store source URL, immutable content hash, publisher/version metadata, and installation timestamp.
- Detect duplicate imports and provide update/diff/reinstall actions instead of silently creating duplicates.
- Design an interface for trusted catalogs: allowlisted origins and signed manifests. Clearly label unsigned/local sources.
- Avoid claiming a marketplace exists unless a usable configured endpoint is available.

### 5. Reduce permissions and page impact

- Audit the need for `<all_urls>`, unconditional content-script injection, and `tabs` permission.
- Prefer `activeTab`, optional host permissions, and dynamic content-script registration where feasible.
- Render the floating page UI only for sites with enabled matching scripts, or make the feature opt-in.
- Keep a documented exception list for browser-restricted URLs and cross-browser differences.
- Verify Chromium and Firefox behavior in automated tests; compile success is not runtime compatibility proof.

### 6. Restore the promised first-run product experience

Choose one product direction and make code, UI, and README consistent:

1. Restore curated, versioned BPN starter templates with an explicit migration/upgrade policy; or
2. Remove all claims that 11 scripts seed automatically and build a truthful onboarding flow.

For the selected direction, include a first-run experience that helps a non-developer create or install a first script. Include safe templates, helper documentation, URL-pattern examples, and a test-on-current-page flow.

### 7. Make the script library usable at scale

- Add sidebar search, filtering, sorting, tags/folders, favorites, and bulk enable/disable/delete/export actions.
- Add JSON export/import with schema versioning, validation, and a preview before replacing/merging local scripts.
- Add script version/revision metadata and a restore point before remote updates.
- Validate script names, URL patterns, code presence, and storage schema at every boundary.

### 8. Improve UX, accessibility, and localization

- Replace native `alert` and `confirm` dialogs with accessible in-app dialogs/toasts.
- Use one language consistently, or add an intentional Indonesian/English localization strategy.
- Associate every label with its input, provide accessible names for icon-only controls, and add visible keyboard focus styles.
- Add loading, empty, success, validation, and recoverable error states for all main workflows.
- Preserve the compact visual system, but use clearer hierarchy for script risk, target domain, run status, and token/entitlement state.

### 9. Establish production-quality engineering controls

- Add a runnable `test` command and CI pipeline for lint, typecheck, unit tests, build, and extension E2E tests.
- Cover storage migrations, URL matching, imports, token behavior, target-tab selection, concurrent execution, auto-run safety, and marketplace review.
- Add structured error taxonomy and privacy-preserving diagnostic logging.
- Align package and manifest versions, replace placeholder author metadata, add a license file, and remove stale/unrelated bundled assets such as the Extension.js screenshot.
- Add release notes, upgrade/migration tests, and a dependency-vulnerability scanning step.

## Acceptance criteria

- A failed, timed-out, or restricted-page execution does not consume a token when the product promises success-only charging.
- A run triggered from a content button cannot execute in a different tab after focus changes.
- Concurrent runs retain separate logs, results, and history records.
- Auto-run is disabled by default, observable, cancellable where feasible, and never fails silently.
- Remote script installation requires an explicit code/source review and flags untrusted origins.
- The extension no longer injects UI into every site unless the user has explicitly enabled that behavior.
- A fresh install has a coherent, truthful first-run workflow.
- `pnpm typecheck`, production builds for Chromium and Firefox, unit tests, and extension E2E tests pass in CI.
- README, manifest, package metadata, and implemented behavior agree.

## Prioritization

Implement in this order:

1. P0: token correctness/entitlement boundary; target-tab binding; auto-run charging and silent failure.
2. P1: import trust controls; execution isolation/history/timeout; permissions reduction; first-run consistency; automated testing.
3. P2: script organization, export/import, accessibility, localization, visual polish, and marketplace updates.
4. P3: optional team backend, analytics, and AI-assisted script authoring. AI features must offer code preview, user approval, and no default transmission of sensitive page data.

For every change, document the user problem, security implications, migration behavior, tests added, and any browser-specific limitations.
