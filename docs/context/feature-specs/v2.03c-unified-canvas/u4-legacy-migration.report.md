# V2.03C-U4: Legacy to canvas migration — acceptance report

Spec: `u4-legacy-migration.spec.md` (U4-Q1 to Q7 approved 2026-12-09; implementation authorized 2026-12-09).
Report date: 2026-12-09. Uncommitted (no commit, push or merge approved).

## Acceptance level

| Level | Status | Meaning |
|---|---|---|
| Local implementation | COMPLETE | Conversion in canvas-core, store side and CLI in the Diagram Service |
| Local functional acceptance (test database) | ACCEPTED 2026-12-09 (U4 accepted for local completion) | `archloom_diagrams_test`, synthetic projects only (approved 2026-12-09: "Yes, test DB only") |
| Rehearsal on a copy of development data (U4.8) | ACCEPTED 2026-12-09 | Approved and run 2026-12-09 on `archloom_diagrams_rehearsal_20261209`; `u4-8-migration-rehearsal.report.md` |
| Development database apply | NOT RUN, out of U4 scope | Separate approval after U4.8 |
| Cutover (`FROZEN → CANVAS`) | OUT OF SCOPE | U6 |

## What was built

| File | Change |
|---|---|
| `libs/canvas-core/src/lib/compile.ts` | `migrateLesson`: the U1 builder with legacy ids `<key>p<page>-<n>`; `compileLesson` and it share one `assemble` (no second builder) |
| `libs/canvas-core/src/lib/migrate.ts` (new) | `migrateProject` (§3), `verifyMigration` (V1-V4), V5 by a second conversion, `fromSnapshot`, `MIGRATION_LOOK` (U4-Q2), `overlapOffset` (§3.5) |
| `libs/canvas-core/src/lib/check-migrate.spec.ts` (new) | U4.1-U4.3 fixtures, faults, purity, tamper detection |
| `libs/canvas-core/src/index.ts` | exports `migrate` |
| `apps/diagram-service/src/canvas-migration.ts` (new) | modes dry-run, freeze, apply, verify, abort; one project per guarded transaction under `lockProject` |
| `apps/diagram-service/src/canvas-migrate.ts` (new), `project.json` | CLI and Nx target `canvas-migrate` |
| `apps/diagram-service/src/canvas-migrate.spec.ts` (new) | CLI option rules and summary (no database) |
| `apps/diagram-service/src/canvas-migration.integration.spec.ts` (new) | U4.3-U4.7 on the test database, independent connections |

Not touched: migration SQL, grants, legacy stores and routes, chat, tutor-service, access-client, the 17 uncommitted P3 files.

### Decisions taken during implementation (disclosed)

1. **`fromSnapshot` not moved out of next-app.** `apps/next-app/src/app/editor/canvas-mapper.ts` is one of the uncommitted
   P3 files, which must stay untouched. canvas-core now has its own `fromSnapshot` (same rules: exact keys, then
   `graphErrors`); next-app keeps its copy until P3 lands, then re-exports canvas-core's (§11 follow-up).
2. **`MIGRATION_LOOK` lives in `migrate.ts`, not `catalog.ts`.** `elements.ts` imports values from `catalog.ts`; importing
   `DEFAULT` back would make the two modules load each other (the reason `catalog.ts` imports only types).
3. **Statuses beyond §7:** `FAILED` (role refusal `OWNER_ROLE`/`NOT_OWNER`, or a database error with its SQLSTATE),
   freeze/abort results `FROZEN`, `LEGACY`, `NOT_LEGACY`, and verify results `VERIFIED`, `NOT_MIGRATED`, `MISMATCH`. A
   V1-V4 failure before writing is reported `UNSUPPORTED` with reason `V<n>_<check>`.
4. **Held lessons** (prepared, not drawn) have no legacy position; they are placed where the legacy board would draw
   them (`held` cleared), kept `held: true`, and are not compared against the legacy scene (they are not shown today).
5. **Authority reasons** are `MIGRATION_FREEZE` and `MIGRATION_ABORT`: `canvas_set_authority` accepts `^[A-Z_]{1,64}$`,
   so the first draft's `U4_FREEZE` was refused (`22023`) and found by the DB run.

## DoD acceptance matrix

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U4.1 | Pure, deterministic conversion | Jest + source rule | No `Date`, random, fetch, timers, `node:`, `process`, crypto in `migrate.ts`; two conversions byte-identical, also from JSONB key order; `migrateProject` runs V5 on every project | PASS |
| U4.2 | Fixtures: real lesson, painted card, learner over/added/removed/order, orphan edit, learner arrow tied to an AI card, diagram with connections, overlap and no overlap, versions, empty, `LESSON_NOT_EXACT` | Jest | `check-migrate.spec.ts` tests 1-6 (also a held lesson) | PASS |
| U4.3 | V1-V5 pass; injected faults stop with the expected reason, nothing written | Jest + DB | Duplicate id `ID_COLLISION`, dangling `DANGLING_REFERENCE`, unknown kind `UNSUPPORTED_KIND`, over limit `LIMIT_EXCEEDED`, invalid snapshot/version, unreadable board, invalid key; tampered results caught (`V1_FIELDS`, `V1_MISSING`, `V1_GROUP`, `V1_NODE`, `V4_METADATA`); DB: `ID_COLLISION` and `LESSON_NOT_EXACT` leave 0 canvas rows, still `FROZEN` | PASS |
| U4.4 | Dry-run writes nothing | DB integration | Whole-database hash (schema columns, triggers, functions, every row of 10 tables) equal before/after; a write in the dry-run transaction refused `25006`; owner refused (`OWNER_ROLE`) | PASS |
| U4.5 | Apply only in FROZEN; legacy and chat rows byte-equal; read-back; FROZEN after; rerun UNCHANGED; never replaced; `SOURCE_CHANGED` and `UC006` | DB integration | `NOT_FROZEN` before freeze; legacy+chat row hash equal; sha256 equal to the dry-run's; `updatedBy = migration`, `migratedFrom {2, 1, offset, tool 1}`; second apply `UNCHANGED`, verify `VERIFIED`; after abort + legacy save + freeze: `SOURCE_CHANGED` in apply, dry-run and verify, stored row unchanged, `FROZEN → CANVAS` `UC006` | PASS |
| U4.6 | Authority, roles, tombstone, concurrent deletion | DB integration, two API clients + owner + cleanup | Legacy writes in FROZEN `UC001` from both API clients; chat save still works; API role: freeze/apply `NOT_OWNER`, `canvas_set_authority` `42501`, migrated-row insert `42501`; tombstoned project `DELETED` in all 5 modes; apply racing a deletion: deletion waits, then 0 canvas rows and no authority row | PASS |
| U4.7 | Version history on real rows; numbering continues | DB integration | 2 `LEGACY_ARCHITECTURE` rows, same number, name, author, time, source revision, 5 elements each; after cutover of a test project a `CANVAS` version is number 3; restore of version 1 keeps every lesson element and the learner arrow tied to an AI card | PASS |
| U4.8 | Rehearsal on a copy of development data | Rehearsal log | `u4-8-migration-rehearsal.report.md`: 2/2 dev projects MIGRATED, VERIFIED, rerun UNCHANGED; interruption (3 kinds) leaves 0 rows; SOURCE_CHANGED, UNSUPPORTED, ID_COLLISION refused; dev database unchanged | PASS |
| U4.9 | Existing suites, typecheck, lint, gitleaks; files only from §11 | Nx/Jest/eslint | See verification; deviations 1-2 above; gitleaks v8.30.0 `dir` scan of all 12 changed files: 0 findings (staged scan repeats at commit) | PASS |
| U4.B1 | Per-project timing | CLI on the test database | Dry-run of 1,561 test-database projects: median 17.0 ms, p95 27.3 ms (verify: 16.5 / 27.4 ms) | PASS on test data; rehearsal: apply 197 / 38 ms, verify 665 / 44 ms per project (2 dev projects) |

## Verification results

- canvas-core: 15 suites, 70/70 (9 new in `check-migrate.spec.ts`); lib typecheck clean.
- Diagram Service without database: 435 passed, 80 skipped; app and spec typecheck clean; lint 0 errors (2 pre-existing
  warnings in `board.spec.ts`).
- Diagram Service on `archloom_diagrams_test` (`RUN_DATABASE_TESTS=1`): **26/26 suites, 515/515 tests**, including the 7 new
  U4 database tests.
- Built CLI on `archloom_diagrams_test`:
  - `--mode=dry-run` (API role, 1,561 projects): MIGRATED 1,517; the others are all explained:
    - `UNSUPPORTED INVALID_SNAPSHOT` 27: snapshots earlier suites wrote directly to test stored-content failures. All 27
      are refused by the service's own `validateSnapshot` too.
    - `ID_COLLISION` 4 and `LESSON_NOT_EXACT` 2: the U4.3 fault fixtures (two runs).
    - `UNCHANGED` 2 and `SOURCE_CHANGED` 2: the U4.5 and U4-Q7 fixtures, as intended.
    - `NOT_DETERMINISTIC` 7: U3 test documents written by hand to stand in for migrated ones (then moved to `CANVAS`).
      Their text is not the converter's, so they are refused, never replaced.
  - `--mode=verify`: VERIFIED 2, SOURCE_CHANGED 2, MISMATCH 7 (the same U3 hand-made documents), NOT_MIGRATED 1,550.
  - `--mode=apply --all` without `--confirm`: plan printed, `CANVAS_MIGRATION_NOT_CONFIRMED`, nothing written.
- Development database: not connected, not read, unchanged.

## Remaining limitations

- U4.8 rehearsal: PASS (separate report). Development database apply: not approved.
- Owner credentials for the CLI come from `CANVAS_OWNER_URL` (environment or the git-ignored `.env.migration.local`).
- The CLI's `--confirm` refusal sets exit code 2; a shell pipeline reports the last command's status.
- Apply runs inside the existing 3 s transaction bound; a project that does not fit is reported `TIMEOUT`. The
  rehearsal: real development boards fit (apply 197 ms max); verify of large boards to be measured before U6 (rehearsal F3).
- next-app still uses its own `fromSnapshot` copy until P3 is committed (decision 1).
