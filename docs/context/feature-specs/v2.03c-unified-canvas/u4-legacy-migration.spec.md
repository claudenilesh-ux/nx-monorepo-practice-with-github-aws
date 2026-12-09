# V2.03C-U4: Legacy to canvas migration (spec)

## Metadata

- Parent: `unified-canvas-document.spec.md` §6 (strategy), §7 (versions), §9 (write authority and cutover), §13 A1, A2,
  U4.V1-V3, decisions Q2, Q4-Q8. Builds on U1 (`129a274`: contract, compiler, namespaces), U2 (`2e67df5`) and U3
  (`355a0cd`: canvas tables, write authority, `restoreArchitecture`, `deleteProjectRows`).
- Status: **SPECIFICATION APPROVED (decisions U4-Q1 to Q7 approved by the developer, 2026-12-09: "Approve Q1–Q7").**
  **Implemented 2026-12-09 (authorized); ACCEPTED for local completion 2026-12-09, incl. the U4.8 rehearsal.** Evidence:
  `u4-legacy-migration.report.md`. STRICT: persistence, migration, concurrency, authorization. Each further database
  step (dev copy rehearsal U4.8, dev database) needs its own approval.
- Size: M-L (about 1,200-1,600 lines including tests). Data change: **rows in the new canvas tables only**. Legacy
  rows are never modified. No schema change, no new role, no dependency, no new service.
- Prerequisite met (2026-12-09, `845ba74`): U3 builds refuse to run the deletion worker, reconciliation and the
  launcher's persistence profile against a database without the canvas tables (`MISSING_PROJECT_TABLE`).
- Developer requirements (2026-12-09 message), each mapped in §10: read-only dry-run by default; deterministic
  conversion; preserve components, ids, connections; preserve learner edits, drawings, lesson frames, semantic items,
  animations, reveal references; preserve legacy version history with architecture-only restore; detect identity
  collisions and unsupported content; overlap-offset rule; verify before writing; project lock and tombstone; and
  "respect database-enforced visual write authority throughout the migration lifecycle", with its ten rules (developer
  clarification, 2026-12-09), specified in §2a.

## Objective

A one-shot tool turns each project's legacy rows (`Diagram`, its `DiagramVersion`s, `Board` scope `project`) into one
verified `CanvasDocument` at revision 1 plus `LEGACY_ARCHITECTURE` versions. The result is exactly what users see today,
nothing is dropped silently, and running it twice changes nothing. By default it only reads and reports.

## 1. Today (read 2026-12-09)

| Need | Existing code | Use in U4 |
|---|---|---|
| Legacy board scene as users see it | `Session` load + `aiScene()` + `scene()` with `Edits` (`session.ts:121-153, 197-199`) | Run once per project, headless |
| Lesson compile with owner tags, groups, `intro`/`show`, items, frames | `compile.ts` `build()` (internal). Temporary ids are `p<page>-<n>`: today's AI id is `<key>` + that temporary id | Export a `migrateLesson` that reuses `build()` with the id map `tmp → <key><tmp>` (no second builder) |
| Architecture from a snapshot | P2 `fromSnapshot` (`apps/next-app/src/app/editor/canvas-mapper.ts:12`), browser only | Moved to canvas-core (pure); next-app imports it from there |
| Node and edge style | `NODE_STYLE` (`Whiteboard.tsx:42`), `LOOK` (`design-canvas.tsx:19`) | One canvas-core constant used by placement and migration (U4-Q2) |
| Contract | `parseCanvasDocument`, `serializeCanvasDocument`, `fingerprint`, `CANVAS_LIMITS` | Authority for V2 and V3 |
| Store safeguards | `guardedTransaction`, `lockProject` (exclusive, tombstone checked), `expectedIdentity` | Same for every write |
| Authority | `canvas_set_authority` (owner only), FROZEN insert rule, UC001-UC007 | The tool runs as the owner (migration role) |
| Architecture-only restore | `restoreArchitecture` (U3, tested with fixture rows) | Exercised on real migrated rows |
| Dry-run entry pattern | `reconciliation-dry-run.ts` (Nx target, JSON line output) | Same shape |

## 2. Modes and roles

| Mode | Default | Database access | Writes |
|---|---|---|---|
| `dry-run` | **yes** | `BEGIN READ ONLY` per project, as the **API role** (never the owner) | none: the database refuses any write, and the API role could not write a migrated row anyway (42501) |
| `freeze` | no | migration role, `canvas_set_authority(LEGACY → FROZEN)` per listed project | authority row only |
| `apply` | no | migration role, one transaction per project | `CanvasDocument` revision 1, `LEGACY_ARCHITECTURE` versions |
| `verify` | no | `BEGIN READ ONLY` | none: re-runs V1-V3 on stored rows against current legacy rows |
| `abort` | no | migration role, `FROZEN → LEGACY` per listed project | authority row only |

- No mode runs `FROZEN → CANVAS` (cutover is U6).
- Targets: the isolated test database by default. `archloom_diagrams` needs `--target=development` plus an explicit
  project list or `--all`, and refuses unless the identity check (`current_database()`, `session_user`) matches.
- `apply`, `freeze` and `abort` print the plan and need `--confirm=<count of projects>`.
- Credentials come from git-ignored files only. Output never contains documents, user content, URLs or credentials:
  only project ids (hashed by default; `--ids` shows them raw), counts, reasons, paths and fingerprints.

## 2a. Write authority throughout the lifecycle (developer requirement, 2026-12-09)

| Rule | How U4 meets it | Proof |
|---|---|---|
| Dry-run strictly read-only | `READ ONLY` transaction, API role, no write statement in the code path; the tool refuses `dry-run` with the owner URL | U4.4: schema and row hashes equal before and after |
| Freeze ordinary legacy writes before migration | `apply` writes only in `FROZEN`; `freeze` is a separate, confirmed step; legacy writes in `FROZEN` raise `UC001` from any instance | U4.6 |
| Approved transitions and project locks | Only `canvas_set_authority` (`LEGACY→FROZEN`, `FROZEN→LEGACY`); every write inside `guardedTransaction` under the exclusive `lockProject` | U4.6 |
| Migration writes only through the migration role | `apply`, `freeze` and `abort` check `session_user` = owner of `CanvasWriteAuthority` before anything else; the database refuses migrated rows (`migratedFrom`, `LEGACY_ARCHITECTURE`) from any other role (42501) | U4.6 |
| Reject tombstoned projects | Checked under the lock (`lockProject`) in every mode; reported `DELETED`, nothing written; `freeze` gets `UC003` from the database | U4.6 |
| Never overwrite an existing `CanvasDocument` | The tool contains no `UPDATE` or `DELETE` statement. An existing row is either `UNCHANGED` (same source revisions and same text) or a refusal (`SOURCE_CHANGED`, `NOT_DETERMINISTIC`, `NOT_FROZEN`); it is never replaced | U4.5 |
| Detect changes to legacy source revisions | `migratedFrom.{diagramRevision, boardRevision}` compared under the lock; the database repeats the check at cutover (`UC006`) | U4.5 |
| Preserve legacy rows and private chat | Reads `Board` only `WHERE scope = 'project'`; chat rows are never selected; legacy and chat rows hashed before and after | U4.5 |
| No automatic `CANVAS` authority | No code path calls `FROZEN→CANVAS`; authority is still `FROZEN` after `apply` and `verify` | U4.5 |
| Cutover reserved for U6 | `FROZEN→CANVAS`, `CANVAS→LEGACY` and `MAINTENANCE` are out of scope (separately approved U6 operations) | — |

## 3. Per-project conversion (pure, in canvas-core; the same function serves dry-run and apply)

`migrateProject({ diagram?, board?, versions[] }) → { ok: true, document, versions, report } | { ok: false, report }`,
deterministic: no clock, no randomness, no network. The same input always gives byte-identical canonical text.

1. **Board scene.** Load the legacy `Board` document into a headless `Session` and take `scene()`: every AI element (id
   `<key>p<p>-<i>`), learner change (`over`), learner element (`added`), removal and drawing order, exactly as shown
   today. Pages give the lesson frames.
2. **Lessons.** For each lesson, `migrateLesson(src, origin)` with `origin` = the top-left of its first page in the
   legacy scene. It runs the U1 builder and maps the temporary id `p<p>-<n>` to the legacy id `<key>p<p>-<n>`. Output:
   - `of` owner tags, `made` fingerprints, items (no picture paths) and `pictures`;
   - `intro` and per-step `show` and `items`, built step by step;
   - frames `<key>:frame<p>`;
   - `next` = number of parts, so new compiler ids `<key>:<n>` can never equal a legacy id.
   The builder must equal the legacy scene: every unedited AI element matches field by field. Otherwise the project
   stops (`LESSON_NOT_EXACT`, Q4: reported, no fallback).
3. **Learner edits.**
   - `over`: the element keeps the learner's content and the compiled original's `made`, so it reads as touched.
   - `removed`: the element is absent and its id leaves `intro`/`show`. The id is never reissued (legacy form).
   - `added`: kept with its id, no `of`.
   - `order`: the final z-order.
   - Edits that point at no element are invisible today and are listed in the report (`ORPHAN_EDIT`), never applied.
4. **Architecture.** canvas-core `fromSnapshot(diagram.snapshot, MIGRATION_LOOK)`: snapshot UUIDs, component ids and
   positions 1:1. Connections get `startPort: "out"`, `endPort: "in"`. An invalid snapshot stops the project.
5. **Overlap offset (Q5).** Board content = the union of every frame and every element's bounds (normalised for
   negative `w`/`h`). If the architecture's bounding box intersects any of it, the whole architecture block moves by
   one offset `(0, boardBottom + GAP_Y − archTop)` with `GAP_Y = 160`. Otherwise the offset is `(0, 0)`. Relative
   geometry is kept: every node and connection point moves by the same vector. The offset is recorded and applied
   unchanged to every legacy version.
6. **Order.** Board elements first, then architecture nodes and connections on top.
7. **Groups (U4-Q1).** Legacy page-local group names (`g<n>`, `c<id>`) become `<key>:<owner>`, the U1 compiler's
   document-unique names. Membership is unchanged within each page (V1 checks the partition).
8. **Identity check.** One id space over elements, frames and lesson keys. Namespaces are disjoint by construction (U1
   §2), but any duplicate stops the project (`ID_COLLISION`, both sources listed). Nothing is renamed.
9. **Contract.** `parseCanvasDocument` on the result. Any refusal stops the project (`UNSUPPORTED` + reason + path).
   Nothing is dropped to make it pass.
10. **Not carried into the document**, listed per lesson in the report and kept in the untouched `Board` row: `previous`
    items, `steps[].add` scripts, layout inputs `row`/`y` (replaced by absolute geometry), and builder-refused steps
    (`dropped`).
11. **Versions.** Each `DiagramVersion` becomes `{ format: 1, elements: architecture only (same offset), frames: [],
    lessons: [] }`, kind `LEGACY_ARCHITECTURE`, with the same `versionNumber`, `name`, `createdBy`, `createdAt` and
    `legacyVersionId = DiagramVersion.id`. A version whose snapshot cannot convert stops the project.

A project with only a diagram, only a board, or neither is handled the same way. Neither means nothing to migrate,
and the project is reported `EMPTY`.

## 4. Apply (per project, one transaction)

Inside `guardedTransaction` as the migration role, under `lockProject` (exclusive):

1. Tombstoned project → rejected (`DELETED`), nothing written.
2. Authority must be `FROZEN`. Any other state → skip (`NOT_FROZEN`), nothing written. The database enforces the same
   rule (canvas inserts in `FROZEN` are owner only; legacy writes in `FROZEN` raise `UC001`), so no other instance or
   worker can change the legacy rows while the tool works.
3. Read the legacy rows under the lock. Convert (§3). On any refusal, roll back and report.
4. **Verify before writing:** V1-V3 on the in-memory result (§6). On failure, roll back.
5. Existing `CanvasDocument`:
   - `migratedFrom` equals the current legacy revisions and the stored text equals the new result → `UNCHANGED`, skip.
   - Revisions differ (the freeze was broken) → refuse (`SOURCE_CHANGED`).
   - Revisions equal but the text differs (a non-deterministic converter or a changed tool version) → refuse
     (`NOT_DETERMINISTIC`).
6. Insert `CanvasDocument` revision 1:
   - `migratedFrom = { diagramRevision, boardRevision, offset: [dx, dy], tool: 1 }`;
   - `identity` = the floor advanced from the new document (canvas-core `advanceFloor`);
   - `updatedBy` = `"migration"` (allowed by the U3 check, U4-Q3).
   Insert the versions. `legacyVersionId` is unique, so a repeat is refused by the database.
7. **Read back** the stored rows in the same transaction, parse them, and compare canonical text and fingerprints with
   step 4. Only then commit.

A failed project stays `FROZEN`. It returns to `LEGACY` only through `abort` (approval). The tool never touches
`Diagram`, `DiagramVersion`, `Board` or chat rows, and has no `UPDATE` or `DELETE` statement.

## 5. Concurrency and failure

- One project per transaction, so a failure never affects another project. Projects run sequentially; no parallelism
  in U4.
- Transaction bounds: the existing `transaction_timeout`. A project that does not fit stops (`TIMEOUT`) and is reported.
  No partial row can exist (one transaction).
- A deletion arriving during a run waits on the project lock. After commit the deletion removes canvas rows with
  everything else (U3 `deleteProjectRows`). Before commit the tombstone check skips the project.
- Interrupted run: committed projects are `UNCHANGED` on rerun; uncommitted ones are retried.

## 6. Verification (all must pass before the write and again on the stored rows; G4)

| ID | Check |
|---|---|
| U4.V1 | **Completeness.** Every element of the legacy final scene (AI, learner-modified, learner-added) and every snapshot node and edge appears exactly once, with the same id. Fields equal except the recorded offset on architecture, `of`/`made`/ports added, and group names mapped (partition per page equal). Counts per namespace equal the sources. Zero collisions |
| U4.V2 | **References.** `start`/`end` and ports, `of`, `intro`/`show`, `steps[].items`, `pictures`, frame → lesson all resolve; items pass the grammar; every lesson's reveal order equals the legacy step order; every "not carried" entry is in the report |
| U4.V3 | **Contract.** Validates; `parse(serialize(doc))` equals `doc`; loads into `CanvasSession` and renders headless; Play reveals the static layout step by step (U0-A) |
| U4.V4 | **History.** One `LEGACY_ARCHITECTURE` version per `DiagramVersion` with equal number, name, author and time; architecture equal to the snapshot after the same offset; `restoreArchitecture` of each onto the migrated document keeps every lesson, drawing and AI element and lists every removed connection |
| U4.V5 | **Determinism.** Two conversions of the same rows give byte-identical canonical text and fingerprints |

## 7. Report (one JSON line per project, then a summary)

Per project: status, the legacy revisions it was built from, the offset, the resulting revision and SHA-256 of the
canonical text, counts per namespace, `notCarried`, `orphanEdits`, timings. Any refusal reason comes with its path.
Status is one of `MIGRATED`, `UNCHANGED`, `EMPTY`, `DELETED`, `NOT_FROZEN`, `LESSON_NOT_EXACT`, `ID_COLLISION`,
`UNSUPPORTED`, `SOURCE_CHANGED`, `NOT_DETERMINISTIC`, `TIMEOUT`.

Summary: totals per status, totals of elements, lessons, versions and bytes. The report is kept with the evidence. It
holds no document content.

## 8. Backup and runbook

Order for any database: stop pre-U3 deletion workers → `pg_dump -Fc` (0600) → canvas migration and grants (U3 step,
own approval) → dry-run, reviewed → `freeze` → backup → `apply` → `verify` → keep the report. Restore of the backup is
tested on a scratch database before the development database is touched (parent §6). Cutover (`FROZEN → CANVAS`) and
rollback rehearsal are U6.

## 9. Acceptance criteria (DoD)

| ID | Criterion | Method |
|---|---|---|
| U4.1 | Conversion is pure and deterministic (V5); no clock, random or I/O in canvas-core code | Jest + import rule |
| U4.2 | Fixtures cover a real lesson, a painted card, learner `over`/`added`/`removed`/`order`, an orphan edit, a learner arrow tied to an AI card, a diagram with connections, a diagram overlapping the board (offset) and not overlapping it (no offset), versions, an empty project, and a lesson that cannot rebuild exactly (`LESSON_NOT_EXACT`) | Jest |
| U4.3 | V1-V5 pass for every fixture; injected faults (duplicate id, dangling reference, unknown kind, over-limit) stop the project with the expected reason, nothing written | Jest + DB integration |
| U4.4 | Dry-run writes nothing: database-level `READ ONLY`; schema and row hashes before and after equal | DB integration |
| U4.5 | Apply: only in `FROZEN`; legacy rows **and every chat row** byte-equal before and after; read-back equals the verified text; authority still `FROZEN` afterwards (never `CANVAS`); second run `UNCHANGED`; an existing document is never replaced; legacy change after migration → `SOURCE_CHANGED` (and `UC006` at `FROZEN → CANVAS`) | DB integration |
| U4.6 | Authority: legacy writes during `FROZEN` refused `UC001` from another client; API role cannot insert a migrated row or change authority (42501); `apply` refused outside `FROZEN` and for a non-owner role; a tombstoned project is rejected in every mode; deletion during a run waits and then removes everything | DB integration, two clients |
| U4.7 | Version history: V4 on real rows; numbering continues at max + 1 for a new `CANVAS` version | DB integration |
| U4.8 | Rehearsal on a copy of development data (scratch database, read-only `pg_dump` of the dev database): dry-run, freeze, apply, verify; 100% `MIGRATED`/`EMPTY` or each other status explained; dev database hashes unchanged | Rehearsal log |
| U4.9 | Existing suites unchanged; typecheck, lint, gitleaks clean; files only from §11 | Nx + gitleaks |
| U4.B1 | Timing per project (median, p95) on the rehearsal; reference for the freeze window | Report |

Development database apply is **not** part of U4 acceptance. It is a separate approval after U4.8.

## 10. Requirement map (developer, 2026-12-09)

| Requirement | Where |
|---|---|
| Read-only dry-run default | §2 (`dry-run` default, `READ ONLY` transaction), U4.4 |
| Deterministic conversion | §3 (pure), V5, U4.1 |
| Components, ids, connections preserved | §3.4, §3.8, V1 |
| Learner edits, drawings, frames, semantic items, animations, reveal references | §3.1-§3.3, §3.10, V1, V2 (animation fields are element fields, compared in V1) |
| Version history, architecture-only restore | §3.11, V4 |
| Identity collisions, unsupported content | §3.8, §3.9, U4.3 |
| Overlap-offset rule | §3.5, V1, V4 |
| Verify before writing | §4.4, §4.7 |
| Project lock and tombstone | §4.1, §5 |
| Database-enforced visual write authority throughout the lifecycle (10 rules) | §2a, §4, U4.4-U4.6 |

## 11. Files

| File | Change |
|---|---|
| `libs/canvas-core/src/lib/compile.ts` | export `migrateLesson` (reuses `build`) |
| `libs/canvas-core/src/lib/migrate.ts` (+ spec) | new: `migrateProject`, overlap, edits, versions, V1-V5 checks |
| `libs/canvas-core/src/lib/catalog.ts` | `fromSnapshot` and `MIGRATION_LOOK` moved here; `apps/next-app/src/app/editor/canvas-mapper.ts` re-exports (no behaviour change) |
| `apps/diagram-service/src/canvas-migration.ts` (+ integration spec) | store side: modes, lock, authority, insert, read-back |
| `apps/diagram-service/src/canvas-migrate.ts`, `project.json` | CLI entry and Nx target (as `reconciliation-dry-run`) |
| `docs/context/feature-specs/v2.03c-unified-canvas/u4-legacy-migration.report.md` | evidence |

Not touched: migration SQL, grants, legacy stores and routes, `Board` chat, tutor-service, access-client (13.07a).

## 12. Decisions (all approved as recommended, 2026-12-09)

| ID | Question | Approved decision |
|---|---|---|
| U4-Q1 | Legacy group names: keep as stored (parent §6.5) or map to the compiler's document-unique `<key>:<owner>` | **Map.** `g<n>` is page-local, so two lessons can share a name and one document would join them for selection and erasing. Membership per page is unchanged and verified. This amends parent §6.5 |
| U4-Q2 | Style of migrated nodes and connections | One canvas-core constant equal to what placement uses today (`{...DEFAULT, rough: 0}`, connections in the accent colour), so migrated and new components match |
| U4-Q3 | `updatedBy` of the migrated row | Fixed `"migration"`: U3's `CanvasDocument_updatedBy_check` already allows exactly this value. Versions keep their legacy `createdBy` (a user id, as the check requires) |
| U4-Q4 | Where conversion runs | canvas-core (pure, shared with the browser's later legacy preview); the service only reads, locks and writes |
| U4-Q5 | Who runs `freeze` | The U4 tool, per listed project, with `--confirm`; cutover stays U6 |
| U4-Q6 | Rehearsal data | Read-only `pg_dump` of `archloom_diagrams` restored into a scratch database (`archloom_diagrams_rehearsal`), dropped after; dev database unchanged |
| U4-Q7 | A staged document that became stale after `abort` (`FROZEN→LEGACY`, legacy edited since) | U4 refuses it (`SOURCE_CHANGED`) and never overwrites it. Removing or replacing an inert staged document is a separately approved operation (U6 rehearsal); parent §9 "replaced by a later re-migration" is amended accordingly |

## 13. Risks

- **Exact rebuild may fail for some lessons** (U0 D2: one real lesson plays differently today). Such a project stops
  with `LESSON_NOT_EXACT`. Any fallback needs approval on the evidence (Q4).
- **Orphan edits** carry today's positional-id defect: an `over` that attached to the wrong element is migrated as
  shown, because "as shown" is the rule. It is reported, not repaired.
- **Owner role.** The tool runs as the table owner, so its code is the only guard for anything triggers do not cover.
  Mitigation: no `UPDATE` or `DELETE` statements, fixed SQL, identity check, explicit `--confirm`, read-back before
  commit.
- **Freeze window.** Legacy writes are refused for frozen projects. Local and dev only now.

## Out of scope

Cutover and rollback rehearsal (U6), client adoption (U5), dev or cloud apply, deleting or altering legacy rows (P5),
Redis caching, real-time collaboration.
