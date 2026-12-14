# V2.03C-U3: Canvas persistence — acceptance report

Spec: `u3-canvas-persistence.spec.md` (row-level evidence in its §13). Commit `355a0cd` (local, unpushed).
Report date: 2026-12-08.

## Acceptance level

| Level | Status | Meaning |
|---|---|---|
| Local implementation | COMPLETE | Code, migration, grants, tests in `355a0cd` |
| Local functional acceptance | **ACCEPTED** (developer, 2026-12-08) | Isolated test database `archloom_diagrams_test` only |
| Development database activation | NOT RUN | Migration not applied to `archloom_diagrams`; needs separate approval (runbook) |
| Integrated acceptance | OPEN | Waits for 13.07a, 13.07b and the port (IG1-IG3), dev activation, U5 browser evidence |
| Production readiness | OUT OF SCOPE | No production or cloud deployment exists for this unit |

## Migration

- `20261208120000_canvas_persistence`, SHA-256 `0d278877d80a147d924dcfd978c1e16a00d604fa0ce922f6553d2bf50de0044a`
  (the checksum Prisma recorded on apply).
- Additive only: 4 tables (`CanvasDocument`, `CanvasSaveOperation`, `CanvasVersion`, `CanvasWriteAuthority`), 5 indexes,
  2 foreign keys, 4 functions, 8 triggers. No existing table, row or constraint changed.
- Applied to `archloom_diagrams_test` only, after an identity check (`archloom_diagrams_test` / `archloom_local`, 3
  earlier migrations) and a `pg_dump -Fc` backup. Schema dumps of `archloom_diagrams`, `archloom` and `archloom_test`
  hash identically before and after: the development database still has 3 migrations and no canvas table.
- Fresh-database apply: NOT RUN.

## Test results

| Suite | Result |
|---|---|
| Diagram Service, `RUN_DATABASE_TESTS=1` (all DB integration suites) | 24/24 suites, 504/504 tests, none skipped |
| `canvas-store.integration.spec.ts` (new) | 10/10 |
| `canvas-routes.spec.ts` (new) | 26/26 |
| canvas-core / canvas-web / tutor-service | 61 / 2 / 33 pass |
| Typecheck, lint, gitleaks | clean, 0 errors and no new warnings, no leaks |

## Write authority and concurrency

All tested with two independent Prisma clients (two connection pools):

- 6 concurrent first saves: 1 saved, 5 `REVISION_CONFLICT` at revision 1; no partial rows.
- 5 racing legacy and canvas first writes of one new project: exactly one side wins each time (project lock in the
  trigger).
- In `CANVAS`, legacy diagram and project-board writes from the other pool fail with `UC001`; chat still saves.
- Transitions: allowed pairs succeed with their preconditions; others `UC005`; `UC006` when the legacy source moved;
  `UC007` rollback refused after a canvas write; `MAINTENANCE` refuses both sides.
- The API role cannot change authority: transition function and direct `INSERT` both `42501`.

## Durable identity

Guaranteed (server floor `CanvasDocument.identity`, merged with `max`, never lowered, never sent to clients):

- A lesson's `next` counter never goes back: a save below the floor is `422 IDENTITY_REGRESSION`, also after reload and
  restore.
- A restore raises each restored lesson's `next` to the floor before storing.
- An id kept from the stored document cannot change kind (`422 IDENTITY_CONFLICT`).

Not guaranteed (limitations):

- That an element id issued earlier, absent now and submitted again names the same object. A full-document save cannot
  tell undo or restore from reuse; avoiding reuse stays the engine's rule.
- Past 5000 lesson keys, the least recently held keys absent from the document and all versions are dropped. They cannot
  be restored after that.

## Least privilege

- The exact API grant list (diagram-store integration) passes with the canvas tables.
- Catalog check: `EXECUTE canvas_authority_init` for the API role only. `canvas_set_authority` is owner only. The cleanup
  role has `SELECT, DELETE` on the four canvas tables and nothing else.
- `canvas_authority_init` is `SECURITY DEFINER` with `search_path = pg_catalog, pg_temp`, no dynamic SQL and
  `REVOKE ALL FROM PUBLIC`.
- Migration-only rows (`LEGACY_ARCHITECTURE` versions, documents with `migratedFrom`): API insert is refused `42501`.
- Launcher preflight with the canvas lists (U3.12): NOT RUN. It is dev-only and the dev migration is not approved.

## Deletion and reconciliation

- A Kafka deletion record removes the document, receipts, versions and authority together with the tombstone, in one
  transaction. Later reads and saves answer `DELETED`; `canvas_authority_init` raises `UC003`.
- The reconciliation dry-run lists canvas-only and authority-only orphans; reconciliation removes both.
- Built `deletion-worker`: with an unknown `projectId` table it exits `UNKNOWN_PROJECT_TABLE` before Kafka; without
  one it stops at `TOPIC_MISSING` and creates no topic. Reconciliation refuses the same way.

## Finding after acceptance (fixed 2026-12-09 in `845ba74`, approved "Yes, add guard")

**A U3 build against a database without the canvas migration.** `deleteProjectRows` and the reconciliation dry-run name
all nine `PROJECT_TABLES`. On a database without the canvas tables (today: the development database) every deletion or
dry-run would fail with `42P01`, and the launcher preflight tolerated the missing tables.

Fix:

- `assertKnownProjectTables` also refuses when a listed table or the tombstone is missing: `MISSING_PROJECT_TABLE`, the
  mirror of U3.W5. The deletion worker treats it as fatal (`FATAL` set), before any Kafka connection. Reconciliation
  refuses the same way.
- Launcher preflight: `--diagram-persistence` refuses to start any application without the canvas tables: "the canvas
  migration and its grants are missing; apply them first (U3 runbook)".

| Check | Result |
|---|---|
| Unit (`canvas-routes.spec.ts`): missing `CanvasVersion` or tombstone | `MISSING_PROJECT_TABLE` |
| DB integration, isolated test DB: `DROP TABLE "CanvasVersion"` in a rolled-back owner transaction | `MISSING_PROJECT_TABLE`; afterwards the check passes again |
| Full DB run `RUN_DATABASE_TESTS=1` | 24/24 suites, 504/504 tests |
| Development database, compiled check, cleanup role, `READ ONLY` transaction, no Kafka | `canvasTables: false` → `MISSING_PROJECT_TABLE` |
| Launcher tests | 14/14. New case `no-canvas`: exit 1, no application started. The fake `activation.ts` gained `canvasDocumentEnabled`; its absence had failed this test since U3 |
| Diagram Service unit, typecheck, lint | 431 pass (73 DB tests skipped without the database); typecheck clean; 2 existing warnings in `board.spec.ts` |

Consequence: from this branch, `npm run dev:archloom -- --local --diagram-persistence` does not start until the dev
canvas migration is approved and applied. The pre-U3 development stack was stopped on 2026-12-09 (see below).

## Security item: development signing key (2026-12-09, approved)

The Diagram Service's development signing key had been printed into local tool output during U3 (local only, never
sent anywhere). It was rotated, and the services holding the old key were stopped. No value was printed.

- **Purpose:** the Diagram Service signs a token for every Project Service access check
  (`/internal/v1/diagram-access/resolve`). The Project Service trusts only `DIAGRAM_SERVICE_PUBLIC_KEYS`. The Tutor and
  Notification services have their own pairs, which were not changed.
- **Rotation:** new 3072-bit pair, ID `local-development-diagram-8b359a86` (public fingerprint `bc0bd95e930d`), in the
  git-ignored `apps/diagram-service/.env.local`. `apps/express-api/.env.local` trusts only it. The old ID
  (`…59363d08`, fingerprint `c0ccac32576b`) is in no env file, and the old private key was destroyed after rotation.
- **Running processes:** the development launcher (started 17:44 with `--diagram-persistence`) was stopped with SIGINT.
  Every application process exited in 3 s. Postgres, Kafka and Redis containers (same IDs, healthy) and both volumes
  were kept; `archloom:stop` was not used, because it also stops containers. Not restarted: verification did not need
  it.
- **Verification** (temporary Project Service from the same build on `[::1]:3011`, read-only, then stopped):

| Check | Before shutdown | After shutdown |
|---|---|---|
| New key, owner WRITE / READ | 200 OWNER | 200 OWNER |
| New key, unknown project / non-member | 404 | 404 |
| Old key (old ID / new ID) | 401 / 401 | old key destroyed; an untrusted key under the old ID / the new ID: 401 / 401 |
| No token | 401 | 401 |
| Tutor authorization (own key) | OWNER | OWNER |

- **Remaining:** two local Claude session transcripts contain private-key header text; no complete key could be
  extracted from them. Any copy of the old key is untrusted anyway.

## Reliability gates (MR10)

| Gate | State | Effect on U3 |
|---|---|---|
| IG1 13.07a authorization client deadline | Spec approved (PR #54); implementation in its own branch and PR #52; not merged into this branch | Required before integrated acceptance |
| IG2 13.07b reconciliation client deadline | Spec approved (PR #55); implementation not started | Required before integrated acceptance |
| IG3 port into `libs/service-auth` | Not started | Mechanical: U3 does not edit `access-client.ts` |

## Local commit inventory

Branch `feature/magic-canvas-integration`, ahead of `origin/feature/magic-canvas-integration` (PR #56). Nothing pushed.

| Commit | Unit |
|---|---|
| `dbeb60e` | P1 architecture nodes on the Magic Canvas |
| `04ad9b9` | P2 snapshot adapter |
| `b85d7a5` | canvas-core: remove runtime design-token dependency |
| `129a274` | U1 canonical canvas document and lesson identities |
| `2e67df5` | U2 engine on the document |
| `355a0cd` | **U3 canvas persistence and write authority** |
| `f2fe042` | Docs: engineering standards in their own context file |
| `845ba74` | U3 follow-up: `MISSING_PROJECT_TABLE` guard and launcher preflight; this report; U4 spec draft |

Uncommitted on purpose: P3 design-mode work (`apps/next-app/*`, `libs/canvas-web/*`, P3 specs).

## Deferred

- Save parses the whole stored document (a possible optimisation).
- Fresh-database apply.
- Preflight against dev (U3.12).
- A check through a real member role with inherited privileges.
- Runbook step: stop pre-U3 deletion workers before the dev migration.

Benchmark (reference for U5, not a gate): 40 lessons (791.6 KiB): save median 167 ms / p95 196 ms; load 77 / 100 ms.
