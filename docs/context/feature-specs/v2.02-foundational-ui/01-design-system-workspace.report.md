# Implementation report — V2.02.01 design system and workspace foundation

- Feature ID / execution unit: V2.02.01
- Spec path: `docs/context/feature-specs/v2.02-foundational-ui/01-design-system-workspace.spec.md`
- Approved spec commit / SHA-256: `bdf0875c30e8fd6c75d90f57c213da496b5a51f3` / `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3` (working tree, spec commit and remote branch all match)
- Integration branch and base: `dev` at `8badff6504905be963cf6d28968b7fe15c290c96`
- Feature branch / PR: `feature/ui-v2-design-system`; local checkpoint `3e8d697`, local merge of `dev` `86aec19`; nothing pushed, no PR
- Tested tree: `86aec19` plus uncommitted Checkpoint D editor integration, corrections, tests, evidence and this report
- Developer decision 2026-12-04: V2 branches originate from `dev` and target `dev`; the separate V2 integration branch (historical Spec 00, and the "Remote implementation gate" sentence in this spec) is superseded. The spec text is unchanged.
- Implementation status: Checkpoints A–E implemented and verified locally; publication scope gate BLOCKED (below)
- Acceptance: PENDING

## Task analysis

Complexity HIGH, engineering risk HIGH, mode STRICT (`task-policy.mjs analyze`). Publication NOT GRANTED. Correction rounds used: 0 of 3.

## Visual readiness

Developer approved decisions 1–6 on 2026-12-04 ([record](../../ui-design-v2/v20201-review/README.md)).

Evidence: [readiness review](../../ui-design-v2/v20201-review/README.md), [review PDF](../../ui-design-v2/v20201-review/V2.02.01-REVIEW.pdf), [contrast matrix](../../ui-design-v2/v20201-review/contrast-matrix.md), [actual-font review](../../ui-design-v2/actual-font-review/README.md), [font provenance](../../ui-design-v2/fonts/FONTS.md).

- Package integrity at intake: the extracted review folder matched its manifest 183/183; the repository copy matched 180/180 of the files it holds. The three other manifest entries are specs 00, 02 and 03, which are not published to this branch. No `.zip` of the consolidated package was found locally.
- First pass: 60 R03 previews rerendered with the official fonts; 8 historical R01 PNGs and HTML files unchanged.
- Readiness-review corrections (second pass): light secondary text `#5D6B82`, light error and destructive `#B91C1C`, dark error `#F87171` with navy (approved 2026-12-04), Excalifont Regular only, Plus Jakarta Sans 800 for the wordmark only. 60 PNGs, the 68-page master PDF, specimen, contracts, index and `MANIFEST-R03-FONTS.tsv` regenerated; `MANIFEST-R03.tsv` unchanged.
- Rendered audit: platform fonts show no letter or digit fallback; panel widths unchanged; no new clipping, overflow, wrapping or overlap. Text contrast passes except the coral wordmark (logotype). State pairs are computed in the contrast matrix.
- New control-placement mocks (desktop light and dark, tablet, mobile) and a labelled gallery-only demo page.

## Architecture audit (Checkpoint A, source reading only)

| Concern | Owner today | V2 decision |
|---|---|---|
| Tokens | `libs/design-tokens/src/global.scss` + partials, all on `:root`, dark; consumed by next-app and angular-app. `ui-context.md` differs from the real files (`tokens.css`, 12/14px sizes vs actual 14/16px) | Extend: new `v2.scss` scoped to `[data-ui="v2"]`, imported only by the V2 route. `global.scss` unchanged |
| Fonts | Arial | Extend: local `@font-face` in the V2 stylesheet, files and OFL texts under `libs/design-tokens/src/fonts/` |
| Buttons, inputs, tabs, modal, list item, scroll area, empty state | `libs/shared-ui` | Reuse unchanged; CSS variables cross shadow roots |
| Tooltip, dropdown | none | Native `title` and `<select>`; no new component |
| Icons | `uic-icon` Lucide map; no drawing or theme icons | Additive `IconName` entries, list in the readiness review (approval needed). All from installed lucide 1.79.0 |
| Selected toolbar state | `uic-icon-button` has no pressed state | Additive `pressed` property to `aria-pressed` (approval needed) |
| Sidebar | `sic-sidebar`, absolute overlay | Reuse; dock by outer CSS on the host, which overrides `:host`. Labels stay "Projects" |
| Editor logic | `editor.tsx` (802 lines): identity, access, autosave, history, deletion, dialogs | Reuse in place; no logic extraction |
| Canvas | `ProjectCanvas`, keyed by identity, project, role, epoch, preview | Reuse; key unchanged |
| Auth | `proxy.ts` protects every non-public route; `editor/layout.tsx` calls `auth.protect()` | Reuse; Clerk appearance unchanged |

## Integration seam (implemented)

Routes `/ui-v2/editor`, `/ui-v2/editor/{projectId}` and `/ui-v2/gallery`, behind the server-only `ARCHLOOM_UI_V2_PREVIEW=enabled` flag (unset by default) with `auth.protect()` and unchanged API authorization. Authorization verification plan (A1–A8, NOT RUN), control placement, contract additions (`uic-icon` names, `uic-icon-button.pressed`, destructive text color property), 13.07 reconciliation, `af001f6` cleanup plan and the exact source change list are in the [readiness review](../../ui-design-v2/v20201-review/README.md).

- Theme: light by default, rendered on the server from a non-sensitive cookie; any unknown value means light.
- Theme, panel and mobile-tab state stay outside the canvas key; mobile tabs hide with CSS and never unmount the canvas. Docked panels pass `copilotOpen=false`; only overlay modes block the canvas.
- Clerk popovers portal to `body` and keep the V1 dark tokens; verify readability.
- No V1/V2 switch link is proposed. Any later link must go through `depart()` so unsaved drafts are confirmed.

## Feature 13.06 regression requirements (Checkpoint E, in V1 and V2)

History button and panel for every reader once the diagram is ready; create and restore only for Owner/Editor with their confirmations; read-only preview that never reports a graph; unknown restore/create and stale notices; deletion through the leave guard, then `abandon()` and redirect to the base path; autosave pause during confirmations; save, unknown-outcome, conflict and reload recovery; Share for Owner only; Viewer canvas read-only; access-denied screen; session rejection and identity change clearing protected state. If 13.07 merges first, add its Back/Forward guard.

## Checkpoints B and C (committed in `3e8d697`)

- B: `libs/design-tokens/src/v2.scss` (tokens and `@font-face` scoped to `[data-ui="v2"]`, light and dark, platform-neutral role mapping) and `src/fonts/` with OFL texts. V1 token files unchanged.
- C: 18 additive `uic-icon` names; controlled `uic-icon-button.pressed`; destructive text color property with V1 fallback; font and control-border inheritance in `uic-input`, `uic-textarea`, `uic-tabs`; mobile touch height in `uic-list-item`, `uic-tabs` and V2 range inputs; `/ui-v2/gallery` with theme switch and disabled "DEMO ONLY" sections including the drawing toolbar; server gate `ui-v2/preview-gate.ts`; `.env.example` placeholder; `specs/ui-v2.spec.tsx`.
- **Scope authorization (developer, 2026-12-04):** `uic-tabs.ts` and `uic-list-item.ts`, limited to font inheritance, mobile touch targets and the corresponding scoped styling; added to `tmp/ai-loop/task.json`. Both use `var(--control-font,revert)` / `var(--touch-target,auto)`; the two properties are defined only in `v2.scss`, so V1 and Angular keep their defaults. No public contract change.
- Font evidence file renamed to `fonts/plus-jakarta-sans/PlusJakartaSans-wght.ttf` (bytes and SHA-256 unchanged; `fonts.css`, `FONTS.md` and the manifest updated; upstream `METADATA.pb` untouched): the scope policy rejects the bracketed name as an unsafe path.

## Checkpoint D (implemented, uncommitted)

- Routes `/ui-v2/editor` and `/ui-v2/editor/{projectId}`: layout and both pages call `requireV2Preview()`; the layout renders the existing `EditorRoute` with `ui="v2"`.
- `editor.tsx`, `editor-route.tsx`: optional `ui`; V2 arranges the same elements in `WorkspaceShell`; same editor logic, `ProjectCanvas`, guards and API calls.
- Corrections found in verification: V2 theme scope also on `<body>` so the Clerk popover follows the theme; account button styled through Clerk `appearance`; tablet with a project open starts with the projects drawer closed (UI-13 `tablet-tutor-closed`; V1 unchanged); panel and History close button 44px on mobile (was 27px).

## Checkpoint E evidence

Isolated stack: `archloom_test` and `archloom_diagrams_test`, Diagram persistence `isolated-test`, Clerk development `+clerk_test` accounts, no delivery worker. Captures: [application evidence](../../ui-design-v2/v20201-evidence/application/).

| ID | Status | Evidence |
|---|---|---|
| A1 | PASS | Production build, flag unset, signed in: editor, project and gallery routes 404 with no V2 content |
| A2 | PASS | Flag `true`, `1`, `Enabled`: all three routes 404 |
| A3 | PASS | Signed out, flag unset or invalid: 307 to sign-in; flag `enabled` checked earlier |
| A4 | PASS | Owner: Save, History, Share, AI, Components, Connect. Editor: no Share; edit autosaved (revision 2). Viewer: History, AI, zoom only; diagram write 403 `FORBIDDEN`, revision unchanged; collaborators 403 |
| A5 | PASS | Outsider: access screen, no canvas; Project and Diagram APIs 404 with no project data |
| A6 | PASS | Owner removed the open Viewer: API 404, access screen on focus, canvas cleared. Sign-out cleared the workspace and went to sign-in |
| A7 | PASS | `/editor` with flag on (line grid 40, V1 navbar, no V2 scope, no console error) and unset (V1 navbar, no V2) |
| A8 | PASS | Same project: identical Project and Diagram API requests on `/editor` and `/ui-v2/editor` |

Editor flows on V2 (Owner): create, rename, delete, select; add component, Connect, autosave, manual Save, create version, read-only preview, restore; Share dialog and focus return; collaborator removal. Back/Forward with an unsaved draft: Back cancelled with the dialog, Stay keeps the draft, Leave completes the same traversal, Forward shows the stored diagram. V1 Back/Forward: unit tests only.

Fixture method: the share grant returns 503 in the isolated test profile because the Redis lookup limiter is not enabled there (fails closed). Editor and Viewer rows were inserted into the verified `archloom_test` database for a synthetic project; all reads, writes and refusals went through the real APIs. My synthetic role and rename fixtures were deleted afterwards.

Observations, not reproduced: one fixture held an extra EC2 node after what the agent recorded as a single component click; two repeats (including a fresh project's first add) added exactly one node, client and server. The browser window was shared and visible, so a second click source cannot be excluded. One transient 503 from the Project API on create; the existing error and Retry appeared, nothing was written, retry succeeded. One earlier `contains` TypeError came from a synthetic event dispatched by the test script. One earlier load-related failure of an `editor-persistence` test passed on reruns.

## Scope policy conflict (open)

The earlier protected-spec conflict is resolved (Spec 01 is in `dev` through PR #44). New: `task-policy.mjs check tmp/ai-loop/task.json 8badff6` on the working tree reports `SCOPE BLOCKED` for one file, `apps/next-app/src/app/ui-v2/editor/[projectId]/page.tsx: unsafe path`. `safePath` rejects `[` and `]`, which Next.js requires for the approved `/ui-v2/editor/{projectId}` route. Without that file the same tree is `DIFF CONFIRMED: STRICT`. Neither the controller nor the route was altered to get around it. Developer decision needed: a separately authorized `safePath` change for Next.js segment names, or a manual review exception for this file.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| F1 | PASS | Tests, lint, builds below; V1 browser regression; Angular editor rendered signed in with V1 theme and shared tabs |
| F2 | PASS | V2 theme switch, server render matches the cookie, no hydration error, no V2 scope on V1; cookie-failure fallback unit-tested |
| F3 | PASS | Select, create, rename, delete, shared role labels, error with Retry, access and sign-in flows in the browser; A4–A6 |
| F4 | PASS | Theme, panel, drawer and viewport changes keep canvas viewport and nodes; unit test asserts no remount and identical requests |
| F5 | PASS | Escape and focus return (AI, drawer, Share), modal focus, mobile controls at least 44px, reduced motion: no app transition (only Clerk's 0.1–0.2s colour/opacity fades) |
| F6 | PASS | No new backend, contract or persistence activation; A8; actual diff |
| F7 | PASS | Gallery exercises the shared components; semantic mapping and V1 checks recorded |
| Visual DoD / V7 | PARTIAL | Measured on the application at 1440: rail 46, sidebar 242, tutor 380, canvas radius 14, dot grid 24, Plus Jakarta Sans; 1440/768/390 in both themes without horizontal overflow. Mock-only areas (tutor, drawing, boards) are intentionally absent. Developer sign-off pending |

Accessibility: Lighthouse snapshot of the V2 editor 96; the finding is `aria-prohibited-attr` on the React Flow handles (`project-canvas.tsx`, already in `dev`, shared with V1). Not changed in this unit.

## Verification

| Check | Command / fixture | Result |
|---|---|---|
| Unit tests | `npx nx run-many -t test lint build -p next-app shared-ui shared-sections angular-app design-tokens --skip-nx-cache` | PASS: next-app 333/333, shared-ui 13/13, shared-sections 15/15, angular-app 4/4 |
| Lint | same run | PASS: 0 errors; 1 warning next-app, 16 shared-sections |
| Production build | same run | PASS |
| TypeScript | `tsc --noEmit -p apps/next-app/tsconfig.json` | PASS |
| Controller tests | `node --test tools/ai-controller/*.test.mjs` (earlier run) | PASS 224/224 |
| Scope gate | working tree against `8badff6` | BLOCKED (bracket path, above) |
| Secret scan | gitleaks 8.30.0 on the working-tree snapshot | PASS, no finding |
| Angular, browser | development build served from a scratch copy with the local development publishable key injected; the app has an empty key `meta` and no injection step (pre-existing) | PASS |
| Design package integrity | `MANIFEST-R03-FONTS.tsv` 236/236. All 138 mismatches against the historical `MANIFEST-R03.tsv` are files re-hashed in the current manifest; its 3 missing entries are specs 00, 02, 03, not on this branch | PASS |
| `git diff --check` | whitespace only in upstream font/licence files and the hashed design brief; left unchanged | NOTED |
| CI, exact-revision Codex review | nothing pushed | NOT RUN |

## Final local acceptance corrections (2026-12-05)

Isolated stack (`archloom_test`, `archloom_diagrams_test`, Clerk development `+clerk_test` accounts) on the same uncommitted tree. No product code changed.

| Item | Status | Evidence |
|---|---|---|
| Sharing through the UI, real Redis limiter | PASS | The test database profile never starts Redis, so for this check only the Project API ran in the `local` profile against the verified `archloom_test`, with no outbox and no Diagram keys. First grant after the Redis restart: 503 (restart quarantine, expected). After the window: V2 dialog granted Editor and Viewer and changed a role; V1 dialog listed them and removed both. Editor: project 200 `EDITOR`, collaborators 403; after removal 404. [capture](../../ui-design-v2/v20201-evidence/application/desktop-1440-share-granted.png) |
| Mock email delivery with that sharing check | NOT RUN | No outbox or delivery worker in this composition; nothing was sent. Delivery code is unchanged by V2 |
| V1 Back/Forward with an unsaved draft | PASS | Diagram Service paused so the draft stayed unsaved. Back: cancelled with dialog, Stay kept URL and node. Forward: cancelled with dialog, Leave completed the same traversal; the stored diagrams matched |
| Extra EC2 node | NOT REPRODUCED | Each insertion added exactly one node: 13 scripted tile clicks including a same-tick double activation, a trusted click, Enter, Space, a real double click, and a synthetic drag with a repeated drop. Client, server and reload agreed. Cause of the earlier observation unknown |
| Angular browser authentication | PASS | Development build served from a scratch copy with the local development publishable key injected in memory. Owner signed in with the email code, identity shown in the account panel, sign-out returned to `/sign-in`, signed-out `/editor` redirected to sign-in. Missing key injection step is pre-existing |
| Controller tests | PASS | 224/224 |

The Share dialog check supersedes the direct row seeding as the sharing evidence. My synthetic project and collaborators were removed through the UI; its diagram row stays in `archloom_diagrams_test` (no deletion worker in this stack). The scope-gate correction is drafted for review; the controller is unchanged.

## Remaining issues

| Item | Classification |
|---|---|
| `[projectId]` path rejected by the scope gate | Blocks publication, not local use |
| Visual sign-off | Developer |
| Checkpoint D/E changes uncommitted | Needs commit authorization |
| React Flow handle `aria-label` | Non-blocking, pre-existing |
| Angular has no local publishable-key injection | Non-blocking, pre-existing |
| CI, Codex review | NOT RUN |

## Documentation and handoff

- Files changed since `86aec19`: `editor.tsx`, `editor-route.tsx`, `ui-v2/editor/` (new), `ui-v2/workspace-shell.tsx`, `ui-v2/workspace.css`, `specs/ui-v2.spec.tsx`, `specs/editor-v2.spec.tsx` (new), application evidence captures, this report, Checkpoint D note, progress tracker. Untracked `artifacts/` and `claude/` untouched.
- Tracker rows updated: V2.02.01
- Correction rounds used: 0 of 3 (local verification fixes, no CI or review round)
- Developer acceptance / publication / merge authorization: PENDING
