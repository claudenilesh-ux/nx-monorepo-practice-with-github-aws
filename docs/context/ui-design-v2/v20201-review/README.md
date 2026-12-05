# V2.02.01 readiness review — corrections (2026-12-04)

Status: **approved by the developer on 2026-12-04** (decisions 1–6, with clarifications below). Everything in this folder is design evidence; application results are in the [implementation report](../../feature-specs/v2.02-foundational-ui/01-design-system-workspace.report.md).

Clarifications at approval: the drawing toolbar is deferred from the live workspace until Spec 02 only, and stays in the V2 product scope, with its design, layout contract, reusable components and gallery demonstration delivered in Spec 01; form-control border tokens `#7C879C` (light) and `#737373` (dark) are approved and applied; panel dividers stay decorative.

## Deliverables

| Item | File |
|---|---|
| Review PDF (placement, gallery demos, representative states) | [V2.02.01-REVIEW.pdf](V2.02.01-REVIEW.pdf) |
| Master PDF, 68 pages | [ARCHLOOM-UI-V02.pdf](../ARCHLOOM-UI-V02.pdf) |
| Contrast matrix | [contrast-matrix.md](contrast-matrix.md) |
| Control placement, desktop | [light](png/placement-desktop-light.png), [light with History](png/placement-desktop-light-history.png), [dark with History](png/placement-desktop-dark-history.png) |
| Control placement, tablet and mobile | [tablet](png/placement-tablet-light.png), [mobile](png/placement-mobile-light.png), [mobile panel](png/placement-mobile-light-history.png) |
| Gallery-only demos | [PNG](png/gallery-demo-only.png) |
| Integrity manifest | [MANIFEST-R03-FONTS.tsv](../MANIFEST-R03-FONTS.tsv) |

## Visual corrections applied to the 60 R03 previews

- Light secondary text and placeholders: `#5D6B82`.
- Light error text and destructive buttons: `#B91C1C` with white (6.47:1). Dark: `#F87171` with navy `#172454` (approved 2026-12-04). The delete-board and discard-drawings confirmations now use the destructive style; the design-system gallery shows the error color.
- Excalifont is Regular 400 only: bold requests removed and `font-synthesis: none` kept. Plus Jakarta Sans 800 is used only by the wordmark (`ARCHLOOM` and its `A` mark).
- Rendered audit: no new clipping, overflow, wrapping or overlap; the only low-contrast text is the coral part of the wordmark (logotype).
- The 8 historical R01 files are unchanged.

## Control placement

Badge numbers match the placement PNGs. Behaviour, labels and role rules are the current V1 ones.

| # | Existing control | V2 position | Shown to |
|---|---|---|---|
| 1 | Wordmark mark | Rail top (not a control) | everyone |
| 2 | Open/close projects sidebar | Rail; on mobile in the title bar | everyone |
| 3 | Theme switch (new, working) | Rail bottom; mobile bottom bar | everyone |
| 4 | Account (Clerk `UserButton`) | Rail bottom; mobile bottom bar | signed-in user |
| 5 | Sidebar header, close, My Projects / Shared with me | Docked sidebar (`sic-sidebar`, unchanged) | everyone |
| 6 | Select, rename, delete project | Sidebar rows | rename/delete on owned projects |
| 7 | New Project | Sidebar footer | signed-in user |
| 8 | Title and save status (Saving…, Saved, Saved automatically, version outcomes) | Canvas top left | status: Owner, Editor |
| 9 | Save | Canvas top right | Owner, Editor, with persistence |
| 10 | History | Canvas top right | every reader, once the diagram is ready |
| 11 | Share | Canvas top right | Owner |
| 12 | AI ("Coming soon" panel) | Canvas top right | everyone |
| 13 | Components and its library panel | Second row, top right | editable canvas |
| 14 | Connect and its panel | Second row; panel bottom right | editable canvas |
| 15 | Delete selected node or connection | Second row | editable canvas with a selection |
| 16 | Zoom out, percentage, zoom in, Reset | Canvas bottom left | everyone |
| 17 | Save recovery cards (unknown, conflict, stale, invalid); the "Temporary diagram" notice when persistence is off | Canvas, below the title | as today |
| 18 | Version preview banner (Back to current, Restore version) | Canvas top centre | restore: Owner, Editor |
| 19 | Canvas messages | Canvas bottom centre | as today |
| 20 | History or AI panel, including history errors | Right slot, 380px; overlay on tablet; "Panel" tab on mobile | as above |

Not drawn, kept as today and re-themed: project-load errors and legacy-export notice (canvas top centre), loading and load-error overlays (canvas centre), create/rename/delete, discard, version and share dialogs, access-denied and session screens. Share "Copy link" keeps copying the canonical `/editor/{id}` link.

## Mock items without a function

Board search, recents, pages, lesson outline, Studio, feedback, lesson content, tutor composer and the drawing toolbar are **absent from the live V2 workspace**. They appear only in `/ui-v2/gallery`, disabled and labelled "DEMO ONLY" ([page](gallery-demo-only.html)). Consequently the live Spec 01 workspace will intentionally differ from the UI-04 active and UI-06 mocks in those areas. Drawing behaviour belongs to Spec 02, tutor content to Spec 03.

## Routes, flag and authorization

Routes: `/ui-v2/editor`, `/ui-v2/editor/{projectId}`, `/ui-v2/gallery`.

| Layer | Mechanism |
|---|---|
| Authentication | `proxy.ts` (`clerkMiddleware`) already protects every non-public route, including these; `ui-v2/layout.tsx` also calls `auth.protect()` |
| Availability | Server-only `ARCHLOOM_UI_V2_PREVIEW`; only the exact value `enabled` turns the routes on; otherwise `notFound()`. Unset by default. Never `NEXT_PUBLIC_` |
| Gate placement | One server helper (authenticate, then check the flag), called by the layout **and each page**, so a page is never rendered on the strength of the layout alone. Confirm render and dynamic-evaluation behaviour in the bundled Next.js docs before coding |
| Project access | Unchanged: V2 renders the same `Editor` with `useProjectAccess`; Express enforces membership and role per request, the Diagram Service enforces its grants. No new API call. UI hiding is not a security control |
| Gallery | Fixtures only; no API calls, no project data |
| Theme cookie | Non-sensitive `light`/`dark`; any other value means light |

Verification plan (all NOT RUN):

| ID | Case | Expected |
|---|---|---|
| A1 | Flag unset, signed in, all three routes | 404, no gallery or workspace content in the response |
| A2 | Flag set to `true`, `1` or `Enabled` | 404 |
| A3 | Signed out, flag on and off | Redirect to sign-in |
| A4 | Owner, Editor, Viewer on a shared fixture project | Controls exactly as in the table above; Viewer cannot edit, save or share |
| A5 | Outsider opens `/ui-v2/editor/{id}` | Access screen; no project data in any response; API refuses |
| A6 | Access removed or identity switched while open | Protected state cleared, access screen |
| A7 | `/editor` with flag on and off | Unchanged V1 |
| A8 | Network comparison V1 and V2 | Same API requests |

A1 to A3 also get a unit test of the gate helper; A4 to A8 use the isolated Clerk test identities in the browser.

## Shared component contract additions

### `uic-icon`: additive `IconName` values

`mouse-pointer-2`, `hand`, `rectangle-horizontal`, `square`, `circle`, `ellipse`, `diamond`, `slash`, `arrow-up-right`, `pen`, `highlighter`, `type`, `eraser`, `undo-2`, `redo-2`, `image`, `sun`, `moon`.

- All come from the installed Lucide 1.79.0; no dependency change. The earlier proposal's `settings` and `panel-right-*` are dropped as unused.
- Existing names, `size`, rendering and the unknown-name behaviour stay unchanged.
- The icon stays `aria-hidden`; the enclosing control supplies the accessible name.

### `uic-icon-button`: `pressed`

- Property and attribute `pressed` (`boolean | string | undefined`), handled like `expanded`.
- `undefined`: no `aria-pressed` attribute, so every existing consumer renders as before. `true`/`"true"` gives `aria-pressed="true"`, `false`/`"false"` gives `"false"`.
- Controlled: the component never toggles itself. Native button keyboard behaviour (Enter, Space); `label` stays constant across states.
- Pressed style uses `--accent-primary` and `--text-on-accent`; focus ring stays visible on a pressed button. 36px desktop, 44px mobile through scoped `--control-height`.

### `uic-button`: destructive text color

One declaration: `color: var(--state-error-contrast, var(--text-on-accent))`. The fallback keeps V1 identical. V2 light sets it to white; without it the V2 navy text on `#B91C1C` would fail contrast. It is a custom property because project dialog buttons sit inside a shadow root.

### Consumer regression requirements

| Check | Scope |
|---|---|
| Every existing icon name still renders; each new name renders an SVG | `uic-icon.spec.ts` |
| No `aria-pressed` without `pressed`; both values reflected; no self-toggle; `expanded` unchanged | `uic-icon-button.spec.ts` |
| Tests and builds | `shared-ui`, `shared-sections`, `next-app`, `angular-app`, plus whatever `nx affected` adds |
| Consumers of `uic-icon` / `uic-icon-button` | sidebar, editor navbar, component library, project dialog, modal, list item, button preview, Next editor, canvas, history, share, Angular editor |
| V1 computed styles | Browser check of primary, secondary and destructive buttons and an icon button, before and after |

## Feature 13.07 dependencies (read-only inspection)

Worktree `nx-learning-1307`, branch `feature/diagram-integrated-acceptance` at `06d07b9`, with uncommitted work. Nothing there was changed. This is a snapshot of 2026-12-04: the worktree is still being worked on (evidence files changed during this review), so recheck the overlap before merging.

| File | 13.07 uncommitted change | V2.02.01 plan | Reconciliation |
|---|---|---|---|
| `editor/editor.tsx` | +31 lines after line 252: Back/Forward guard using the Navigation API | Signature (line 99), navigations (446, 468, 548, 657), render (593 onward) | No overlapping hunks. The guard compares pathnames, so it also covers `/ui-v2/editor` |
| `editor/diagram-api.ts` | `local-development` persistence mode | Not touched | V2 inherits it |
| `next-app/.env.example` | One comment line near line 12 | Append the flag placeholder at the end | No overlap |
| `next-app/specs/editor-*.spec.tsx` | New tests | New separate V2 spec file | No overlap; both suites must pass |
| `tools/dev-archloom.cjs` | Launcher changes | Not touched | Its environment filter does not strip `ARCHLOOM_UI_V2_PREVIEW` |

Recommended order: Checkpoints B and C (tokens, shared components, gallery) do not touch `editor.tsx` and can proceed after visual approval. Before Checkpoint D, 13.07 merges into `dev` (developer), then `dev` is merged normally into this branch (no rebase); rerun Next tests, typecheck, lint and build, and add Back/Forward with an unsaved draft to the V2 regression matrix. If 13.07 is delayed, V2 edits stay confined to the regions above and the same merge happens later. V1 "before" captures need a server from this branch on a free port, taken before the first source edit.

## Cleanup of `af001f6` (executed locally: `13ad791`, not pushed)

| File | Finding |
|---|---|
| `docs/context/Archloom_Architecture_Guide.md` | Added by `af001f6`, absent from base `1af9569`. A handbook snapshot, not a V2 spec; differs from the maintained `docs/learning/architecture-guide/` copy |
| `docs/context/feature-specs/12b/03-sliding-window-limiter.md` | Added by `af001f6`, absent from base. Old path that the specification index already maps to `12b-distributed-rate-limiting/03-redis-sliding-window-limiter.spec.md` |

Authorized and done: one separate normal commit on this branch that removes exactly these two paths, staging nothing else.

```sh
git rm docs/context/Archloom_Architecture_Guide.md docs/context/feature-specs/12b/03-sliding-window-limiter.md
git commit -m "docs: remove two files unrelated to UI V2"
git diff --name-status 1af9569 HEAD
```

No history rewrite or force push. Both files stay recoverable with `git show af001f6:<path>`; if the guide content is wanted, it can return in its own documentation change.

## Exact proposed source change list

New:

| Path | Content |
|---|---|
| `libs/design-tokens/src/v2.scss` | Tokens and `@font-face` scoped to `[data-ui="v2"]`, light and dark; overrides listed below |
| `libs/design-tokens/src/fonts/` | Plus Jakarta Sans TTF, seven Excalifont WOFF2 files, license texts |
| `apps/next-app/src/app/ui-v2/preview-gate.ts` | Server gate helper |
| `apps/next-app/src/app/ui-v2/layout.tsx` | Gate, theme wrapper |
| `apps/next-app/src/app/ui-v2/editor/layout.tsx` | `<EditorRoute ui="v2" />` |
| `apps/next-app/src/app/ui-v2/editor/page.tsx`, `editor/[projectId]/page.tsx` | Gated route pages |
| `apps/next-app/src/app/ui-v2/gallery/page.tsx`, `gallery/gallery.tsx` | Gated gallery of the real shared components plus labelled demos |
| `apps/next-app/src/app/ui-v2/workspace-shell.tsx` | Rail, regions, theme switch, mobile tabs |
| `apps/next-app/src/app/ui-v2/v2.css` | Layout, responsive rules, scoped docking of existing elements |
| `apps/next-app/specs/ui-v2.spec.tsx` | Gate, theme fallback, no canvas remount, role-based controls |

Edited:

| Path | Change |
|---|---|
| `apps/next-app/src/app/editor/editor-route.tsx` | Forward optional `ui` |
| `apps/next-app/src/app/editor/editor.tsx` | Optional `ui`; base path (default `/editor`) at the four navigations; V2 branch that rearranges the existing elements |
| `apps/next-app/src/app/editor/project-canvas.tsx` | Optional grid prop for 24px dots; default stays the V1 line grid |
| `apps/next-app/.env.example` | `ARCHLOOM_UI_V2_PREVIEW=` placeholder with comment |
| `libs/shared-ui/src/uic-icon/uic-icon.ts` and spec | New names |
| `libs/shared-ui/src/uic-icon-button/uic-icon-button.ts` and spec | `pressed` |
| `libs/shared-ui/src/uic-button/uic-button.styles.ts` | Destructive text color property |

Scoped overrides in `v2.scss` / `v2.css`: focus ring and canvas nodes/edges use the learning blue; `--state-error-contrast`; form-control border token (if approved); the three accent-colored text rules in the contrast matrix.

Not touched: `global.scss` and its partials, `proxy.ts`, root layout and Clerk appearance, `editor/layout.tsx`, section components, Express, Diagram Service, schemas, Angular source, `package.json`, CI and controller.

## Decisions (approved 2026-12-04)

1. Corrected R03 visuals, fonts, geometry and responsive layouts; dark error `#F87171` with navy.
2. Control placement; non-functional items absent from the live workspace.
3. Form-control border tokens.
4. Additive component contracts and scoped V2 overrides.
5. Routes, flag and gate; editor integration after Feature 13.07 is accepted into `dev`.
6. The `af001f6` cleanup commit (executed locally as `13ad791`, not pushed).
