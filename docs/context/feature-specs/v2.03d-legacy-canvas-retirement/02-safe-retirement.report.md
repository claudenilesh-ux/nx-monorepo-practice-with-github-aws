# V2.03D.02 — Safe legacy canvas retirement (companion report)

## R0 — Inventory, dependency verification, environment classification, baseline

- Unit: **R0**. Approved 2026-12-18 in two steps: (1) non-destructive inventory, dependency verification and baseline regression; (2) after review of the first report, subject to storage preflight: E1 `pg_dump` backups, isolated copies of E7a and E13, restores into disposable databases, Owner/Editor/Viewer/Outsider access checks, web and iOS synthetic draft tests, read-only investigation of F-R0-1
- Revision: `dev` **`0830a65`** (PR #76, docs only, on top of `e7945b5`). Worktree `.claude/worktrees/r0-legacy`, branch `claude/project-thread-v3z1ys`
- Date: 2026-12-18. Risk class STRICT
- **R0 status: COMPLETE for everything this machine can prove; A10 PARTIAL** (iOS simulator smoke not run). Developer confirmations still open: G-EXT/E12, E8 (cloud), F-R0-1 sign-off, disposal of E4–E7 and E13. **R4 and R5 stay blocked** until those arrive. R1 and U1 not started
- Nothing was deleted, redirected or migrated. No original volume, existing database or historical backup was modified. All writes went to new disposable databases and new labelled volumes (`archloom.r0`); no paid AI provider was called; no code changed

### What R0 did not change (proof)

| Check | Result |
|---|---|
| Repository | Only this report, `r0-evidence/` screenshots, the tracker row and the README row (`git status`). A temporary draft-path spec was run and removed (kept outside Git as `~/.archloom/v203d-r0/r0-ios-draft.spec.ts`); `next-env.d.ts` rewritten by `next build` was restored |
| E1 and other live databases | Reads under `PGOPTIONS='-c default_transaction_read_only=on'`; identity printed first. `pg_dump` is a read |
| Original volumes | Byte count, file count, file-list hash and content hash taken **before and after** each copy: identical for all 6 (table below) |
| Historical backups (E9) | Read only. Pre-U6 dump sha256 re-checked after its restore: unchanged |
| Writes | Only to `archloom-r0-restore` (127.0.0.1:55450, `postgres:17`, volume `archloom-r0-restore-pg`) and `r0restore-c2a2` (no published port, volume `r0restore-c2a2-cluster`), both created for R0 |
| Evidence outside Git | `~/.archloom/v203d-r0/` (0700, files 0600): helpers, TSVs, dumps, checksums, Clerk test user IDs, disposable role passwords (never printed) |

### Storage preflight (before any copy or restore)

| Item | Value |
|---|---|
| Host data volume | 466 GiB, **19 GiB free** at preflight (14 GiB free after R0) |
| Docker | images 2.04 GB, local volumes 3.52 GB (255 MB reclaimable) |
| Expected overhead | copies ≈ 340 MB, restores ≈ 1.5 GB budget. Actual: copies 354 MB, restore volumes 262 MB, dumps 94 kB |
| Target identity | every restore target is a new database on a new container named `*r0*`, checked with `current_database()`, `current_user`, server address before writing; E1 (`nx-learning-postgres-1`) never a write target |

### Dependency re-verification at `0830a65`

`git diff --name-only e7945b5 0830a65 | grep -v '^docs/'` is **empty**: PR #76 changed 44 files, all under `docs/`. The audit at `d02cabd` therefore still holds exactly (`git diff --stat d02cabd e7945b5 -- apps libs` empty, recorded in the first report).

| Check | Result |
|---|---|
| V1 file line counts | `project-canvas.tsx` 229, `.css` 75, `use-diagram.ts` 430, `diagram-api.ts` 181, `version-history.tsx` 62, `editor.tsx` 935, `component-catalog.ts` 88, `diagram-mapper.ts` 76, `canvas-mapper.ts` 32 — identical to audit §0 |
| `@xyflow`/`react-flow` references | `project-canvas.tsx`, `.css`, `diagram-mapper.ts`, `use-diagram.ts`, `ui-v2/workspace.css` (3 rules); specs `project-canvas`, `editor-history`, `editor-persistence`; `package.json:91` `^13.0.3`. `apps/mobile`: none |
| `canvas-mapper.ts` | only `specs/canvas-mapper.spec.ts` imports it |
| Production canvas | `canvas-workspace.tsx:284` `unified: true` |
| Re-export shims | `ui-v2/board-api.ts` (2 lines), `canvas-api.ts` (5); importers: `editor.tsx`, `canvas-history.tsx`, `canvas-workspace.tsx`, `tutor-workspace.tsx` + 6 specs |
| Mobile imports | `canvas-core` ×15, `canvas-sync` ×6, `canvas-react` ×2, `project-data`, `tutor-api`. From `canvas-sync`: `BoardApi`, `BoardApiError`, `CanvasApi`, `CanvasStore`, `DocumentSync`, `DeviceCache`, `DRAFT_PREFIX`, `DRAFT_PREFIX_V3`, `dropLegacy`, `draftFor`, `draftKey`, `writeDraft`, `route`, `canonical`, `ProjectsApi`, `ProjectsApiError` + types. No V1, React Flow, `SessionStore`, `TutorWorkspace` or `ui-v2` import |
| M-1 copy | `apps/mobile/src/app.tsx:62` unchanged |

### R0.1 / R0.2 / R0.6 — Read-only inventory (running local server)

Query set (`~/.archloom/v203d-r0/r0.sh`, container-overridable `r0c.sh`): authority state × reason; projects with legacy rows and no authority row; `CanvasDocument` by `schemaVersion`; `CanvasVersion` by `kind` × `schemaVersion`; legacy row counts; tombstones and quarantine; **project-scope legacy hash** (R0.2: `Diagram`, `DiagramVersion`, `DiagramSaveOperation`, project-scope `Board` and `BoardSaveOperation`; personal chat rows excluded as the U6 lesson requires) and, for continuity, the U6 formula. Project databases: projects, distinct owners, share grants by role.

| | E1 `archloom_diagrams` / `archloom` (dev) | E2 `archloom_diagrams_test` / `archloom_test` | E3 `archloom_diagrams_rehearsal_20261209` | E3b `archloom_restore_check_20261204` |
|---|---|---|---|---|
| Authority | CANVAS `NEW_PROJECT` 2 | CANVAS 330 (`NEW_PROJECT` 290, `UNIT_TEST` 40), FROZEN 39, LEGACY 13, MAINTENANCE 1, none 1,943 | FROZEN `MIGRATION_FREEZE` 4 | n/a (project DB) |
| Legacy rows without authority row | **0** | 1,943 (synthetic) | 0 | n/a |
| `CanvasDocument` by schema | v2: 2 | v1: 222, v2: 135 | v1: 2 | n/a |
| `CanvasVersion` kind/schema | CANVAS/2: 1 | CANVAS/1: 733, CANVAS/2: 39, LEGACY_ARCHITECTURE/1: 120 | LEGACY_ARCHITECTURE/1: 1 | n/a |
| Diagram / DiagramVersion / DiagramSaveOperation | 0 / 0 / 0 | 1,916 / 4,400 / 61,925 | 4 / 1 / 11 | n/a |
| Board project / personal chat | 0 / 5 | 196 / 245 | 3 / 3 | n/a |
| Tombstone / quarantine | 1 / 0 | 764 / 421 | 8 / 0 | n/a |
| R0.2 project-scope hash | `d41d8cd98f00b204e9800998ecf8427e` (empty) | `85850adc5d11d036fa76595742b05ae9` | `9004906e2f9d82dc16b12e5b2a1ee203` | n/a |
| U6-formula hash | `b299a55346c597be7e2b917493e2b6e8` | `39900953babee34592943a5311effd60` | `9689b879f5d599090f493e43c9e4e34d` | n/a |
| Migrations (diagrams) | 5, last `20261214120000_canvas_format_2` | 5, same | 4, last `20261208120000_canvas_persistence` | — |
| Projects / owners | 3 / 2 | 6 / 3 | — | 6 / 2 |
| Share grants by role (R0.6) | EDITOR 2 | EDITOR 1, VIEWER 3 | — | VIEWER 1 |
| Migrations (project) | 7, last `20261204120000_lifecycle_local_environment` | 7, same | — | 5, last `20261202090000_outbox_smtp_mode` |

E1 cross-check: 2 projects in both databases; 1 project with no canvas, authority or legacy row (created 2026-12-17), which `canvas-store.ts:25` treats as **NEW**, not legacy; 0 canvas rows without a project.

### R0.3 — E1 backups (`pg_dump -Fc`, read only on E1)

| Archive (`~/.archloom/v203d-r0/`) | Size | sha256 | `pg_restore --list` |
|---|---|---|---|
| `E1-archloom-20261218T042600Z.dump` | 22,852 B | `bbb13e3138eff8015b68d79e9768d78a68cf6a03e85694e12cd40065aa73a3df` | OK, 5 table-data entries |
| `E1-archloom_diagrams-20261218T042600Z.dump` | 70,745 B | `789d81e5ddd11a5782956ab8b41d48768eeb7cfb9a62f594dcacfcac6a5b3f8b` | OK, 12 table-data entries |
| `E1-globals-no-passwords.sql` | roles only (9), no passwords | — | — |

### R0.1c — E7a and E13 through isolated copies only

Each source volume was copied into a new labelled volume by a throwaway container that mounted the source **read only**; a disposable `postgres:17` then ran on the copy only, with every inventory query read only. Fingerprints of each original before and after the copy, and of the copy:

| # | Source volume | Copy | Bytes / files | Content hash (before = copy = after) | PostgreSQL |
|---|---|---|---|---|---|
| E7a | `archloom-c1acc-postgres` | `r0copy-e7a` | 82,107,151 / 1,951 | `9f11f2f3c960fce4` | 17 |
| E13a | `7f9561e6…` | `r0copy-e13a` | 41,744,421 / 4 | `0dc1c324afa52e27` | none (Redis AOF) |
| E13b | `b1df65ec…` | `r0copy-e13b` | 66,147,173 / 1,331 | `3fce1317b3f17a47` | 17 |
| E13c | `6b07434d…` | `r0copy-e13c` | 90,723,566 / 2,397 | `59d611e2b210dbb6` | 17 |
| E13d | `c43157ae…` | `r0copy-e13d` | 57,110,736 / 1,629 | `f677cb18db62f8f7` | 17 |
| E13e | `f890d9f5…` (the additional 2.7 kB volume) | `r0copy-e13e` | 10,855 / 3 | `8a8eefd8f00fb563` | none (Redis AOF) |

Inventory of the copies:

| Copy | Databases | Finding | Class |
|---|---|---|---|
| E7a | `archloom`, `archloom_test`, `archloom_diagrams_test` | every table **0 rows** (C1 acceptance stack, emptied) | **NO DATA** |
| E13a | Redis AOF | rate-limit and test keys only (`archloom:ratelimit…`, `oomtest`); no project data | **NO PROJECT DATA** |
| E13b | `archloom_diagrams` | authority CANVAS `CUTOVER` 1, `NEW_PROJECT` 2, `REPAIR` 1; Diagram 2, project Board 2; 0 legacy rows without authority; project-scope hash `2f0774e4…eb87`; 4 migrations | **HISTORICAL COPY** (pre-format-2 dev snapshot, all projects CANVAS) |
| E13c | `archloom_diagrams_test`, `rehearsal_a/b/c` | test DB empty; rehearsals: 1 CANVAS project each in a/b, c empty; all hashes empty | **REHEARSAL, NO LEGACY DATA** |
| E13d | `archloom_local`, `devcopy` | `devcopy`: CANVAS `CUTOVER` 2, `NEW_PROJECT` 3, tombstone 8; project-scope hash `e3c73c70…4286` (= the pre-U6 legacy rows, retained after cutover); 5 migrations | **HISTORICAL COPY** of dev at C2a time (same content as E9 `c2a2-20261214`) |
| E13e | Redis AOF, 2.7 kB | a few keys, no project data | **NO PROJECT DATA** |

No copy holds a project in LEGACY state or legacy rows without an authority row. Legacy rows that exist (E13b, E13d) belong to projects already cut over to CANVAS and are also preserved in E9.

### R0.7 — Restores into disposable databases

| Source | Target (disposable) | Result |
|---|---|---|
| E9 `u6-cutover-20261209/dev-before-u6.dump` (historical) | `restore_pre_u6_diagrams` on `archloom-r0-restore` | authority CANVAS 2, **LEGACY `PRE_CANVAS_PIN` 7**, none 2; U6-formula hash **`4f548db6456f1ffe0c7109934ecc60d3` = U6 pre-cutover record**; project-scope `e3c73c70…4286`; tombstone 8. Archive sha256 unchanged after restore |
| E1 dumps (current) | `restore_e1_diagrams`, `restore_e1_project` | identical to live E1: CANVAS 2, legacy 0, hashes `d41d8cd9…` / `b299a553…`, 3 projects, 2 owners, EDITOR 2, same migrations |
| E9 `c2a2-20261214/postgres-data-20261214.tar` (cluster) | `r0restore-c2a2` (volume `r0restore-c2a2-cluster`) | starts cleanly; `archloom` 11 projects, 3 owners, EDITOR 2, VIEWER 3, all 9 U6 project IDs present; `archloom_diagrams` CANVAS `CUTOVER` 2, `NEW_PROJECT` 3, project-scope `e3c73c70…`, tombstone 8 (= C2a fingerprint) |

Format check on the pre-U6 restore (`f1-check.ts`, canvas-core parser): 2 canvas documents, 2 canvas versions, 5 legacy architecture versions; all `parseCanvasDocument` ok, `upgradeToFormat2` ok, format-2 re-parse ok.

Application stack for R0.6/R0.8 (`stack.cjs`): express-api :3101, diagram-service :3103 (`isolated-test`, write format 2), Next :3000, all on `archloom-r0-restore`. `archloom_test` there = the c2a2 project database with one owner remapped to the Clerk **Owner** test identity and Editor/Viewer grants on two projects; `archloom_diagrams_test` = a second restore of the pre-U6 dump. After every check the legacy rows were unchanged: project-scope hash still `e3c73c70…`, Diagram revisions 10 and 1, canvas revision 25.

### R0.6 — Owner / Editor / Viewer / Outsider access (disposable stack)

Browser: **`archloom-browser`** (Chrome DevTools MCP, `--isolated`), one isolated context per identity; sign-in with the Clerk development test code; each identity re-checked from `Clerk.user` before the calls; only status, role and counts recorded. Pre-flight: Clerk keys `pk_test_`/`sk_test_`, database host 127.0.0.1:55450 (disposable).

Projects: **Shared** `8ec39553…` (Owner + Editor + Viewer; no authority row → served as legacy), **Shared2** `d61f3521…` (same grants), **LEGACY** `7772fbed…` (`PRE_CANVAS_PIN`, Owner only), **CANVAS** `b597c106…` (`NEW_PROJECT`, Owner only).

| Identity | Shared: project / collaborators / legacy diagram / canvas | LEGACY project (all four routes) | CANVAS project (all four routes) |
|---|---|---|---|
| Owner `archloom-owner+clerk_test` | 200 OWNER / 200 (2) / 200 rev 10, 3 nodes / 200 authority LEGACY, not writable | 200 OWNER / 200 (0) / 200 / 200 LEGACY, not writable | 200 OWNER / 200 (0) / 200 / 200 **CANVAS, writable, rev 25** |
| Editor `archloom-editor+clerk_test` | 200 EDITOR / **403 FORBIDDEN** / 200 rev 10 / 200 LEGACY | 404 `PROJECT_NOT_FOUND` | 404 `PROJECT_NOT_FOUND` |
| Viewer `archloom-viewer+clerk_test` | 200 VIEWER / **403 FORBIDDEN** / 200 rev 10 / 200 LEGACY | 404 `PROJECT_NOT_FOUND` | 404 `PROJECT_NOT_FOUND` |
| Outsider `archloom-outsider+clerk_test` | **404 `PROJECT_NOT_FOUND`** on all four | 404 | 404 |

Negative writes (valid request bodies): Viewer `PUT /diagram` on Shared → **403 `FORBIDDEN`**, revision stays 10; Outsider `PUT /diagram` on Shared → **404**. Shared2 matched Shared for every identity. Matches the existing contract (ai-workflow-rules "Fixtures").

### R0.8 — Synthetic draft compatibility

**Web (browser, Owner, CANVAS project `b597c106…`).** The project is stored as format 1 (`schemaVersion` 1, revision 25) and served as format 2 (`schemaVersion` 2) by the format-2 writer setting, which is the case drafts must survive. Synthetic drafts were placed in the isolated context's `localStorage` only; nothing was saved.

| # | Stored draft | Expected (§9.5, IR-1) | Observed | Evidence | Status |
|---|---|---|---|---|---|
| W1 | v2 (`archloom.v2.canvas-draft:`), valid format-1 text, base 25 | offered as upgraded draft; v2 kept | "You have unsaved changes to this canvas." with Discard / Continue; v2 key still present | `r0-evidence/w1-v2-draft-offered-on-format2.png` | PASS |
| W2 | same, base 20 (stale) | offered with conflict notice | offer + "The canvas has been saved elsewhere since then. Continuing lets you load the latest canvas or keep yours." | `r0-evidence/w2-stale-v2-draft-conflict-notice.png` | PASS |
| W3 | v2 that cannot be upgraded | not offered, kept, reported | canvas opens; status "Unsaved changes from another canvas format are kept in this browser…"; v2 value byte-identical | `r0-evidence/w3-unupgradable-v2-draft-kept.png` | PASS |
| W4 | own v3 (`archloom.v3.canvas-draft:`), format-2 text | offered | offer dialog shown | snapshot | PASS |

Synthetic keys removed afterwards; server canvas still revision 25, CANVAS.

**iOS draft path (library level).** The iOS app stores drafts through `DeviceCache` over AsyncStorage (prefixes `archloom.v2.canvas-draft:`, `archloom.v3.canvas-draft:`, memory, canvas; `apps/mobile/src/platform.ts`) and calls the shared `draftFor` / `dropLegacy` (`apps/mobile/src/app.tsx:169`). A temporary jest spec drove exactly that path with an AsyncStorage-shaped backend and the real stored document of `b597c106…`: **5/5 passed** — I1 v2 draft offered upgraded and still on disk after flush and re-hydration (app restart); I2 v2 draft equal to the server removed; I3 un-upgradable v2 kept byte-identical; I4 IR-1, the v2 draft removed only while text and base still match, and never by a source without `from`/`fromBase`; I5 own v3 offered, a v3 draft on a format-1 canvas kept. **The iOS simulator smoke (real app, real AsyncStorage) was not run.**

### Finding F-R0-1 — E1 data removed between 2026-12-14 and 2026-12-16: explained

The read-only investigation found the cause. On **2026-12-16 at 06:35 UTC** the developer asked, in a project thread, to "remove all old data from database so i can test with fresh data". At 06:37 UTC that session took `pg_dump` backups of `archloom`, `archloom_diagrams` and `archloom_notifications` into its own session scratchpad, then ran `TRUNCATE "Project", "ProjectCollaborator", "ProjectOutbox", "ProjectLifecycleOutbox" CASCADE` on `archloom` and truncated the data tables of `archloom_diagrams` (migrations kept). Sources: that session's transcript (`c5976791…`, read only) and the PostgreSQL log. This matches every observation: the 9 U6 projects gone, tombstones 8 → 1 (the 1 is dated after the reset), all current projects created 2026-12-16/17, data directories not recreated.

- The reset was **intentional and developer-requested**, not an application defect, and not caused by R0.
- The reset session's own backups no longer exist (session scratchpad cleared). The pre-reset state is preserved in E9 `c2a2-20261214/` and `c2a-rollout-20261214/` and in E13d; R0.7 restored the c2a2 cluster successfully.
- Asking the developer only to confirm that no data from 2026-12-14 to 12-16 needs to be kept beyond those backups.

### R0.4 / A10 — Baseline regression (`--skip-nx-cache`, no `RUN_DATABASE_TESTS`, no provider keys)

| Project | typecheck | lint | test | build |
|---|---|---|---|---|
| next-app | no target | 0 errors, 28 warnings | 28 suites, **607 passed** | **PASS** (with the local dev env loaded; without it `next build` stops at `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`/`CLERK_SECRET_KEY is required`) |
| canvas-core | PASS | 0 errors, 114 warnings | 23 suites, **190 passed** | — |
| canvas-react | PASS | 0 problems | no target | — |
| canvas-sync | PASS | 0 problems | 3 suites, **9 passed** | — |
| canvas-web | PASS | 0 errors, 40 warnings | 3 suites, **4 passed** | — |
| tutor-api | PASS | 0 problems | 1 suite, **9 passed** | — |
| diagram-service | PASS | 0 errors, 2 warnings | 21 suites passed, **7 suites skipped** (DB-gated); **497 passed, 95 skipped** | PASS |
| mobile (A10) | PASS | 0 errors, 21 warnings | **no test target** | — |

Skipped-test records (kept as recorded): diagram-service 7 suites / 95 tests skipped because `RUN_DATABASE_TESTS` is unset; mobile has no test target; canvas-react has no test target. **Flake (pre-existing, non-blocking):** in the first parallel run `diagram-service/src/board.spec.ts` failed 8 tests on the `beforeAll(realSession)` 5 s hook timeout while `canvas-core:test` ran beside it; run alone, 497/497. The `0830a65` re-check needs no re-run: no file outside `docs/` changed.

**A10 = PARTIAL:** typecheck PASS, lint 0 errors, test N/A, iOS draft path PASS at library level; **iOS simulator smoke NOT RUN**.

### R0.5 — Decision record per environment

| # | Category | R0.5 status | Blocks R4/R5? | Clears when |
|---|---|---|---|---|
| E1 local dev | Active, user-serving | **CLEAR** (all CANVAS/NEW, 0 legacy rows); backed up (R0.3) | No | — |
| E2 test DBs | Isolated fixtures | **PROTECTED** | No | — |
| E3 rehearsal copy | Isolated rehearsal | **PROTECTED** | No | — |
| E3b restore-check copy | Isolated restore copy | **PROTECTED** | No | — |
| E4, E5, E6 | Stopped stacks, 0 B | **NO DATA**; PROTECTED | No | DISPOSABLE only if the developer says so |
| E7a C1 acceptance volume | Stopped stack | **NO DATA** (copy: every table 0 rows) | No longer | DISPOSABLE only if the developer says so |
| E7b `archloom-integ-d15` | Stopped container | **NO DATA** (tmpfs) | No | — |
| E8 cloud | Active profile | **UNKNOWN** (no `.env.cloud` on this machine) | **Yes** | Developer states whether the cloud database exists; inventory under separate cloud-credential approval if it does |
| E9 backups | Historical backups | **PROTECTED**, restore proven (R0.7) | No | — |
| E10 devices | Client devices | Readers retained; web + iOS draft path proven (R0.8) | No | iOS simulator smoke |
| E11 CI | Not a data environment | n/a | No | — |
| E12 external | Unknown | **UNKNOWN** | **Yes** | G-EXT written confirmation |
| E13a/e | Redis volumes | **NO PROJECT DATA** | No longer | DISPOSABLE only if the developer says so |
| E13b, E13d | Historical PostgreSQL copies | **HISTORICAL** (CANVAS only; legacy rows already in E9) | No longer | Keep or dispose on the developer's word |
| E13c | Rehearsal copies | **NO LEGACY DATA** | No longer | as above |

**Result:** R1–R3 are not blocked. **R4 and R5 stay blocked only by E8 and E12** (external confirmations), as the spec expects.

### R0 acceptance matrix

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| R0.1 | Inventory of every environment | Read-only SQL; Docker metadata; isolated copies | Tables above | **PASS** for every local environment; E8 BLOCKED (not configured here) |
| R0.1a | E8 behaviour in cloud mode | Browser | No `.env.cloud` on this machine | **BLOCKED** (developer) |
| R0.1b | G-EXT written confirmation | Developer | — | **BLOCKED** (developer) |
| R0.1c | Stopped stacks via isolated copies | Read-only-mounted copy, before/after fingerprints | 6 copies, originals unchanged | **PASS** |
| R0.2 | Project-scope legacy hash baseline | Read-only SQL | E1 `d41d8cd9…`, E2 `85850adc…`, E3 `9004906e…`, pre-U6 `e3c73c70…` | **PASS** |
| R0.3 | `pg_dump -Fc` of E1, sha256, `pg_restore --list` | Dump | 2 archives, checksums, lists OK | **PASS** |
| R0.3a | E9 archives read only, sha256 | `shasum`, `pg_restore --list` | 18 hashed, all recorded sums OK | **PASS** |
| R0.4 | Baseline `typecheck lint test build` | nx, `--skip-nx-cache` | Table above; skips and flake recorded | **PASS** |
| R0.5 | Decision record per environment | Above | 2 UNKNOWN rows (E8, E12) | **PASS** (as a record) |
| R0.6 | Share grants + Owner/Editor/Viewer/Outsider | SQL + isolated browser | Access table above | **PASS** |
| R0.7 | Restore test on disposable databases | Restore + hash | pre-U6 hash = U6 record; E1 restore = live; c2a2 cluster OK | **PASS** |
| R0.8 | Synthetic web/iOS draft baseline | Browser + draft-path spec | W1–W4, I1–I5 | **PASS** (web); **PARTIAL** (iOS: library path PASS, simulator smoke not run) |
| A10 | Mobile checks green | nx + draft path | typecheck PASS, lint 0 errors, no test target | **PARTIAL** until iOS smoke |
| F-R0-1 | Explain the E1 data removal | Read-only log/transcript review | Developer-requested reset 2026-12-16 06:37 UTC | **EXPLAINED** (developer to confirm) |

### R0 resources kept until the developer accepts

Disposable, all labelled `archloom.r0`: containers `archloom-r0-restore`, `r0restore-c2a2` (stopped after R0); volumes `archloom-r0-restore-pg` (101 MB), `r0restore-c2a2-cluster` (161 MB), `r0copy-e7a`, `r0copy-e13a…e` (354 MB). Removal on acceptance: `docker rm archloom-r0-restore r0restore-c2a2` and `docker volume rm` of those eight names only. E1 dumps stay in `~/.archloom/v203d-r0/`.

### Still needed from the developer

1. **G-EXT / E12:** any deployment, device build or Clerk instance outside this machine.
2. **E8:** does the Prisma Postgres cloud database still exist and hold projects.
3. **F-R0-1:** confirm the 2026-12-16 reset was intended and nothing beyond the E9 backups needs keeping.
4. Whether E4–E7 and E13 may be recorded DISPOSABLE, and whether the R0 copies and restores may be removed.
5. **iOS simulator smoke** to close A10.

Not started: R1 and U1.
