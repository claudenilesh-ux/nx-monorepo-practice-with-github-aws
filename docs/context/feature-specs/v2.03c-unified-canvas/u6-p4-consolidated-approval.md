# V2.03C — consolidated approval request

Date: 2026-12-09. Goal: finish the migration and leave one stable Magic Canvas application.
Companion files (same folder): `u6-cutover.runbook.md` (rehearsed), `p4-parity-matrix.md` (R1–R20, IG1–IG3), `u6-p4-p5-execution-plan.md` §6–§8 (evidence).
Executed since the first draft: E7b (polish merged), E4 (browser acceptance, §5), E1f (local acceptance approved), E3 (dev cutover executed, runbook §9). Not executed: no push of the Magic Canvas branch, no dev migration, no authority change, no legacy removal, no new dependency.

## 0. State

| Item | State |
|---|---|
| 13.07a | merged into `dev`: `2c4cd1a` (PR #57) |
| 13.07b | merged into `dev`: `d38bf12` (PR #58, head `cbe17f4`, CI green). STRICT re-review of `12606f0` PASS WITH NITS; the 2 doc nits fixed in `cbe17f4` |
| Integrated checkpoint | local branch `integration/magic-canvas-dev` (worktree `~/Desktop/nx-u5-reliability-rehearsal`): `501a520` = U5 `034bf62` + `dev` `d38bf12`, no conflicts; `ba966c3` adds the permanent lifecycle spec `apps/diagram-service/src/deadline-canvas-lifecycle.integration.spec.ts`. Not pushed |
| Tree checks on `ba966c3` | typecheck, lint, build: PASS (6 projects). Unit/Jest: next-app, canvas-web, canvas-core, service-auth, tutor-service PASS; diagram-service 3 timing failures at load ≈ 58 in that parallel run (N2); all pass in the clean run below |
| Clean DB run on `ba966c3` | fresh disposable test DB (drop/create, PUBLIC TEMP revoked, 4 migrations, test grants, 0 rows), Jest in band, load ≈ 11 on 12 cores: **566/566 tests, 27/27 suites, 0 skipped**, incl. the lifecycle spec 2/2 and the deadline suites 102/102. No assertion weakened, no production timeout changed |
| F10 / polish (E7b, done) | `ff9bea7` merges `0d93070` (F5–F9 + V1 `/editor` read only, includes F10 `b0fb9a4`) into `integration/magic-canvas-dev`; clean, tree as predicted; next-app + canvas-web typecheck/lint/test/build 8/8 |
| R5 fix (from E4) | `fb67f24` `fix(canvas-web): arrow keys pan the unified canvas (P4 R5 parity)`: 20 px pan with nothing selected, viewers too; new jsdom test fails without it, canvas-design 7/7; browser PASS. **Integrated tip: `fb67f24`** |
| Dev data touched by E4 | synthetic project "V203C P4 synthetic 1730" `eb64dc0b-8f59-40f5-af89-fd356768420d` (176 stored nodes, CANVAS); created for P4, delete when convenient. No other dev row changed |
| Main checkout | still on `feature/magic-canvas-integration` `034bf62` with another session's uncommitted P3 work; untouched |

## 1. Blockers vs non-blocking

**Genuine blockers (stop U6 or final acceptance until resolved)**

| # | Blocker | Blocks | Resolution |
|---|---|---|---|
| B1 | ~~P4 browser acceptance~~ **resolved by E4**: PASS 18, SUPERSEDED 2, PARTIAL 3. Remaining R8 and R15 need a migrated project (checked at runbook step 9, after E3); R16 browser needs a seeded invalid document (Jest-covered; run on the disposable DB) | — (none block E1f/E3) | runbook step 9 |
| B2 | ~~Dev backup before cutover~~ **resolved under E3** (`~/.archloom/u6-cutover-20261209/dev-before-u6.dump`): this session's `pg_dump` of the dev DB was refused by the permission classifier | U6 step 1 | developer runs the backup, or allows it under E3 |
| B3 | `feature/magic-canvas-integration` cannot advance while the main checkout holds uncommitted P3 work on `034bf62` | promoting the integrated checkpoint | E10 |

**Non-blocking (recorded, do not stop U6 on dev data)**

| # | Item | Why not blocking | Where |
|---|---|---|---|
| N1 | F11 large-board conversion exceeds the 3 s transaction (> ~5–10 lessons) | dev projects have ≤ 1 lesson (< 0.5 s each); failure mode is `TIMEOUT` with nothing written | E5 design, before any larger project |
| N2 | Deadline timing tests fail under extreme load (load > ~50): healthy call after 20 stalls returns UNCERTAIN, leftover requests counted by the next test; the `access-client.spec.ts` 3000 ms bound was never relaxed like 13.07b's | test-environment sensitivity; production behaviour is fail-closed; assertions not weakened | future test-hygiene item (isolate the leftover-request count, run deadline suites in band) |
| N3 | Abort *order* in `withDeadline` not guarded by a test; `withDeadline` name also exists in `service.ts` | behaviour verified by probes; naming only | 13.07a/b reports, future |
| N4 | V1 `/editor` turns read only only after its first refused save (`GET /diagram` carries no authority) | the save is refused server-side (409 `LEGACY_READ_ONLY`); no data risk | polish follow-up |
| N5 | U4.5/U4.6 migration test hits Jest 5 s under load | same root as N1 | E5 |
| N6 | R7: an over-limit canvas is refused client-side (no PUT, last save kept), but the note "The canvas was not saved (LIMIT_EXCEEDED at elements)…" shows only in the AI panel and the header keeps "Saved automatically" | nothing is lost or sent; behaviour is by design (`CanvasSession.save`) | polish follow-up: surface `canvas-invalid` in the workspace notice |

## 2. Decisions requested

| ID | Area | Decision | Recommendation |
|---|---|---|---|
| E4 | P4 browser acceptance | Run the P4 browser checks on the dev stack (ports 3000/3001/3003/3004, Clerk `localhost:3000`) on the integrated checkpoint + F10 + polish, with one synthetic project and one flag-off restart (R18) **Done** 2026-12-09 (§5); stack stopped, infra untouched |
| E7b | F5–F9 UI polish | Merge `b0fb9a4` (F10) and `0d93070` (F5–F9, V1 `/editor` read only) into `integration/magic-canvas-dev`. Checked: `git merge-tree` clean, and the two sides touch disjoint files (polish: next-app only; integration: service-auth, diagram-service, docs), so polish evidence (next-app 480/480, canvas-web 3/3, build) and the clean DB run both carry over **Done** (`ff9bea7`); trade-off F6a accepted with it |
| E1f | Final integrated acceptance | Accept V2.03C locally once E4 passes on the merged tree (`integration/magic-canvas-dev` + E7b) | **Approved 2026-12-09** by the developer: V2.03C accepted locally on `integration/magic-canvas-dev` `fb67f24`; R8/R15 (migrated project) and R16 (browser) stay open as post-cutover checks |
| E10 | Branch promotion | Fast-forward `feature/magic-canvas-integration` to the accepted integrated tip once the P3 work in the main checkout is committed or set aside (D8); P3 then rebases onto it. Push is a separate approval | Approve the order; push later |
| E3 | U6 cutover execution | Execute `u6-cutover.runbook.md` on the dev DB: 2 projects MIGRATED → CANVAS, 7 empty pins removed | **Done 2026-12-09** (runbook §9): backup taken under E3, 2 projects CANVAS `CUTOVER`, 7 pins removed, legacy rows unchanged |
| E5 | F11 large-board transactions | Design A below; implement after U6 | Approve design; implementation is a separate unit with its own tests |
| E9 | Membership-removal lifecycle (05b) | Q1 reuse the lifecycle topic and deletion worker; Q2 add `grantId` to the access answer in `libs/service-auth` (now unblocked: 13.07a/b merged); Q3 the ≥ 3 existing personal chat rows: delete-with-backup in the 05b migration, or keep as owner-less history | Q1, Q2 approve; Q3 developer's choice. Also add `BoardGrantRemoval` to `PROJECT_TABLES`; clear canvas-route browser keys on sign-out. Schedule after U6 |
| E11 | P5 retirement preparation | Approve the P5 removal *plan* (inventory in plan §4.2/§6.4); removals run only after U6 + E1f + the Q6 recovery check, each as its own change; no table dropped | Approve plan; first safe step: move shared helpers (`exactRecord`, `isUuid`, `REQUEST_DEADLINE_MS`, `version-history.css`, `diagram-store` exports) before any delete |
| E8 | `/editor` V1 at cutover | Read only for CANVAS projects (in `0d93070`) | Accept |

Recommended order: ~~E7b → E4 → E1f → E3~~ (done) → E10 → (E5, E9, E11 as the next units). Then ARCHLOOM Brain.

## 3. F11 / E5 — transaction boundary for large-board conversion

**Problem.** `dryRun`, `apply` and `verify` (`apps/diagram-service/src/canvas-migration.ts`) run `migrateProject` (and `verifyMigration` in verify) inside one `guardedTransaction` with `TRANSACTION_BOUNDS = { maxWaitMs 2000, serverMs 3000, clientMs 4000 }`. Conversion is CPU-bound and roughly linear: 10 lessons ≈ 2.7 s, 20 ≈ 7.2 s, 40 ≈ 13.2 s (loaded machine). Above ~5–10 lessons the project returns `TIMEOUT` and nothing is written: safe, but it can never migrate.

**Invariants any change must keep.**
1. Source consistency: the stored document is the conversion of exactly the legacy rows (Diagram/project Board revisions and every DiagramVersion row) present when it is written; `migratedFrom` records those revisions.
2. Atomic migration: CanvasDocument revision 1 and every LEGACY_ARCHITECTURE CanvasVersion are inserted, read back and committed in one transaction, or nothing is.
3. Tombstone protection: a deleted project (`lockProject` false) is never migrated or recreated.
4. Write authority: apply only as the owner role on a FROZEN project under the exclusive project lock; dry-run and verify READ ONLY as the API role.

**Design A (recommended): read → convert outside → recheck and write.**
- Phase 1, short transaction with today's role checks: `lockProject` (shared), authority, `readLegacy`, and for verify `readStored`. Commit; keep the rows.
- Convert (`migrateProject`, plus `verifyMigration` for verify) with no transaction and no lock held.
- Phase 2, one transaction exactly as today minus the conversion: `lockProject` (DELETED if tombstoned), authority again (apply: FROZEN or NOT_FROZEN), `readLegacy` again and compare with phase 1 row by row (revisions, version ids, names, createdBy/createdAt, snapshot JSON); any difference → `SOURCE_CHANGED`, write nothing. Verify also requires the stored rows unchanged. Then `existing()`, the inserts and the read-back as today.
- Why it holds: every check that guards the write runs in the same transaction as the write, under the same lock and role, so invariants 1–4 hold where it matters. FROZEN already refuses legacy writes (`UC001`), so `SOURCE_CHANGED` fires only on abort/delete races.
- Cost: one extra read of the legacy rows per project; change confined to `run`/`dryRun`/`apply`/`verify` in one file; no production timeout raised.
- Tests: 40-lesson apply/verify within bounds (U6.B1, kept uncommitted until then); legacy row changed between phases → `SOURCE_CHANGED`, no rows; tombstoned between phases → `DELETED`; abort between phases → `NOT_FROZEN`.

**Design B (not recommended):** a longer transaction timeout for the migration client only. Small change, but it raises a timeout to pass load, holds the exclusive lock for the whole conversion and still has a ceiling.

## 4. U6 cutover (summary of the runbook)

Backup (`pg_dump -Fc`) → dry-run → freeze → apply → verify → owner FROZEN→CANVAS (count-checked, reason `CUTOVER`) → un-pin 7 empty projects (count-checked) → legacy hash and inventory check → browser check. Abort before FROZEN→CANVAS: CLI `--mode=abort`. After cutover: CANVAS→LEGACY only while no canvas write exists (`UC007` otherwise; then CANVAS→MAINTENANCE). Rehearsed end to end on disposable Postgres with rollback, abort, re-cutover and backup-restore drills; legacy rows hash-equal throughout.

## 5. P4 browser results (E4, 2026-12-09, `integration/magic-canvas-dev` `fb67f24`)

PASS: R1 (12 components by keyboard and drag), R2, R5 (incl. arrow pan after `fb67f24`, no PUT on pan), R7 (refused client-side, by design; UX gap N6), R12 (1000 and 375 px, light and dark; 1440 from U5.10), R15 (new + CANVAS project GET only), R17, R18/F10, V1 `/editor` read only (409 `LEGACY_READ_ONLY`).
Polish: F5, F6a (tool pick opens no Properties), F6b (save note clear of the dock), F6c (Connect panel pans node clear), F6d (light ink on dark desk), F7 (Rehearse), F9 (Share note) PASS; F9 hidden-tab revalidation Jest only.
Open: R8 (restore a migrated legacy version) and R15 on a migrated project, at runbook step 9; R16 browser with a seeded invalid document.
Full rows: `p4-parity-matrix.md`.

## 6. P5 retirement preparation (inventory only)

Retire in P5: `@xyflow/react`, `editor/project-canvas.tsx` + `.css` (shell lines moved first), React Flow overrides in `ui-v2/workspace.css`, `diagram-mapper.ts` flow mappers, RF specs, P1 Design-mode branches, `fromSnapshot` copy, legacy `board` document kind, `SessionStore` (after `CanvasSession` is split from `Session`). Keep for recovery until every project is CANVAS and the flag is removed: `/diagram` routes, stores and tables, `/board` project scope, `canvas-migration.ts` + CLI, legacy replay, `PROJECT_TABLES`. Keep: `/board/chat`, `DocumentSync`, `component-catalog.ts`, project/access/share code. No table is dropped in P5.
