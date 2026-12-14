# V2.03C-U2: The Magic Canvas engine on the canonical document (spec)

## Metadata

- Parent: `unified-canvas-document.spec.md` (§12 U2, §13 A5, A7, A19-A21, U2.B1, U2.P1-P6, U2.M1). Builds on
  `u1-canvas-document-contract.spec.md` (accepted 2026-12-08, `129a274`; §3 editing rules, §7 requirements, A4).
- Status: **IMPLEMENTED 2026-12-08, awaiting developer acceptance** (evidence §8, uncommitted). APPROVED 2026-12-08 with binding amendments (§7). STRICT workflow. No commit,
  push, merge, DB/route/host change, new dependency, paid AI call or U3 work is authorized.
- Size: L (about 1,200-1,700 lines including tests). Data change: **none**. Database, routes, persisted formats:
  **unchanged**. Archloom V2 host (`apps/next-app`): **unchanged** (it adopts the engine in U5 behind
  `ARCHLOOM_CANVAS_DOCUMENT`). No new dependency. No paid AI call in any check (fake streams and `rehearse`).

## Objective

The canvas engine keeps **one authoritative in-memory `CanvasDocument`**. An AI lesson is compiled once when it lands;
humans and AI change the same elements through the same operations; one bounded undo history covers both; Play and
export are built from the document as drawn, learner edits included; semantic items stay with their lesson. Rendering
(`frame.ts` `paint`, `Whiteboard` drawing and tools) is reused as it is.

## 1. Today (read 2026-12-08)

| Concern | Today | File |
|---|---|---|
| Authority | `diagrams: Source[]` (scripts) + `edits` overlay on positional ids; `scene()` rebuilds elements from scripts | `session.ts:106-176` |
| Lesson arrival | streamed into a `draft` (`build()`), shown step by step, planned, reviewed; then `paint()` rebuilds it from patched steps per picture batch | `session.ts:319-435`, `paint` `:440-468` |
| Human edits | `Whiteboard` calls `session.edit(allElements)` after every operation; `edit()` diffs into `over/added/removed/order` | `session.ts:139-146`, `Whiteboard.tsx:154-326` |
| Undo | `Whiteboard` refs `past/future` of whole `El[]`, 100 deep, human edits only; AI arrival and pictures are not undoable | `Whiteboard.tsx:61, 153-155` |
| Play | rebuilds the lesson under a temporary key so shapes animate again; learner edits hidden until it ends (U0 D2) | `session.ts:247-271` |
| Export | `film(FilmSource)` from scripts; learner edits never exported (U0 D4) | `timeline.ts:27-60`, `exporter.ts:19-59` |
| AI context | `board: latest.lesson.items` (script items, learner deletions ignored) | `session.ts:344` |
| Remove / clear | `removeLessons` filters by id prefix; `clear()` wipes messages, lessons **and learner drawings** (MR5 defect) | `session.ts:273-281` |
| Editing while AI works | disabled while `busy` (`editable = !readOnly && !session.busy`); `paint()` lands **after** busy, while the learner edits | `Whiteboard.tsx:64`, `session.ts:440-468` |

## 2. Design (reuse first)

### 2.1 One class on the document

`CanvasSession extends Session` (new `canvas-session.ts`). It replaces the base class's storage of lessons and only
that: `diagrams` and `edits` give way to `doc: CanvasDocument`. Everything else is inherited unchanged: streaming
(`read`, repair), narration timing (`hold`, `tick`, pause), memory and review, design reference, export messages.
`Session` gets **seams only** (no behaviour change, guarded by the existing `check-session` suite and the U1.10
golden): `protected` on the members the subclass needs, and the four points where a lesson is stored made overridable
(`land(draft)`, `lessonItems(key)`, `filmOf(keys)`, `persist()`). Legacy `Session` keeps today's behaviour until its
retirement (P5); hosts choose the class. No interface, factory or second renderer.

### 2.2 Scene and edits

- `scene()` is a projection: `frames` → `pages`, `elements` → `els` (same objects, no copy), plus the play state
  (§2.5). Cached per document object.
- `edit(els)` (the Whiteboard's existing call, unchanged) produces the next document and **normalizes** it in one
  place, so every tool follows U1 §3 without per-tool code:
  - removed ids leave `intro`/`show`; arrows bound to them detach; a removed `node` takes its connections (as P1);
  - an element that reuses an AI element's content under a **new** id (duplicate) loses `of` and `made`;
  - a group made by the learner never changes `of`; AI groups stay `<key>:<owner>`;
  - element order is the given order (z-order).
- Unchanged element objects are reused (structural sharing). Full `parseCanvasDocument` runs on every AI landing,
  before every save and in tests; drag moves are not re-validated per pointer event (U1.15: ~50 ms for 2,319
  elements is too slow per move). A save of a document that fails validation is refused and reported (MR14), never
  dropped.

### 2.3 AI lessons: compiled once, safe when late

- Streaming and preview stay as today: the draft is a **transient** builder lesson drawn as a preview layer, not part
  of the document, not undoable. Stop or a failed stream leaves the document untouched (partial is never a result).
- **Landing** (after footer, plan and review, exactly where `ask()` finishes today): new lesson → `compileLesson` at
  the place `below()` gives **at landing time**; edit of a lesson (`keep`) → `recompileLesson(doc, key, script,
  targets)` with `targets` = owners whose items changed (added, removed or different), so untargeted owners, learner
  elements and learner modifications on untargeted owners never change. One history entry. `REPLAY_NOT_EXACT` or
  `INVALID_RESULT` → nothing lands, the chat says so.
- **Late answers never overwrite newer state.** A generation records, at request time, a stamp of its base: the
  lesson's entry and the `made`/fingerprint state of its elements. If the stamp differs at landing (the lesson was
  edited, undone or removed meanwhile), the answer does not land; the chat keeps the text and says the lesson changed
  ("Ask again to redraw it"). Changes the learner made **before** asking are handled by U1 §3 (paired, replaced, listed).
- **Pictures** (`paint()`): each batch lands as `recompileLesson` targeting only the painted cards; a card whose
  elements the learner changed or deleted since painting started keeps its state and its picture is skipped (noted).
  Each landed batch is one history entry. Undo of a picture is an ordinary undo.
- The landed script is derived, in-memory state for the picture run only (G3, §7); it is never saved. A follow-up AI
  edit recompiles from the AI's new script, so it needs no stored script. `scriptOf(doc, key)` rebuilds a script from
  `header`, `items`, `steps[].items` and the footer's text elements (§2.6, Q2).
- Keys: a new lesson key is unique against the document **and** every history entry; a removed key is never reused.
  Identity counters never go back: restoring an entry keeps `next = max(current, restored)` per lesson (U1 A4).

### 2.4 One history (U1 §3, U2.M1)

New pure module `history.ts`: `push(doc)`, `undo()`, `redo()`, `clear()`. Entry cost = UTF-8 bytes of every element,
frame and lesson object new in that entry (not reference-equal to one in the previous entry, sizes cached in a
`WeakMap`) + 8 bytes per array slot; redo entries count. After each push: drop oldest while more than 100 entries
**or** more than 32 MiB (accounting per G4, §7). `CanvasSession` owns it; `Whiteboard` calls `session.undo/redo/checkpoint` when the session
has a history (its `past/future` refs stay for the legacy `Session`). A drag is one entry (checkpoint at pointer down,
as `remember()` does today). "Load latest" (U3) and a reload clear it.

### 2.5 Play from the document (U0-A, A19, U2.P1-P6)

- `filmOf(doc, key, speech)` (new, `timeline.ts`) builds today's `Film` (`pages, els, born, clips, shots`) from the
  document: pages = the lesson's frames; els = the lesson's elements **as they are now** (learner modifications kept)
  in document z-order; born = `intro` at the start, then each `steps[k].show` staggered as `film()` does; clips =
  `steps[].say`; shots = the frame holding each step's first shown element.
- Play on the canvas uses that `Film` in place: the session exposes `playing = { key, born, t0 }`; `Whiteboard`'s
  existing `bornAt` hook reads it, so the same ids animate again without temporary keys, and the camera follows
  `shots`. Elements of other lessons and the learner's own elements stay as they are. Learner elements **without**
  `of` stay visible **throughout** Play (U2-Q3 as changed by the approval, §7); scheduled annotations are future work.
- Because export uses the same `filmOf`, Play equals export by construction (tested).

### 2.6 Export (U0-C, A21)

- Default **as drawn**: `exporter` receives `filmOf(doc, key, speech)`; `frame.ts` draws it unchanged (scaling and
  camera framing as today). Export never writes the document and never calls the AI.
- **Fit to video** (labelled, derived): `bestFilm(scriptOf(doc, key), aspect)` = today's re-layout, offered only for
  an **unedited** lesson. Unedited (U1-Q2) = no element of the lesson added, removed, regrouped or reordered relative
  to its landing, and every `made` equals its fingerprint. The landing snapshot of `(ids, order, groups)` is kept in
  the lesson's history entry; after a reload, `scriptOf` round trip equality decides it (compile the rebuilt script
  and compare with the stored lesson; any difference = edited). When `scriptOf` cannot rebuild exactly it returns
  `undefined` and Fit to video is not offered (fail closed).

### 2.7 Semantic context for the AI (U1-Q1)

`lessonItems(key)` sends the lesson's `items` **as the document holds them now**: an item whose elements the learner
removed entirely is left out; others are sent unchanged. No learner geometry or private text goes to the model in U2
(see U2-Q4). The request format to `tutor-service` is unchanged.

### 2.8 Removing lessons and clearing (MR4, MR5)

- `removeLessons(keys)`: removes their frames, lesson entries and elements with `of[0]` in keys; learner elements and
  architecture stay; bound arrows detach; one history entry; keys never reused.
- `clear()` on `CanvasSession` = clear chat + remove all lessons, **never** learner drawings or architecture (fixes the
  MR5 defect for document hosts). A separate `clearCanvas()` (everything, confirmed by the host, undoable) exists for
  an explicit "Clear canvas" control (UI in U5).

### 2.9 Persistence in U2

`CanvasSession.persist()` writes `{ format: 1, ...document }` through `serializeCanvasDocument` and the chat
separately, to the host's `Store` under its own keys (`<storeKey>.canvas`, `<storeKey>.chat`), and reads them back
with `parseCanvasDocument`. Loading follows G1 (§7): absent → empty canvas; invalid, unsupported format or a storage
read failure → recoverable error state, original kept, automatic writes blocked. Hosts on legacy persistence (Archloom
V2 board rows) keep using `Session`; no legacy format is read or written by `CanvasSession` in U2 (the legacy
converter is U4). Server routes are U3.

## 3. Files

| File | Change |
|---|---|
| `libs/canvas-core/src/lib/session.ts` | seams only: `protected`, `land`, `lessonItems`, `filmOf`, `persist` hooks; no behaviour change |
| `libs/canvas-core/src/lib/canvas-session.ts` | new: `CanvasSession` (§2.1-§2.9) |
| `libs/canvas-core/src/lib/history.ts` | new: bounded history with cost estimate |
| `libs/canvas-core/src/lib/timeline.ts` | `filmOf(doc, key, speech)` |
| `libs/canvas-core/src/lib/compile.ts` | `scriptOf(doc, key)`; `changedOwners(oldItems, newItems)` |
| `libs/canvas-web/src/lib/Whiteboard.tsx` | history through the session when present; `bornAt` reads `session.playing` |
| `libs/canvas-web/src/lib/Tutor.tsx` | prop `document` picks `CanvasSession` (default off: today's behaviour) |
| `libs/canvas-web/src/lib/exporter.ts` | accepts a `Film` (as drawn) and an optional Fit-to-video source |
| `libs/canvas-core/src/lib/board.ts` | (amendment) `sentences` exported, so `filmOf` splits narration exactly as the builder did |
| `libs/canvas-core/src/lib/exportAsk.ts` | (amendment) optional `fit` on `ExportAsk` (type only; set by the U5 control) |
| `libs/canvas-react/src/lib/useSession.ts` | (amendment) optional session class, so `Tutor` can create a `CanvasSession` |
| tests | `check-canvas-session.spec.ts`, `check-history.spec.ts`, `check-play.spec.ts` (canvas-core); `check-export.spec.ts` (canvas-web) |
| `tools/canvas-u0-measure.ts` | U2.B1 load benchmark; U1.15 timings repeated |

Not touched: `apps/next-app`, `apps/diagram-service`, `apps/tutor-service`, `frame.ts` drawing, `document.ts` contract.

## 4. Acceptance criteria (DoD)

| ID | Criterion | Method | Target |
|---|---|---|---|
| U2.1 | Legacy `Session` unchanged: existing canvas-core, canvas-web, tutor-service, next-app suites; U1.10 golden | Nx targets | All pass |
| U2.2 | A streamed lesson lands once: document valid, ids `<key>:<n>`, preview never in the document, Stop leaves it unchanged | Jest, fake stream | Pass |
| U2.3 | AI edit recompiles only changed owners: untargeted owners and learner elements byte-identical; touched paired elements listed | Jest | Pass |
| U2.4 | Late answer refused: lesson edited, undone or removed during generation → nothing lands, chat says so | Jest | Pass |
| U2.5 | Pictures: each batch lands on its card only; a card changed meanwhile is skipped; picture undoable | Jest | Pass |
| U2.6 | Editing rules (U1 §3) via `edit()`: delete, delete group, group/ungroup, duplicate, z-order, connections | Jest | All rows |
| U2.7 | One history across human and AI changes (A7): undo/redo of lesson landing, picture, edit, remove lesson, clear | Jest + canvas-web | Pass |
| U2.8 | Identity across undo/redo/regeneration: counters never go back; removed keys never reused; restored ids not reissued | Jest | Pass |
| U2.M1 | History bound: 100 entries or 32 MiB (frames, lessons, redo counted), with measured cost on the 40-lesson document | Jest + tool | Enforced |
| U2.P1-P6 | Play from the document: frame visibility, z-order, narration, animation (`enter/move/anim/flow`), learner modifications, timeline references; equals `filmOf` | Jest | 12/12 fixtures |
| U2.9 | Unedited lesson: `filmOf` equals today's `film()` (same els, born, clips) and Play layout equals the static canvas (A19, U0 D2) | Jest | 12/12 |
| U2.10 | Export as drawn includes learner edits (A21, U0 D4); Fit to video only for unedited lessons; export writes nothing, calls no AI | Jest | Pass |
| U2.11 | `scriptOf` round trip: compile(scriptOf(lesson)) equals the stored lesson for 12/12 fixtures and the dev lesson; otherwise `undefined` | Jest | 12/12 |
| U2.12 | AI context: removed items absent, request format unchanged | Jest | Pass |
| U2.13 | `clear()` keeps learner drawings and architecture (MR5); `clearCanvas()` undoable | Jest | Pass |
| U2.14 | Persistence round trip through a `Store`; an invalid saved document is refused, chat kept | Jest | Pass |
| U2.B1 | Load benchmark of equivalent work (parse, validate, scene) vs `Session.load` + `scene()`, median and p95, sequential; U1.15 timings repeated, with the host load recorded | Tool | Reported; no speed claim beyond it |
| U2.15 | Lint, typecheck, no new warnings; no file outside §3 | Nx + `git diff --stat` | Pass |

Browser evidence (A17, A22) is U5, when a host adopts the engine; U2 is verified in Jest (node and canvas-web) on the
real classes with fake streams (see U2-Q1).

## 5. Requirements carried forward (not in U2)

| Requirement | Phase |
|---|---|
| Generation bound to the **server** revision; late answers across tabs and devices | U3 |
| Version restore keeps counters (`next = max`) and never reissues ids | U3 |
| Legacy board → document converter, verified over the final edited scene | U4 |
| Browser rendering and undo memory (A22); the 32 MiB estimate checked against heap | U5 |
| Archloom V2 adopts `CanvasSession` behind `ARCHLOOM_CANVAS_DOCUMENT`; Clear canvas and Fit to video controls | U5 |
| 3 skipped Diagram Service DB integration suites | U3 integration acceptance |

## 6. Risks

- Seams in `Session` touch the class every host uses: guarded by U2.1 (existing suites + golden), seams only.
- `scriptOf` depends on footer text being recoverable from its elements (the builder may wrap it into two lines):
  measured by U2.11; when not exact, Fit to video and post-reload pictures fail closed for that lesson (U2-Q2).
- Play by born-times on stable ids changes how the Whiteboard animates a replay; covered by U2.P and U2.9, visually
  confirmed in U5.
- Timings are host-sensitive (U1.15: p95 165 ms at load 14-16, 67.7 ms on rerun): U2.B1 records host load and makes
  no production claim.

## 7. Approval amendments (2026-12-08, binding)

Developer approval of 2026-12-08 (verbatim text in the U2 handoff). Where this section and §1-§6 differ, this section wins.

### Decisions

| ID | Outcome | What changes |
|---|---|---|
| U2-Q1 | Approved | Jest on the real classes, fake NDJSON streams, `rehearse`; no new dev app or route; browser acceptance in U5 |
| U2-Q2 | Approved with safeguards | Footer rebuilt from its text elements (rows joined by one space) and checked by recompiling; tests for empty, multiline, edited and deleted footers. Failure returns `undefined` and only disables what needs the script (Fit to video); AI edits use the AI's own new script, pictures the landed one. No format 2 without approval |
| U2-Q3 | **Changed** | Manual notes and drawings stay visible throughout Play by default (not hidden until hand-over). Export as drawn includes relevant manual content within the lesson's export scope (G5) |
| U2-Q4 | Approved | Bounded semantic items in today's request format; items whose elements are all deleted are left out; no learner notes, unrelated canvas content, chat or geometry. Semantic items do not yet reflect every human modification (a moved, restyled or re-worded card is sent as the AI made it); current-canvas context extraction is a later ARCHLOOM Brain milestone |
| U2-Q5 | Approved (transitional) | `CanvasSession extends Session` with the minimum seams; the document is the only visual authority; inherited code never maintains `diagrams`/`edits` for it (tested); one renderer, existing tools; retirement of legacy visual state recorded for P5 |

### G1 Safe document loading (replaces "refused document → start empty")

- Document absent (`getItem` → `null`): empty canvas, writes allowed.
- Invalid JSON, a refused document, `FORMAT_TOO_NEW` or a storage read failure: recoverable **error state**
  (`loadError`), the saved text is left untouched, and every automatic canvas write is **blocked** until a valid load or
  the host's explicit, authorized `recover()` (start empty and allow writes again).
- Chat is scoped independently: its own key and its own load state, under the same rule.
- Tests: failed parse, storage failure and unknown format followed by edits and autosave never overwrite the saved text.

### G2 Asynchronous AI safety

- A request records a **stamp**: the session epoch plus the object references of its lesson entry, frames and elements
  (immutable objects, so any change is a new reference; content equality is not trusted).
- The epoch is a monotonic counter raised by undo, redo, lesson removal, clear, Clear canvas, Stop and document
  replacement (load, recover). The ABA case (a lesson changes and returns to identical content) is refused because the
  references or the epoch differ.
- Lesson answers land only when the stamp still matches; pictures are checked per card before each batch and a batch
  never touches a card the learner changed since painting began (a drag in progress is a change). No locking or server
  coordination (U3).

### G3 Derived script cache

- The only cached script is the landed script of the picture run that follows a landing: one entry, never persisted,
  never read for drawing. It is dropped when the run ends, on undo, redo, lesson removal, clear, Stop, load and the
  next landing. Learner edits do not drop it, because every batch re-checks each card (G2). Anything else rebuilds with
  `scriptOf` (cheap: one builder run).

### G4 History and identities

- One history for human and AI changes; budget 100 entries **and** 32 MiB counted over past and redo entries.
- Accounting is exact over retained snapshots: every element, frame and lesson object and every array is reference
  counted across retained entries; its size (UTF-8 bytes of its JSON, cached in a `WeakMap`; arrays 8 bytes a slot) is
  added when first retained and removed when its last entry is evicted or a redo branch is discarded.
- Snapshots are never mutated (new objects for every change; tested by deep comparison before and after).
- A drag is one entry: `checkpoint()` at pointer down, the entry is taken lazily by the first edit that changes the
  document; a refused connection drops it (`discard()`).
- Identity: per-lesson counters only rise (`next = max(current, highest ever issued in this session)` whenever a
  snapshot is restored); lesson keys ever used in the session are never issued again, even after their entries are
  evicted. U3 records durable restore and identity safety across reloads and devices.

### G5 Playback and export

- One pipeline: `filmOf(doc, key, speech)` gives Play (in-app timing) and export the same elements, z-order, born order,
  narration and animations; learner modifications included.
- Export scope of a lesson (deterministic): its frames; its own elements (`of[0] = key`); every element without `of`
  whose bounding box intersects one of its frames (whole, even when it crosses the frame edge); every arrow or line
  without `of` bound (`start`/`end`) to an element in scope. Elements of other lessons are never included. Manual
  content is visible from the start. Order: document order.
- Fit to video: a labelled, derived re-layout offered only when the lesson is **proven unedited**, decided from the
  document alone (so reload, undo/redo and history eviction cannot make it unsafe): `scriptOf` succeeds, recompiling it
  at the lesson's origin gives the stored elements (content and order, ids mapped by position) and lesson, every
  `made` equals its fingerprint, and no manual content is in scope. Otherwise it is not offered.
- Export never writes the document and never calls the AI.

### Added acceptance rows

| ID | Criterion | Method |
|---|---|---|
| U2.G1 | Absent → empty; invalid / too new / read failure → error state, original kept, autosave blocked; `recover()` | Jest |
| U2.G2 | Stale answer and picture refused after edit, undo, redo, removal, clear, Stop, load; ABA case; drag vs picture | Jest |
| U2.G3 | Script dropped on every listed event; never persisted | Jest |
| U2.G4 | Budget with eviction and redo discard; exact accounting; snapshots unchanged; drag = one entry; counters/keys | Jest |
| U2.G5 | Play = export; manual content visible throughout and in scope; crossing objects; Fit to video eligibility after reload/undo/eviction | Jest |
| U2.Q2 | `scriptOf`: empty, multiline, edited, deleted footers | Jest |
| U2.Q3 | Manual objects visible during the whole Play | Jest |

## Decisions for review (answered in §7)

| ID | Question | Recommendation |
|---|---|---|
| U2-Q1 | Verify U2 in Jest on the real `CanvasSession` and `Whiteboard` wiring (fake streams, `rehearse`), with browser evidence in U5 when Archloom adopts it behind the flag; or add a dev-only browser harness now | Jest now, browser in U5: no UI or route change in U2 |
| U2-Q2 | `scriptOf` footer: rebuild from the footer's text elements (fail closed when not exact), or add the footer text to `Lesson` (contract format 2) | Rebuild, fail closed; revisit only if U2.11 shows misses |
| U2-Q3 | During Play, learner elements without `of` on the lesson's frames: appear at hand-over, or stay visible throughout | At hand-over: the lesson plays as taught, the learner's notes land on top |
| U2-Q4 | AI context: items only (deleted items removed), or also the learner's own text on the lesson's frames | Items only in U2; learner text needs a privacy decision |
| U2-Q5 | `CanvasSession extends Session` with seams, rather than editing `Session` in place for all hosts | Subclass: legacy hosts provably unchanged until U5/P5 |

## 8. Evidence (2026-12-08, uncommitted on `129a274`)

Implemented as §3 and §7. Checks are Jest on the real classes with fake NDJSON streams; no AI or network call. Files
with P3 hunks in the same working tree (kept apart, P3 patch saved outside the repo): `libs/canvas-web/src/index.ts`
(P3 only), `Tutor.tsx` and `Whiteboard.tsx` (P3 and U2). Untouched: `apps/*`, `document.ts`, `frame.ts`.

| ID | Evidence | Status |
|---|---|---|
| U2.1 | `nx run-many -t lint typecheck test` (6 projects, `--skip-nx-cache`): canvas-core 13 suites / 56 tests (after the U2.11 fix and the removal correction), canvas-web 2/2, tutor-service 33/33, diagram-service 405 passed (3 database suites skipped, as baseline), next-app 383/383 (P3 specs in the tree), canvas-react typecheck and lint; `check-session` and U1.10 golden digests unchanged (spec files untouched) | PASS |
| U2.2 | `check-canvas-session` "U2.2 a streamed lesson lands once…": ids `<key>:<n>`, valid document, preview and stopped or broken streams never in the document | PASS |
| U2.3 | "U2.3 an AI edit recompiles only the owners that changed…": untargeted card, link and learner note byte-identical; a learner move on an untargeted card kept; a targeted paired element replaced and the chat says so | PASS |
| U2.4 | "U2.4 / G2 a late answer never overwrites newer state": edit, undo, ABA, clear, load during a gated stream → document unchanged, chat note (except clear, which stops the answer). Acceptance correction (2026-12-08): "U2.4 / G2 removing the lesson an answer is changing": the request is cancelled through Stop's abort, the epoch moves on, the lesson is removed at once, manual drawings stay, the chat says why; delete → late answer and delete → undo → late answer (redo/undo again) never land or recreate the lesson, for a stream that stops and one that ignores cancellation; a late picture is refused after removal → undo, an unrelated lesson unchanged. Mutations (old wait-while-busy; no stop or epoch; no removal; no picture invalidation) each fail the test | PASS |
| U2.5 | "U2.5 / G2 / G3 pictures…": batches land per card, a card changed meanwhile is skipped and said, picture undoable, script dropped after the run | PASS |
| U2.6 | "U2.6 editing rules through edit()": delete, delete group, group/ungroup, duplicate, z-order, connections | PASS |
| U2.7 / U2.8 | "U2.7 / G4 one history…": undo/redo of landing, picture, edit, removal, clear; a drag is one entry; counters never go back; removed keys never reissued | PASS |
| U2.M1 | `check-history` (4 tests): 100 entries / 32 MiB with eviction and redo discard, exact accounting, snapshots unchanged; 40-lesson document (2960 elements, 998 KiB): 100 single-element edits retain 3.26 MiB estimated, 68 ms to record | PASS |
| U2.P1-P6, U2.Q3 | `check-play` "U2.P1-P6…" (12 fixtures) and `check-canvas-session` "U2.P / Q3 / G5 Play in place": same ids, z-order, narration, animation, learner modifications, manual objects visible throughout, Play equals export | PASS |
| U2.9 | `check-play` "U2.9": `filmOf` equals `film()` (els, born, clips, shots) 12/12 | PASS |
| U2.10 | `check-export` (canvas-web, 2 tests): a still from the drawn film, no network, document not written; `check-play` "G5 Fit to video eligibility" | PASS |
| U2.11 | `check-play` "U2.11 scriptOf round trip" 12/12 (lane and spoke links the builder draws itself are left out of the rebuilt steps). The dev lesson first failed closed (0/1): an edit's header `keep` draws earlier items from `previous`, which `scriptOf` did not rebuild. Fixed (items no step adds become `previous`); tool now 1/1 round trip and 1/1 unedited; regression test "U2.11 … header keep, previous" (fails without the fix) | PASS |
| U2.Q2 | `check-play` "U2.Q2 footers": empty, multiline, edited, deleted (edited and deleted → `undefined`, fail closed) | PASS |
| U2.12 | "U2.12 AI context": items whose elements are all gone left out; request format unchanged | PASS |
| U2.13 | "U2.13 clear keeps learner drawings and architecture; Clear canvas is undoable" | PASS |
| U2.14 / U2.G1 | "U2.14 / G1 persistence": round trip; absent → empty; invalid JSON, refused, too new and read failure → `loadError`, saved text never written over, `recover()` | PASS |
| U2.G2 | U2.4 and U2.5 tests (epoch + reference stamps; ABA; drag vs picture) | PASS |
| U2.G3 | U2.5 test (script dropped; never persisted: the store holds only `.canvas`, `.chat`, `.memory`) | PASS |
| U2.G4 | `check-history` and U2.7 test | PASS |
| U2.G5 | `check-play` "G5 export scope" (other lessons never, crossing objects whole, document order, deterministic) and "G5 Fit to video eligibility" (decided from the document alone) | PASS |
| U2.B1 | See below | REPORTED |
| U2.15 | 0 errors. Warnings: canvas-core 87 (baseline 92 at `129a274`), canvas-web 36 (P3 tree baseline 36); per file vs HEAD: `session.ts` 25 → 20, `timeline.ts` 1 → 1, `board.ts` 5 → 5, new U2 files 0. Typecheck passes for all 6 projects. Files: §3 only, plus the P3 hunks noted above | PASS |

**U2.B1 (tool `tools/canvas-u0-measure.ts`, dev `db.json` read only, `node --expose-gc`, sequential, 30 runs each).**
Runs 1-2 at host load averages 5.2-5.7 (1 min); run 3, after the U2.11 fix, at 11.0-12.6: CanvasSession 36.5 / 41.5 ms vs Session 35.2 / 39.3 ms (40 lessons), 0.9 / 1.2 vs 1.3 / 2.6 ms (dev).

| Work | Run 1 median / p95 | Run 2 median / p95 |
|---|---|---|
| 40 lessons, 2319 elements: `CanvasSession.load` (read, parse, upgrade, check) + `scene()` | 36.3 / 38.1 ms | 36.4 / 46.9 ms |
| same lessons: today's `Session.load` + `scene()` | 35.7 / 42.3 ms | 35.2 / 39.7 ms |
| dev lessons (1, 61 elements): `CanvasSession` | 1.0 / 1.7 ms | 1.0 / 1.1 ms |
| dev lessons: today's `Session` | 1.2 / 2.3 ms | 1.2 / 2.4 ms |
| U1.15 repeated: JSON.parse + `parseCanvasDocument` | 36.6 / 45.6 ms | 38.2 / 54.1 ms |
| U1.15 repeated: service `checkCanvasDocument` | 44.4 / 48.0 ms | 44.0 / 45.2 ms |
| U1.15 repeated: serialize | 51.6 / 57.1 ms | 51.4 / 54.6 ms |

Equivalent work costs about the same as today's load on this host; no speed claim beyond these numbers (one laptop,
shared load; U1.15 earlier p95 67.7 ms and 165 ms at load 14-16). Browser timings and memory: U5.

**Limitations.** No browser evidence (U5, per U2-Q1). `CanvasSession` is not wired into any host (`Tutor` prop
`document` defaults off). Removing any lesson while an answer streams stops that answer (G2: removal raises the epoch,
so it could not land anyway); a Play or an export still finishes before a removal.
