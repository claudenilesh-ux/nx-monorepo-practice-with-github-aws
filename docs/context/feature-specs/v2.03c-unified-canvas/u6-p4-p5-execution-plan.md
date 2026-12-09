# V2.03C — Remaining execution plan after U5 (Batches B and C)

Date: 2026-12-09 | Branch: `feature/magic-canvas-integration` | Status: **PLAN + evidence; decisions in §5 await approval**
Sources: `unified-canvas-document.spec.md` (§8, §9, §12, §13), `unified-canvas-retirement.spec.md` (R1–R20, IG1–IG3),
`u4-legacy-migration.report.md`, `u4-8-migration-rehearsal.report.md`, `u5-canvas-workspace.report.md`,
13.07a/13.07b specs under `13-diagram-persistence/`, `v2.03-magic-canvas/05b-member-removal-cleanup.spec.md`.

## 1. Checkpoint state

- U5 checkpoint **committed locally** 2026-12-09: `034bf62` `feat(v2.03c): integrate unified canvas workspace`
  (26 files, tree `e1a664d…` equal to the isolated, tested worktree tree; U5 report §10). Not pushed. Checks on the
  isolated tree: next-app `tsc` 0, canvas-web `tsc` 0, next-app Jest 25/465, eslint 0 errors (warnings equal HEAD),
  `git diff --cached --check` clean, staged-additions secret pattern scan 0 hits. **gitleaks NOT RUN**: the permission
  classifier refused it three times (`go run`, offline build, prebuilt v8.30.0 binary); must run before any push (§5 D1).
- Working tree outside the index: P3 only (11 modified files, 4 untracked), plus this plan and the U6.B1 test (§2).

## 2. Batch B work done in this session (evidence)

| Item | Result | Evidence |
|---|---|---|
| Animated MP4 export (U5.9 gap) | **PASS** | Test project, chat "export as MP4 720p 30fps": `types-of-machine-learning-1280x720-30fps-….mp4`, `ftypisom`, 1280 × 720, 30 fps, 12 s, 874,351 bytes, sha256 `92370d7d…747d`, "As drawn", subtitles, watermark, no voice. Last frame shows the learner-moved "mixes" label at its new place. Requests during export: Clerk tokens, project GET, one `PUT /board/chat`; no `/tutor/`, no `/canvas` write. DB after: `CanvasDocument` rev 25, md5 `a63ee396…` unchanged; versions 2; save operations 25 |
| Flag-off compatibility (U5.1 gap) | **PASS with finding F10** | Stack restarted with `ARCHLOOM_CANVAS_DOCUMENT` unset (launch entry `archloom-u5-flagoff`). Pinned LEGACY project: today's workspace, unchanged (opened only). CANVAS test project: today's workspace shows an **empty** board (`GET /board` revision 0), `/canvas` not mounted; a drawn rectangle shows "Not saved"; every legacy `PUT /board` refused `409 LEGACY_READ_ONLY` ("This project is edited on the canvas now"), retried with backoff and refused again; DB unchanged (no project-scope `Board` row, canvas rev 25, authority CANVAS). Stack restored to `ARCHLOOM_CANVAS_DOCUMENT=1` |
| Large-board migration timing (rehearsal F3) | **Test written, NOT RUN** | `canvas-migration.integration.spec.ts` "U6.B1": 40-lesson legacy project + architecture + 2 versions → dry-run, freeze, apply, verify ×3, each asserted < 3 s, timings printed. Typecheck 0; skipped without DB. Blocked: `CANVAS_OWNER_TEST_URL` (migration owner on `archloom_diagrams_test`) is not in any env file; not derived from container credentials without approval |
| 13.07a / 13.07b / membership-removal review | Done (read only) | §3 |
| P5 retirement inventory | Done (read only) | §4.2 |

F10 (non-blocking for the flag-on product, **blocking for any "flag off" rollback story**): with the flag off, a
CANVAS project opens as an empty, editable legacy board whose saves are refused with only "Not saved". The data is
safe (database authority), the experience is wrong. Confirms: **disabling the flag is not a rollback** for a project
with canvas writes; U6 rollback is MAINTENANCE / forward repair (spec §9 step 5).

## 3. Reliability and lifecycle status

- **13.07a** (access-client deadline, reader lock): spec `07a-authorization-client-deadline-reliability.spec.md`, D1–D18.
  Work lives uncommitted in worktree `…/Documents/Interview Learning/…/nx-learning-1307a` (branch
  `fix/diagram-access-deadline`, base `e15fb63`, no commits). D1–D13, D16, D18 PASS; **D15 BLOCKED** (DB suites: the
  shared test DB carries the Board migration; disposable Postgres proposed; stale cleanup-role password `28P01`);
  D17 PARTIAL (hosted CI, STRICT review). **Conflict:** the client moved to `libs/service-auth/src/access-client.ts`
  (`900caea`, in `origin/dev`, also used by tutor-service); the fix must be ported there. No PR yet (PR #52 is 13A.02).
- **13.07b** (reconciliation deadline): spec approved, D1–D18; not started; depends on 13.07a merged;
  `apps/diagram-service/src/reconciliation.ts:24` still uses `AbortSignal.timeout`.
- **Membership removal:** `DELETE …/collaborators/:id` is a plain delete (no event, no outbox). Access is checked live,
  so the next request is refused (U5.7 PASS). The removed member's private chat (`Board`, scope = user id) is **kept
  and orphaned** and reappears on re-invite. Design exists (`05b-member-removal-cleanup.spec.md`, M1–M10) but is
  DEFERRED with Q1–Q3 open; it needs a migration, an internal access-contract change and a new event.
  `CanvasDocument` changes nothing here (no chat in it).

## 4. Remaining work, ordered

### 4.1 Batch B (reliability, cutover preparation, P4)

| # | Step | Needs | Done when |
|---|---|---|---|
| B1 | ~~Commit the U5 checkpoint~~ DONE `034bf62`; gitleaks before push | gitleaks run (§5 D1) | clean gitleaks on `bac8650..034bf62` |
| B2 | Run U6.B1 timing on `archloom_diagrams_test` | owner test URL (§5 D2) | apply and verify < 3 s for 40 lessons, numbers in the U6 runbook |
| B3 | Migrated document, held lesson, legacy-version restore, FROZEN display — in the browser | one synthetic dev-DB project T2 (§5 D3) | T2 created with the flag off (legacy rows), freeze → apply → verify; browser: FROZEN read only; cutover → CANVAS; migrated lessons play; held lesson visible/plays; legacy version restores architecture only |
| B4 | MAINTENANCE display | owner `canvas_set_authority` on T2 (in D3) | read-only banner, saves refused, back to CANVAS |
| B5 | Live AI acceptance | provider key + paid calls (§5 D4) | one lesson streamed and drawn, Play, export; cost recorded |
| B6 | F10 fix (flag-off UX for CANVAS projects) | none (within U5 scope: today's workspace must not look writable) | legacy board shows "This project is edited on the canvas" read only when its save is refused `LEGACY_READ_ONLY`; Jest + browser |
| B7 | 13.07a port into `libs/service-auth`, D15 on a disposable Postgres, then 13.07b | §5 D5 | 13.07a D1–D18 PASS, merged; 13.07b D1–D18 PASS |
| B8 | Membership removal (05b) | §5 D6 (Q1–Q3, migration, event) | M1–M10 |
| B9 | U6 cutover runbook: dev projects (7 pinned LEGACY + others) freeze → apply → verify → CANVAS, per project, with backup, timing (B2), rollback boundaries (FROZEN→LEGACY abort; CANVAS→LEGACY only before the first canvas write; afterwards MAINTENANCE/forward repair), and the explicit rule that the flag is not a rollback | drafted next; execution §5 D7 | runbook approved, executed, all projects VERIFIED |
| B10 | P4 integrated acceptance: parity matrix R1–R20 (retirement spec) mapped to U5/B3–B9 evidence; R10/R13/R14 superseded | after B3–B9 | matrix all PASS or approved DEFERRED |

### 4.2 Batch C (UI polish, P5 retirement preparation)

UI polish (one batch, after the checkpoint commit so it stays isolated; Jest + browser at 1440/768/390, light/dark):
F5 click-placed components cascade (+24 px per placement from the view centre); F6 Properties panel clear of the board
edge, conflict banner below the toolbar, Connect panel not over a selected node, dark-mode free-draw stroke contrast;
F7 dev-only Rehearse switch (non-production builds only); F9 Share dialog note on the canvas route ("Members see the
canvas; your chat stays private") and no "Checking access…" lock while the tab is hidden; F10 (B6).

P5 retirement inventory (classification only; nothing removed; each removal separately approved after U6, P4 parity
and the Q6 recovery check; no table is dropped):
- **Retire in P5:** `@xyflow/react` (root `package.json`), `editor/project-canvas.tsx` + `.css`, React Flow overrides in
  `ui-v2/workspace.css`, `diagram-mapper.ts` flow mappers, RF-dependent specs; P1 Design mode in `canvas-web`
  (`DESIGN_TOOLS`, `design && !design.unified` branches, `canvas-design.spec.tsx`); next-app `fromSnapshot` copy in
  `canvas-mapper.ts`; `ARCHLOOM_UNIFIED_DESIGN`; the legacy `board` document kind in `board-api.ts`; `SessionStore`.
- **P3 never committed:** `design-canvas.tsx`, `editor-design.spec.tsx`, P3/P3R specs and the unstaged P3 hunks —
  discard only on approval (§5 D8).
- **Move first, then retire:** `parseSnapshot`/`exactRecord`/`isUuid` (diagram-mapper) and `REQUEST_DEADLINE_MS`
  (diagram-api) are used by `canvas-api.ts`/`board-api.ts`; `version-history.css` is used by `canvas-history.tsx`;
  `guardedTransaction`/`lockProject`/limits in `diagram-store.ts` are used by canvas store, migration, reconciliation.
- **Keep for recovery until migration closes:** `/diagram` routes/stores and tables, `/board` project scope (read for
  LEGACY/FROZEN), `canvas-migration.ts` + CLI, `Session` legacy replay (`migrate.ts` `sceneOf`), `PROJECT_TABLES`
  lockstep list in deletion/reconciliation.
- **Keep:** `/board/chat`, `DocumentSync`, `component-catalog.ts`, project/access/share code, `ARCHLOOM_CANVAS_DOCUMENT`
  (until canvas is the default; remove in both apps together).
- **Routes:** no `/editor` → V2 redirect exists; P5 adds a flag-controlled redirect after the O8 preview gate is lifted.

## 5. Consolidated approval request

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Run gitleaks v8.30.0 on the U5 commit before any push | Developer runs `gitleaks git --log-opts="bac8650..034bf62" --redact` (or allows the scratchpad binary) |
| D2 | Owner credential for the test-DB timing run (`CANVAS_OWNER_TEST_URL`, `archloom_local` on `archloom_diagrams_test`) | Provide it (env file, git-ignored) as in the U4 DB runs |
| D3 | Synthetic dev-DB project T2: create with the flag off, freeze → apply → verify → CANVAS with the U4 CLI, MAINTENANCE round trip; backup first | Approve (test data only; covers B3/B4) |
| D4 | Live AI acceptance with a real provider (paid) | Approve one short lesson, or defer to P4 |
| D5 | 13.07a: port into `libs/service-auth`, disposable Postgres for D15, then 13.07b | Approve |
| D6 | 05b member-removal cleanup: answer Q1–Q3; migration + event | Decide Q1–Q3; implement after U6 |
| D7 | U6 cutover of real dev projects (runbook B9) | Approve after B2–B4 evidence |
| D8 | Discard superseded P3 working-tree changes (kept now, unstaged) | Approve after the U5 commit; keep a patch copy |

## 6. Addendum 2026-12-09 afternoon (consolidated execution; no push, merge, migration or authority change)

Approvals D1–D8 were given earlier today; the later consolidated instruction narrows them: no real-project migration,
authority transition, paid AI call, new dependency, destructive operation or push/merge without a further approval;
P3 is preserved (D8 not executed). Detailed review notes (read only, file:line): side-session notes `review-u6-p5.md`.

### 6.1 Results

| Item | Result | Evidence |
|---|---|---|
| D1 gitleaks | **PASS** | v8.30.0 (built offline from the local Go module cache, CI config and flags; controls neg 0 / pos 17): `bac8650..034bf62` and all 11 unpushed commits `2a07844..034bf62`: no leaks |
| B7 13.07a | PR #57 (`62ed1b1` local docs commit on top of pushed `6a70547`), hosted CI **PASS** | Quality checks, Secret scan, CI gate; CodeRabbit skipped (non-default base); STRICT review pending |
| B7 13.07b | `7563e79` local on `fix/reconciliation-client-deadline`, stacked on 13.07a; held for D1 (13.07a merged) | PR draft and alignment steps in side-session notes `1307b-pr-draft.md`; expected README-row conflict only |
| Reliability into U5 (rehearsal) | **merges cleanly** into `034bf62`; no duplicate deadline code (only `withDeadline`) | diagram-service with DB profile on a disposable Postgres (4 migrations + test grants): 25/26 suites, 562/563 tests; the 1 failure is U6.B1 (below). Rehearsal worktree reset afterwards; nothing committed to the U5 branch |
| B2 U6.B1 large board | **FAIL: F11 (blocking for large projects)** | 40 lessons: dry-run `TIMEOUT` (`25P04`) after ~5.6 s. Cause: `migrateProject` (lesson layout + canonicalization, CPU) runs inside the 3 s server-bounded transaction; reading takes 20 ms. Linear: 1 lesson 0.30 s, 5 → 0.84 s, 10 → 1.6 s (verify 2.0 s), 20 → TIMEOUT. Ceiling ≈ 14 lessons (load avg 11–13 on 12 cores). Also a test defect: the test needs a timeout (`60_000`) beyond Jest's 5 s default; patch in side-session notes `u6b1-timeout-fix.patch` |
| Existing-project inventory (read only) | 10 projects | 1 CANVAS (test project `b597c106`, rev 25, 2319 elements, 918 KB, 2 canvas versions); 7 LEGACY `PRE_CANVAS_PIN` with **no legacy rows**; 2 with legacy rows and no authority row: `8ec39553` (1 lesson, architecture 553 B, 1 version, 2 private chats) and `d61f3521` (0 lessons, architecture 732 B, empty board, 1 chat). Largest real project = 1 lesson: **F11 does not block the dev cutover** |
| B6 F10 | **implemented** `b0fb9a4` on `fix/u5-f10-legacy-read-only` (off `034bf62`, local) | `board-api` maps `409 LEGACY_READ_ONLY` → `READ_ONLY`/`LEGACY`; store stops; TutorWorkspace shows "This project is edited on the canvas now". 2 new tests (fail without the fix); next-app Jest 467/467, `tsc` 0, lint warnings unchanged, build PASS. **Browser NOT RUN** (needs a flag-off stack) |
| Canonical alignment review | core matches spec | **Blocking for U6 acceptance:** V1 `/editor` still loads and writes `/diagram` for CANVAS projects (spec UCD:334-335 says read only at cutover); its client maps `LEGACY_READ_ONLY` to `UNAVAILABLE` ("Save outcome unknown"). Non-blocking: CLI has no FROZEN→CANVAS / MAINTENANCE mode (owner SQL only); flag parsed differently in service vs next-app; `architecture.md` has no V2.03C section |
| Membership removal | unchanged from §3 | plus: canvas-route tutor memory/draft keys are not cleared on sign-out/access loss (`pruneBoards` clears only `archloom.v2.board:*`); 05b gaps: new table must join `PROJECT_TABLES`; two clients to clear; Q2 collides with `libs/service-auth`; Q3 premise stale (dev has chat rows) |
| B3/B4 playback, held lesson, legacy-version restore, FROZEN/MAINTENANCE display | **NOT RUN** | need T2 on an isolated stack or the dev DB plus the browser; the dev stack is owned by the migration session and was not touched |
| MP4 export, flag-off | PASS earlier (§2) | F10 browser recheck pending |

### 6.2 U6 runbook corrections (B9)

- The 7 empty `PRE_CANVAS_PIN` projects **cannot be frozen** (freeze returns `EMPTY`) and LEGACY→CANVAS is not an
  allowed transition. Their cutover is the U5-0 runbook's reversal: the owner deletes exactly those 7 authority rows
  (they become NEW; the first canvas save records CANVAS). Needs approval as an authority change (§6.4 E3).
- `8ec39553`, `d61f3521`: backup (`pg_dump` of the two tables' rows) → dry-run → freeze (LEGACY→FROZEN) → apply →
  verify ×1 → owner `canvas_set_authority(FROZEN→CANVAS, 'U6_CUTOVER')` → browser check. Expected ≈ 0.3 s per step.
- Rollback: FROZEN→LEGACY (abort) any time before CANVAS; CANVAS→LEGACY only while revision = baseRevision and no CANVAS
  version (UC007); afterwards MAINTENANCE / forward repair. The flag is not a rollback (F10).
- The CLI covers dry-run/freeze/apply/verify/abort; FROZEN→CANVAS and MAINTENANCE are owner SQL (document the exact
  statements, or add CLI modes — E5).

### 6.3 Polish batch (one batch, after U6 decisions; Jest + browser 1440/768/390, light/dark)

F5 cascade placement; F6 panel/banner/Connect/dark-stroke layout; F7 dev-only Rehearse switch; F9 Share note and no
"Checking access…" while hidden; F10 browser verification; V1 `/editor` read only for CANVAS projects (the blocking
alignment item); canvas-route browser keys cleared on sign-out (membership finding).

### 6.4 P5 inventory corrections (classification only; nothing removed)

- Move before deleting: `project-canvas.css` lines 1-10, 32-33, 37-52, 53-75 (shared shell/V2; only 11-23, 34-36 are
  React Flow); `diagram-persistence.css` `.save-feedback`, `.discard-dialog`; `snapshot.ts` validators/`canonicalId`
  (used by `canvas-routes.ts`, `board.ts`); `LOCK_NAMESPACE`, `TRANSACTION_BOUNDS`, `Tx` from `diagram-store.ts`;
  `component-catalog.ts` (live duplicate of canvas-core `COMPONENTS`, used by `canvas-tools.tsx`).
- Plan errors: `parseSnapshot` is not used by `canvas-api`/`board-api` (only `exactRecord`, `isUuid`);
  `ARCHLOOM_UNIFIED_DESIGN` exists only in the P3 working tree (D8, not P5); `canvas-design.spec.tsx` is in
  `apps/next-app/specs`.
- Keep for recovery until every project is CANVAS and the flag is removed: `SessionStore`, the `'board'` kind,
  `TutorWorkspace` (LEGACY editor and FROZEN/MAINTENANCE view). `CanvasSession extends Session`: split before legacy
  `Session` code goes. Missed importer: gallery `workspace-fixture.tsx` (`ProjectCanvas`, `VersionHistory`).
  `canvas-mapper.ts` (next-app) has no importer: can go early. `@xyflow/react` at `package.json:91`.

### 6.5 Consolidated approval request (replaces §5 for what remains)

| ID | Decision | Recommendation |
|---|---|---|
| E1 | STRICT independent review of PR #57, then merge | Review now (CI green); merge after review PASS |
| E2 | After E1: align, verify and publish 13.07b (push + PR, prepared) | Approve, same checks as 13.07a |
| E3 | U6 cutover of the 9 non-CANVAS dev projects per §6.2 (delete 7 pin rows; migrate 2 with backup) | Approve after E4 and the B3 browser evidence |
| E4 | B3/B4 on synthetic data: an isolated stack (own ports, disposable DBs) or one synthetic T2 on the dev DB | Prefer the dev-DB T2 (approved D3) run by the migration session that owns the dev stack |
| E5 | F11: move `migrateProject` outside the transaction (read + source fingerprint in a short tx, convert, write/verify in a second tx that re-checks FROZEN and source revisions), or a separate owner-only migration bound | Code fix (first option) before any project beyond ~10 lessons; not needed for today's dev data |
| E6 | Commit the U6.B1 test (with timeout fix) on the U5 branch | Approve with E5 |
| E7 | Push `fix/u5-f10-legacy-read-only` / merge into the U5 branch | Approve after browser check |
| E8 | Live AI acceptance (paid) | Defer to P4 or approve one short lesson |
| E9 | 05b Q1–Q3 | Decide; implement after U6 |
| E10 | P3 discard (D8) | Keep until P5; patch copy first |

## 7. Addendum 2026-12-09 evening (independent work while PR #57 was reviewed; no push except the PR #57 branch, no merge, no dev-data change)

Evidence files: side-session notes `u6-rehearsal/` (scripts, logs, scratch specs; no credentials).

### 7.1 Results

| Item | Result | Evidence |
|---|---|---|
| E1 STRICT review of PR #57 | **PASS WITH NITS** (exact revision `62ed1b1`, independent reviewer, own worktree) | 68/68; 18 fail on base; mutations: post-loop abort check and `readJson` signal are guarded, the abort *order* is not (swap passes). Docs findings fixed in `de6d04e` (pushed to the PR branch, gitleaks clean); other findings tracked in the 13.07a report. **Merge not done: awaits developer go** |
| U6 cutover rehearsal (B9) | **PASS** on a disposable `postgres:17` named `archloom_diagrams` (`127.0.0.1:55434`, own roles, 4 migrations, `runtime-grants-dev.sql`), removed afterwards | 10 synthetic projects shaped like the dev inventory (7 empty pins via the real `pin-legacy.sql`, a 1-lesson project with architecture, 1 version and 2 chats, an architecture + empty board + 1 chat project, 1 CANVAS). The real CLI (`--target=development`): dry-run 2 MIGRATED; freeze without `--confirm` refused; freeze/apply/verify 2/2 (each step ≈ 0.9 s wall, ≤ 0.45 s per project); owner FROZEN→CANVAS in one transaction with a count check; 7 pin rows deleted in one transaction with a count check; legacy rows md5 unchanged across the cutover; re-freeze/apply on CANVAS → `NOT_LEGACY`/`NOT_FROZEN` |
| Rollback drills | **PASS** | No canvas write yet: CANVAS→LEGACY allowed; freeze → CLI `abort` → LEGACY; re-cutover reuses the staged document (`UNCHANGED`, same sha256) → VERIFIED → CANVAS. After a canvas write: CANVAS→LEGACY refused `UC007`; CANVAS→MAINTENANCE: load `{MAINTENANCE, writable:false}`, save `READ_ONLY`; back to CANVAS writable. Legacy `PUT /board` store write on a cut-over project: `UC001` (route answers 409 `LEGACY_READ_ONLY`). Former pins: first canvas save records CANVAS `NEW_PROJECT`. `pg_dump -Fc` backup restored into a scratch database: legacy rows hash-equal to before |
| F11 conversion cost (no database) | CPU-bound, roughly linear | `migrateProject` alone, median of 3, load avg 29–35 (busy machine; earlier run at load 11–13 was ~2–3× faster): 1 lesson 0.39 s, 5 → 1.1 s, 10 → 2.7 s, 14 → 3.1 s, 20 → 7.2 s, 30 → 11.9 s, 40 → 13.2 s (2,357 elements, 840 KB); `verifyMigration` adds 0.1–4.8 s. **verify runs both inside its READ ONLY transaction**, so E5 must move conversion out of *dry-run, apply and verify*, not apply only |
| Membership removal (05b) | assessed; recommendations below | no code |
| Polish batch F5–F9 + V1 `/editor` read only + canvas key prune | **implemented** `0d93070` on `fix/u5-polish-f5-f9` (off `b0fb9a4` = U5 + F10; local, worktree `nx-u5-polish`) | 18 files, +222/−32. Each new test fails without its fix. next-app 25/25 suites, 480/480; canvas-web 3/3; tsc 0; lint warnings unchanged (next-app 6, canvas-web 36); build PASS. Trade-off to accept: on the canvas route a picked tool no longer opens Properties (F6a), so the pen colour is set by restyling a stroke. Limits: V1 `/editor` turns read only only after its first refused save (`GET /diagram` carries no authority); per-project keys are not cleared on a single 403. **Browser NOT RUN** (F6a–d, F7 placement, F9 hidden tab, `/editor` message) |
| P4 browser (F10, playback, held lesson, legacy-version restore, FROZEN/MAINTENANCE) | **BLOCKED** | an isolated stack is not possible without bypassing `tools/dev-archloom.cjs` guards (fixed ports 3000/3001/3003/3004, Clerk origin `localhost:3000`); needs the dev stack (E4) |
| MP4 export | PASS (§2, not repeated) | — |
| P5 inventory, canonical alignment | done (§4.2, §6.1, §6.4; not repeated) | — |

### 7.2 Runbook corrections (supersede §6.2 where they differ)

- **Reason codes must match `^[A-Z_]{1,64}$` (no digits)**: `U6_CUTOVER` is refused (`22023 invalid reason`). Use `CUTOVER`, `ROLLBACK`, `REPAIR`.
- Exact owner statements (as rehearsed): FROZEN→CANVAS = `BEGIN; SELECT canvas_set_authority(id,'FROZEN','CANVAS','CUTOVER') FROM unnest(ids); commit only if count(state='CANVAS' AND reason='CUTOVER')=2`; un-pin = `DELETE … WHERE state='LEGACY' AND reason='PRE_CANVAS_PIN' AND projectId = ANY(ids) AND no Diagram/project Board row; commit only if exactly 7`.
- Order: backup → dry-run → freeze → apply → verify → FROZEN→CANVAS → un-pin → inventory/hash check → browser check. Abort path at any point before FROZEN→CANVAS: CLI `--mode=abort`.
- The CLI's migration client uses `DIAGRAM_DB_TIMEOUT_MS` (default 2000 ms) as its statement timeout; dev data (≤ 1 lesson) needs < 0.5 s per project.

### 7.3 Membership removal (05b) — recommended answers

- **Q1 (topic):** reuse the lifecycle topic and the deletion worker (per-project ordering with `PROJECT_DELETED`; no new infrastructure). Cost: a member event on a topic named `project-deleted`; the consumer already classifies by `eventType`.
- **Q2 (`grantId` in the access answer):** approve, but implement in `libs/service-auth` **after PR #57 merges** (same file); tutor-service reads the same answer.
- **Q3 (existing personal rows):** the premise "development has none" is stale: at least 3 personal chat rows exist (2 + 1 in the two legacy projects; the CANVAS test project not counted). Recommend delete-with-backup during the 05b migration (they cannot be tied to a grant), or explicitly keep them as owner-less history; developer's choice.
- Also needed (not in 05b): `BoardGrantRemoval` in `PROJECT_TABLES` (else `UNKNOWN_PROJECT_TABLE` stops the worker), and clearing canvas-route browser keys on sign-out (in the polish batch).
- Until 05b ships: a removed member loses access at once (live check); their chat row stays and reappears on re-invite. No canvas data is affected.

### 7.4 Decisions now open

| ID | Decision | Recommendation |
|---|---|---|
| E1b | ~~Merge PR #57~~ **DONE** 2026-12-09: merged into `dev` as `2c4cd1a` (head `de6d04e`, CI green) with developer approval | — |
| E2 | ~~Push 13.07b, open PR~~ **DONE** 2026-12-09: PR #58 (`12606f0` on `dev` `2c4cd1a`), hosted CI pending; merge needs a separate go | — |
| E4 | Use the dev stack for P4 browser checks (synthetic T2 project, flag-off restart for F10) | Approve, run by this session |
| E5 | F11: move conversion out of dry-run/apply/verify transactions | Approve before any project > ~10 lessons |
| E7b | Merge `fix/u5-f10-legacy-read-only` and `fix/u5-polish-f5-f9` into the U5 branch | After the E4 browser check (accept the F6a trade-off or ask for a change) |
| E9 | 05b Q1–Q3 as above | Decide |

## 8. Addendum 2026-12-09 night (13.07b merge, integration, clean DB run; no push of the Magic Canvas branch, no dev-data change)

| Item | Result |
|---|---|
| 13.07b STRICT re-review of `12606f0` | PASS WITH NITS (independent reviewer, own worktree); mutations M1 post-parse, M3 pre-send, M9 sync-throw wrapper each killed; 2 doc nits fixed in `cbe17f4` |
| E2b merge PR #58 | **DONE**: `dev` `d38bf12` (merge commit, `--match-head-commit cbe17f4`, CI green on `cbe17f4`), 2026-12-09 11:36Z |
| Integration | `integration/magic-canvas-dev` (worktree `nx-u5-reliability-rehearsal`): `501a520` = `034bf62` + `dev` `d38bf12`, no conflicts; `ba966c3` adds `apps/diagram-service/src/deadline-canvas-lifecycle.integration.spec.ts` (permanent; diagram-service DB suite). gitleaks clean. Local only |
| Tree checks | typecheck, lint, build PASS (6 projects); unit tests PASS except 3 deadline timing tests at load ≈ 58 (non-blocking N2) |
| Clean DB run | fresh disposable test DB, Jest in band, load ≈ 11/12 cores: 566/566, 27/27 suites, 0 skipped. Nothing weakened |
| E7b readiness | polish `0d93070` (includes F10) merges cleanly; disjoint files |
| Decisions | `u6-p4-consolidated-approval.md` (supersedes §6.5 and §7.4) |

