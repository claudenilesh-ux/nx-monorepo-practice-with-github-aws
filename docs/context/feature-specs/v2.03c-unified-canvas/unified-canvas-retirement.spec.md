# V2.03C — Unified Magic Canvas and React Flow retirement (spec)

## Specification metadata

- Feature ID: **V2.03C** (was proposed as V2.04; renumbered 2026-12-08, see "Numbering")
- Directory: `docs/context/feature-specs/v2.03c-unified-canvas/`
- Base: `feature/magic-canvas-integration` at `4c9901f` (`origin/dev` `a9ca9b8`, unchanged at fetch 2026-12-08)
- Status: **APPROVED-WITH-AMENDMENTS** (developer, 2026-12-08, in session): architecture and O1-O7 as recommended,
  with the amendments below. **Implementation is not approved.** Each phase needs its own approval and acceptance.
  React Flow deletion, permanent redirects, dependency removal, commits, pushes and merges each need separate approval.
- Approval record: amended spec approved by the developer 2026-12-08 ("Approve as amended"). Same day: Outsider test account authorised for U03-D4 and unit 06 non-member checks; D11 / spec 05b deferred (needs migrations).
- Depends on: P0 (V2.03 web milestone accepted, all mandatory V2.03 acceptance requirements closed)
- **Amended 2026-12-08 by `unified-canvas-document.spec.md` (direction approved):** one canonical canvas document per
  project replaces the two-document (Diagram + Board) design. Superseded here and marked inline: O2, "Key finding: no
  data migration", the P3 row, O4, A6, A15 (new DB migrations), R13, R14 and "Diagram Service dependencies". A5 is
  amended (legacy persistence is transitional). Still binding: P0, P4, P5 approval rules, DD1, IG1-IG3, R1-R12 and
  R15-R20 (re-pointed to the canvas document where they name `/diagram`), security, accessibility, visual parity.

## Objective

One editor, one rendering engine, one workspace. The Magic Canvas becomes the only editor. Architecture design
(catalog components, directed connections, version history) moves onto the Magic Canvas with verified parity;
then React Flow is retired. Diagram and Board stay independent persistent documents. Auth, projects, sharing,
roles, Diagram Service, tutor-service, Postgres, Redis, Kafka and every stored row stay as they are.
Immediate priority remains completing the existing migration without scope expansion.

## Approved amendments (developer, 2026-12-08)

| ID | Amendment | Where it lands |
|---|---|---|
| A1 | Complete P0 and all outstanding mandatory V2.03 acceptance requirements before implementation | Gate before P1 |
| A2 | Formally amend DD1 to the single-editor decision | Done: `v2.03-magic-canvas/overview.md` DD1 amended 2026-12-08 |
| A3 | Reconcile numbering with the streaming/AI roadmap | Done: V2.03C (see "Numbering") |
| A4 | Complete source inventory verification against the current branch revision | Done at `4c9901f` (see "Inventory") |
| A5 | Preserve all Diagram Service APIs, stored snapshots, version history, Board documents, permissions and deletion | R8, R9, R10, R11, R13. **Amended 2026-12-08**: legacy data preserved as transitional read-only sources until P5, not permanent parallel persistence |
| A6 | Mode switching cannot lose pending saves, apply stale responses or corrupt the other document | R14. **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation"): no modes |
| A7 | Canonical snapshot equivalence; no autosave after a no-op conversion | R10, R15 |
| A8 | Reject unsupported or invalid graph elements; never drop data silently | R16 |
| A9 | Verify the actual shared usage of `editor.tsx` before proposing removal | Inventory: `editor.tsx` is shared by V1 and V2 and is **not** deleted |
| A10 | Valid landing experience for `/editor` without a project ID | R17 |
| A11 | Route switching reversible until final retirement acceptance | O5 amended, R18 |
| A12 | Preserve platform-independent canvas-core | R19 |
| A13 | Preserve Lucide attribution and existing dependency boundaries | R20 |
| A14 | 13.07a and 13.07b recorded as required integration gates before final rollout | Gates IG1, IG2 |
| A15 | No Redis caching, new DB migrations, snapshot v2 or real-time collaboration in this milestone | Out of scope; P6 moved out of this milestone. **Amended 2026-12-08**: controlled additive DB migrations approved for the canvas document; Redis, snapshot v2 and real-time collaboration stay out |
| A16 | Once P0 is accepted, prepare the detailed P1 implementation spec for approval | After P0 |

## Numbering (A3)

The V2 roadmap (`docs/context/ui-design-v2/V02-R02-visual-amendments-review.md`, `R03-review-status.md`,
`R03-FINAL-APPROVAL-RECORD.md`) already reserves: V2.03B native POC, **V2.04 streaming**, V2.05 Render Studio,
V2.06 real AI, V2.06A (proposed) persistent whiteboard, V2.07 export/monetization. V2.04 collides.
This work completes the V2.03 Magic Canvas migration (same branch, same canvas, same documents), so it takes
the next free V2.03 letter: **V2.03C**. V2.03B (native) is unaffected and independent. No existing tracker ID changes.

## Key finding: no data migration is needed for parity — **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation")

The stored architecture graph is small and strict (`apps/diagram-service/src/snapshot.ts`):

```
Snapshot = { nodes: [{ id: uuid, componentId: <12 catalog ids>, position: {x, y} }],
             edges: [{ id: uuid, source, target, sourceHandle: 'out', targetHandle: 'in' }] }
limits: 500 nodes, 2000 edges, |coord| <= 1e6, no self-loop, no duplicate directed pair
```

Nothing in it is React Flow specific. React Flow types appear only in the browser (`diagram-mapper.ts`
`toFlow`/`toSnapshot`, `use-diagram.ts` `Edge` type). The "migration adapter" is a **read/write adapter in the
browser**, not a data conversion:

```
Diagram snapshot (unchanged, Diagram Service)  <->  canvas-core elements (node + tied arrow)
```

- `Diagram`, `DiagramVersion`, `DiagramSaveOperation`, tombstone and quarantine tables, all routes
  (`GET/PUT /diagram`, versions, restore) and every saved version keep working with **no schema change**.
- Old and new editors run side by side on the same data during parity. Rollback = flag off. Nothing to undo in the DB.
- `Board` / `BoardSaveOperation` (lessons, learner edits, private chat) stay a separate document and table.

## Inventory (A4, verified against `4c9901f`, 2026-12-08)

| Area | Where | Lines | Fate |
|---|---|---|---|
| React Flow canvas | `apps/next-app/src/app/editor/project-canvas.tsx` + `project-canvas.css` | 229 + 75 | Replace (P3), delete only with P5 approval |
| Diagram hook (autosave 1500 ms, conflict, revision) | `editor/use-diagram.ts` (type-only `Edge` import) | 426 | **Reuse**; only its React Flow types go |
| Mapper | `editor/diagram-mapper.ts` (type-only `Node`, `Edge`) | 83 | **Reuse** `parseSnapshot`, limits, `isSavable`; drop `toFlow`/`toSnapshot` in P5 |
| Catalog (12 ids, 5 categories) | `editor/component-catalog.ts`, mirror in `diagram-service/src/snapshot.ts` | 88 | **Reuse** as is (authority unchanged) |
| Library panel | `libs/shared-sections` `sic-component-library` (Lit) | — | **Reuse** (drag source) |
| Icons | `libs/shared-ui` `uic-icon` (lucide) | — | **Reuse** icon data; canvas painter (O3) |
| Shared editor shell | `editor/editor.tsx` | 894 | **Keep.** Used by both routes (see below). P5 removes only its React Flow branches |
| Route glue | `editor/editor-route.tsx`; `editor/layout.tsx` (V1); `ui-v2/editor/layout.tsx` (V2, `ui="v2"`) | 8 + small | Keep |
| `/editor` landing | `editor/page.tsx` (returns `null`); landing UI rendered by `editor.tsx` when no project ID (empty state "Your architecture workspace" + Create Project) | 1 | Keep a valid landing (R17) |
| Share dialog, version history, access | `editor/share-dialog.tsx`, `version-history.tsx`, `use-project-access.ts` | — | **Reuse** in V2 |
| V2 gallery fixture using React Flow | `ui-v2/gallery/workspace/workspace-fixture.tsx` (imports `ProjectCanvas`) | — | Switch to Magic Canvas (P3) |
| React Flow CSS overrides in V2 | `ui-v2/workspace.css` lines 60, 61, 143 (`.react-flow__attribution`, `.react-flow__panel.bottom`) | 3 rules | Delete with React Flow (P5) |
| Specs importing `@xyflow/react` | `project-canvas.spec`, `editor-history.spec`, `editor-persistence.spec` | 244 + 153 + 595 = 992 | Rewrite against the new canvas (P4) |
| Specs importing `editor.tsx` / mocking `project-canvas` | `editor`, `editor-history`, `editor-persistence`, `editor-loading`, `editor-v2` specs; `ui-v2.spec` mocks `editor-route` | — | Update mocks in P4/P5 |
| Dependency | root `package.json` `@xyflow/react ^13.0.3` | — | Remove only with P5 approval |
| canvas-core elements | `libs/canvas-core/src/lib/elements.ts` | 343 | **Reuse**: arrows have `start`/`end` (tied ends follow shapes), `group`, hit testing, flow dots |
| canvas-web Whiteboard | `libs/canvas-web/src/lib/Whiteboard.tsx`, `Tools.tsx` | 335 + 122 | **Reuse**; add a node tool |
| Board validator | `diagram-service/src/board.ts` | — | Unchanged |

`@xyflow/react` imports (corrected): **3 source files** (`project-canvas.tsx` incl. `@xyflow/react/dist/style.css`,
`diagram-mapper.ts` type-only, `use-diagram.ts` type-only) and **3 spec files**, all in `apps/next-app`.
No lib, service or mobile code imports it. (The earlier draft said 5 source files.)

`editor.tsx` shared usage (A9): `editor-route.tsx` renders it for **both** `/editor/*` (V1) and `/ui-v2/editor/*`
(V2, `ui="v2"`). In V2 it hosts the projects sidebar, Share, the tutor panel and `TutorWorkspace` (Magic Canvas);
in V1 it hosts `ProjectCanvas` with diagram persistence (`persistence = ui ? null : diagramOrigin()`); in V2 it
falls back to a non-persisting `ProjectCanvas` only when no user ID is available yet. Therefore `editor.tsx` is
**not** a deletion candidate; P5 deletes only the React Flow branches and the V1/V2 persistence split.
`apps/angular-app/src/app/editor/editor` is an unrelated Angular component.

`/ui-v2/*` routes are gated by `ui-v2/preview-gate.ts` (`ARCHLOOM_UI_V2_PREVIEW=enabled`, else 404). Any `/editor`
redirect to V2 requires that gate to be open or lifted first (O8).

## Concept mapping

| React Flow / V1 | Magic Canvas |
|---|---|
| node id (uuid) | element id (same uuid) |
| `position` | element `x`, `y` (top-left, same coordinate space) |
| `componentId` | new element field `component` (catalog id) on new type `node` |
| handles `in` (top) / `out` (bottom) | fixed ports on `node`: arrow `start` = source (`out`), `end` = target (`in`) |
| edge | `arrow` with `start` and `end` both tied to `node` elements |
| edge id | arrow element id (same uuid) |
| viewport | canvas camera (not stored today; stays unstored) |
| `valid()` connect rules | pure `graphErrors(elements)` in canvas-core (same rules as `validateSnapshot`) |
| node size | fixed (as in V1); O1 |

## Phases

Each phase gets its own approval and independent acceptance. Sizes: S < 300 lines, M 300-800, L > 800 (code + tests).

| Phase | Scope | Changes data? | Size | Gate |
|---|---|---|---|---|
| P0 | Close V2.03: U03-D4 (Outsider authorised 2026-12-08), D11 (deferred 2026-12-08, limitation recorded), unit 06 web acceptance, A6 Gemini bad-key, 05 matrix D7-D11, G3/G4 | No | — | V2.03 accepted (A1) |
| P1 | canvas-core: `node` element type (`component`, fixed size, ports), connection rules, `graphErrors()`, renderer draws catalog icon + label; canvas-web node tool + library drop. Platform-free | No | M | Unit tests; renders in gallery; R19, R20 |
| P2 | Adapter `fromSnapshot(snapshot) -> El[] or errors`, `toSnapshot(El[]) -> Snapshot or errors` next to `diagram-mapper.ts` | No | S | R10, R15, R16 unit tests incl. live dev snapshot export |
| P3 | V2 workspace **Design** mode behind flag `ARCHLOOM_UNIFIED_DESIGN`: loads and saves through the existing `/diagram` API with `use-diagram` (autosave, conflict, revision), version history and restore, viewer read-only. Board (Learn) unchanged | No (same API) | M | Browser DoD; R14 | **← **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation"); replaced by phases U0-U6.** **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation")
| P4 | Parity acceptance: V1 matrix run on Design mode; V1 `/editor` stays live; specs rewritten against the new canvas | No | M | Every parity row PASS |
| P5 | Retirement (**separate approval**, each item separately: route switch, React Flow deletion, dependency removal). `/editor` and `/editor/[id]` switch to V2 via a **temporary, flag-controlled** redirect (reversible, R18); delete `project-canvas.*`, React Flow branches of `editor.tsx`, React Flow CSS, `@xyflow/react`; keep `Diagram*` tables and routes | No | ~−400 source lines; 992 spec lines rewritten in P4 | Build, tests, regression of Features 08-13 on V2; IG1, IG2 |
| Final | Retirement acceptance; only then a **permanent** redirect, with its own approval | No | S | Developer acceptance |

Out of this milestone (A15): snapshot `schemaVersion 2` (labels, sizes, more components, DB CHECK migration),
Simulate, Present, AI graph reading, mobile Design mode. Each gets its own spec and approval later.

**SUPERSEDED 2026-12-08 (one document):** Unified workspace (Design / Learn) is one route and one canvas with two documents: the architecture graph
(Diagram) and the lesson board (Board). Each saves and conflicts on its own revision. Modes switch what is
editable and which tools show; they never copy data between documents.

## Required integration gates before final rollout (A14)

| ID | Gate | Spec | State 2026-12-08 |
|---|---|---|---|
| IG1 | **13.07a** authorization-client stalled-body deadline fix (spec targets `apps/diagram-service/src/access-client.ts`; the reliability track reports moving the client to `libs/service-auth/src/access-client.ts`) accepted and merged | `13-diagram-persistence/07a-authorization-client-deadline-reliability.spec.md` (APPROVED spec) | Implementation not merged; `origin/fix/diagram-access-deadline` has no commits beyond `origin/dev` |
| IG2 | **13.07b** reconciliation (project-existence) client stalled-response deadline fix accepted and merged (requires 13.07a first) | `13-diagram-persistence/07b-reconciliation-client-deadline-reliability.spec.md` (APPROVED spec) | Not started |
| IG3 | Whichever track merges second ports the other's changes: access client location, `reconciliation.ts` (V2.03 added Board rows to the project-list query), `deletion-store.ts` (Board + receipts in the same transaction) | Coordination with reliability track | Agreed; merge order open with session `-84` |

## Parity and safety DoD (P2-P5)

| ID | Requirement | Method |
|---|---|---|
| R1 | Add each of the 12 components by drag from library and by keyboard | Browser |
| R2 | Move node; its connections follow | Browser |
| R3 | Connect out to in; self-loop and duplicate directed pair rejected with a message | Browser + unit |
| R4 | Delete node removes its connections; delete connection | Browser |
| R5 | Keyboard: arrow keys pan, Delete/Backspace removes selection, connect without a mouse (V1 connect panel), named controls | Browser |
| R6 | Autosave 1500 ms, revision conflict UI, 409 handling identical to V1 | Two browsers |
| R7 | Limits 500/2000 and 1 MiB body enforced client-side; invalid graph stays a visible draft (not saved) | Unit + browser |
| R8 | Version create/list/restore works on old and new versions | Browser + API |
| R9 | Owner/Editor edit; Viewer read-only (PUT 403 server side); removed member loses access | Real Clerk test accounts |
| R10 | Canonical equivalence: `toSnapshot(fromSnapshot(s))` equals `canonical(s)` for every fixture and a live dev export; a diagram saved by V1 opens unchanged in Design mode and vice versa (same snapshot after a no-op) | Unit + API diff |
| R11 | Project delete still clears Diagram and Board (worker), GET/PUT 404 | DB + API |
| R12 | 1440/1000/390, light/dark, no overflow | Browser |
| R13 | No Diagram Service API, route, table or stored row changes; existing versions readable and restorable | API + `git diff` on `apps/diagram-service` (empty) | **← **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation")**
| R14 | Mode switch (Design <-> Learn) and project switch: pending saves of either document are flushed or the switch waits; responses are bound to document, project and epoch so stale responses are ignored; a Diagram write never touches Board state and vice versa | Unit + two browsers with throttled network | **← **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation")**
| R15 | Loading and idling (or a no-op convert) issues **zero** `PUT /diagram`; dirty only after a real edit | Browser network log |
| R16 | Unknown `componentId`, unknown element/field, dangling or wrong-handle edge, out-of-limit data: rejected with a visible error, document read-only, nothing saved; never silently dropped | Unit + browser |
| R17 | `/editor` (no project ID) and `/ui-v2/editor` show a valid landing (project list / empty state with Create Project) in every phase | Browser |
| R18 | Route switch is flag-controlled and temporary (non-permanent redirect) until final acceptance; flag off restores V1 with no data change | Browser + HTTP status |
| R19 | canvas-core stays platform-free: no DOM, React, Next or browser-only imports; existing canvas-core tests pass | Lint/grep check + unit |
| R20 | Lucide attribution kept for icon path data; Nx module boundaries unchanged; no new dependency | Lint + file check |

## Diagram Service dependencies

- P1-P5: **none**. Reuses existing routes and tables unchanged (R13). **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation"): U3 adds canvas tables, routes and write authority
- Integration gates IG1-IG3 above.

## Open decisions

| ID | Question | Decision / recommendation |
|---|---|---|
| O1 | Node size and label | Approved: fixed size, catalog label (V1 parity). Custom labels/sizes wait for snapshot v2 (later milestone) |
| O2 | One document or two | Approved: two (Diagram + Board). No data copy, no migration, separate revisions. **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation"): **one** |
| O3 | Icons on canvas | Approved: convert the 12 catalog lucide icons to `path` data at build time in canvas-core (no new dependency, attribution kept) |
| O4 | Where Design mode lives | Approved: inside `/ui-v2/editor/[projectId]` as a mode tab, behind `ARCHLOOM_UNIFIED_DESIGN` until P5. **SUPERSEDED 2026-12-08** by `unified-canvas-document.spec.md` (one canonical canvas document; see its "Reconciliation"): no mode tab; one canvas in the V2 workspace |
| O5 | V1 URLs after retirement | **Amended:** temporary, flag-controlled redirect until final retirement acceptance; a permanent redirect needs separate approval |
| O6 | Feature number | **Amended:** V2.03C (V2.04 is reserved for streaming) |
| O7 | Mobile | Approved: out of scope; canvas-core changes stay platform-free so mobile can follow |
| O8 | V2 preview gate | **Open:** `/ui-v2/*` 404s unless `ARCHLOOM_UI_V2_PREVIEW=enabled`. Before P5 route switch, decide whether to lift the gate or tie the redirect flag to it. Recommendation: redirect only when both flags are on |

## Out of scope (this milestone)

Real-time collaboration, Redis snapshot caching, ~~new DB migrations~~ (amended 2026-12-08: additive canvas migrations approved), snapshot v2, removing or altering any existing table,
Board version history, AI-generated architecture, video export changes.
