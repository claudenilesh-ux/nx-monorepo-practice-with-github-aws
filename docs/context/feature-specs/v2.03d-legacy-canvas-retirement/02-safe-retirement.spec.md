# V2.03D.02 — Safe legacy canvas retirement (spec)

## Specification metadata

- Feature ID / units: V2.03D R0–R6
- Directory: `docs/context/feature-specs/v2.03d-legacy-canvas-retirement/`
- Base: `dev` `d02cabd` (re-audited; first draft at `e1cfa92`); inventory and environments in `01-dependency-audit.md`
- Branches (on approval): one per unit, `feature/v2.03d-r1-shared-moves`, `…-r2-consumers`, `…-r3-redirect`, `…-r4-react-flow-removal`, `…-r5-legacy-client` ; PRs to `dev`
- Status: **DRAFT** (revised 2026-12-17); direction conditionally approved 2026-12-17; final review pending. Implementation not authorized
- Risk class: **STRICT** for every unit (deletion, routes, persistence compatibility)
- Companion report: `02-safe-retirement.report.md` (after units close)

## Objective

Make Canvas V2 the sole supported user-facing canvas, then remove the React Flow editor and the bridge code it needs, in reversible stages. Prove nothing users can reach or store is lost — projects, saved documents, versions, drafts, chats and sharing permissions — and keep every reader, migration utility and route old data needs. One canvas engine remains.

## Retained for the life of this feature (never removed by any unit)

| Kind | Items |
|---|---|
| Data | Every table and row (Diagram Service and Project Service). No drop, delete, truncate or migration |
| Format readers | `canvas-core/document.ts` format-1 type, frozen reader and format-1 → 2 `upgrade`; `CANVAS_SCHEMA_VERSIONS = [1, 2]`; `migrate.ts` |
| Migration utilities | `apps/diagram-service/src/canvas-migration.ts`, `canvas-migrate` CLI, `activation.ts`, U4/U6 runbooks |
| API routes (Diagram Service) | `GET/PUT …/canvas`, canvas versions and restore, `GET/PUT …/board/chat`, project-scope `GET …/board` (and `PUT`, which already answers `409 LEGACY_READ_ONLY` for CANVAS projects), `/diagram`, `/diagram/versions`, `…/versions/:id`, `…/restore` |
| API routes (Project Service) | All project, member and share-grant routes (unchanged) |
| Client compatibility | `BoardApi` (`'board'`, `'chat'`), `route()` incl. `legacy`, `DRAFT_PREFIX`, `DRAFT_PREFIX_V3`, `dropLegacy`, `DeviceCache`, `DocumentSync`, `CanvasStore`, `CanvasSession`/`Session` |
| Mobile | `apps/mobile` unchanged; every `canvas-*` export it imports (audit §0) keeps its signature |

## Dependencies

- V2.03C accepted locally (E1f, 2026-12-09); U6 executed on dev (all dev projects CANVAS); 13.07a/13.07b merged (IG1, IG2).
- C2a (format 2) accepted; C3 merged to `dev`.
- PR #72 (mobile) is independent: no unit edits `apps/mobile` or changes an export it imports. PR #72 is merged (`d02cabd`): every unit that touches a shared lib runs the mobile typecheck, lint and test as a regression gate (A10).

## Units and requirements

### R0 — Inventory, backup, baseline (no code change)

| ID | Requirement |
|---|---|
| R0.1 | For **every** environment E1–E12 in audit §9: Diagram Service databases — count projects by `CanvasWriteAuthority` state and reason, projects with legacy rows and no authority row, `CanvasDocument` by `schemaVersion`, `CanvasVersion` by source; Project Service databases (incl. E8 cloud) — count projects, members and share grants by role. Read-only role, one bounded query set per database, target identity (`current_database()`, `current_user`) verified first. Output saved outside Git (`~/.archloom/v203d-r0/`, 0700/0600); summary numbers only in the report, never emails or project names. Stopped containers (E5–E7) are started only with developer approval, or the developer records them disposable instead (audit §9 rule). |
| R0.1a | E8 (cloud profile): record what `/editor/<id>` and `/ui-v2/editor/<id>` show for a cloud project with no Diagram Service (browser check, test identity). R3 must behave correctly in this profile too. |
| R0.1b | E12: the developer confirms in writing whether any deployment or Clerk production instance exists outside the repository; "unknown" keeps R4/R5 blocked. |
| R0.2 | Legacy-rows hash, **project scope only** (U6 lesson: personal chat rows change by design) — baseline for every later unit. |
| R0.3 | `pg_dump -Fc` of each environment that a later unit touches at runtime, sha256 recorded, `pg_restore --list` succeeds. Run by the developer or under explicit approval (U6 B2 precedent). |
| R0.4 | Baseline: `nx run-many -t typecheck lint test build -p next-app canvas-core canvas-react canvas-sync canvas-web tutor-api diagram-service`, counts recorded. |
| R0.5 | Decision record per environment: CLEAR, BLOCKED (any LEGACY/FROZEN/MAINTENANCE project, legacy rows without an authority row, unverifiable counts) or DISPOSABLE (developer-recorded). **Any UNKNOWN or BLOCKED environment blocks R4 and R5.** A BLOCKED environment gets the U6 runbook first, separately approved. R1–R3 are not blocked: they delete nothing and every server reader stays. |
| R0.6 | Sharing baseline: per CLEAR environment, the count of share grants by role and one Owner/Editor/Viewer/Outsider access check on a synthetic project, repeated after each later unit (A9). |

### R1 — Move shared pieces out of V1 files (moves only)

| ID | Requirement |
|---|---|
| R1.1 | Shell lines of `project-canvas.css` (1-10, 32-33, 37-75) and `diagram-persistence.css` `.save-feedback`/`.discard-dialog` move to a V2-owned stylesheet; selectors unchanged; no visual change (pixel compare 1440/768/390, light/dark against pre-move captures). |
| R1.2 | `exactRecord`, `isUuid` move from `diagram-mapper.ts` to one shared place already used by `canvas-sync` (`libs/canvas-sync/src/lib/contract.ts` owns the copy it needs; the app imports from the lib). No second copy left. |
| R1.3 | `historyIcon` and `version-history.css` move under `ui-v2/` (used by `canvas-history.tsx`). |
| R1.4 | `canvas-tools.tsx` imports the `canvas-core` catalog instead of `editor/component-catalog.ts`; the existing parity spec (`canvas-catalog.spec.ts`) proves the 12 ids, labels and categories match the server authority. |
| R1.5 | `git diff --stat` shows moves and import edits only; all R0.4 checks equal or better. |

### R2 — Replace remaining V1 consumers

| ID | Requirement |
|---|---|
| R2.1 | Gallery `workspace-fixture.tsx` renders the unified canvas (synthetic, no network) instead of `ProjectCanvas`/`VersionHistory`; gallery captures re-approved by the developer. |
| R2.2 | `editor.tsx` V2 fallback (`ProjectCanvas` while no user ID) replaced by the existing loading state; V2 never mounts React Flow (assert in `editor-v2.spec`). |
| R2.3 | Importers of `ui-v2/board-api.ts` and `ui-v2/canvas-api.ts` import `@nx-learning/canvas-sync` directly; the two shims are deleted. `board-sync.ts`/`canvas-sync.ts` (browser wiring) stay. |
| R2.4 | Zero network change: loading and idling a project issues GET only (R15 parity); Owner/Editor/Viewer/Outsider behaviour unchanged (test identities, `ai-workflow-rules.md` procedure). |

### R3 — Flag-controlled temporary redirect of V1 routes

| ID | Requirement |
|---|---|
| R3.1 | O8 decided first (D-A2). Recommended: a new server-only `ARCHLOOM_V1_REDIRECT=1` turns the redirect on **and** opens the Canvas V2 routes (equivalent to `ARCHLOOM_UI_V2_PREVIEW=enabled`), so "V2 is the sole supported canvas" is one switch with one rollback. Default off. |
| R3.2 | `/editor` → `/ui-v2/editor`, `/editor/<id>` → `/ui-v2/editor/<id>`, status **307** (temporary), query preserved; unauthenticated users still go through Clerk first (middleware unchanged). |
| R3.3 | Flag off restores V1 with no data change (R18). Verified by HTTP status and browser for both flag states. |
| R3.4 | `/editor` with no project ID lands on a valid project list / empty state (R17) in both states. |
| R3.5 | Outsider following an old `/editor/<id>` link gets the existing access-denied screen (UI-09), never another project. |
| R3.6 | Verified in the local (`--local --diagram-persistence`) and cloud (`--cloud`, E8) launcher profiles; in a profile without the Diagram Service, Canvas V2 shows its existing unavailable/empty state and never falls back to React Flow. |
| R3.7 | "Sole supported canvas" check: with the flag on, no navigation path in the web app (project list, share link, invitation email link, sign-in redirect, bookmark) renders React Flow (DOM assertion: no `.react-flow` element). |

### R4 — Remove React Flow (deletion; **separate explicit approval**)

Gate: R3 accepted in the browser; R0.5 shows no UNKNOWN or BLOCKED environment; the developer approves R4 by name. Approval of this spec does **not** approve R4.

| ID | Requirement |
|---|---|
| R4.1 | Delete: `project-canvas.tsx`, React Flow lines of `project-canvas.css`, RF overrides in `workspace.css`, `toFlow`/`toSnapshot` and RF types, `use-diagram.ts`, `diagram-api.ts`, `editor/canvas-mapper.ts`, V1 branches in `editor.tsx`, P1 non-unified Design-mode branches in `canvas-web` (`UNIFIED_TOOLS` and the component tool stay). |
| R4.2 | Remove `@xyflow/react` from `package.json` + lockfile in the same PR; `npm ls @xyflow/react` empty; `git grep -n "@xyflow\|react-flow"` returns nothing outside docs. |
| R4.3 | Each deleted spec maps to a parity row (R1–R20) or an existing unified-canvas spec that covers it; the mapping table is in the report. No assertion is dropped silently. |
| R4.4 | `/editor` routes keep redirecting (R3 flag on) or show the unified workspace; the V1 page files may remain as thin redirect hosts until R6. |
| R4.5 | Bundle check: `next build` route sizes before/after recorded; no new dependency. |
| R4.6 | Rollback = revert the merge commit (code only). No data rollback exists or is needed because no data changed (prove with R0.2 hash before/after). |

### R5 — Legacy client views (conditional; **separate explicit approval**)

Gate: as R4, plus R5.1 and M-1 below. Approval of this spec or of R4 does **not** approve R5.

| ID | Requirement |
|---|---|
| R5.1 | Allowed only if R0 shows zero LEGACY/FROZEN/MAINTENANCE projects and zero unconverted legacy projects in **every** environment (no UNKNOWN left), and the developer approves. Otherwise status **DEFERRED** with the blocking counts. |
| R5.2 | Scope (web only): `TutorWorkspace` legacy board view and `SessionStore`. `ARCHLOOM_CANVAS_DOCUMENT` removed in **both** apps together, or kept. The `'board'` kind of `BoardApi` and `route()`'s `legacy` result stay (mobile imports them). |
| R5.3 | Never removed here: everything in §"Retained for the life of this feature". |
| R5.3a | M-1: the mobile legacy copy ("Open it on the web to move it to the canvas") must stay true. Either R5 waits until no LEGACY project can exist (incl. after an E9 restore), or a separately approved mobile change rewords it to the operator migration path; this feature does not edit `apps/mobile`. |
| R5.4 | A LEGACY project appearing after R5 still opens read-only via the server's legacy GET and the format-1 reader (regression test with a seeded LEGACY fixture on the disposable DB). |

### R6 — Final acceptance

Developer accepts the retirement on the integrated `dev`. A **permanent** (308) redirect and deletion of the V1 page files are separate approvals (V2.03C O5).

## Rollout and rollback (reversible by stage)

| Stage | Change | Switch | Rollback | Data touched |
|---|---|---|---|---|
| 0 (R0) | Inventory, backups, baseline | — | nothing to undo | none (read-only) |
| 1 (R1, R2) | Moves and consumer swaps, merged to `dev` | merge | revert the merge commit | none |
| 2 (R3, flag off) | Redirect code merged, default off | merge | revert | none |
| 3 (R3, flag on) | Canvas V2 becomes the sole supported canvas in one environment at a time (E1 first, then each CLEAR environment) | `ARCHLOOM_V1_REDIRECT=1` + restart | set `0` + restart; V1 returns (R3.3, R18) | none (V1 already read-only for CANVAS projects, E8) |
| 4 (R4) | React Flow code removed | merge after separate approval | revert the merge commit and reinstall from the reverted lockfile; flag off then restores V1 | none (proved by R0.2 hash before/after) |
| 5 (R5) | Legacy web views removed | merge after separate approval | revert the merge commit | none |
| 6 (R6) | 308 permanent redirect, V1 page files removed | separate approval | revert; browsers may cache 308, so stage 6 is the only stage not fully reversible for clients — hence its own approval | none |

Each stage records: revision, flag value per environment, R0.2 hash before/after, role check (A9), and the rollback command actually rehearsed once on E1 before the next stage.

## States and edge cases

- Open V1 tab during R3 deploy: the next navigation is redirected; an unsaved V1 edit cannot exist (V1 is read only for CANVAS projects since E8).
- Browser drafts in v1 key format: upgraded or dropped by the retained `dropLegacy` path; no reader is removed (D-A4).
- Bookmark to `/editor/<deleted project>`: existing 404/access screen.
- Preview gate off with redirect flag on: no redirect (R3.1), V1 stays.

## Out of scope

Dropping or altering tables; schema migrations; server legacy routes; `Session`/`CanvasSession` split; snapshot v2; mobile changes; Angular app; React Flow-free rewrite of anything else; new dependencies.

## Architecture review checklist (`engineering-standards.md` §25)

| Question | Answer |
|---|---|
| Multi-instance | Client code removal and a stateless redirect; no shared state |
| Ownership / source of truth | Unchanged: Diagram Service owns canvas and legacy rows |
| Dependency failure, deadlines, retries | No new network calls |
| Concurrency / stale data | V1 writes already refused server-side for CANVAS projects; nothing new |
| Cross-user access | Redirect keeps Clerk middleware and project authorization; R3.5 negative test |
| Resource limits | n/a (removal) |
| Backward compatibility | Old URLs redirect; all readers kept; old drafts handled |
| Rollback | R1–R4 revert the merge; R3 also by flag; no data rollback needed (hash proof) |
| Tests | R0.4 baseline vs each unit; parity mapping R4.3; role tests R2.4/R3.5 |

## Definition of Done (feature)

| DoD | Requirement | Method | Status |
|---|---|---|---|
| A1 | R0 inventory and hashes recorded for every environment | Read-only SQL, report | NOT RUN |
| A2 | No stored row changes across R1–R5 | Project-scope legacy hash + canvas counts before/after | NOT RUN |
| A3 | Unified workspace unchanged for Owner/Editor/Viewer; Outsider refused | Browser, real test identities | NOT RUN |
| A4 | `/editor` redirects with 307 under flags, V1 restored with flags off | HTTP + browser | NOT RUN |
| A5 | No `@xyflow/react` import or dependency | `git grep`, `npm ls` | NOT RUN |
| A6 | Format-1 document and format-1 version open and restore | Jest + seeded fixture | NOT RUN |
| A7 | Affected `typecheck lint test build` ≥ baseline; mobile typecheck green if PR #72 merged | CI + local | NOT RUN |
| A8 | Visual: V2 workspace and gallery at 1440/768/390, light/dark, no change except approved gallery fixture | Screenshot compare | NOT RUN |
| A9 | Sharing permissions unchanged: share-grant counts equal; Owner/Editor/Viewer/Outsider access identical before/after every stage | R0.6 counts + browser with test identities | NOT RUN |
| A10 | Mobile unaffected: `apps/mobile` typecheck/lint/test green; signed-in iOS smoke (project list, open CANVAS project, open a LEGACY fixture read-only) on the iOS simulator; Android BLOCKED | CI + simulator | NOT RUN |
| A11 | Every environment classified CLEAR or DISPOSABLE before R4/R5; rollback rehearsed per stage | R0.5 record, stage log | NOT RUN |

## Decisions requested

| ID | Question | Recommendation |
|---|---|---|
| D-A1 | Directory and feature ID `v2.03d-legacy-canvas-retirement` / V2.03D | **APPROVED** 2026-12-17 |
| D-A2 | O8: how Canvas V2 becomes the sole supported canvas | One server-only switch `ARCHLOOM_V1_REDIRECT=1` that redirects V1 and opens the V2 routes; default off; per-environment rollout (R3.1) |
| D-A3 | Which environments exist | **RESOLVED by derivation** (developer instruction 2026-12-17): audit §9 lists E1–E12; six UNKNOWN rows need R0 inventory or a developer "disposable" record; E12 needs the developer's confirmation that no outside deployment exists |
| D-A4 | Keep browser-draft v1 readers indefinitely (cannot measure users' localStorage) | Keep; revisit with real telemetry only |
| D-A5 | Keep the V2 gallery (`/ui-v2/gallery`) as the visual reference | Keep; retire separately if wanted |
| D-A6 | R5 in this feature, or defer until every environment is CANVAS | Defer unless R0 shows zero non-CANVAS projects everywhere and M-1 is resolved |
| D-A7 | E4–E7 stopped local Docker stacks: inventory each (start read-only) or record them disposable | Developer records each; inventory any that may hold real projects |
| D-A8 | M-1 mobile legacy copy | Keep R5 deferred rather than change mobile in this feature |
