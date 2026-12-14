# V2.03C-U1: Canvas document contract, stable identities and lesson compiler (spec)

## Metadata

- Parent: `unified-canvas-document.spec.md`. Evidence: `u0-measurements.report.md` (accepted 2026-12-08).
- Status: **ACCEPTED 2026-12-08** for scoped local engineering completion (evidence in §12; local commit `129a274`, on
  the runtime fix `b85d7a5`). Performance provisionally accepted: repeat the U1.15 timings in U2; not a production guarantee. Approved
  2026-12-08 ("Final U0 Acceptance and U1 Implementation Approval"): U1-Q1 approved, Q2 approved with safeguards, Q3
  option A, Q4 approved with safeguards. The amendments in §11 **override** earlier sections where they differ.
  Implementation authorized for the U1 scope only. STRICT workflow.
- Size: L (about 1,300-1,800 lines including tests). Data change: **none**. Database, routes, UI: **unchanged**.
- No new dependency. No commit, push or merge without separate approval. P1, P2 and the uncommitted P3 tree are kept
  as they are; the canvas-core runtime fix stays its own checkpoint.

## Objective

```
   Human drawing      AI drawing      Components
            \             |             /
             one canonical document
        simple · semantic · serializable · editable
            /        |          |        \
        Render    Simulate    Animate    Export
```

U1 delivers the middle box as code: one platform-independent contract (types, validation, canonical serialization,
format ladder) used unchanged by the browser and the Diagram Service, and a lesson compiler that gives every AI
element a stable identity once and keeps it across supported edits. Nothing in today's product changes behaviour in
U1: the new code has no caller outside tests and one service-side wrapper until U2/U3.

## Scope

| # | Deliverable | File |
|---|---|---|
| 1 | Contract: types, `CANVAS_FORMAT = 1`, `CANVAS_LIMITS`, `parseCanvasDocument`, `serializeCanvasDocument`, `upgradeCanvasDocument`, `fingerprint` | `libs/canvas-core/src/lib/document.ts` (new) |
| 2 | Owner tag on drawn icons (data only; every existing reader ignores it) | `libs/canvas-core/src/lib/board.ts` (`put()`, ~5 lines), `shapes.ts` (`Icon.of?`) |
| 3 | `fromShot` option returning each part's owner; default output byte-identical | `libs/canvas-core/src/lib/elements.ts` |
| 4 | `compileLesson` (first compile) and `recompileLesson` (identity reconciliation, §2) | `libs/canvas-core/src/lib/compile.ts` (new) |
| 5 | Picture parts back from elements (for Fit to video and restyle, §5) | `compile.ts` |
| 6 | Service wrapper: contract result → service reason codes (used by U3 routes) | `apps/diagram-service/src/canvas-document.ts` (new) |
| 7 | Service compile settings for canvas-core (§6) | `apps/diagram-service/tsconfig.app.json` (`target es2022`, `lib ["es2023"]`, as tutor-service) |
| 8 | Tests | `libs/canvas-core/src/lib/check-document.spec.ts`, `check-identity.spec.ts`; `apps/diagram-service/src/canvas-document.spec.ts` |
| 9 | Re-measure on the real contract (G1) | `tools/canvas-u0-measure.ts` |
| 10 | Exports | `libs/canvas-core/src/index.ts` |

Out of U1: `Session` on the document, editor operations, undo budget, Play and export from the document (U2); tables,
routes, grants, write-authority state, deletion, reconciliation (U3); migration tool (U4); UI (U5).

## 1. Contract (`document.ts`)

```ts
export const CANVAS_FORMAT = 1;
export type CanvasDocument = { format: 1; elements: CanvasElement[]; frames: Frame[]; lessons: Lesson[] };
export type CanvasElement = El & {
  label?: string;                    // component instance name
  startPort?: "in" | "out"; endPort?: "in" | "out";
  of?: [lesson: string, owner: string]; // AI membership: lesson key and owner (item id, link, footer, page): compact
  made?: string;                     // fingerprint of the element as the compiler made it (§4)
};
export type Frame = { id: string; lesson: string; x: number; y: number; w: number; h: number; title: string;
                      paper?: string; glow?: string; wash?: string };
export type Lesson = {
  key: string; header: unknown; theme?: Theme; shape?: PageShape; held?: boolean;
  items: Item[];                     // semantic meaning, cleaned, WITHOUT picture paths (§5)
  pictures: string[];                // item ids whose picture is their path elements (§5)
  intro: string[];                   // element ids shown with the frames before the first step (title, furniture)
  steps: { say: string; items: string[]; show: string[] }[]; // narration, item ids it adds, element ids it reveals
  next: number;                      // identity counter of this lesson: never decreases, so no id is reused (§2)
};
export type Parsed = { ok: true; document: CanvasDocument } | { ok: false; reason: CanvasReason; at: string };
```

- **One rule set (MR1).** `document.ts` imports canvas-core's own `cleanItems` (item grammar) and `graphErrors`
  (P1 connection rules) instead of copying them. The browser and the service run the same function.
- **Platform-free (MR2).** `document.ts` uses no DOM, React, Node or package API. canvas-core's lint rule already bans
  every external import (`type:core`, `bannedExternalImports: ["*"]`); a U1 test also fails if canvas-core contains
  an import that is not relative.
- **Canonical serialization.** `parseCanvasDocument` returns a fresh object holding only known keys, in a fixed key
  order per type; `serializeCanvasDocument` is `JSON.stringify` of a parsed document. Equal documents give equal text
  (fingerprints, idempotency receipts).
- **Format ladder.** `upgradeCanvasDocument(value)` applies `UPGRADES[n]` (pure functions) up to `CANVAS_FORMAT`,
  then parses. Format 1 has none; a newer format is refused with `FORMAT_TOO_NEW` (service: 503, as today).

### Validation rules

| Group | Rule | Reason |
|---|---|---|
| Shape | Exactly `format, elements, frames, lessons`; arrays | `INVALID_DOCUMENT` |
| Format | Integer ≥ 1; greater than `CANVAS_FORMAT` | `INVALID_DOCUMENT` / `FORMAT_TOO_NEW` |
| Keys | Element keys ⊆ `El` keys ∪ `label, startPort, endPort, of, made`; frame and lesson keys exact | `UNKNOWN_FIELD` |
| Kinds | `type` ∈ the 12 kinds; `font`, `enter`, `dash`, `rough` from their unions; `anim.kind` from `Anim`; `move.v` from `VERBS` | `UNSUPPORTED_KIND` |
| Numbers | Finite, \|n\| ≤ 1e7; `w, h ≥ 0`; `opacity` 0-100 | `INVALID_NUMBER` |
| Strings | id 64, say 2,000, text 12,000, other 4,000, `d` 4,000, `made` exactly 8 hex | `LIMIT_EXCEEDED` / `INVALID_DOCUMENT` |
| Identity | Element and frame ids unique across the document; lesson keys unique; item ids unique within a lesson | `DUPLICATE_ID` |
| References | `start`/`end` name an existing element; `frame.lesson` and `of[0]` name a lesson; every `intro`/`show` id exists; each element appears in at most one `intro`/`show` of its lesson | `DANGLING_REFERENCE` |
| Semantics | `items` equal `cleanItems(items)` (the grammar is idempotent on stored items) and carry no `pic`; `of[1]` is an item id of that lesson, `link:<from>><to>` of one of its links, `footer`, or `page<n>` of one of its frames; `steps[].items` and `pictures` are item ids of that lesson; a link's `from`/`to` are item ids | `INVALID_SEMANTICS` |
| Counter | `next` > every numeric suffix of that lesson's new-scheme ids (`<key>:<n>`) | `INVALID_DOCUMENT` |
| Connections | Arrows between two `node`s obey `graphErrors` (no self-loop, no duplicate directed pair, ports `out`→`in`); ports only on arrows whose end is a `node` | `INVALID_CONNECTION` |
| Limits | Body 4 MiB (service); 10,000 elements; 600 frames; 40 lessons; 24 steps; 8 items per step; 1,000 ids per `show`; 2,000 points; 500 nodes; 2,000 connections; generic JSON depth 32 / 64 keys | `LIMIT_EXCEEDED` |

Evidence for the semantic rule (2026-12-08, read-only check): `cleanItems` returns the stored items unchanged for
12/12 fixtures, and the largest style uses 10 slots, inside the 12 `cleanItems` accepts. U1.14 keeps this as a test.

## 2. Stable identities

### Namespaces (one id space per document, disjoint by construction; the validator still checks uniqueness)

| Object | Id form | Source |
|---|---|---|
| AI element, compiled after U1 | `<lessonKey>:<n>` (n from the lesson's `next`) | `compileLesson` |
| AI element, migrated (U4) | `<lessonKey>p<page>-<index>` (today's id, frozen) | Legacy board |
| Learner element | `e<time36><n>` (`newId`, `elements.ts:66`) | Editor |
| Component instance (P1), learner connection | UUID (`crypto.randomUUID`) | Editor |
| Migrated architecture node / edge | Its snapshot UUID | Legacy diagram |
| Frame | `<lessonKey>:frame<p>` | Compiler |
| Lesson key | Base-36 time (`Date.now().toString(36)`) | Session |

`:` appears only in compiler ids and frame ids, `p<n>-` only in legacy AI ids, UUIDs have a fixed 36-character form,
learner ids have neither `-` nor `:`. Unknown forms are allowed (ids are opaque) but must be unique.

### Assignment and reconciliation

- **First compile** (`compileLesson`): every part gets `<key>:<n>` in drawing order; `next` = number of parts. The
  order only decides the first numbers; it is never used again to find an element.
- **Any later compile of an existing lesson** (AI edit, picture painting, restyle) runs `recompileLesson(old, items)`:
  it builds the new parts, then pairs each new part with an existing element **only within the same owner**:
  1. **Same content**: same `type` and same content signature (`text`; `d`; `anim` kind and fields; `component`;
     `cells`). Identical twins pair in their existing order.
  2. **Sole survivor**: for structural kinds (`rect, ellipse, diamond, arrow, line, text, table, note`), if exactly
     one unpaired old and one unpaired new element of that kind remain in the owner, they pair (a renamed card keeps
     its title and frame ids).
  3. **Same place**: remaining structural elements of one kind pair one-to-one by greatest box overlap, only when the
     overlap is at least half of the smaller box.
  4. **Otherwise no pairing.** `path` and `anim` pair **only** by rule 1: a new picture never inherits an old icon's
     or picture's ids.
- A paired element keeps its id; its compiled fields are replaced (rules in §3). An unpaired old element is
  **retired**: removed, and its id is never issued again. An unpaired new element gets `<key>:<next++>`.
- Owners not targeted by the operation are not recompiled at all: their elements, ids, groups and bindings are
  untouched by construction.

### Replacement semantics

| Change | Result |
|---|---|
| Picture inserted on a card | The icon's paths are retired; the picture's paths get new ids; the card's frame and text keep theirs (rule 1/2); no other owner changes |
| Part inserted (e.g. a list point) | Existing points pair by content and keep ids; the new point gets a new id |
| Part removed | Its element is retired; its id is never reused |
| Parts reordered | Pairing is by content, so ids follow their objects; z-order follows the new compile |
| Card text edited by the AI | Rule 2 or 3 keeps the text element's id |
| Item regenerated or restyled | All pairing rules apply per owner; elements that cannot be paired are retired and new ones issued |
| Item deleted by the AI | All its elements are retired |
| Legacy (migrated) lesson recompiled | Same rules: legacy ids survive where paired; new parts use `<key>:<n>` with `next` starting above the lesson's legacy part count |

Effects of retiring an element: arrows bound to it detach (arrow kept, `start`/`end` cleared) and are listed in the
operation result; its id leaves `intro`/`show`; a learner group containing it simply loses that member.

## 3. Editing rules (MR4, MR5; operations implemented in U2, invariants validated here)

| Operation | Rule |
|---|---|
| Delete element | Bound arrows detach; its id leaves `intro`/`show`; a `node` deletes its connections (P1 `removeNodes`) |
| Delete group | Deletes every member (today's eraser) |
| Group / ungroup | AI groups are `<lessonKey>:<owner>` (derived from `of`, stable); learner groups get `newId()` names; grouping never changes `of` |
| Duplicate | New ids; `of` and `made` dropped (a copy is the learner's own); groups renamed; `start`/`end` remapped when both ends are copied, else detached |
| AI edit of a lesson (Q3) | Only targeted owners are recompiled (§2). A paired element the learner had touched (`made` ≠ current fingerprint) takes the new compiled content and is listed in the result ("your changes to X were replaced"); learner-assigned groups on it are kept. One undo step. Untargeted owners and learner elements never change |
| Reveal references | Paired ids keep their place in `show`; retired ids leave it; new ids join the step that adds their item (or the targeted step) |
| Remove lesson | Removes its frames, its `lessons` entry and elements whose `of[0]` is that key; learner elements and architecture stay; bound arrows detach |
| Clear (today `Session.clear`) | Split: "Clear chat" (messages only, never the document) and "Remove lessons" (above). No operation removes elements without `of` except an explicit, confirmed, undoable "Clear canvas" (MR5) |
| Undo / redo | One history of whole documents with structural sharing (unchanged element objects are reused, not copied); an AI lesson arrival is one entry; "Load latest" clears the history |

### Undo budget: measurement and enforcement (U0-D)

- Each history entry records its **estimated cost** = UTF-8 bytes of the serialized form of every element object that
  is new in that entry (not reference-equal to an object in the previous entry) + 8 bytes per array slot. Sizes are
  computed once per element object and cached in a `WeakMap`, so the cost is proportional to what changed.
- After each push: drop oldest entries while there are more than 100 **or** the running total exceeds 32 MiB.
- The estimate is checked against real browser heap in U5 (A22); the 32 MiB is an engineering limit, not a guarantee.

## 4. AI element fingerprint (`made`)

- `fingerprint(el)`: canonical JSON with **sorted keys** of the editable fields only: `type, x, y, w, h, points,
  text, size, font, bold, center, cells, d, tx, ty, s, stroke, fill, width, dash, rough, round, opacity, start, end,
  flow, anim, move, enter, component, label, startPort, endPort`; numbers rounded to 0.001 world units; then 32-bit
  FNV-1a as 8 hex characters. Excluded: `id, seed, group, of, made`.
- Purpose: tell "the learner changed this AI element" (`made` ≠ fingerprint) for the Q3 notice. **Not a security
  mechanism**: a collision only means one missed notice. Stored on the element; no other table or copy.

## 5. Semantic items (U0-B)

- `items` are the lesson's cleaned AI items (`lesson.items` today): titles, subtitles, ideas, tags, tones, slots,
  links, list points, motion recipe names. They hold **no geometry beyond the layout slot (`at`) and no picture
  paths**: a painted card's picture lives only in its `path` elements, and the card's id is listed in `pictures`.
- They are never drawn. Uses: AI follow-up edits and restyle (`previous` context, as today), Fit to video (a derived
  presentation built from items, never saved into the document), and compact context for lightweight models (items
  + `of` give a geometry-free view: ~1 KiB per lesson measured in U0).
- `pictureOf(lesson, itemId, elements)` rebuilds a `PicPart[]` from that owner's `path` elements (`d`, `stroke` →
  `color`, `fill`, `move`) when Fit to video or restyle needs it. Test: equals the original picture.

## 6. Dependency approach for the service (U1-Q3) and runtime proof (MR3)

Evidence gathered 2026-12-08 (temporary probe, removed):

| Fact | Evidence |
|---|---|
| The service already uses three libraries through their public entry point by relative path: `libs/diagram-access/src`, `libs/service-auth/src`, `libs/notification-events/src` | `access-config.ts:5-7`, `guards.ts:3-5`, `deletion-record.ts:4` |
| Nx records those as project dependencies of diagram-service (and canvas-core already, via a spec) | `nx graph` export: `diagram-access, service-auth, canvas-core, notification-events` |
| The boundary rule rejects such an import unless annotated; the service annotates each line with its documented reason | Probe: `@nx/enforce-module-boundaries` error; existing lines carry `eslint-disable-next-line ... -- Runtime TypeScript output uses relative workspace imports.` |
| canvas-core's entry point, compiled by the service's own tsconfig, **runs** in Node | Probe printed `ok 63 1` (`playBoard`, `fromShot`, `cleanItems`) |
| It does not typecheck under the service's current `lib` (needs ES2022/2023: `Object.hasOwn`, `findLast`); no DOM types were needed | Probe: 6 × TS2550 |

| Option | For | Against |
|---|---|---|
| **A. Entry-point relative import** `../../../libs/canvas-core/src` + service `lib es2023` | The service's own established, runtime-proven pattern; smallest change; Nx graph sees the dependency | Lint boundary check is annotated off on that line (same as the three existing libraries) |
| B. `@nx-learning/canvas-core` alias + build diagram-service with `NxAppWebpackPlugin` (the `express-api` precedent) | Supported Nx entry point, lint enforced without annotation | Changes how the persistence service is built and started (3 entry points, generated Prisma client, `dist` paths used by the worker and launcher); leaves mixed styles unless all four libraries move together |
| Rejected: path rewriting or runtime path registration | — | New dependency or unsupported runtime hook |

**Recommendation: A for this milestone**, compensated by tests: the service imports canvas-core only through
`libs/canvas-core/src` (never a deep path), canvas-core has no non-relative import, and diagram-service never imports
`canvas-web`, `canvas-react` or any rendering package (file scan). B is recorded as one later hardening item for all
four libraries together. The developer decides (U1-Q3).

Proof in U1 (U1.12): `nx run diagram-service:build`; `node -e` loads `dist/apps/diagram-service/src/canvas-document.js`
and validates a compiled fixture, printing `ok`; `diagram-service:typecheck`, `lint` and its jest test pass.

## 7. Requirements recorded for later phases (not implemented in U1)

| From | Requirement | Phase / criterion |
|---|---|---|
| G2 | Sequential load benchmark of equivalent work (parse, validate, resolve references, prepare scene) vs today's `Session.load` + `scene()`; median and p95 | U2.B1 |
| G5 | Full playback: frame visibility, z-order, narration, animations, learner modifications, valid timeline references; export as drawn and Fit to video | U2.P1-U2.P6 |
| G6 | Undo budget enforced (§3); browser check | U2.M1, U5/A22 |
| G4 | Migration verification on the final edited scene, learner-added objects, nodes, connections, frames, semantic references and namespaces; no silent collision or loss | U4.V1-U4.V3 |
| U1-Q1 | AI context (prompts, follow-up edits) built from the current document, human modifications included | U2/U3 |
| U1-Q2 | Lesson edit detection for AI replacement safety and Fit to video: deletions, additions, grouping, ordering, not only `made` | U2 |
| U1-Q4 | Counters never go back across undo, redo, version restore; removed lesson keys never reused; generation bound to its base revision, late answers refused | U2 (undo), U3 (versions, generation) |
| Approval | Undo budget counts frames, lesson metadata and redo entries as well as elements | U2.M1 |
| Approval | AI regeneration keeps learner-made objects, learner modifications on untargeted owners and valid relationships | U2 |
| Correction 5 | Per-project visual write authority in the database (legacy active / migration frozen / canvas active / maintenance), mutually exclusive; pre-write rollback stays possible with a migrated row | U3, U6 (parent §9) |

## 8. Acceptance criteria (DoD)

| ID | Criterion | Method | Pass |
|---|---|---|---|
| U1.1 | Contract exported from canvas-core; no non-relative import in canvas-core | Jest (file scan) + typecheck | 0 |
| U1.2 | Every compiled fixture (12), a compiled copy of the dev lesson shape and the 40-lesson document parse `ok` | Jest | 100% |
| U1.3 | Each rule in §1 refuses its case with its reason and path (≥ 30 cases: one per row and limit) | Jest | All |
| U1.4 | Round trip: `parse(serialize(d))` deep-equals `d` for 500 seeded random valid documents; serialization stable | Jest (seeded generator, no dependency) | 500/500 |
| U1.5 | Format ladder: format 1 identity; 2 → `FORMAT_TOO_NEW`; non-integer → `INVALID_DOCUMENT` | Jest | Pass |
| U1.6 | **Picture insertion** (real picture): no id outside the card changes; the card's frame and title keep ids; icon parts retired; picture parts new | Jest, 8 fixtures + tool rerun | 0 outside changes (U0: 286) |
| U1.7 | **Part insertion, removal, reordering** inside one item: surviving parts keep ids; removed ids never reissued; reordered ids follow content | Jest | Pass |
| U1.8 | **Unaffected items and group membership**: untargeted owners byte-identical; AI groups derived from `of`; a learner group keeps its other members | Jest | Pass |
| U1.9 | **Connected arrows, learner modifications, reveal references**: a learner arrow bound to a surviving element stays bound, to a retired one detaches and is listed; touched elements detected by `made` and listed; `intro`/`show` updated as §3 | Jest | Pass |
| U1.10 | Default `fromShot` byte-identical before and after for all fixtures (today's Session, `film()` and saved edits unaffected) | Jest (golden from the base commit) | Identical |
| U1.11 | `compileLesson` reveal exact and equal to `film()` order, 12/12 fixtures | Jest | 12/12 |
| U1.12 | MR3 runtime proof (§6) | Build + `node -e` | Prints `ok` |
| U1.13 | Fingerprint: stable across key order and float noise below 0.001; changes on any editable field; ignores `id, seed, group, of, made` | Jest | Pass |
| U1.14 | Semantic rules: items idempotent under `cleanItems`; no `pic` in items; `pictureOf` equals the original picture; every `of`, `steps[].items`, `pictures` reference valid | Jest | Pass |
| U1.15 | Re-measure on the real contract (G1): UTF-8 bytes and gzip of the 40-lesson document; parse + validate median and p95 (sequential) | Tool | Reported; ≤ 4 MiB; validate p95 < 100 ms |
| U1.16 | No regressions: canvas-core, canvas-web, tutor-service, next-app, diagram-service suites; typecheck; lint at baseline | Nx targets | All pass, no new warnings |
| U1.17 | No database, route, UI or saved-data change | `git diff --stat` paths | Only the files in Scope |

## 9. Risks

- Owner tagging touches `put()` in the builder every lesson uses; guarded by U1.10 and the existing `check-*` suites.
- A4 is deliberately strict: a renamed card title gets a new id (it is not the owner's only text). Cost: a learner change
  to that title is replaced and listed, which §3 does anyway; a binding to it would detach (arrows bind to card outlines,
  which keep their ids by rule 1).
- `of` and `made` add bytes per element; U1.15 measures them on the real contract.
- Option A keeps the boundary check annotated off for one more library, compensated by U1 tests (§6).

## 10. Reconciliation (MR17)

Recorded in the parent spec ("Reconciliation with earlier decisions") and applied to `unified-canvas-retirement.spec.md`
(superseded parts marked inline). U1 changes none of P0, P4, P5, DD1, IG1-IG3, the security, accessibility and visual
parity requirements.

## 11. Approval amendments (2026-12-08, binding)

### A1 Pictures (U1-Q1)

- A picture part is marked explicitly at compile time: its element carries `of: [lesson, item, "pic"]` (the builder
  tags the picture's `Icon` with `pic`). Decorative pieces (card shadow, tab, pill: `deco`) and icon parts are never
  marked, so `pictureOf` reads only the illustration, never by guessing from geometry.
- `pictureOf(document, lesson, item)` returns the parts (`d`, `stroke` → `color`, `fill` unless transparent, `move`) in
  element order. It returns `undefined` when the parts no longer share one transform (`tx`, `ty`, `s`): a learner moved
  or scaled one part, which a `PicPart[]` cannot express, so U2 keeps that card as drawn. Moving or scaling the whole
  picture is supported (re-fitted to the card).
- AI context in U2/U3 must describe the current document, including human modifications (recorded in §7).

### A2 Fingerprint (U1-Q2)

- Canonicalization: the editable fields of §4 only; keys sorted at every level; `undefined` dropped; numbers
  `Math.round(v * 1000) / 1000` with `-0` written as `0`; strings as `JSON.stringify` writes them; then FNV-1a 32 over
  the UTF-16 code units, 8 lowercase hex. Tests cover a change above 0.001, a change below it, the rounding boundary
  (`0.0004` vs `0.0006`), key order and every excluded field.
- `made` only answers "was this element changed". Lesson-level edit detection for AI replacement safety and Fit to
  video (deletions, additions, grouping, ordering) is U2 editing behaviour, recorded in §7. No table, no copy.

### A3 Dependency (U1-Q3)

Option A as §6: entry-point relative import (`libs/canvas-core/src`, never a deep path), service `target es2022`,
`lib ["es2023"]`, no new library, dependency or build change. U1.12 (compiled Node run) plus typecheck, lint and a file
scan for deep and rendering imports. The canvas-core design-tokens runtime fix stays a separate checkpoint.

### A4 Identity reconciliation (U1-Q4): replaces §2 rules 1-4

Pairing happens only inside one owner (`of[1]`), so no object of another item can ever inherit an id. Inside an owner:

1. **Unique content.** A new element pairs with an old one when their content signature (type plus `text`, `d`,
   `anim`, `component`, `cells`; plus `fill` for `rect`, `ellipse`, `diamond`) occurs **exactly once** among the
   owner's old elements and exactly once among its new ones. Identical twins (a signature occurring twice) never pair.
2. **Single role.** For `rect, ellipse, diamond, arrow, line, text, table, note`: when the owner has exactly one
   element of that kind before and exactly one after, they pair (a link's arrow, a card's only outline).
3. **Otherwise no pairing**: old elements are retired (never reissued), new ones get `<key>:<next++>`. Position and
   overlap are never used; `path` and `anim` pair by rule 1 only.

Fail closed: a compile whose step-by-step reveal differs from the final layout returns `REPLAY_NOT_EXACT` and changes
nothing; there is no partial result. A step the builder refuses is reported (`dropped`), as today.

Integration requirements for U2/U3 (recorded in §7): identity counters never go back (undo, redo and version restore
carry `next = max(current, restored)` per lesson); a removed lesson's key is never reused; an AI generation is bound to
the document revision it started from and a late answer on a changed lesson is refused, never applied over newer state.

### A5 Validation coverage (extends U1.3)

Required and permitted fields per kind; nested checks of headers (bounded JSON), items, points, tables, styles, motion
(`anim` by `cleanAnim` idempotence, `move` by its exact shape); owner and reveal references; unique ids per namespace
(elements and frames, lessons, items per lesson); identity counters non-negative safe integers; well-formed Unicode and
UTF-8 byte limits; SVG path syntax (the builder's command alphabet, finite numbers, bounded length and points); malformed
and over-complex input refused; serialization refuses invalid input instead of dropping it. Realistic documents and
adversarial documents at and just past each limit.

| Kind | Required beyond the common fields | Permitted |
|---|---|---|
| `rect, ellipse, diamond, note` | — | `text, center` |
| `text` | `text` | `center` |
| `table` | `cells` | `text, center` |
| `arrow` | `points` (≥ 2) | `start, end, flow, startPort, endPort` |
| `line` | `points` (≥ 2) | `start, end` |
| `draw` | `points` (≥ 1) | — |
| `path` | `d, tx, ty, s` | `move` |
| `anim` | `anim` | — |
| `node` | `component` | `label` |

Common: required `id, type, x, y, w, h, seed, stroke, fill, width, dash, rough, round, opacity`; permitted `group,
enter, of, made, size, font, bold` (the editor gives every new shape the pen's `font` and `size`, and a restyle spreads
them onto any selected shape, `Whiteboard.tsx:298, 304`).

### A6 Owners and steps

Owners: an item id, `link:<from>><to>`, `footer` (the footer is not a stored item: `cleanItems` refuses footers), or
`page<n>` (title, lane panels and other page furniture of frame n). `steps[].items` lists the owners a step added
(items, links, footer). Groups made by the builder become `<lessonKey>:<owner>` (suffix `.<k>` when one owner has more
than one group), unique per document.

## Decisions (approved 2026-12-08, see §11)

| ID | Question | Recommendation |
|---|---|---|
| U1-Q1 (approved) | Semantic items validated by the existing item grammar (`cleanItems` idempotence) plus membership rules; stored without picture paths, with `pictures` naming painted cards | Yes: one grammar, no duplicate visual |
| U1-Q2 (approved, A2) | `made` fingerprint as in §4 (canonical editable fields, 0.001 rounding, FNV-1a 32-bit, not security, stored on the element) | Yes |
| U1-Q3 (option A) | Service dependency: option A (entry-point relative import, as the service does for three libraries, plus `lib es2023`) now, option B later for all four libraries | A, with the §6 compensating tests |
| U1-Q4 (approved, A4) | Fail closed: a lesson whose reveal is not exact fails compile (`REPLAY_NOT_EXACT`); ambiguous identity pairing issues new ids, never reuses | Yes |

## 12. Implementation evidence (2026-12-08, uncommitted)

Files: new `libs/canvas-core/src/lib/document.ts` (contract, validator, serializer, format ladder, fingerprint),
`compile.ts` (compileLesson, recompileLesson, pairOwner, pictureOf), `check-document.spec.ts` (11 tests),
`check-identity.spec.ts` (9 tests), `apps/diagram-service/src/canvas-document.ts` + `.spec.ts` (3 tests). Edited:
`board.ts` (owner and picture tagging of builder icons), `shapes.ts` (`Icon.of?`, `Icon.pic?`), `elements.ts`
(`fromShot` optional `from` out-list), canvas-core `index.ts` (2 exports), `apps/diagram-service/tsconfig.app.json`
(`target es2022`, `lib es2023`), `tools/canvas-u0-measure.ts` (U1.15 section).

| DoD | Evidence | Status |
|---|---|---|
| U1.1 | file scan test; canvas-core lint (boundaries, `bannedExternalImports`) and typecheck pass | PASS |
| U1.2 | 12/12 fixtures, dev lesson shape (61 elements) and 40-lesson document parse `ok` (codereel: 1 step dropped by the builder, as today) | PASS |
| U1.3 | 61 refusal cases, each with reason and path; motion recipes through the animation grammar | PASS |
| U1.4 | 500/500 seeded documents round trip; serialization stable | PASS |
| U1.5 | format 1 identity, 2 → `FORMAT_TOO_NEW`, non-integer → `INVALID_DOCUMENT` | PASS |
| U1.6 | 8/8 cards with a real picture: 0 ids outside the card change (legacy positional ids: 286, tool G3 line) | PASS |
| U1.7 | insert, remove, reorder parts: survivors keep ids, removed ids never reissued | PASS |
| U1.8 | untargeted owners byte-identical; AI groups `<key>:<owner>`; learner group keeps members | PASS |
| U1.9 | bound arrow stays bound / detaches and is listed; learner-touched elements listed via `made`; reveal updated | PASS |
| U1.10 | `fromShot`, `film()` and scene digests of every fixture equal the golden captured before any U1 edit | PASS |
| U1.11 | reveal exact and equal to `film()` order, 12/12 | PASS |
| U1.12 | `nx run diagram-service:build`; compiled `node -e` printed `ok 50 17333 503 FORMAT_TOO_NEW` | PASS |
| U1.13 | stable across key order and noise < 0.001; changes on every editable field; ignores `id, seed, group, of, made` | PASS |
| U1.14 | items idempotent under `cleanItems`, no `pic` in items; `pictureOf` equals the original picture, decoration never; references valid | PASS |
| U1.15 | 40 lessons, 2319 elements, 93 frames: UTF-8 791.6 KiB (gzip 112.1 KiB; `of` + `made` 86.4 KiB) ≤ 4 MiB. Sequential 30 runs: parse + validate median 51.7 ms, p95 67.7 ms; service check median 58.2 ms, p95 60.8 ms; serialize median 70.6 ms (an earlier run on a host at load 14-16 gave p95 165 ms: timings are host-sensitive, re-measure in U2) | PASS |
| U1.16 | lint + typecheck + test: canvas-core 34/34, diagram-service 405 passed (3 DB integration suites skipped, need a database, as before), canvas-web, tutor-service, next-app pass; 0 lint warnings in U1 files, edited files at their baseline counts | PASS |
| U1.17 | U1 paths: canvas-core lib, service wrapper and tsconfig, tool, specs; no prisma, route, UI or saved-data change | PASS |

U1-Q4 safeguards tested: fail closed on inexact reveal (`REPLAY_NOT_EXACT`, nothing changed), identical twins and
ambiguous matches never inherit an id, same content in another owner never inherits one, deleted AI element returns
with a new id, counters never go back. Undo, redo, version restore, lesson deletion and concurrent generation are
recorded for U2/U3 (§7, A4).
