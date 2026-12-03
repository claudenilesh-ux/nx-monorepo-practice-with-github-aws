# Implementation report — Frontend integration and manual save

- Feature ID / execution unit: 13.04
- Filename: `04-frontend-manual-save.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/04-frontend-manual-save.spec.md`
- Approved spec commit SHA / approval reference: `f98ff2428d701adaca6cbe2ed468fe4d5c521b42`, plus Amendment A1 (navbar revision, developer direction 2026-12-03), appended after the approved text
- Integration branch and base SHA: `dev`, `d611b9131c5780ef05126b45790cafebe6ddda0d`
- Feature branch / PR: `feature/diagram-frontend-manual-save`; PR targeting `dev`
- Tested implementation SHA: recorded in the following report-only commit
- Report-only commit: the commit that records this SHA
- Implementation status: **COMPLETE** (local, isolated environment)
- Acceptance: V03 navbar visual direction accepted by the developer on 2026-12-03; final technical acceptance **PENDING** independent GitHub source review

All results below are agent-reported. There is no independent execution or CI evidence.

## Objective and actual result

The Next.js editor loads, edits, manually saves and reopens diagrams through the Diagram Service, only when persistence is explicitly enabled for an isolated environment. Ordinary development keeps the temporary diagram and sends no diagram requests. Autosave was not implemented.

## Files created, modified or deleted

All paths are under `apps/next-app/` unless stated.

| Path | Change |
|---|---|
| `src/app/editor/diagram-api.ts` | New. Diagram API client: loopback origin check, fresh token, 15 s deadline, exact response and error validation, no automatic retry |
| `src/app/editor/diagram-mapper.ts` | New. Snapshot serialization, hydration, validation and limits |
| `src/app/editor/use-diagram.ts` | New. Load/save controller: baseline, revision, immutable operation, retry, conflict, scope generations, unload warning |
| `src/app/editor/diagram-persistence.css` | New. Navbar layout, save feedback, error cards (including placement above the mobile project drawer), discard dialog, icon-only mobile actions |
| `src/app/editor/editor.tsx` | Neutral outlined Save control, feedback, cards, discard confirmation, navigation guard, access lifecycle wiring; navbar labels collapse to icons on mobile in persistence mode only |
| `src/app/editor/project-canvas.tsx` | Optional snapshot hydration and graph reporting; Viewer change filtering; drag state cleared when editing is suspended |
| `specs/diagram-api.spec.ts`, `specs/diagram-mapper.spec.ts`, `specs/use-diagram.spec.tsx`, `specs/editor-persistence.spec.tsx` | New tests |
| `specs/project-canvas.spec.tsx` | Added tests |
| `specs/editor.spec.tsx` | Copilot test finds the button around the label; one empty-function lint fix |
| `.env.example` | Commented, default-disabled persistence variables |
| `docs/context/ui-design/contracts/UI-04-V03.md`, `UI-07-V03.md`, `docs/context/ui-design/mocks/UI-04-V03-*.png`, `UI-07-V03-*.png`, `docs/context/ui-design/ui-index.md` | New navbar revision contracts and mocks; V02 files unchanged |
| `docs/context/feature-specs/13-diagram-persistence/04-evidence/*.png` | Sanitized screenshot sheets (synthetic data only) |
| `docs/context/feature-specs/13-diagram-persistence/04-frontend-manual-save.spec.md` | Amendment A1 appended; approved text unchanged |
| `docs/context/feature-specs/13-diagram-persistence/04-frontend-manual-save.report.md`, `docs/context/feature-specs/README.md`, `docs/context/progress-tracker.md` | Report, index, tracker |

Excluded and untouched: the pre-existing local change to `docs/context/ai-workflow-rules.md` and untracked `artifacts/`. No backend, shared library, dependency or migration change. Build-generated changes to `next-env.d.ts` and `tsconfig.tsbuildinfo` were reverted.

## Functional Definition of Done

Runtime environment: production Next build on 3910 with the isolated flags; isolated Project Service (3911, `archloom_test`); isolated Diagram Service (3923, `archloom_diagrams_test`); local fault proxy (3913) for delays and failures; genuine Clerk development identities Owner, Editor, Viewer and Outsider; synthetic projects.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Isolated activation; ordinary development temporary | PASS | Build without persistence flags (Project Service pointed at the isolated instance): temporary notice, no Save, no request reached the diagram proxy. Isolated build: persistence active |
| D2 | API client origins, auth, deadline, cancellation, contracts | PASS | `diagram-api.spec.ts`; runtime 17 s delay produced the unknown-outcome state after the client deadline |
| D3 | Serialization and hydration integrity | PASS | `diagram-mapper.spec.ts`, including parity with the backend validator; stored nodes held only `id`, `componentId`, `position`; reload reproduced the graph |
| D4 | Empty and stored loads; failures not editable | PASS | New project loaded at revision 0, empty, with no PUT; stored diagrams loaded; injected 503 showed the load-error card with no editing controls; Retry load recovered |
| D5 | Owner and Editor save, refresh, reopen | PASS | Owner saves and reloads; Editor moved a node, saved (revision 24→25), reloaded: same position, 7 nodes, 3 edges, Save disabled |
| D6 | Dirty tracking | PASS | Move, add and connect enabled Save; zoom and rename left it disabled; returning to the baseline is covered by tests |
| D7 | Duplicate suppression; later edits stay dirty | PASS | Triple click sent one PUT; edits during a delayed save remained dirty and needed a second save |
| D8 | Unknown-outcome retry | PASS | Retry resent the identical operation; the service returned the original receipt and the revision did not advance twice. Receipt-window expiry: tests only |
| D9 | Conflict and confirmed reload | PASS | Real Editor/Owner conflict (409): draft kept; Cancel kept it; failed reload (503) kept it; confirmed successful reload replaced it |
| D10 | Late results cannot cross scopes | PASS | `use-diagram.spec.tsx` (generations, A→B→A, late token and errors); runtime project switch during a pending save and account switch carried nothing over. A pending save completed on the server after leaving, as the dialog warns |
| D11 | Role matrix, downgrade, revocation | PASS | Viewer: no mutation controls, direct PUT 403. Outsider: access-denied page, no diagram calls from the UI, direct GET 404. Editor→Viewer while dirty: 403, draft dropped, read-only load. Revocation while dirty: 404, access-denied page |
| D12 | Navigation, discard, unload | PASS, with limitation | Project switch, delete of the current project, reload latest and `beforeunload` verified; Escape closes the dialog, keeps the draft and returns focus. Create navigation is guarded in code. **Browser Back/Forward inside the app is not intercepted** (see Remaining issues) |
| D13 | Regression | PASS (relevant scope) | Runtime: create, rename, delete, share dialog open/close, add components, connect panel, node pointer drag and keyboard move, zoom, sidebar and AI panel; full frontend suite. Native drag from the library and physical touch were not re-run in a browser |
| D14 | Checks and builds | PASS | See Verification |
| D15 | Report, tracker, index | PASS | This report, tracker 3L, specification index |

## Visual Definition of Done

Contracts UI-04 V02 and UI-07 V02 at `c99d5d2c11852ae6a0169d819ac45eb0ef18a771`, revised by UI-04 V03 and UI-07 V03. Published evidence is four reduced screenshot sheets: [save states](04-evidence/01-save-states.png), [load and error states](04-evidence/02-load-and-errors.png), [conflict, Viewer and dialogs](04-evidence/03-conflict-viewer-dialogs.png), [mobile project drawer](04-evidence/04-mobile-drawer.png). Full-size captures named below are local, ignored files under `tmp/13-04/screens/`.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| V1 | Implement the approved package | PASS against V02 as revised by V03 | Amendment A1; deviations below |
| V2 | Captures at 1440×900, 768×1024, 390×844 | PASS | `v3-desktop-*`, `v3-tablet-*`, `v3-mobile-*` |
| V3 | State coverage | PASS | With the V03 navbar at all three sizes: idle, editing, saved, loading, load error, unknown, conflict, validation error, Viewer, both confirmations. Saving at desktop only |
| V4 | Dismissal, layout, accessibility, focus, overflow | PASS (relevant scope) | "Saved" cleared after 3012 ms (desktop), 2975 ms (tablet), 2982 ms (mobile) with no layout shift; accessibility tree at 390 exposes buttons "Save", "Share", "AI"; mobile Tab order Save → Share → AI with a 2px solid focus outline on Save; focus returned to Reload latest after Escape; no horizontal overflow at 768 or 390; recovery actions usable with the mobile drawer open (below) |
| V5 | Compare with approved PNGs and record deviations | PASS | Visual comparison, not a pixel diff; deviations listed below |
| V6 | Developer visual acceptance | PASS for the V03 navbar direction | Developer, 2026-12-03. The refreshed state captures are published for review |

### Navbar revision measurements

| Size | Save | Share | AI | Title |
|---|---|---|---|---|
| 1440×900 | icon and label, 94px wide at x=1111 | 99px at x=1213 | 67px at x=1321 | x=64, 250px, ellipsis when long |
| 768×1024 | icon and label at x=439 | x=541 | x=649 | ellipsis |
| 390×844 | icon only, 40×40 at x=222 | icon only at x=266 | icon only at x=310 | 160px in the editing state, ellipsis |

Buttons are 40px high with 20px icons. Save uses the shared `secondary` (outline) variant both clean and dirty; opacity 0.5 when disabled, 1 when enabled. AI is the cyan navbar action (`rgb(6, 196, 212)`).

### Unknown-outcome and validation-error cards on tablet and mobile

Card rectangles as `[x, y, width, height]`.

| State | Tablet 768×1024 | Mobile 390×844 | Captures |
|---|---|---|---|
| Unknown outcome | sidebar closed `[29,89,360,135]`; sidebar open `[301,89,294,135]`, clear of the sidebar | drawer closed `[29,137,332,135]`, below Components; drawer open `[29,584,332,135]`, above the drawer | `v3-tablet-unknown`, `v3-tablet-unknown-sidebar`, `v3-mobile-unknown`, `v3-mobile-unknown-sidebar` |
| Validation error | sidebar open `[301,89,294,95]`, clear of the sidebar | `[29,137,332,95]` | `v3-tablet-validation`, `v3-mobile-validation` |

Unknown outcome was produced by delaying a PUT 17 s past the 15 s client deadline; Retry save resent the same body hash and the service replayed revision 4 without a second increment. Validation error was produced with 501 nodes; Save stayed disabled and the draft was kept.

### Recovery actions with the mobile project drawer open

At 390×844 the first check **failed**: the 13.04 cards sat below the full-height drawer, and a hit test at the centre of Reload latest and Retry load returned the drawer. Fixed in `diagram-persistence.css` (below 768px with the drawer open, cards move to the bottom above the drawer), then re-verified:

| Action | Drawer open | Result |
|---|---|---|
| Retry load | hit test reaches the button `[146,646,98,40]` | Clicked with the drawer open; the diagram loaded. Drawer close, tabs and first project row remain hit-testable |
| Retry save | hit test reaches the button `[46,666,298,40]`; card ends above the zoom bar (`y=765`) | Clicked with the drawer open; same body hash resent, revision 1 replayed, "Saved" |
| Reload latest, validation card | same `.diagram-card` rule | Not separately re-run after the fix |

Existing overlap, not introduced by 13.04: a build of the baseline `d611b9131c5780ef05126b45790cafebe6ddda0d` shows Components over the drawer's close button and the zoom bar over New Project (drawer `[12,72,272,760]`, Components `[248,89,113,40]`, zoom bar `[21,765,348,50]`). Unchanged.

### Visual deviations

1. Save is disabled for an invalid or oversized graph (R6); the V02 validation PNG showed it enabled. UI-07 V03 records the disabled state.
2. V03 workspace and state PNGs are composites: V02 mockups with only the navbar replaced by a navbar rendered in the running isolated application, title and avatar substituted to match the mock data. The evidence sheets are unaltered captures apart from scaling, arrangement, labels and palette reduction. The two `approved-navbar` PNGs are the supplied direction.
3. Runtime fonts, avatar (Clerk control), React Flow attribution and fixture names differ from the static mockups.
4. No V03 PNG exists for Viewer or the confirmation dialogs; V02 PNGs remain their reference.
5. Below 768px with the drawer open, a persistent card covers the lower part of the drawer instead of staying clear of it (UI-07 V03).

Ordinary-development navbar: unchanged. Share and AI keep their original markup and styles when persistence is off (`ordinary-mobile-sidebar`, captured after the revision); the long title on mobile clips there as before.

## Verification

Run from the repository root on the tested tree.

| Check | Command or fixture | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p apps/next-app/tsconfig.json` | PASS |
| ESLint | `npx nx lint next-app --skip-nx-cache` | PASS: 0 errors, 1 warning in `button-preview.tsx` (`no-explicit-any`, file unchanged) |
| Frontend tests | `npx nx test next-app --skip-nx-cache` | PASS: 12 suites, 145/145 |
| Backend regression (unit) | `npx nx run-many -t test -p express-api diagram-service --skip-nx-cache` | PASS: Project Service 149 passed, 37 skipped; Diagram Service 287 passed, 25 skipped. Skipped tests are database-gated and were not re-run; no backend file changed |
| Integration tests (database) | — | NOT RUN; 13.03 evidence applies to unchanged backend code |
| Production build | `npx next build` with isolated flags; `npx nx build next-app --skip-nx-cache` | PASS both; isolated Diagram origin present in 1 static file of the isolated build, 0 isolated origins in the ordinary build |
| Chrome DevTools MCP | Isolated browser contexts per identity | PASS as listed above. Expected 403, 404, 409 and 503 resource errors appeared during negative tests |
| Git diff check | `git diff --check` | PASS |
| Secret scan | local fail-closed pattern and private-value scan with self-check, run on staged candidates and again on the committed range before push; a finding or scanner error blocks publication | Required to pass for publication; result recorded in the pull request. No standard scanner installed; PNG contents are not OCR-scanned |

An earlier browser console error (`Failed to execute 'contains' on 'Node'`), seen during a scripted drag probe, did not recur with real keyboard input. Both `contains` calls in `project-canvas.tsx` receive an element or null, so they cannot raise it; the probe is the likely source.

## Scope guards

- Autosave is not implemented. A save request starts only from the Save button or Retry save; the new timers are the 3-second feedback dismissal and the 15-second request deadline.
- Ordinary persistence is disabled. No environment file in the repository checkout defines `NEXT_PUBLIC_DIAGRAM_*` (only commented placeholders in `.env.example`); the ordinary build contains no isolated service origin and shows the temporary-diagram notice.

## Architecture, security and deviations

- Browser code imports no Prisma, signing key or database logic. The frontend flags are not a security boundary; the services enforce activation, authentication and authorization.
- Persistence requires a `pk_test_` key and loopback origins. Ordinary persistence stays disabled until 13.06.
- Normal development was not modified: the development Diagram database still has no relations, and the running development servers were not restarted.
- Scope beyond the proposed file list: `editor.spec.tsx`, and the V03 visual documents required by the navbar revision.
- Backend regression (unit) results predate the navbar revision, which touched frontend and documents only.

## Remaining issues

| Item | Classification |
|---|---|
| Browser Back/Forward within the app discards an unsaved draft without confirmation (verified at runtime: edit, Back, Forward, Save disabled, edit gone). `beforeunload` does not fire for it | **Outstanding ordinary-activation gate**; allowed by R10 for isolated verification |
| Deleting the current project with unsaved edits asks to discard first, then asks to delete; cancelling the second dialog leaves the draft intact. Creating a project asks only after it has been created (from code) | Non-blocking UX |
| On mobile with the drawer open, Components overlaps the drawer close button and the zoom bar overlaps New Project | Pre-existing (baseline verified); non-blocking, outside this unit |
| A loaded diagram is not fitted to the viewport (viewport is not persisted, R3), so nodes saved on a wide screen can be off-screen on a phone until panned | Non-blocking; future improvement |
| Deleted synthetic projects leave diagram rows in the isolated Diagram database (about 300 diagrams and 19,500 receipts retained there, mostly from 13.03) | Deletion lifecycle is 13.06 |
| No standard secret scanner is installed; only a local fail-closed pattern and private-value scan was run | Limitation of the publication check |

Cleanup: the synthetic 13.04 projects were deleted (none remain in the isolated Project database) and the isolated stack was stopped. The development Diagram database still has no relations; the development servers on 3000–3002 were not restarted.

## Documentation and handoff

- Tracker rows updated: current unit line, feature 13 row, new section 3L
- Next proposed unit: 13.05 autosave, only after 13.04 acceptance
- Ready for technical review: YES
- Developer acceptance / merge authorization: V03 navbar direction accepted and publication authorized 2026-12-03; technical acceptance and merge PENDING
- Branch reconciliation: the local branch was fast-forwarded to the remote spec commit `f98ff24`, with local changes preserved
- No merge, no ordinary persistence activation and no 13.05 work without separate approval
