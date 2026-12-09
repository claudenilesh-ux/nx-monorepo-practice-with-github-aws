# V2.03C-U4.8: Migration rehearsal on a copy of development data — report

Spec: `u4-legacy-migration.spec.md` (U4-Q6). Approval: developer, 2026-12-09 ("I approve U4.8: migration rehearsal
against an isolated copy of the existing development database"). Run 2026-12-09. Code under test:
`bac8650` (HEAD), service rebuilt from HEAD before the run. Uncommitted (no commit, push or merge approved).

## Result

**PASS. ACCEPTED by the developer 2026-12-09 ("Accept U4.8").** Both development projects converted, verified, idempotent and recoverable on the copy; every refusal case
refused safely; the development database is unchanged. Migrated projects stay `FROZEN` on the copy. No `CANVAS`
transition was made.

## Identities (no credentials)

| | Source | Rehearsal |
|---|---|---|
| Server | Docker `nx-learning-postgres-1`, PostgreSQL 17.12, `127.0.0.1:5432` | same server |
| Database | `archloom_diagrams` (8.3 MB) | `archloom_diagrams_rehearsal_20261209` (new; name checked absent before `CREATE DATABASE`) |
| Roles used | `archloom_local` (read-only transactions for inventory and dump) | `archloom_local` (owner: freeze, apply, abort), `archloom_diagrams_dev` (API role: dry-run, verify) |
| Migrations | 3 (`…diagram_persistence`, `…version_history_deletion`, `…board_persistence`) | 3 restored + `20261208120000_canvas_persistence` (checksum `0d278877d80a147d…`, equal to the test database's) |
| Connect ACL | unchanged: owner, `archloom_diagrams_dev`, `archloom_diagrams_cleanup_dev` | `PUBLIC` revoked at creation; API role granted CONNECT for the run, **revoked after**: owner only now |

No application service, worker or Kafka consumer was running or connected (no sessions on either database before,
during or after, checked in `pg_stat_activity`). The service guards (`validateMigrationTarget`, CLI `--target`) accept
only `archloom_diagrams` / `archloom_diagrams_test`, so they were **not changed**: a scratchpad driver ran the same
built HEAD functions (`MODES`, `legacyProjects`, `summarize` from `dist/…/canvas-migration.js`) with the rehearsal
identity, and refused any other target (URL database, loopback, port, role per mode, live `current_database()` and
`session_user`). The U3 migration was applied with `prisma migrate deploy` and a scratchpad config locked to the
rehearsal URL. Grants: the API-role canvas lines of `runtime-grants-dev.sql`, copied into a script that refuses any
database but the rehearsal one.

## Backup and restore

| Check | Evidence | Status |
|---|---|---|
| Consistent backup | `pg_dump -Fc --serializable-deferrable` of `archloom_diagrams`: 37,438 bytes, sha256 `d9404f7d…28ea6c0`, mode 600, 8 table-data entries | PASS |
| Protected | Scratchpad `u48/` (mode 700) and a durable copy in `~/.archloom/u48-rehearsal-20261209/` (mode 700, checksum re-verified). Not in the repository | PASS |
| Restore | `pg_restore --exit-on-error --single-transaction` into the new database, < 1 s | PASS |
| Restored equals source | Count and md5 of every row of all 8 tables equal; schema dump equal except one deparse of the same `DiagramVersion_name_check` (`(a AND b) AND c` printed as `a AND b AND c`) | PASS |

## Inventory (counts; md5 of all rows, content never printed)

| Table | Source before | Copy after apply | Source after the whole run |
|---|---|---|---|
| `Diagram` | 2 (`32762ba6…`) | 2, equal | 2, equal |
| `DiagramVersion` | 1 (`42a353fa…`) | 1, equal | 1, equal |
| `Board` (2 `project`, 3 private chat) | 5 (`7fd9b26c…`) | 5, equal; chat rows md5 `1bf56d99…` equal | 5, equal |
| `BoardSaveOperation` | 31 | 31, equal | 31, equal |
| `DiagramSaveOperation` | 11 | 11, equal | 11, equal |
| `DiagramDeletionTombstone` / `Quarantine` | 8 / 0 | equal | equal |
| `_prisma_migrations` | 3 | 4 (U3 added) | 3, equal |
| `CanvasDocument` / `CanvasVersion` / `CanvasWriteAuthority` | absent | 2 / 1 / 2 (`FROZEN`) | absent |

## DoD acceptance matrix (approval steps 1-13)

| Step | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| 1 | Original inventory, checksums | psql read-only | Table above; schema sha256 `c993e0d0…` | PASS |
| 2 | U3 migration on the copy only | `prisma migrate deploy` | 1 migration applied on the copy, 2 s; source still 3 migrations, no canvas tables | PASS |
| 3 | Dry-run | driver, API role | 2 projects, both `MIGRATED`, authority `LEGACY`; 63 elements, 1 lesson, 1 version, 23,427 bytes | PASS |
| 4 | Dry-run changes nothing | inventory | All tables equal after; canvas tables empty; second dry-run gives the same sha256 per project | PASS |
| 5 | Freeze (approved mechanism) | `canvas_set_authority` via freeze | 2 `FROZEN` (`MIGRATION_FREEZE`, by `archloom_local`); second freeze `NOT_LEGACY`. As the API role (rolled back): `Diagram` and project `Board` writes `UC001`, canvas writes refused (`FROZEN`), `canvas_set_authority` permission denied; private chat `Board` update allowed | PASS |
| 6 | Apply | driver, owner | `MIGRATED` 2, revision 1, sha256 equal to the dry-run's (`858a7b44…`, `5bb8a0c2…`) | PASS |
| 7 | Document validity, identities, connections, frames, learner edits, semantic items, animations, reveal references | `verify` (V1-V5 incl. V3 headless load + Play) and independent SQL | `VERIFIED` 2. SQL: 6/6 architecture nodes same id, component and position + offset; 3/3 connections same id, start, end; elements unique by id (anim 5, arrow 6, node 6, path 4, rect 14, text 28); 1 frame; every step `show` id exists; step `items` name semantic owners (`cdn`, `cache`, `footer`). No learner edits exist in dev data (0 over/added/removed/order); covered by U4.2/U4.3 fixtures | PASS |
| 8 | Legacy version history | SQL | 1 `LEGACY_ARCHITECTURE` row: same legacy id, number, source revision, name, author, time; element count = legacy nodes + edges | PASS |
| 9 | Legacy rows and private chat unchanged | inventory | Copy: all 7 legacy tables equal to source after apply; chat rows equal | PASS |
| 10 | Overlap offsets and relative geometry | SQL | Project `c79e087a1161`: offset `[0, 732.5]`, architecture top 1096 = frame bottom 936 + `ARCH_GAP_Y` 160; lesson elements end at 855.9 (no overlap). Project `0112d63b204a`: no board, offset `[0, 0]`. Same offset on every node, so relative geometry is preserved | PASS |
| 11 | Rerun idempotent | driver | Apply again `UNCHANGED` 2; dry-run `UNCHANGED` 2; verify `VERIFIED` 2 | PASS |
| 12 | Interruption and recovery | kill / lock on the copy | (a) apply killed (`SIGKILL`) while waiting on the project lock; (b) apply held past the 2 s statement timeout → `TIMEOUT`; (c) apply killed while blocked inside `INSERT INTO "CanvasVersion"` after its `CanvasDocument` insert. Each: 0 documents, 0 versions, still `FROZEN`, no leftover sessions. The next apply migrated normally | PASS |
| 13 | Changed source, unsupported content, identity collision refused | driver + SQL | Abort `0112…` → `LEGACY`, legacy save (revision 2), freeze: apply, dry-run and verify `SOURCE_CHANGED`; staged document unchanged; `FROZEN → CANVAS` `UC006`. Two synthetic projects on the copy only: invalid component → `UNSUPPORTED INVALID_SNAPSHOT` at `diagram.snapshot`; duplicate learner id → `ID_COLLISION DUPLICATE_ID` at `elements[1].id`; 0 rows written, both `FROZEN` | PASS |

## Timings (2 projects; one development host)

| Step | Time |
|---|---|
| Backup / restore / U3 migration | < 1 s / < 1 s / 2 s |
| Dry-run | total 189 ms; per project 163 ms (1 lesson, 22.0 KB) and 26 ms |
| Freeze | 23 ms, 13 ms |
| Apply | total 236 ms; 197 ms (1 lesson, 63 elements incl. architecture) and 38 ms |
| Verify | total 712 ms; 665 ms (the lesson project: V1-V5 run twice, headless Play) and 44 ms |

All well inside the 3 s transaction bound (limitation in the U4 report resolved for real development data).

## Rendering and replay

V3 (headless load of the document into the engine and Play of every lesson) passed in apply and verify. **Browser
rendering of the migrated documents was not run**: it needs the web app connected to the copy, which the approval
forbids. It belongs to U5 (A4, A17, A22).

## Findings

| # | Finding | Class |
|---|---|---|
| F1 | Development data is small: 2 projects, 1 lesson, 1 version, 0 learner edits. Learner-edit, multi-lesson and large-board paths are proven by the U4 fixtures and the 1,561-project test run, not by dev data | Non-blocking, recorded |
| F2 | Lesson `notCarried` for project `c79e…`: lesson 0 has 10 `previous` items and 4 scripts not carried (as specified in §3; `dropped: 0`) | Expected, reported |
| F3 | Verify of a 1-lesson project costs 665 ms (conversion plus a second V1-V5 pass). A 40-lesson board could approach the 3 s bound in verify; apply is cheaper | Future improvement (measure before U6) |
| F4 | The CLI cannot target a rehearsal database by design; a rehearsal needs the scratchpad driver used here | Recorded; no change proposed |

## Preserved for review

- `archloom_diagrams_rehearsal_20261209` (owner-only CONNECT; 2 migrated + 2 synthetic projects, all `FROZEN`).
- Backup and evidence (JSON lines, inventories): `~/.archloom/u48-rehearsal-20261209/` and the session scratchpad.
- Removal of either needs the developer's approval.
