# V2.02.01 — Checkpoint D integration preparation

**Implemented 2026-12-05; results and open scope-gate conflict are in the [report](../feature-specs/v2.02-foundational-ui/01-design-system-workspace.report.md). The text below is the preparation snapshot.**

Snapshot 2026-12-04. Scope and placement follow the approved [readiness review](v20201-review/README.md) (decisions 1–6). No new design decision is requested here except the two behaviour notes at the end.

## State

| Item | Value |
|---|---|
| `origin/dev` | `8badff6504905be963cf6d28968b7fe15c290c96` |
| Specification PR #44 | merged; Spec 01 in `dev` with SHA-256 `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3` |
| Feature 13.07, PR #43 | merged (head `86125e3`, merge `8badff6`); tracker 3O records scoped local acceptance, ordinary activation NOT RUN. Editor sources equal the previously inspected `7722ba3`, so the line numbers below still apply |
| V2 branch | `feature/ui-v2-design-system` at `13ad791` (local); A–C, shell and styles uncommitted |
| Scope gate | checkpoint against merge-base `bdf0875`, and simulated merge against `8badff6`: `DIFF CONFIRMED: STRICT`. Against `8badff6` without the merge: blocked only because the branch is behind |

## Done independently of the editor

| Path | Change |
|---|---|
| `apps/next-app/src/app/editor/project-canvas.tsx` | Optional `grid="dots"` (24px, `--canvas-dot`); the default stays the V1 line grid |
| `ui-v2/workspace-shell.tsx`, `workspace.css` | Presentation-only shell and responsive styles, reviewable at `/ui-v2/gallery/workspace` with fixtures |
| `ui-v2/theme.tsx` | The V2 scope is also set on `<body>` while V2 is mounted, so the Clerk account popover follows light and dark; removed on leaving V2 |

Not yet checked in the browser because the fixture does not render them: Share dialog, loading and error overlays, access and session screens, diagram notices and messages. Editor stylesheets use tokens only; verify them on the routes.

## Dependent changes, after `dev` is merged into the V2 branch

Line numbers are those of `editor.tsx` at `8badff6`.

### `editor/editor-route.tsx`

Accept `ui?: 'v2'` and pass it to `<Editor projectId={…} ui={ui} />`.

### `editor/editor.tsx`

| Anchor | Change |
|---|---|
| 99–103, signature | add `ui?: 'v2'`; `const base = ui ? '/ui-v2/editor' : '/editor'` |
| 477 (delete selected project), 499 (create), 579 (access denied), 688 (select) | use `base`. `/sign-in` unchanged |
| 544–550 `closeSidebar` | focus the V2 rail toggle (new ref passed as `sidebarToggle`) when `ui` is set; today it looks inside the V1 navbar |
| navbar `onsidebar-toggle` | extract as `toggleSidebar`, used by both layouts |
| AI button `onClick` | extract the open branch as `openCopilot`, also used by `onShowPanel` |
| 624–833, render | name the existing `title`, save status, actions and `<main>` fragments once. V1 returns them as today. V2 returns `<WorkspaceShell>`: title and save status in `title`; Save, History, Share, AI in `actions`; `<UserButton />` in `account`; the unchanged `<main>` as children |
| 746, 768, both `ProjectCanvas` | `grid={ui ? 'dots' : 'lines'}`; keys unchanged |

Shell wiring: `panelOpen` is the existing `panelOpen`; `onShowCanvas` closes whichever of AI or History is open with the existing close functions; `onShowPanel` calls `openCopilot` when no panel is open.

Unchanged: identity and access handling, autosave, history, deletion, dialogs, `depart`/`undo`, `rejoin`, the Back/Forward guard (it compares pathnames, so it covers `/ui-v2/editor`), canvas keys, Share "Copy link" (already the canonical `/editor/{id}`), `/` redirect, V1 DOM.

### New routes

- `ui-v2/editor/layout.tsx`: `await requireV2Preview()`, then `<><EditorRoute ui="v2" />{children}</>`.
- `ui-v2/editor/page.tsx` and `ui-v2/editor/[projectId]/page.tsx`: `await requireV2Preview()`, return `null`.

### `project-canvas.tsx`, second change

Placement puts Connect and Delete in a second row top right (14, 15) and zoom bottom left (16); both groups share `.project-canvas-controls`. Wrap each group in a `div` that is `display: contents` by default, so V1 layout is unchanged, and position the two groups in V2. Confirm with a V1 before/after capture.

### Responsive layout (implemented in `ui-v2/workspace.css`)

| Region | Desktop ≥1200 | Tablet 768–1199 | Mobile ≤767 |
|---|---|---|---|
| Rail | 46px column: mark, sidebar toggle; theme and account at the bottom | same | 62px bottom bar: Canvas/Panel, theme, account; sidebar toggle in the title card |
| Projects sidebar | docked 242px, canvas shrinks | overlay drawer | overlay drawer, 320px |
| History / AI | docked 380px right | overlay, 350px | full panel behind the "Panel" view |
| Title and actions | cards top left and top right over the canvas | actions on their own row if needed | title card, then icon-only action row; labels stay accessible names |
| Components, Connect, Delete; zoom | second row top right; zoom bottom left | same | second row; zoom full width above the bottom bar |
| Canvas | 10px gutters, 14px radius, `--canvas-bg`, dot grid, no V1 glow; empty home surface uses dots too | same | 8px gutters |

Also re-theme: notices, save recovery cards, preview banner, component library, connect panel, diagram message, loading and error overlays, dialogs, access and session screens, Clerk popovers (they portal to `body` and keep V1 dark tokens). Reference PNGs: `v20201-review/png/placement-*.png` and the UI-04/05/13/15 mocks.

Not included: drawing tools (Spec 02), AI behaviour or tutor content (Spec 03).

## Order of work

1. Developer authorizes local commits on the V2 branch and a normal merge of `dev` (no rebase, no stash; stage explicit paths, never `artifacts/` or `claude/`).
2. Rerun tests, lint, typecheck and builds on the merged tree; take new V1 captures.
3. Apply the dependent changes above.
4. Verify F1–F6, authorization cases A1–A8 with isolated Clerk test identities, the 13.06 regression list and Back/Forward with an unsaved draft in V1 and V2, 1440/768/390 in both themes; then the publication gate.

## Behaviour notes to confirm during visual sign-off

- Changed during verification: V2 with a project open starts with the drawer closed below 1200px, matching the tablet mock; V1 and the V2 home keep the 768px rule.
- On mobile, "Panel" with nothing open shows the AI "Coming soon" panel.
