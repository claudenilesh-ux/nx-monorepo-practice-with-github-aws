# V2.03D.02 — Safe legacy canvas retirement (spec)

## Specification metadata

- Feature ID / units: V2.03D R0–R6
- **(rev 5, proposed)** Units: R0–R6 and **R3.11** (between R3 and R4)
- Directory: `docs/context/feature-specs/v2.03d-legacy-canvas-retirement/`
- Base: `dev` `d02cabd` (re-audited; first draft at `e1cfa92`); inventory and environments in `01-dependency-audit.md`
- Branches (on approval): one per unit, `feature/v2.03d-r1-shared-moves`, `…-r2-consumers`, `…-r3-redirect`, `…-r4-react-flow-removal`, `…-r5-legacy-client` ; PRs to `dev`
- Status: **APPROVED** (revision 4) — specification approved by the developer 2026-12-17 after independent review, with the final corrections (§"Final corrections") applied. Approval covers the specification only: **every execution unit (R0–R6) still needs its own approval**, R4 and R5 separate explicit approval, and no implementation or configuration change starts before that
- **Revision 5: PROPOSED** (2026-12-19, for review; not approved). Adds unit R3.11 and the amendments in §"R3.11 amendments (proposed revision 5)", from `03-r3-11-legacy-read-only.spec.md` §11. Until the developer approves revision 5, revision 4 is the approved text: every rev 4 sentence is kept verbatim, and every rev 5 change is an **addition** marked **(rev 5, proposed)**, so the approved revision 4 is the document with those additions ignored (the rev 5 lines in this metadata block and the R3.11 amendments table are additions too). The approval history above and in the amendment tables is unchanged
- Unit status at revision 5: R0, R1, R2 COMPLETE; **R3 infrastructure COMPLETE** (PR #81 merged into `dev` as `cab022de8d6a59e0d911171cd53eb252342ec86d`, CI #205 PASS); R3.11 merged (`e8b2f68`, PR #82); **R3.8 PASS and the rollout switch ON in E1** on 2026-12-20 (R3.10 on merged `dev` PASS; evidence `r3-11-evidence/r3-8-e1/`); R4 not started (awaits approval by name, G-EXT line and D4 launcher run); R5 DEFERRED
- Risk class: **STRICT** for every unit (deletion, routes, persistence compatibility)
- Companion report: `02-safe-retirement.report.md` (after units close)

## Objective

Make Canvas V2 the sole supported user-facing canvas, then remove the React Flow editor and the bridge code it needs, in reversible stages. Prove nothing users can reach or store is lost — projects, saved documents, versions, drafts, chats and sharing permissions — and keep every reader, migration utility and route old data needs. One canvas engine remains.

## Review amendments (developer, 2026-12-17) and where each is applied

| # | Amendment | Applied in |
|---|---|---|
| 74-1 | D-A2 approved: one server-side Canvas V2 rollout switch, default OFF | R3.1, §Decisions |
| 74-2 | Resolve the contradictory R3 flag/preview-gate requirements; add a truth table | R3.1, §"R3 flag-state truth table", §States (old contradictory line removed) |
| 74-3 | Redirect code behind a disabled switch may be built in R3; activation needs verified legacy project accessibility in the target environment | R3.8, Rollout stage 3 gate |
| 74-4 | D-A7: inspect stopped stacks read-only or via isolated copies; never classify as disposable without developer confirmation | R0.1c, R0.5, audit §9 |
| 74-5 | Distinguish active environments, historical backups and isolated rehearsal data; backups stay recoverable without modifying their originals | audit §9 class column, R0.3a |
| 74-6 | Backup restoration test on a disposable database | R0.7 |
| 74-7 | Prove unsaved browser and mobile drafts survive; never assume none exist | R0.8, R3.9, DoD A12 |
| 74-8 | D-A4 and D-A5 approved | §Decisions |
| 74-9 | R5 deferred until the mobile legacy message is resolved and user-facing access to restored legacy projects is verified | R5 gate, R5.1, R5.3a |
| 74-10 | External deployments not assumed absent; developer confirmation gate | R0.1b, Gate G-EXT |
| 74-11 | R4 and R5 separately approved destructive units; no database deletion | R4/R5 gates, §Retained |

## Final corrections (developer, 2026-12-17, applied in revision 4)

| # | Correction | Applied in |
|---|---|---|
| F-1 | Stopped PostgreSQL stacks are inspected **only through isolated copies**; PostgreSQL is never started against an original preserved volume | R0.1c, audit §9 |
| F-2 | Protected historical backups and isolated legacy fixtures are **not** active-deployment blockers merely because they contain historical LEGACY records; unknown or unverified **user-serving** environments remain blockers; restore compatibility stays mandatory | R0.5, audit §9 rule |
| F-3 | The enabled rollout switch is tested on an **isolated instance** before normal user traffic is allowed | R3.10, Rollout stage 3 |
| F-4 | All existing destructive-operation approval gates are retained | §"Approval gates (unchanged)" |

## R1 amendments (developer, 2026-12-18, approved with the R1 execution plan)

| # | Amendment | Applied in |
|---|---|---|
| D1 | The component search `aliases` move from `editor/component-catalog.ts` into canvas-core `COMPONENTS` as a **required** field, so canvas-core is the single client-side catalog (12 ids, labels, categories, icons, order and aliases unchanged; all 49 recorded library search results identical). The Diagram Service `COMPONENT_IDS` stays the authority on valid ids | R1.4 |
| D2 | R1.3 importer list corrected from the code at `dev` `0830a65`: `historyIcon` is used by `ui-v2/canvas-workspace.tsx`, the gallery `workspace-fixture.tsx` and V1 `editor.tsx` (not `canvas-history.tsx`); `version-history.css` is imported by `ui-v2/canvas-history.tsx` and V1 `version-history.tsx` | R1.3 |

## R3.11 amendments (proposed revision 5, 2026-12-19, not approved)

| # | Amendment | Applied in |
|---|---|---|
| R5-1 | New unit **R3.11** — read-only legacy content compatibility (spec `03-r3-11-legacy-read-only.spec.md`, UI-24 V01): genuine legacy content converted in memory with `migrateProject` and shown read only on web and iOS; no write of any kind on a legacy class; separate approval by name | Units, R3.8, R4 gate, R5 |
| R5-2 | Mobile is in scope for R3.11 only | Retained (Mobile), Dependencies, Out of scope |
| R5-3 | R3.8 expected views per the R3.11 class table; **activation requires R3.11 implemented, accepted and independently verified** | R3.8 |
| R5-4 | Legacy opens create, modify and delete no local key of any account | R3.9, A15 |
| R5-5 | R3.6 launcher verification DEFERRED to the agreed maintenance window: not PASS, not waived | R3.6 |
| R5-6 | M-1 resolved by R3.11 when accepted | R5 gate, R5.3a, D-A8 |
| R5-7 | DoD A10 and A13 require **genuine** legacy content; new A15 (no writes) and A16 (legacy History) | DoD |
| R5-8 | EP-3 (`P` on, `C` off) read only for every project, no persistence-enabled component on the V2 route | truth table note, States |

## Approval gates (unchanged by approval of this spec)

R0 starts only on the developer's approval of R0; copying a volume or restoring a dump needs that approval. R4 and R5 are destructive (client code) and each needs **separate explicit approval** by name; R5 is DEFERRED. R6's permanent redirect needs its own approval. Activating the rollout switch in any environment needs R3.8 and R3.10. No database table, row or volume is deleted by any unit; database resets, migrations and credential changes stay outside this feature and need their own explicit approval (AGENTS.md local configuration policy).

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
| Mobile — rev 5, proposed | Except R3.11, which edits `apps/mobile` as stated under Dependencies |

## Dependencies

- V2.03C accepted locally (E1f, 2026-12-09); U6 executed on dev (all dev projects CANVAS); 13.07a/13.07b merged (IG1, IG2).
- C2a (format 2) accepted; C3 merged to `dev`.
- PR #72 (mobile) is independent: no unit edits `apps/mobile` or changes an export it imports. PR #72 is merged (`d02cabd`): every unit that touches a shared lib runs the mobile typecheck, lint and test as a regression gate (A10).
- **(rev 5, proposed)** Except R3.11, which edits `apps/mobile/src/app.tsx` and `src/history.tsx`, adds `src/legacy.tsx`, and adds new `canvas-sync` exports only; every existing export keeps its signature.

## Units and requirements

### R0 — Inventory, backup, baseline (no code change)

| ID | Requirement |
|---|---|
| R0.1 | For **every** environment E1–E12 in audit §9: Diagram Service databases — count projects by `CanvasWriteAuthority` state and reason, projects with legacy rows and no authority row, `CanvasDocument` by `schemaVersion`, `CanvasVersion` by source; Project Service databases (incl. E8 cloud) — count projects, members and share grants by role. Read-only role, one bounded query set per database, target identity (`current_database()`, `current_user`) verified first. Output saved outside Git (`~/.archloom/v203d-r0/`, 0700/0600); summary numbers only in the report, never emails or project names. Stopped containers (E5–E7) are started only with developer approval, or the developer records them disposable instead (audit §9 rule). |
| R0.1a | E8 (cloud profile): record what `/editor/<id>` and `/ui-v2/editor/<id>` show for a cloud project with no Diagram Service (browser check, test identity). R3 must behave correctly in this profile too. |
| R0.1b | **Gate G-EXT (developer confirmation):** the developer states in writing which deployments or Clerk instances exist outside the repository (hosted app, another machine, a shared database). The spec does **not** assume none exist. Until this is recorded, E12 is UNKNOWN, R3 activation is limited to environments listed in audit §9, and R4/R5 stay blocked. Each confirmed external environment is added to §9 and goes through R0.1. |
| R0.1c | **Stopped stacks E4–E7 (D-A7):** inspected without changing them — **only through an isolated copy:** copy the volume byte-for-byte with a non-PostgreSQL helper that mounts the original read-only (`docker run --rm -v <vol>:/from:ro -v <copy>:/to alpine cp -a /from/. /to/`), record both sizes and a file-list hash, then start a **new** disposable PostgreSQL container on the copy only (loopback, unique name and port) and query it with a read-only role. **PostgreSQL is never started against an original preserved volume** (not even read-only: crash recovery would write to it), and the original container is never started. The original volume is never written, migrated or removed; the copy is removed only after the developer accepts the evidence. Classification as DISPOSABLE needs the developer's explicit confirmation; inspection alone never makes a stack disposable. Making the copy needs developer approval in R0. |
| R0.2 | Legacy-rows hash, **project scope only** (U6 lesson: personal chat rows change by design) — baseline for every later unit. |
| R0.3 | `pg_dump -Fc` of each **active** environment that a later unit touches at runtime, sha256 recorded, `pg_restore --list` succeeds. Run by the developer or under explicit approval (U6 B2 precedent). |
| R0.3a | **Historical backups (E9) are read-only inputs.** Each archive's sha256 is recorded before any use and re-checked after; restores always go to a new disposable database; the archive file, its directory and the database it came from are never modified. |
| R0.4 | Baseline: `nx run-many -t typecheck lint test build -p next-app canvas-core canvas-react canvas-sync canvas-web tutor-api diagram-service`, counts recorded. |
| R0.5 | Decision record per environment. **User-serving environments** (active, audit §9 E1, E8, any G-EXT environment, and E4–E7 until inspection shows they serve no user): CLEAR, or BLOCKED (any LEGACY/FROZEN/MAINTENANCE project, legacy rows without an authority row, unverifiable counts), or UNKNOWN. **Protected historical backups (E9), isolated rehearsal copies (E3) and isolated legacy fixtures (E2, test DBs) are PROTECTED, not blockers:** their historical LEGACY records do not block anything, they are never activated or modified, and **restore compatibility is mandatory** for them (R0.7, A13). DISPOSABLE exists only with the developer's explicit confirmation and never for E9. **Any UNKNOWN or BLOCKED user-serving environment blocks R4 and R5.** A BLOCKED environment gets the U6 runbook first, separately approved. R1–R3 are not blocked: they delete nothing and every server reader stays. |
| R0.7 | **Backup restoration test (disposable database).** Restore one pre-U6 E9 archive and one current active-environment dump into a new disposable database (`archloom_diagrams_restore_<date>`, loopback, dropped only after the developer accepts the evidence). Verify: (1) `pg_restore` exits 0; (2) counts by authority state equal the archive's recorded counts; (3) a restored LEGACY and a restored CANVAS project open for their Owner test identity on the web (legacy read-only view / Canvas V2) and on iOS (read-only legacy notice / canvas) when the services point at the disposable database; (4) a format-1 document and version load through the format-1 reader; (5) archive sha256 unchanged. Repeated after R3, R4 and R5 (A13). |
| R0.8 | **Draft survival baseline.** Create synthetic unsaved drafts before the transition: web `localStorage` v2 (format-1) and v3 keys, iOS `AsyncStorage` v2 and v3 keys (development build or Expo Go), for a CANVAS project and for a LEGACY fixture. Record key names and content hashes (never content). Unsaved drafts are assumed to exist for real users. |
| R0.6 | Sharing baseline: per CLEAR environment, the count of share grants by role and one Owner/Editor/Viewer/Outsider access check on a synthetic project, repeated after each later unit (A9). |

### R1 — Move shared pieces out of V1 files (moves only)

| ID | Requirement |
|---|---|
| R1.1 | Shell lines of `project-canvas.css` (1-10, 32-33, 37-75) and `diagram-persistence.css` `.save-feedback`/`.discard-dialog` move to a V2-owned stylesheet; selectors unchanged; no visual change (pixel compare 1440/768/390, light/dark against pre-move captures). |
| R1.2 | `exactRecord`, `isUuid` move from `diagram-mapper.ts` to one shared place already used by `canvas-sync` (`libs/canvas-sync/src/lib/contract.ts` owns the copy it needs; the app imports from the lib). No second copy left. |
| R1.3 | `historyIcon` and `version-history.css` move under `ui-v2/` (D2: `historyIcon` used by `canvas-workspace.tsx`, the gallery fixture and V1 `editor.tsx`; `version-history.css` by `canvas-history.tsx` and V1 `version-history.tsx`). |
| R1.4 | `canvas-tools.tsx` imports the `canvas-core` catalog instead of `editor/component-catalog.ts`; the existing parity spec (`canvas-catalog.spec.ts`) proves the 12 ids, labels and categories match the server authority. D1: canvas-core `COMPONENTS` carries the search `aliases` (required field); `editor/component-catalog.ts` keeps no copy of its own. |
| R1.5 | `git diff --stat` shows moves and import edits only; all R0.4 checks equal or better. |

### R2 — Replace remaining V1 consumers

| ID | Requirement |
|---|---|
| R2.1 | Gallery `workspace-fixture.tsx` renders the unified canvas (synthetic, no network) instead of `ProjectCanvas`/`VersionHistory`; gallery captures re-approved by the developer. |
| R2.2 | `editor.tsx` V2 fallback (`ProjectCanvas` while no user ID) replaced by the existing loading state; V2 never mounts React Flow (assert in `editor-v2.spec`). |
| R2.3 | Importers of `ui-v2/board-api.ts` and `ui-v2/canvas-api.ts` import `@nx-learning/canvas-sync` directly; the two shims are deleted. `board-sync.ts`/`canvas-sync.ts` (browser wiring) stay. |
| R2.4 | Zero network change: loading and idling a project issues GET only (R15 parity); Owner/Editor/Viewer/Outsider behaviour unchanged (test identities, `ai-workflow-rules.md` procedure). |

### R3 — Canvas V2 rollout switch and temporary redirect of V1 routes

Building R3 (code merged with the switch OFF) is part of this unit's approval. **Activating** the switch in any environment is a separate step with its own gate (R3.8).

| ID | Requirement |
|---|---|
| R3.1 | **D-A2 approved:** one server-side switch `ARCHLOOM_CANVAS_V2_ROLLOUT`, exact value `enabled`, any other value or absent = **OFF** (default). It is the only new flag. When ON it (a) opens the Canvas V2 routes regardless of `ARCHLOOM_UI_V2_PREVIEW` and (b) redirects the V1 routes. When OFF, behaviour is exactly today's: the existing preview gate alone decides whether V2 routes are reachable and V1 is never redirected. The switch never changes `ARCHLOOM_CANVAS_DOCUMENT`; ON with `ARCHLOOM_CANVAS_DOCUMENT` ≠ `1` is a misconfiguration: the switch is treated as OFF and the server logs one warning (no redirect into a workspace that cannot load the project's canvas). |
| R3.2 | `/editor` → `/ui-v2/editor`, `/editor/<id>` → `/ui-v2/editor/<id>`, status **307** (temporary), query preserved; unauthenticated users still go through Clerk first (middleware unchanged). |
| R3.3 | Flag off restores V1 with no data change (R18). Verified by HTTP status and browser for both flag states. |
| R3.4 | `/editor` with no project ID lands on a valid project list / empty state (R17) in both states. |
| R3.5 | Outsider following an old `/editor/<id>` link gets the existing access-denied screen (UI-09), never another project. |
| R3.6 | Verified in the local (`--local --diagram-persistence`) and cloud (`--cloud`, E8) launcher profiles; in a profile without the Diagram Service, Canvas V2 shows its existing unavailable/empty state and never falls back to React Flow. |
| R3.6 — rev 5, proposed | The local launcher run is DEFERRED to the agreed maintenance window (decision D4, 2026-12-19); it is not PASS and not waived, and this requirement stays open until that run. |
| R3.8 | **Activation gate (per target environment):** before setting the switch ON, verify in that environment, with the switch still OFF and then ON on a single instance: every project class R0 found (CANVAS, NEW, and any LEGACY/FROZEN/MAINTENANCE or restored-legacy fixture) opens for its Owner and a Viewer test identity, on web and iOS, with the expected view (Canvas V2, or the read-only legacy view/notice). Any project that cannot be opened blocks activation there. |
| R3.8 — rev 5, proposed | Expected views per the R3.11 class table: Canvas V2 for NEW/CANVAS; the read-only converted content with N1 for genuine legacy (diagram-only, board-only, combined); N2 for empty LEGACY pins; N3/N4 for FROZEN/MAINTENANCE. **Activation requires R3.11 implemented, accepted and independently verified.** |
| R3.10 | **Isolated enabled-switch test (before user traffic):** in each target environment, first run a separate isolated instance (own port, test identities only, not linked from anywhere users go) with the switch ON against the environment's services or a disposable copy of its data; run R3.8, R3.9, the truth-table rows (A14) and the role checks (A9) there. Only after that passes may the switch be turned ON for normal user traffic. |
| R3.9 | Drafts survive the switch: the R0.8 synthetic drafts are offered (or upgraded v2→v3) after the switch ON exactly as before, on web and iOS; no draft key is deleted except by the user's own Discard/Save (hash comparison). |
| R3.9 — rev 5, proposed | Opening a legacy project creates, modifies and deletes no local key of any account (R3.11 E3b). |
| R3.7 | "Sole supported canvas" check: with the flag on, no navigation path in the web app (project list, share link, invitation email link, sign-in redirect, bookmark) renders React Flow (DOM assertion: no `.react-flow` element). |

#### R3 flag-state truth table

`P` = `ARCHLOOM_UI_V2_PREVIEW=enabled`, `C` = `ARCHLOOM_CANVAS_DOCUMENT=1`, `R` = `ARCHLOOM_CANVAS_V2_ROLLOUT=enabled`. All server-only.

| P | C | R | `/editor`, `/editor/<id>` | `/ui-v2/editor[/<id>]` | Effective state |
|---|---|---|---|---|---|
| off | any | OFF | V1 (today) | 404 (today) | Today, V2 hidden |
| on | off | OFF | V1 (today) | V2 shell, legacy board path (today, flag-off U5) | Today, preview |
| on | on | OFF | V1 (today; read-only for CANVAS projects, E8) | Canvas V2 (today) | Today, preview — **R3 merged state** |
| any | on | ON | **307** → `/ui-v2/editor[/<id>]`, query kept | Canvas V2, open without P | **Rollout: Canvas V2 sole supported canvas** |
| any | off | ON | V1 (switch treated OFF) | as P/C rows above | Misconfiguration: warning logged, no redirect |

**(rev 5, proposed) Legacy content with R3.11:** in the `on/on/OFF` row and the `ON` row, LEGACY/FROZEN/MAINTENANCE-without-canvas projects open in the R3.11 read-only legacy view; in the `on/off/OFF` row (`P` on, `C` off) the V2 route is read only for every project (store-less view, or an explicit unavailable state), never `TutorWorkspace`/`SessionStore`.

Rollback from rollout: set `R` OFF and restart; state returns to the matching OFF row. Unauthenticated requests are handled by Clerk middleware before any row applies; project authorization is unchanged in every row.

### R4 — Remove React Flow (deletion; **separate explicit approval**)

Gate: R3 accepted in the browser and active (R3.8) in every reachable environment; R0.5 shows no UNKNOWN or BLOCKED environment; G-EXT recorded; R0.7 restore test PASS; the developer approves R4 by name. Removes client code only; no database object or row is deleted. Approval of this spec does **not** approve R4.

**(rev 5, proposed)** Also R3.11 accepted.

| ID | Requirement |
|---|---|
| R4.1 | Delete: `project-canvas.tsx`, React Flow lines of `project-canvas.css`, RF overrides in `workspace.css`, `toFlow`/`toSnapshot` and RF types, `use-diagram.ts`, `diagram-api.ts`, `editor/canvas-mapper.ts`, V1 branches in `editor.tsx`, P1 non-unified Design-mode branches in `canvas-web` (`UNIFIED_TOOLS` and the component tool stay). |
| R4.2 | Remove `@xyflow/react` from `package.json` + lockfile in the same PR; `npm ls @xyflow/react` empty; `git grep -n "@xyflow\|react-flow"` returns nothing outside docs. |
| R4.3 | Each deleted spec maps to a parity row (R1–R20) or an existing unified-canvas spec that covers it; the mapping table is in the report. No assertion is dropped silently. |
| R4.4 | `/editor` routes keep redirecting (R3 flag on) or show the unified workspace; the V1 page files may remain as thin redirect hosts until R6. |
| R4.5 | Bundle check: `next build` route sizes before/after recorded; no new dependency. |
| R4.6 | Rollback = revert the merge commit (code only). No data rollback exists or is needed because no data changed (prove with R0.2 hash before/after). |

### R5 — Legacy client views (conditional; **separate explicit approval**)

Status: **DEFERRED** (developer, 2026-12-17). Gate to leave DEFERRED: as R4, plus (a) the mobile legacy message (M-1) resolved by a separately approved change, (b) actual user-facing access to **restored** legacy projects verified on web and iOS (R0.7 step 3 repeated after R4), and (c) R5.1. Approval of this spec or of R4 does **not** approve R5. No database deletion.

**(rev 5, proposed)** The M-1 change in (a) is R3.11, when accepted.

| ID | Requirement |
|---|---|
| R5.1 | Allowed only if R0 shows zero LEGACY/FROZEN/MAINTENANCE projects and zero unconverted legacy projects in **every** environment (no UNKNOWN left), and the developer approves. Otherwise status **DEFERRED** with the blocking counts. |
| R5.2 | Scope (web only): `TutorWorkspace` legacy board view and `SessionStore`. `ARCHLOOM_CANVAS_DOCUMENT` removed in **both** apps together, or kept. The `'board'` kind of `BoardApi` and `route()`'s `legacy` result stay (mobile imports them). |
| R5.3 | Never removed here: everything in §"Retained for the life of this feature". |
| R5.3a | M-1: the mobile legacy copy ("Open it on the web to move it to the canvas") must stay true. Either R5 waits until no LEGACY project can exist (incl. after an E9 restore), or a separately approved mobile change rewords it to the operator migration path; this feature does not edit `apps/mobile`. |
| R5.3a — rev 5, proposed | Resolved by R3.11 when accepted (M-1 replaced by N1/N2). |
| R5.4 | A LEGACY project appearing after R5 still opens read-only via the server's legacy GET and the format-1 reader (regression test with a seeded LEGACY fixture on the disposable DB). |

### R6 — Final acceptance

Developer accepts the retirement on the integrated `dev`. A **permanent** (308) redirect and deletion of the V1 page files are separate approvals (V2.03C O5).

## Rollout and rollback (reversible by stage)

| Stage | Change | Switch | Rollback | Data touched |
|---|---|---|---|---|
| 0 (R0) | Inventory, backups, baseline | — | nothing to undo | none (read-only) |
| 1 (R1, R2) | Moves and consumer swaps, merged to `dev` | merge | revert the merge commit | none |
| 2 (R3, flag off) | Redirect code merged, default off | merge | revert | none |
| 3 (R3, switch on) | Canvas V2 becomes the sole supported canvas in one **active** environment at a time (E1 first, then each CLEAR environment), only after R3.8 and the isolated enabled-switch test R3.10 pass there | `ARCHLOOM_CANVAS_V2_ROLLOUT=enabled` + restart | unset + restart; V1 returns (R3.3, R18) | none (V1 already read-only for CANVAS projects, E8) |
| 4 (R4) | React Flow code removed | merge after separate approval | revert the merge commit and reinstall from the reverted lockfile; flag off then restores V1 | none (proved by R0.2 hash before/after) |
| 5 (R5) | Legacy web views removed | merge after separate approval | revert the merge commit | none |
| 6 (R6) | 308 permanent redirect, V1 page files removed | separate approval | revert; browsers may cache 308, so stage 6 is the only stage not fully reversible for clients — hence its own approval | none |

Each stage records: revision, flag value per environment, R0.2 hash before/after, role check (A9), and the rollback command actually rehearsed once on E1 before the next stage.

## States and edge cases

- Open V1 tab during R3 deploy: the next navigation is redirected; an unsaved V1 edit cannot exist (V1 is read only for CANVAS projects since E8).
- Browser drafts in v1 key format: upgraded or dropped by the retained `dropLegacy` path; no reader is removed (D-A4).
- Bookmark to `/editor/<deleted project>`: existing 404/access screen.
- Rollout switch ON in an environment with `ARCHLOOM_CANVAS_DOCUMENT` ≠ `1`: treated OFF, warning logged (truth table last row).
- Unsaved V1 or V2 draft present when the switch flips: retained and offered on the next open (R3.9); never silently dropped.
- **(rev 5, proposed)** Empty LEGACY pin (C4): read only with N2. LEGACY with a stored canvas document (C7): legacy rows shown, canvas ignored. Converter refusal or inconsistent reads (CX): error card, never empty or partial. Version-only failures: History "Unable to load versions.", current view kept. EP-3: read only for every project or an unavailable state (R3.11 §4, §5).

## Out of scope

**(rev 5, proposed)** Mobile changes other than R3.11 stay out of scope.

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
| A11 | Every environment classified CLEAR or developer-confirmed DISPOSABLE before R4/R5; G-EXT recorded; rollback rehearsed per stage | R0.5 record, stage log | NOT RUN |
| A12 | Unsaved web and iOS drafts (v2 and v3 keys, CANVAS and LEGACY fixtures) survive every stage and are offered to the user | R0.8/R3.9 hash comparison, browser + simulator | NOT RUN |
| A13 | Backups restore into a disposable database and restored CANVAS and LEGACY projects are reachable by users on web and iOS; archives unchanged | R0.7 before and after R3/R4 | NOT RUN |
| A14 | R3 truth table: every row verified by HTTP status and browser | R3.1 table | NOT RUN |
| A10a | **(rev 5, proposed)** A10's LEGACY fixture is **genuine** legacy content (`8ec39553…`, 3 nodes read only), plus a board-only and a combined fixture, and an empty pin with N2 | simulator | NOT RUN |
| A13a | **(rev 5, proposed)** A13's LEGACY means **genuine** legacy content; an empty pin or a NEW project is not evidence | R0.7 | NOT RUN |
| A15 | **(rev 5, proposed)** No write of any kind on a legacy class: 0 non-GET requests, DB fingerprints identical, local keys of every account byte-identical (R3.11 E3a/E3b) | network/request logs, fingerprints, key hashes | NOT RUN |
| A16 | **(rev 5, proposed)** Legacy History on web and iOS shows original version metadata; preview open, switch (V1 → V2 → current) and close keep read only (R3.11 E2/E2b) | browser + simulator | NOT RUN |

## Decisions requested

| ID | Question | Recommendation |
|---|---|---|
| D-A1 | Directory and feature ID `v2.03d-legacy-canvas-retirement` / V2.03D | **APPROVED** 2026-12-17 |
| D-A2 | O8: how Canvas V2 becomes the sole supported canvas | **APPROVED** 2026-12-17: one server-side switch, default OFF (`ARCHLOOM_CANVAS_V2_ROLLOUT`, R3.1, truth table); activation per environment behind R3.8 |
| D-A3 | Which environments exist | **RESOLVED by derivation** (2026-12-17): audit §9 lists E1–E12 with classes; external deployments are not assumed absent (G-EXT) |
| D-A4 | Keep browser-draft v1 readers indefinitely (cannot measure users' localStorage) | **APPROVED** 2026-12-17: keep browser and device draft readers; drafts are assumed to exist (R0.8, R3.9) |
| D-A5 | Keep the V2 gallery (`/ui-v2/gallery`) as the visual reference | **APPROVED** 2026-12-17: keep the V2 gallery as the visual reference |
| D-A6 | R5 in this feature, or defer until every environment is CANVAS | **DEFERRED** (developer 2026-12-17): R5 waits for M-1 and verified access to restored legacy projects |
| D-A7 | E4–E7 stopped local Docker stacks: inventory each (start read-only) or record them disposable | **APPROVED (final)** 2026-12-17: inspect only through isolated copies; PostgreSQL never started on an original volume (R0.1c, F-1); DISPOSABLE only with explicit developer confirmation |
| D-A8 | M-1 mobile legacy copy | Open: resolved by a separately approved mobile change; R5 stays deferred until then |
| D-A8 — rev 5, proposed | The M-1 change is R3.11 (N1/N2, decision D3 2026-12-19) | Proposed |
| D1–D6, OD-1–OD-5 (R3.11) | Classification, converter, copy, launcher window, UI-24, empty pins; EP-3, local keys, History copy, UI-24 corrections, synthetic fixtures | **Decided** by the developer 2026-12-19 for R3.11 (spec `03-r3-11-legacy-read-only.spec.md` §10); part of rev 5, proposed |
