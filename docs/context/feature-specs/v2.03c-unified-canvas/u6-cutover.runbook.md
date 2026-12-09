# V2.03C U6 — Dev cutover runbook (rehearsed; **executed on dev 2026-12-09 under E3**, §9)

Date: 2026-12-09 | Rehearsed end to end on a disposable `postgres:17` named `archloom_diagrams` (`127.0.0.1:55434`) with
the real CLI and the real `pin-legacy.sql` (U6 plan §7.1; scripts and logs: side-session notes `u6-rehearsal/`).
Scope: the 9 non-CANVAS dev projects (inventory 2026-12-09): 7 `PRE_CANVAS_PIN` LEGACY rows without legacy data, and
2 legacy projects (`8ec39553…`: 1 lesson, architecture, 1 version, 2 chats; `d61f3521…`: architecture, empty board,
1 chat). Ids are kept in `~/.archloom/u50-preflight-20261209/` (`pin-candidates.txt`) and in a new `u6-ids.txt` (0600),
never in the repository.

## 0. Preconditions

- E7b, E4 and E1f done (decision doc `u6-p4-consolidated-approval.md` §2): the accepted tree is `integration/magic-canvas-dev`
  (`ba966c3` = U5 + `dev` `d38bf12` with 13.07a/13.07b + lifecycle spec; clean DB run 566/566) plus polish `0d93070` (with F10 `b0fb9a4`) merged as `ff9bea7`, and the R5 fix `fb67f24` (tip). E4 PASS; E1f approved 2026-12-09.
- E3 approved; E4 browser session available right after (step 9).
- Backup (step 1) is run by the developer or explicitly allowed under E3 (this session's dev `pg_dump` was refused).
- The inventory is dated 2026-12-09: step 1 recounts it and stops if it differs (any new LEGACY project with data, or any project > 1 lesson → F11/E5 first).
- Dev stack stopped (`node tools/dev-archloom.cjs status` → not running; `pg_stat_activity` shows no client on
  `archloom_diagrams`).
- `psql_owner` = `docker exec -i nx-learning-postgres-1 psql -X -q -v ON_ERROR_STOP=1 -U archloom_local -d archloom_diagrams`.
- CLI built from the accepted tree (worktree of `integration/magic-canvas-dev`, not the main checkout): `npx nx build diagram-service`; credentials only from env or the git-ignored
  `apps/diagram-service/.env.migration.local` (`CANVAS_OWNER_URL` = `archloom_local` on `archloom_diagrams`), API role
  from `apps/diagram-service/.env.local`. `cli` = `node dist/apps/diagram-service/src/canvas-migrate.js --target=development`.

## 1. Inventory and backup (read only, then file)

1. Inventory by authority state and the legacy-rows md5 (rehearsal `runbook.sh` `inventory` / `legacyhash`); save as
   `u6-inventory-before.tsv`.
2. `docker exec nx-learning-postgres-1 pg_dump -U archloom_local -Fc archloom_diagrams > "$A/dev-before-u6.dump"`; `chmod 600`;
   sha256 to `SHA256SUMS`; `pg_restore --list` succeeds.

## 2. Migrate the 2 legacy projects

| Step | Command | Expected (rehearsal) |
|---|---|---|
| dry-run | `cli --mode=dry-run --projects=<A>,<B>` | 2 × MIGRATED, authority LEGACY |
| freeze | `cli --mode=freeze --projects=<A>,<B> --confirm=2` | 2 × FROZEN (without `--confirm`: `NOT_CONFIRMED`, nothing written) |
| apply | `cli --mode=apply --projects=<A>,<B> --confirm=2` | 2 × MIGRATED, revision 1, sha256 equal to dry-run |
| verify | `cli --mode=verify --projects=<A>,<B>` | 2 × VERIFIED |

Each step took < 1 s wall in the rehearsal (≤ 0.45 s per project). Abort at any point before §3:
`cli --mode=abort --projects=<A>,<B> --confirm=2` → LEGACY (staged document stays inert, reused only if unchanged).

## 3. Cutover (owner SQL, one transaction, count-checked)

```sql
BEGIN;
SELECT public."canvas_set_authority"(id, 'FROZEN', 'CANVAS', 'CUTOVER') FROM unnest(:'ids'::uuid[]) id;
SELECT count(*) = 2 AS ok FROM "CanvasWriteAuthority" WHERE "state" = 'CANVAS' AND "reason" = 'CUTOVER' AND "projectId" = ANY(:'ids'::uuid[]) \gset
\if :ok
COMMIT;
\else
ROLLBACK;
\endif
```

Reason codes match `^[A-Z_]{1,64}$`: **no digits** (`U6_CUTOVER` is refused, `22023`).

## 4. Un-pin the 7 empty projects (they become NEW; the first canvas save records CANVAS `NEW_PROJECT`)

```sql
BEGIN;
WITH d AS (DELETE FROM "CanvasWriteAuthority" WHERE "state" = 'LEGACY' AND "reason" = 'PRE_CANVAS_PIN' AND "projectId" = ANY(:'ids'::uuid[])
  AND NOT EXISTS (SELECT 1 FROM "Diagram" x WHERE x."projectId" = "CanvasWriteAuthority"."projectId")
  AND NOT EXISTS (SELECT 1 FROM "Board" x WHERE x."projectId" = "CanvasWriteAuthority"."projectId" AND x."scope" = 'project') RETURNING 1)
SELECT count(*) = 7 AS ok FROM d \gset
\if :ok
COMMIT;
\else
ROLLBACK;
\endif
```

## 5. Verify (read only)

- Inventory: CANVAS `CUTOVER` 2, CANVAS `NEW_PROJECT` 1 (the existing test project), no LEGACY/FROZEN row.
- Legacy rows md5 equal to §1 (legacy rows are kept for recovery, never changed).
- `cli --mode=freeze --projects=<A> --confirm=1` → `NOT_LEGACY`; `--mode=apply` → `NOT_FROZEN` (guards).

## 6. Rollback boundaries

| When | How | Rehearsed |
|---|---|---|
| Before §3 | CLI `--mode=abort` (FROZEN → LEGACY) | yes |
| After §3, before any canvas write | `canvas_set_authority(id,'CANVAS','LEGACY','ROLLBACK')` | yes (allowed) |
| After a canvas write | refused `UC007`; use `CANVAS→MAINTENANCE` (`REPAIR`), forward repair, back to CANVAS | yes |
| Whole database | `pg_restore` of §1 backup into a scratch DB, compare; restore only with separate approval | yes (hash-equal) |

The `ARCHLOOM_CANVAS_DOCUMENT` flag is **not** a rollback (F10).

## 7. Restart and browser check (E4)

Start the stack (`ARCHLOOM_UI_V2_PREVIEW=enabled ARCHLOOM_CANVAS_DOCUMENT=1`), then for `<A>`: canvas opens with the
migrated lesson, Play works, the legacy version restores architecture only, zero PUT on open/idle; `<B>`: architecture on
canvas; one former pin: first edit saves (NEW → CANVAS). Legacy board/diagram endpoints answer `409 LEGACY_READ_ONLY`.

## 8. Not covered here

F11 (projects above ~10 lessons; none in dev today), 05b chat cleanup (E9), P5 retirement (after integrated acceptance).

## 9. Execution record (dev, 2026-12-09, E3)

Tree `integration/magic-canvas-dev` `fb67f24`, CLI rebuilt from it. Files: `~/.archloom/u6-cutover-20261209/` (0700/0600; `SHA256SUMS`, step logs).

| Step | Result |
|---|---|
| Preconditions | stack stopped, no client on `archloom_diagrams`, load ≈ 16 |
| Inventory | CANVAS `NEW_PROJECT` 2 (dated inventory 1 + the E4 synthetic `eb64dc0b…`), LEGACY `PRE_CANVAS_PIN` 7, no authority 2 (`8ec39553…` 1 diagram + 1 board + 1 version, `d61f3521…` 1 diagram + 1 board); legacy md5 `4f548db6456f` |
| Backup | `dev-before-u6.dump` 209 335 bytes, sha256 `795acb0da5e73db1…`, `pg_restore --list` OK, 12/12 tables |
| dry-run | 2 × MIGRATED, 63 elements, 1 lesson, 1 version; max 480 ms |
| freeze without `--confirm` | `CANVAS_MIGRATION_NOT_CONFIRMED`, nothing written |
| freeze / apply / verify | 2 × FROZEN / 2 × MIGRATED rev 1, sha256 = dry-run (`858a7b44…`, `5bb8a0c2…`) / 2 × VERIFIED; each < 0.6 s per project |
| §3 FROZEN → CANVAS | committed, count 2, reason `CUTOVER` |
| §4 un-pin | committed, count 7 |
| §5 verify | CANVAS `CUTOVER` 2 + `NEW_PROJECT` 2, no LEGACY/FROZEN; legacy md5 unchanged `4f548db6456f`; guards: freeze `NOT_LEGACY`, apply `NOT_FROZEN` |
| §7 browser | `8ec39553…`: lesson on canvas, GET only (R15); legacy V1 restore architecture-only, lesson kept (R8; V2 created first and restored after → document byte-equal to V2, rev 3). `d61f3521…`: architecture on canvas, GET only. Former pin `7772fbed…`: first edit saved → CANVAS `NEW_PROJECT` rev 1; undone (rev 2, 0 elements). Pin `303a5e9c…` belongs to another account (access screen, nothing written) |
| After §7 | legacy tables Diagram, DiagramVersion, DiagramSaveOperation and project-scope Board byte-equal to the backup. The §1 md5 also covers personal chat boards: opening `7772fbed…` created its empty chat Board row (scope = user) + 1 BoardSaveOperation (by design, `/board/chat` stays). **Use a project-scope-only hash next time** |
| Stack | stopped; Compose infrastructure untouched |

Rollback from here: CANVAS→LEGACY is refused for `8ec39553…` (canvas writes exist, `UC007`) → use MAINTENANCE/repair; `d61f3521…` still allowed (no canvas write since cutover). Whole-DB restore only with separate approval.
