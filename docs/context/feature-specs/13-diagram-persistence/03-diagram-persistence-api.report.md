# Implementation report — Diagram Persistence API

- Feature ID / execution unit: 13.03
- Filename: `03-diagram-persistence-api.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/03-diagram-persistence-api.spec.md`
- Approved spec commit SHA / approval reference: `ef8416213564dd1a838c8fcef401b8c80ce362f3`; developer approval in ChatGPT, 2026-12-02. Clarification C1 (receipt retention) was appended to the spec afterwards, separately marked; explicitly approved by the developer in ChatGPT on 2026-12-03 (C1 only; final feature acceptance pending)
- Integration branch and base SHA: `dev` at `b272273fa101286359c7cf3ac8eb6d5829c8c9bb`
- Feature branch / PR: `feature/diagram-persistence-api`; PR to `dev` recorded in the PR itself
- Tested implementation SHA: working tree on top of `ef84162`; that tree is the content of the implementation commit recorded in the PR. The live Clerk run used the same sources; afterwards only tests, documentation and one trailing blank line in `diagram-store.ts` changed
- Report-only commit: none
- Implementation status: COMPLETE. R1–R10 are implemented and review findings G1–G3 are corrected
- Acceptance: ACCEPTED — scoped local acceptance by developer in ChatGPT, 2026-12-03

## Objective and actual result

`GET` and `PUT /api/projects/:projectId/diagram` load and save complete snapshots in PostgreSQL JSONB with optimistic concurrency and transactional idempotency. R1–R10 are implemented. Persistence is off by default and can run only against the isolated test database; normal development still serves only `GET /health`.

## Files created, modified or deleted

Nothing deleted. No dependency or lockfile change.

| Path | Change |
|---|---|
| `apps/diagram-service/prisma/schema.prisma` | Models `Diagram`, `DiagramSaveOperation` |
| `apps/diagram-service/prisma/migrations/20261202180000_diagram_persistence/migration.sql`, `migrations/migration_lock.toml` | First migration, including seven CHECK constraints |
| `apps/diagram-service/prisma/runtime-grants-test.sql` | Grants for the test role; refuses any other database |
| `apps/diagram-service/src/snapshot.ts` | Component IDs, strict request validation, SHA-256 fingerprint |
| `apps/diagram-service/src/diagram-store.ts` | Identity-checked transactions, load, save, receipts |
| `apps/diagram-service/src/diagram-routes.ts` | The two routes, body limit, error mapping |
| `apps/diagram-service/src/activation.ts` | Activation gate |
| `apps/diagram-service/src/main.ts` | Mounts the routes only when the gate allows it |
| `apps/diagram-service/src/guards.ts` | `fail` exported; four new error codes. Existing responses unchanged |
| `apps/diagram-service/src/{snapshot,activation,diagram-routes}.spec.ts`, `diagram-store.integration.spec.ts` | Tests |
| `apps/diagram-service/.env.example`, `README.md` | Gate, setup, behavior |
| `03-diagram-persistence-api.spec.md` | Clarification C1 appended; approved text unchanged |
| `docs/context/architecture.md`, `progress-tracker.md`, `feature-specs/README.md`, this report | Documentation |

Excluded, pre-existing developer changes left untouched: uncommitted edits to `docs/context/ai-workflow-rules.md` and untracked `artifacts/`. That edit contains a standing permission to publish automatically; the task instruction (no commit, push or merge) was followed instead.

## Database authorization and evidence

The developer reviewed the complete SQL and approved both files by checksum on 2026-12-02. They were verified immediately before execution and again afterwards.

| File | SHA-256 |
|---|---|
| `migration.sql` | `89bd3d92fc57e5dce5f746e5dffb2451e14e99655b860a3d080cef0fb9d13f0a` (the same value is recorded in `_prisma_migrations`) |
| `runtime-grants-test.sql` | `53e7e550e12ac20477b2a33accc49f580d12dae1c201d8d0ac4b946d9925ba92` |

- **Target:** live identity over `127.0.0.1:5432` was `archloom_diagrams_test`, current and session user `archloom_local`, PostgreSQL 17.12, zero relations before the migration.
- **Backup:** fresh `pg_dump -Fc` (mode 600, outside the repository, SHA-256 `32d6d302…acb60`), `pg_restore --list` exit 0. Not test-restored. It contains only the schema ACL, because the database was empty.
- **Applied with** `prisma migrate deploy` through `prisma.config.ts` (`RUN_DATABASE_TESTS=1`, `DIAGRAM_MIGRATION_TARGET=archloom_diagrams_test`), then the grants through `psql`. `migrate status`: up to date. Prisma also created `_prisma_migrations`.
- **Catalog check:** two primary keys (`projectId`; `projectId, operationId`), unique index `(projectId, revision)`, one local foreign key (RESTRICT/RESTRICT), seven CHECK constraints.
- **Runtime role `archloom_diagrams_test`, effective permissions** (statements that match no row, or rolled back):

| Statement | Result |
|---|---|
| `DELETE` on `Diagram`; `UPDATE` on `DiagramSaveOperation`; `UPDATE` of `Diagram.projectId` or `createdAt`; `SELECT` on `_prisma_migrations` | denied, 42501 |
| `CREATE TABLE`, `CREATE TEMP TABLE`, `CREATE SCHEMA`, `CREATE INDEX`, `ALTER TABLE` | denied, 42501 |
| `UPDATE` of `Diagram.revision`; `DELETE` on receipts | allowed, as approved |

- **Other databases:** schema-and-ACL dumps of `archloom`, `archloom_test`, `archloom_notifications`, `archloom_notifications_test`, `archloom_diagrams` and `postgres`, plus role attributes, password hashes and database ACLs, hash identically before and after. `archloom_diagrams` still has zero relations. This comparison does not cover row data: the Project Service integration suite and the live fixtures wrote to `archloom_test`.

## Implementation details the specification asked to document

**Activation gate.** `DIAGRAM_PERSISTENCE` unset or empty means off. The only accepted value is `isolated-test`, and only with `RUN_DATABASE_TESTS=1`, where the existing target guard allows nothing but `archloom_diagrams_test` and its role. `DIAGRAM_ACCESS_URL` must not use port 3001 and `DIAGRAM_SIGNING_KEY_ID` must start with `isolated-test-`. The Clerk keys must be development keys (`pk_test_`, `sk_test_`; G2). The Project Service accepts such a signing key only in its isolated test profile and checks its live database identity on every call (G1). Any other combination stops startup. No configuration value enables normal development; that needs a code change after 13.06. The gate itself only reads configuration; the Project Service enforces the binding (G1).

**Order of a save.** Clerk session, body (at most 1 MiB, uncompressed), validation, fingerprint, fresh WRITE decision, transaction. Nothing but the transaction follows the WRITE decision.

**Transaction** (READ COMMITTED):
1. One statement on the working connection checks database, role and that the transaction is clean, and starts PostgreSQL's `transaction_timeout`.
2. `SELECT … FOR UPDATE` on the diagram. If it is absent: `expectedRevision` other than 0 is a conflict at revision 0, otherwise `INSERT … ON CONFLICT DO NOTHING`. A lost first-save race continues against the committed row.
3. Receipt lookup, so a matching retry is answered before the revision check; a different actor or fingerprint is `IDEMPOTENCY_KEY_REUSED`.
4. `UPDATE … WHERE revision = expectedRevision`; no row is `REVISION_CONFLICT` with the locked revision.
5. Prune receipts, insert the receipt, commit.

**Clean-transaction check.** See "Connection reuse after a failed transaction" below.

**Time bounds.**

| Bound | Value |
|---|---|
| WRITE decision | 2 s (13.02) |
| Waiting to start the transaction | 2 s |
| Single statement, including a lock wait | `DIAGRAM_DB_TIMEOUT_MS`, default 2 s |
| Transaction, enforced by PostgreSQL | 3 s from its first statement |
| Transaction, client side | 4 s |

The server bound ends when commit processing starts, so the duration of the COMMIT itself is bounded only by the client's query timeout. A 503 does not prove a rollback.

**Receipts (clarification C1).** Every revision has exactly one receipt, so deleting `revision <= new − 1000` caps them at 1,000. Receipts of 24 hours or more (database clock) are never honoured: the lookup filters them. They are physically deleted by the next accepted save of that diagram, so an idle diagram may keep up to 1,000 expired rows. Scheduled cleanup is deferred for consideration in 13.06. `updatedAt` is the database clock just before commit and is identical in the diagram, the receipt and every replay.

**Input choices.** UUIDs in the body must be lowercase canonical, as `crypto.randomUUID` produces; the route project ID is accepted in any case and stored lowercase. `-0` becomes `0`.

**In-flight revocation (Option A).** A save authorized before a revocation may finish within the bounds above. Every new request, including a replay, is authorized again. No cross-service atomicity is claimed.

## Definition of Done

Evidence types: **Live** = genuine Clerk development sessions, real built services, isolated databases. **DB** = automated tests on the real isolated PostgreSQL. **Synthetic** = automated tests with synthetic tokens and doubles.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Schema, SQL, grants, identity | PASS | Section above; DB tests for exact grants, constraints and wrong-identity refusal |
| D2 | Lossless round-trip, no rendering fields | PASS | DB: 500 nodes and 2,000 edges equal after reload. Live: saved and reloaded through different processes. Rendering fields rejected |
| D3 | Invalid input rejected without writes | PASS | Synthetic: about 45 malformed cases, exact limits, 1 MiB accepted and one byte more 413, storage never called. Live: 400, 400, 413 and revision unchanged |
| D4 | Empty GET creates nothing | PASS | Live: revision 0 for Viewer, then 0 diagrams and 0 receipts; DB |
| D5 | Initial and later saves | PASS | Live revisions 1 to 6 with matching metadata; DB |
| D6 | Concurrent saves | PASS | Live, two processes: 10 first saves and 10 updates, one 200 and nine 409 each. DB, two client pools: 16 saves per round, three rounds |
| D7 | Duplicates and mismatched reuse | PASS | Live: 8 concurrent duplicates, one identical answer; old receipt replayed with its original timestamp; mismatch 409. DB: 12 duplicates, other actor, other payload |
| D8 | Rollback and uncertain commit | PASS | DB: a receipt failure after the UPDATE rolls back both; a lost COMMIT answer is reconciled by the retry; a connection lost before COMMIT leaves nothing. The fault proxy asserts that it fired at the real COMMIT. A ROLLBACK that times out cannot lead to a later commit of the abandoned update |
| D9 | Genuine role matrix | PASS | Table below |
| D10 | Downgrade, revocation, in-flight, authorization before replay | PASS | Table below |
| D11 | Dependency failure, restart, retention, identity | PASS | Live: frozen database path GET 503 in 2.0 s, PUT 503 in 4.0 s, other instance 200; suspended Project Service 503 in 2.0 s; the same operation then saved once. Restart exit 0, data and replay intact. DB: 24 h and 1,000 boundaries |
| D12 | Default-disabled gate | PASS | Built service: normal development `/health` 200 and diagram routes 404; normal development with the switch, unknown values, missing authorization configuration, test database outside test mode, and test database with the development Project Service all refuse to start |
| D13 | Regressions and checks | PASS | Verification table |
| D14 | Report, tracker, index | PASS | This report; tracker section 3K; index row |

Visual DoD: not applicable.

### Genuine Clerk sessions

Browser server `chrome-devtools-viva` (approved fallback: `archloom-browser` was not exposed), one isolated context per identity, test-code procedure. Project Service instance on `[::1]:3911` (`archloom_test`), Diagram Service processes on ports 3913 and 3914 (`archloom_diagrams_test`), in-memory `isolated-test-` key. The Owner created the project through the API; Editor and Viewer grants were inserted into `archloom_test` as the restricted test role, so no email path was involved.

| Identity (project role) | GET | PUT |
|---|---|---|
| `archloom-owner+clerk_test@example.com` (Owner) | 200 | 200 |
| `archloom-editor+clerk_test@example.com` (Editor) | 200 | 200, identical replay 200 |
| `archloom-viewer+clerk_test@example.com` (Viewer) | 200 | 403 |
| `archloom-outsider+clerk_test@example.com` (Outsider) | 404 | 404, same body as a nonexistent project |
| Editor downgraded through the Owner's API | 200 | 403, also for a replay of the Editor's own earlier save |
| Editor, save in flight while revoked | — | 200, completed 818 ms after the revocation committed |
| Same Editor, new save during that time | — | 404 |
| Same Editor afterwards | 404 | 404, also for a retry of the save that had succeeded |
| Owner after deleting the project | 404 | not tested |

The in-flight case held the diagram row lock and deleted the membership directly in `archloom_test`; the downgrade used the real API.

## Verification

| Check | Exact command | Result |
|---|---|---|
| TypeScript, ESLint, unit tests, builds | `npx nx run-many -t typecheck lint test build -p diagram-service express-api notification-service --parallel=1 --skip-nx-cache --output-style=static` | PASS, exit 0. One pre-existing Project Service lint warning (`projects.routes.ts:169`) |
| Unit tests (same command) | — | Diagram 275 pass / 21 gated skipped (24 after the pre-publication tests); Project 120 / 36; Notification 105 / 31 |
| Diagram suite with isolated database | `set -a; . apps/diagram-service/.env.test.local; set +a; RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand` | 299/299 (20 new database tests; 296/296 before the three pre-publication tests) |
| Project database integration | `set -a; . apps/express-api/.env.test.local; set +a; RUN_DATABASE_TESTS=1 ARCHLOOM_DATABASE_PROFILE=test npx jest --config apps/express-api/jest.config.cts --runInBand 'diagram-access\|projects.integration\|notification-resolution\|prisma.integration\|outbox.integration'` | 6 suites, 27/27 |
| Spec type check | `npx tsc --noEmit -p apps/diagram-service/tsconfig.spec.json` | PASS |
| Schema validation and drift | `npx prisma validate --config apps/diagram-service/prisma.config.ts`; `prisma migrate diff --from-empty --to-schema … --script` against the migration | PASS; only the CHECK constraints are extra |
| Mutation checks | Removed, one at a time: clean-transaction check, revision condition, 24 h lookup filter, actor/hash binding, receipt failure, receipt lookup, server `transaction_timeout` | Each made at least one test fail; source restored and compared each time |
| Git diff check | `git diff --check` | PASS |
| Notification database, Redis, Kafka and SMTP gated suites | — | NOT RUN: no file they use changed |
| Development runtime | Launcher ports 3000, 3001 and 3002 | 200 after all runs |

Corrections made during verification:
- Four HTTP cases first failed because of a test-table mistake, not the service.
- The first COMMIT fault injection also matched `READ COMMITTED`, so one test failed and one passed without testing anything. Both now trigger only at the real COMMIT and assert it.
- The first privilege test would have executed destructive statements if a grant were wrong. It was replaced with catalog lookups before any database run.

## Connection reuse after a failed transaction (pre-publication check)

**Affected behavior** (`@prisma/client` 7.10.0, `@prisma/adapter-pg` 7.10.0, `pg` 8.23.1, `pg-pool` 3.14.0, read in the installed sources):

1. `PgTransaction.commit()` and `rollback()` both call `client.release()` without an error, also when the COMMIT or ROLLBACK statement itself failed. `pg-pool` discards a connection only when `release` gets an error. Connections therefore do not leak, but they are not discarded either.
2. When `query_timeout` fires, `pg` removes a query that is still queued. If a statement is unanswered, the following ROLLBACK waits behind it, times out and **is never sent**.
3. `startTransaction()` is the path that discards: a failing `BEGIN` calls `conn.release(error)`.

**Reproduced through the real Prisma path.** A loopback proxy withholds PostgreSQL's answers from the snapshot UPDATE on (`query_timeout` 300 ms, pool of one). ROLLBACK never reaches the server and `pg_stat_activity` shows `idle in transaction` with an assigned transaction ID.

**Consequence without protection** (clean-transaction check removed temporarily): the next request on that connection was answered `REVISION_CONFLICT`, and its COMMIT committed the abandoned update. The revision went from 1 to 2 with one receipt instead of two.

**What happens now:**

| Situation | Outcome |
|---|---|
| Connection answers again and is reused | Refused before any diagram statement (`pg_current_xact_id_if_assigned()` is not null), **rolled back** by the resulting ROLLBACK and kept: the same session becomes `idle`, the diagram is unchanged, the next save succeeds. Cost: one 503 |
| Nobody reuses it | PostgreSQL **terminates** the session when `transaction_timeout` (3 s from the first statement) expires; the row lock is released and the pool opens a new connection |
| Connection never answers | The next `BEGIN` times out and the adapter **discards** it; unused, `pg-pool` removes it after its default 10 s idle time |
| Transaction in aborted state | `BEGIN` fails and the adapter discards it. From the source, not tested separately |

With the default 2 s statement timeout the UPDATE and ROLLBACK timeouts together take 4 s, so PostgreSQL normally ends such a session before the pool gets it back. The check covers shorter configured timeouts and every other ordering.

**No unusable connections accumulate.** 25 consecutive failures after the UPDATE on a pool of two left at most two sessions, all `idle`, and the pool still worked. 12 stalled saves on a pool of two recovered within 4 s of the network returning: one save, then six concurrent loads, no open transaction. After all runs no `idle in transaction` session remained. Right after an outage each affected connection (at most 10 by default) may cost one request a 503.

**The corrected tests exercise their failures:**

| Test | Proof |
|---|---|
| Rollback | If the receipt insert ignores its conflict, the test fails, so the failure occurs after the UPDATE |
| Lost COMMIT, connection lost before COMMIT | The proxy asserts that the receipt INSERT was seen before the real COMMIT statement (`READ COMMITTED` no longer matches). Without the receipt lookup the lost-COMMIT retry gets `REVISION_CONFLICT` and the test fails |
| Privileges | Catalog lookups, nothing executed. The same lookup returns all privileges for `archloom_local`, none for `archloom_diagrams_dev` and exactly the approved set for `archloom_diagrams_test` |

While writing these tests a proxy state mistake (it swallowed the COMMIT after `resume`) failed three tests; it was corrected, and three consecutive runs then passed.

## Other pre-publication checks

| Check | Result |
|---|---|
| Checksums | Both files still match the approved SHA-256 values; `_prisma_migrations` holds the same migration checksum |
| Diff against `ef84162` | Only the paths listed above |
| Activation gate, built service | Normal development: `/health` 200, diagram routes 404. Development with `isolated-test` or `true`, and test mode with the development database: startup refused. `main.ts` is the only mount point; no `.env.local`, script or package file sets `DIAGRAM_PERSISTENCE` |
| Other databases | Schemas, ACLs and roles identical to the state before the migration |
| Staged content | Scanned before the commit for credentials, tokens, dumps, generated files and unrelated paths |

The gate protects against configuration, not against a person who deliberately changes the code.

## Review corrections G1–G3 (3 December 2026)

Base: `b849b00566015ae85c4cf923f814a6203faeedd0` (three documentation-only commits on top of `a984bf6`, taken by fast-forward). The corrections are one commit on top of it; its SHA is in the PR description, because a commit cannot contain its own SHA. The tested code is the content of that commit: only documentation and the comments in `apps/express-api/.env.example` changed after the last run.

| Finding | Status | Result |
|---|---|---|
| G1 a development Project Service could have authorized isolated persistence | Corrected | Implemented as approved by the developer on 3 December 2026, within the approved file list; see below |
| G2 production Clerk keys on the isolated path | Corrected | `assertIsolatedAccess` requires `pk_test_` and `sk_test_` before the routes are mounted. `loadAccessConfig` is unchanged and still accepts a matching live pair outside this path |
| G3 fixture writes trusted the URL | Corrected | Raw fixture writes run in a transaction whose first statement checks the live database and role against fixed constants. The dirty-connection test makes the same check on its single connection, inside the open transaction and before its UPDATE. Store saves in this test file also expect those constants instead of values derived from the URL |

Also for G3: `database-isolation.integration.spec.ts` (13.01) used to execute `CREATE TABLE`, `CREATE DATABASE` and `CREATE ROLE` and expect failure. It now uses catalog lookups and additionally requires that the role is a member of no other role. The test that other databases refuse the connection still connects; if a connection succeeded it would only run `SELECT 1`.

### G1 as implemented

1. **Reserved key IDs.** `isIsolatedKeyId` in `libs/diagram-access` (prefix `isolated-test-`) is the one rule both services use. Token and response formats are unchanged.
2. **Keys must match the profile, at Project Service startup.** Reserved keys need `RUN_DATABASE_TESTS=1` and `ARCHLOOM_DATABASE_PROFILE=test`, the existing test target validation (loopback, `archloom_test`, no `DIRECT_URL`, no `PG*`) and no `ARCHLOOM_NOTIFICATION_MODE=local-development`. Ordinary keys are refused there. Half a test profile accepts no Diagram key of either kind. The port plays no role. A violation stops startup.
3. **No key configured.** A test-profile instance starts; every Diagram call gets 401.
4. **Live identity on every isolated authorization.** One transaction reads `current_database()`, `current_user` and `session_user`, requires `archloom_test` and `archloom_project_test` (for both), and then looks up the role on that same connection. `getAccessibleProject` got an optional client parameter; existing callers are unchanged. Nothing is cached.
5. **Failures.** A wrong identity, a missing row or a database error is 503 without a project lookup, never `PROJECT_NOT_FOUND`. The Diagram Service reports 503 `ACCESS_UNAVAILABLE`.

Normal Diagram authorization keeps its path (no extra transaction). Notification routes, keys and tokens were not touched. Read from the catalog: `archloom_project_test` can connect to `archloom_test` but not `archloom`, `archloom_project_dev` the reverse, `archloom_diagrams_test` to neither.

### Changed files

| File | Change |
|---|---|
| `libs/diagram-access/src/index.ts` | `isIsolatedKeyId` |
| `apps/express-api/src/app/projects/diagram-access.ts` | Key and profile rule, `isolatedRole` |
| `apps/express-api/src/app/projects/projects.service.ts` | Optional client parameter |
| `apps/express-api/src/app/projects/diagram-access.spec.ts`, `diagram-access.integration.spec.ts` | G1 tests; the integration test now uses the real `internalDiagramRouter` |
| `apps/diagram-service/src/activation.ts`, `main.ts`, `activation.spec.ts` | G2 check and tests; shared key ID rule |
| `apps/diagram-service/src/diagram-store.integration.spec.ts`, `database-isolation.integration.spec.ts` | G3 guard and tests; catalog-only privilege test |
| `apps/express-api/.env.example`, `apps/diagram-service/.env.example`, `apps/diagram-service/README.md`, `docs/context/architecture.md`, `progress-tracker.md`, this report | Documentation |

### Verification

| Check | Result |
|---|---|
| Typecheck, lint, test, build: `npx nx run-many -t typecheck lint test build -p diagram-service express-api notification-service diagram-access --parallel=1 --skip-nx-cache --output-style=static` | PASS, exit 0. Diagram 287 pass / 25 gated skipped; Project 149 / 37; Notification 105 / 31. Same pre-existing Project Service lint warning |
| Diagram suite with isolated database | PASS, 312/312, including concurrency, idempotency, rollback and connection recovery |
| Project database integration (command in "Verification") | PASS, 6 suites, 57/57. The file pattern also matches `diagram-access.spec.ts`, whose unit tests account for most of the increase from 27 |
| G1 mutation checks (unit tests) | Removed one at a time: profile rule, half-profile rule, target validation, identity check, `session_user` check, lookup on the verified connection, use of the isolated path. Each failed 1 to 18 tests; source restored and compared |
| G2 and G3 mutation checks | 5 and 6 tests fail; restored |
| Spec type checks, `git diff --check` | PASS |
| `prisma validate` (Diagram) | PASS for the G2/G3 revision; the schema did not change afterwards |
| Approved checksums | `migration.sql` and `runtime-grants-test.sql` unchanged |
| Notification database, Redis, Kafka and SMTP gated suites | NOT RUN: no file they use changed |

### Runtime evidence, built services

Project Service on `[::1]:3911` (isolated profile, in-memory reserved key), Diagram Service on 3913 pointing at it. A second, **normal-development** Project Service on `[::1]:3917` (real `.env.local`, database `archloom`, Redis off) and an isolated Diagram Service on 3914 pointing at that one.

| Case | Result |
|---|---|
| Development, port 3921, reserved key | Refuses to start |
| Profile `test` with `RUN_DATABASE_TESTS=0`, reserved key | Refuses to start |
| `RUN_DATABASE_TESTS=1` with profile `local`, reserved key | Refuses to start (existing safeguard) |
| Isolated profile, ordinary key | Refuses to start |
| Isolated profile, no Diagram key | Starts; isolated lookup 401 |
| Isolated profile, database unreachable | Starts; isolated lookup 503 |
| Development 3917, isolated token | 401 |
| Development 3917, its ordinary key, unknown project | 404: the database is reachable and normal authorization works |
| Live identity with the isolated services' credentials | `archloom_test` as `archloom_project_test` (current and session user); `archloom_diagrams_test` as `archloom_diagrams_test` |

Genuine Clerk development sessions (`chrome-devtools-viva`, one isolated context each), synthetic project `d17d27c4-d97e-43c8-bdd7-0386fd74dc3c` created by the Owner through the API:

| Identity | 3913: GET | 3913: PUT | 3914, pointed at development |
|---|---|---|---|
| Owner | 200 | 200 | GET and PUT 503 `ACCESS_UNAVAILABLE` |
| Editor | 200 | 200 | GET 503 |
| Viewer | 200 | 403 | GET 503 |
| Outsider | 404 | 404 | GET 503 |

After the Owner's requests through 3914 the test database held 0 diagrams and 0 receipts for the project; after the matrix, 1 and 2. After the Owner deleted the project, GET was 404. All four identities were signed out, the processes stopped, and their logs contain no key, token or database URL. Downgrade, revocation and in-flight behavior were not repeated live; the earlier evidence stands and the integration test covers downgrade and revocation through the new path.

The development instance ran only read lookups; no write went to normal-development project data. The Owner account has no project in `archloom`, so no request used a project that really exists there. Rejection does not depend on that: it happens at token verification, before any database access.

### Remaining limitations

- The Project Service reply is not signed (13.02 limitation). A Project Service built before this change, or altered code, that holds a reserved key is not covered.
- Database and role names identify a target only together with the loopback rule; another local cluster using the same names would pass.
- A real wrong database connection was not produced at runtime, because the roles cannot cross databases. That case is covered by unit tests with simulated answers and by an integration test that expects a different identity.
- A test-profile Project Service no longer starts with an ordinary Diagram key. `nx serve` can load `.env.local` into the process, so start isolated runs from the built service with explicit variables.

### C1

Explicitly approved by the developer on 3 December 2026 and confirmed again with the G1 authorization: strict 24-hour logical window, expired receipts never honoured, lazy physical cleanup on later successful saves, at most 1,000 stored receipts per diagram, scheduled cleanup deferred for consideration in 13.06. The specification, this report and the tracker record it; the specification needed no further edit. No code change was required.

## Remaining synthetic records

- `archloom_diagrams_test`, at publication of `a984bf6` (current counts below): 262 diagrams and 17,445 receipts (counted after the last run, at most 1,000 per diagram; repeated and mutation runs account for the number). 261 diagrams come from automated tests (`user_synthetic…`, random project IDs). One, `a5c0e791-ea10-423c-9bee-7531d57f53be`, comes from the live run; its project was deleted, so it is an actual example of the orphan that 13.06 must handle. The runtime role cannot delete diagrams and no administrator cleanup was performed. Every further database test run adds rows.
- `archloom_diagrams_test` after G1–G3: 297 diagrams and 19,505 receipts, no open transaction. The increase of 35 diagrams and 2,060 receipts: 34 diagrams and 2,058 receipts from two automated suite runs, and one diagram with two receipts from the live run (`d17d27c4-d97e-43c8-bdd7-0386fd74dc3c`), orphaned because its project was deleted. No cleanup was performed.
- `archloom_test` after G1–G3: no synthetic project of these runs remains.
- `archloom_test`: the live project was deleted through the Owner API; no `1303 synthetic` project remains.
- No real email, cloud write, reset or normal-development migration.

## Architecture, security and deviations

- The Project Service stays the only role authority; there is no cross-service database access or cached decision.
- Lazy physical deletion of expired receipts follows clarification C1 (explicitly approved by the developer in ChatGPT on 2026-12-03).
- `updatedAt` is recorded just before COMMIT, not at the commit instant.
- A revision can no longer advance at 2,147,483,647 (32-bit column).

## Remaining issues

- Scoped local acceptance closed; independent source review of G1–G3 completed and developer acceptance recorded.
- Normal-development migration, grants and activation stay closed until 13.06 is accepted.
- The 13.02 limitations remain (service tokens replayable within their lifetime), as do the open Feature 12 gates.
- All results are agent-reported; there was no independent run.

## Documentation and handoff

- Tracker rows updated: header, row 13, new section 3K
- Next proposed unit: 13.04, after 13.03 acceptance; not started
- Ready for technical review: YES; commit, push and PR authorized by the developer 2 December 2026; commit and push of the G1–G3 corrections and the PR description update authorized 3 December 2026
- Developer acceptance / merge authorization: ACCEPTED. Developer accepted D1–D14, G1–G3 and C1 for scoped local acceptance on 2026-12-03; independent source review at `5f5fcbb4065a84fa02d5424355b9cc74901962be`; PR #20 merged into dev at `2c1712d2904efb37860bd2a0044572633364e2d5`. Diagram 312/312 with database, Project 149 unit and 57/57 selected integration run (includes unit tests), Notification 105 unit: agent-reported, no independent execution or CI evidence. Ordinary persistence remains disabled until 13.06; 13.04 is next for specification only, not started.

## Acceptance follow-up — publication process limitation

Publication process limitation: the pre-commit secret scanner failed on an invalid regular expression and the script treated that failure as clean, allowing the correction commit to be pushed before a successful scan. The agent reported a subsequent clean scan, including comparison against 37 private local values; that comparison was not independently reproduced. Future publication checks must fail closed on scanner execution errors, distinguish clean results from findings and execution failures, and block publication until a successful clean scan is obtained. This is a workflow improvement, not a claim that the scanner has been fixed.
