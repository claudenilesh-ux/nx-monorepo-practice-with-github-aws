# Implementation report — Diagram Service Foundation

- Feature ID / execution unit: 13.01
- Filename: `01-diagram-service-foundation.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/01-diagram-service-foundation.spec.md`
- Approved spec commit SHA / approval reference: `619b81cf7f3992aa7a3d940aab4b3da0153617ac` (feature branch tip, verified equal to `origin/feature/diagram-service-foundation`); developer approval in ChatGPT, 2 December 2026
- Integration branch and base SHA: `dev` at `a0c9e8f70073c3b15cb0f169755dbe6267ab4c2c` (local HEAD matched before switching; the feature branch differs from it only by the two approved Feature 13 documents)
- Feature branch / PR: `feature/diagram-service-foundation`; PR to `dev` recorded in the PR itself
- Tested implementation SHA (or exact tested tree/diff before commit): all runtime and test evidence was collected on the uncommitted working tree on top of `619b81c` (new `apps/diagram-service/` plus the documentation edits listed below); that tree is the content of the implementation commit recorded in the PR. The only change after testing was this report and README wording, not code.
- Report-only commit, if applicable: none
- Implementation status: COMPLETE
- Acceptance: ACCEPTED — developer approved scoped local acceptance in ChatGPT, 2026-12-02; reviewed implementation `c01a9ae05d50fdef80473228b08c4560c8497a09`

## Objective and actual result

An independently runnable Express and TypeScript Diagram Service now exists as Nx project `diagram-service` with isolated development and test PostgreSQL databases, restricted runtime roles, an app-local Prisma schema and generated client, guarded database targets, a real `GET /health` and graceful shutdown. All eleven DoD items passed with the evidence below. No Feature 13.02 work, diagram API, Kafka, Redis, frontend or launcher change was made. No migration was created (no models exist).

## Files created, modified or deleted

All new files are under `apps/diagram-service/` unless stated. Nothing was deleted.

- `project.json` — targets `prisma-generate`, `build`, `serve`, `typecheck`, `test`, `lint` (same pattern as the Notification Service; `test` also depends on `prisma-generate` because specs import the generated client). Nx discovers the project from this file, so no workspace file needed registration.
- `tsconfig.app.json`, `tsconfig.spec.json`, `jest.config.cts`, `.gitignore` (`src/generated/`) — copied from the Notification Service conventions.
- `prisma/schema.prisma`, `prisma.config.ts` — generator and datasource only; migration URL is guarded and read from `DIAGRAM_MIGRATION_URL`.
- `src/target.ts` — database target guard (names, roles, loopback, override rejection, migration guard, expected identity).
- `src/config.ts` — `DIAGRAM_*` configuration loader (app-local `.env.local`, process precedence, test mode).
- `src/probe.ts` — identity probe: compares live `current_database()`/`current_user` with the configured target.
- `src/service.ts` — `GET /health` with a hard deadline and fixed 200/503 bodies.
- `src/main.ts` — startup, Prisma client with connect/query/statement timeouts, SIGINT/SIGTERM shutdown.
- `src/target.spec.ts`, `config.spec.ts`, `probe.spec.ts`, `service.spec.ts`, `database-isolation.integration.spec.ts` — see correction section for current counts (71 tests, 4 database-gated); `shutdown.ts` / `shutdown.spec.ts` added in G2.
- `.env.example` — placeholders only. `README.md` — startup, configuration, tests and provisioning SQL.
- `docs/context/architecture.md` — added a Feature 13.01 section.
- `docs/context/progress-tracker.md` — header and Feature 13 row updated.
- `docs/context/feature-specs/13-diagram-persistence/01-diagram-service-foundation.report.md` — this report.
- Created but git-ignored and never printed: `apps/diagram-service/.env.local` and `.env.test.local` (mode 600). `apps/diagram-service/src/generated/` is generated and ignored.
- Excluded, pre-existing and not mine: untracked `artifacts/`, and an uncommitted whitespace/table-formatting change to `docs/context/ai-workflow-rules.md` that appeared in the working tree during the session (not made by this unit; deliberately left out of the commit and the PR).

## Definition of Done

| ID | Approved requirement | Status | Evidence / revision |
|---|---|---|---|
| D1 | Independent Nx application registered with required targets | PASS | `npx nx show project diagram-service` lists `lint, test, prisma-generate, build, serve, typecheck`; project appears in `nx show projects` |
| D2 | Development and test databases provisioned with approved isolated credentials | PASS | Developer authorized the exact SQL. Pre-check found 0 existing `archloom_diagrams*` roles or databases. `psql ON_ERROR_STOP=1` exit 0. Both credential files are git-ignored (`git check-ignore`) and mode 600; passwords were generated with `openssl`, sent only through stdin and never printed |
| D3 | Database role and cross-service access restrictions independently verified | PASS | Catalog: both roles `rolsuper/createdb/createrole/replication/bypassrls = f`; no PUBLIC CONNECT on either database; schema `public` has no CREATE for the role or PUBLIC. `has_database_privilege` matrix for all six runtime roles over eight databases shows each role CONNECT only to its own database. Real connection matrix (credentials read in-process, nothing printed): project dev/test, notification dev/test and diagram dev/test each connected only to their own database with matching `current_database()`/`current_user`; every other attempt failed with SQLSTATE 42501, including all four old roles against both new databases and both new roles against `postgres`, `template1` and all older databases. Existing database ACLs for `archloom`, `archloom_test`, `archloom_notifications`, `archloom_notifications_test`, `postgres`, `template0`, `template1` are identical to the read taken before provisioning. Guarded integration spec (test role): no elevated attributes, `CREATE TABLE/DATABASE/ROLE` rejected, 7 other databases refused |
| D4 | Independent Prisma validation and client generation pass | PASS | `nx run diagram-service:prisma-generate` generated Prisma Client 7.10.0 to `apps/diagram-service/src/generated`; `npx prisma validate --config apps/diagram-service/prisma.config.ts` reports the schema valid. No migration, no tables |
| D5 | Unsafe database targets and connection overrides rejected | PASS | Real processes refused to start (exit 1, message only `Invalid database target`, `Alternate database overrides are forbidden` or `Migration configuration is forbidden at runtime`, no URL or password in output) for: Project database, Notification database, test database in development, cloud host, administrator role, project role, `PGHOST`, `DIRECT_URL`, `DIAGRAM_MIGRATION_URL`. Prisma config rejected migration targets `archloom` and `archloom_notifications`. A started process with only an inherited Project `DATABASE_URL` and `PORT=3001` ignored both and connected to the Diagram database on its own port. 40 unit tests cover the guards |
| D6 | Real HTTP health endpoint returns 200 with successful database probe | PASS | `npx nx run diagram-service:serve`, then `curl -i http://127.0.0.1:3003/health` returned `HTTP/1.1 200 OK` with body `{"status":"ok"}`; `lsof` showed the listener on `127.0.0.1:3003` only. `pg_stat_activity` showed the live connection as user `archloom_diagrams_dev` on `archloom_diagrams` |
| D7 | Database failure returns sanitized 503 within the configured deadline | PASS | Isolated fixtures against real processes (shared PostgreSQL never interrupted, stayed healthy): wrong password gave `503 {"status":"unavailable"}` in 0.016 s, refused connection 503 in 0.003 s, a TCP endpoint that accepts and never replies with `DIAGRAM_DB_TIMEOUT_MS=500` gave 503 in 0.503 s. Bodies and logs contained no URL, password or driver message. The same cases are repeated as unit fixtures. The unit tests also cover a hung probe at the service-level deadline |
| D8 | SIGINT and SIGTERM close service resources cleanly | PASS | With a held keep-alive connection: SIGTERM exit 0 in 0.43 s, SIGINT exit 0 in 0.45 s; the held socket closed 2 ms after the signal, new connections were refused (`ECONNREFUSED`), the listener disappeared. The `nx serve` node process stopped by SIGINT in 0.10 s, its PostgreSQL connection count went 1 to 0, port 3003 freed, no leftover process |
| D9 | Tests, lint, typecheck, build and diff checks pass | PASS | See Verification |
| D10 | Existing infrastructure and protected application files remain unchanged | PASS | `git status` shows only `apps/diagram-service/` and three documentation files plus the pre-existing `artifacts/`; no Express, Notification, Next.js, Angular, launcher, compose, `package.json` or lockfile change. Postgres, Kafka and Redis containers stayed up and healthy; volumes `nx-learning_postgres-data`, `archloom-kafka-data`, `archloom-redis-data` unchanged; no reset, no deletion. Notification `/health` returned 200 during the work |
| D11 | Startup documentation, progress tracker and implementation report completed | PASS | `apps/diagram-service/README.md`, `docs/context/architecture.md`, tracker Feature 13 row and header, this report |

Browser verification: not applicable (backend-only unit, no UI change).

## Verification

| Check | Exact command or URL / fixture | Result and evidence |
|---|---|---|
| TypeScript | `npx nx run-many -t typecheck lint test build -p diagram-service` | PASS |
| ESLint | same command | PASS, 0 errors |
| Unit tests (counts) | same command (no database flag) | PASS: 4 suites, 40 passed, 4 skipped (the database-gated spec), 5 suites total |
| Integration tests | `set -a; . apps/diagram-service/.env.test.local; set +a; RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand` | PASS: 5 suites, 44 of 44 passed against `archloom_diagrams_test` as `archloom_diagrams_test` (guard rejects any other target before connecting) |
| Production build | `npx nx run diagram-service:build` | PASS; `dist/apps/diagram-service/src/main.js` produced and used by every runtime check |
| Chrome DevTools MCP | not applicable | NOT RUN (no UI) |
| Git diff check | `git diff --check` on a temporary index containing the new files (untracked files are invisible to a plain `git diff --check`) | PASS, clean. The staged commit diff (re-checked with `git diff --cached --check`, clean) has 22 files, 602 insertions and 2 deletions, and contains no `.env.local`, `.env.test.local`, generated files or `artifacts/`. A scan confirmed the two generated database passwords appear in no file other than their own ignored env files |

Other commands run: `npx nx run diagram-service:prisma-generate`, `npx prisma validate --config apps/diagram-service/prisma.config.ts`, `npx nx run diagram-service:serve`, `curl -i http://127.0.0.1:3003/health`. Evidence is agent-run and independently observable; nothing here is developer-confirmed yet.

## Technical review corrections (G1-G3, reviewed SHA 95a067b)

| ID | Result | Evidence |
| --- | --- | --- |
| G1 | PASS | `validateTarget` (used by runtime and migration validation) now rejects any URL with a query string or fragment, replacing the parameter denylist. `target.spec.ts` adds regression cases for user, database, host (also to loopback), port, mixed-case, percent-encoded and duplicate parameters, unknown/benign (`sslmode`) parameters, empty `?` and fragment, for runtime and migration URLs; valid dev and isolated test URLs still pass. All rejections are pure string/URL checks before any client or connection is created; no connection to existing databases was attempted. |
| G2 | PASS | Shutdown moved to `src/shutdown.ts` (`createShutdown`). Exit 0 only after server close and successful `$disconnect()`; a disconnect failure logs a fixed message (no error text) and exits 1; the 3 s force-close and 8 s forced exit (code 1) are kept. `shutdown.spec.ts` (4 tests, fake timers, fake server) covers success, disconnect failure with a secret-bearing error, forced path at 3 s/8 s, repeated signals. No shared infrastructure was touched. |
| G3 | PASS | Stale "Feature 13 not started" removed from the 12B summary row of `progress-tracker.md`; nothing else changed there. |

Verification after corrections: `tsc` typecheck, eslint and `nx build diagram-service` exit 0; `prisma validate` valid; `git diff --check` clean. Jest default run: 5 suites passed, 1 skipped; 67 passed, 4 skipped (71). With `RUN_DATABASE_TESTS=1` against the isolated test database: 6 suites, 71 of 71 passed. Limitation: the forced-shutdown path is verified with a fake server and timers, not a live process (the earlier live SIGTERM/SIGINT evidence in D8 is unchanged). Any URL query parameter (for example `sslmode`) is now rejected; adding one needs explicit approval.

## Architecture, security and deviations

- Boundaries held: separate Nx project, database, roles, Prisma schema, client and configuration; no import from the Express or Notification apps; Project Service permissions are not involved yet.
- Configuration safety: credentials exist only in two ignored mode-600 files and in process memory; none appears in output, logs, tests or this report. The administrator credential was only used inside the Postgres container.
- Decisions made where the spec was silent (none changes an approved requirement):
  - Variable names `DIAGRAM_DATABASE_URL`, `DIAGRAM_HOST`, `DIAGRAM_PORT`, `DIAGRAM_DB_TIMEOUT_MS`, `DIAGRAM_MIGRATION_URL`, `DIAGRAM_MIGRATION_TARGET`. Generic `PORT`, `HOST` and `DATABASE_URL` are deliberately ignored, because the Project service launcher sets `PORT`. An inherited `DATABASE_URL` is ignored rather than rejected, so a shell that also runs the Project service still starts correctly; `PG*` and `DIRECT_URL` are rejected because libpq-style overrides can redirect a connection.
  - Loopback host with any port is accepted in the database URL (needed so the failure fixtures can use unused local ports); host, database name and role name are exact.
  - Health uses one `SELECT current_database(), current_user` and also fails with 503 if the live identity differs from the URL. This is how R5 identity verification is performed on the established connection.
  - Role names `archloom_diagrams_dev` and `archloom_diagrams_test` follow the existing naming pattern.
  - Default deadline 2000 ms, configurable 100-10000 ms; shutdown forces idle sockets closed immediately, in-flight ones after 3 s, and exits 1 after 8 s.
- Unapproved scope changes: none.

## Remaining issues

- None blocking. Limitations: (1) shutdown was verified with idle keep-alive connections; the 3 s and 8 s forced-close paths were not exercised with a genuinely slow in-flight request, which cannot occur on `/health` beyond its deadline. (2) SIGINT was sent with `kill -INT` to the node process, not by Ctrl+C in a terminal, so the `nx` wrapper's own signal forwarding was not observed. (3) Both new roles hold no table or sequence grants (no tables yet); grants belong to the first reviewed migration. (4) Pre-existing and unchanged: PUBLIC has TEMPORARY on the `postgres` database, but CONNECT is revoked, so the new roles cannot use it.
- Existing Feature 03-12 acceptance gates remain open; they were not part of this unit.

## Documentation and handoff

- Tracker rows updated: header line and Feature 13 row in `docs/context/progress-tracker.md`
- Next proposed unit: 13.02 Authentication and Authorization, after 13.01 acceptance and an approved specification
- Ready for technical review: YES
- Developer acceptance / merge authorization: ACCEPTED and explicitly authorized 2026-12-02 in ChatGPT. PR #16 merged into dev at `1bc39dc7ba542638d023c161da894c6ca47f8248` with reviewed head `c01a9ae05d50fdef80473228b08c4560c8497a09`. Independent source review verified G1–G3; 71/71 tests are agent-reported, not independently rerun; no PR CI workflow runs returned. Forced shutdown timing is verified with fake timers; earlier live SIGINT/SIGTERM evidence remains agent-reported. Acceptance is local only; production and prior open gates are unchanged. Feature 13.02 implementation is not authorized.
