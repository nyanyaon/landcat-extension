# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: non-technical ATR/BPN land-office staff (clerks) who run automation scripts someone else prepared — usually assigned to them on LandCat web and synced to a paired extension, or shared through import links — on the ATR/BPN web applications (Buku Tanah, Persil, Surat Ukur, Data Elektronik) while doing their daily record work. They work in a browser with the LandCat side panel docked beside the live government site.

Secondary: a small number of power users who write or adapt scripts themselves.

## Product Purpose

LandCat (Land Administrator Catalyst) is a local-first browser extension that lets staff review and run small automation scripts on the page they have open — extract table rows to a file, validate or update records in bulk. Success is a clerk finishing a repetitive batch in minutes, knowing before every click exactly which page a script will act on and whether it will change server data.

## Positioning

Safety-first automation on live government records: every run is bound to one named tab, scripts that change server data are marked and can be dry-run first, nothing installs without review, and everything stays in the browser. The core utility (sample and installed scripts, running, history) works without an account; sign-in gates only creating your own scripts and cloud capabilities (sync of private scripts).

## Operating Context

- Narrow browser side panel (Chromium side panel / Firefox sidebar), roughly 320–480 px wide, next to the live ATR/BPN page. Also a toolbar popup and a floating page panel on `*.atrbpn.go.id`.
- Runs target the active tab; the destination is shown before a click. Sensitive runs (pattern mismatch, broad pattern, changes data) need confirmation.
- Runs can be long (BPN batches up to 15–30 min); cancel and time limits are cooperative.
- History is local (default last 100 runs), URLs stored without query strings.

## Capabilities and Constraints

- Stack: Extension.js, React 18, TypeScript, Tailwind CSS v4, lucide-react. Chromium MV3 + Firefox MV2 (128+).
- No built-in templates. A fresh install gets two sample scripts (one read-only, one change demo), seeded once into an empty library. Whether a script changes data is inferred from its code. Dry run turns `LandCat.mutate`, clicks, and submits into reports.
- Import from URL with review screen and trust labels (Trusted origin, Unsigned, Local dev; legacy Signed); LandCat scripts arrive only through the paired account's signed library; JSON library export/import; restore points; auto-run (off by default, specific pattern + confirmation).
- Entitlement providers: free (default), dev-credits (development only), remote.
- Authentication: not yet backed by a server. Built as an `AuthProvider` interface with a local development stub (fake Google / email sign-in, clearly labelled); a real backend plugs in later. Undecided: which identity backend, what cloud sync stores.
- UI language: English, with Indonesian domain terms kept as-is (Buku Tanah, Persil, Surat Ukur, Data Elektronik, Validasi, Mutakhirkan).

## Brand Commitments

- Name: LandCat, "Land Administrator Catalyst". Logo: `src/images/landcat-logo-v1.png` and per-size icons in `src/images/icons/`.
- Voice: plain language, calm, precise about consequences; never hypes. Errors say what happened and what to do, concisely.
- Brief-pinned visual constraints (from the redesign brief): modern productivity-tool feel, light mode first with optional dark mode, soft neutral surfaces, subtle borders, one restrained accent; no dense dashboards, card overload, or bright gradients.

## Evidence on Hand

- Sample scripts: `src/lib/samples.ts`. Original BPN console snippets: `example-script/`.
- No user research, testimonials, usage numbers, or customer claims exist; do not fabricate any.

## Product Principles

1. Login gates custom-script creation, never the core utility.
2. Show the destination and the consequence before the click: which page, and whether data changes.
3. Read-only is the default path; changing data is explicit, labelled in words (not color alone), and dry-runnable.
4. Plain language first; raw logs, code, and developer settings are one disclosure away, not up front.
5. Local-first: nothing leaves the browser unless the user chooses a cloud capability.

## Accessibility & Inclusion

High contrast (WCAG AA minimum), full keyboard navigation, large click targets (≥ 32 px in the narrow panel), status communicated by text and icon in addition to color, concise error messages, reduced-motion respected.
