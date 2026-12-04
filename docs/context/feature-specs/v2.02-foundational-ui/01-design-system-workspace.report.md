# Implementation report — V2.02.01 design system and workspace foundation

- Feature ID / execution unit: V2.02.01
- Spec path: `docs/context/feature-specs/v2.02-foundational-ui/01-design-system-workspace.spec.md`
- Approved spec commit / SHA-256: `bdf0875c30e8fd6c75d90f57c213da496b5a51f3` / `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3` (working tree, spec commit and remote branch all match)
- Integration branch and base: `dev` at `1af95692f08a173f06724fa7e080bf46e7925aeb`
- Feature branch / PR: `feature/ui-v2-design-system` at `13ad791` (local cleanup commit, not pushed) / no PR
- Tested tree: `13ad791` plus uncommitted design-package, documentation and Checkpoint B/C source changes
- Developer decision 2026-12-04: V2 branches originate from `dev` and target `dev`; the separate V2 integration branch (historical Spec 00, and the "Remote implementation gate" sentence in this spec) is superseded. The spec text is unchanged.
- Implementation status: PARTIAL (Checkpoints A–C implemented locally; D waits for Feature 13.07 in `dev`; E NOT RUN)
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

## Integration seam (gallery implemented; editor routes wait for Checkpoint D)

Routes `/ui-v2/editor`, `/ui-v2/editor/{projectId}` and `/ui-v2/gallery`, behind the server-only `ARCHLOOM_UI_V2_PREVIEW=enabled` flag (unset by default) with `auth.protect()` and unchanged API authorization. Authorization verification plan (A1–A8, NOT RUN), control placement, contract additions (`uic-icon` names, `uic-icon-button.pressed`, destructive text color property), 13.07 reconciliation, `af001f6` cleanup plan and the exact source change list are in the [readiness review](../../ui-design-v2/v20201-review/README.md).

- Theme: light by default, rendered on the server from a non-sensitive cookie; any unknown value means light.
- Theme, panel and mobile-tab state stay outside the canvas key; mobile tabs hide with CSS and never unmount the canvas. Docked panels pass `copilotOpen=false`; only overlay modes block the canvas.
- Clerk popovers portal to `body` and keep the V1 dark tokens; verify readability.
- No V1/V2 switch link is proposed. Any later link must go through `depart()` so unsaved drafts are confirmed.

## Feature 13.06 regression requirements (Checkpoint E, in V1 and V2)

History button and panel for every reader once the diagram is ready; create and restore only for Owner/Editor with their confirmations; read-only preview that never reports a graph; unknown restore/create and stale notices; deletion through the leave guard, then `abandon()` and redirect to the base path; autosave pause during confirmations; save, unknown-outcome, conflict and reload recovery; Share for Owner only; Viewer canvas read-only; access-denied screen; session rejection and identity change clearing protected state. If 13.07 merges first, add its Back/Forward guard.

## Checkpoints B and C (implemented, uncommitted)

- B: `libs/design-tokens/src/v2.scss` (tokens and `@font-face` scoped to `[data-ui="v2"]`, light and dark, platform-neutral role mapping) and `src/fonts/` with OFL texts. V1 token files unchanged.
- C: 18 additive `uic-icon` names; controlled `uic-icon-button.pressed`; destructive text color property with V1 fallback; font and control-border inheritance in `uic-input`, `uic-textarea`, `uic-tabs`; mobile touch height in `uic-list-item`, `uic-tabs` and V2 range inputs; `/ui-v2/gallery` with theme switch and disabled "DEMO ONLY" sections including the drawing toolbar; server gate `ui-v2/preview-gate.ts`; `.env.example` placeholder; `specs/ui-v2.spec.tsx`.
- **Scope authorization (developer, 2026-12-04):** `uic-tabs.ts` and `uic-list-item.ts`, limited to font inheritance, mobile touch targets and the corresponding scoped styling; added to `tmp/ai-loop/task.json`. Both use `var(--control-font,revert)` / `var(--touch-target,auto)`; the two properties are defined only in `v2.scss`, so V1 and Angular keep their defaults. No public contract change.
- Font evidence file renamed to `fonts/plus-jakarta-sans/PlusJakartaSans-wght.ttf` (bytes and SHA-256 unchanged; `fonts.css`, `FONTS.md` and the manifest updated; upstream `METADATA.pb` untouched): the scope policy rejects the bracketed name as an unsafe path.

## Scope policy conflict (open)

`task-policy.mjs check tmp/ai-loop/task.json 1af9569` reports one violation: the Spec 01 file as protected. The file is byte-identical to approved commit `bdf0875` (SHA-256 `fb340a27eeb06c46a01510277735fec839a4cc7ef78322e33cb6a1fe7e69f0c3`). `checkScope` rejects any protected path present in the base diff and has no approved-revision exemption, and `bdf0875` is not in `dev`, so a PR to `dev` carrying it would end the controller loop BLOCKED. Neither the record's protection nor the controller was changed. Diagnostic only (not the gate): against base `bdf0875` the tracked diff is `DIFF CONFIRMED: STRICT`.

Supported resolution without weakening protection: the developer merges the approved specification into `dev` first (a documentation PR containing `bdf0875`); the later V2 diff then no longer contains it.

The untracked `artifacts/` and `claude/` folders are outside scope and are never staged.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| F1 | PASS for Checkpoints A–C | Tests, lint, builds below; V1 screenshot comparison PASS. Rerun required after D |
| F2 | PARTIAL | Gallery: scoped light/dark switch and cookie-failure fallback tested; workspace NOT RUN |
| F3, F4 | NOT RUN | Need the V2 workspace (Checkpoint D) |
| F5 | PARTIAL | Gallery: tab arrow keys, Tab cycling inside the modal, Escape restores focus, Space/Enter toggle `aria-pressed`, visible focus ring, no mobile control under 44px, reduced motion (sidebar transition 150ms to 0, no moving element). Workspace NOT RUN |
| F6 | PARTIAL | A–C add no backend call, API contract or persistence change; recheck on the final diff |
| F7 | PARTIAL | Gallery exercises the actual shared components; semantic mapping and V1 checks recorded |
| Visual DoD / V7 | PARTIAL | Mocks approved 2026-12-04; formal application comparison and developer sign-off NOT RUN |

Authorization cases: gate checked in the browser (flag unset or `true`: 404 on the gallery; `enabled`: gallery; signed out: sign-in redirect) and by unit test. A4–A8 NOT RUN.

## Verification

| Check | Command / fixture | Result |
|---|---|---|
| Unit tests | `npx nx run-many -t test -p next-app shared-ui shared-sections angular-app` | PASS: next-app 298/298, shared-ui 13/13, shared-sections 15/15, angular-app 4/4. Earlier under machine load two editor specs timed out once and passed on rerun |
| Lint | same projects | PASS: 0 errors, 16 warnings |
| Production build | same projects | PASS |
| TypeScript | `tsc --noEmit`, next-app and shared-ui library | PASS |
| V1 regression, browser | [baseline and comparison](../../ui-design-v2/v20201-evidence/v1-baseline/README.md) | PASS for the compared states |
| Gallery, browser | desktop, tablet, mobile, both themes ([captures](../../ui-design-v2/v20201-evidence/)); 390px: no horizontal overflow, no control under 44px, console shows only the Clerk development-key warning | PASS |
| Reduced motion, browser | emulated `no-preference` and `reduce` on the gallery | PASS |
| Shared-component accessibility, browser | Lighthouse snapshot, desktop 1440: light 97, dark 100, open dialog (dark) 100; the single light finding is the coral wordmark (logotype exemption, 2.94:1) | PASS |
| Angular | `nx run-many -t test build -p angular-app --skip-nx-cache`: 4/4, build | PASS |
| Angular, browser | dev server on a spare port shows "Authentication is unavailable" (no local configuration) | BLOCKED |
| Controller tests | `node --test tools/ai-controller/*.test.mjs`: 224/224 | PASS |
| SVG text and graphical controls, previews | headless Chromium, 60 previews, rerun 2026-12-04 | PASS: 478 SVG texts, 477 meet the threshold (lowest visible "Important note!" 3.56:1 at 34px, large text); the remaining sample is hidden behind the mobile properties sheet. Control borders at least 3.62:1; 808 icon controls at least 3.16:1 |
| Design package integrity | `MANIFEST-R03-FONTS.tsv` | PASS |
| CI, exact-revision Codex review | | NOT RUN (nothing committed or pushed) |

## Checkpoint D integration plan

Preparation 2026-12-04: [exact integration changes, specification PR scope and order of work](../../ui-design-v2/v20201-checkpoint-d.md). Prepared and uncommitted: optional dot grid in `project-canvas.tsx` and the unrouted `ui-v2/workspace-shell.tsx`; next-app tests 300/300, typecheck and lint (0 errors) PASS; browser and build NOT RUN for these two. Local branch `docs/v2-02-01-spec` points at `bdf0875`, not pushed.

Later 2026-12-04: PR #44 and PR #43 merged (`dev` `8badff6`). Shell and responsive styles added and browser-checked on the fixture at 1440, 768 and 390px; account popover themed for light and dark. next-app tests 300/300, lint and build PASS. Editor wiring NOT RUN, waiting for authorization to commit and merge `dev`.

Overlap with the uncommitted V2 work: `apps/next-app/.env.example`, `progress-tracker.md`, `feature-specs/README.md`; a three-way dry run shows no conflict in any of them. No other file overlaps.

13.07 changes that matter to the seam: `editor.tsx` (833 lines) gains a Back/Forward guard through the Navigation API; `depart(navigate)` now passes an `undo` and `use-diagram.abandon()` returns it; `diagram-api.ts` adds the `local-development` persistence mode. `tools/dev-archloom.cjs` still passes `ARCHLOOM_UI_V2_PREVIEW` through.

Steps:
1. Preconditions: 13.07 accepted and merged into `dev`; authorization to commit A–C locally and merge `dev` normally (the merge cannot run over the uncommitted overlapping files; no rebase, no stash).
2. Reconcile, then reread the actual merged `editor.tsx`, `use-diagram.ts`, `diagram-api.ts`.
3. Rerun the affected baseline on the merged tree before any seam edit: tests, lint, typecheck and builds for the Nx affected projects, and new V1 browser captures (the current baseline is `1af9569`).
4. `editor-route.tsx`: optional `ui`. `editor.tsx`: optional `ui`; base path (default `/editor`) at the four navigations (`7722ba3` lines 477, 499, 579, 688); V2 arrangement of the existing elements per the approved placement. Keep `depart`/`undo`, `rejoin`, the guard and the canvas key unchanged. Share "Copy link" stays canonical `/editor/{id}`; `/` keeps redirecting to `/editor`.
5. `project-canvas.tsx`: optional 24px dot grid, V1 default preserved. Add `ui-v2/editor/layout.tsx` and the two gated pages, `workspace-shell.tsx`, scoped styles.
6. Verify: F1–F6, A1–A8 with isolated Clerk test identities, the 13.06 list above plus Back/Forward with an unsaved draft in V1 and V2, 1440/768/390 in both themes against the approved PNGs.

## Remaining issues

| Item | Classification |
|---|---|
| Feature 13.07 (draft PR #43) not in `dev` | Blocks Checkpoint D |
| No commit or merge authorization | Blocks reconciliation for Checkpoint D |
| Protected-spec scope conflict above | Blocks publication gate, not local work |
| Angular browser check | BLOCKED (local authentication configuration) |
| Workspace F2–F5, A4–A8, application visual comparison, CI, exact-revision Codex review | NOT RUN |

## Documentation and handoff

- Files changed: design package under `docs/context/ui-design-v2/` (including `fonts/`, `actual-font-review/`, `v20201-review/`, `v20201-evidence/`, manifest), source listed under Checkpoints B and C, this report, the progress tracker and the specification index. Untracked `artifacts/` and `claude/` untouched.
- Tracker rows updated: V2.02.01
- Next proposed unit: Checkpoint D after Feature 13.07 is merged into `dev`
- Developer acceptance / publication / merge authorization: PENDING
