# V2.03C-U3: Canvas persistence in the Diagram Service (spec)

## Metadata

- Parent: `unified-canvas-document.spec.md` (§4 schema, §5 API, §7 versions, §8 security, §9 write authority, §12 U3,
  §13 A2, A6, A8-A16, U3.W1-W5, MR8-MR13). Builds on U1 (`129a274`, contract and `checkCanvasDocument`) and U2
  (`2e67df5`, `CanvasSession`).
- Status: **ACCEPTED (2026-12-08)** on the isolated test database (§13); local commit, unpushed. Dev database: migration not applied. U3-Q1..Q7 approved with the amendments in
  §0. STRICT workflow: no migration execution, no dev database change, no dependency, no paid AI call, no U4, no
  commit, push or merge. The DB integration suites run only after the migration is separately approved (§13).
- Size: L (about 1,800-2,400 lines including the DB integration suites). Data change: **schema, additive only** (new
  tables, functions, triggers and grants; no existing table, row or constraint changes). One existing service, no new
  microservice. Host (`apps/next-app`): unchanged (it adopts `/canvas` in U5).

## Objective

The Diagram Service stores one `CanvasDocument` per project with the same guarantees as `/diagram` and `/board` today:
live authorization, atomic revisions with optimistic concurrency, idempotent saves, bounded transactions, least-privilege
roles proven by preflight, and deletion under the project tombstone. Added: immutable whole-document versions (and the
labelled legacy architecture-only kind U4 will fill), a database-enforced **visual write authority** per project, so
legacy and canvas visual writes can never both be open, and **durable identity** so a restore never lets a lesson key or
element id be issued twice.

## 0. Approved decisions and amendments (2026-12-08)

The developer's approval ("U2 Closure and U3 Implementation Approval") supersedes the draft text below where they differ:

| Item | As implemented |
|---|---|
| U3-Q1 | Own table `CanvasWriteAuthority` (no FK: the state exists before and without a document) |
| U3-Q2 | `SECURITY DEFINER` only where a privilege boundary is needed: `canvas_authority_init` (new project). Fixed `search_path = pg_catalog, pg_temp`, every object schema-qualified, no dynamic SQL, `REVOKE ALL ... FROM PUBLIC`, `EXECUTE` granted to the API role only. Inside it `current_user` is the owner, so the caller is `session_user` (runtime roles log in directly) and must hold `INSERT` on `CanvasDocument` itself or through an inherited role (`has_table_privilege`). The trigger `canvas_visual_write` is `SECURITY INVOKER` (checks the real writer); `canvas_set_authority` is `SECURITY INVOKER`, owner only (no grant, plus an owner check) |
| U3-Q3 | Floor on the row, with corrected guarantees (§5): it proves counters never go back and kept ids keep their kind; it cannot prove that a retired element id was not reissued (a full-document save cannot tell undo/restore from reuse) |
| U3-Q4 | `restoreArchitecture` in canvas-core |
| U3-Q5 | Isolated test database only; migration execution is a separate approval (§13) |
| U3-Q6 | `/canvas` mounted only with `ARCHLOOM_CANVAS_DOCUMENT=1` (default off; any other value stops startup; requires `DIAGRAM_PERSISTENCE`) |
| U3-Q7 | Rollback boundary: `CANVAS→LEGACY` only while `revision = baseRevision` and no `CANVAS` version exists |
| Errors | SQLSTATE class `UC` (not `AL`): UC001 legacy visual writes closed, UC002 canvas writes closed, UC003 project deleted, UC004 legacy project must be migrated first, UC005 transition not allowed, UC006 legacy source changed since migration, UC007 canvas written (no rollback); 42501 for privilege refusals |
| Migration-only rows | A `LEGACY_ARCHITECTURE` version, or a `CanvasDocument` inserted with `migratedFrom`, only by the owner (trigger, 42501) |
| Parsing order | Envelope (keys, UUID, revision, schema version) → authorization → full document check → transaction. Supersedes "parse and hash before the access check" (§4): an unauthorized caller never costs a full parse |
| 4 MiB | Applies to the whole request body (JSON parser, `inflate: false`) and again to the stored canonical text |
| Retries | Receipts replay the committed answer, including an architecture restore's `removed` list (`CanvasSaveOperation.result`); 24 h / 1000 per project as boards |
| Deletion | One `PROJECT_TABLES` list and `deleteProjectRows` for Kafka deletion and reconciliation; the startup table check reads `pg_catalog` (information_schema hides tables the role cannot see); dry-run covers canvas-only and authority-only projects |
| Old workers | A worker built before U3 does not know the canvas tables: the runbook stops every pre-U3 deletion worker before the migration is applied, and starts only U3 builds after it |
| Evidence | Concurrency from independent connections (two Prisma clients), direct SQL privilege attempts per role, trigger refusals as SQLSTATEs |

## 1. Today (read 2026-12-08)

| Area | Code | Reused as |
|---|---|---|
| Transactions | `diagram-store.ts`: `guardedTransaction` (proves database and role, clean transaction, `transaction_timeout` 3 s, ReadCommitted), `TRANSACTION_BOUNDS` | unchanged |
| Locking | `lockProject` (advisory lock `archloom:diagram-project:v1:`, exclusive for writes, shared for reads, tombstone checked) | unchanged; the authority triggers take the same lock |
| Saves | `board-store.ts`: receipt replay before the revision check, compare-and-increment, first insert at `expectedRevision 0`, receipts pruned (1000 / 24 h) | same shape in `canvas-store.ts` |
| Fingerprint | `boardFingerprint` (SHA-256 of a JSON array) | `canvasFingerprint(['SAVE_CANVAS', …])` over the **canonical** document text |
| Versions | `diagram-store.ts` `createVersion`, `listVersions`, `getVersion`, `restore`; cap 50; immutable trigger | same, plus `kind` and identity floor |
| Routes | `board-routes.ts`: `prepare` (parse and hash before access), `projectAccess`, `failWith`, `requestFault`, 503 on store errors | `canvas-routes.ts`, same pattern |
| Validator | `canvas-document.ts` (U1): `checkCanvasDocument` → 413 / 422 + reason + path / 503 `FORMAT_TOO_NEW` | the authority for PUT and stored reads |
| Deletion | `deletion-store.ts` and `reconciliation.ts` each repeat the same five `DELETE` statements | one shared `deleteProjectRows` (§6) |
| Reconciliation | `reconciliationDryRun`: `Diagram ∪ Board` | adds `CanvasDocument`, `CanvasVersion`, `CanvasWriteAuthority` |
| Preflight | `tools/dev-archloom.cjs` `prepareDiagramPersistence`: required privileges, `EXCESS_PRIVILEGE`, column UPDATE lists, migration state | new tables, functions and columns added to its lists |
| Grants | `prisma/runtime-grants-{dev,test}.sql` | new tables added, same rules |

Not present today: a check that a worker knows every project table (MR11); any write-authority state.

## 2. Schema (one additive migration `2026121xxxxxxx_canvas_persistence`)

| Table | Columns and constraints |
|---|---|
| `CanvasDocument` | PK `projectId` UUID; `document` JSONB; `schemaVersion` INT CHECK `= 1`; `revision` INT CHECK `>= 1`; `createdAt`, `updatedAt` TIMESTAMPTZ(3); `updatedBy` CHECK user id; `migratedFrom` JSONB NULL (U4 writes it: legacy revisions and offset); `identity` JSONB NOT NULL DEFAULT `'{}'` (§5). Last-resort CHECK: `document` object, `format = 1`, `elements`/`frames`/`lessons` arrays (request validation is stricter) |
| `CanvasSaveOperation` | PK `(projectId, operationId)`; `actorId`, `requestHash` (hex 64), `revision`, `committedAt`; unique `(projectId, revision)`; FK RESTRICT to `CanvasDocument`; same pruning as boards |
| `CanvasVersion` | `id` UUID PK; `projectId`; `versionNumber` (unique per project); `sourceRevision`; `name` (1-100, trimmed); `document` JSONB; `schemaVersion`; `kind` CHECK `IN ('CANVAS','LEGACY_ARCHITECTURE')`; `legacyVersionId` UUID NULL UNIQUE; `createdBy`, `createdAt`; `operationId`, `requestHash` (unique `(projectId, operationId)`); immutable trigger (as `DiagramVersion`) |
| `CanvasWriteAuthority` | PK `projectId`; `state` CHECK `IN ('LEGACY','FROZEN','CANVAS','MAINTENANCE')`; `baseRevision` INT NULL; `changedAt`; `changedBy` TEXT; `reason` TEXT (fixed codes) |

`Board` (chat and project scope), `Diagram*` and the deletion tables are not altered; only triggers are added to
`Diagram`, `DiagramVersion` and `Board` (§3).

## 3. Visual write authority (U3.W1-W5, MR12, MR13)

States and what they allow are those of the architecture spec §9 (no row = `LEGACY`). Enforcement lives **in the
database**, so every service instance, worker and stale deployment obeys it:

- **Triggers** `BEFORE INSERT OR UPDATE` on `Diagram`, `DiagramVersion`, `Board` (only `scope = 'project'`; chat rows are
  never checked), `CanvasDocument` and `CanvasVersion` call one function `canvas_visual_write(projectId, side)`. It takes
  the project advisory lock (re-entrant for callers that already hold it), reads the authority row and raises SQLSTATE
  `UC001` (legacy refused) or `UC002` (canvas refused) with a fixed message (§0). `DELETE` is never checked: the deletion
  transaction must always work.
- **New-project path (U3.W4)**: a canvas write with no authority row is allowed only when the project has no `Diagram`
  row and no `Board` project-scope row; the function then inserts `CANVAS` (`baseRevision` NULL, reason `NEW_PROJECT`)
  in the same transaction. With legacy rows and no authority row it raises `UC004` (the project must be migrated, U4).
- **Transitions (U3.W3)** only through `canvas_set_authority(projectId, from, to, reason)`, executable by the migration
  role alone: `LEGACY→FROZEN` (records `baseRevision` later at insert), `FROZEN→LEGACY`, `FROZEN→CANVAS`,
  `CANVAS→MAINTENANCE`, `MAINTENANCE→CANVAS`, and `CANVAS→LEGACY` only while `CanvasDocument.revision = baseRevision`
  and no `CANVAS` version exists (Q8). Anything else raises. In `FROZEN`, canvas inserts are allowed only to the
  migration role (U4's revision-1 insert), which also sets `baseRevision`.
- **Privileges**: the API role gets `SELECT` on `CanvasWriteAuthority` and nothing else on it; the trigger function is
  `SECURITY DEFINER` (owner: migration role, fixed `search_path = pg_catalog, public`) so the new-project insert works
  without granting `INSERT` to the API role (decision U3-Q2). The cleanup role gets `SELECT, DELETE`.
- **Routes**: a legacy store that receives `UC001` answers 409 `LEGACY_READ_ONLY`; the canvas store reads the state under
  the project lock and answers 409 `CANVAS_READ_ONLY` with it (UC002/UC004 from the trigger map to the same). `GET
  /canvas` returns `authority: { state: NEW | LEGACY | FROZEN | CANVAS | MAINTENANCE, writable }` (never `reason`) so U5
  can show read-only; `NEW` = no row and no legacy rows. Service flags (`ARCHLOOM_CANVAS_DOCUMENT`) only mount routes; they never grant writes.

## 4. Store and routes

`canvas-store.ts` (same shape as `board-store.ts`), `canvas-routes.ts` (same shape as `board-routes.ts`), mounted in
`service.ts` beside the others, behind `ARCHLOOM_CANVAS_DOCUMENT` (default off; U3-Q6).

| Route | Access | Request → answer |
|---|---|---|
| `GET /api/projects/:id/canvas` | READ | `{ schemaVersion, revision, document, updatedAt, authority }`; no row: revision 0, `EMPTY_DOCUMENT` |
| `PUT /api/projects/:id/canvas` | WRITE | `{ operationId, expectedRevision, schemaVersion, document }` → `{ operationId, revision, updatedAt }`; 409 `REVISION_CONFLICT` + `currentRevision`; 409 `IDEMPOTENCY_KEY_REUSED`; 409 `CANVAS_READ_ONLY`; 422 reason + path; 413; 503 |
| `GET …/canvas/versions` | READ | metadata incl. `kind`, newest first |
| `GET …/canvas/versions/:vid` | READ | metadata + `document` |
| `POST …/canvas/versions` | WRITE | `{ operationId, expectedRevision, name }` → 201 metadata; 409 `VERSION_LIMIT_REACHED` (50 `CANVAS`), `CANVAS_NOT_SAVED`, conflict |
| `POST …/canvas/versions/:vid/restore` | WRITE | `{ operationId, expectedRevision }` → `{ revision, updatedAt, removed? }` (§5) |

- Body limit 4 MiB (`CANVAS_LIMITS.bytes`) at the JSON parser and again on the canonical text; `inflate: false`.
- Envelope before the access check, the document after it (§0); the fingerprint is computed from the checked text.
- Stored: the canonical text from `checkCanvasDocument`. Read: stored `schemaVersion` or `format` newer than known → 503
  (fail closed); older formats upgraded in memory by the same function, written back only by a client save.
- Atomicity (A8): one PUT is one transaction and one revision; no partial document can be stored (one row, one
  statement).
- Fingerprint: `['SAVE_CANVAS', actorId, projectId, operationId, expectedRevision, schemaVersion, canonicalText]`, so
  key order or whitespace never turns a retry into `IDEMPOTENCY_KEY_REUSED`.
- Chat: `/board/chat` unchanged; no canvas response or version ever reads `Board` (A12).

## 5. Versions, restore and durable identity

- Numbering: one sequence per project across kinds (`max + 1`); 50 `CANVAS` versions, refused at the cap as today;
  `LEGACY_ARCHITECTURE` rows (written only by U4) are not counted.
- `CANVAS` restore replaces the whole document (new revision, receipt), after applying the identity floor below.
- `LEGACY_ARCHITECTURE` restore replaces only component instances and connections (elements without `of` of kind
  `node`, and arrows/lines whose `start`/`end` are nodes): every other element, frame and lesson stays. A connection
  whose end disappears goes with it and is listed in `removed`; an element referenced by a lesson (`of`, `show`) is
  never removed. Implemented as a pure canvas-core function `restoreArchitecture(doc, versionDoc)` with Jest tests; the
  store only calls it. U3 tests it with fixture rows inserted by the test harness (real rows arrive in U4).
- **Durable identity (U2 G4 carried forward)**: `CanvasDocument.identity` is a server-maintained floor
  `{ v: 1, lessons: [[key, highestNext, lastRevisionHeld]] }` (canvas-core `identity.ts`), merged with `max` on every
  successful save and restore, never lowered, never sent to or by clients. Bounded to 5000 keys: past it, keys held least
  recently and absent from the document and every version are dropped (they cannot be restored any more). A save is refused 422 `IDENTITY_REGRESSION` when a lesson's `next` is below its floor (a new lesson cannot
  reuse a retired key, and an old one cannot re-issue ids). A restore raises each restored lesson's `next` to the floor
  before it is stored. U2's in-session counters stay; this makes the rule hold across reloads, devices and history
  eviction. A save that changes the kind of an id kept from the stored document is refused 422 `IDENTITY_CONFLICT`.
  **Not guaranteed** (approval correction): that an element id issued earlier, absent now and submitted again names the
  same object; avoiding reuse remains the engine's rule (ids only from counters, counters raised on restore).
- Versions are immutable (trigger); deletion removes them with the project.

## 6. Deletion, reconciliation and workers (A13, MR11)

- One list `PROJECT_TABLES` (child-first: receipts and versions before documents, `CanvasWriteAuthority` last) and one
  `deleteProjectRows(tx, projectId)` used by both `deletion-store.ts` and `reconcileMissingProject`; the tombstone
  insert and lock order stay as today. The result shape stays `{ diagrams, versions, receipts }` (no consumer change).
- Reconciliation dry-run scans `Diagram ∪ Board ∪ CanvasDocument ∪ CanvasVersion ∪ CanvasWriteAuthority`.
- **Worker table check (U3.W5)**: at start the deletion worker and the reconciliation entry query
  `pg_catalog` for every `public` table with a `projectId` column and refuse to start (fatal, no offset
  committed) if any is not in `PROJECT_TABLES`. An older build therefore stops instead of leaving canvas rows behind.

## 7. Roles, grants and preflight (A16, MR8)

| Role | `CanvasDocument` | `CanvasSaveOperation` | `CanvasVersion` | `CanvasWriteAuthority` |
|---|---|---|---|---|
| API (`archloom_diagrams_dev` / test) | SELECT, INSERT, UPDATE (`document`, `schemaVersion`, `revision`, `updatedAt`, `updatedBy`, `identity`) | SELECT, INSERT, DELETE (pruning) | SELECT, INSERT | SELECT; EXECUTE `canvas_authority_init` only |
| Cleanup | SELECT, DELETE | SELECT, DELETE | SELECT, DELETE | SELECT, DELETE |
| Migration (`archloom_local`) | owner (DDL); `canvas_set_authority`; U4 inserts | | | |

No new role. `runtime-grants-{dev,test}.sql` gain these lines (the dev file now needs the U3 migration first);
`prepareDiagramPersistence` checks the canvas tables, `CANVAS_UPDATE_COLUMNS` and effective `EXECUTE` (API role:
`canvas_authority_init` yes, `canvas_set_authority` no; cleanup role: neither) **where the canvas migration exists**, and
refuses `ARCHLOOM_CANVAS_DOCUMENT=1` where it does not. Preflight changes nothing.

## 8. Reliability gates 13.07a and 13.07b (MR10)

- 13.07a (access-client deadlines and reader release, moved to `libs/service-auth`) and 13.07b remain required before
  U3's **integrated** acceptance (IG1, IG2). U3 does not edit `access-client.ts`, so the port of the second-merged
  track (IG3) stays mechanical. U3's local acceptance (Jest + DB integration) does not wait for them.
- The DB integration suites (`*.integration.spec.ts`; 3 suites skip today without the database) must run and pass in U3
  (`RUN_DATABASE_TESTS=1`, isolated `archloom_diagrams_test`, both roles), plus the new canvas suites.

## 9. Acceptance criteria (DoD)

| ID | Criterion | Method |
|---|---|---|
| U3.1 | Migration is additive: diff of the schema before/after shows only new tables, functions, triggers; applies on a fresh and on the existing test database; Prisma migration state clean | migrate + `\d` diff |
| U3.2 | GET/PUT round trip: no row → revision 0 empty; first save at 0; reload equals the canonical text | DB integration |
| U3.3 | Concurrency (A8): two writers at the same revision → one 200, one 409 with `currentRevision`; no partial row | DB integration, parallel |
| U3.4 | Idempotency (A9): lost response replays the receipt (same revision); same key, different body → `IDEMPOTENCY_KEY_REUSED`; reordered keys replay | DB integration |
| U3.5 | Validation (A6): self-loop, duplicate connection, missing end or port, unknown kind, over limits → 422 reason + path; > 4 MiB → 413; newer format stored → 503 | routes spec + integration |
| U3.6 | Authorization (A11): Viewer GET 200, PUT/versions/restore 403; non-member 404; revoked member refused on the next request; no cache | routes spec |
| U3.7 | Versions (A10): create, list with `kind`, detail, 50 cap, numbering across kinds, immutable (UPDATE refused) | DB integration |
| U3.8 | `CANVAS` restore replaces the document, new revision, receipt; `LEGACY_ARCHITECTURE` restore keeps lessons, drawings and AI content, removes dangling connections and lists them | Jest (`restoreArchitecture`) + integration |
| U3.9 | Durable identity: save with `next` below the floor → 422; restore raises `next`; floor survives reload and version restore; never sent to clients | DB integration |
| U3.10 | Chat isolation (A12): no `/canvas` response or version contains chat; chat writable in every authority state | integration |
| U3.11 | Deletion (A13): Kafka deletion and reconciliation remove canvas rows with the tombstone in one transaction; dry-run lists canvas-only orphans | DB integration |
| U3.W1 | Authority table and function exist; states and checks as §3 | integration |
| U3.W2 | In every state only the allowed side writes, enforced by triggers **from two service instances** (two Prisma clients), legacy stores answer `LEGACY_READ_ONLY`, canvas `CANVAS_READ_ONLY` | DB integration |
| U3.W3 | Every allowed transition succeeds, every other raises; `CANVAS→LEGACY` accepted before and refused after a meaningful canvas write (save or `CANVAS` version); API role cannot call the transition function | DB integration |
| U3.W4 | New project: first canvas write records `CANVAS`; refused when legacy rows exist and no authority row | DB integration |
| U3.W5 | Deletion worker and reconciliation refuse to start when a `projectId` table is unknown to them | integration (temporary table in the test DB) |
| U3.12 | Least privilege (A16): preflight passes; each excess privilege (temporary grant in the test DB) is detected | preflight |
| U3.13 | Existing suites unchanged: diagram-service unit and **all** DB integration suites (none skipped), tutor-service, canvas-core, next-app | Nx + `RUN_DATABASE_TESTS=1` |
| U3.14 | Compiled runtime: plain `tsc` output of diagram-service starts and serves `/canvas` with canvas-core resolved (MR3) | build + smoke |
| U3.15 | Lint, typecheck, no new warnings; files only from §11; gitleaks clean | Nx + diff + gitleaks |
| U3.B1 | Save and load timing of the 40-lesson document through the store (median, p95, host load), as a reference for U5 | tool |

Browser evidence (A4, A17, A22) is U5; migration verification (U4.V1-V3) is U4.

## 10. Decisions for review

| ID | Question | Recommendation |
|---|---|---|
| U3-Q1 (P-Q9) | Authority in its own table `CanvasWriteAuthority`, or a column of `CanvasDocument` | Own table: the state must exist before and without the canvas row (`FROZEN`, pre-write rollback) |
| U3-Q2 | Trigger function `SECURITY DEFINER` (owned by the migration role, fixed `search_path`) for the new-project insert, or grant `INSERT` on the authority table to the API role | `SECURITY DEFINER`: the API role never writes authority directly; the function body is small, fixed and tested |
| U3-Q3 | Durable identity as a server floor `identity` on `CanvasDocument` (lesson keys only), or a separate ledger table of every issued id | Floor on the row: lesson keys and counters are where reuse can happen; other ids are unique by construction; no extra table or write amplification |
| U3-Q4 | `restoreArchitecture` in canvas-core (shared, pure) or in the service | canvas-core: the browser preview of a legacy restore (U5) and the service must agree |
| U3-Q5 | Where U3's migration is applied | Isolated test database (`archloom_diagrams_test`) during U3 for the integration suites; the dev database only in a separately approved activation step (runbook), as for 13.07 and unit 05 |
| U3-Q6 | Mount `/canvas` routes always (writes still governed by authority) or only behind `ARCHLOOM_CANVAS_DOCUMENT` | Behind the flag (default off) in U3; U5 turns it on locally |
| U3-Q7 | `CANVAS→LEGACY` "meaningful write" = any successful canvas save or `CANVAS` version after the migration insert; or a semantic diff | Any successful write (revision > `baseRevision`) or version: simple, checkable in SQL, conservative (Q8) |

## 11. Files

| File | Change |
|---|---|
| `apps/diagram-service/prisma/migrations/2026121xxxxxxx_canvas_persistence/migration.sql` | new (§2, §3) |
| `apps/diagram-service/prisma/schema.prisma`, `src/generated/*` | models for the new tables (generated) |
| `apps/diagram-service/prisma/runtime-grants-{dev,test}.sql` | grants (§7) |
| `apps/diagram-service/src/canvas-store.ts`, `canvas-routes.ts` | new |
| `apps/diagram-service/src/canvas-document.ts` | fingerprint helper beside the check |
| `apps/diagram-service/src/project-tables.ts` | new: `PROJECT_TABLES`, `deleteProjectRows`, table check |
| `apps/diagram-service/src/deletion-store.ts`, `reconciliation.ts`, `deletion-worker.ts` | use the shared list; table check at start (worker: fatal `UNKNOWN_PROJECT_TABLE`) |
| `apps/diagram-service/src/diagram-routes.ts`, `board-routes.ts`, `guards.ts` | map `UC001` to `LEGACY_READ_ONLY` (and `UC003` to 404); no store change |
| `apps/diagram-service/src/main.ts`, `activation.ts` | `canvasDocumentEnabled`, mount behind the flag |
| `libs/canvas-core/src/lib/restore.ts` (+ spec) | `restoreArchitecture` |
| `tools/dev-archloom.cjs` | preflight lists and checks |
| tests | `canvas-store.integration.spec.ts` (store, authority, privileges, deletion, table check), `canvas-routes.spec.ts` (routes, flag, SQLSTATE mapping, table list), `libs/canvas-core/src/lib/check-restore-identity.spec.ts`; adjusted: `diagram-store.integration.spec.ts` (exact grant list gains the canvas tables), `canvas-document.spec.ts` (option-A import rule now covers three files) |

Not touched: `access-client.ts` (13.07a), `Board` chat paths, `apps/next-app`, `apps/tutor-service`, U1 contract.

## 12. Risks

- **Triggers on hot tables**: one indexed lookup and an advisory lock already held by the caller; measured in U3.B1.
- **SECURITY DEFINER**: a definer function is a privilege boundary; mitigated by fixed `search_path`, no dynamic SQL,
  `REVOKE ALL … FROM PUBLIC`, and a test that the API role cannot change authority.
- **New-project race**: two first writes (legacy and canvas) of one project are serialized by the project lock inside
  the trigger; tested with two clients.
- **Old workers**: a worker built before U3 would not delete canvas rows; the table check only protects builds from U3
  on. Mitigation: U3 ships before any canvas row exists, and the runbook stops older workers first.
- **Floor rejection** (`IDENTITY_REGRESSION`) could surprise a client with an old snapshot; U2's session raises its own
  counters on restore, so a current client never sends one; U5 shows "reload" if it happens.
- Size L; persistence and concurrency: STRICT, each DB step separately approved.

## Out of scope

U4 migration tool and freeze runs, U5 client adoption and browser evidence, U6 cutover, Redis caching, real-time
collaboration, dropping or altering legacy tables (P5).

## 13. Implementation and database evidence (2026-12-08)

Database step (developer approval "Yes, test DB only"): `archloom_diagrams_test` only. Identity `archloom_diagrams_test` /
`archloom_local` checked first; 3 earlier migrations recorded; backup `pg_dump -Fc` (8 tables with data, 0600, scratchpad);
`prisma migrate deploy` applied `20261208120000_canvas_persistence`, recorded checksum
`0d278877d80a147d924dcfd978c1e16a00d604fa0ce922f6553d2bf50de0044a`; `runtime-grants-test.sql` applied. The test API
role's password was reset (developer's choice) and stored only in the git-ignored `.env.test.local`. Schema dumps of
`archloom_diagrams`, `archloom` and `archloom_test` hash identically before and after; `archloom_diagrams` keeps 3
migrations and no canvas table.

| ID | Status | Evidence |
|---|---|---|
| U3.1 | PASS (test DB) | applies on the existing test DB; offline `prisma migrate diff` = 4 tables, 5 indexes, 2 FKs; functions `canvas_authority_init` (definer), `canvas_set_authority`, `canvas_visual_write`, `canvas_version_immutable` with `search_path=pg_catalog, pg_temp`; 8 triggers. Fresh-database apply: NOT RUN |
| U3.2, U3.W4 | PASS | first save records `CANVAS`/`NEW_PROJECT`; reload equals the canonical text; no identity or migration source in answers; legacy project refused (store `READ_ONLY LEGACY`, direct SQL `UC004`); 5 racing legacy/canvas first writes from two pools: exactly one side wins each time |
| U3.3 | PASS | 6 concurrent first saves from two Prisma clients: 1 saved, 5 conflicts at revision 1; then 2 at revision 1: one each; no partial rows |
| U3.4 | PASS | replay, reordered keys replay, changed body or other actor `IDEMPOTENCY_KEY_REUSED`; receipts pruned past 1000 revisions |
| U3.5, U3.6 | PASS | routes spec (26) |
| U3.7 | PASS | kind in metadata, numbering across kinds, 50 `CANVAS` cap ignoring the legacy row, UPDATE refused (API 42501, owner trigger P0001), API insert of a `LEGACY_ARCHITECTURE` row 42501 |
| U3.8 | PASS | `CANVAS` restore; legacy restore keeps lessons and lesson elements, removes node and learner arrow, retry returns the same `removed` |
| U3.9 | PASS | below floor `IDENTITY_REGRESSION`; restore raises `next` to the floor; still refused after reload and restore; floor stored `[key, next, revision]` |
| U3.10 | PASS | in `CANVAS` legacy diagram and project board writes `UC001` (another pool), chat save succeeds, no chat in `/canvas` |
| U3.11 | PASS | Kafka-record deletion removes document, receipts, versions and authority with the tombstone; later reads/saves `DELETED`; `canvas_authority_init` `UC003`; dry-run lists canvas-only and authority-only projects; reconciliation removes both |
| U3.W1, U3.W3 | PASS | API role: transition function and authority INSERT 42501; owner transitions with preconditions (UC005 no migrated document, UC006 legacy moved on, UC007 after a canvas write, rollback allowed before it), MAINTENANCE refuses both sides, invalid pairs UC005, invalid reason 22023. Catalog: EXECUTE `canvas_authority_init` API only; cleanup role SELECT, DELETE on the 4 canvas tables |
| U3.W5 | PASS | built `deletion-worker` (cleanup role): with a temporary `projectId` table it exits `UNKNOWN_PROJECT_TABLE` before Kafka; without it passes the check and stops at `TOPIC_MISSING` (no topic created); table dropped. Reconciliation refuses too (integration) |
| U3.12 | PARTIAL | exact API grant list (diagram-store integration) passes with the canvas tables; preflight is dev-only and the dev migration is not approved: NOT RUN |
| U3.13 | PASS | `RUN_DATABASE_TESTS=1`: 24/24 suites, 504/504 tests, none skipped (all existing DB suites pass with the triggers); canvas-core 61, canvas-web 2, tutor-service 33 |
| U3.14 | PASS | plain `tsc` output: `/canvas` 401 without session, canvas-core resolved; the built worker runs (above) |
| U3.15 | PASS | typecheck clean; lint 0 errors, no new warnings; gitleaks clean |
| U3.B1 | MEASURED | 40 lessons (2319 elements, 93 frames, 791.6 KiB): first save 255 ms; save median 167 ms, p95 196 ms; load median 77 ms, p95 100 ms; route document check median 49 ms, p95 76 ms; host load 5.0/5.4/7.0. Reference for U5, not a gate |

Defect found and fixed during the run: the integration fixture used reason `U3_TEST`, which the function correctly refuses
(digits are not allowed): test fixture changed to `UNIT_TEST`; no product change.
