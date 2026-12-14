# V2.03C P1: architecture nodes on the Magic Canvas (canvas-core + canvas-web)

## Metadata

- Parent: `unified-canvas-retirement.spec.md` (APPROVED-WITH-AMENDMENTS 2026-12-08), phase P1; amendment A16.
- Gate A1 met: V2.03 milestone A (web) accepted 2026-12-08 (unit 06, V7 signed off).
- Base: `feature/magic-canvas-integration` at `ec4a343` (PR #56 into `dev`, open).
- Status: **APPROVED** (developer, 2026-12-08, "Approve P1"): Q1-Q5 as recommended. Implementation authorised for this
  phase only. Commit, push and merge each need their own approval. 13.07a/13.07b implementation not authorised by this.
- Implementation: **LOCALLY COMPLETE 2026-12-08** (N1-N15, NV1 PASS; see Results). Not committed.
- Size: M (about 450-650 lines of code and tests).

## Objective

The Magic Canvas engine can hold, draw, edit and check the V1 architecture graph: catalog component nodes with fixed size
and two ports, and directed connections between them. The rules are the same as the Diagram Service's
`validateSnapshot`. This phase adds the capability only. No page shows it to users, nothing is saved through it, and
React Flow and V1 stay as they are.

## Scope boundary

- In: `libs/canvas-core` (node type, geometry, ports, catalog, icons, rules, drawing) and `libs/canvas-web` (a node tool,
  library drop and keyboard add, connect and delete rules), **off by default** behind a `design` prop.
- Out: the snapshot adapter (P2), Design mode, the flag and any `/diagram` I/O (P3), parity runs and spec rewrites (P4),
  retirement (P5). No change to `apps/diagram-service`, `apps/next-app` pages, the Board document or any stored data.
- **Why off by default:** the V2 Learn board saves through `board.ts`, whose `KINDS` list has no `node`. A node drawn on
  a lesson board would be refused (422) when saved. So the Learn board never shows the node tool, and `board.ts` does not change (R13).

## Design

### Data (canvas-core `elements.ts`)

- `Kind` gains `"node"`. `El` gains `component?: string` (a catalog id). A node is `{ type: "node", id, component, x, y,
  w: NODE_W, h: NODE_H }` plus the shared `Style` fields (unused for nodes; the theme colours them).
- `NODE_W = 112`, `NODE_H = 72`: the V1 node (`project-canvas.css`: width `--space-8 + --space-7`, min-height
  `--space-8 + --space-2`). `x`, `y` are the top-left corner in the V1 coordinate space (P2 maps `position` 1:1).
- Ports: `in` = top centre `(x + w/2, y)`, `out` = bottom centre `(x + w/2, y + h)`, as V1's handles.
- A connection is an existing `arrow` with `start` = source node id and `end` = target node id. Its first point sits
  on the source's `out` port and its last on the target's `in` port. When a node moves, existing `shiftEnds` keeps the
  arrow attached. An arrow between nodes is straight: 2 points, no bends (V1 parity).
- Ids: nodes and connections need UUIDs (the snapshot requires them). canvas-core does not create ids itself: the
  caller passes an `id()` function. canvas-web uses `crypto.randomUUID()`. Mobile supplies its own later.

### Catalog and icons (canvas-core, new `catalog.ts`, generated `catalog-icons.ts`)

- `COMPONENTS`: the 12 entries `{ id, label, category, icon }` with the same ids and labels as
  `apps/next-app/src/app/editor/component-catalog.ts`. The Diagram Service `COMPONENT_IDS` stays the authority. A parity
  spec in next-app fails if the canvas-core list and the next-app list differ.
- O3 (approved): a one-off script `tools/canvas-icons.cjs` (next to the repo's other `tools/*.cjs`) reads the 12 lucide icons from the installed `lucide`
  package. It turns each icon's `path`, `line`, `polyline`, `rect` and `circle` parts into one SVG path `d` on lucide's
  24×24 grid and writes `libs/canvas-core/src/lib/catalog-icons.ts`. The output file carries the lucide ISC copyright
  and permission notice. canvas-core gets no new import or dependency (R20). A canvas-core spec checks that the file
  covers all 12 icons, and the script has a `--check` mode for drift.

### Rules (canvas-core, pure)

- `graphErrors(els): GraphError[]`, where `GraphError = { id?: string; code: Code }`. The codes mirror
  `validateSnapshot` and the V1 `valid()` connect check:
  `unknown-component`, `duplicate-id`, `not-uuid`, `too-many-nodes` (> 500), `too-many-edges` (> 2000),
  `out-of-range` (|x|, |y| > 1e6 or not finite), `self-loop`, `duplicate-connection` (same directed pair; the reverse
  direction and cycles are allowed), `dangling` (an arrow end not tied to a node), `unsupported` (any element other than
  a node or a node-to-node arrow while in design use).
- `canConnect(els, source, target)`: the V1 connect rule (both are nodes, source ≠ target, no existing source→target
  connection). Used by the tool and the keyboard connect.
- `removeNodes(els, ids)` removes those nodes and every arrow tied to them (V1 parity, R4).
- An empty list means valid. P2 turns errors into "read-only, nothing saved" (R16). P1 only reports them.

### Drawing (canvas-core `drawEl`)

- A node draws as a rounded rectangle (surface fill, 1 px border, radius 8) with the catalog icon (24 px, accent
  colour) above the label (12 px sans), centred, like V1. Two small port circles show only when the node is
  selected or the connect tool is active.
- Colours come from the Pen or theme already passed to `drawEl` (light and dark). No DOM, React or browser API is
  added to canvas-core (R19).

### Editing (canvas-web, `design` prop on `Whiteboard`)

- `design?: { components: readonly Component[]; id: () => string }`. Without it nothing changes, and the Learn board
  stays as it is today.
- With it, the toolbar shows only Hand, Select, **Node** (key `C`), Arrow and Eraser, and the properties card is hidden.
  Free shapes are not offered, because P2 would refuse them as `unsupported`.
- Add a node:
  - **Drag** from the existing library: drop data `application/x-archloom-component` (the V1 MIME) places the node
    centred on the drop point.
  - **Keyboard**: the library's activate event calls `addNode(id)`, which places the node in the view centre (V1
    pending-placement parity).
  - **Node tool**: a click places the last chosen component.
- Connect: the Arrow tool started on a node ties `start` to it. The end ties to the node under the pointer. The arrow
  is kept only if `canConnect` passes; otherwise it is dropped and the tool shows "Choose different nodes without an existing
  connection." (the V1 text) in the board's status line.
- Nodes keep a fixed size: no resize handles or text editing on nodes. Moving works as for any shape, and tied arrows follow.
- Delete and Backspace use `removeNodes` for selected nodes, so their connections go too. Undo and redo use the
  existing session history.

## Files

| File | Change |
|---|---|
| `libs/canvas-core/src/lib/elements.ts` | `node` kind, `component` field, ports, hit test, no-resize, `drawEl` branch |
| `libs/canvas-core/src/lib/catalog.ts` (new) | `COMPONENTS`, `NODE_W/H`, ports, `graphErrors`, `canConnect`, `removeNodes`, `placeNode` |
| `libs/canvas-core/src/lib/catalog-icons.ts` (new, generated) | 12 icon paths + lucide ISC notice |
| `libs/canvas-core/src/index.ts` | export the new module |
| `libs/canvas-core/src/lib/check-node.spec.ts` (new) | rules, ports, removal, drawing calls on a fake Surface, icon coverage |
| `libs/canvas-web/src/lib/Whiteboard.tsx`, `Tools.tsx`, `index.ts` | `design` prop, `ref` with `addNode`, `NODE_MIME`, node tool, drop, connect rule, cascade delete |
| `apps/next-app/specs/canvas-design.spec.tsx` (new) | jsdom (next-app has the jsdom + Testing Library setup; canvas-web's jest is node-only): N6, N9, N10 |
| `tools/canvas-icons.cjs` (new) | icon generator with `--check` |
| `apps/next-app/specs/canvas-catalog.spec.ts` (new) | N11 catalog parity and N3 rule parity with `validateSnapshot` (same relative import as `diagram-mapper.spec.ts`) |
| `docs/context/progress-tracker.md` | P1 entry (architecture.md unchanged: nothing user-facing until P3) |

## Functional DoD

| ID | Requirement | Method |
|---|---|---|
| N1 | A node holds a catalog id, fixed 112×72 size, `in` top-centre and `out` bottom-centre ports | Unit |
| N2 | `graphErrors` returns each code in "Rules" for a crafted case and `[]` for valid graphs, including the reverse direction and cycles | Unit |
| N3 | The rules match the Diagram Service: every crafted graph that `validateSnapshot` accepts has no errors, and every one it refuses has at least one | Unit, run through a P1-local graph→snapshot helper in the spec only (the real adapter is P2) |
| N4 | `canConnect` blocks self-loops and duplicates and allows the reverse direction | Unit |
| N5 | `removeNodes` removes the nodes and all their connections and nothing else | Unit |
| N6 | Moving a node keeps tied arrows on its ports | Unit (`shiftEnds`) + jsdom |
| N7 | `drawEl` draws a node (box, icon path, label) on a fake Surface with only the existing Surface calls | Unit |
| N8 | All 12 catalog icons are generated; the file carries the lucide ISC notice; `--check` passes | Unit + script |
| N9 | Without `design`, the toolbar, the Learn board and saved Board documents are unchanged (no node tool, existing canvas-web spec passes) | jsdom + existing specs |
| N10 | With `design`: drop and keyboard add place a node; the arrow tool connects two nodes; a rejected connect shows the V1 message and adds nothing; Delete removes a node and its connections; undo restores both | jsdom |
| N11 | The next-app catalog equals the canvas-core `COMPONENTS` | Unit |
| N12 | R19: canvas-core imports no DOM, React, Next or browser-only API (grep check plus existing canvas-core tests) | Lint/grep + unit |
| N13 | R20: no new dependency; Nx module boundaries unchanged; lucide attribution present | `package.json` diff empty; lint |
| N14 | No change under `apps/diagram-service`, the next-app pages or stored data (R13) | `git diff --stat` |
| N15 | `nx run-many -t lint,typecheck,test` on canvas-core, canvas-web, canvas-react and next-app; `nx build next-app` | CLI |

## Visual DoD

| ID | Requirement | Method |
|---|---|---|
| NV1 | A sample graph (3 nodes, 2 connections) drawn by the real renderer looks like the V1 node (icon above label, border, ports), in light and dark | Screenshot from a temporary local harness page; not committed. Pixel sign-off is in P3/P4 |

## Decisions (please approve or change)

| ID | Question | Recommendation |
|---|---|---|
| Q1 | Where the catalog lives for the canvas | A canvas-core `COMPONENTS` copy (the canvas cannot import next-app) with a parity spec. P3 can make next-app import it. `COMPONENT_IDS` in the Diagram Service stays the authority |
| Q2 | Icon data | Generated once by `scripts/canvas-icons.mjs` and committed, with the ISC notice and a `--check` for drift (O3). No runtime lucide import in canvas-core |
| Q3 | Arrow ends on nodes | Snap to ports (`out` bottom, `in` top), straight lines, as in V1. Free routing waits for snapshot v2 |
| Q4 | Learn board exposure | None: `design` prop off by default; the node tool is never shown on lesson boards (avoids `board.ts` 422s and keeps R13) |
| Q5 | NV1 harness | Temporary local page for screenshots, deleted before commit, instead of adding a gallery route now. P3 brings the real Design-mode page |

## Out of scope

Snapshot adapter, Design mode, flags, saving, version history, parity matrix, React Flow or `@xyflow/react` removal,
route changes, mobile wiring, labels or sizes beyond the catalog (snapshot v2), DB migrations.

## Results (2026-12-08)

Implementation notes: `catalog.ts` imports only types from `elements.ts` (no load cycle). Node colours come from an
optional `Pen.node` (`NodeLook`; light tokens by default); `Whiteboard` fills it from `--bg-surface`, `--border-default`,
`--text-primary`, `--accent-primary`. Ports are drawn by `drawPorts` in the selection layer. Connections use the
architect style (`rough: 0`) in the accent colour. In design mode a double-click on empty board adds no text, Ctrl+D
copies nodes only (new UUIDs), the eraser removes a node with its connections, and a refused connect leaves no undo step.
Duplicate ids are checked per list (nodes, connections), as `validateSnapshot` does.

| ID | Evidence | Status |
|---|---|---|
| N1 | `check-node.spec.ts` N1: 112x72, ports `[156,200]`/`[156,272]`, `resize` returns the node unchanged, `tieAt` finds it | PASS |
| N2 | N2: every code on a crafted graph; `[]` for cycles, reverse direction, limit coordinates | PASS |
| N3 | `canvas-catalog.spec.ts`: 19 crafted graphs, `graphErrors` empty exactly when `validateSnapshot` accepts | PASS |
| N4 | N4: self-loop, duplicate, non-node refused; reverse allowed | PASS |
| N5 | N5: removing B takes A>B, B>C, keeps C>A; a connection alone removes only itself | PASS |
| N6 | N6 (`shiftEnds`) and `canvas-design.spec.tsx` (drag moves the node 100,50; the arrow ends stay on both ports) | PASS |
| N7 | N7: only Surface calls; rounded filled box, `CATALOG_ICONS.zap` path, label "Lambda" at the box centre + 40; dark `Pen.node` used | PASS |
| N8 | N8: 12/12 icons, ISC notice; `node tools/canvas-icons.cjs --check` "up to date" | PASS |
| N9 | `canvas-design.spec.tsx` N9: lesson toolbar unchanged (12 tools), `C` does nothing, a drop adds nothing; `tutor-parts.spec.tsx` passes | PASS |
| N10 | N10: keyboard add at view centre, drop at the drop point, unknown id ignored, node tool places last chosen; connect snaps to ports; duplicate and self-loop show V1's text and add nothing; reverse allowed; no properties card; Delete removes node + 2 connections, Ctrl+Z restores both | PASS |
| N11 | `canvas-catalog.spec.ts` N11 | PASS |
| N12 | grep of `catalog.ts`, `catalog-icons.ts`, `elements.ts` for DOM/React/Next/lucide: only an existing comment; canvas-core tests pass in node | PASS |
| N13 | `package.json`/lock unchanged; canvas-core imports `@nx-learning/design-tokens` (allowed by its `type:core` rule); lint 0 errors | PASS |
| N14 | `git status apps/diagram-service`: no change; no page, Board document or stored data touched | PASS |
| N15 | lint/typecheck/test: canvas-core 14/14, canvas-web 1/1, canvas-react pass, next-app 370/370, tutor-service 33/33, diagram-service 402 pass (63 DB skipped); lint 0 errors; `nx build next-app` pass | PASS |
| NV1 | Temporary harness (scratch only, never in the repo) bundling the real `paint`/`drawEl`: sample graph + all 12 nodes, light and dark. Screenshot `~/Desktop/archloom-drafts/v2.03c-p1-evidence-2026-12-08/nv1-light-dark.jpg` | PASS |

