# Implementation report — V2.02.01 design system and workspace foundation

- Feature ID / execution unit: V2.02.01
- Spec path: `docs/context/feature-specs/v2.02-foundational-ui/01-design-system-workspace.spec.md`
- Approved spec commit / SHA-256: `bdf0875c30e8fd6c75d90f57c213da496b5a51f3` / `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3` (working tree, spec commit and remote branch all match)
- Integration branch and base: `dev` at `1188db9caca90c844a74d29a7f89aa12277d5354` (merged; earlier bases `8badff6`, `ca75853`)
- Feature branch / PR: `feature/ui-v2-design-system`; commits `3e8d697` (A–C), `86aec19` (dev merge), `82f697d` (D/E), `f5b66df` (dev merge), `828d774` (visual checkpoint), `651bf6c` (dev merge), then this documentation commit. Publication of a draft PR authorized 2026-12-05; PR number and hosted results are recorded on the pull request
- Tested tree: `651bf6c` ("Synchronization and engineering acceptance" below). The documentation commit after it changes only this report and the tracker. Earlier sections describe the revisions they name
- Developer decision 2026-12-04: V2 branches originate from `dev` and target `dev`; the separate V2 integration branch (historical Spec 00, and the "Remote implementation gate" sentence in this spec) is superseded. The spec text is unchanged.
- Implementation status: COMPLETE. Local engineering verification COMPLETE; scope gate `DIFF CONFIRMED: STRICT`
- Acceptance: developer visual acceptance PASS and CLOSED (2026-12-05; visual "PENDING" rows below predate it). F5 reopened for the History recovery states and re-verified in "Manual correction: F5 History recovery touch targets". Hosted CI and Codex review of the corrected revision are recorded on the pull request. Final acceptance and merge PENDING; not merged

## Task analysis

Complexity HIGH, engineering risk HIGH, mode STRICT (`task-policy.mjs analyze`). Publication: draft PR authorized 2026-12-05. Correction rounds used before publication: 0 of 3.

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

## Scope policy conflict (resolved by Unit 09, PR #46)

The earlier protected-spec conflict is resolved (Spec 01 is in `dev` through PR #44). New: `task-policy.mjs check tmp/ai-loop/task.json 8badff6` on the working tree reports `SCOPE BLOCKED` for one file, `apps/next-app/src/app/ui-v2/editor/[projectId]/page.tsx: unsafe path`. `safePath` rejects `[` and `]`, which Next.js requires for the approved `/ui-v2/editor/{projectId}` route. Without that file the same tree is `DIFF CONFIRMED: STRICT`. Neither the controller nor the route was altered to get around it. Developer decision needed: a separately authorized `safePath` change for Next.js segment names, or a manual review exception for this file.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| F1 | PASS | Tests, lint, builds below; V1 browser regression; Angular editor rendered signed in with V1 theme and shared tabs |
| F2 | PASS | V2 theme switch, server render matches the cookie, no hydration error, no V2 scope on V1; cookie-failure fallback unit-tested |
| F3 | PASS | Select, create, rename, delete, shared role labels, error with Retry, access and sign-in flows in the browser; A4–A6 |
| F4 | PASS | Theme, panel, drawer and viewport changes keep canvas viewport and nodes; unit test asserts no remount and identical requests |
| F5 | PASS | Escape and focus return (AI, drawer, Share), modal focus, mobile controls at least 44px (History Retry and Dismiss were missed here; see the manual F5 correction), reduced motion: no app transition (only Clerk's 0.1–0.2s colour/opacity fades) |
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

## Final integration (2026-12-05, `f5b66df`)

| Check | Result | Evidence |
|---|---|---|
| Scope gate against `ca758539` | PASS | `task-policy.mjs check` exit 0, `DIFF CONFIRMED: STRICT`; `ui-v2/editor/[projectId]/page.tsx` accepted; `tools`, `.github`, `.claude` and workflow rules identical to `dev` |
| `tools/ci/verify.sh`, `PR_BASE=ca758539` | PASS | angular-app, design-tokens, next-app, shared-sections, shared-ui; other projects SKIPPED (not affected) |
| Policy, selector, controller and review tests | PASS | 22/22, 6/6, 253/253 |
| TypeScript | PASS | next-app, shared-ui, shared-sections |
| Backend tests, database suites off | PASS | express-api 202 passed, 46 skipped; diagram-service 368 passed, 55 skipped |
| Secret scan (D/E commit) | PASS | gitleaks 8.30.0 |
| V2 editor, isolated stack, Owner | PASS | Autosave revision 1 to 2; version create and restore (revision 4, 2 nodes); theme, sidebar and AI toggles keep the canvas element, zoom and positions with no write |
| V2 responsive 1440, 768, 390, light and dark | PASS | No horizontal overflow; mobile drawer and History panel work |
| Component gallery | PASS | Renders; dialog opens, Escape closes, focus returns; dark theme; no overflow at 768 and 390; console shows only Lit and Clerk development warnings |
| V1 editor | PASS | Same synthetic project loads with both nodes, History present, no V2 scope, no console error |
| Back/Forward, roles A4–A6, sharing, Angular sign-in | PASS (reused) | Evidence above; no application file changed since |
| Mock email delivery with sharing | NOT RUN | Unchanged limitation |
| CI, exact-revision Codex review | NOT RUN | Nothing pushed |
| Visual DoD | PENDING | Developer decision |

Screenshots are local under the ignored `tmp/verification/v2final/`. Sharing-environment deviation (Project API in the `local` profile against `archloom_test`) is unchanged.

## Visual fidelity refinement (2026-12-05, working tree on `f5b66df`, uncommitted)

Developer review found presentation differences against the approved designs. Authorized 2026-12-05: additive `sic-sidebar` `brand` slot, and presentation custom properties in `uic-tabs` and `uic-list-item` with the previous values as fallback.

Changes: ARCHLOOM wordmark above Projects; compact underline tabs; neutral selected row; 14px sidebar radius; rail spacing and plain theme button (moon in light, sun in dark); 48px floating cards with 14px control text; one-row header from 1001px, and at 768-1000px with no project selected; 0.85px dots; welcome icon and line height; neutral AI placeholder and bordered panel close; transparent canvas attribution.

New contract properties: `--tabs-gap`, `--tabs-track`, `--tabs-divider`, `--tabs-track-radius`, `--tabs-track-padding`, `--tabs-item-flex`, `--tabs-item-padding`, `--tabs-selected-font`, `--tabs-selected-background`, `--tabs-selected-border`, `--tabs-selected-radius`, `--list-selected-background`, `--list-selected-outline`, `--list-selected-marker`.

### Geometry at 1440x900, zoom 1

| Item | Expected | Before | After |
|---|---|---|---|
| Rail / sidebar / right panel width | 46 / 242 / 380 | 46 / 242 / 380 | 46 / 242 / 380 |
| Gutters (rail, sidebar, canvas, panel x) | 10, 66, 318, 1050 | same | same |
| Canvas, panel radius | 14 | 14 | 14 |
| Sidebar radius | 14 | 12 | 14 |
| Dot grid pitch / radius | 24 / 0.85 | 24 / 1.0 | 24 / 0.85 |
| Wordmark | Plus Jakarta Sans 800, 18px, -0.6px | absent | match |
| Tabs | one line, 12px, 2px coral underline | two lines, segmented, 14px | match; top at y 101 (mock 92) |
| Title card (x, y, w, h) | 331, 23, min 190, 48 | 330, 22, 164, 48 | 330, 22, 190, 48 |
| Action / edit / zoom card height | 48 | 49 | 48 |
| Edit card y | 81 | 81 | 81 |
| Theme button, centre y | 40x40, 821 | 36x36, 828 | 40x40, 817 |
| Account, centre y | 32 avatar, 869 | 28 avatar, 872 | 32 avatar, 867 |
| New Project button | 36 high, 700 | 36, 500 | 36, 700 |
| Light and dark semantic colors | approved tokens | match | match |
| Horizontal overflow (1440, 1100, 768, 390) | 0 | not measured at 1100 | 0 |

### Desktop floating cards against the placement mock (1440x900, boxes are x, y, w, h)

| Item | Placement mock | Application | Note |
|---|---|---|---|
| Title card | 331, 23, 214, 48 | 330, 22, 190, 48 | Mock subtitle is longer; both use a 190 minimum or content width |
| Action card | 1067, 23, 350, 48 | 1038, 22, 380, 48 | Right edge matches within 1px; 30px wider |
| Edit card | 1201, 81, 216, 48 | 1241, 81, 176, 48 | Mock has a node selected, so Delete is shown |
| Zoom card | 331, 829, 212, 48 | 331, 829, 212, 48 | Match |
| First project row | 77, 139, 220, 36 | 75, 147, 224, 52 | Application name wraps to two lines and starts 8px lower |

### Tablet 768x1024 and mobile 390x844 (light and dark boxes are identical)

| Item | Mock 768 (light) | Application 768 | Mock 390 (light) | Application 390 |
|---|---|---|---|---|
| Canvas | 66, 10, 692, 1004 | 66, 10, 692, 1004 | 8, 8, 374, 766 | 8, 8, 374, 766 |
| Rail or bottom bar | 10, 10, 46, 1004 | 10, 10, 46, 1004 | 8, 782, 374, 54 | 8, 782, 374, 54 |
| Title card | 79, 23, 666, 48 | 78, 22, 668, 48 | 17, 17, 356, 56 | 16, 16, 358, 56 |
| Action card | 395, 79, 350, 48 | 366, 80, 380, 48 | 17, 81, 356, 56 | 16, 80, 358, 56 |
| Edit card (mock includes Delete) | 529, 137, 216, 48 | 569, 139, 176, 48 | 151, 145, 222, 56 | 197, 145, 176, 56 |
| Zoom card | 79, 953, 212, 48 | 79, 953, 212, 48 | 17, 709, 356, 56 | 17, 709, 356, 56 |
| Theme button | not measured | 13, 921, 40, 40 | 279, 787, 44, 44 | 277, 787, 44, 44 |
| Horizontal overflow | - | 0 | - | 0 |

There is no approved dark mock at tablet or mobile size; dark was compared with the before capture only.

### Remaining differences

| Difference | Reason |
|---|---|
| Sidebar keeps dividers under its header and above its footer; "Projects" is 14px (mock 12px); close button 36px (mock 30px); tabs sit 9px lower | `sic-sidebar` shadow styles beyond the authorized slot |
| Project rows have no 9px gap and longer names wrap (action buttons and gap are wider than the mock) | `uic-list-item` geometry beyond the authorized selection styling |
| History "Create version" is not full width | Existing history panel layout, not changed |
| Selected row is distinguished by fill only | As drawn; a weak non-colour cue, no `aria-current` today |
| Board search, pages, recents, tutor content, drawing toolbar, Studio, temporary-board chip absent | Approved control placement; Specs 02 and 03 |
| UI-04 draws the sidebar flat on the app background; the application draws a card | Approved control-placement design takes precedence |
| Title card spans the width up to 1000px with a project open, and on mobile | Approved tablet and mobile placement |
| No approved mock exists for the no-project welcome | Light refinement only |
| Action card is 30px wider than the placement mock at 1440 and 768 | Found in the final comparison; not changed |
| Mobile AI button is a 44px square; the mock draws a wide coral button filling its slot | Present before the refinement; not changed |
| Version rows in History differ in detail (version badge, date line) | Existing history panel content, not changed |

### Verification

| Check | Result |
|---|---|
| next-app tests | PASS 333/333 in three standalone runs. Two parallel `run-many` runs failed the task: one with 333/333 reported, one with 2 timing failures at machine load average about 150 |
| shared-ui, shared-sections, angular-app tests | PASS 13, 16, 4 |
| Lint, builds (five affected projects) | PASS, 0 lint errors |
| TypeScript (next-app, shared-ui, shared-sections) | PASS |
| Controller tests | PASS 234/234 |
| Scope gate, working tree against `ca758539` | `DIFF CONFIRMED: STRICT`. `next-env.d.ts` and `tsconfig.tsbuildinfo` regenerated by builds were restored first |
| gitleaks on changed files | PASS |
| V1 editor | Pixel-identical to the pre-change capture outside the development badge; computed tab and row styles unchanged |
| Angular | Build served from a scratch copy with the development publishable key injected in memory: tabs, selected row and header unchanged (two synthetic rows set in the page) |
| Visual DoD | PENDING developer review |

Local evidence (ignored folder `tmp/verification/v2fid/`): `before/`, `final/` (re-captured on the final working tree), `compare/` side-by-side sheets (before, final, approved). Of 12 captures shared with the earlier `after/` set, 11 are pixel-identical; the no-project light capture differs only where the development badge had covered the account avatar. Limits: History has no "before" capture, and the dark active "before" capture has a developer-tools highlight over the sidebar. During re-capture one Clerk development token request returned 500 and the diagram showed its load-error state; Retry load recovered it.

## Final visual corrections (2026-12-05, same uncommitted tree on `f5b66df`)

Supersedes the "Remaining differences" and verification tables of the refinement section above.

| Correction | Result at 1440x900 unless noted (mock / application) |
|---|---|
| Action card | 350x48 / 350x48; actions 79, 94, 85, 61 wide in both. Width follows content, so nothing clips |
| Sidebar | Heading, tabs (77, 92, 220x38) match; no header or footer divider; close 30px drawn / 36px target on the same centre |
| Project rows | 220x36 at y 139 and 184 in both; one line with ellipsis; full name stays the accessible name and tooltip |
| Selected project | 3px coral inner edge, semibold name, `aria-current`, in addition to the drawn fill |
| History panel | Header 60, close 43x36, Create version 354x36, version row 354x56, Restore 76x36: all match; 390x844 matches (Create 348x44, row 348x64) |
| Mobile AI button | 82x44 in both |
| Targets | No visible button under 24px at 1440; none under 44px at 390. Two defects found while measuring were fixed (23px name button; 36px History preview button on mobile) |

Shared components (additive, previous values as fallback): `sic-sidebar` shadow parts `header`, `heading`, `close`, `body`, `footer`; `--tabs-margin`; `--list-padding`, `--list-gap`, `--list-spacing`, `--list-selected-shadow`, `--list-selected-weight`, `--list-label-space`, `--list-label-overflow`, `--list-label-height`; `uic-list-item` name button gains `title` and, when selected, `aria-current` (both also in V1 and Angular, no visual change). History is styled from `workspace.css` only.

Remaining intentional differences: 32px row actions and 36px sidebar close (targets kept); History version line keeps the date beside the revision; title and edit card widths follow live text and selection; New Project sits 30px lower (the mock has a static caption under it); top cards are offset 1-2px from the mock; Specs 02-03 content absent. No approved mock exists for dark tablet, dark mobile, the open mobile sidebar or the no-project welcome.

### Test reliability

| Run (final tree) | Result | Load average (12 cores) |
|---|---|---|
| `nx affected -t test lint build --base=ca758539`, run 1 | FAIL: next-app 331/333; other targets pass | 230-440 |
| Same, run 2, started after load fell to 21 | FAIL: next-app 332/333; other targets pass | rose to 180 |
| `nx test next-app`, last three | PASS 333/333 each | 120-180 |
| `nx test next-app`, three earlier | 2 pass, 1 FAIL 331/333 | 105-320 |
| Full jest suite alternated, `ca758539` export against this tree | baseline 3 of 5 pass (failures include the History test); this tree 4 of 5 pass | 220-335 |

Cause: Testing Library asynchronous waits (1s default) expiring under CPU contention from processes outside the run (container VM, indexing and agent processes) and from the parallel targets. Failures seen on this tree: "offers History between Save and Share" and "shows the empty state" (13.06 specs, unchanged since `ca758539`) and "arranges the same controls in the V2 shell" (added by V2, same wait pattern). Baseline also failed "keeps ordinary development temporary". The earlier report's copilot test did not fail today. Classification: pre-existing timing sensitivity, shared by one V2 test; no regression found. A clean affected run was not obtained. No assertion, skip or timeout changed; raising the wait timeout or limiting jest workers needs authorization.

### Verification

| Check | Result |
|---|---|
| Affected tests, lint, builds | FAIL on `next-app:test` (above). Lint 0 errors and all builds PASS; shared-sections 13/13, angular-app 16/16, shared-ui 4/4 |
| next-app standalone, final | PASS 333/333, three consecutive |
| TypeScript (next-app, shared-ui, shared-sections) | PASS |
| Controller tests | PASS 234/234 |
| Scope gate, working tree against `ca758539` | `DIFF CONFIRMED: STRICT` |
| gitleaks 8.30.0 on changed files | PASS |
| V1 editor | Navbar and sidebar pixel-identical to the earlier baseline; canvas differs only where the two synthetic nodes sit |
| Angular runtime in browser | NOT RUN this round |
| Browser | Isolated `chrome-devtools-viva`, development Owner test account; console shows development-mode warnings only; no horizontal overflow |
| Visual DoD | PENDING developer acceptance |

Local evidence (ignored folder `tmp/verification/v2accept/`): `ARCHLOOM-V2.02.01-visual-review.pdf` (side-by-side comparisons, 42-element geometry matrix, differences), `app/`, `geom/`.

## Final verification (2026-12-05, same uncommitted tree; no source, test or config change)

Supersedes the "Test reliability" conclusion and the Angular and affected-run rows above.

| Check | Result | Load average, 1 min (12 cores) | Duration |
|---|---|---|---|
| `nx affected -t test lint build --base=ca758539 --skip-nx-cache` (default parallelism) | **FAIL**: next-app 332/333; other 11 tasks pass | 8 at start, 145 by 80 s | 82 s |
| Same with `--parallel=1`, two runs | PASS twice: next-app 333/333, shared-ui 13/13, shared-sections 16/16, angular-app 4/4; lint 0 errors; builds pass | 13-47 | 129 s, 116 s |
| `bash tools/ci/verify.sh` (what the CI quality job runs, unchanged; Jest `--runInBand`) | PASS, same counts | 10-13 | 101 s |
| `nx test next-app` equivalent, standalone | PASS 333/333 | 12-15 | |
| Scope gate, working tree against `ca758539` | `DIFF CONFIRMED: STRICT` | | |
| Controller tests; gitleaks 8.30.0 (changed files and new evidence) | PASS 234/234; no leaks | | |

### Root cause of the remaining failure

Failing test: "arranges the same controls in the V2 shell and sends the same requests as V1" (`editor-v2.spec.tsx:47`): the first `waitFor` for "History" (Testing Library default 1000 ms) on the first, V1, render of the file. Standalone the whole test takes 947 ms (two renders); the History test in `editor-history.spec.tsx` takes 943 ms.

Time until "History" appears, measured with temporary probe copies of the specs (deleted afterwards; real specs untouched):

| Condition | `ca758539` | This tree |
|---|---|---|
| Idle, alternating order, 6 runs each | 56-214 ms (median 75) | 56-311 ms (median 116); V2 spec V1 render 73-137 ms, 3 runs |
| 96 added CPU burners (total load 200-700), 5 runs each | 893-3045 ms, over 1000 ms in 4 of 5 | 1005-2300 ms, over 1000 ms in 5 of 5; V2 spec V1 render 1653-2994 ms |

The fixed 1 s wait is exceeded under CPU starvation on the accepted `dev` baseline too. Default `nx affected` creates that starvation itself: three tasks at once, with both production builds beside Jest. Idle ranges overlap; the samples are too noisy to exclude a small render-time difference, and under burners load rose through each round with the baseline running first.

Smallest correction: run the affected verification with `--parallel=1` (command flag only; CI is already sequential). A longer per-test wait or a Jest worker limit would need approval and is not recommended now.

### Regression against the accepted `dev` baseline (`ca758539`)

Identical synthetic data on baseline and current builds; isolated `chrome-devtools-viva`; development Owner test account.

| Surface | Result |
|---|---|
| Angular editor, 1440x900 and 390x844, empty and with projects | 0 differing pixels; no element box or marker differs. Added: one empty `display:contents` brand slot, `title` on name buttons, `aria-current` on the selected one, a `text-overflow` value with no effect while labels wrap. Angular binds no projects, so synthetic ones were assigned to the real sidebar element |
| Angular keyboard: Tab order, Enter select, tab arrows, Escape and focus return | Logs identical apart from `aria-current` |
| Next V1 editor, 1440x900, project open | 0 differing pixels, no box differs, same API reads |
| Next V1 editor, 390x844 | No box differs; 5147 canvas-gradient pixels differ by at most 2/255, the same difference the baseline shows between two of its own screenshots |
| Next V2, live local API: keyboard select twice, tab arrows, Escape, reopen | PASS: selection and `aria-current` follow; focus ring and coral edge visible; focus returns to the toggle |
| V2 long project name (injected) | One 32 px line, truncated; full name in button text, tooltip and Edit label; no horizontal overflow |

Evidence (ignored): `tmp/verification/v2accept/final/`. The 20-page review PDF is unchanged.

## Synchronization and engineering acceptance (2026-12-05, `651bf6c`)

Checkpoint `828d774` (13 approved files), then a normal merge of `dev` `1188db9` (PRs #47-#49; `dev` had advanced past `ba33d97` by the docs-only PR #49) as `651bf6c`, no conflicts. The merge changed no file under `apps/next-app/src`, `apps/angular-app` or `libs/`. No other session was modifying the worktree.

| Check | Result |
|---|---|
| `nx affected -t test lint build --base=1188db9 --head=HEAD --skip-nx-cache` (default parallelism) | PASS, 95 s; next-app 333/333, shared-ui 13/13, shared-sections 16/16, angular-app 4/4; lint 0 errors; builds pass. 1-minute load (12 cores) 39 at start, peak 170 |
| `PR_BASE=1188db9 bash tools/ci/verify.sh` | PASS, 163 s, load 125 at start, 53 at end; policy 22/22, selector 6/6 |
| Controller tests | PASS 234/234 |
| Scope gate against `1188db9` | `DIFF CONFIRMED: STRICT` |
| gitleaks 8.30.0 (staged checkpoint; `1188db9..HEAD`, 4 commits) | PASS, no leaks |
| Approved spec SHA-256 | PASS, `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3` |
| Design assets against `MANIFEST-R03-FONTS.tsv` | PASS 236/236. The older `MANIFEST-R03.tsv` is itself listed there and no longer matches every file after the R03 font revision |
| PR file scope against `1188db9` | 304 files (254 under `ui-design-v2/`); no deletion; nothing under `.github`, `tools`, `.claude`, backend services, `compose.yaml` or `ui-design/`; no `artifacts/`, `claude/` or build output |
| Angular browser, current build, development Owner test account | PASS: signed-out `/editor` redirects to sign-in; email-code sign-in; sidebar keyboard order, Enter, tab arrows, Escape and focus return as in the baseline-compared run; `aria-current` follows selection; sign-out; `/editor` guarded again; no console error |
| V2 style leak into Angular | PASS: no `data-ui`, no `.v2-` node or style rule, no brand content |
| Angular and Next V1 pixel regression against `ca758539` | PASS (reused: application and library files unchanged since) |
| Developer visual acceptance | PASS and CLOSED |
| Hosted CI, exact-revision Codex review | PENDING |
| Mock email delivery with sharing | NOT RUN (unchanged limitation) |
| V1 regression | PASS (reused pixel and behaviour comparison; `next-app` suite on `651bf6c`) |
| Local engineering verification | COMPLETE |

The earlier default-parallel failure did not recur in this run. It is one passing run: the load-sensitive 1 s waits are unchanged, so recurrence on a busy machine remains possible. Evidence (ignored): `tmp/verification/v2accept/sync-651bf6c/`. `next-env.d.ts`, rewritten by the build, was restored.

## Manual correction: F5 History recovery touch targets (2026-12-05, on `0cf6b52`)

Separately authorized manual correction 1, outside the automatic review loop. That loop stays terminal `BLOCKED` (the controller cannot page a PR with 100 or more files) with its counter at 0 of 3; it was not restarted or reset.

**Finding.** Native Codex review of `0cf6b52`, P2: [History recovery buttons lose the mobile touch target](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/pull/50#discussion_r4811770660). Confirmed. F5 was reopened for these two states; the earlier "none under 44px at 390" measurement did not include them.

**Change.** One rule inside the existing `@media (max-width: 767px)` block of `ui-v2/workspace.css`, using the existing V2 `--touch-target` token (44px):

```css
.v2-workspace .history-alert button { min-height: var(--touch-target); min-width: var(--touch-target); }
```

**Method.** Isolated stack (`archloom_test`, `archloom_diagrams_test`, Diagram persistence `isolated-test`, Next development server), isolated browser (`chrome-devtools-viva`), Clerk development Owner test account, one synthetic project. Failures were injected in the browser only, for the versions endpoint: a synthetic 503 on the list (Retry) and a synthetic 409 version limit on create (Dismiss). No service, authorization or Redis behaviour was changed. 390x844, touch emulation.

| Button | Theme | Before (w x h) | After (w x h) |
|---|---|---|---|
| Retry | light | 34.84 x 21 | 44 x 44 |
| Retry | dark | 34.84 x 21 | 44 x 44 |
| Dismiss | light | 50.89 x 21 | 50.89 x 44 |
| Dismiss | dark | 50.89 x 21 | 50.89 x 44 |

| Check | Status | Evidence |
|---|---|---|
| Retry runs the existing recovery | PASS | Enter (light) and pointer click (dark): a second list request reached the real service, 200, error cleared |
| Dismiss removes the outcome | PASS | Enter (light) and pointer click (dark) |
| Keyboard focus | PASS | Tab reaches each button; 2px solid focus outline |
| Hit area | PASS | A 2px grid hits the button everywhere except the corners outside the shared 8px radius |
| Overflow, overlap, readability | PASS | No page or panel horizontal overflow, no overlapping control or text, nothing clipped, text colours unchanged; no console error |
| Desktop 1440x900 | PASS | Button and alert boxes equal before and after; the Dismiss-state screenshots are pixel-identical |
| V1 `/editor` | PASS | Retry box and computed style unchanged at 1440 and 390 (33.45 x 21); the rule is scoped to `.v2-workspace`. V1 Dismiss not re-measured |

Visible change, mobile V2 only: the alert grows from 39px to 62px (Retry) and from 60px to 83px (Dismiss), and the line holding the button is taller. No approved mock covers these error states. Before and after captures are kept locally under the ignored `tmp/verification/v2f5/` and are not part of the published change.

**Local verification** on the working tree: `tools/ci/verify.sh` against `ba1f83a` PASS (angular-app 4, next-app 333, shared-ui 13, shared-sections 16 Jest tests; 28 policy and selector tests; lint; angular-app and next-app builds); `tsc --noEmit -p apps/next-app/tsconfig.json` PASS. No regression test was added: jsdom performs no layout, so it cannot measure a target. Existing hook tests cover loading history and its error state; the Retry and Dismiss button wiring and outcome dismissal have no automated test and were verified in the browser above.

Not covered: physical touch devices, a production build in the browser. The synthetic project was deleted through the UI; its diagram row stays in `archloom_diagrams_test` (no deletion worker in this stack).

## Remaining issues

| Item | Classification |
|---|---|
| Visual sign-off | CLOSED: PASS (developer, 2026-12-05) |
| Default-parallel `nx affected` timing sensitivity | PASS on `651bf6c`; non-blocking, can recur under load |
| Mock email delivery with sharing | NOT RUN |
| React Flow handle `aria-label` | Non-blocking, pre-existing |
| Angular has no local publishable-key injection | Non-blocking, pre-existing |
| Hosted CI, Codex review, final acceptance, manual merge | PENDING |

## Documentation and handoff

- Files changed since `86aec19`: `editor.tsx`, `editor-route.tsx`, `ui-v2/editor/` (new), `ui-v2/workspace-shell.tsx`, `ui-v2/workspace.css`, `specs/ui-v2.spec.tsx`, `specs/editor-v2.spec.tsx` (new), application evidence captures, this report, Checkpoint D note, progress tracker. Untracked `artifacts/` and `claude/` untouched.
- Tracker rows updated: V2.02.01
- Correction rounds used before publication: 0 of 3
- Visual acceptance PASS; draft publication authorized 2026-12-05; final acceptance and merge authorization PENDING
