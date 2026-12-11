# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: non-technical ATR/BPN land-office staff (clerks) who run automation scripts their admin published and assigned to them on LandCat web, synced to a paired extension, on the ATR/BPN web applications (Buku Tanah, Persil, Surat Ukur, Data Elektronik) while doing their daily record work. They work in a browser with the LandCat side panel docked beside the live government site.

Script authors work on LandCat web (admins), not in the extension.

## Product Purpose

LandCat (Land Administrator Catalyst) is a local-first browser extension that lets staff run small automation scripts on the page they have open — extract table rows to a file, validate or update records in bulk. Success is a clerk finishing a repetitive batch in minutes, knowing before every click exactly which page a script will act on and whether it will change server data.

## Positioning

Safety-first automation on live government records: every run is bound to one named tab, scripts that change server data are marked and can be dry-run first, and scripts come only from LandCat web, signed and hash-checked. The extension is a paired execution client: it receives, installs, runs and reports; it never authors, imports or edits code.

## Operating Context

- Narrow browser side panel (Chromium side panel / Firefox sidebar), roughly 320–480 px wide, next to the live ATR/BPN page. Also a toolbar popup and a floating page panel on `*.atrbpn.go.id`.
- Runs target the active tab; the destination is shown before a click. Sensitive runs (pattern mismatch, broad pattern, changes data) need confirmation.
- Runs can be long (BPN batches up to 15–30 min); cancel and time limits are cooperative.
- History is local (default last 100 runs), URLs stored without query strings.

## Capabilities and Constraints

- Stack: Extension.js, React 18, TypeScript, Tailwind CSS v4, lucide-react. Chromium MV3 + Firefox MV2 (128+).
- No built-in templates or sample scripts. Whether a script changes data is inferred from its code. Dry run turns `LandCat.mutate`, clicks, and submits into reports.
- Scripts arrive only through the paired account's signed library and install once verified: the library is exactly what the user chose with Pasang on LandCat web, among the scripts the admin lets them install (3.7.1); there is no review step in the extension; JSON library export (no import); local run options; auto-run (off by default, specific pattern + confirmation). Scripts installed before 3.5.0 from elsewhere keep running, labelled legacy, and can't be edited.
- Entitlement providers: free (default), dev-credits (development only), remote.
- Identity: the paired LandCat account (per-device pairing, ADR-0012). There is no separate extension sign-in.
- UI language: English, with Indonesian domain terms kept as-is (Buku Tanah, Persil, Surat Ukur, Data Elektronik, Validasi, Mutakhirkan).

## Brand Commitments

- Name: LandCat, "Land Administrator Catalyst". Logo: `src/images/landcat-logo-v1.png` and per-size icons in `src/images/icons/`.
- Voice: plain language, calm, precise about consequences; never hypes. Errors say what happened and what to do, concisely.
- Brief-pinned visual constraints (from the redesign brief): modern productivity-tool feel, light mode first with optional dark mode, soft neutral surfaces, subtle borders, one restrained accent; no dense dashboards, card overload, or bright gradients.

## Evidence on Hand

- Original BPN console snippets: `example-script/` (reference for scripts admins author on LandCat web).
- No user research, testimonials, usage numbers, or customer claims exist; do not fabricate any.

## Product Principles

1. LandCat web is the only authority over which scripts exist here; the extension never creates, imports or edits code.
2. Show the destination and the consequence before the click: which page, and whether data changes.
3. Read-only is the default path; changing data is explicit, labelled in words (not color alone), and dry-runnable.
4. Plain language first; raw logs, code, and developer settings are one disclosure away, not up front.
5. Local-first: nothing leaves the browser unless the user chooses a cloud capability.

## Accessibility & Inclusion

High contrast (WCAG AA minimum), full keyboard navigation, large click targets (≥ 32 px in the narrow panel), status communicated by text and icon in addition to color, concise error messages, reduced-motion respected.
