# R3.11: activation (R3.8) and R4 readiness checklist

Status 2026-12-20: R3.11 merged (`e8b2f68`, PR #82); R3.10 PASS on merged `dev`; **R3.8 PASS and the switch ON in E1** (DR-4, `r3-8-e1/README.md`). No code is removed. R4 waits for the developer's approval by name; R5 DEFERRED; R6 separate.

## Implementation state (PR #82, branch `feature/v2-03d-r3-11-legacy-readonly`)

| Step | Commit | State |
| --- | --- | --- |
| S1 shared loader (`legacy-api.ts`, `legacy-view.ts`) | `61d0302` | DONE, canvas-sync Jest |
| S2 web legacy view, EP-3 fail closed | `30e0db0` | DONE, next-app Jest, typecheck |
| S3 iOS legacy screen, History preview, Hermes check | `9d3499e` | DONE, simulator runs in S4 |
| Codex round on `9d3499e` (2 × P2) | `d957b2b` | fixed |
| Codex rounds on `d957b2b`, `b49d0d5` | `b49d0d5`, `fb29659` | fixed; later native review quota-blocked (not counted) |
| S4 acceptance pass 1 | `8dc8fa7`, `09f6ac6`, `3794fc3` | web 4 roles, iOS Owner, zero writes, rollback rehearsal |
| S4 acceptance pass 2 | `9dd24ee`, `aa397ff`, `8ba88c2` | §5.1 chat order, empty History, phone-web return fixed; iOS Editor, E2b, E2c, faults, revocation PASS |
| S4 acceptance pass 3 | tests + evidence only | iOS Viewer and Outsider first login PASS; web sign-out, Outsider direct link, EP-3 C2a/C2b, Diagram Service stop/restart, save/version/switch rechecks PASS; 4 legacy E9 unit tests; RK3 per-phase breakdown |

Decided 2026-12-20 (spec §10.2a): RK3 accepted above 500 ms with a 3 s warm ceiling and follow-up F-RK3-1 (DR-1); Outsider direct link on iOS N/A, web and API evidence suffices (DR-2). Visual DoD accepted after the LI-1 merge (DR-3, pass 4). Open before merge: hosted CI and Codex review on the final head. Evidence: `s4/README.md`.

## Before R3.8 activation (all required)

1. R3.11 runtime acceptance on fresh disposable restores: E1a–E10 PASS, web and iOS, Owner/Editor/Viewer/Outsider, light and dark.
2. Visual DoD for UI-24: runtime captures compared with the 18 mocks; developer sign-off.
3. R3.11 accepted by the developer and PR #82 merged into `dev` (separate approval).
4. R0.7(3) re-run on the merged `dev`: genuine legacy content visible read-only on web (switch ON and preview) and iOS. Closes the R3.8 blocker.
5. R3.10 isolated enabled-switch test repeated on the merged `dev` (truth table, rollback to OFF, drafts and R0.8 hashes unchanged).
6. Per-environment activation decision for `ARCHLOOM_CANVAS_V2_ROLLOUT=enabled` (developer); rollback = set it back to OFF, no data step.

## Before R4 (separate explicit approval; R5 DEFERRED, R6 separate)

1. R3.8 active and observed in every environment users reach; no open read-only legacy defect.
2. User-serving UNKNOWN environments (E4–E8, E12) resolved, as the parent spec requires.
3. Legacy readers kept: format-1 readers, `GET /diagram`, `/diagram/versions`, `/board`, `migrateProject`, the migration CLI and mobile imports are used by the R3.11 view and must not be removed by R4.
4. LI-1 (PR #78) and R3.11 integration order recorded (spec §7.1): LI-1 first once cleared; dry run against `36328be` (LI-1 head, pass 3) conflicts in `apps/mobile/src/history.tsx` (keep LI-1 colour tokens and R3.11 structure) and `progress-tracker.md`. At integration check `legacy.tsx` Retry and Back to current (white on `C.accent`, lime under Clear Glass).
5. Launcher verification (D4) done or explicitly waived.

## Status of the lists above (2026-12-20)

Before R3.8: items 1, 2 (DR-3), 3 (merged `e8b2f68` under the developer's delegation of 20 Dec), 4 (legacy restore with switch ON, `r3-8-e1/README.md`), 5 (R3.10 on merged `dev`) and 6 (DR-4, E1 ON) are done.

Before R4:

| # | Gate | State |
| --- | --- | --- |
| 1 | R3.8 active where users are | DONE for E1, the only reachable environment |
| 2 | UNKNOWN environments E4–E8, E12 | E12 NONE and E8 NOT IN USE confirmed by the developer in R0 (G-EXT); E4–E7 proposed CLEAR (no deployment, no users, 20 Dec brief); developer to confirm with the R4 approval |
| 3 | Legacy readers kept | Plan below keeps them |
| 4 | LI-1 / R3.11 order | DONE (`876acc0` then `e8b2f68`) |
| 5 | Launcher run (D4) | OPEN: deferred by the developer to the maintenance window |
| — | R0.7 restore test | PASS (R0, R3.11 passes 1–4) |
| — | Developer approves R4 by name | OPEN |

## R4–R6 plan (each its own PR, same gates: tests, typecheck, build, Gitleaks or hosted secret scan, hosted CI, STRICT review)

- **R4 (code only, separate approval):** branch `feature/v2-03d-r4-remove-react-flow` from `dev`. Delete `editor/project-canvas.tsx`, its React Flow CSS, RF overrides in `ui-v2/workspace.css`, `editor/use-diagram.ts`, `editor/diagram-mapper.ts`, V1 branches in `editor/editor.tsx` (page becomes a thin redirect host until R6), and the V1-only specs (`project-canvas`, `use-diagram`, `canvas-mapper`, `editor-persistence`, `editor-history` RF parts) each mapped to a parity row or a unified-canvas spec in the report (R4.3). Remove `@xyflow/react` from `package.json` and the lockfile (no new dependency). Keep every legacy reader (format-1 readers, `GET /diagram`, `/diagram/versions`, `/board`, `migrateProject`, the migration CLI, mobile imports). Evidence: `next build` route sizes before/after, R0.2 hash before/after, browser checks with the switch ON for all four roles, rollback rehearsal (revert on a scratch branch). Conflict note: open PR #69 (UI-20) edits `editor.tsx` and `workspace.css`; merge #69 first or rebase R4 onto it.
- **R5:** stays DEFERRED. R5.1 needs zero LEGACY in every environment, and an E9 restore still yields genuine LEGACY projects (R3.11 serves them read only).
- **R6:** developer acceptance of the retirement on integrated `dev`. The permanent 308 and deletion of the V1 page files are a separate approval because browsers cache 308; not proposed now.
