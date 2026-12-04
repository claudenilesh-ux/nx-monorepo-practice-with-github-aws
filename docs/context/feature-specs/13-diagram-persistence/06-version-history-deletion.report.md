# Implementation report — Version History & Deletion

- Feature ID / execution unit: 13.06
- Spec path: `docs/context/feature-specs/13-diagram-persistence/06-version-history-deletion.spec.md`
- Approved spec commit SHA: `2cffd3beffef9d4f96dbce2553c49172a5e68d13`
- Integration branch and base SHA: `dev` @ `60c1333025006a554434f8ddfd62182a337b668b`
- Feature branch / PR: `feature/diagram-version-history-deletion` / (draft PR, recorded on publication)
- Tested implementation SHA: recorded in the PR
- Implementation status: IMPLEMENTED, locally verified; hosted CI and Codex review recorded in the PR
- Acceptance: PENDING (developer functional and visual acceptance, V8)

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
| D7 | Route tests + genuine Clerk | Owner create/restore in browser; Viewer list/preview 200, create/restore 403, unknown version 404; outsider 404 in route and access tests | PASS (Editor and Outsider not exercised in the browser; covered by Project access tests) |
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
| D20 | Controller tests | Scope change aborts list/preview/restore and drops late answers; access failure clears history | PASS (automated only) |
| D21 | Full suites | next-app 281/281 (13.05 suites unchanged and passing); Diagram 410/410 with DB; Project 191 passed, 21 skipped (Redis/OOM-gated suites) | PASS |
| D22 | Pipeline | Local STRICT checks above; hosted CI and exact-revision Codex review recorded in the PR | Recorded in PR |

Visual (approved V1 exception): V1 existing contracts reused, no new mock artwork (DEFERRED by exception); V2 captures at 1440×900, 768×1024, 390×844 (`06-evidence/browser-runtime.md`) PASS; V3 list/preview PASS in browser, empty/loading/load-error/limit by automated tests only; V4 create/restore confirmations and success PASS in browser, unknown/retry/reconciliation by automated tests only; V5 Viewer and deletion denial PASS; V6 accessible names, icon-only label at 390, reachable zoom PASS after the fix in the evidence file; V7 functional layout deviations documented there; **V8 developer acceptance PENDING**.

## Verification

- Frontend: `npx jest` (next-app) 281/281; `tsc --noEmit`, ESLint clean.
- Diagram Service: 410/410 with `RUN_DATABASE_TESTS=1` and the cleanup role; lint (generated client excluded) and typecheck clean.
- Project Service: 191 passed with the isolated DB profile; lint clean except one pre-existing warning (`projects.routes.ts` `_next`).
- `diagram-access`, `notification-service`, `notification-events`: lint/typecheck/test PASS.
- Real Kafka and DB: `06-evidence/kafka-e2e.md`. Browser: `06-evidence/browser-runtime.md`.

## Architecture, security and deviations

- Every Diagram mutation and the cleanup take the same transaction-scoped advisory lock and check the marker first; no session locks.
- The existence endpoint answers only for a 60 s token of its own scope bound to that project; resolve tokens cannot reach it and vice versa. It reveals existence to the authenticated Diagram Service only.
- Deviation: History is non-modal at all sizes (no backdrop) so the canvas and zoom stay usable; at tablet and mobile the canvas shrinks beside/above the panel.
- Viewer browser fixture inserted directly in the isolated Project test DB (grant API needs Redis, disabled in the test profile).

## Remaining issues

- V8 developer visual and functional acceptance.
- Cleanup of the 426 retained synthetic diagrams (and earlier receipts) needs separate developer authorization; dry-run only so far.
- Ordinary activation still gated (13.04 Browser Back/Forward draft loss) and out of scope.

## Documentation and handoff

Next: developer review of the draft PR evidence and V8 acceptance; 13.07 not started.
