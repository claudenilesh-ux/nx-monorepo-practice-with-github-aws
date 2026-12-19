# Feature V2.03D — Safe legacy canvas retirement (overview)

## Specification metadata

- Feature ID: **V2.03D** (next free V2.03 letter; V2.04–V2.07 are reserved by the V2 roadmap, see V2.03C "Numbering")
- Numbered feature directory: `v2.03d-legacy-canvas-retirement` — **folder naming approved** by the developer 2026-12-17 (D-A1)
- Execution sequence: `01-dependency-audit.md` (evidence), `02-safe-retirement.spec.md` (units R0–R6, rollout and rollback)
- Integration branch / base: `dev` at `d02cabd80830a41fdb5c5f2d59cf520e184ff869` (PR #72 mobile and PR #73 adaptive chat merged; independently verified by the developer). First draft was written at `e1cfa92`; the audit was repeated at `d02cabd` (`01-dependency-audit.md` §0)
- Spec branch: `docs/v2.03d-legacy-canvas-retirement-spec` → PR to `dev` (documentation only). Implementation later: one `feature/v2.03d-rN-…` branch per unit
- Status: **APPROVED** (revision 4, 2026-12-17): specification approved by the developer after independent review; review amendments and final corrections applied (`02-safe-retirement.spec.md` §"Review amendments", §"Final corrections"). Execution units R0–R6 each still need their own approval; R4 and R5 separate explicit approval; R5 DEFERRED.
- Risk class: **STRICT** (deletion, persistence compatibility, routes; `engineering-standards.md` §24)
- Supersedes nothing. It is the execution spec for **V2.03C phase P5 and Final** (`v2.03c-unified-canvas/unified-canvas-retirement.spec.md`) and inherits its approval rules: each retirement item is approved separately; no table is dropped; a permanent redirect needs its own approval. It carries forward the P5 inventory from `u6-p4-p5-execution-plan.md` §4.2 and §6.4 and E11 from `u6-p4-consolidated-approval.md`, re-verified against `d02cabd`.

## Objective

Make **Canvas V2** (the unified Magic Canvas engine: `canvas-core`, `canvas-react`, `canvas-sync`, `canvas-web`, `tutor-api`, format-2 `CanvasDocument`) the **sole supported user-facing canvas** on web and mobile. Retire the React Flow (V1) editor and the client code that only exists to bridge the two — reversibly, in stages — without losing any stored project, saved document, version, draft, chat or sharing grant, and without removing anything old data still needs.

## Developer conditions (2026-12-17) and where each is met

| Condition | Where |
|---|---|
| Canvas V2 is the sole supported user-facing canvas | R3 (one rollout switch, truth table, per-environment activation gate R3.8), R6 |
| Preserve all user projects, saved documents, sharing permissions, migration capabilities and document compatibility | "What this feature keeps" below; R0.2 hash and A2/A9 DoD rows |
| Retain format-1 readers, migration utilities and required API routes | `02-safe-retirement.spec.md` §"Retained for the life of this feature" |
| Identify all environments from repository documentation and infrastructure configuration | `01-dependency-audit.md` §9 (derived: 12 environments and data stores) |
| Unknown environments or unverified legacy data block destructive retirement | R0.5, R4 and R5 gates; §9 UNKNOWN rows |
| Reversible rollout and rollback | `02-safe-retirement.spec.md` §"Rollout and rollback" |
| R4 and R5 need separate explicit approval | R4/R5 gates; nothing in this spec authorizes them |
| No database tables or user data deleted | Out of scope, R4.6, R5.3, DoD A2 |

## What this feature keeps (non-negotiable)

- Every stored row: `CanvasDocument`, `CanvasVersion`, `CanvasWriteAuthority`, `Diagram`, `DiagramVersion`, `DiagramSaveOperation`, `Board`, `BoardSaveOperation`, tombstone and quarantine tables, and every Project Service table (projects, members, share grants). **No table is dropped, no row is deleted, no migration is written.**
- Format-1 reader and format-1 → format-2 upgrade (`canvas-core/document.ts`), legacy replay (`migrate.ts`), `canvas-migration.ts` + `canvas-migrate` CLI, `activation.ts`, the `/diagram` (incl. versions/restore) and project-scope `/board` routes, `/board/chat`, `/canvas` and canvas-version routes.
- Browser and device draft readers (`DRAFT_PREFIX` v2, `DRAFT_PREFIX_V3`, `dropLegacy`, `DeviceCache`) — **mobile imports them** since PR #72 merged.
- `BoardApi` (both `'board'` and `'chat'` kinds), `route()` and its `legacy` result — mobile imports them and shows LEGACY projects read-only.
- `DocumentSync`, `CanvasSession`, `CanvasStore`, project/access/share code, `PROJECT_TABLES`, the 12-component catalog authority in `diagram-service/src/snapshot.ts`.
- `apps/mobile`: no unit edits it. Mobile typecheck, lint and test are a regression gate for every unit that touches a shared lib.

## Units

| Unit | Scope | Deletes code? | Gate |
|---|---|---|---|
| R0 | All-environment inventory (every environment in audit §9), backups, baseline tests | No | Approval of this spec |
| R1 | Move shared helpers out of V1 files (CSS shell lines, `exactRecord`/`isUuid`, `version-history.css`, catalog duplicate) | No (moves only) | R0 complete for the environments it touches |
| R2 | Replace V1 consumers: gallery fixture, `ui-v2/*` re-export shims → direct `@nx-learning/canvas-sync`, V2 fallback `ProjectCanvas` branch in `editor.tsx` | Shims only, after imports move | R1 |
| R3 | One server-side rollout switch `ARCHLOOM_CANVAS_V2_ROLLOUT`, default OFF (D-A2, truth table): when ON, Canvas V2 routes open and `/editor[/<id>]` → **temporary 307**. Built with the switch OFF; activated per environment only after verified legacy project access there (R3.8) and an isolated enabled-switch test (R3.10) | No | R2; activation: R3.8 |
| R3.11 | **(Spec rev 2 corrected APPROVED 2026-12-19; implementation authorized, in progress; parent rev 5 still marked proposed)** Read-only legacy content on web and iOS: format-1 Diagram and project Board converted in memory with `migrateProject`, no write of any kind, legacy History with preview, UI-24 V01 (`03-r3-11-legacy-read-only.spec.md`) | No | R3 merged; spec, UI-24 and the unit approved 2026-12-19; R3.8 activation waits for R3.11 acceptance |
| R4 | React Flow removal: `project-canvas.*`, V1 branches of `editor.tsx`, `use-diagram.ts`, `diagram-api.ts` (client), flow mappers, RF CSS, RF specs (rewritten), `@xyflow/react` | **Yes (client code only)** | R3 accepted in the browser in every reachable environment, no UNKNOWN environment left, **separate explicit approval** |
| R5 | Legacy *client* views that only serve LEGACY/FROZEN projects on the web (`TutorWorkspace` legacy board view, `SessionStore`) | **Yes (client code only)** | **DEFERRED** (developer 2026-12-17) until the mobile legacy message is resolved and user-facing access to restored legacy projects is verified; then R0 proof for every environment and **separate explicit approval** |
| R6 | Final retirement acceptance; permanent (308) redirect only with its own approval | No | Developer acceptance |

## Proposed progress tracker entry

Added to `progress-tracker.md` §2 in this documentation PR:

| ID | Feature | Status | Remaining work / result |
|---|---|---|---|
| V2.03D | Safe legacy canvas retirement (V2.03C P5 + Final) | PLANNED — spec DRAFT 2026-12-17 (direction conditionally approved) | Spec `feature-specs/v2.03d-legacy-canvas-retirement/`; audit at `d02cabd`; 12 environments and data stores derived, 6 UNKNOWN (block R4/R5); R0–R6 each need approval, R4 and R5 separate explicit approval; STRICT |

## Open decisions

See `02-safe-retirement.spec.md` §"Decisions": D-A1, D-A2, D-A4, D-A5 approved; D-A3 resolved by derivation; D-A6 R5 deferred; D-A7 final (isolated copies only, disposable only by developer confirmation); D-A8 open. Gate G-EXT (external deployments) awaits the developer's written confirmation.
