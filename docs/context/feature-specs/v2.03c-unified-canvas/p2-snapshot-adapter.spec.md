# V2.03C P2: snapshot adapter (Diagram snapshot <-> canvas elements)

## Metadata

- Parent: `unified-canvas-retirement.spec.md` (APPROVED-WITH-AMENDMENTS 2026-12-08), phase P2; DoD rows R10, R15, R16.
- Depends on: P1 (`p1-canvas-node.spec.md`, LOCALLY COMPLETE, local commit `dbeb60e`, not pushed).
- Base: `feature/magic-canvas-integration` at `dbeb60e`.
- Status: **APPROVED** (developer, 2026-12-08, "Approve P2"): Q1-Q4 as recommended, including the read-only
  development-database export for Q3. Implementation authorised for this phase only. Commit, push and merge each need
  their own approval.
- Implementation: **LOCALLY COMPLETE 2026-12-08** (S1-S9 PASS; see Results). Not committed.
- Size: S (about 120 lines of code, 150 lines of tests).

## Objective

A pure, browser-side read/write adapter between the stored V1 Diagram snapshot and canvas-core elements, so that P3's
Design mode can load and save through the existing `/diagram` API with no data change. Loading a snapshot and
converting it back without an edit must give the **same `snapshotKey`** the V1 editor computes, so no autosave fires
(R15). Anything the adapter cannot represent exactly is refused as a whole, never dropped or repaired (R16).

## Scope boundary

- In: one new module `apps/next-app/src/app/editor/canvas-mapper.ts` and its spec. It reuses `diagram-mapper.ts`
  (`parseSnapshot`, `isSavable`, `snapshotKey`, `Snapshot`) and canvas-core P1 (`placeNode`-style geometry,
  `connection`, `graphErrors`).
- Out: any page, route, flag, `use-diagram` change or network call (P3); `apps/diagram-service` (R13); stored data;
  React Flow (`diagram-mapper.ts` `toFlow`/`toSnapshot` stay as they are for V1).

## Design

```ts
type Loaded = { ok: true; els: El[] } | { ok: false; reason: "invalid-snapshot" };
fromSnapshot(value: unknown, look: { node: Style; edge: Style }): Loaded

type Saved = { ok: true; snapshot: Snapshot } | { ok: false; errors: GraphError[] };
toSnapshotFromCanvas(els: readonly El[]): Saved
```

- **Load** (`fromSnapshot`): `parseSnapshot(value)` first. `null` (unknown component, extra or missing field, bad UUID,
  wrong handle, self-loop, duplicate pair, dangling edge, out-of-limit data) -> `{ ok: false }` and **no elements**:
  P3 shows the error and keeps the document read-only (R16). Otherwise every node becomes a `node` element with the
  same id, `component = componentId`, `x, y = position` (top-left, 1:1) and the fixed 112x72 size; every edge becomes an
  arrow with the same id, `start = source`, `end = target`, drawn port to port (`connection`).
- **Order** (needed for R10/R15, because `snapshotKey` is `JSON.stringify` and so order-sensitive): elements are all
  nodes in snapshot order, then all edges in snapshot order (Q2). Saving keeps the relative order of nodes among nodes and edges among edges, so a no-op round trip is
  byte-identical, and a new node or edge is appended at the end, as in V1.
- **Save** (`toSnapshotFromCanvas`): `graphErrors(els)` must be `[]` (unsupported elements, dangling arrows, limits,
  ids, components). Then nodes -> `{ id, componentId: component, position: { x: x + 0, y: y + 0 } }`, arrows ->
  `{ id, source: start, target: end, sourceHandle: 'out', targetHandle: 'in' }`. The result is passed through
  `parseSnapshot` once more as a guard, so the adapter can never hand P3 a snapshot the V1 client would refuse. The
  1 MiB request limit stays where it is today: `use-diagram` calls `isSavable` on the full request (P3).
- Arrow geometry, camera, selection and styles are not stored (they are not in snapshot v1); they are rebuilt on load.
- No ids are made here: every id comes from the snapshot or from the canvas (P1 `design.id`).

## Files

| File | Change |
|---|---|
| `apps/next-app/src/app/editor/canvas-mapper.ts` (new) | `fromSnapshot`, `toSnapshotFromCanvas` |
| `apps/next-app/specs/canvas-mapper.spec.ts` (new) | round trip, order, -0, every refusal, service parity, no-op key |
| `p2-snapshot-adapter.spec.md`, `progress-tracker.md` | results |

## Functional DoD

| ID | Requirement | Method |
|---|---|---|
| S1 | `fromSnapshot` maps ids, components, positions and directed edges 1:1; arrows sit on the `out`/`in` ports | Unit |
| S2 | R10: for every fixture (empty, one node, reverse pair + cycle, 500 nodes / 2000 edges, limit coordinates, -0, mixed order), `toSnapshotFromCanvas(fromSnapshot(s))` equals `parseSnapshot(s)` and `snapshotKey` is identical | Unit |
| S3 | R10 live: every current `Diagram.snapshot` and every `DiagramVersion.snapshot` in the local development database round-trips to the same `snapshotKey` (Q3) | Read-only export + script; counts recorded |
| S4 | R16: every snapshot `parseSnapshot` refuses is refused by `fromSnapshot` with no elements (same crafted cases as `diagram-mapper.spec.ts`, plus extra fields and wrong handles) | Unit |
| S5 | R16: `toSnapshotFromCanvas` refuses unsupported elements, dangling arrows, self-loops, duplicates, bad ids, unknown components, out-of-range positions, with the `graphErrors` codes; never returns a partial snapshot | Unit |
| S6 | Service parity: whatever `toSnapshotFromCanvas` returns is accepted by the Diagram Service's `validateSaveRequest` | Unit (same relative import as `diagram-mapper.spec.ts`) |
| S7 | R15 (unit level): moving a node changes the key; a no-op (load, select, pan, zoom) does not; adding then deleting a node returns to the original key | Unit |
| S8 | R13: no change under `apps/diagram-service`, no route, page or data change | `git diff --stat` |
| S9 | next-app lint, typecheck, test; `nx build next-app` | CLI |

## Decisions (please approve or change)

| ID | Question | Recommendation |
|---|---|---|
| Q1 | Where the adapter lives | `apps/next-app/src/app/editor/canvas-mapper.ts`, next to `diagram-mapper.ts` (parent spec P2), reusing its parser and limits. Not in canvas-core: the snapshot contract belongs to next-app and the service, and mobile is out of scope (O7) |
| Q2 | Element order on load | Nodes, then edges, each in snapshot order (arrows drawn over nodes; port-to-port arrows never cross their own nodes' boxes). This is what makes a no-op round trip byte-identical |
| Q3 | Live export for R10 | A read-only `SELECT` of `Diagram` and `DiagramVersion` snapshots from the local development database `archloom_diagrams` into the scratchpad, a round-trip script run there, and only the counts recorded in this spec. No dev data is committed; committed fixtures stay synthetic |
| Q4 | Failure shape | Load: one reason, no partial elements (the V1 client also rejects the whole graph). Save: the `graphErrors` list, so P3 can point at the element |

## Out of scope

Design mode, the `ARCHLOOM_UNIFIED_DESIGN` flag, `use-diagram` wiring, version history UI, browser checks (P3);
parity matrix (P4); retirement (P5); snapshot v2; any migration.

## Results (2026-12-08)

| ID | Evidence | Status |
|---|---|---|
| S1 | `canvas-mapper.spec.ts` S1: element order and ids, `aws-lambda` at (-12.5, 999999.25), 112x72, arrow on `out`/`in` ports, edge style used | PASS |
| S2 | S2: 7 fixtures (empty, one node, reverse pair with unsorted ids, cycle, limit coordinates, -0, 500/2000) give `parseSnapshot(s)` and the same `snapshotKey`; -0 saved as 0. Mutation check: reversing node order on load fails 4 of 6 tests | PASS |
| S3 | Local dev `archloom_diagrams`, session `default_transaction_read_only = on` (confirmed `on`): 1 current `Diagram` + 1 `DiagramVersion`, both schema 1, 6 nodes and 1 edge in all; 2/2 round-trip to the same `snapshotKey` (esbuild bundle of the real modules, scratch only). Export deleted afterwards; nothing committed. Coverage is small because the dev database holds one diagram; the synthetic fixtures (S2) carry the edge cases | PASS |
| S4 | S4: 20 refused inputs (junk, extra top-level/node/position/edge fields, 501 nodes, 2001 edges, out-of-range, NaN, unknown component, duplicate node, uppercase UUID, missing endpoint, self edge, duplicate connection, wrong handle) give `{ ok: false }` and no elements | PASS |
| S5 | S5: unsupported, dangling, self-loop, duplicate-connection, not-uuid, unknown-component, out-of-range each refused with that code | PASS |
| S6 | S6: every fixture's saved snapshot passes the Diagram Service `validateSaveRequest` unchanged | PASS |
| S7 | S7: style-only changes keep the key; a move changes it; new node and edge append at the end; original elements give the original key | PASS |
| S8 | `git diff dbeb60e -- apps/diagram-service` empty; no page, route or data change | PASS |
| S9 | next-app lint 0 errors (no new warnings), tests 22 suites 376/376, `nx build next-app` pass | PASS |

Environment note: Docker Desktop was not running; it was started, the `nx-learning` Postgres container was started
for S3 and stopped again afterwards.

