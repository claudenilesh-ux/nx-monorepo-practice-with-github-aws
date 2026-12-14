# V2.03C-U5.0 — Development database activation runbook and preflight evidence

Status: **PREFLIGHT COMPLETE 2026-12-09; awaiting execution approval.** Nothing in §3–§7 has been run.
Scope: the additive U3 migration and its approved grants on `archloom_diagrams`, then the local stack for U5 browser
acceptance. Existing projects stay LEGACY. No U4 migration of real projects, no U6 cutover, no cleanup, no dependency.
Evidence directory: `~/.archloom/u50-preflight-20261209/` (mode 700, files 600, `SHA256SUMS`).

## 1. Preflight evidence (read only, 2026-12-09)

| # | Check | Evidence | Result |
|---|---|---|---|
| P1 | Database identity | Container `nx-learning-postgres-1` (`postgres:17`, id `3a496077…`, compose project `nx-learning`, volume `nx-learning_postgres-data`), 127.0.0.1:5432, PostgreSQL 17.12, system identifier `7712033702381334566`, database `archloom_diagrams` owned by `archloom_local` | PASS |
| P2 | Migration history | `_prisma_migrations`: `20261202180000_diagram_persistence`, `20261204100000_version_history_deletion`, `20261207120000_board_persistence`, none rolled back. `prisma migrate status` (guarded config): exactly one pending, `20261208120000_canvas_persistence` | PASS |
| P3 | Schema state | Normalized `pg_dump -s` sha256 `c993e0d0…a7b4b7`, byte-identical to the U4.8 baseline; 8 tables, 2 triggers, 2 functions (`diagram_version_immutable`, `diagram_tombstone_immutable`); no canvas object | PASS |
| P4 | U3 checksum | `migration.sql` sha256 `0d278877d80a147d924dcfd978c1e16a00d604fa0ce922f6553d2bf50de0044a`, identical to HEAD (`355a0cd`) and to the recorded checksum in `archloom_diagrams_test` and the rehearsal copy | PASS |
| P5 | Privileges now | API `archloom_diagrams_dev` and cleanup `archloom_diagrams_cleanup_dev` hold exactly the non-canvas part of `runtime-grants-dev.sql` (table + column grants, CONNECT, USAGE on public); no default ACLs; both roles NOSUPERUSER, no CREATEDB/CREATEROLE/BYPASSRLS | PASS |
| P6 | Exact privilege delta | §2 below; equals the post-migration shape in `archloom_diagrams_test` for the test twins | PASS |
| P7 | No running app or worker | Launcher not running (`dev-archloom status`); no node service processes; ports 3000–3004 free; `pg_stat_activity`: no client session on any database | PASS |
| P8 | Backup | `~/.archloom/u48-rehearsal-20261209/dev-backup-20261209.dump` (600, 37,438 B, sha256 `d9404f7d…28ea6c0` OK); custom format, 60 TOC entries, 8 table-data entries incl. ACLs; full archive read (`pg_restore -f /dev/null`) OK; live data equals the backup-time inventory (8/8 tables, counts and md5) | PASS (a fresh backup is still taken in §3.2) |
| P9 | Restore procedure | Same dump restored in U4.8 into `archloom_diagrams_rehearsal_20261209`; restored inventory equal to source (8/8). Note: database-level CONNECT grants are not in a single-database dump and are re-granted in §6 | PASS |
| P10 | Legacy inventory | `legacy-inventory-before.tsv`: Board 5, BoardSaveOperation 31, Diagram 2, DiagramDeletionQuarantine 0, DiagramDeletionTombstone 8, DiagramSaveOperation 11, DiagramVersion 1, `_prisma_migrations` 3 (each with md5) | RECORDED |
| P11 | Project coverage | 9 projects in `archloom."Project"`: 2 with legacy rows (`8ec39553…` Diagram rev 10 + project board; `d61f3521…` Diagram rev 1 + board) → LEGACY. **7 with no legacy rows → computed NEW** (`pin-candidates.txt`). 8 tombstoned deleted projects | **FINDING F1** |
| P12 | Launcher flags | Next and Diagram Service read one shell variable `ARCHLOOM_CANVAS_DOCUMENT`; the page wants `enabled`, the service accepts only `1` (any other value fails its preflight) | **FINDING F2** |
| P13 | Compose project | The running stack was created from another checkout (`~/Documents/Interview Learning/…/nx-learning`); from this checkout the default project name would target a new, empty `postgres-data` volume. With `COMPOSE_PROJECT_NAME=nx-learning` the launcher reports the running services healthy | **FINDING F3** (runbook sets it) |
| P14 | No paid AI | `apps/tutor-service/.env.local` holds a real `LLM_API_KEY` (Gemini) and `OPENAI_API_KEY`, loaded unless the process env already has the key. A blank exported key is kept (dotenv test) → AI "not connected"; lessons only through the Rehearse switch | PASS with §5 env |

### Findings needing a decision

- **F1 — existing projects without legacy rows.** The migration inserts no authority row. For the 7 projects above the
  service computes NEW: with the flag on, opening one in V2 as owner/editor gives a writable canvas, and its first save
  records CANVAS, which cannot go back to LEGACY (UC007). That contradicts "existing projects must remain LEGACY".
  **Recommended (D1-A):** pin them LEGACY in the same activation with the owner's audited function only
  (`LEGACY→FROZEN→LEGACY`, reason `PRE_CANVAS_PIN`), §3.5. They then open today's workspace, legacy writes stay allowed, and
  U6 can freeze them as usual. Reversible while no canvas row exists (owner deletes the 7 rows).
  Alternative (D1-B): no pin; only the new test project is opened during acceptance (one accidental edit converts a project).
- **F2 — one variable, two values.** **Recommended (D2-A):** the page accepts the service's value:
  `canvasDocument = () => process.env.ARCHLOOM_CANVAS_DOCUMENT === '1'` (one line in `preview-gate.ts`, a G4-approved
  file; Jest unaffected). Alternative (D2-B): the launcher sets `ARCHLOOM_CANVAS_DOCUMENT=enabled` for the Next process
  only (change in `tools/dev-archloom.cjs` + its test).

## 2. Exact privilege changes

From the migration (owner, inside its transaction): `REVOKE ALL … FROM PUBLIC` on `canvas_authority_init(uuid)`,
`canvas_visual_write()`, `canvas_set_authority(uuid,text,text,text)`, `canvas_version_immutable()`.
From `runtime-grants-dev.sql` (re-runs the existing lines idempotently; new effect only):

| Role | Object | Added |
|---|---|---|
| `archloom_diagrams_dev` | `CanvasDocument` | SELECT, INSERT; UPDATE (`document`, `schemaVersion`, `revision`, `identity`, `updatedAt`, `updatedBy`) |
| `archloom_diagrams_dev` | `CanvasSaveOperation` | SELECT, INSERT, DELETE |
| `archloom_diagrams_dev` | `CanvasVersion` | SELECT, INSERT |
| `archloom_diagrams_dev` | `CanvasWriteAuthority` | SELECT |
| `archloom_diagrams_dev` | `canvas_authority_init(uuid)` | EXECUTE |
| `archloom_diagrams_cleanup_dev` | `CanvasDocument`, `CanvasSaveOperation`, `CanvasVersion`, `CanvasWriteAuthority` | SELECT, DELETE |

No role, ownership, default-privilege, database or schema change. Nobody but the owner can run `canvas_set_authority`.
Effect on existing tables: three new BEFORE triggers (`Diagram`, `DiagramVersion`, `Board` scope `project`) that allow
legacy writes for no-row/LEGACY projects; no existing row, column or constraint changes.

## 3. Execution (after approval; one operator session)

Common shell (values from the container, never printed):
```bash
cd ~/Desktop/nx-monorepo-practice-with-github-aws
export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH" COMPOSE_PROJECT_NAME=nx-learning
A=~/.archloom/u50-activation-$(date +%Y%m%d-%H%M%S); mkdir -m 700 "$A"
P=/private/tmp/claude-501/s/623043951163/scratchpad/u50   # ro.sh / inv.sh (read-only helpers); copy into $A first
psql_owner() { docker exec -i nx-learning-postgres-1 psql -X -v ON_ERROR_STOP=1 -U archloom_local -d archloom_diagrams "$@"; }
```

1. **Hold.** `node tools/dev-archloom.cjs status` → launcher not running; `pg_stat_activity` shows no client on
   `archloom_diagrams`. Stop if not.
2. **Fresh protected backup.** `docker exec nx-learning-postgres-1 pg_dump -U archloom_local -Fc archloom_diagrams > "$A/dev-before-u50.dump"`;
   `chmod 600`; sha256 to `$A/SHA256SUMS`; `pg_restore --list` and `pg_restore -f /dev/null` succeed; `inv.sh` equals
   `legacy-inventory-before.tsv` (else stop: something wrote since preflight).
3. **Migration.** `DIAGRAM_MIGRATION_TARGET=archloom_diagrams DIAGRAM_MIGRATION_URL=<owner url> npx prisma migrate deploy --config apps/diagram-service/prisma.config.ts`
   → applies only `20261208120000_canvas_persistence`; recorded checksum must be `0d278877…0044a`.
4. **Grants.** `psql_owner < apps/diagram-service/prisma/runtime-grants-dev.sql` (refuses any other database).
5. **Pin (only with D1-A).** `~/.archloom/u50-preflight-20261209/pin-legacy.sql` (owner, one transaction):
   `psql_owner -v ids="{$(paste -sd, pin-candidates.txt)}" -v n=7 -v commit=1 < pin-legacy.sql`. It refuses (non-zero
   exit, nothing written) unless it runs on `archloom_diagrams` as `archloom_local` and every id has no authority row, no
   legacy visual row and no tombstone; it calls only `canvas_set_authority` (`LEGACY→FROZEN→LEGACY`, reason
   `PRE_CANVAS_PIN`) and commits only if exactly 7 rows result. Tested 2026-12-09 on `archloom_diagrams_test` with random
   ids and `commit=0`: dry run passes and rolls back (0 rows left); wrong count and wrong role exit 3.
6. **Verify (read only).**
   - `_prisma_migrations`: 4 rows, new checksum as above; `prisma migrate status`: up to date.
   - Objects: 12 tables (4 new), 8 non-internal triggers (6 new), 6 public functions (4 new), as in the migrated
     `archloom_diagrams_test`; function ACLs as in §2.
   - Data: the 7 pre-existing tables' counts and md5 equal `legacy-inventory-before.tsv` (only `_prisma_migrations`
     changes); `CanvasDocument`, `CanvasSaveOperation`, `CanvasVersion` empty; `CanvasWriteAuthority` empty (D1-B) or
     exactly the 7 `PRE_CANVAS_PIN` LEGACY rows (D1-A).
   - Privileges: before + §2 delta exactly (table, column, function); negative checks as the API role:
     `canvas_set_authority` → 42501, UPDATE/INSERT on `CanvasWriteAuthority` → 42501.
   - Every project's computed route: the 2 legacy projects LEGACY; the 7 others LEGACY (D1-A) or NEW (D1-B).
7. **Start (after D2 is applied).**
   ```bash
   export ARCHLOOM_UI_V2_PREVIEW=enabled ARCHLOOM_CANVAS_DOCUMENT=1 LLM_API_KEY= OPENAI_API_KEY=
   unset ARCHLOOM_UNIFIED_DESIGN
   npm run dev:archloom -- --local --diagram-persistence --tutor
   ```
   The launcher's preflight then re-checks identities, canvas grants and EXECUTE rights and refuses on any excess or gap.

## 4. Browser acceptance (U5.1–U5.12)

New test project created by the developer's account in the running app (recorded ID; no existing project edited).
Rehearsal lessons only (Settings → Rehearse; any other AI request must answer "not connected").

| ID | Run |
|---|---|
| U5.1 | `/ui-v2/editor/<test>` mounts the canvas workspace; flag off (restart without it) shows today's V2 workspace; a LEGACY project shows today's workspace |
| U5.2 | Test project NEW → writable; first save → `CanvasWriteAuthority` CANVAS (`NEW_PROJECT`); legacy project LEGACY; a FROZEN/MAINTENANCE case is shown on the rehearsal copy only, never by changing a real project |
| U5.3 | Drawing + rehearsal lesson + 3 components + 2 connections → one `PUT /canvas` per save, no `/diagram` or project `/board` PUT; reload equal |
| U5.4 | Library drag and keyboard, Connect panel, refused connection (V1 text), delete node with its connections, one undo restores |
| U5.5 | Two tabs → 409; Load latest; Keep mine with confirmation; offline save → draft kept, replay after reconnect |
| U5.6 | Create, list, preview, restore; restore while a save is pending does not overwrite the restored state |
| U5.7 | Second account as Viewer: read only, forced PUT 403; downgrade/revoke mid-session stops writes at once |
| U5.8 | `/canvas` responses and versions contain no chat text; chat per member unchanged |
| U5.9 | Play and export as drawn incl. learner edits; no AI call, no document write |
| U5.10 | 1440 / 768 / 390, light and dark; never lands on `/editor` |
| U5.11 | 40-lesson fixture in the test project: load, Play, 100 undo; DevTools heap snapshot ≤ 256 MB |
| U5.12 | Already PASS at code level (tsc, lint, 468/468, gitleaks); repeat after D2 |

Also reported: held-lesson visibility and playback for migrated documents (on the rehearsal copy's migrated projects,
read only).

## 5. Failure and recovery

| Step fails | State | Action |
|---|---|---|
| 1–2 | unchanged | Stop; nothing to undo. Investigate the writer or the backup error. |
| 3 (migrate) | Prisma applies the migration in one transaction; a failure leaves it unapplied, or marks it failed | Check `_prisma_migrations` and objects. Unapplied: fix the cause, rerun. Marked failed with objects absent: `prisma migrate resolve --rolled-back 20261208120000_canvas_persistence`, rerun. Partial objects present: L2 restore. |
| 4 (grants) | its own transaction: all or nothing | Fix and rerun (idempotent). |
| 5 (pin) | its own transaction: all or nothing | Rerun after fixing; or skip with D1-B. |
| 6 (verify) | applied | Any mismatch in legacy data: L2. Privilege mismatch: correct with the script, re-verify. |
| 7 / acceptance | applied, app running | App defect: L1, fix, restart. Data concern: L2. |

- **L1 — switch off:** stop the launcher; unset `ARCHLOOM_CANVAS_DOCUMENT` (both services back to today's paths;
  triggers allow legacy writes for LEGACY/no-row projects). Schema stays.
- **L2 — restore the backup** (separate approval, it replaces the live database): stop everything; rename aside
  `ALTER DATABASE archloom_diagrams RENAME TO archloom_diagrams_failed_<ts>` (kept for analysis; no drop);
  `CREATE DATABASE archloom_diagrams OWNER archloom_local`; `pg_restore --exit-on-error -U archloom_local -d archloom_diagrams < $A/dev-before-u50.dump`;
  `GRANT CONNECT ON DATABASE archloom_diagrams TO archloom_diagrams_dev, archloom_diagrams_cleanup_dev`;
  verify inventory and normalized schema hash `c993e0d0…` equal §1; `prisma migrate status` shows one pending.

## 6. Preserved

Rehearsal DB `archloom_diagrams_rehearsal_20261209`, U4.8 backup, the new activation backup, the P3 working tree.
No commit, push or merge.

## 7. Execution record (2026-12-09, approved "as recommended": D1-A pin, D2-A flag value `1`)

Evidence folder `~/.archloom/u50-activation-20261209/` (mode 700; files 600; `SHA256SUMS`).

| Step | Result |
|---|---|
| D2-A | `preview-gate.ts` accepts exactly `ARCHLOOM_CANVAS_DOCUMENT=1` (+ test); spec line 43 amended |
| 1 Hold | launcher not running; 0 client sessions on `archloom_diagrams` |
| 2 Backup | `dev-before-u50.dump` 37,438 bytes, sha256 `4b1b7ee1…`; `pg_restore --list` and a dry restore succeed; inventory equals preflight |
| 3 Migration | only `20261208120000_canvas_persistence` applied; checksum `0d278877…0044a` |
| 4 Grants | `runtime-grants-dev.sql` committed |
| 5 Pin | dry run, then commit: 7 projects `LEGACY→FROZEN→LEGACY`, reason `PRE_CANVAS_PIN`, by `archloom_local` |
| 6 Verify | 4 migrations; 12 tables, 8 triggers, 6 functions; legacy table checksums unchanged; privilege delta exactly §2; API role cannot execute `canvas_set_authority`; all 9 projects route LEGACY |
| 7 Start | `dev:archloom --local --diagram-persistence --tutor` (launch entry `archloom-u5`, `COMPOSE_PROJECT_NAME=nx-learning`); `/canvas` answers 401 without a token |

Browser acceptance (§4) results, findings F4–F8 and the one code fix (F4) are in `u5-canvas-workspace.report.md` §3 and
§9. Nothing in this runbook was rolled back; L1/L2 not needed. Preserved as §6, plus `u50-activation-20261209/`.
