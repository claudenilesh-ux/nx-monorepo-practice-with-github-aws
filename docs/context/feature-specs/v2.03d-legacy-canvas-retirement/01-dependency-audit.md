# V2.03D.01 — Legacy canvas dependency audit

- Status: **APPROVED** with the V2.03D specification (developer, 2026-12-17; revision 4) — evidence document, no code change
- Audited revision: `dev` **`d02cabd`** (PR #72 mobile and PR #73 merged). First pass at `e1cfa92` with mobile read from PR #72 head `c8df6ca`; repeated in full at `d02cabd` (§0)
- Method: `git grep` import graph over `apps/` and `libs/` (specs included, `*.tsbuildinfo` excluded), root `package.json` dependency usage, and the prior P5 inventory (`v2.03c-unified-canvas/u6-p4-p5-execution-plan.md` §4.2, §6.4) re-checked line by line. Data state from the U6 execution record (`u6-cutover.runbook.md` §9, 2026-12-09). **No database or environment was queried for this draft**; R0 does that.

## 0. Re-audit at `d02cabd` (what changed since `e1cfa92`)

| Check | Result |
|---|---|
| V1 files (`project-canvas.tsx` 229, `project-canvas.css` 75, `use-diagram.ts` 430, `diagram-api.ts` 181, `version-history.tsx` 62, `editor.tsx` 935, `component-catalog.ts` 88, `diagram-mapper.ts` 76, `canvas-mapper.ts` 32 lines) | Byte-identical line counts; no V1 file changed between `e1cfa92` and `d02cabd` |
| `@xyflow/react` importers (`git grep` over `apps/`, `libs/`) | Unchanged: `project-canvas.tsx`, type-only `diagram-mapper.ts`, `use-diagram.ts`; specs `project-canvas`, `editor-history`, `editor-persistence`. `apps/mobile`: none |
| Canvas changes merged with PR #72 | `canvas-sync.ts` (+42/−0 net), `projects-api.ts`, `canvas-web/frame.ts`, `ui-v2/studio-edit.tsx` moved to `libs/canvas-react/src/lib/studio-edit.ts` (shared `useStudioEdit`), `canvas-workspace.tsx` (unified wiring now line 284, was 323) |
| **Mobile is now a merged consumer** (`apps/mobile`, Expo SDK 58) | Imports `canvas-core` ×15, `canvas-sync` ×6, `canvas-react` ×2, `project-data`, `tutor-api`. From `canvas-sync` it uses **`BoardApi`**, `BoardApiError`, `CanvasApi`, `CanvasStore`, `DocumentSync`, `DeviceCache`, **`DRAFT_PREFIX`** (format-1 / v2 draft keys), `DRAFT_PREFIX_V3`, **`dropLegacy`**, `draftFor`, `draftKey`, `writeDraft`, **`route`**, `canonical`, `ProjectsApi` and types. No V1, React Flow, `SessionStore`, `TutorWorkspace` or `ui-v2/*` import |
| Mobile legacy behaviour | `route(true, …)` returns `legacy` for LEGACY projects and for FROZEN/MAINTENANCE without a canvas; mobile shows them read-only with the copy "This project still uses the legacy board. Open it on the web to move it to the canvas. View only here." (`apps/mobile/src/app.tsx:62`). That copy points users at the **web legacy view** that R5 would remove (new finding M-1) |
| Mobile device drafts | `DeviceCache.hydrate(AsyncStorage, [DRAFT_PREFIX, DRAFT_PREFIX_V3, …])` (`apps/mobile/src/platform.ts:36`): format-1 drafts can exist **on phones**, not only in browsers (new finding M-2) |
| Dependencies | Root `package.json` unchanged for canvas (`@xyflow/react` ^13.0.3 line 91). Mobile has its own `apps/mobile/package.json`/lockfile; no canvas-only dependency there |

Consequences carried into the spec: `BoardApi` (both kinds), `route()`'s `legacy` result, `dropLegacy`, `DRAFT_PREFIX` and `DeviceCache` move from "R5 candidate" to **RETAIN** (§4); R5 additionally needs M-1 resolved (§6).

## 1. Classification key

| Class | Meaning |
|---|---|
| **SAFE** | No production importer outside V1/React Flow code or its own specs; removable once its gate passes |
| **REPLACE** | Still used by live code; the consumer moves to the unified equivalent first, then the item goes |
| **MIGRATE** | Data or browser state that must be converted or proven absent before the reader that serves it goes |
| **RETAIN** | Required by the unified engine, old data, recovery or mobile; not a candidate |
| **UNKNOWN** | Cannot be decided from the repository alone; R0 resolves it |

## 2. Screens and routes

| Route / screen | Where | Today | Class | Note |
|---|---|---|---|---|
| `/editor`, `/editor/[projectId]` (V1, React Flow) | `editor/page.tsx`, `editor/[projectId]/page.tsx`, `editor/layout.tsx`, `editor-route.tsx` | Live. Read only for CANVAS projects (`409 LEGACY_READ_ONLY`, E8) | **REPLACE** | Temporary flag redirect (R3); page files stay until R6 |
| `/ui-v2/editor`, `/ui-v2/editor/[projectId]` (Canvas V2) | `ui-v2/editor/*`, gated by `preview-gate.ts` (`ARCHLOOM_UI_V2_PREVIEW`) | Live behind the gate | **RETAIN** | Becomes the sole supported canvas; O8: the gate must be tied to the redirect flag before R3 (D-A2) |
| Mobile canvas (`apps/mobile`, merged PR #72) | `src/app.tsx`, `board.tsx`, `studio.tsx`, `history.tsx` | Canvas V2 only (format 2 via `canvas-sync`) | **RETAIN** | Already V2-only; untouched by every unit |
| `/ui-v2/gallery`, `/ui-v2/gallery/workspace` | `gallery.tsx`, `workspace-fixture.tsx` | Visual reference; the fixture renders `ProjectCanvas` + `VersionHistory` | **REPLACE** | Fixture switches to the unified canvas (R2) |
| `drawing-toolbar.tsx` (layout-only V2.02 toolbar) | gallery only | Visual reference | **UNKNOWN** | Keep unless the developer retires the gallery page (D-A5) |
| Sign-in / sign-up | `sign-in`, `sign-up` | Auth, not canvas | out of scope | See Feature 03A |
| Angular `apps/angular-app` editor | `angular-app/src/app/editor/editor.ts` | Unrelated Angular component (V2.03C A9) | out of scope | Not a canvas consumer |

## 3. React Flow (V1) code

| Item | Lines | Importers (production / spec) | Class | Gate |
|---|---|---|---|---|
| `@xyflow/react` ^13.0.3 (`package.json:91`) | — | `project-canvas.tsx`; type-only in `diagram-mapper.ts`, `use-diagram.ts`; specs `project-canvas`, `editor-history`, `editor-persistence` | **SAFE** after R4 | Last item removed in R4; `npm ls` + build prove no importer |
| `editor/project-canvas.tsx` | 229 | `editor.tsx` (V1 branch + V2 no-user fallback), gallery fixture; 5 specs mock it | **REPLACE** → SAFE | R2 removes the V2 fallback and fixture use; R4 deletes |
| `editor/project-canvas.css` | 75 | `editor.tsx`; class names `project-canvas-wrap`/`-controls` are **also used by V2** (`canvas-tools.tsx:58`, `creator-studio.css:5`, `version-history.css:29,31`) | **REPLACE** | Only lines 11-23, 34-36 are React Flow; lines 1-10, 32-33, 37-75 move to a shared shell stylesheet (R1) |
| React Flow overrides in `ui-v2/workspace.css` (80, 81, 159) | 3 rules | none after R4 | **SAFE** | R4 |
| `editor/diagram-mapper.ts` `toFlow`/`toSnapshot` + RF types | part of 76 | `use-diagram.ts`, `project-canvas.tsx`; `exactRecord`, `isUuid` used by `diagram-api.ts` and `libs/canvas-sync/src/lib/contract.ts` | **REPLACE** | Move `exactRecord`/`isUuid` out (R1); flow mappers go in R4 |
| `editor/use-diagram.ts` (V1 autosave/conflict) | 430 | `editor.tsx`, `version-history.tsx` | **REPLACE** → SAFE | Goes with the V1 branch in R4 |
| `editor/diagram-api.ts` (V1 `/diagram` client) | 181 | `editor.tsx`, `use-diagram.ts` | **REPLACE** → SAFE | R4; the **server** `/diagram` routes are RETAIN (§5) |
| `editor/version-history.tsx` | 62 | V1 editor, gallery fixture (`canvas-history.tsx` imports only its CSS + icon) | **REPLACE** | Move `historyIcon` and `version-history.css` to `ui-v2` (R1) |
| `editor/canvas-mapper.ts` | — | **only** `specs/canvas-mapper.spec.ts` | **SAFE** | R4 (or R1: no production importer) |
| `editor/editor.tsx` | 935 | Both routes (`editor-route.tsx`) | **RETAIN**, edit | Hosts V2 sidebar, Share, tutor; R4 removes only `ProjectCanvas` branches and the V1/V2 persistence split (V2.03C A9) |
| `editor/component-catalog.ts` | 88 | `canvas-tools.tsx` (V2), `diagram-mapper.ts`; mirror of `canvas-core/catalog.ts` and `diagram-service/snapshot.ts` | **REPLACE** | V2 imports the `canvas-core` catalog (R1); the server copy stays authoritative |
| `diagram-persistence.css` `.save-feedback`, `.discard-dialog` | — | V2 discard dialog in `editor.tsx`, gallery fixture | **REPLACE** | Move with R1 |
| P1 "Design mode" in `canvas-web` (`DESIGN_TOOLS` used alone, `design && !design.unified` branches in `Whiteboard.tsx` 197, 316, 337, 369) | — | Production always passes `unified: true` (`canvas-workspace.tsx:284` at `d02cabd`); the non-unified path is exercised only by `specs/canvas-design.spec.tsx` | **SAFE** | R4; `DESIGN_TOOLS[2]` (component tool) is still used by `UNIFIED_TOOLS` and stays |
| React Flow specs: `project-canvas.spec`, `editor-history.spec`, `editor-persistence.spec` (+ mocks in `editor`, `editor-loading`, `editor-v2`) | ~992 | — | **REPLACE** | Rewritten against the unified canvas or deleted where the behaviour is already covered (each mapped to a parity row R1–R20 in R4) |

## 4. Previous Magic Canvas implementations and duplicate state

| Item | Finding | Class |
|---|---|---|
| Original magic-canvas repo libs (`libs/core`, `libs/react`, `libs/ui-web`) | Already ported into `canvas-core`/`canvas-react`/`canvas-web` (V2.03.01); not present in this repo | nothing to do |
| `ui-v2/board-api.ts`, `canvas-api.ts` (2-5 lines) | Pure re-export shims of `@nx-learning/canvas-sync` (M1 extraction) | **REPLACE** → SAFE (R2: point importers at the lib, then delete) |
| `ui-v2/board-sync.ts`, `canvas-sync.ts` (14-16 lines) | Thin browser wiring (localStorage) over the lib; not duplicates | **RETAIN** (rename optional, not in scope) |
| `SessionStore` (legacy per-board store) + `TutorWorkspace` legacy board view (web) | Serve LEGACY/FROZEN/MAINTENANCE projects and the flag-off path on the web; the mobile legacy copy sends users here (M-1) | **MIGRATE** (R5, only after R0 proves zero such projects in every environment and M-1 is resolved) |
| `BoardApi` `'board'` and `'chat'` kinds, `route()` `legacy` result | Imported by `apps/mobile` (merged) and by the web | **RETAIN** (was an R5 candidate at `e1cfa92`; mobile now depends on it) |
| `Session` vs `CanvasSession extends Session` | `CanvasSession` depends on `Session`; split required before legacy `Session` code can go | **RETAIN** in this feature (split is future work) |
| `DocumentSync`, `CanvasStore`, `/board/chat` | The unified persistence path | **RETAIN** |
| Duplicate persistence: V1 `use-diagram` autosave vs `DocumentSync` autosave | Two autosave engines exist today only because V1 is live | resolved by R4 |

## 5. Persistence and data compatibility (format 1 / format 2)

| Item | Finding | Class |
|---|---|---|
| `canvas-core/document.ts` format-1 type, frozen format-1 reader, `upgrade` to format 2 | Every stored format-1 document and every format-1 version is read through it (`schemaVersion` 1 or 2, C2a.3/C2a.4); `W = 2` writes format 2 | **RETAIN** (required legacy reader) |
| `canvas-sync` `CANVAS_SCHEMA_VERSIONS = [1, 2]`, draft keys `DRAFT_PREFIX` (v1) / `DRAFT_PREFIX_V3`, `dropLegacy`, `DeviceCache` | Old drafts are upgraded or dropped on load, in browsers (localStorage) **and on phones** (AsyncStorage, M-2) | **RETAIN** for the life of this feature; not measurable server-side (D-A4) |
| `canvas-core/migrate.ts` (`sceneOf`, legacy lesson replay) | Used by `CanvasSession`, `ops`, `guard`, `edit-plan` (C3) — not only legacy | **RETAIN** |
| `diagram-service`: `/diagram`, versions, restore; project-scope `/board`; `canvas-migration.ts` + `canvas-migrate` CLI; `activation.ts` (`ARCHLOOM_CANVAS_DOCUMENT`) | Recovery path and LEGACY/FROZEN read path; legacy writes already refused for CANVAS projects | **RETAIN** in this feature |
| `snapshot.ts` validators, `LOCK_NAMESPACE`, `TRANSACTION_BOUNDS`, `Tx` in `diagram-store.ts` | Used by canvas routes, store, migration, reconciliation | **RETAIN** |
| Tables (§ overview) | — | **RETAIN** (no drop, no migration) |
| Dev data (2026-12-09, U6 §9) | All dev projects CANVAS (`CUTOVER` 2, `NEW_PROJECT` ≥ 2), no LEGACY/FROZEN; legacy rows kept, md5 recorded | known |
| Every other environment and data store | Derived in §9; six are UNKNOWN | **UNKNOWN** → R0; blocks R4/R5 |
| Saved versions | `CanvasVersion` (incl. `LEGACY_ARCHITECTURE` migrated versions) and `DiagramVersion` rows; V1 restore of a migrated version is architecture-only (R8) | **RETAIN** |

## 6. Active consumers

| Consumer | Canvas imports | Impact of R1–R5 |
|---|---|---|
| `apps/next-app` V2 workspace | `canvas-core`, `canvas-react`, `canvas-sync`, `canvas-web`, `tutor-api` | R1/R2 import moves; behaviour unchanged |
| `apps/next-app` V1 `/editor` | React Flow, `use-diagram`, `diagram-api` | Redirected (R3), removed (R4) |
| `apps/mobile` (merged in `d02cabd`) | `canvas-core` ×15, `canvas-sync` ×6, `canvas-react` ×2 (`useStudioEdit` shared with web), `project-data`, `tutor-api` | **None in code.** No V1, React Flow, `SessionStore` or `ui-v2/*` import. No unit may change a `canvas-sync`/`canvas-react` export mobile imports (list in §0). **M-1:** R5 would leave the mobile legacy copy pointing at a removed web view; R5 stays blocked until no LEGACY project exists anywhere or the copy is changed in a separately approved mobile change |
| `apps/tutor-service` | `canvas-core` (lesson, studio, edit) | None |
| `apps/diagram-service` | own copies of validators; format readers via `canvas-core` | None (server code is RETAIN) |
| `apps/angular-app` | none | None |

## 7. Dependencies (root `package.json`)

| Dependency | Used by | Class |
|---|---|---|
| `@xyflow/react` | V1 only | **SAFE** (R4) |
| `mediabunny`, `pdfjs-dist` | `canvas-web` export (MP4/PDF) | RETAIN |
| `lucide` | `canvas-core` catalog icons, `shared-ui` | RETAIN (attribution R20) |
| everything else | not canvas | out of scope |

No other canvas-only dependency is unused at `d02cabd`. `apps/mobile/package.json` has no canvas-only or React Flow dependency.

## 8. Totals (estimate for R4, recomputed in R4 from the real diff)

Removed source: roughly 900–1,000 lines (`project-canvas.tsx` 229, RF CSS ~15, `use-diagram.ts` 430, `diagram-api.ts` 181, flow mappers, V1 branches of `editor.tsx`, P1 branches in `Whiteboard.tsx`). Spec lines: ~992 rewritten or retired with a parity mapping. One dependency removed. Zero tables, routes or stored rows removed.

## 9. Environments and data stores (derived from repository documentation and configuration, 2026-12-17)

Sources: `compose.yaml`, `tools/dev-archloom.cjs` (`--cloud` default, `--local`), `docs/context/architecture.md` (07A cloud profile), `apps/diagram-service/README.md` (target guard: loopback only, `archloom_diagrams` / `archloom_diagrams_test`), every `*.env.example`, `.github/workflows/*.yml`, `apps/mobile/app.json`, U5.0/U6 runbooks, and a read-only listing of local Docker volumes and containers and of the key **type** (`pk_test_`/`pk_live_` prefix only, values never read out) in ignored local env files. No database was queried.

| # | Environment / data store | Canvas or project data | Evidence | Class |
|---|---|---|---|---|
| E1 | Local development stack, Compose project `nx-learning` (volume `nx-learning_postgres-data`, container running): Project DB, `archloom_diagrams` (role `archloom_diagrams_dev`), notifications DB | Projects, members, share grants; canvas documents, versions, legacy rows | U6 cutover 2026-12-09: all projects CANVAS, legacy rows kept with md5; projects created since are not counted | KNOWN, **re-count in R0** |
| E2 | Isolated test databases on the same server (`archloom_diagrams_test`, project/notification `*_test`) | Synthetic fixtures only | Target guards; `RUN_DATABASE_TESTS=1` suites | KNOWN (disposable); R0 records counts only |
| E3 | Rehearsal copies on E1 (e.g. `archloom_diagrams_rehearsal_20261209`) | Pre-U6 copy of dev data (LEGACY state by design) | U4.8 report | KNOWN; must never be a migration/retirement target; developer decides keep or drop (not this feature) |
| E4 | Volume `nx-monorepo-practice-with-github-aws_postgres-data` (Compose project named after the folder, before `COMPOSE_PROJECT_NAME` was pinned; U5.0 finding F3) | Unknown | `docker volume ls` | **UNKNOWN** |
| E5 | Volume `nx-learning-1307_postgres-data` (container `nx-learning-1307-postgres-1`, created, not running) | Unknown (13.07 worktree stack) | `docker volume ls`, `docker ps -a` | **UNKNOWN** |
| E6 | Volume `nx-u5-reliability-rehearsal_postgres-data` (worktree `integration/magic-canvas-dev`) | Unknown (U5 rehearsal) | `docker volume ls`, `git worktree list` | **UNKNOWN** |
| E7 | C1 acceptance stack `archloom-c1acc-postgres` (volume + exited container) and container `archloom-integ-d15` (exited, anonymous volume) | Unknown (acceptance fixtures expected) | `docker volume ls`, `docker ps -a` | **UNKNOWN** |
| E8 | Prisma Postgres cloud profile (Feature 07A; **default** `dev:archloom` startup) | Projects, members, share grants only. Diagram Service refuses cloud databases and is not started in cloud mode, so no canvas rows exist there; what `/editor` and Canvas V2 show for a cloud project (browser draft only) is unverified | `architecture.md` line 3, `dev-archloom.cjs` 408-419, diagram-service README | **UNKNOWN** (project counts and V1/V2 behaviour in cloud mode) |
| E9 | Backups and evidence in `~/.archloom/` (`u6-cutover-20261209`, `u50-activation-20261209`, `backups`, …) | `pg_dump` archives, some taken **before** U6 (LEGACY state) | directory listing | KNOWN; a restore re-creates LEGACY projects → format-1 readers, migration CLI and legacy GET routes must stay restorable |
| E10 | Client devices: browser `localStorage` (web) and `AsyncStorage` (iOS/Android, `DeviceCache`) | Unsaved drafts in v2 (format-1) and v3 key families | `canvas-sync.ts`, `apps/mobile/src/platform.ts:36` | Not measurable server-side → readers RETAIN (non-blocking because nothing is removed) |
| E11 | CI (GitHub Actions `ci.yml`, `ai-*.yml`) | None (no database service, no persistent data) | workflow files | KNOWN, not a data environment |
| E12 | Clerk: development instance only (every local key is `pk_test_`/`sk_test_`; mobile `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` likewise). No production Clerk key, hosting config (Dockerfile, Vercel, EAS, Terraform, CDK) or deployment workflow exists in the repository | No production users or data are documented | file search | **UNKNOWN** whether any deployment exists outside the repository (e.g. another machine or a hosted instance) — the developer must confirm "none" |

**Categories (developer amendment 74-5, 2026-12-17):**

| Category | Rows | Handling |
|---|---|---|
| Active environments (serve users or the developer's daily work) | E1, E8; E12 once G-EXT lists any | R0.1 inventory; R3 activation per environment after R3.8; R0.3 dump before a runtime-touching unit |
| Isolated test data | E2 | counts only; never an activation target |
| Isolated rehearsal and acceptance data | E3; E4–E7 until inspected (R0.1c) | inspection only through an isolated copy (PostgreSQL never started on an original volume, R0.1c); never migrated, activated or modified; PROTECTED, not a blocker for its historical LEGACY records (E4–E7 count as user-serving until inspection shows otherwise); DISPOSABLE only by explicit developer confirmation |
| Historical backups | E9 | read-only inputs; sha256 before/after; restored only into new disposable databases (R0.3a, R0.7); must stay recoverable, so format-1 readers, migration CLI and legacy GET routes stay |
| Client devices | E10 | drafts assumed to exist; readers kept; survival proven with synthetic drafts (R0.8, R3.9) |
| Not a data environment | E11 | none |

**Rule (developer conditions 2026-12-17, final):** protected historical backups (E9), isolated rehearsal copies (E3) and isolated legacy fixtures (E2) are **not** blockers merely because they contain historical LEGACY records; restore compatibility for them is mandatory. Any UNKNOWN **user-serving** row (E4–E7 until inspected, E8, E12) or any user-serving environment where R0 finds LEGACY/FROZEN/MAINTENANCE projects, projects with legacy rows but no authority row, or counts that cannot be verified **blocks R4 and R5** (destructive steps). R0–R3 may proceed because they delete nothing and keep every server reader. An UNKNOWN row is cleared only by (a) a read-only R0 inventory of it (stopped stacks: isolated copy only, R0.1c), or (b) the developer's explicit confirmation that it is disposable and will never be restored or served to users. E12 is cleared only by the developer's written confirmation gate G-EXT; the spec never assumes external deployments do not exist.
