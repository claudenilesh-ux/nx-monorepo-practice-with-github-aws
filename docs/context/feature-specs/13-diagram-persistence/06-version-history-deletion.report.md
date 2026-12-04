# Implementation report — Version History & Deletion

- Feature ID / execution unit: 13.06
- Spec path: `docs/context/feature-specs/13-diagram-persistence/06-version-history-deletion.spec.md`
- Approved spec commit SHA: `2cffd3beffef9d4f96dbce2553c49172a5e68d13`
- Integration branch and base SHA: `dev` @ `60c1333025006a554434f8ddfd62182a337b668b`
- Feature branch / PR: `feature/diagram-version-history-deletion` / draft PR #41 to `dev`
- Reviewed revisions: `5c1c2292777f2d033774cbcb5af3fd833038d458` (initial, CI run 47313358165 success, Codex: 3 findings); `c0310ce724e5ea6fc4fed248002dd24fc18187a2` (round 1, CI run 47320248909 success, Codex: 2 findings); `530850d57a0cf23910a4b7d59f374d80fdb2eb7c` (round 2, CI run 47322246102 success, Codex: 0 findings); correction round 3 head and its CI/Codex results recorded in PR #41
- Implementation status: IMPLEMENTED, locally verified, correction round 3 of 3 applied (final) (see Review and correction accounting)
- Acceptance: **ACCEPTED (scoped local functional and visual, including V8)** — developer, 2026-12-04. See closure below.

## TASK ANALYSIS (task-policy.mjs analyze, before the first edit)

Complexity HIGH, engineering risk HIGH, selected pipeline **STRICT** (risk HIGH; migrations in two service databases, cross-service deletion over Kafka, authorization on new endpoints, concurrent mutation vs deletion, frontend persistence lifecycle). Codex REQUIRED, correction ENABLED, affected Nx projects `diagram-service`, `express-api`, `diagram-access`, `next-app`.

## Migration, grant and target plan (documented before execution)

Executed only against the isolated loopback test databases with the administrator role `archloom_local`; never `archloom` / `archloom_diagrams` (development) or any cloud target. No reset, volume removal or existing-row change.

| Database | Migration | Objects |
|---|---|---|
| `archloom_diagrams_test` | `20261204100000_version_history_deletion` | `DiagramVersion` (PK `id`; unique `(projectId, versionNumber)`, `(projectId, operationId)`; RESTRICT FK to `Diagram`; name/schema/actor/hash/snapshot checks; UPDATE refused by trigger `DiagramVersion_immutable`), `DiagramDeletionTombstone` (PK `projectId`; unique `eventId`; provenance/source checks; UPDATE and DELETE refused by trigger), `DiagramDeletionQuarantine` (PK `id`; unique `(topic, partition, offset)`; reason/hash checks) |
| `archloom_test` | `20261204100000_project_lifecycle_outbox` | `ProjectLifecycleOutbox` (PK `eventId`; unique `projectId`; due and lease indexes; payload/identity checks; identity, payload, environment, occurredAt immutable and no DELETE by trigger; no FK to `Project`) |

Roles and grants (`apps/diagram-service/prisma/runtime-grants-test.sql`, refuses any database but `archloom_diagrams_test`):

| Role | Grants |
|---|---|
| `archloom_diagrams_test` (API, existing) | unchanged 13.03 grants, plus `SELECT, INSERT` on `DiagramVersion`, `SELECT` on `DiagramDeletionTombstone`. No DELETE on diagrams or versions, no tombstone writes. |
| `archloom_diagrams_cleanup_test` (new, B6) | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`; `CONNECT` on `archloom_diagrams_test` only, `USAGE` on `public`; `SELECT, DELETE` on `Diagram`, `DiagramSaveOperation`, `DiagramVersion`; `SELECT, INSERT` on `DiagramDeletionTombstone`, `DiagramDeletionQuarantine`. No UPDATE, TRUNCATE, DDL or access to other databases. |
| `archloom_project_test` (existing) | `apps/express-api/prisma/lifecycle-grants-test.sql` (refuses any database but `archloom_test`): `SELECT, INSERT, UPDATE` on `ProjectLifecycleOutbox`; no DELETE/TRUNCATE. Catalog check after migration: exactly `INSERT,SELECT,UPDATE`; owner `archloom_local`. Development `archloom` has no lifecycle migration (0 rows). |

Password for the new role generated privately, stored only in the ignored worktree env file (mode 600), never printed.

## Objective and actual result

Manual immutable checkpoints (max 50), metadata list, read-only historical preview and safe restore; owner deletion captured in a transactional Project outbox, published to Kafka and applied by an idempotent Diagram-owned worker under the shared advisory lock with a permanent tombstone; historical orphan dry-run with a Project-owned existence proof. Ordinary persistence stays disabled: every path runs only in the isolated test profile.

## Files created, modified or deleted

- Diagram Service: `prisma/schema.prisma`, migration `20261204100000_version_history_deletion`, `prisma/runtime-grants-test.sql`; `src/snapshot.ts` (version/restore validation), `diagram-store.ts` (create/list/get/restore, tombstone checks, `LOCK_NAMESPACE` lock for every mutation), `diagram-routes.ts`, `guards.ts`, `target.ts` (cleanup role target), new `deletion-record.ts`, `deletion-store.ts`, `deletion-worker.ts`, `reconciliation.ts`, `reconciliation-dry-run.ts`; `access-client.ts` (exports `readJson`); `project.json` (`deletion-worker`, `reconciliation-dry-run`). Tests: `diagram-routes.spec.ts`, `diagram-store.integration.spec.ts`, new `deletion.spec.ts`, `version-history.integration.spec.ts`, `reconciliation.spec.ts`.
- Project Service: `prisma/schema.prisma`, migration `20261204100000_project_lifecycle_outbox`, new `prisma/lifecycle-grants-test.sql`; `projects.service.ts` (capture in the delete transaction, isolated profile only), `outbox-publisher.ts` (generic reliable sender), new `lifecycle-publisher.ts`, `webpack.lifecycle.config.js`; `diagram-access.ts` (`POST /internal/v1/diagram-access/exists`); `project.json` (`lifecycle-build`, `lifecycle-publisher`). Tests: `projects.service.spec.ts`, `diagram-access.spec.ts`, `diagram-access.integration.spec.ts`, new `lifecycle.integration.spec.ts`, `lifecycle-publisher.spec.ts`.
- Shared: `libs/diagram-access/src/project-lifecycle.ts` (PROJECT_DELETED v1 contract), `index.ts` (existence scope, token and request).
- Frontend: `diagram-api.ts` (version endpoints and exact parsing), `use-diagram.ts` (history state inside the one persistence controller), `editor.tsx`, new `version-history.tsx`, `version-history.css`. Tests: `diagram-api.spec.ts`, new `version-history.spec.tsx`, `editor-history.spec.tsx`.
- Docs: this report, `06-evidence/` (Kafka/DB, browser, screenshots), `overview.md`, `progress-tracker.md`.

## Definition of Done

| ID | Verification | Evidence | Status |
|---|---|---|---|
| D1 | Unit + runtime | Ordinary editor makes no Diagram request and shows no History (`editor-history.spec`, `editor-persistence.spec`); worker, publisher, dry-run and persistence refuse non-isolated targets | PASS |
| D2 | Catalog + DB tests | Grants above; API role cannot DELETE or write markers, cleanup role cannot UPDATE (`version-history.integration` D2) | PASS |
| D3 | DB test + browser | Creation copies the stored snapshot, revision unchanged; browser V3 from revision 3 | PASS |
| D4 | DB test | Replay returns original metadata, also after the cap; mismatched reuse refused | PASS |
| D5 | DB test | Two real instances creating concurrently never exceed 50; numbers unique | PASS |
| D6 | DB + route + client tests | Project/version scoping; exact metadata contract; newest first | PASS |
| D7 | Route tests + genuine Clerk | Owner create/restore in browser; Editor (synthetic EDITOR grant) list, create V2 and restore V1 in the browser (server revision 3, EC2 only), project DELETE refused 404 with no outbox row; Viewer list/preview 200, create/restore 403, unknown version 404; Outsider (same Clerk account before the grant) 404 `PROJECT_NOT_FOUND` on diagram, list, version (random and real V1 ID), create and restore, no content in responses, UI-09 denial page | PASS |
| D8 | DB test + browser | Restore increments revision once, writes snapshot and receipt; history kept (browser: 2 versions after restore) | PASS |
| D9 | DB + controller tests | Exact replay; expired receipt not replayed; unknown outcome keeps the same operation; mismatch and real conflict | PASS |
| D10 | Controller + editor tests + browser | Preview never enters the draft, no autosave, canvas has no graph callback | PASS |
| D11 | Controller tests | Dirty, pre-first-save, Viewer, unknown and pending states refuse mutation; confirmation pauses autosave | PASS |
| D12 | Project DB tests | Event and deletion commit together; failed insert rolls back; owner only; ordinary path unchanged | PASS |
| D13 | DB tests + real Kafka | Outage 47 s, recovery on attempt 5; expired leases; stable identity (`kafka-e2e.md` B) | PASS |
| D14 | Real Kafka | Duplicate/replay, DB failure keeps offset, rebalance after SIGKILL, retention gap fails closed (`kafka-e2e.md` C–G) | PASS |
| D15 | DB tests | One transaction removes diagram, versions, receipts; injected failure commits nothing | PASS |
| D16 | DB tests | First save, save, create and restore against deletion in both lock orders; burst of saves; no resurrection | PASS |
| D17 | DB test | Project without diagram still gets a marker | PASS |
| D18 | DB tests + real Kafka | Malformed, wrong key, unknown field, identity conflict and rewritten coordinate quarantined or stopped | PASS |
| D19 | Route, client, DB tests + runtime | `/exists` own token scope; client fails closed; dry-run of 426 existing isolated diagrams: 426 missing with the service up, 426 uncertain with it down, nothing changed; reconciliation cleanup only on new synthetic fixtures (RECONCILIATION marker, no resurrection) | PASS (existing-data cleanup NOT RUN: needs separate authorization) |
| D20 | Controller tests + browser | Scope change aborts list/preview/restore and drops late answers; access failure clears history; round 3: stale `loadHistory`/`openPreview` callbacks and late list completions of an earlier scope cannot admit, complete or cancel anything in a later scope, A→B and A→B→A (6 regressions). Browser A→B and A→B→A with the earlier list answer held 4 s: one list request per visit, the active scope's list kept | PASS |
| D21 | Full suites | next-app 288/288 after round 3; earlier: next-app 281/281 (13.05 suites unchanged and passing); Diagram 410/410 with DB; Project 191 passed, 21 skipped (Redis/OOM-gated suites) | PASS |
| D22 | Pipeline | Local STRICT checks above; hosted CI and exact-revision Codex review recorded in the PR | Recorded in PR |

Visual (approved V1 exception): V1 existing contracts reused, no new mock artwork (DEFERRED by exception); V2 captures at 1440×900, 768×1024, 390×844 (`06-evidence/browser-runtime.md`) PASS; V3 list/preview, empty, loading, load error with retry (real Diagram Service outage) and limit reached (50 of 50, also at 768 and 390) PASS in browser; V4 create/restore confirmations and success, create conflict (409), unknown create with exact retry (no duplicate), unknown restore with failed then successful reconciliation PASS in browser; V5 Viewer and deletion denial PASS; V6 accessible names, icon-only label at 390, reachable zoom, keyboard open, focus containment and focus return after Escape PASS in browser after the fixes in the evidence file; V7 functional layout deviations documented there; **V8 developer acceptance APPROVED (2026-12-04)**.

## Verification

- Frontend: `npx jest` (next-app) 288/288 after correction round 3 (282 + 6 new D20 regressions; all 13.05 suites included and passing); `tsc --noEmit`, ESLint clean. Backend unchanged in round 3, its earlier results stand.
- Diagram Service: 411/411 after correction round 1 with `RUN_DATABASE_TESTS=1` and the cleanup role; lint (generated client excluded) and typecheck clean.
- Project Service: 192 passed with the isolated DB profile after correction round 2 (21 skipped: Redis/OOM-gated, unrelated); lint clean except one pre-existing warning (`projects.routes.ts` `_next`).
- `diagram-access`, `notification-service`, `notification-events`: lint/typecheck/test PASS.
- Real Kafka and DB: `06-evidence/kafka-e2e.md`. Browser: `06-evidence/browser-runtime.md`.

## Architecture, security and deviations

- Every Diagram mutation and the cleanup take the same transaction-scoped advisory lock and check the marker first; no session locks.
- The existence endpoint answers only for a 60 s token of its own scope bound to that project; resolve tokens cannot reach it and vice versa. It reveals existence to the authenticated Diagram Service only.
- Deviation: History is non-modal at all sizes (no backdrop) so the canvas and zoom stay usable; at tablet and mobile the canvas shrinks beside/above the panel.
- Viewer and Editor browser fixtures inserted directly in the isolated Project test DB (grant API needs Redis, disabled in the test profile).

## Review and correction accounting

Workflow exception (developer-directed, 2026-12-04): the automated review loop stopped BLOCKED `OUT_OF_SCOPE_DIFF` on its first invocation. Root cause: the PR diff against `dev` (`60c1333`) also contains the approved, unchanged specification commit `2cffd3b`, whose file is on the task's protected list; the local scope check had used `2cffd3b` as its base. The monitor was cancelled and confirmed (no scheduled task left; `loop-cancelled` recorded); the BLOCKED state was preserved, not reset. The developer approved continuing PR #41 through the same STRICT review manually (Option 2): exact-revision native Codex, validation against the specification, at most three correction rounds, fresh CI and Codex after each. The developer confirmed Codex additional paid usage and automatic top-up disabled before the request. Implementation diff against the approved spec: 58 files, all in scope (`task-policy.mjs check` exit 0); full PR diff 59 files, the 59th being the preapproved specification itself, byte-for-byte unchanged.

Round 1 (Codex review of `5c1c229`, 3 findings, all confirmed and in scope):

| Finding | Class | Root cause | Correction | Regression evidence |
|---|---|---|---|---|
| P2 `use-diagram.ts`: unknown restore, Reload latest cleared the operation before the GET succeeded | Confirmed defect (R6) | `abandonHistoryOperation` dropped the unresolved operation first; a failed load left status idle and editing enabled | `reconcileRestore` keeps the operation, warning and exact retry until an authorized load succeeds | Controller test (fails before the fix); browser: failed reload keeps the card and editing blocked, successful reload clears it (`desktop-1440-restore-unknown-reload-failed.png`) |
| P2 `diagram-store.ts`: checkpoint copied an unvalidated stored source | Confirmed defect (R2) | Validation existed on preview and restore but not on creation | Locked source read and validated (schema and graph) before the insert; corrupt source fails closed and takes no slot | DB integration test (fails before the fix) |
| P1 report: D7 PASS without Editor and Outsider runtime evidence | Confirmed evidence gap (D7) | Only Owner and Viewer had genuine Clerk runs | Genuine Clerk Editor and Outsider runs added; D7 row rewritten | `06-evidence/browser-runtime.md` |

Found during the same browser run (in scope, V6): the History confirmation did not return focus to its opener after Escape or Cancel (focus fell to the page body). Fixed by remembering the opener and refocusing it after the dialog unmounts (canvas fallback); regression test fails before the fix; verified in browser.

Round 2 (Codex review of `c0310ce`, 2 findings, both confirmed and in scope):

| Finding | Class | Root cause | Correction | Regression evidence |
|---|---|---|---|---|
| P2 `use-diagram.ts`: acknowledged restore whose reload failed (`stale`) left the canvas editable | Confirmed defect (R6) | `editable` did not exclude `stale`; saving was blocked but edits were possible and the card's Reload latest would replace them without a discard confirmation | `editable` excludes `stale` until Reload latest succeeds | Controller test (fails before the fix); browser: card shown with Components/Connect hidden, then reload restores V2 and editing (`desktop-1440-restored-reload-failed.png`) |
| P2 `lifecycle-publisher.ts`: lease expiry compared with a time captured before the send | Confirmed defect (R8 "matching unexpired claim") | Prisma `where` built once with `new Date()` before `await send()` | Both claim-bound updates are SQL with `"leaseExpiresAt" > now()` evaluated by the database at the update | DB integration test where the lease runs out during publication (fails with the old check); real Kafka UI deletion: outbox PUBLISHED attempt 1, worker DELETED 1 diagram, 50 versions, 6 receipts, tombstone 1 |

The accepted 12B notification publisher (`apps/express-api/src/outbox-publisher.ts`) uses the same pre-send timestamp pattern; it predates 13.06, is outside this task's corrections and was not changed (recorded for a separate decision).

Round 3 (final independent review of `530850d`, 2 source-level findings, both confirmed and in scope):

| Finding | Class | Root cause | Correction | Regression evidence |
|---|---|---|---|---|
| G1 `use-diagram.ts` `loadHistory`: history state changed before the originating lifecycle was checked; the dropped-answer reset could clear a later scope's `loading` | Confirmed defect at the controller boundary (D20 stale callbacks; the hook's own rule that handlers of a lifecycle never act on a later one) | Unlike every sibling history handler, no `generation === lifecycle` check at admission or in the null-result branch | Lifecycle check before admission and before the reset | 4 controller tests, A→B and A→B→A: a late list answer of the earlier scope leaves the active request alone; a stale call neither starts nor cancels it (all fail before the fix: active list reset to idle, the active scope's own request suppressed) |
| G2 `use-diagram.ts` `openPreview`: no lifecycle check before setting preview and epoch | Confirmed defect at the controller boundary (D20, R6 "scope change invalidates callbacks") | `settledNow()` checks the current scope, not the callback's origin | Lifecycle check before admission; completion already dropped by `read` | 2 controller tests, A→B and A→B→A: the live workspace stays editable, no preview, epoch and draft unchanged, no request (both fail before the fix: stuck read-only "loading" preview with no request) |

Runtime reachability (measured, disclosed): the shipped `DiagramApi.request` races every call against its abort signal, so an aborted list settles at the scope change, before a later scope can start its own; and every scope change re-renders before input can reach an earlier handler. A pre-fix production build therefore behaved the same as the fixed one in the browser (A→B→A with the earlier answer held 4 s: one request per visit, no reset). The defects were reachable only by a client that settles after abort or by a retained callback; the correction is the same lifecycle guard every adjacent handler already has. Adjacent callbacks reviewed for the same root cause (`closePreview`, `retryHistory`, `reconcileHistory`, `reconcileRestore`, `dismissOutcome`, `admitHistory`, `read`, `sendHistory` completions): all already validated; no other change. Committed authorization checks and the read-only preview are unchanged.

## Remaining issues

- Non-blocking observations (not changed, recorded for acceptance): after "Reload latest" from a create conflict, an open History list keeps its previous count until reopened (server owns numbering and cap); the panel hint "Save your changes before creating a version." also shows during a conflict, next to the explicit conflict card; crossing the 768 px sidebar breakpoint by resizing closes an open History panel through the existing sidebar toggle handler (same behaviour as the AI panel).
- Cleanup of the 426 retained synthetic diagrams (and earlier receipts) needs separate developer authorization; dry-run only so far.
- Ordinary activation still gated (13.04 Browser Back/Forward draft loss) and out of scope.

## Documentation and handoff

Developer accepted scoped local functional and visual acceptance including V8 and documented limitations on 2026-12-04. Final approved head `c752002e77d2748a7109c4892dfed5bca404b56e`; hosted [Archloom CI run 47328903618](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/actions/runs/47328903618) succeeded (Secret scan, Quality checks, gate); [native Codex review](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/pull/41#issuecomment-7410706262) completed with zero findings and zero unresolved findings at that head. PR #41 merged into `dev` at `1af95692f08a173f06724fa7e080bf46e7925aeb` on 2026-12-04. Three manual STRICT correction rounds used; automated loop remained BLOCKED and cancelled. Local test results are agent-reported, not independently rerun. Ordinary persistence remains disabled; Browser Back/Forward draft loss must be resolved in 13.07 (Option A approved). Existing-data cleanup and normal-development migrations/activation require separate authorization.

Next: 13.07 integrated acceptance and navigation correction; implementation not started.
