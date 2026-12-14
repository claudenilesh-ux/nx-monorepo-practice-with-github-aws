# V2.03C-U: One canonical Magic Canvas document (architecture specification)

## Metadata

- Directory: `docs/context/feature-specs/v2.03c-unified-canvas/`
- Base: `feature/magic-canvas-integration` at `04ad9b9` (P1 `dbeb60e`, P2 `04ad9b9`, local, not pushed) plus the
  uncommitted P3 tree.
- Status: **DIRECTION APPROVED 2026-12-08**, decisions Q1-Q8 (Q8 revised) and U0-A..U0-D approved. **U0 ACCEPTED**
  for feasibility (preliminary measurements; A22 browser memory deferred to U5). **U1 approved in principle; its
  implementation awaits approval of `u1-canvas-document-contract.spec.md`.** Schema changes, migrations, new
  dependencies, deletions, commits, pushes and merges each need separate approval. STRICT workflow. No parallel tracks.
- Supersedes (formally, 2026-12-08; marked inline in each file):
  - `unified-canvas-retirement.spec.md`: separate Diagram/Board persistence (O2), "no data migration", the Design/Learn
    mode (P3 row, O4, A6, R14), "no Diagram Service change" (R13, "Diagram Service dependencies") and "no new DB
    migrations" (A15, out of scope). Kept: P0, P4, P5 rules, DD1, IG1-IG3, security, accessibility and visual parity
    requirements (see "Reconciliation").
  - `p3-design-mode.spec.md` decisions Q2-Q4 (two modes, two mounted canvases, mode switch on lesson start).
  - `p3r-unified-canvas.spec.md` (split-by-owner over two documents): not approved, superseded.
- Inventory below was verified against the code on 2026-12-08 (file:line references are to that tree).
- U0: `u0-measurements.report.md` (accepted). U1: `u1-canvas-document-contract.spec.md` (DRAFT, for review).

## Objective

One Magic Canvas: one engine, one canvas instance, one toolbar, one AI assistant, one drawing object model and **one
authoritative visual document per project**, with one serialization contract, one autosave, one revision, one undo/redo
and one version history from cutover on. Architecture components, connections, user drawings, AI illustrations and
lessons are all elements of that document. Human and AI edits use the same model and the same validated save.
PostgreSQL stays the source of truth; the Diagram Service stays the only service that persists it.

```
   Human drawing      AI drawing      Components
            \             |             /
             one canonical document
        simple · semantic · serializable · editable
            /        |          |        \
        Render    Simulate    Animate    Export
```

The goal is simplicity through one canonical visual document, not separate persistence systems hidden behind one
interface.

## 1. Existing element model inventory

### Elements (`libs/canvas-core/src/lib/elements.ts`)

| Part | Today |
|---|---|
| `Kind` (:11) | `rect, diamond, ellipse, arrow, line, draw, text, table, note, path, anim, node` |
| `Style` (:18-21) | `stroke, fill, width, dash, rough (0-2), round, opacity` |
| `El` (:24-34) | `id, type, x, y, w, h, seed`; `points` (arrow/line/draw); `text, size, font, bold, center`; `cells` (table); `d, tx, ty, s` (SVG path); `group` (plain string: pieces that move together); `start`, `end` (ids an arrow/line is tied to: the only relationship); `flow` (dots along an arrow); `anim` (28 looping recipes, `anim.ts`); `move` (motion verbs, `compose.ts:27`); `enter` (`rise, pop, blur, count, type`); `component` (P1 node catalog id) |
| Images | No image element. Learner uploads are chat-only data URLs (`session.ts:34`, stripped on save :197). AI "pictures" are vector `PicPart[]` (`board.ts:181`) drawn as grouped `path` elements |
| Ids | human: `newId()` = `e<time36><n>` (:66); P1 nodes: `crypto.randomUUID()`; AI: **positional** `${lessonKey}p${page}-${index}` (`session.ts:168`, `fromShot` :147) |
| Groups | `fromShot` names picture groups `g${n}` (:145) then regroups card pieces to `c<card element id>` (:171-173); U0 found 85 of 87 groups scoped this way and 0 shared across pages. Groups are therefore **derived from positional ids** and shift with them (U0 D1, D5). Eraser and selection act per group (`Whiteboard.tsx:157, 178`) |
| Architecture (P1) | `node` + `component`, `NODE_W/H` 112x72, ports `in` top / `out` bottom, `connection()` = arrow tied `start`/`end`, `canConnect`, `removeNodes`, `graphErrors`, 12 `COMPONENTS`, lucide icons (`catalog.ts`, `catalog-icons.ts`) |

### Lessons and scene (`libs/canvas-core/src/lib/session.ts`, `board.ts`)

- A lesson is stored as a **script**, not as elements: `Source = { key, row, y?, header, steps[{say, add: Item[]}],
  previous: Item[], theme?, shape?, held? }` (:54). `Item` is the AI grammar (`board.ts:184-195`: box, log, icon, note,
  list, stat, code, scene, art, link, footer; slot-placed by `at`).
- Elements are **derived** on every load: `build()` -> `startBoard()` pages (`Shot`) -> `fromShot()` -> `El[]`, laid out
  in rows (`aiScene()` :155-174, `GAP_X 80`, `GAP_Y 160`). Replay rebuilds under a temporary key (`:247-271`), so ids
  change during playback.
- Learner changes are stored as an overlay on derived ids: `Edits = { over: Record<id,El>, added, removed, order }`
  (:58, `scene()` :130-136). **Defect today:** when a picture is painted into a card, the part count changes and
  later positional ids shift, so `over`/`removed` entries can attach to the wrong element.
- Board document = `{ format: 1, diagrams: Source[], edits }`; chat = `{ format: 1, messages }` (`board-sync.ts`
  `splitSession` :166-172). Autosave 1500 ms, one save in flight, none while the tutor draws (:91).
- Undo/redo: whole-scene snapshots in memory, 100 deep (`Whiteboard.tsx:61, 153-155`).
- Export (MP4, PNG, PDF) is built from lesson scripts (`Session.film`, `timeline.ts`), **not** from the canvas; learner
  edits are not exported.
- AI contract (`apps/tutor-service/src/ai/lesson.ts:45-70`): NDJSON, line 1 board header, then `{say, add:[items]}`.
  Data only, no tool calls, no code execution. The AI sees the current lesson's **items** (`session.ts:344`), never the
  learner's edits or the architecture graph. Pictures: `/icons` returns `PicPart[]` (vector data).
- Simulation: none on the canvas. Only a chat answer part `kind:"sim"` (`answer.ts:14`).

### Persistence (`apps/diagram-service`)

| Table (migration) | Holds | Key facts |
|---|---|---|
| `Diagram` (`20261202180000`) | current architecture graph | PK `projectId`; `snapshot` JSONB `{nodes, edges}`; `schemaVersion = 1`; `revision >= 1` |
| `DiagramSaveOperation` | save/restore receipts | PK `(projectId, operationId)`; unique `(projectId, revision)`; 24 h / 1000 pruning |
| `DiagramVersion` (`20261204100000`) | named versions | immutable trigger; unique `(projectId, versionNumber)`, `(projectId, operationId)`; 50 per project, no eviction |
| `DiagramDeletionTombstone` | deletion marker | permanent trigger; provenance `KAFKA` or `RECONCILIATION` |
| `DiagramDeletionQuarantine` | unapplied lifecycle events | unique `(topic, partition, offset)` |
| `Board` (`20261207120000`) | shared board **and** private chat | PK `(projectId, scope)`; scope `'project'` (shared) or a user id (that member's chat, `updatedBy = scope`); `Board_document_check` per scope |
| `BoardSaveOperation` | board and chat receipts | PK `(projectId, operationId)` |

Concurrency: compare-and-increment `UPDATE ... WHERE revision = expected`, 409 `REVISION_CONFLICT` with
`currentRevision`, per-project advisory lock `archloom:diagram-project:v1:` (writes exclusive, reads shared, tombstone
checked under the lock), ReadCommitted, bounded transactions. Idempotency: SHA-256 request fingerprint, replay or
`IDEMPOTENCY_KEY_REUSED`. Authorization: every request resolved against the Project Service (no cache; OWNER/EDITOR
read+write, VIEWER read). Roles: API role (SELECT/INSERT + column UPDATE, no DELETE on documents), cleanup role
(SELECT/DELETE, tombstone INSERT), migration role (`archloom_local`, DDL); launcher preflight proves least privilege.
Deletion: Kafka `PROJECT_DELETED` -> one transaction: tombstone + delete every project row; reconciliation finds
orphans (`Diagram ∪ Board`). Limits: diagram body 1 MiB, 500 nodes, 2000 edges; board 2 MiB, 40 lessons, 24 steps,
5000 added/entries.

## 2. Proposed canonical document model

`CanvasDocument` (format 1 of the new contract), one per project. **Authoritative**: everything below. **Derived, never
stored**: rendered pixels, layout caches, camera, selection, undo stack, playback position, born-times, `Film`.

```ts
type CanvasDocument = {
  format: 1;
  elements: CanvasElement[];   // the scene, in z-order; every visible thing, human or AI
  frames: Frame[];             // lesson pages (today's Scene.pages), absolute world rects
  lessons: Lesson[];           // structure and narration that refer to elements by id; no copy of them
};

type CanvasElement = El & {    // today's El, extended (no parallel model)
  id: string;                  // stable identity, assigned once, never derived from position (U1 §2)
  label?: string;              // component instance display name (V1 has none; optional)
  startPort?: "in" | "out";    // explicit anchors for connections between component instances
  endPort?: "in" | "out";
  of?: [lesson: string, owner: string]; // AI membership: lesson key and owner (item id, link, footer, page)
  made?: string;               // fingerprint of the element as compiled: "the learner changed it" (U1 §4; not security)
};

type Frame = { id: string; lesson: string; x: number; y: number; w: number; h: number; title: string;
               paper?: string; glow?: string; wash?: string };

type Lesson = { key: string; header: Header;     // the AI board header (style, title, accent...): not geometry
                theme?: Theme; shape?: PageShape; held?: boolean;
                items: Item[];                    // semantic meaning, never drawn, no picture paths (U0-B)
                pictures: string[];               // items whose picture is their path elements
                intro: string[];                  // element ids shown with the frames before step 1
                steps: { say: string; items: string[]; show: string[] }[]; // narration, item ids added, ids revealed
                next: number };                   // identity counter: ids are never reused
```

- **One model for human and AI**: an AI lesson is compiled **once**, when it arrives, by today's deterministic builder
  (`startBoard` -> `fromShot`) into elements and frames. Each element gets an identity **once** (`<lessonKey>:<n>`)
  and keeps it across supported edits, insertions and reordering: a later compile of the lesson pairs new parts with
  existing elements by owner and content, never by position; unpaired elements are retired and their ids never
  reissued (U1 §2, fixes U0 D1). AI groups are `<lessonKey>:<owner>`. From then on elements are edited in place by
  anyone; step scripts are not kept (one visual representation); semantic `items` are, without geometry or picture
  paths (U0-B). Play reveals `intro` then each `steps[].show` on the canonical layout (U0-A); timing stays derived.
- **Relationships**: `start`/`end` (+ `startPort`/`endPort` for connections) stay the binding; `group` stays the
  grouping; `of` keeps lesson and item membership so the AI can address "the Kafka card" and an edit can replace one
  item's elements. A **connection** is an arrow whose `start` and `end` are component instances; the validator applies
  P1's rules to it (both ends exist, ports exist, no self-loop, no duplicate directed pair).
- **Semantics are validated by the contract**: items by the existing item grammar, and every membership and
  reference (`of`, `steps[].items`, `pictures`, links) checked (U1 §1). Items + `of` give a compact, geometry-free
  view for AI reasoning, including lightweight models (MR16).
- **Export** is as drawn by default, including learner edits. **Fit to video** is a labelled, derived presentation
  built from items, for unedited lessons this milestone; edited lessons get scaling and camera framing. Export never
  writes the document and needs no AI call (U0-C).
- **Animation**: per element `enter`, `move`, `anim`, `flow` (all exist); lesson `steps` are the timeline.
- **Simulation**: no simulation exists on the canvas today. Simulation definitions are added in a later **format 2**
  through the format ladder (§5); format 1 has no placeholder field (nothing unvalidated is stored).
- **Images**: no image element exists today. When added, an `image` element refers to a media asset by id; bytes live
  outside the document (§9). Not in format 1.
- **Settings**: none are document-level today (page shape is per lesson, camera is per viewer). None in format 1.
- **Private data is never in the document**: chat stays in `Board` user-scope rows; tutor memory stays local.

## 3. Reusable component architecture

- The V1/P1 catalog becomes the canvas component library unchanged in shape: `Component { id, label, category, icon }`
  (`catalog.ts`). An instance is a `node` element with `component` (catalog id), geometry, optional `label`, ports.
- **Evolution rule**: catalog ids are permanent (never reused or removed; a retired component gets `deprecated`).
  The renderer draws an unknown id as a generic component box with its `label` or id, so saved instances always
  render. Icons stay generated from the pinned lucide version (`tools/canvas-icons.cjs`).
- Resize: today nodes are fixed size (`elements.ts:93`); format 1 stores `w/h` for every element, so resizable
  components are a renderer change later, not a data change.
- Users and AI instantiate the same way: catalog id + position -> `placeNode` (P1). AI gets a component item type in
  the lesson grammar (compiled to a `node`) in a later phase; until then AI lessons keep drawing their own shapes.

## 4. Database schema recommendation

**Recommendation: three new tables beside the old ones, not an in-place evolution of `Board`.**

| Table | Purpose |
|---|---|
| `CanvasDocument` | PK `projectId`; `document` JSONB; `schemaVersion = 1`; `revision >= 1`; timestamps; `updatedBy`; `migratedFrom` JSONB (null for new projects: legacy diagram/board revisions and the migration offset) |
| `CanvasSaveOperation` | receipts, same shape and pruning as `DiagramSaveOperation` |
| `CanvasVersion` | immutable named versions: `id, projectId, versionNumber, sourceRevision, name, document, schemaVersion, createdBy, createdAt, operationId, requestHash, kind ('CANVAS' or 'LEGACY_ARCHITECTURE'), legacyVersionId` (unique when set) |

Justification against the code:

- `Board` mixes the shared board and private chat in one table with per-scope CHECKs and a shared grant; converting the
  project rows in place would change records the rollback needs and would need scope-conditional freezing. New tables
  leave every legacy row untouched as the rollback source.
- `DiagramVersion` has `schemaVersion = 1` and a `{nodes, edges}` CHECK plus an immutable trigger; it cannot hold
  canvas documents without altering immutable history. `CanvasVersion` holds both new and migrated history, with
  `kind` keeping old architecture-only versions identifiable.
- Reused unchanged: `DiagramDeletionTombstone` and `Quarantine` (project-level, not table-specific), chat rows in
  `Board`, the advisory-lock namespace, receipt and fingerprint logic, transaction bounds.
- Grants (dev and test files): API role SELECT/INSERT + column UPDATE on `CanvasDocument`; SELECT/INSERT/DELETE on
  `CanvasSaveOperation`; SELECT/INSERT on `CanvasVersion`. Cleanup role SELECT/DELETE on all three. Preflight
  (`prepareDiagramPersistence`) gains the new required and excess-privilege checks.
- Visual write authority: `CanvasWriteAuthority` plus triggers on the legacy and canvas tables (§9, decision P-Q9).
  Chat rows are never affected.
- Nothing is dropped. Dropping legacy tables is a P5-style decision with its own approval after verification.

## 5. API contract recommendation

On the Diagram Service, same auth, guards, error body and status codes as `/diagram`:

| Route | Access | Body / answer |
|---|---|---|
| `GET /api/projects/:id/canvas` | READ | `{ schemaVersion, revision, document, updatedAt }`; no row: revision 0, empty document |
| `PUT /api/projects/:id/canvas` | WRITE | `{ operationId, expectedRevision, schemaVersion, document }` -> `{ operationId, revision, updatedAt }`; 409 `REVISION_CONFLICT` + `currentRevision`; 422 with a reason for invalid documents; 413 over size |
| `GET /canvas/versions`, `GET /canvas/versions/:vid` | READ | metadata incl. `kind`; detail adds `document` |
| `POST /canvas/versions` | WRITE | `{ operationId, expectedRevision, name }` -> 201 metadata |
| `POST /canvas/versions/:vid/restore` | WRITE | `{ operationId, expectedRevision }`; `CANVAS`: replaces the document; `LEGACY_ARCHITECTURE`: replaces only component instances and connections, keeps everything else (no invented board content) |

- One validator (`canvas-document.ts` in the service, the authority; the browser parses with the same rules) checks
  exact keys, element kinds and fields (extends today's board element validator with `node`, `component`, `label`,
  ports, `of`), unique ids, connection rules, frame/lesson references, and limits.
- Limits (measured in U0, see its limits table): body 4 MiB, 10,000 elements, 600 frames, 500 component instances,
  2,000 connections, 40 lessons, 24 steps, 8 items per step, 1,000 ids per step `show`, path `d` 4,000 chars, 2,000
  points, existing per-field caps. Versions: 50 per project as today; migrated
  `LEGACY_ARCHITECTURE` versions do not count against it.
- **Format ladder**: `document.format` and `schemaVersion` are explicit; the service reads every older format and
  upgrades it in memory (pure functions, tested), writes only the current one. Unknown newer formats fail closed (503,
  as today).
- Chat: `/board/chat` unchanged. Legacy `/diagram` and `/board` (project scope): read-only unless the project's write authority is `LEGACY`
  (§9; refused writes answer 409 `LEGACY_READ_ONLY`), kept for verification and rollback until P5.

## 6. Legacy data migration strategy

A one-shot, deterministic, idempotent tool in the Diagram Service (dry-run by default, like
`reconciliation-dry-run.ts`), running the same canvas-core code the browser uses.

Per project, in one transaction under the project's exclusive advisory lock, skipping tombstoned projects:

1. Read `Diagram` (if any) and `Board` scope `'project'` (if any). Chat rows are not read.
2. Board -> elements: run today's `Session` load (`build` + `aiScene` + `scene()` with edits) **once**; the result is
   exactly what users see today, **including learner edits and learner-added elements**. Keep every element id
   (`<key>p<p>-<i>` AI ids become permanent; learner ids unchanged). Frames from `scene().pages` with ids
   `<key>:frame<p>`. Lessons: header, theme, shape, held, `items` (without picture paths; painted cards in
   `pictures`), `say`, `intro` and per-step `show` (built step by step on the final layout; U0: exact for 13/13 and
   equal to export), `next` above the lesson's legacy part count. `of` and `made` come from the same build (owner
   tagging, U1); an AI element the learner changed keeps its learner content and gets `made` of the compiled original,
   so it is recognised as touched. U0: 15/15 learner edits resolve.
3. Diagram -> elements: P2's `fromSnapshot` (ids, component ids, positions 1:1), with `startPort: "out"`,
   `endPort: "in"`.
4. Order: board elements first, architecture on top (z-order). **Overlap rule:** if the architecture's bounding box
   intersects board content (lesson frames and every element's bounds), translate the whole architecture block by one offset `(0, boardBottom + GAP_Y - archTop)`;
   relative geometry is preserved, the offset is recorded in `migratedFrom` and applied to its legacy versions too.
5. Identity: one id space over **the final edited scene, learner-added elements, frames, architecture nodes and
   connections**; namespaces are disjoint by construction (U1 §2: compiler `<key>:<n>`, legacy AI `<key>p<p>-<i>`,
   learner `e<time36><n>`, UUIDs for components and migrated architecture, frames `<key>:frame<p>`). Any duplicate stops
   that project (reported, nothing written). Nothing is renamed silently. Legacy `c<id>`/`g<n>` group names are mapped
   to the compiler's document-unique `<key>:<owner>` names, with membership per page unchanged and verified
   (**amended by U4-Q1, 2026-12-09**: `g<n>` is page-local, so keeping it could join two lessons' groups).
6. Unsupported content (anything the canvas validator refuses) stops that project with a report; nothing is dropped.
   Not carried into the document, listed per project in the report: lesson `previous` items (AI edit context of the
   previous lesson version) and `steps[].add` scripts (replaced by the compiled elements). They remain in the legacy
   `Board` row.
7. Insert `CanvasDocument` revision 1 with `migratedFrom = { diagramRevision, boardRevision, offset }`.
8. Versions: each `DiagramVersion` -> `CanvasVersion` `kind = LEGACY_ARCHITECTURE`, same number, name, author and
   time, `legacyVersionId` set, document = its converted architecture (offset applied), nothing else.

Idempotency: a project whose `CanvasDocument.migratedFrom` matches the current legacy revisions is skipped; one whose
legacy rows changed since is refused (freeze broken). `legacyVersionId` is unique. Re-running yields no change.

Verification (per project, all must pass, report kept; G4):
- **U4.V1** Every element of the final edited scene (AI, learner-modified, learner-added) and every architecture node
  and connection is present once, with its id, fields and geometry (architecture after the recorded offset); counts
  per namespace equal the sources; zero collisions.
- **U4.V2** Every reference resolves: `start`/`end`, ports, `of`, `intro`/`show`, `steps[].items`, `pictures`,
  frame→lesson; items pass the grammar; nothing listed as unrepresentable is missing from the report.
- **U4.V3** The document validates, loads, renders headless, round-trips (`parse(serialize(doc)) == doc`), and Play
  reveals the static layout step by step (U0-A).

Backups: `pg_dump` of `archloom_diagrams` before the schema migration and before cutover, restore tested on a scratch
database (runbook). Legacy rows are never modified by the migration.

## 7. Version history migration strategy

- One number sequence per project: legacy versions keep their numbers; new versions continue at max + 1.
- Retention: at most 50 `CANVAS` versions (refuse at the cap, as today); migrated `LEGACY_ARCHITECTURE` versions
  (≤ 50 by the old cap) are kept and not counted. Worst case 100 per project.
- New history = `CanvasVersion kind CANVAS` (whole document). Old history = `kind LEGACY_ARCHITECTURE`, shown in the
  same list, labelled "Architecture only (before <cutover date>)".
- Restoring a legacy version replaces only component instances and connections; lessons, drawings and AI content
  stay. A connection or arrow whose end disappears is removed with it and listed in the restore result; elements
  referenced by a lesson `show` are never removed by a legacy restore (they are not architecture). Tested in U3.
- `DiagramVersion` rows stay untouched and readable through the legacy route until P5.

## 8. Security and concurrency requirements

- Authorization: live per request (no cache), unchanged roles; Viewer read-only; restore and version create are WRITE.
- Atomicity: one document, one PUT, one transaction, one revision; architecture and lesson changes commit together.
- Concurrency: compare-and-increment revision, 409 with `currentRevision`, existing client conflict UI (Load latest /
  Keep mine) over the whole document.
- Idempotent retries: same operationId + same fingerprint replays; different body `IDEMPOTENCY_KEY_REUSED`. The client
  never reports "Saved" before the 200 (today's `DocumentSync` rule), keeps unsaved drafts across failures.
- Private chat never enters the document or any canvas response; deletion removes canvas rows in the existing
  tombstone transaction; reconciliation scans `Diagram ∪ Board ∪ CanvasDocument`.
- Membership revocation: next request is refused (live resolve). Chat rows of removed members stay a known gap (05b).
- Least privilege preserved and proven by preflight; no new role; no secret in documents or logs.
- AI: data only, validated before save like human edits; no AI code is executed.
- 13.07a and 13.07b stay required gates (the access-client deadline fix now belongs in `libs/service-auth`).

## 9. Cutover and rollback strategy

### Visual write authority (correction 5, MR12, MR13; built in U3, exercised in U6)

One authoritative state **per project, in the database**, decides which side may write visual content. Service flags
only choose routes; they never grant writes.

| State | Legacy visual writes (`Diagram`, `DiagramVersion`, `Board` scope `project`) | Canvas writes (`CanvasDocument`, `CanvasVersion`) | Chat |
|---|---|---|---|
| `LEGACY` (also: no row) | Allowed | Refused | Allowed |
| `FROZEN` (migration) | Refused | Migration role only (revision-1 insert) | Allowed |
| `CANVAS` | Refused | Allowed | Allowed |
| `MAINTENANCE` | Refused | Refused | Allowed |

- Held in a small table `CanvasWriteAuthority (projectId PK, state, baseRevision, changedAt, changedBy, reason)`
  (decision P-Q9). Database triggers on the legacy and canvas tables check it inside the writing transaction, under
  the existing per-project advisory lock, so every service instance and worker obeys it (MR12, MR13).
- Transitions only by the migration/maintenance role: `LEGACY→FROZEN`, `FROZEN→LEGACY` (abort), `FROZEN→CANVAS`
  (after verification), `CANVAS⇄MAINTENANCE`, and `CANVAS→LEGACY` **only while no meaningful canvas write exists**
  (document revision still equals `baseRevision` and no `CANVAS` version was created). The trigger refuses it
  otherwise (Q8).
- A migrated `CanvasDocument` row alone never decides authority, so the approved pre-write rollback stays possible.
- A brand-new project with no legacy rows: the first canvas write records `CANVAS` in the same transaction; it is
  refused if legacy rows exist.
- Old workers must not run against the new schema: the deletion worker and reconciliation refuse to start unless they
  know every project table (MR11).

### Steps

1. **Prepare** (no user impact): additive schema migration (canvas tables, authority table, triggers, grants); routes
   deployed behind `ARCHLOOM_CANVAS_DOCUMENT` (off); migration dry-run report reviewed.
2. **Freeze**: every project to migrate goes `LEGACY→FROZEN` in the database; clients show read-only. Chat stays
   writable.
3. **Backup**, then **migrate**, then **verify** (U4.V1-V3 must be 100%; a failed project stays `FROZEN` until fixed
   or returned to `LEGACY` with approval).
4. **Cutover**: verified projects go `FROZEN→CANVAS`; enable `ARCHLOOM_CANVAS_DOCUMENT`; the V2 workspace reads and
   writes only `/canvas`; the V1 editor and React Flow open read-only.
5. **Rollback** (Q8 revised):
   - Before cutover: `FROZEN→LEGACY`; nothing else changed.
   - After cutover, before the first meaningful canvas write of a project: `CANVAS→LEGACY`; the migrated row stays
     inert. U4 never overwrites it; removing or replacing it is a separately approved U6 operation (**amended by
     U4-Q7, 2026-12-09**).
   - After a meaningful canvas write: `CanvasDocument` is the sole authority. Recovery is a compatible application
     rollback (canvas reads/writes kept), `MAINTENANCE` (read-only), or forward repair. No divergent legacy and
     canvas histories. Any reverse migration needs its own approved loss and conflict-resolution strategy.
6. Legacy tables, routes, React Flow and `@xyflow/react` are removed only in P5 with separate approval, after the Q6
   recovery check.

## 10. Reusable existing implementation

- P1: `node` kind, catalog, ports, `connection`, `canConnect`, `removeNodes`, `graphErrors` (becomes the connection
  rule set of the document validator), `drawNode`, icons, design tools in `Whiteboard`/`Tools`, `BoardApi`.
- P2: `fromSnapshot` (migration step 3 and legacy-version conversion), `canvasGraph`/`toSnapshotFromCanvas`
  (verification and the legacy read-only view), their tests.
- P3: flag plumbing pattern, `editSnapshot`, Connect panel, library placement CSS, the jsdom harness, the canvas-core
  colour fix (tutor-service runtime), the session mock fix.
- Engine: `Session` scene/edit pipeline, `startBoard`/`fromShot` (now run once per lesson), replay, export (fed from
  the document), `DocumentSync` (`apps/next-app/src/app/ui-v2/board-sync.ts`: autosave, retries, conflict) generalised from board to canvas.
- Service: guards, access client, store patterns (lock, compare-and-increment, receipts, pruning), deletion and
  reconciliation, grants and preflight, integration test harness.

## 11. Code and architecture that can eventually be removed (each with its own approval)

`Edits` overlay and script-derived scene rebuild (after migration), positional AI ids, `useDiagram` diagram paths and
`diagram-mapper` React Flow mapping, `project-canvas.*`, React Flow branches of `editor.tsx`, `@xyflow/react`, the P3
mode switch and Design stage, `/diagram` and `/board` project routes, then (last, after verification) the `Diagram*`
and `Board` project-scope data.

## 12. Phased implementation plan

| Phase | Scope | Data change | Size |
|---|---|---|---|
| U0 | Measurements and proofs, read-only: dev documents' compiled sizes and element counts, id collisions, overlaps, step-reveal equality, `previous` usage. Fix limits. | No | S |
| U1 | Contract (types, validator incl. semantics, canonical serialization, format ladder, fingerprint) in canvas-core, used by the service through its entry point; stable identities and reconciliation in the compiler (`u1-canvas-document-contract.spec.md`) | No | L |
| U2 | Engine on the document: `Session` holds a `CanvasDocument`; lessons compiled once on arrival; replay, AI edit of a lesson (recompile targeted owners with identity reconciliation, U1 §2), export from the document; one undo history | No | L |
| U3 | Diagram Service: additive migration (canvas tables, write-authority table and triggers, grants), `/canvas` routes and store, versions, deletion and reconciliation incl. worker table check, preflight; DB integration tests | Schema (additive) | L |
| U4 | Migration tool: dry-run, apply, verify, report; backup/restore runbook; rehearsal on a copy of dev data | Data (new tables only) | M |
| U5 | V2 workspace on `/canvas` behind `ARCHLOOM_CANVAS_DOCUMENT`: one canvas, one toolbar, library, Connect, unified history UI, viewer; no Design/Learn | No | M |
| U6 | Cutover and rollback rehearsal on a dev copy (all authority transitions, incl. refused post-write rollback); then dev cutover (approval) | Authority state changes | S |
| P4 / P5 | Parity acceptance, then retirement items (separate approvals) | — | — |

The uncommitted P3 tree is kept as is; its mode switch is not shipped. Overall: XL (about 3,500-5,000 lines incl.
tests, about 2-3 times P1-P3). The review findings G1-G6 and correction 5 add criteria to these phases, not a phase.

## 13. Measurable acceptance criteria

| ID | Criterion | Method |
|---|---|---|
| A1 | Migration of every dev project: 100% verification pass; zero dropped elements; ids, geometry (after recorded offset), connections, lessons, step order equal to legacy | Migration report + Jest on fixtures |
| A2 | Idempotent: second run changes nothing; changed legacy row after freeze is refused | DB integration test |
| A3 | Round trip: `parse(serialize(doc))` deep-equals for generated documents up to the limits (property test) | Jest |
| A4 | Mixed content: user drawing + AI lesson + components + connections + arrow from a lesson shape to a component, saved in one PUT, reload equal, renders | Browser + API |
| A5 | Stable identity: identities assigned once; picture insertion, part insertion/removal/reordering keep surviving ids; retired ids never reissued; connected arrows, groups, learner edits and reveal references handled per U1 §2-§3 | Jest (U1.6-U1.9) |
| A6 | Connection integrity: self-loop, duplicate, missing end or port refused by client and server (422) | Jest + routes spec |
| A7 | Undo/redo across human and AI changes in one history | jsdom |
| A8 | Atomic save and concurrency: two writers -> one 409 with `currentRevision`; Load latest / Keep mine; no partial document ever stored | DB integration + browser |
| A9 | Idempotent retry: lost response replays the receipt; reused key with a new body -> `IDEMPOTENCY_KEY_REUSED` | DB integration |
| A10 | Versions: create, list (incl. legacy architecture-only, labelled), preview, restore both kinds as specified | Browser + API |
| A11 | Viewer: read-only canvas, no write controls, PUT 403; revoked member: next request 403/404 | Browser + API |
| A12 | Private chat never present in any `/canvas` response or version; per-member chat unchanged | API + DB |
| A13 | Project deletion removes canvas rows with the tombstone in one transaction; reconciliation finds canvas-only orphans | DB integration |
| A14 | Backward compatibility: every format-ladder step upgrades fixtures; unknown newer format fails closed | Jest |
| A15 | Write authority: in every state only the allowed side writes, enforced by DB triggers from two service instances; `CANVAS→LEGACY` accepted before and refused after a meaningful canvas write; backup restore tested | DB integration + rehearsal log |
| A16 | No `apps/diagram-service` change outside the planned files; preflight passes with least privilege | CLI + preflight |
| A18 | Picture insertion changes no id outside the card (U0 D1: 286 → 0) | Jest + `tools/canvas-u0-measure.ts` rerun |
| A19 | Play reveals the static canvas layout step by step; equals export (U0 D2, U0-A) | Jest |
| A20 | Undo bounded by 100 entries or 32 MiB estimated, whichever first, measured as U1 §3 (U0 D3) | Jest |
| A21 | Export as drawn from the document incl. learner edits (MR6, U0 D4); Fit to video labelled, derived, unedited lessons only; export never writes the document or calls the AI | Jest + browser |
| A22 | Rendering and undo memory of a 40-lesson board in the browser within budget (deferred from U0, approved) | Browser heap in U5 |
| A23 | Lesson membership and semantics: items, `of`, `steps[].items`, `pictures`, links validated by the contract; no picture paths in items | Jest (U1.14) |
| A17 | V2 journey (empty workspace, create, select, Design and lesson on one canvas, share, history) at 1440/768/390, light/dark, matches V2 handoff; never lands on `/editor` | Browser screenshots |

### Criteria added by the U0 review (2026-12-08), by phase

| ID | Criterion | From |
|---|---|---|
| U1.15 | Re-measure the 40-lesson document on the real contract: UTF-8 bytes, gzip, parse + validate median and p95 | G1 |
| U2.B1 | Sequential benchmark of equivalent load work (parse, validate, resolve references, prepare scene) vs today's `Session.load` + `scene()`, median and p95; no speed claim before it | G2 |
| U2.P1-P6 | Playback: frame visibility, z-order, narration, animations, learner modifications, valid timeline references; export as drawn; Fit to video | G5, U0-A, U0-C |
| U2.M1 | Undo budget enforced and tested (U1 §3) | G6, U0-D |
| U3.W1-W5 | Write authority: table, triggers, transitions, new-project path, worker table check (§9) | Correction 5, MR11-MR13 |
| U4.V1-V3 | Migration verification over the final edited scene and all namespaces (§6) | G4 |
| A22 | Browser rendering and undo memory | G6, U0.12 |

## 14. Risks, limitations and complexity

- **Document size grows**: compiled lessons are larger than scripts. U0 measures; limits and possibly media
  externalization follow from data, not guesses.
- **AI edits of an existing lesson** change from "regenerate the script" to "replace the elements of the changed items"
  (owners in `of`). Touched elements of a targeted item are replaced and listed (undoable); decision Q3, U1 §3.
- **Rollback after cutover** cannot carry canvas-only content back to legacy formats (Q8 revised: no reopening
  after the first canvas write).
- **Document growth**: compiled lessons are 7-12× their scripts (U0). A 40-lesson document is **estimated** at
  ~832 KiB UTF-8 in the proposed shape (not yet the final contract; re-measured in U1.15), inside the 4 MiB cap.
- **Video export quality**: as-drawn pages fill 54-60% of a 16:9/9:16 frame vs 81-85% re-laid out (U0-C).
- **Load time**: today's per-load rebuild of 40 lessons takes 83-95 ms median (sequential). No comparison with the
  canonical load is claimed until U2.B1 measures equivalent work.
- **Freeze window**: legacy writes are refused during migration; local/dev only now, but the procedure is the same.
- **Shared code in the service**: the validator and migration run canvas-core in diagram-service (plain `tsc`). A U0
  probe showed canvas-core's entry point runs in the compiled service and needs `lib es2023` to typecheck; the
  dependency approach is decision U1-Q3, proven in U1.12.
- **Write authority** adds one small table and triggers (P-Q9); without it flags would be the only freeze (MR12).
- **Lesson replay equality**: exact for the 13 measured lessons; today's Play differs in the one real lesson (D2);
  full playback is verified in U2 (G5).
- Complexity XL; touches persistence, migration and concurrency: STRICT workflow, every phase separately approved.

## Decisions (approved 2026-12-08, with the developer's safeguards)

| ID | Decision | Safeguards that bind U1+ |
|---|---|---|
| Q1 | **Approved**: new `CanvasDocument`, `CanvasSaveOperation`, `CanvasVersion` | Legacy `Diagram` and shared `Board` persistence are transitional, not permanent parallel implementations. Private chat stays separate; no privacy or DB-security trade for fewer tables |
| Q2 | **Approved with safeguards**: compile lessons once into canonical elements | No duplicate authoritative visual. Keep semantic metadata, item identity, lesson structure, narration and motion for AI editing, context, animation and export. Prove removing scripts loses no supported capability. Stable ids assigned once; positional part indices must never shift identity |
| Q3 | **Approved with safeguards**: AI edits replace targeted items only | Define how human modifications, connections, animation references and semantic ids are preserved or deliberately replaced. Undoable; never silently discards unrelated user work |
| Q4 | **Conditional**: exact legacy replay reconstruction first | If impossible, report affected lessons and differences. Item-order fallback needs approval on U0 evidence; no silent degraded playback |
| Q5 | **Approved**: one recorded offset when overlap exists | Overlap detection includes lesson frames and occupied visual bounds. Same offset applied and verified on historical architecture versions. Relative geometry, ids, connections kept |
| Q6 | **Approved with safeguards**: scripts and `previous` items not in the canonical document | Preserved in the frozen migration source or an approved archive. Report exactly what is not represented. Before P5 deletes legacy storage, verify recovery data and capabilities are preserved |
| Q7 | **Approved with safeguards**: legacy versions as `LEGACY_ARCHITECTURE`, labelled, outside the 50 cap | Define numbering and total retention. Legacy restore never silently deletes AI components, drawings or lesson content; define and test connections, lesson membership and animation references. New `CANVAS` versions hold the complete document |
| Q8 | **Revised**: no automatic reopening of legacy writes after the first post-cutover canvas write | Rollback to legacy editing only before the first canvas write. After that `CanvasDocument` is sole authority: compatible application rollback, read-only maintenance or forward repair. No divergent legacy and canvas histories. Any reverse migration needs its own approved loss/conflict strategy |

### U0 decisions (approved 2026-12-08)

| ID | Decision |
|---|---|
| U0-A | Play uses the canonical layout and stable identities; no different scene on Play |
| U0-B | Semantic items kept for AI reasoning, follow-up edits, restyle and Fit to video; never a second visual; validated by the contract; usable by lightweight models |
| U0-C | Export as drawn by default incl. learner edits; Fit to video is a labelled derived presentation, unedited lessons only this milestone; scaling and camera framing for edited lessons; export never modifies the document, never discards edits silently, needs no AI call |
| U0-D | Initial engineering limits (not production guarantees): body 4 MiB, 10,000 elements, other measured limits, undo 100 entries or 32 MiB, 50 new versions plus preserved migrated history |

### Corrections from the U0 review (2026-12-08) and where they live

| # | Correction | Where |
|---|---|---|
| 1 | Identities assigned once; no positional shift between or within items; replacement semantics; tests for arrows, groups, learner edits, reveal references | U1 §2-§3, U1.6-U1.9 |
| 2 | One visual representation; semantics separate from geometry; semantics validated by the contract | §2, U1 §1 and §5 |
| 3 | Fingerprints: deterministic canonical editable fields; not security; no duplicate storage or table | U1 §4 |
| 4 | Shared contract through library entry points; dependency approach justified; compiled runtime proven; no rendering imports in the service | U1 §6, U1-Q3, U1.12 |
| 5 | Authoritative migration state with mutually exclusive write permissions; DB-level freeze; pre-write rollback possible with a migrated row; Q8 kept | §9, U3.W1-W5, U6 |
| 6 | Formal supersession and reconciliation | "Reconciliation" below; retirement spec marked inline |
| 7 | P1, P2, P3 kept; canvas-core fix its own checkpoint; no mixed commits | "Reconciliation" below |

### Open decision (U3)

| ID | Question | Recommendation |
|---|---|---|
| P-Q9 | Hold per-project write authority in a fourth small table `CanvasWriteAuthority` (state, base revision) with triggers, rather than in a column of `CanvasDocument` | Yes: the state must exist before and independently of the canvas row (FROZEN, pre-write rollback) |

### Mandatory architecture requirements (developer, 2026-12-08)

MR1 one shared platform-independent runtime validation contract; MR2 Nx boundaries, no browser rendering imports on the
server; MR3 prove compiled service runtime module resolution; MR4 explicit rules for deletion, grouping, duplication,
undo, lesson clearing, dangling references; MR5 `Session.clear()` and lesson regeneration never clear manual
architecture or drawings; MR6 replay and export from the canonical document incl. human edits; MR7 deterministic
rendering, stable component definitions; MR8 document security, live authorization, least privilege, optimistic
concurrency, idempotency, atomic saves; MR9 private chat isolation, membership-removal cleanup tracked; MR10 13.07a and
13.07b gates before final integrated acceptance; MR11 deletion and reconciliation cover all active and transitional
tables, older workers cannot run against the new schema; MR12 legacy write freeze at the DB (or equivalent) write
boundary before migration, flags alone insufficient; MR13 canonical and legacy visual writes never enabled together;
MR14 recoverable drafts, accurate save status; MR15 bounds on document size, SVG complexity, element counts, animation
work, undo memory, version storage; MR16 compatible with Redis caching, compositional motion, simulations, AI context,
MP4 export; MR17 reconcile with earlier approved decisions, DD1 amendments, P4/P5 parity and milestone numbering.

## Reconciliation with earlier decisions (MR17)

| Earlier decision | Status |
|---|---|
| Numbering: V2.03C; P0-P5 phases; U0-U6 inserted between P3 and P4 | Kept |
| DD1 amended to the single-editor decision (`v2.03-magic-canvas/overview.md`) | Kept; one document strengthens it |
| Retirement spec O2 "two documents", "no data migration", A15 "no new DB migrations", R13 "no Diagram Service change", "Diagram Service dependencies: none" | **Superseded** (marked inline) |
| Retirement spec P3 row, O4 Design mode tab, A6 and R14 mode switching | **Superseded**: one canvas, no modes |
| Retirement spec A5 "preserve all Diagram Service APIs ... Board documents" | **Amended**: preserved as transitional read-only sources until P5, not permanent parallel persistence |
| Retirement spec R6 autosave/conflict, R7 limits, R8 versions, R11 deletion, R15 no-op saves, R16 invalid data | **Kept, re-pointed to `/canvas`**; R7 limits replaced by U0-D; R8 adds legacy versions; R11 adds canvas tables |
| Retirement spec R10 canonical snapshot equivalence (P2) | Kept as migration verification (U4.V1) |
| P0, P4 parity matrix, P5 approval rules, R1-R5 component behaviour, R9 roles, R12 layout and themes, R17 landing, R18 reversible route switch, R19 platform-free core, R20 attribution and boundaries | **Kept** |
| IG1-IG3 (13.07a, 13.07b, port of the second-merged track) | Kept; required before final integrated acceptance (MR10) |
| P3 decisions Q2-Q4 (`p3-design-mode.spec.md`) | Superseded; P3 code kept, unshipped |
| P1 (`dbeb60e`), P2 (`04ad9b9`) local commits; uncommitted P3 tree | Preserved, not pushed |
| canvas-core design-tokens runtime fix (uncommitted `catalog.ts`) | Its own checkpoint; never committed with P3 or U work |

### Outstanding mandatory acceptance gaps

| Gap | Status |
|---|---|
| IG1 13.07a, IG2 13.07b, IG3 port | Not merged / not started |
| U05-D11 member-removal chat cleanup | Deferred; known security lifecycle limitation (MR9) |
| A22 browser rendering and undo memory | Deferred to U5 (approved) |
| O8 V2 preview gate before the P5 route switch | Open |
| P4 parity matrix on the one canvas | After U5 |
| P3 browser checks D2-D8, DV1 and `nx build next-app` | Not run; superseded with the mode design, not required |
| Commit decisions: P3 tree; canvas-core fix; push P1/P2 to PR #56; merge PR #56 | Pending, each separately |

## Out of scope

Simulation, images and media storage, component resizing, AI component items (later phases); Redis application
caching, deferred until the unified document migration and its reliability gates are complete (the document and
revision are its future key); real-time collaboration and incremental operations (format 1 keeps ids
stable and elements addressable so they can come later); sharding; any production or cloud database; P5 removals.
