# LandCat design system

Scope: the side panel, the toolbar popup and the shared `src/ui` kit. The in-page panel (`src/content`) keeps its own shadow-DOM styles.

World: **Permit Tag.** Every script shows a consequence tag before anyone acts on it. A run that changes data is confirmed on a short permit sheet: where it runs, what it does, whether it was dry-run, and an acknowledgement in words. Calm productivity surfaces: light by default, dark when you choose it.

## Colour

Tokens live in `src/ui/theme.css` (Tailwind v4 `@theme`). Dark mode overrides the same variables under `:root[data-theme="dark"]` (or `system` when the OS is dark). The `Settings.theme` value (`light` by default) is applied by `useApplyTheme`.

| Role | Light | Dark | Use |
|---|---|---|---|
| `bg` | #f6f6f3 | #111418 | Panel ground (warm paper neutral) |
| `surface` | #ffffff | #181c22 | Sheets: lists, dialogs, settings groups |
| `surface-2/3` | #f1f1ed / #e8e7e1 | #1e232a / #272d36 | Hover, wells, tracks |
| `border` / `border-strong` | #e2e1da / #cbc9bf | #2a3039 / #3a424e | Hairlines / control outlines |
| `fg` / `muted` / `faint` | #1c2230 / #596170 / #7a818d | #e8eaed / #a2aab6 / #848c98 | Text tiers |
| `accent` (teal) | #0e6f78 | #6cc8cf (fill #0f7680) | Action, focus, selection. **Nothing else.** |
| `change` (amber) | #8f4504, fill #b45309 | #f2b46e, fill #c2620e | **Only** for "Makes changes": the tag, the change notice, the "Run and change data" button |
| `ok` / `err` | #1d7043 / #b42318 | #7bd39f / #f4978f | Run outcomes, read-only tag, errors and cautions |

Rules: amber never marks a warning that isn't about changing data. Pattern mismatches, unsigned sources and failures use `err`. Every status is carried by a word and an icon too, never by colour alone.

## Type

System UI stack (`--font-sans`) and system mono for code, paths and logs only. Base size 13px. Scale: 11–12 labels and meta, 12.5–13.5 body, 14 row titles, 15 view headers, 17 tab titles, 19–22 detail and welcome headings. Tracking runs from −0.01 to −0.02em on headings. Tabular numerals everywhere.

## Space and shape

4px grid. Views are padded 16px with 12–24px between groups. Radii: controls 8px (`rounded-lg`), lists, notices and inputs 12px (`rounded-xl`), sheets and dialogs 16px (`rounded-2xl`), filter chips are pills. Elevation is declared once per element: lists and sheets use `--shadow-sheet`, dialogs, menus and toasts use `--shadow-dialog`.

## Components (`src/ui`)

- **Button** (`Button.tsx`): variants `primary` (teal, the screen's one action), `secondary`, `ghost`, `change` (amber, confirms a data change), `danger`. Sizes `sm` 32px, `md` 40px, `lg` 44px. Also `IconButton` (label required) and `TextButton`.
- **SafetyTag** (`badges.tsx`): a notched hang-tag with an eyelet (`.lc-tag`), labelled *Read-only* (ok) or *Makes changes* (amber).
- **StatusStamp**: an uppercase stamped word with an icon: Done, Failed, Timed out, Cancelled, Blocked, Skipped, Running, Dry run. Use `fixed` to get a 92px column in lists.
- **Badge**, **TrustBadge**: small factual labels.
- **Modal** and **ConfirmProvider** (`Dialog.tsx`): native `<dialog>`. Destructive confirms focus Cancel first.
- **kit.tsx**: `ViewHeader`, `SectionTitle`, `EmptyState` (one primary next step), `Notice` (info / change / err / safe), `Segmented` (pill filters with counts), `Disclosure` (logs, code, Advanced), `Facts` (ruled key/value), `Menu` (overflow, arrow keys), `Steps` (wizard progress), `Avatar`, `CheckLine` (permit checklist row).
- **Field.tsx**: 36px inputs with a teal focus halo; `Toggle` is a 20×36 switch on a native checkbox.

## Patterns

- **Shell**: header (logo, account chip or "Sign in"), then the *Acting on* target band (always visible), then underline tabs: Scripts, History, Settings.
- **Lists** are one ruled sheet, not separate cards. A row has the name (button opens detail), purpose, tag, site and a solid Run at the right.
- **Run permit** (`sidebar/components/RunPermit.tsx`): opens for runs that change data or have a pattern warning. Run and change data stays disabled until "I understand this will change records on {host}" is checked, and "Dry run first" is always offered.
- **Login gate** (`sidebar/components/CreateGate.tsx`): `useCreateScript().create()` / `requireAccount()` gate creating and duplicating scripts. Sample scripts, imports and runs are never gated. The gate's secondary action is "Continue without an account" (back to Scripts).
- **Wizard**: 5 steps. The script can only be saved turned on after a successful dry run.
- **Akun LandCat** (`sidebar/views/LandcatAccount.tsx`, Settings section and a pushed screen opened by a pairing from the web): the pairing code sits on a monospace well split 3-3 with a short rule, next to the account origin; the one primary action is *Hubungkan*. Link health is a `Badge` with icon and word (Tersinkron, Perlu ditinjau, Sinkron gagal, Versi usang, Belum sinkron). Synced scripts wear the `Akun LandCat` trust badge (accent); library rows show *Pembaruan tersedia* / *Tidak lagi ditugaskan* badges. Copy for this feature is Indonesian, matching the LandCat web app.
- **Disclosure over density**: raw logs, error text, code and administrator settings sit behind a disclosure.

## Motion

One entrance (`animate-rise`, transform only, so content is visible even when the animation doesn't run) for dialogs, menus, toasts and wizard steps. The permit's checklist ticks scale in with a stagger (`animate-tick`). Progress uses `lc-indeterminate`. All motion respects `prefers-reduced-motion`.
