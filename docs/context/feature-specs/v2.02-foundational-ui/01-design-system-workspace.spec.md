# V2.02.01 — Design system and workspace foundation

**Status:** DRAFT R03 — previously approved architecture retained; expanded scope, revised visuals and publication pending.
**Baseline:** `60c1333025006a554434f8ddfd62182a337b668b` (verified remote dev and feature/ui-v2, 2026-12-04). Recheck both before execution.
**Design source:** uploaded ARCHLOOM-V02-DRAFT(1).zip, original revision 01 plus local R03 review package; remote design folder not yet verified. Paths below assume additive adoption at `docs/context/ui-design-v2/`.

## Execution and authorization
Read AGENTS.md, CLAUDE.md, the six context documents, existing relevant feature specifications and visual workflow. Existing approved functional/security contracts prevail. Verify checkout, clean status/worktrees, exact approved spec/design revision, active tasks and Nx targets. No source implementation until scope and relevant visuals approved. No dependencies, protected public contract changes, backend/schema/persistence activation, paid calls or infrastructure changes. No direct dev push, force push or automatic merge. Preserve developer work.

Claude must issue the existing TASK ANALYSIS notification (objective, complexity and risk independently, mode/reasons, files/projects, verification/browser/Codex, correction allowance, publication, protected paths, estimated effort). Use task-policy and actual-diff escalation, focused local checks and Nx affected including consumers. Executable changes require at least STANDARD; STRICT where actual risk requires. Publication and correction require scoped authorization; max three automatic corrections, 60 minutes/30 invocations, one monitor and one outstanding explicit review per revision; preserve counters and stop on scope expansion/exhaustion. CI/Codex must match exact revision; manual merge only. **Remote implementation gate:** existing task-policy permits only dev/main base and ci.yml/ai-review.yml PR triggers only dev/main. Do not target feature/ui-v2 in controller or bypass checks until separately approved compatible workflow is verified. Local approved work may proceed without claiming remote acceptance.

## Evidence and closure
Use actual Chrome DevTools authenticated test procedure where applicable (isolated fixtures and approved test identities, no auth bypass). Capture before/after stable samples at 1440×900, 768×1024 and 390×844 as applicable; compare exact approved PNGs, computed typography/geometry/colors, keyboard/focus, contrast, overflow, console/network, reduced motion. No screenshot baseline overwrite without approval. Report actual commands/counts, changed files, selected/skipped Nx projects, initial/final risk, exact CI/review revision if authorized, correction counts, limitations, Functional and Visual DoD separately as PASS/FAIL/BLOCKED/NOT RUN, developer visual approval and next action. Update existing tracker and matching companion report within authorized scope.

## Objective and dependencies
Build a reusable canvas-first shell in the existing Next.js product; no second application. First implementation unit; prerequisite is approved visual subset and reconciled design package. V1 remains available and unaffected outside the V2 scope.

## Verified ownership and proposed architecture
- `libs/design-tokens/src/global.scss`, `_colors.scss`, `_typography.scss`, `_spacing.scss`, `_radius.scss`, `_breakpoints.scss`: central token owner; current :root is dark/cyan, global color-scheme dark, sidebar 280px, typography Arial/Helvetica. Keep defaults; define scoped V2 semantic overrides in shared library, not duplicated per component. CSS variables inherit into Lit shadow roots; test actual portaled content and avoid leaking V2 styles.
- `libs/shared-ui/src/uic-{button,icon-button,icon,input,textarea,tabs,modal,nav,card,list-item,scroll-area,empty-state,profile,avatar}/`: reuse existing public properties/events. Existing button variants primary/secondary/destructive; additions need explicit contract approval. Reuse existing Lucide registry; no new dependency.
- `libs/shared-sections/src/sic-sidebar/`, `sic-editor-navbar/`, `sic-project-dialog/`: reuse existing projects/shared tabs, loading/errors, project actions and composed events. Sidebar currently absolute overlay; add scoped docked styling while retaining existing default behavior. Keep responsive overlay accessibility.
- `apps/next-app/src/app/editor/layout.tsx` calls Clerk auth.protect(); `editor-route.tsx` delegates to editor; root layout uses Clerk dark appearance. Preserve auth and route identity. Inspect editor composition and CSS before choosing smallest scoped shell seam. Do not change Clerk auth or appearance globally; verify deferred auth and profile popovers remain readable.
- Existing `ProjectCanvas` remains mounted across panel/theme switches; preserve its identity and graph callbacks. UI state (theme, panel visibility, mobile tab) is distinct from project and graph data. No API changes. If isolated route needed, propose exact route and existing authorization reuse before editing.

## Requirements and checkpoints
1. Baseline audit: map actual token/component exports, consuming Nx projects, styles, existing tests and editor route; capture baseline. Record reuse/extend/new with reason; no parallel library.
2. Theme: map existing roles `--bg-base`, `--bg-surface`, `--bg-hover`, `--accent-primary`, `--text-primary`, `--text-muted`, `--text-on-accent`, `--border-default`, `--focus-ring` plus canvas/grid/elevated/learning tokens centrally. Candidate light: background #F7F7F8, surface/canvas #FFFFFF, selected #EEF0F6, coral #FC575B, text #172454, muted #65748B, border #E8EAEC, dots #C5CBD4, learning #2463EB. Dark: background #252525, canvas #0D0D0D, panel #181818, elevated #303030, text #F5F5F5, muted #A8B0BE, border #363636, dots #555555. Verify hover/disabled/focus/error contrast; use dark on coral or approved accessible variant. No claim exact reference colors. Proposed Plus Jakarta Sans (application) and Excalifont (canvas); existing mocks use Inter/Comic Neue. Before implementation, compare actual font specimens against references, verify license and local loading/fallback, approve exact family/weights/sizes/line heights and revise PNGs/contracts. Arial is not an accepted final substitute. Proposed V2 default light; dark available; V1 default unchanged. Deterministic initial render; no hydration warning or flash; if preference stored, only non-sensitive UI setting, safe fallback on storage failure.
3. Components: use existing UIC/SIC contracts, accessible labels, focus indication, keyboard tab order, Escape dismissal and focus restoration. Add variants only after approval. Keep app chrome and canvas font separate.
4. Shell: desktop rail 46px, sidebar 242px, tutor 380px, radius 14px, grid 24px (proposed lock values; approve with measured gutters, header height, toolbar position, icon and composer dimensions before coding); flexible remaining canvas. Sidebar and tutor collapse independently, no graph remount/reset. Preserve project actions and owner-only controls; render lesson entry and board menu only as existing approved actions or explicit mock/disabled states. No fake board CRUD. Tablet 768×1024 overlay drawer; mobile 390×844 canvas/tutor tabs and overflow, 44px touch targets, no horizontal page overflow; keyboard-safe composer area to be completed in spec 03. No hidden focusable controls; trap focus only in modal overlays, restore focus on close.
5. Verify theme/component gallery and shell with empty/active fixture in both themes; use existing actual graph when authorized. No real lesson or new persistence.

## Functional DoD
| ID | Acceptance / evidence |
|---|---|
| F1 | Existing shared component contracts and both consuming frontends pass applicable tests/builds; original V1 defaults unchanged |
| F2 | Light/dark switch updates scoped UI, no hydration errors or unintended global changes; preference fallback tested |
| F3 | Existing project select, rename/delete, shared role labels, loading/errors and auth flow preserved; no unauthorized action |
| F4 | Collapse/expand, mobile tab, viewport resize preserve graph identity/positions/viewport; no unexpected graph callback or save |
| F5 | Keyboard navigation, Escape, modal focus, touch targets and reduced motion verified |
| F6 | No new backend calls, public contract changes or persistence activation; actual diff inspected |

## Visual DoD
Compare approved UI-01/03/04/05/13/14/15 states; mock-only content explicitly labeled. Verify panel widths, gutters, rounded canvas, font, contrast (WCAG AA text and relevant control contrast), hover/focus/disabled and responsive clipping. Spec 03 owns complete tutor contents; spec 02 owns drawing visuals. Developer signs off shell only.

## Visual references and approval
All listed contracts are R03 DRAFT where regenerated; retained R01 states remain DRAFT; approve only scoped states. Active lesson content may be fixture-only in spec 01; full behavior belongs to subsequent specs. Exact PNGs (relative to `docs/context/ui-design-v2/`):

| Contract | PNG | Viewport |
|---|---|---|
| contracts/UI-01-V02.md | mocks/UI-01-V02-design-system-light.png | 1440×900 |
| contracts/UI-01-V02.md | mocks/UI-01-V02-design-system-dark.png | 1440×900 |
| contracts/UI-03-V02.md | mocks/UI-03-V02-home-new-lesson.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-empty-light.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-active-light.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-active-collapsed-nav-light.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-empty-dark.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-active-dark.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-active-collapsed-nav-dark.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-collapsed-tutor.png | 1440×900 |
| contracts/UI-04-V02.md | mocks/UI-04-V02-full-canvas.png | 1440×900 |
| contracts/UI-05-V02.md | mocks/UI-05-V02-expanded-sidebar.png | 1440×900 |
| contracts/UI-05-V02.md | mocks/UI-05-V02-collapsed-sidebar.png | 1440×900 |
| contracts/UI-05-V02.md | mocks/UI-05-V02-board-menu.png | 1440×900 |
| contracts/UI-05-V02.md | mocks/UI-05-V02-recents-settings.png | 1440×900 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-tablet-tutor-open.png | 768×1024 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-tablet-tutor-closed.png | 768×1024 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-mobile-tutor-open.png | 390×844 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-mobile-tutor-closed.png | 390×844 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-mobile-overflow.png | 390×844 |
| contracts/UI-13-V02.md | mocks/UI-13-V02-mobile-keyboard.png | 390×844 |
| contracts/UI-14-V02.md | mocks/UI-14-V02-new-board.png | 1440×900 |
| contracts/UI-14-V02.md | mocks/UI-14-V02-rename-board.png | 1440×900 |
| contracts/UI-14-V02.md | mocks/UI-14-V02-delete-board.png | 1440×900 |
| contracts/UI-15-V02.md | mocks/UI-15-V02-theme-light.png | 1440×900 |
| contracts/UI-15-V02.md | mocks/UI-15-V02-theme-dark.png | 1440×900 |

## Exclusions and pending decisions
UI-14 new/rename/delete board only visual mapping to approved existing actions; new board/page model deferred. UI-15 ID provisional; confirm no conflict. UI-02 auth, UI-07A connect, UI-08 share, UI-10 email and V1 access-denied/permission screens are deferred redesigns with regression. Approve actual token/font choices, visual subset and exact shell seam before code. No global Clerk theme rewrite.

## Retained R02 mandatory visual foundation and whiteboard controls
- Approved revised individual PNGs and contracts govern appearance; no agent improvisation. Freeze dimensions, gutters, toolbar anchors, header/composer geometry, typography and colors in contract before editing. Record expected/actual computed CSS and every meaningful deviation.
- Build a gallery before workspace assembly: buttons, inputs, tabs, navigation, dialogs, dropdowns, tooltips, hover, selected, disabled, focus, error; both themes. Reuse UIC/SIC and approve any public additions.
- Keep semantic role mapping platform-neutral (color.primary/surface/canvas/text.primary/diagram.processing, typography.application/handwritten, spacing.medium, radius.panel); existing SCSS remains web owner. Document native equivalents, not a second token library or React Native installation.
- Canvas-first responsive design: dock desktop panels, accessible tablet overlays, mobile canvas/tutor navigation; no scaled-down desktop; preserve world coordinates, drawings and viewport on responsive transitions.
- Drawing toolbar contract: select, hand/pan, rectangle/square, circle/ellipse, diamond, line, arrow, pen, translucent marker, editable keyboard text, eraser, undo/redo. Contextual stroke/text/fill color, opacity, thickness, font size and selected properties. Image insertion shown only as clearly unavailable/deferred enhancement. Spec 01 owns controls/gallery and shell; actual tools implemented in Spec 02. No fake working controls.
- Revise UI-01/04/06/13/15 contracts and affected PNGs as needed; supplied drawing-toolbar screenshot is a supplementary draft reference, not approval. Include light/dark and responsive toolbar, overflow, property panel and hover/focus/disabled/selected states.
- Additional DoD F7: gallery exercises actual shared components; semantic mapping and V1 consumer checks recorded. V7: approved font/license and measured geometry matrix, all applicable toolbar states, no clipping or inaccessible controls; developer visual acceptance.

## R03 exact visual decision proposal (approval pending)
See docs/context/ui-design-v2/V02-R03-visual-reconciliation.md and revised UI-01/03/04/05/13/14/15 PNGs. Proposed light default; dark available; V1 unchanged. Freeze candidate semantic values there after developer visual approval, not by implementation agent. UI font target Plus Jakarta Sans regular 400, medium 500, semibold 600, bold 700; body 14/21px, supporting 12/18, navigation 14/21, heading 20/28; handwritten target Excalifont regular 400, notes 24/32, labels 18/24, canvas title 30/40. Upstream OFL 1.1 source checked; actual candidate files unavailable in review render environment (Inter/Comic Neue substituted and explicitly identified). Before visual approval, obtain actual licensed font builds via authorized local environment, record versions/hashes/license and computed family, compare specimens against supplied references, rerender and approve affected PNGs. No font substitution or guessed dimension may become final. Proposed geometry: desktop rail 46, sidebar 242, tutor 380, shell inset/gaps 10, canvas/panel radius 14, dots 24, toolbar controls 36, gap 3, icon 19, toolbar bottom 14, header 60, composer padding 12 and textarea 66px; mobile rail and touch controls 44, inset 8, bottom tabs 62; tablet tutor overlay 350. These are R03 review candidates; freeze only with visual sign-off. Existing UIC/SIC gallery first.

R03 toolbar/property visual controls also reference UI-06-V02-write-toolbar.png, UI-06-V02-write-toolbar-dark.png, UI-06-V02-text-selection.png and UI-06-V02-mobile-tools.png. The actual functional implementation belongs to Spec 02.
