# V2.03D.02 — Safe legacy canvas retirement (companion report)

## R0 — Inventory, dependency verification, environment classification, baseline

- Unit: **R0**. Approved 2026-12-18 in two steps: (1) non-destructive inventory, dependency verification and baseline regression; (2) after review of the first report, subject to storage preflight: E1 `pg_dump` backups, isolated copies of E7a and E13, restores into disposable databases, Owner/Editor/Viewer/Outsider access checks, web and iOS synthetic draft tests, read-only investigation of F-R0-1; (3) after review of PR #77: iOS simulator smoke on the isolated R0 restore stack, R0 recorded PARTIAL until the outstanding checks are complete, developer confirmations recorded, conflict-marker check
- Revision: `dev` **`0830a65`** (PR #76, docs only, on top of `e7945b5`). Worktree `.claude/worktrees/r0-legacy`, branch `claude/project-thread-v3z1ys`
- Date: 2026-12-18. Risk class STRICT
- **R0 status: COMPLETE.** Formally accepted by the developer on 2026-12-18 (05:46 UTC), after the iOS simulator smoke and the full R0.8 draft baseline (v2 and v3 keys, CANVAS and LEGACY, web and iOS, key names and hashes) made every check PASS. The developer confirmed E8, E12 and F-R0-1 (below). Approved cleanup P1–P4 done; P5 not approved, so every original volume stays. **R4 and R5 stay blocked** (developer instruction). R1 (plan only, not authorized) and U1 not started
- Nothing was deleted, redirected or migrated. No original volume, existing database or historical backup was modified. All writes went to new disposable databases and new labelled volumes (`archloom.r0`); no paid AI provider was called; no code changed

### What R0 did not change (proof)

| Check | Result |
|---|---|
| Repository | Only this report, `r0-evidence/` screenshots, the tracker row, the README rows and the conflict-marker check in `ai-workflow-rules.md` (`git status`). A temporary draft-path spec was run and removed (kept outside Git as `~/.archloom/v203d-r0/r0-ios-draft.spec.ts`); `next-env.d.ts` rewritten by `next build` was restored |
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

Application stack for R0.6/R0.8 (`stack.cjs`): express-api :3101, diagram-service :3103 (`isolated-test`, write format 2), Next :3000 (step 2) and :3200 (step 3, because another session's dev server held :3000; that server was not touched), Metro :8081 for the iOS app, all on `archloom-r0-restore`. `archloom_test` there = the c2a2 project database with one owner remapped to the Clerk **Owner** test identity and Editor/Viewer grants on two projects; `archloom_diagrams_test` = a second restore of the pre-U6 dump. After every check the legacy rows were unchanged: project-scope hash still `e3c73c70…`, Diagram revisions 10 and 1, canvas revision 25.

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

**iOS draft path (library level).** The iOS app stores drafts through `DeviceCache` over AsyncStorage (prefixes `archloom.v2.canvas-draft:`, `archloom.v3.canvas-draft:`, memory, canvas; `apps/mobile/src/platform.ts`) and calls the shared `draftFor` / `dropLegacy` (`apps/mobile/src/app.tsx:169`). A temporary jest spec drove exactly that path with an AsyncStorage-shaped backend and the real stored document of `b597c106…`: **5/5 passed** — I1 v2 draft offered upgraded and still on disk after flush and re-hydration (app restart); I2 v2 draft equal to the server removed; I3 un-upgradable v2 kept byte-identical; I4 IR-1, the v2 draft removed only while text and base still match, and never by a source without `from`/`fromBase`; I5 own v3 offered, a v3 draft on a format-1 canvas kept.

**iOS simulator smoke (step 3, real app, real AsyncStorage).** iPhone 15 Pro simulator, iOS 26.5, Expo Go loading the worktree's `apps/mobile` from Metro, pointed at the disposable stack (express :3101, diagram :3103, `archloom-r0-restore`). Sign-in by Clerk email code with the development test identities. Drafts were placed in Expo Go's AsyncStorage manifest for this simulator only, while the app was terminated; "restart" means `simctl terminate` and relaunch.

| # | Check | Observed | Evidence | Status |
|---|---|---|---|---|
| S1 | Editor signs in | project list loads | `r0-evidence/ios-01-editor-projects.png` | PASS |
| S2 | Owner signs in | "My projects · 5" | `ios-02-owner-projects.png` | PASS |
| S3 | Owner opens CANVAS `b597c106…` | canvas opens writable (Board, Share) | `ios-03-owner-canvas-project.png` | PASS |
| S4 | Owner opens LEGACY-served `8ec39553…` (no authority row) | opens in the legacy route, no canvas writes | `ios-04-owner-legacy-project.png` | PASS |
| S5 | v2 draft (format 1, base 25) on CANVAS, 2 restarts | "You have unsaved changes to this canvas." with Discard / Continue after each restart; key still on disk | `ios-05-v2-draft-offered-after-restart.png` | PASS |
| S6 | un-upgradable v2 draft, restart | not offered; app reports that unsaved changes are kept; value on disk byte-identical | `ios-06-unupgradable-draft-kept.png` | PASS |
| S7 | Viewer signs in | "My projects" empty, "Shared with me · 2"; shared project opens without edit tools | `ios-07-viewer-projects.png` | PASS |

**R0.8 hash baseline (spec R0.8; reused by R3.9).** The same four synthetic drafts on web and iOS for the Owner test identity, content never recorded. CANVAS = `b597c106…` (served format 2, revision 25); LEGACY = `8ec39553…` (no authority row, served as legacy). Value = `{"base":N,"text":<empty document of that format>}`, N = 25 for CANVAS and 0 for LEGACY. sha256 (first 16 hex) of the stored value:

| Key (`<owner>` = Owner test user id) | sha256 | iOS: seeded → after CANVAS open + restart → after LEGACY open + restart | Web: seeded → after CANVAS open → after LEGACY open + reload |
|---|---|---|---|
| `archloom.v2.canvas-draft:<owner>:b597c106-36af-4ebb-8422-815d06866bfd` | `4693303fcd4274b1` | identical | identical |
| `archloom.v3.canvas-draft:<owner>:b597c106-36af-4ebb-8422-815d06866bfd` | `d61027ff428ec447` | identical | identical |
| `archloom.v2.canvas-draft:<owner>:8ec39553-639b-4277-9c57-8af66e3aacb8` | `6c54d8c3fbae0d27` | identical | identical |
| `archloom.v3.canvas-draft:<owner>:8ec39553-639b-4277-9c57-8af66e3aacb8` | `f248921e0a60f212` | identical | identical |

- CANVAS: the own v3 draft is offered ("You have unsaved changes to this canvas.", Discard / Continue with my changes) on iOS (`ios-08-r08-canvas-draft-offered.png`) and web (`w5-r08-canvas-v3-draft-offered.png`); the v2 key stays. Neither button was pressed.
- LEGACY: no offer, the project opens in the legacy route, both keys untouched (`ios-09-r08-legacy-no-offer.png`, `w6-r08-legacy-no-offer.png`).
- No other draft key appeared; server unchanged afterwards (CANVAS revision 25, state CANVAS; LEGACY project still has no authority row).
- After acceptance the exact values, full hashes and steps were preserved (R3.9 baseline, below) and the four keys were then removed from the simulator and the browser context (cleanup P4).

### Finding F-R0-1 — E1 data removed between 2026-12-14 and 2026-12-16: explained

The read-only investigation found the cause. On **2026-12-16 at 06:35 UTC** the developer asked, in a project thread, to "remove all old data from database so i can test with fresh data". At 06:37 UTC that session took `pg_dump` backups of `archloom`, `archloom_diagrams` and `archloom_notifications` into its own session scratchpad, then ran `TRUNCATE "Project", "ProjectCollaborator", "ProjectOutbox", "ProjectLifecycleOutbox" CASCADE` on `archloom` and truncated the data tables of `archloom_diagrams` (migrations kept). Sources: that session's transcript (`c5976791…`, read only) and the PostgreSQL log. This matches every observation: the 9 U6 projects gone, tombstones 8 → 1 (the 1 is dated after the reset), all current projects created 2026-12-16/17, data directories not recreated.

- The reset was **intentional and developer-requested**, not an application defect, and not caused by R0.
- The reset session's own backups no longer exist (session scratchpad cleared). The pre-reset state is preserved in E9 `c2a2-20261214/` and `c2a-rollout-20261214/` and in E13d; R0.7 restored the c2a2 cluster successfully.
- **Developer confirmed 2026-12-18: no previously removed data needs to be recovered.** F-R0-1 is closed as an intentional development reset.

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

**A10 = PASS** (step 3): typecheck PASS, lint 0 errors, no test target (recorded), iOS draft path PASS at library level, **iOS simulator smoke PASS** (S1–S7 and the R0.8 baseline above).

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
| E8 cloud | Cloud profile | **NOT IN USE** (developer-confirmed 2026-12-18: only the local PostgreSQL database is used; no `.env.cloud` on this machine; not inventoried, no cloud credentials used) | No longer, on the record | If the cloud profile is ever used again, it goes through R0 inventory first |
| E9 backups | Historical backups | **PROTECTED**, restore proven (R0.7) | No | — |
| E10 devices | Client devices | Readers retained; web + iOS drafts proven on the real apps (R0.8, S1–S7); hash baseline recorded | No | — |
| E11 CI | Not a data environment | n/a | No | — |
| E12 external | External deployments | **NONE** (developer-confirmed 2026-12-18: ARCHLOOM is not deployed anywhere externally; in development, no real production users) | No longer, on the record | — |
| E13a/e | Redis volumes | **NO PROJECT DATA** | No longer | DISPOSABLE only if the developer says so |
| E13b, E13d | Historical PostgreSQL copies | **HISTORICAL** (CANVAS only; legacy rows already in E9) | No longer | Keep or dispose on the developer's word |
| E13c | Rehearsal copies | **NO LEGACY DATA** | No longer | as above |

**Result:** R1–R3 are not blocked. The developer's confirmations clear E8 and E12 as data blockers on the record; **R4 and R5 nevertheless stay blocked by the developer's instruction** (2026-12-18) and still need their own separate approvals in the spec's order.

### Developer confirmations (2026-12-18, PR #77 review)

| # | Confirmation | Recorded as |
|---|---|---|
| C1 | ARCHLOOM is not deployed anywhere externally | E12 = NONE; R0.1b (G-EXT) answered |
| C2 | Only the local PostgreSQL database is used; the cloud database environment is not in use | E8 = NOT IN USE; R0.1a not applicable |
| C3 | No previously removed data needs to be recovered | F-R0-1 closed (intentional development reset) |
| C4 | ARCHLOOM is in development with no real production users | E1 is the only user-serving environment, and its users are the developer and synthetic test identities; drafts are still assumed to exist (D-A4) |

### Conflict-marker check (step 3)

PR #76 merged unresolved markers into `feature-specs/README.md` (removed by this PR). The check is now part of "Publication safety" in `ai-workflow-rules.md` (documentation procedure, applied): `git diff --check origin/dev...HEAD` and `git grep -nE '^(<<<<<<<|>>>>>>>)( |$)' HEAD -- . ':!*.png'` must print nothing before every push and merge request. Result on this branch: both empty.

**Proposed, not applied (separate approval):** the same two commands as an early step of the `ci.yml` job (with `fetch-depth: 0` for the diff against the base branch), failing the build when either prints anything. CI configuration is outside the documentation scope of this PR.

### R0 acceptance matrix

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| R0.1 | Inventory of every environment | Read-only SQL; Docker metadata; isolated copies | Tables above | **PASS** for every local environment; E8 not in use (C2) |
| R0.1a | E8 behaviour in cloud mode | Developer confirmation | C2: cloud database not in use | **N/A** (developer-confirmed) |
| R0.1b | G-EXT written confirmation | Developer | C1, C4 | **PASS** (developer-confirmed 2026-12-18) |
| R0.1c | Stopped stacks via isolated copies | Read-only-mounted copy, before/after fingerprints | 6 copies, originals unchanged | **PASS** |
| R0.2 | Project-scope legacy hash baseline | Read-only SQL | E1 `d41d8cd9…`, E2 `85850adc…`, E3 `9004906e…`, pre-U6 `e3c73c70…` | **PASS** |
| R0.3 | `pg_dump -Fc` of E1, sha256, `pg_restore --list` | Dump | 2 archives, checksums, lists OK | **PASS** |
| R0.3a | E9 archives read only, sha256 | `shasum`, `pg_restore --list` | 18 hashed, all recorded sums OK | **PASS** |
| R0.4 | Baseline `typecheck lint test build` | nx, `--skip-nx-cache` | Table above; skips and flake recorded | **PASS** |
| R0.5 | Decision record per environment | Above | 0 UNKNOWN rows (E8 NOT IN USE, E12 NONE, developer-confirmed) | **PASS** |
| R0.6 | Share grants + Owner/Editor/Viewer/Outsider | SQL + isolated browser | Access table above | **PASS** |
| R0.7 | Restore test on disposable databases | Restore + hash | pre-U6 hash = U6 record; E1 restore = live; c2a2 cluster OK | **PASS** |
| R0.8 | Synthetic web/iOS draft baseline (v2 + v3, CANVAS + LEGACY, key names + hashes) | Isolated browser + iOS simulator + draft-path spec | W1–W6, I1–I5, S5–S6, hash table (identical after restarts) | **PASS** |
| R0-iOS | iOS simulator smoke on the isolated restore stack | Expo Go on the simulator, Owner/Editor/Viewer | S1–S7 | **PASS** |
| A10 | Mobile checks green | nx + draft path + simulator | typecheck PASS, lint 0 errors, no test target (recorded), smoke PASS | **PASS** |
| F-R0-1 | Explain the E1 data removal | Read-only log/transcript review + developer | Developer-requested reset 2026-12-16 06:37 UTC; C3 | **CLOSED** (developer-confirmed) |
| R0-CM | Conflict-marker check | Two Git commands | both empty on this branch | **PASS** |
| R0 | Unit acceptance | Developer review of PR #77 | Formal acceptance 2026-12-18 05:46 UTC | **COMPLETE** |
| R0-CL | Approved cleanup P1–P4; backups preserved | Exact-ID removal; checksums; read-only fingerprints | E1 2/2, E9 18/18, originals 6/6 | **PASS** |

### R3.9 draft baseline (preserved before cleanup P4)

R3.9 re-creates these four drafts before the switch and compares the same hashes afterwards. The values are synthetic and identical on web and iOS; the hash is SHA-256 of the stored value string (UTF-8), independent of the key. `<owner>` is the Owner development test identity's Clerk user ID (outside Git: `~/.archloom/v203d-r0/clerk-test-ids.txt`).

| Fixture | Key | Stored value (exact) | SHA-256 |
|---|---|---|---|
| CANVAS `b597c106…` | `archloom.v2.canvas-draft:<owner>:b597c106-36af-4ebb-8422-815d06866bfd` | `{"base":25,"text":"{\"format\":1,\"elements\":[],\"frames\":[],\"lessons\":[]}"}` | `4693303fcd4274b108a6e129dd67bcfea81af8c8aee5193b796699b445345687` |
| CANVAS | `archloom.v3.canvas-draft:<owner>:b597c106-36af-4ebb-8422-815d06866bfd` | `{"base":25,"text":"{\"format\":2,\"elements\":[],\"frames\":[],\"lessons\":[]}"}` | `d61027ff428ec447fe8522313b414a1c87f46bb2c4779efbc57e665d2af59bc4` |
| LEGACY `8ec39553…` | `archloom.v2.canvas-draft:<owner>:8ec39553-639b-4277-9c57-8af66e3aacb8` | `{"base":0,"text":"{\"format\":1,\"elements\":[],\"frames\":[],\"lessons\":[]}"}` | `6c54d8c3fbae0d27a4fd6bf46e21a5f02712b5a3f55c713138ff23708393c342` |
| LEGACY | `archloom.v3.canvas-draft:<owner>:8ec39553-639b-4277-9c57-8af66e3aacb8` | `{"base":0,"text":"{\"format\":2,\"elements\":[],\"frames\":[],\"lessons\":[]}"}` | `f248921e0a60f212672f157aa01939dd5f9ec9299ad1422835b941fb542ba6e7` |

Before removal the full hashes were read back from the simulator's AsyncStorage manifest and from the browser's `localStorage`: all four matched the table on both. Copies outside Git (`~/.archloom/v203d-r0/r08/`, 0700): `r08-drafts.json` (keys, values, hashes), `r08-values.json`, the seeding script `r08-ios.py` (`seed`, `show`, `clear`), `r08-gen.ts`.

Reproduce:
1. **Web:** in an isolated browser context signed in as the Owner test identity, on the app's origin, `localStorage.setItem(key, value)` for each row; check with `crypto.subtle.digest('SHA-256', new TextEncoder().encode(localStorage.getItem(key)))`.
2. **iOS (Expo Go, simulator):** sign in as the Owner test identity, `xcrun simctl terminate booted host.exp.Exponent`, then `python3 ~/.archloom/v203d-r0/r08/r08-ios.py <RCTAsyncLocalStorage dir of archloom-mobile> seed ~/.archloom/v203d-r0/r08/r08-values.json` (prints key names and hashes), relaunch `exp://127.0.0.1:8081`.
3. Open CANVAS (expect the v3 offer, v2 kept) and LEGACY (no offer); after each step and each restart, the hashes must equal this table. Remove the keys only with the user's own Discard/Save (spec R3.9), or `clear` for synthetic cleanup.

### Cleanup results (approved P1–P4, 2026-12-18 after acceptance)

| Step | Action, by exact identifier | Result |
|---|---|---|
| P1 | Stopped the R0 process groups 94845 (express :3101), 94850 (diagram :3103), 94855 (Next :3200), 83317 (Metro :8081), each confirmed by command and working directory inside `.claude/worktrees/r0-legacy` | all gone; ports free. Other sessions' servers (Living Interface worktree `li1`, port 3000 and others) not touched |
| P2 | Removed containers `dea91cfa4ec0…` (`archloom-r0-restore`) and `7ef3c48a8076…` (`r0restore-c2a2`), then volumes `archloom-r0-restore-pg`, `r0restore-c2a2-cluster` (each label `archloom.r0=restore`, mounted only by those containers) | removed |
| P3 | Removed volumes `r0copy-e7a`, `r0copy-e13a`, `r0copy-e13b`, `r0copy-e13c`, `r0copy-e13d`, `r0copy-e13e` (label `archloom.r0=copy`, no users) | removed; no `archloom.r0` container or volume left |
| P4 | Preserved values, full hashes and steps (above), then removed the four keys from the simulator manifest and the browser context | removed; no draft key left in either. The browser context was reached through a throwaway static page on :3200, stopped afterwards |
| P5 | Not approved | **not done**: every original volume kept |

Verification after cleanup:

| Item | Method | Result |
|---|---|---|
| E1 dumps | `shasum -a 256 -c E1-dumps.sha256` | **2/2 OK** |
| E9 archives | sha256 and byte size against `E9-archives.sha256` | **18/18 OK** (`backups/20261202-*` ×3, `20261204-pre-1307-activation`, `c2a-rollout-20261214`, `c2a2-20261214`, `p3-archive-20261209`, `u48-rehearsal-20261209`, `u50-activation-20261209`, `u6-cutover-20261209`) |
| Original volumes (E7a source, E13a–e sources) | same read-only fingerprint as R0.1c (`--network none`, mounted `:ro`) | **6/6 identical** to the pre-copy fingerprints |
| E1 dev databases | not touched by cleanup | unchanged |

No `docker system prune`, `docker volume prune` or database drop was run. No Clerk configuration changed; no paid AI provider called.

R0 closed: PR #77 squash-merged into `dev` at `84afd0b` (2026-12-18). R4 and R5 stay blocked by developer instruction. U1 not started.

## R1 — Move shared pieces out of V1 files (moves only)

- Unit: **R1**. Execution plan approved 2026-12-18 with amendments D1 and D2 (spec §"R1 amendments"); implementation approved 2026-12-18 06:23 UTC after PR #77 merged
- Base: `dev` **`84afd0b`** (docs only since `0830a65`, so the R0.4 baseline applies). Branch `feature/v2-03d-r1-shared-moves` (the spec's example name used `v2.03d`; the developer approved this spelling), worktree `.claude/worktrees/r1-moves`. Draft PR to `dev`; no merge without the developer
- Not in R1: R2 and later, React Flow removal, redirects, the rollout switch, server routes, mobile code, schema or data changes. R4, R5 and P5 not approved

### Execution plan (approved)

One commit per item so each can be reverted alone; moves and import edits only (no selector, markup, logic, API or persistence change).

1. **Baselines on `dev` before any edit:** library search results for 49 queries (every alias, label and category, including virtual machine, serverless, CDN, bucket, browser, SQL, NoSQL); visual captures of the V2 workspace and the gallery at 1440, 768 and 390 px, light and dark; R0 permission and persistence checks on a disposable stack.
2. **R1.1 CSS:** `project-canvas.css` lines 1-10, 32-33, 37-75 and the `.save-feedback` / `.discard-dialog` rules of `diagram-persistence.css` move byte for byte to a V2-owned stylesheet under `ui-v2/`, loaded where the V1 files were loaded so selectors, specificity and loading order stay the same.
3. **R1.2:** `editor/diagram-api.ts` imports `exactRecord` and `isUuid` from `@nx-learning/canvas-sync`; the re-export in `diagram-mapper.ts` goes. One definition remains, in `libs/canvas-sync`; validation behaviour unchanged.
4. **R1.3 (D2):** `historyIcon` and `version-history.css` move under `ui-v2/`; every importer (V2 and V1) points at the new place.
5. **R1.4 (D1):** canvas-core `COMPONENTS` gains the required `aliases`; `canvas-tools.tsx` imports from `@nx-learning/canvas-core`; `editor/component-catalog.ts` only re-exports canvas-core until R4. The Diagram Service `COMPONENT_IDS` stays the authority. No new dependency edge (next-app → canvas-core exists; canvas-core imports nothing from the app or shared-sections).
6. **R1.5:** `git diff -M` shows moves and import edits only; then the verification below.

### Test stack (Option A, approved 2026-12-18)

A new disposable PostgreSQL container labelled `archloom.r1`, on its own port, restored from the preserved E1 dumps and E9 archives (checksums verified before and after restoring). Writes go only to that container, for synthetic fixtures and permission and persistence tests. Existing development and test databases are not modified. The app stack runs on its own ports with the Clerk development test identities; no AI provider key is present in any service's environment and the tutor service is not started, so no paid provider call can be made. After testing, evidence is kept and only the R1 resources are removed by exact identifier.

### Acceptance matrix

Tested revision: **`2e252e2`** (R1.1–R1.4 on `dev` `84afd0b`). Baseline captures and probes were taken on a `dev` `84afd0b` build against the same disposable stack before any R1 edit. Full results: `r1-evidence/results.txt`; representative before/after captures in `r1-evidence/`.

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| R1-F1 | Moves and import edits only (R1.5) | `git diff -M --stat origin/dev...HEAD` | 20 files, +150/−185: one new stylesheet (`ui-v2/canvas-shell.css`, rules moved byte for byte), one rename (`version-history.css`), import edits, `component-catalog.ts` reduced to a re-export, `catalog.ts` gains the alias data, two spec adjustments, docs. No selector, markup, logic, API or persistence change | PASS |
| R1-F2 | One definition of `exactRecord` / `isUuid`; validation unchanged (R1.2) | `git grep`; next-app and canvas-sync specs | Only `libs/canvas-sync` defines them; `diagram-api.ts` imports them from there; canvas-sync 9/9, next-app diagram specs pass | PASS |
| R1-F3 | Catalog parity: 12 ids, labels, categories, icons, order, aliases; server authority (R1.4, D1) | `canvas-catalog.spec.ts`, `component-catalog.spec.ts`, `snapshot.spec.ts` parity; browser | Specs pass; parity test reads ids from `catalog.ts`; Diagram Service `COMPONENT_IDS` unchanged; the V2 and V1 Components panels list the same 12 ids in the same order | PASS |
| R1-F4 | 49 library search results identical | baseline vs after | sha256 `2e93850c…` before and after (also run through canvas-core directly) | PASS |
| R1-F5 | Selection, drag and drop, connections, undo, version history | browser, synthetic project (Owner) | V2: EC2 and PostgreSQL added from the library; connect EC2 → PostgreSQL; repeat refused with V1's message; Undo removes the connection, second Undo the node, Redo restores. V1: add, select, drag (position moved and saved), connect; autosave rev 4 with 2 nodes and 1 edge, same after reload. Version history opens with 2 entries at every width | PASS |
| R1-F6 | `typecheck lint test build` ≥ baseline (A7) | `nx run-many -t typecheck lint test` (7 projects), `nx run next-app:build --skip-nx-cache` | Typecheck and lint 0 errors (warnings only). Totals equal the R0.4 baseline: next-app 607, canvas-core 190, diagram-service 592 (95 DB-gated skips), canvas-sync 9, canvas-web 4, tutor-service 78. Next build PASS. The first run, under a machine load of ~250–500 from other sessions, had timing-only failures (DV-1). Reruns: canvas-core full suite 190/190 twice and `check-ops.spec.ts` 9/9 in all three R1 runs (DV-1 follow-up); `reconciliation.spec.ts` passed in hosted CI #190 and #192 | PASS (DV-1 limits) |
| R1-F7 | Mobile unaffected (A10) | `apps/mobile` typecheck + lint | 0 errors (21 warnings, unchanged); no `apps/mobile` file and no export it imports changed | PASS |
| R1-F8 | GET-only load and idle (R15 parity) | browser network log, 15 s idle on the V2 legacy project | App requests: GET project, projects, canvas, board, board/chat only; the POSTs are Clerk session-token calls | PASS |
| R1-F9 | Owner / Editor / Viewer / Outsider unchanged (A9) | `access.js` with the four Clerk test identities | All four result sets identical to the baseline (Owner 200 OWNER, Editor 200 EDITOR with collaborators 403, Viewer 200 VIEWER with collaborators 403 and write 403, Outsider 404) | PASS |
| R1-F10 | Persistence and data unchanged (A2) | R0 fingerprint script on both disposable DBs; save round trip | V1 save round trip above. After removing my synthetic project and its 7 rows, `archloom_test` and `archloom_diagrams_test` fingerprints equal the baseline, including legacy hashes `e3c73c70…` and `4f548db6…`. V2 canvas saves return 503 on this stack before and after R1 (DV-2) | PASS (DV-2) |
| R1-V1 | No visual change, 1440 / 768 / 390, light / dark (A8) | before/after captures; computed styles | V1 legacy editor pixel-identical at all three widths. Canvas, version history and V2 legacy project identical at all 18 width/theme pairs outside the board's own pixels (DV-3). Computed styles of every moved selector identical in 6 snapshots | PASS (DV-3) |
| R1-CM | No conflict markers | `git grep -nE '^(<<<<<<<\|>>>>>>>)( \|$)' HEAD`; `git diff --check` | None; clean | PASS |
| R1-LI | No overlap with LI-1 | file lists, read only | No file in common with LI-1 at `f04dd28`. Rechecked 2026-12-18 against the full PR file lists (PR #78 at `0ee8cd6`, 126 files; PR #79, 34 files): the only shared file is `docs/context/progress-tracker.md`, in different rows; no application source, style or test file is shared | PASS (tracker-only overlap) |
| R1-CI | CI and independent review | PR checks and Codex review | CI #190 (`6188b27`) and #192 (`6a5dcc2`) PASS: quality checks on the affected projects (incl. `reconciliation.spec.ts`), secret scan, CI gate; CI does not run canvas-core tests. The Actions advisory review (`ai-review.yml`, dispatched once on `main`) was skipped by its workflow guard and was not re-run. Native GitHub Codex reviews completed on `6188b27` (P1: obtain an independent canvas-core run for DV-1) and `6a5dcc2` (the reruns address the P1; P2: limit the DV-1 conclusion to the observed results, corrected in the next revision). Final native review result for the corrected head is on PR #79 | CI PASS; native reviews complete for `6188b27` and `6a5dcc2` |

### Deviations and limits

- **DV-1 — timing-only test failures under load.** The machine was shared with other sessions (load average 250–500) during the run. Seven diagram-service, four next-app and one canvas-core failures were wall-clock assertions. Re-run alone: `access-client.spec.ts` 68/68, `c3-staging.spec.ts` 46/46, `studio-edit.spec.tsx` 16/16 PASS. Still failing alone: `reconciliation.spec.ts` 2 tests ("existence deadline on the real transport": a stalled call answered `UNCERTAIN` instead of `EXISTS`, a deadline expiry) and `check-ops.spec.ts` P2 (p95 1,209 ms against the test's 1,000 ms gross-regression cap; the §7 targets, p95 ≤ 50 ms largest sample and ≤ 150 ms for 40 scenes, are judged in the C3.2a evidence). R1 changes no code those tests run: in diagram-service only a comment in `snapshot.ts`; in canvas-core only the `aliases` data in `catalog.ts`. Hosted CI #190 and #192 passed `reconciliation.spec.ts`; CI does not run canvas-core, whose reruns are in the follow-up below.
- **DV-2 — V2 canvas persistence on this stack.** The restored `archloom_diagrams_test` (from the preserved pre-U6 dump) stops at migration `20261208120000_canvas_persistence`; `20261214120000_canvas_format_2` is not applied, so canvas-format-2 queries fail (P2010, 503). The baseline fingerprint already recorded this, so the result is the same before and after R1. Applying the migration to the disposable DB was not authorised and was not done. V1 diagram persistence (the path R1 touches in `project-canvas.tsx`) was round-tripped.
- **DV-3 — board pixels.** The canvas boards fit their zoom when they load, so the board's own pixels (and the zoom percentage) differ between any two loads, with or without R1. Comparisons blank the board area and keep the interiors of the overlays on it (Components panel, its buttons, the drawing toolbar, the history panel). The baseline light captures had the Component drawing tool active; the after captures repeat that state. V1 legacy uses React Flow and compares pixel for pixel, with `prefers-color-scheme: light` as in the baseline (React Flow's attribution follows it).

### DV-1 follow-up — canvas-core P2 (2026-12-18, Codex P1)

The machine could not be made idle: other sessions' iOS simulators held the load average at 110–500 on 12 cores throughout (recorded per run below). Nothing was changed; thresholds untouched.

1. **Full suite (reported from the run consoles, not part of `dv1-ab.log`):** `npx nx run canvas-core:test --skip-nx-cache`, twice on R1 `6188b27` (load 230 → 218 and 207 → 152): **23/23 suites, 190/190 tests passed** both times, equal to the R0.4 baseline (190). The P2 guard (p95 < 1,000 ms) held; the full run does not print the P2 timings.
2. **Logged P2 runs:** `check-ops.spec.ts` alone, three rounds of one A run then one B run: A = `dev` `84afd0b` `catalog.ts` (the only canvas-core file R1 changes), B = R1. A always ran first, and the load averages were sampled only once, before each pair (the `# round` lines of the log), so load during each run is not known, equal load is not shown, and build is confounded with run order. Script and raw output: `r1-evidence/dv1-ab.sh`, `r1-evidence/dv1-ab.log`; `catalog.ts` restored to HEAD afterwards.

| Round (1-min load before the pair) | Build | Largest, style p50 / p95 | Largest, style + duration p50 / p95 | 40 scenes, style p50 / p95 | 40 scenes, style + duration p50 / p95 | Spec |
|---|---|---|---|---|---|---|
| 1 (385) | A dev | 138.3 / 376.6 | 308.1 / 660.8 | 558.3 / 1,073.7 | 738.3 / 1,547.5 | 8/9, P2 FAIL |
| 1 | B R1 | 87.3 / 343.4 | 193.1 / 439.7 | 197.0 / 421.5 | 213.3 / 474.7 | 9/9 |
| 2 (148) | A dev | 74.3 / 348.0 | 224.1 / 643.2 | 175.6 / 609.7 | 310.1 / 917.3 | 9/9 |
| 2 | B R1 | 78.1 / 301.4 | 197.7 / 538.6 | 228.6 / 516.4 | 302.6 / 884.1 | 9/9 |
| 3 (116) | A dev | 81.1 / 473.5 | 255.3 / 637.4 | 255.6 / 2,257.3 | 985.1 / 2,255.3 | 8/9, P2 FAIL |
| 3 | B R1 | 75.6 / 147.9 | 151.6 / 260.8 | 190.8 / 410.8 | 278.8 / 532.8 | 9/9 |
| C3.2a evidence (idle Mac) | — | 22.9 / 23.9 | 48.8 / 53.5 | 48.5 / 54.0 | 65.0 / 75.2 | §7: ≤ 50 / ≤ 50 / ≤ 150 / ≤ 150 |

Times in ms, 100 runs each. **Result, limited to these observations:** all 12 R1 p95 values (three runs, four metrics) are below the test's 1,000 ms guard (`check-ops.spec.ts:325`) and below their paired `dev` values; the R1 spec passed 9/9 in all three runs, while `dev` failed the P2 guard in rounds 1 and 3. With the two full-suite passes, this addresses the earlier failing-check gap for R1.5/A7. It does not establish that load caused the original failure, that the builds ran under equal load, or that R1 has no regression below what the guard detects. **§7 under load:** every p95 above, R1 and `dev`, misses its §7 target (≤ 50 ms largest sample, ≤ 150 ms for 40 scenes); these are loaded measurements, not a §7 result. The idle-machine §7 comparison is **NOT RUN** and non-blocking for R1 (developer, 2026-12-18); no further benchmark was run and no other session was interrupted. The `reconciliation.spec.ts` part of DV-1 passed in hosted CI #190 and #192.

Correction: PR #78 and PR #79 both edit `docs/context/progress-tracker.md`, in different rows; no application source file is shared.

### Test fixtures and cleanup

- Synthetic project `R1 synthetic 1797581889048` (`4842b3ac-…`, Owner) created through the API on the disposable stack for R1-F5 and R1-F10, deleted through the API afterwards; its 7 leftover rows in the disposable diagrams DB (1 `Diagram`, 4 `DiagramSaveOperation`, 1 `Board`, 1 `BoardSaveOperation`) removed by project id. No other write.
- No AI provider key in any service environment; the tutor service was not started; no paid call possible. No Clerk configuration change. Existing development and test databases untouched.

### R1 closure (2026-12-18)

- **Merged:** PR #79 into `dev` as merge commit `8fc042d` (head `3640bb1`), merged by the developer. The tree of `8fc042d` equals `3640bb1`.
- **Final CI:** #194 on `3640bb1` PASS (quality checks for the affected projects, secret scan, CI gate); #190 (`6188b27`) and #192 (`6a5dcc2`) PASS before it.
- **Independent review:** three native GitHub Codex reviews (requested with `@codex review` PR comments; the round limit of three was used). `6188b27`: P1, obtain an independent canvas-core run for DV-1, addressed by the DV-1 reruns. `6a5dcc2`: confirmed the P1 addressed; P2, limit the DV-1 conclusion to the observed results, corrected in `3640bb1`. `3640bb1`: no major issues. The Actions advisory review (`ai-review.yml`) was skipped by its guard on `main` and not re-run.
- **Open at close (unchanged):** idle-machine §7 P2 comparison NOT RUN (non-blocking, developer); DV-2 and DV-3 as recorded above.

## R2 — Replace remaining V1 consumers

- Unit: **R2** (spec rev 4, R2.1–R2.4). Approved by the developer 2026-12-18 13:43 UTC after R1 merged
- Base: `dev` **`8fc042d`**. Branch `feature/v2-03d-r2-consumers`, worktree `.claude/worktrees/r2-consumers`. Draft PR to `dev`; no merge without the developer
- Not in R2: R3 and later, React Flow removal (`project-canvas.tsx`, `version-history.tsx` and `@xyflow/react` stay for the V1 route), redirects, the rollout switch, server routes, mobile code, schema or data changes, new dependencies. LI-1 (PR #78) untouched

### Execution plan

One commit per requirement so each can be reverted alone.

1. **Baselines on `dev` `8fc042d` before any edit:** gallery and V2 workspace captures at 1440, 768 and 390 px, light and dark, with History closed and open; GET-only load and 15 s idle on a CANVAS and a LEGACY project; Owner/Editor/Viewer/Outsider API probes (incl. refused Viewer/Outsider writes) and V2 workspace state per role; disposable DB fingerprints.
2. **R2.3:** the 12 importers of `ui-v2/board-api.ts` and `ui-v2/canvas-api.ts` (5 sources, 7 specs) import `@nx-learning/canvas-sync`; the two re-export shims are deleted. `ui-v2/board-sync.ts` and `ui-v2/canvas-sync.ts` stay.
3. **R2.2:** in `editor.tsx`, the V2 branch without a user ID renders the existing "Loading editor…" status instead of `ProjectCanvas`; V1 keeps `ProjectCanvas`. `editor-v2.spec.tsx` asserts that React Flow is never mounted on the V2 route, including while the user ID is missing.
4. **R2.1:** the gallery `workspace-fixture.tsx` renders the real `CanvasWorkspace` (unified canvas, Creator Studio, canvas History) over an in-memory canvas and chat API with a synthetic document and two versions: no project, diagram, canvas or tutor request, and drafts kept in memory. The gallery captures change by design and need the developer's approval. (As built: the unified engine parts without `CanvasWorkspace`; see DV-R2-1.)
5. **R2.4 verification:** repeat step 1 on the R2 build; compare.

### Test stack (fresh disposable resources, same approach as R1)

Container `archloom-r2-restore` (label `archloom.purpose=v203d-r2-disposable`, 127.0.0.1:55452): `archloom_test` from the R0.7 c2a2 project dump, `archloom_diagrams_test` from the E1 diagrams dump (all five Diagram migrations, so V2 canvas saves work, unlike R1's DV-2 stack). Container `archloom-r2-legacy` (same label, 127.0.0.1:55453): `archloom_diagrams_test` from the pre-U6 dump, for the LEGACY route check only (the Diagram Service accepts only a database of that name). New role passwords; Express 3121, Diagram Service 3123, Next 3220; Clerk development test identities; no tutor service and no AI provider key. Backup checksums verified before restoring: E1 2/2, R0.7 1/1, pre-U6 1/1, E9 18/18. Existing databases are not touched; no migration is run.

### Implementation (2026-12-18)

Three commits on `8fc042d` + `af457dd`, one per requirement: `1bd9eb4` R2.3, `d09a06b` R2.2, `3909226` R2.1. Full results: `r2-evidence/results.txt`; gallery captures before and after in `r2-evidence/gallery/`, representative workspace captures in `r2-evidence/`.

- **R2.3:** 10 files (4 sources: `editor.tsx`, `canvas-history.tsx`, `canvas-workspace.tsx`, `tutor-workspace.tsx`; 6 specs) import `@nx-learning/canvas-sync`; `ui-v2/board-api.ts` and `ui-v2/canvas-api.ts` deleted. `git grep` finds no other importer. The plan's count of 12 counted import lines, not files.
- **R2.2:** `editor.tsx` V2 branch renders `<p role="status">Loading editor…</p>` where it rendered `ProjectCanvas`; the V1 route is unchanged. New `editor-v2.spec` test.
- **R2.1:** `workspace-fixture.tsx` renders the unified canvas (`useTutor` + `TutorFrame` + `Whiteboard`, the engine `CanvasWorkspace` uses) and the canvas History (`CanvasHistory`) over in-memory data: a synthetic format-2 document (the same backend → PostgreSQL picture, made with `fromSnapshot` + `upgradeToFormat2`) and two versions. The board's store opens that document and keeps nothing; fetch is refused; a version preview opens in its own read-only session. It imports `canvas-shell.css` itself, since the real editor gets it only through `project-canvas.tsx`. New `workspace-fixture.spec.tsx`.

### Review corrections (2026-12-18, developer review 15:55Z)

The developer approved the in-memory fixture architecture, R2.2, R2.3 and the recorded CSS prerequisite for R4, and asked for three gallery corrections. Changes are in the gallery fixture and its spec only; the production workspace, `CanvasWorkspace`, `CanvasHistory` and canvas libraries are unchanged.

- **Framing at 390 and 768 px.** The fixture fits the diagram into the part of the board that no sidebar or History panel covers (`frameRect` + `Whiteboard.frame()`), on load, on resize and when the sidebar or a panel opens or closes. A panel that covers most of the board (History at 390 px) is ignored, since the board is not on display then. Backend and PostgreSQL are fully visible in every capture where the board shows.
- **History preview sync.** Back to current clears the selected version (the History list remounts with nothing selected), so the same version opens again on the first click. Closing History by any path (its close button, the History toggle, the AI toggle) clears the preview and restores the editable board.
- **Captures.** All 12 gallery pairs were retaken, each from a fresh load with the same sidebar and History state on both sides. The before side is the unchanged `dev` `8fc042d` tree; 11 of its 12 captures are pixel-identical to the first-pass baselines, and the twelfth (768 light) is the one whose sidebar state did not match before.
- **Tests.** 8 new `workspace-fixture.spec.tsx` tests: Back to current and first-click reopen; closing by each of the three paths; `frameRect` keeps both nodes inside the visible board at 768 px with History or the sidebar open and at 390 px.

### Acceptance matrix

Tested revision: `3909226`; review corrections on the working tree after `92a7c39` (commit named in the PR). Baselines were taken on a `dev` `8fc042d` build on the same disposable stack before any R2 edit.

**Functional DoD**

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| R2-F1 | R2.1: gallery workspace renders the unified canvas, synthetic, no network; no `ProjectCanvas`/`VersionHistory` | `workspace-fixture.spec.tsx` (V1 modules mocked to throw on import); browser at 3 widths × 2 themes | Spec 2/2 (10/10 with the review corrections). Browser: board canvas present, `.react-flow` absent, History lists 2 versions, preview read only and back; only Clerk requests; no app keys in `localStorage` | PASS |
| R2-F2 | R2.2: V2 never mounts React Flow, also without a user ID | `editor-v2.spec.tsx` | 26/26 incl. the new test (no "Project canvas", Whiteboard after the user ID arrives, 0 React Flow mounts). Negative check: the test also passes without the fix, because the old fallback was unreachable (the editor already returns "Loading editor…" at the top while the user ID is missing); the change removes the dead React Flow branch and the test pins the invariant | PASS |
| R2-F3 | R2.3: importers use `@nx-learning/canvas-sync`; shims deleted; `board-sync.ts`/`canvas-sync.ts` stay | `git grep`, tsc, tests | No `ui-v2/board-api` or `ui-v2/canvas-api` import left; both shims deleted; both wiring files unchanged | PASS |
| R2-F4 | R2.4: GET-only load and idle (R15 parity) | CDP network list, load + 15 s idle | CANVAS project: GET project, projects, canvas ×2, board/chat ×2 (identical to baseline). LEGACY project on the pre-U6 DB: same request multiset as the baseline (canvas, board, board/chat), all GET | PASS |
| R2-F5 | R2.4: Owner/Editor/Viewer/Outsider unchanged | `access.js` and `ui-state.js`, four Clerk test identities | All 8 result sets identical to the baseline (Owner 200 OWNER; Editor 200 EDITOR, collaborators 403; Viewer 200 VIEWER, collaborators 403, diagram and canvas writes 403, "View only"; Outsider 404 everywhere, no board) | PASS |
| R2-F6 | Editing, history, persistence | browser, synthetic CANVAS project (Owner) | Drawn rectangle autosaved (PUT canvas; revision 2 → 3, 3 → 4 elements in the DB); version created (V3 at revision 3), V1 preview opens read only and closes | PASS |
| R2-F7 | Draft compatibility | browser offline → online | Offline edit kept as `archloom.v3.canvas-draft:<user>:<project>`; reload offers "You have unsaved changes to this canvas."; Continue saves (revision 4, 5 elements) and removes the draft | PASS |
| R2-F8 | Tests, typecheck, lint, build ≥ baseline | `jest`, `tsc --noEmit`, `nx lint`, `nx run next-app:build --skip-nx-cache` | next-app 610/610 (607 + 3 new), canvas-sync 9/9; lint and tsc 0 errors; build PASS. After the review corrections: next-app 618/618 (+8), lint and tsc 0 errors, build PASS | PASS |
| R2-F9 | Mobile unaffected | `nx run-many -t typecheck lint -p mobile` | 0 errors, 21 warnings (unchanged); no `apps/mobile` or `libs` file changed | PASS |
| R2-F10 | Gallery History preview sync (review) | `workspace-fixture.spec.tsx`; browser at 1440 px | 4 tests pass. Browser: V2 opens (selected), Back to current clears the banner and the selection, one click reopens V2; closing by the History toggle, the AI toggle and the close button each clears the preview and History; after the flows only 2 Clerk requests and only Clerk keys in `localStorage` | PASS |
| R2-CM | No conflict markers | `git grep`, `git diff --check` | none | PASS |
| R2-LI | No overlap with LI-1 | file lists | R2 changes only `apps/next-app` files and this spec folder, plus the tracker row | PASS (tracker-only) |

**Visual DoD**

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| R2-V1 | V2 workspace unchanged at 1440 / 768 / 390, light / dark, History closed and open | 12/12 captures pixel-identical to the baseline | PASS |
| R2-V3 | Gallery framing at 768 and 390 px (review) | `gallery-768-{light,dark}-history-after.png`, `gallery-390-{light,dark}-after.png`: Backend and PostgreSQL fully inside the visible board; `frameRect` tests 4/4 | PASS |
| R2-V2 | Gallery captures re-approved (R2.1) | 12 before/after pairs in `r2-evidence/gallery/`, retaken after the review with matching sidebar and History states (`r2-evidence/results.txt`, "Review corrections"). Changes by design: the React Flow canvas (nodes, handles, Components panel, React Flow attribution) becomes the unified board (same backend → PostgreSQL picture, the board's edit control); the History panel is the canvas History ("2 versions" instead of "2 of 50 versions"). Shell, sidebar, title, navigation and History panel layout unchanged | AWAITING DEVELOPER APPROVAL |

### Deviations and limits

- **DV-R2-1 — fixture composition.** The plan named `CanvasWorkspace` for the fixture. It was not used: on mount it prunes every other account's boards and drafts from this browser (`pruneBoards`) and keeps the board and drafts in `localStorage`, so opening the gallery could delete a signed-in member's unsaved local work. The fixture uses the same engine parts (`useTutor`, `TutorFrame`, `Whiteboard`, `CanvasHistory`) with an in-memory store. Creator Studio chrome is therefore not in the fixture (it was not in the old fixture either).
- **DV-R2-2 — services moved between servers.** For the LEGACY check the Express and Diagram Service processes were restarted against the pre-U6 server and then back; one workspace capture was first taken while still pointed at the legacy server (empty board) and was retaken. Only GETs were sent in that window.
- **Finding for R3/R4:** the V2 workspace gets `canvas-shell.css` only through `editor.tsx` importing `project-canvas.tsx`; removing React Flow (R4) must import it from the V2 side first.

## R3 — Canvas V2 rollout switch and temporary redirect of V1 routes

- Unit: **R3** (spec rev 4, R3.1–R3.10 and the flag-state truth table). Approved by the developer 2026-12-18 16:23 UTC after R2 was accepted and PR #80 merged (`1149052`, CI #200 PASS)
- Base: `dev` **`1149052`**. Branch `feature/v2-03d-r3-redirect`, worktree `.claude/worktrees/r3-redirect`. Draft PR to `dev`; no merge without the developer
- The switch stays **OFF** everywhere users go: it is not set in any committed file, launcher or environment. It was turned ON only on the isolated test instance below (R3.10)
- Not in R3: React Flow removal or dependency changes (R4), R5, R6, P5, mobile code, server routes, schema, migrations, production or cloud resources (E8 NOT IN USE, no cloud credentials used)

### Implementation

| File | Change |
|---|---|
| `ui-v2/preview-gate.ts` | `canvasV2Rollout()`: `ARCHLOOM_CANVAS_V2_ROLLOUT` exact value `enabled`, otherwise OFF; ON while `ARCHLOOM_CANVAS_DOCUMENT` ≠ `1` is treated as OFF and logs one warning per process (R3.1 misconfiguration guard). `requireCanvasV2()`: Clerk `auth.protect()`, then 404 unless the preview flag or the rollout is on. `canvasV2Path()`: same project ID and every query parameter (repeated keys kept) |
| `editor/page.tsx`, `editor/[projectId]/page.tsx` | Under the rollout, `redirect()` to `/ui-v2/editor[/<id>]` (Next.js server-component redirect = **307**), query kept (R3.2) |
| `editor/layout.tsx` | `auth.protect()` unchanged and first; under the rollout the V1 `EditorRoute` (React Flow) is not rendered (R3.7) |
| `page.tsx` (`/`) | Signed-in users go to `/ui-v2/editor` with the preview flag or the rollout |
| `ui-v2/layout.tsx`, `ui-v2/editor/{layout,page,[projectId]/page}.tsx` | `requireCanvasV2()` instead of `requireV2Preview()`; the gallery keeps the preview flag alone |
| `.env.example` | The switch documented, commented out (default OFF) |
| `specs/canvas-v2-rollout.spec.tsx` | 18 tests: every truth-table row, exact-value parsing, the warning (once), query preservation, Clerk before redirect, 404 gates |

Project authorization is untouched: every V2 page still loads the project through the same API, so Editor/Viewer/Outsider see exactly what they saw before. Clerk middleware is unchanged and runs before any row applies.

### Isolated test instance (R3.10)

Fresh disposable container `archloom-r3-restore` (label `archloom.purpose=v203d-r3-disposable`, 127.0.0.1:55462) restored from checksum-verified backups (E1 project and diagrams dumps OK, R07 c2a2 OK, E9 18/18 OK): `archloom_test` ← R07 c2a2 project dump, `archloom_diagrams_test` ← **the pre-U6 E9 archive `dev-before-u6.dump`** (four migrations), plus read-only `restore_e1_*` copies of the two E1 dumps for fingerprints. *(Corrected by the review below: this line first said the E1 diagrams dump; the build script restored the pre-U6 archive. Only the `restore_e1_*` copies came from E1, and no app read them.)* Express :3131, Diagram Service :3133 (persistence, isolated-test, write format 2), Next :3230, Metro :8081. Development test identities only; the instance is linked from nowhere. Each truth-table row = restart Next with the row's three flags. Rows recorded in `r3-evidence/truth-table-rows.jsonl`.

### Acceptance matrix

**Functional DoD**

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| R3-F1 | R3.1 switch: exact `enabled`, default OFF, only new flag | spec tests; `git grep ARCHLOOM_CANVAS_V2_ROLLOUT` | 18/18; the flag is read only in `preview-gate.ts`; absent from launcher, CI and env files except the commented `.env.example` line | PASS |
| R3-F2 | Truth table row P off, R OFF | browser (Owner) at P0C0R0 and P0C1R0 | `/` → `/editor`; V1 200 with React Flow on project pages; `/ui-v2/*` 404 | PASS |
| R3-F3 | Row P on, C off, R OFF | P1C0R0 | V1 200 (React Flow); V2 shell 200 | PASS |
| R3-F4 | Row P on, C on, R OFF (merged state) | P1C1R0 | V1 200; Canvas V2 200; `/` → `/ui-v2/editor` | PASS |
| R3-F5 | Row any P, C on, R ON | P0C1R1 and P1C1R1, Owner | `/editor`, `/editor?tab=share&tag=a&tag=b`, `/editor/<id>?invite=1&from=email` and every project class → **307** to `/ui-v2/editor[/<id>]` with the query kept; Canvas V2 open without P; gallery 404 without P, 200 with P | PASS |
| R3-F6 | Misconfiguration row (C off, R ON) | P0C0R1, P1C0R1 | identical to the matching OFF rows; next.log: exactly one warning per process | PASS |
| R3-F7 | R3.2 Clerk first | unauthenticated `curl` with the switch ON and OFF | 307 to `/sign-in?redirect_url=…` before any redirect to V2 | PASS |
| R3-F8 | R3.3 rollback | R ON → OFF, restart | redirects stop; V1 with React Flow returns on every project; `/ui-v2/*` 404 again; drafts and data unchanged (F11, F13) | PASS |
| R3-F9 | R3.4 `/editor` without ID | both states | OFF: V1 project list; ON: redirect to the V2 project list / "Create Project" empty state (Outsider) | PASS |
| R3-F10 | Roles, A9 (Owner/Editor/Viewer/Outsider), R3.5 — **superseded by RC-3/RC-4**: the "restored LEGACY" project here was `7772fbed…`, which has a LEGACY pin but no diagram rows, so it proved routing only, not legacy content | browser, four Clerk test identities, switch ON | Owner: V2 board on CANVAS, NEW, SHARED and restored LEGACY. Editor: SHARED V2 board; CANVAS (no grant) UI-09. Viewer: SHARED "View only."; with two temporary VIEWER grants (my fixtures, removed after): CANVAS V2 board + "View only: you can watch and play stories.", restored LEGACY "View only."; ungranted UI-09. Outsider: every old `/editor/<id>` link, incl. `?invite=1`, → UI-09 (`outsider-legacy-denied.png`), never another project | PASS |
| R3-F11 | R3.7 no React Flow with the switch ON | `.react-flow` DOM assertion on every probed path, four identities, sign-in redirect, bookmark, share and invitation URLs | 0 `.react-flow` elements in every ON row | PASS |
| R3-F12 | R3.6 without the Diagram Service | switch ON, Diagram Service stopped | CANVAS, LEGACY, NEW: "Unable to load the canvas. Check your connection and try again." + Retry; no React Flow (`no-diagram-service.png`) | PASS |
| R3-F13 | R3.9 web drafts | the four R0.8 synthetic drafts seeded with the switch OFF, then ON, then OFF (Owner, isolated context) | CANVAS via `/editor/<id>` redirect: "You have unsaved changes to this canvas." (Discard / Continue with my changes, `w-r39-canvas-draft-offered-rollout-on.png`); LEGACY: no offer, board shown; all four hashes = R0.8 table after seeding, after ON, after reload and after rollback; no other draft key; keys removed afterwards | PASS |
| R3-F14 | R3.9 iOS drafts + signed-in smoke | iPhone 15 Pro simulator (iOS 26.5), Expo Go from the worktree via Metro, Owner signed in, drafts seeded by `r08-ios.py` with the app terminated | Project list (6); CANVAS: the draft offer (`ios-r39-canvas-draft-offered-rollout-on.png`); LEGACY opens, no offer (`ios-r39-legacy-no-offer.png`); four hashes = R0.8 after open, after app restart and after rollback; keys cleared afterwards. The switch is Next-only; the app's requests are unchanged | PASS |
| R3-F15 | Backup restore compatibility, data unchanged | `fp.sh` on all four DBs before and after | identical, except `archloom_test` projects 11 → 12: my own NEW-class fixture "R3 NEW fixture" (`da939082…`, created 16:31 UTC to cover the NEW class); legacy hashes, authority counts, grants unchanged | PASS |
| R3-F16 | Tests, typecheck, lint, build | see "Checks" | next-app 636/636 (30 suites; 618 at R2 → 636 = **18 additional tests**, all in the one new suite; the earlier "34 new" was wrong); `tsc --noEmit` 0 errors; lint 0 errors (28 warnings, none in R3 files); `nx run next-app:build --skip-nx-cache` PASS. A first full run under load (Next, Metro and the simulator running) timed out the untouched `studio-edit.spec` suite; it passed 16/16 alone and in the clean full run | PASS |
| R3-F17 | Mobile unaffected | `nx run-many -t typecheck lint -p mobile` | typecheck and lint PASS; no `apps/mobile` or `libs` file changed | PASS |
| R3-CM | No conflict markers | `git diff --check`, `git grep` | none | PASS |
| R3-LI | LI-1 overlap | file lists vs `origin/feature/v3.01-li1-clear-glass-foundation` | only `progress-tracker.md` is shared (different row) | PASS (tracker-only) |

**Visual DoD**

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| R3-V1 | Canvas V2 workspace unchanged at 1440 / 768 / 390 | CANVAS project, Owner, light: `/ui-v2/editor/<id>` with the preview flag (P1C1R0) vs reached through the old `/editor/<id>` URL under the rollout (P0C1R1), same emulated viewport (dpr 1): 3/3 pixel-identical (`r3-evidence/visual/`) | PASS |

### Deviations and limits

- **DV-R3-1 — launcher profiles** (see RC-5). R3.6 names the `--local --diagram-persistence` and `--cloud` (E8) launcher profiles. The isolated instance used the same environment variables as the local persistence profile through a separate script (own ports and disposable DBs), so the developer's normal stack and `tools/dev-archloom.cjs` were not touched. The cloud profile is **NOT RUN**: E8 is NOT IN USE and no cloud credentials were used.
- **DV-R3-2 — Viewer coverage.** The restored data has Viewer grants only on projects without an authority row. Two VIEWER grants (CANVAS `b597c106…`, restored LEGACY `7772fbed…`) were inserted as my own fixtures in the disposable `archloom_test`, used, and deleted by their fixed IDs; the after-fingerprint confirms grant counts are back to the baseline.
- **DV-R3-3 — dark theme.** Closed by RC-6 (dark 1440/768/390, workspace and gallery).
- **Observation:** the gallery shows "Recoverable error. Try again." by design (its error-state sample, `gallery.tsx`), in both states.
- **R3.8 activation gate per environment** is not executed: no environment has the switch ON. E1 (the only user-serving environment) remains OFF until the developer approves activation.

### Review corrections (2026-12-18, developer review 17:18 UTC)

PR #81 stays draft. Fresh disposable resources only: two new containers on loopback (label `archloom.purpose=v203d-r3b-disposable`), the same app processes on the same isolated ports (Express :3131, Diagram Service :3133, Next :3230, Metro :8081), the same four Clerk development test identities. No original database, backup, migration, production or cloud resource was touched; the switch stays OFF everywhere users go.

**RC-1 — Restore source discrepancy (finding confirmed).** The R3 build script restored `archloom_diagrams_test` from the **pre-U6 E9 archive** (`u6-cutover-20261209/dev-before-u6.dump`), not from E1; only the read-only `restore_e1_*` fingerprint copies came from E1, and no app read them. The R3 text above is corrected. Project classes in each source, read from the restored databases:

| Source | CANVAS (authority) | LEGACY pin (`PRE_CANVAS_PIN`) | No authority row, format-1 diagram | Format-1 content |
|---|---|---|---|---|
| Pre-U6 E9 archive | 2 (no diagram rows) | 7, **all with 0 diagram rows** | 2: `8ec39553…` (rev 10, 1 version, 3 nodes), `d61f3521…` (rev 1, 0 versions, 3 nodes) | only those 2 |
| Current E1 | 2: `21b7815b…` (rev 11), `3ff357a0…` (rev 30) | 0 | 0 | none (legacy hash = empty-set `d41d8cd9…`) |

So the earlier "restored LEGACY" checks on `7772fbed…` proved routing only: it carries a LEGACY pin but has no legacy content. The only genuine legacy content is the two no-authority projects in the pre-U6 archive; the canvas route reports them `LEGACY`, `writable: false`. R0 was right that E1 has zero legacy rows.

**RC-2 — R0.7 / A13 restore verification repeated on fresh disposable databases.**

| Container (127.0.0.1) | `archloom_test` ← | `archloom_diagrams_test` ← | `pg_restore` |
|---|---|---|---|
| `archloom-r3b-legacy` :55463 | `R07-c2a2-archloom.dump` | pre-U6 E9 `dev-before-u6.dump` | exit 0 |
| `archloom-r3b-e1` :55464 | `E1-archloom-20261218T042600Z.dump` | `E1-archloom_diagrams-20261218T042600Z.dump` | exit 0 |

| R0.7 item | Evidence | Status |
|---|---|---|
| (1) restore exit 0 | all four restores above | PASS |
| (2) counts by authority = archive | pre-U6: CANVAS 2, LEGACY 7, none 2, tombstone 8, legacy hash (U6 formula) `4f548db6…`, last migration `20261208120000_canvas_persistence`; project DB 11 projects, EDITOR 2, VIEWER 3. E1: CANVAS 2, legacy 0, hash `b299a553…`, last migration `20261214120000_canvas_format_2`; project DB 3 projects, EDITOR 2. Equal to the archive records | PASS |
| (3) restored LEGACY and CANVAS open for the Owner on web and iOS | CANVAS: pre-U6 `b597c106…` and E1 `21b7815b…` open on web and iOS (`ios-e1-canvas-21b7815b.png`). LEGACY with the switch OFF: V1 editor shows the 3 legacy nodes (`8ec39553…`, `d61f3521…`). **LEGACY with the switch ON: `/editor/8ec39553…` → 307 → Canvas V2 board, no React Flow, but the legacy diagram is not shown and there is no read-only legacy view** (`legacy-8ec-rollout-on.png`). **iOS: the same project opens as "This story is empty.", History 0 versions, no read-only legacy notice** (`ios-legacy-8ec-genuine.png`, `ios-legacy-8ec-history.png`). Web shows the same with the preview flag alone (P1C1R0), and the iOS app never reads the Next switch, so both gaps predate R3 | **FAIL (pre-existing)** |
| (4) format-1 document and version load through the format-1 reader | Diagram Service `GET /diagram` 200 (`8ec39553…` rev 10, format 1, 3 nodes; `d61f3521…` rev 1, 3 nodes); `GET /diagram/versions/<id>` 200 (format 1, 3 nodes) | PASS |
| (5) backup checksums unchanged | before and after: E1 dumps 2/2 OK, E9 archives 18/18 OK, R07 derived 1/1 OK | PASS |

**RC-3 — Roles on the verified classes (switch ON, P0C1R1).** The only fixture is a temporary VIEWER grant on E1 `21b7815b…` (fixed ID, deleted afterwards); every other grant is from the restored data.

| Identity | Pre-U6 LEGACY `8ec39553…`, `d61f3521…` | Pre-U6 CANVAS `b597c106…` | E1 CANVAS `21b7815b…` | E1 CANVAS `3ff357a0…` (Editor and Viewer hold EDITOR grants) | E1 `a57dfe78…` (Editor's own, no canvas) |
|---|---|---|---|---|---|
| Owner | V2 board | V2 board (draft offer, RC-4) | V2 board | V2 board | UI-09 (not shared) |
| Editor | V2 board (EDITOR grant) | UI-09 | UI-09 | V2 board | V2 board |
| Viewer | "View only" (VIEWER grants in the archive) | UI-09 | "View only" (fixture grant) | V2 board, writable (EDITOR grant) | UI-09 |
| Outsider | UI-09 | UI-09 | UI-09 | UI-09 | UI-09 |

Every row: URL `/ui-v2/editor/<id>` after the 307, 0 `.react-flow` elements, denied rows see project API 404 and no canvas request (`e1-{owner,editor,viewer,outsider}.json`).

**RC-4 — Drafts with authority before/after.**

| Stack | Drafts (SHA-256 prefix) before → switch ON → reload → switch OFF | Offer | Authority / document before and after |
|---|---|---|---|
| Pre-U6, web | v2/CANVAS `4693303f…`, v3/CANVAS `d61027ff…`, v2/LEGACY `6c54d8c3…`, v3/LEGACY `f248921e…`: unchanged at every step | CANVAS `b597c106…` offered; LEGACY `8ec39553…` none | `b597c106…` CANVAS rev 25 format 1; `8ec39553…` no authority row, diagram rev 10: unchanged |
| Pre-U6, iOS | the same four hashes after open, after app restart and after rollback | CANVAS offered ("You have unsaved changes to this canvas."); LEGACY none (empty story, RC-2) | unchanged |
| E1, web | v2/CANVAS `190ddb39…`, v3/CANVAS `e783d2c5…`: unchanged after the 307 and load | offered (`e1-canvas-draft-offered-rollout-on.png`) | `21b7815b…` CANVAS rev 11 doc `e09144f8…`; `3ff357a0…` CANVAS rev 30 doc `fee81844…`: identical (`e1-auth-before.txt` = `e1-auth-after.txt`) |

All draft keys removed afterwards.

**RC-5 — Launcher profile.** Not run, and not safely runnable in isolation: `tools/dev-archloom.cjs` fixes ports 3000/3001/3003/3004 (the preflight refuses others) and starts the shared Compose Postgres, and the developer's normal stack was live on exactly those ports. Static check instead: the launcher passes its environment to Next unchanged and never sets, clears or reads `ARCHLOOM_CANVAS_V2_ROLLOUT`; the main checkout's `apps/next-app/.env.local` does not contain the key (name checked only). So a launcher start is OFF unless the developer sets the variable. The isolated instance used the same variables as `--local --diagram-persistence`. **E8 (cloud) NOT RUN**, no cloud credentials.

**RC-6 — Dark theme, 1440 / 768 / 390** (Owner, `archloom-v2-theme=dark`, emulated dark, dpr 1, `r3-evidence/visual-dark/`).

| Page | Before | After | Differing pixels (>16) |
|---|---|---|---|
| Workspace `/ui-v2/editor/21b7815b…` | P1C1R0 | P0C1R1 | 0 / 0 / 0 |
| Gallery `/ui-v2/gallery` (full page) | P1C1R0 | P1C1R1 | 0 / 0 / 17 at 390: the Next.js development badge only (bottom-left "N"), not app content |
| Gallery workspace `/ui-v2/gallery/workspace` | P1C1R0 | P1C1R1 | 0 / 0 / 0 |

The gallery is a preview-flag tool (`requireV2Preview`), so it is 404 at P0C1R1 by design; it was compared where it applies.

**RC-7 — Checks and test count.** `canvas-v2-rollout.spec.tsx` has **18** tests (18/18 PASS, rerun today). next-app went from 618 tests at R2 to 636: **18 additional tests**, not 34. Mobile: there is no mobile test target (`nx show project mobile`: lint, phone, start, ios, android, typecheck); `typecheck` PASS, `lint` PASS (0 errors, 21 warnings, pre-existing). No code changed in this round.

**RC-8 — Data unchanged.** Read-only fingerprints of all four restored databases after the checks are identical to those taken right after restore (`fp-before.tsv` = `fp-after.tsv`), after deleting my Viewer fixtures.

**Review-round result.** The switch and redirects behave as specified, and nothing in R3 changed data, drafts or authority. R0.7(3) fails for genuine legacy content on web (switch ON or preview) and iOS: neither shows a read-only legacy view. This predates R3, but it blocks the R3.8 activation gate, so the switch must stay OFF until a read-only legacy view exists or the developer decides otherwise.

## R4 — Remove React Flow (20 Dec 2026)

Approval: the developer approved R4 by name on 20 Dec 2026 in the project thread ("Yes approved"), and confirmed that there are no real users, the project is entirely in development and E4–E7 serve nobody. That closes R4 gate 2 and the G-EXT line. Branch `feature/v2-03d-r4-remove-react-flow`, based on `fc2fd40` (`dev` `e8b2f68` plus the R3.8 docs).

**What changed (R4.1, R4.2, R4.4).**

| Removed | Why |
| --- | --- |
| `editor/project-canvas.tsx`, `editor/project-canvas.css` | The React Flow canvas |
| `editor/use-diagram.ts`, `editor/diagram-api.ts`, `editor/diagram-mapper.ts`, `editor/canvas-mapper.ts` | The V1 diagram draft, save and history client and its mappers. `toFlow`/`toSnapshot` and the React Flow types go with them |
| `editor/version-history.tsx` | The V1 History panel. `ui-v2/version-history.css` stays because Canvas V2's History uses it |
| `editor/component-catalog.ts` | A V1 alias of the canvas-core `COMPONENTS` catalog |
| V1 branches of `editor/editor.tsx` | The navbar shell, Save, the V1 History and version dialogs, the diagram notices and preview banner, and the coming-soon copilot inside a project |
| `.react-flow__*` overrides in `ui-v2/workspace.css`; `.persistent-navbar` rules in `diagram-persistence.css` | Styles for the removed V1 elements |
| `@xyflow/react` in `package.json` and `package-lock.json` (with `@xyflow/system`, `zustand`, `classcat` and the d3 typings it pulled in) | `npm ls @xyflow/react` is empty, and no dependency was added. The only `react-flow` strings left in source are the negative DOM assertions in `editor-v2.spec` and `workspace-fixture.spec` (R3.7) |

- **Kept:** the `diagramOrigin` persistence guard, moved to `editor/diagram-origin.ts` with its tests unchanged. The legacy readers are also kept: format-1 readers in canvas-sync and canvas-core, `GET /diagram`, `/diagram/versions`, `/board`, `migrateProject`, the migration CLI, and the mobile imports.
- **`/editor` with the switch OFF (R4.4):** it now renders the same Canvas V2 workspace as `/ui-v2/editor`, with links kept under `/editor`. With the switch ON it still answers 307 to `/ui-v2/editor`. The V1 page files stay as thin redirect hosts until R6.

**Deviation DV-R4-1 (non-blocking).** R4.1's "P1 non-unified Design-mode branches in `canvas-web`" are kept. They do not use React Flow, and only `canvas-design.spec` exercises them. The developer's local checkout has uncommitted edits in `Whiteboard.tsx` and `Tools.tsx`, and removing the branches there would conflict with that work. This is a follow-up for after that work lands.

**Spec mapping (R4.3).** Each deleted spec is listed with its declared case count. Rows written with `.each` run more cases. The case names are in `r4-evidence/deleted-spec-cases.txt`.

| Deleted spec | Cases | What it asserted | Now covered by |
| --- | --- | --- | --- |
| `project-canvas.spec` | 17 | React Flow nodes, drag, connect, delete, keyboard, read-only | Parity R1–R5, R7, R9; `canvas-design.spec` (components, connections, delete, limits, read-only); canvas-core `check-node`, `check-ops`, `check-structural` |
| `use-diagram.spec` | 56 | V1 draft, autosave, 409 conflict, lost-response replay, drafts per identity, revalidation | Parity R6, R7, R9, R14 (superseded), R15; `canvas-workspace.spec` (autosave, conflict, Keep mine / Load latest, access loss, drafts); `canvas-sync.spec`, `canvas-api.spec`, `device-cache.spec` |
| `version-history.spec` | 18 | V1 versions: list, create, preview, restore | Parity R8; `canvas-workspace.spec` (canvas History); canvas-core `check-history`, `check-restore-identity`; `legacy-view.spec` (legacy History) |
| `diagram-api.spec` | 13 | V1 client requests, deadlines, error codes; `diagramOrigin` | `diagramOrigin` cases moved unchanged to `diagram-origin.spec`; client behaviour covered by Parity R6, R16; `canvas-api.spec`, `canvas-sync.spec` (same `REQUEST_DEADLINE_MS`, `exactRecord`) |
| `diagram-mapper.spec` | 5 | Snapshot ↔ React Flow mapping, body limit | Parity R7, R10 (superseded), R16; canvas-core `check-migrate` (format-1 to canvas), `check-format2` |
| `canvas-mapper.spec` | 6 | Snapshot ↔ canvas elements (P1 adapter) | canvas-core `check-migrate`; `legacy-view.spec` (`migrateProject` in the read-only view) |
| `editor-persistence.spec` | 40 | V1 editor wiring for save, notices, discard on leave, Back/Forward guard | Parity R6, R9, R15, R17; `editor-v2.spec` (board discard guard, project switch, access states); `editor.spec` (Back/Forward guard through the board's unsafe state); `canvas-workspace.spec` |
| `editor-history.spec` | 8 | V1 editor History wiring and focus return | Parity R8; `canvas-workspace.spec` and `creator-studio.spec` (History in the Studio) |
| `component-catalog.spec` | 1 | The V1 alias equals the catalog | `canvas-catalog.spec` N11 (catalog = server ids, icons) |

`editor.spec` (27), `editor-v2.spec`, `editor-loading.spec` and `workspace-fixture.spec` were updated, not removed. They no longer mock `project-canvas`. `editor.spec` uses a stand-in for the Canvas V2 workspace that records the role it receives. The home and copilot cases assert the V2 shell.

**Verification.**

| Check | Result |
| --- | --- |
| next-app Jest | 22 suites, 392/392 PASS (9 spec files removed, 1 added) |
| Typecheck and lint | `tsc -p apps/next-app` 0 errors; ESLint on the changed files 0 problems |
| Production build (R4.5), local-development profile | PASS. `.next/static/chunks` 2460 → 2164 KB; gzip of all client JS 717,266 → 622,650 bytes (−13.2 %). Next 16 prints no per-route sizes |
| Browser, E1 services, R4 tree on :3000, switch ON | Owner: `21b7815b`, `3ff357a0` (CANVAS) and `54e4af60` (NEW) go from `/editor/<id>?r4=1` to `/ui-v2/editor/<id>?r4=1` (query kept), with Canvas V2, no React Flow class and no V1 navbar. Viewer identity holding EDITOR on `3ff357a0`: canvas, New story, no Share. Same identity without a grant on `21b7815b`: access screen |
| Browser, switch OFF | `/editor/3ff357a0…` stays on `/editor` and renders Canvas V2, with no React Flow and no navbar (`r4-evidence/web-owner-3ff357a0-switch-off-editor-route.png`) |
| Data (R4.6) | E1 read-only fingerprint before and after identical (`r4-evidence/r4-fp-before.tsv` = `r4-fp-after.tsv`); `legacyhash_project_scope` unchanged |

Rollback: revert the merge commit, then reinstall from the reverted lockfile (`npm ci`). No data step.

Still open: the D4 launcher run from the main checkout. R4 ran against services the launcher started (`--local --diagram-persistence --tutor`) with Next from the R4 tree, because the main checkout carries the developer's uncommitted work. R5 stays DEFERRED; R6 needs separate approval.
