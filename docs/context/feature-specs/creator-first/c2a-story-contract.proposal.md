# C2a — Story and scene contract proposal (extension of CanvasDocument)

- Status: **PROPOSAL, for developer review.** Nothing is implemented. No format 2 exists, and no migration has been written or applied.
- Parent: `c0-alignment-assessment.md` (D-3, approved in principle 2026-12-09, with the clarification that a scene is not assumed to be one `LessonStep`).
- Base: `feature/magic-canvas-integration` @ `d938b3a`. Paths are repository-relative.
- Rule: no second authoritative document and no new persistence model. `CanvasDocument` stays the single authority per project.

## 1. Requirements (developer, 2026-12-09)

| # | Requirement |
|---|---|
| Q-1 | Stable story and scene IDs |
| Q-2 | Scene duration and deterministic playback |
| Q-3 | Scene-specific visual membership, and objects shared across scenes |
| Q-4 | Scene and story-wide style overrides |
| Q-5 | Targeted edits with no unintended change to other scenes |
| Q-6 | Room for future renderer-specific 2D and 3D scene content |
| Q-7 | Old documents stay readable, mixed versions fail closed, and versions and identity guarantees are preserved |

## 2. The current contract (verified at `d938b3a`)

**Document shape** — `libs/canvas-core/src/lib/document.ts`:
- `CanvasDocument = {format: 1, elements, frames, lessons}` (`:34`).
- `Frame` has required fields `{id, lesson, x, y, w, h, title}` and optional `{paper, glow, wash}`, all free colour strings (`:179-183`).
- `Lesson` has required fields `{key, header, items, pictures, intro, steps, next}` and optional `{theme, shape, held}` (`:197`).
- `LessonStep` is `{say, items, show[]}`. Steps have **no ID**.

**Validator** — strict (`exact()`):
- Any unknown field fails with `UNKNOWN_FIELD`, and `format > 1` fails with `FORMAT_TOO_NEW` (`:262`).
- `UPGRADES` is empty (`:285-286`).

**Identity:**
- Element IDs are `<lessonKey>:<n>`, drawn from `Lesson.next` and never reissued.
- The server keeps an `IdentityFloor {v:1, lessons:[key, next, seen]}` (`identity.ts:13-14`). It covers lesson counters only, not frames.

**Frames and ownership:**
- Frames are compiled as `` `${key}:frame${p}` `` (`compile.ts:49`). A recompile **replaces** all frames of that lesson (`compile.ts:176-177`).
- The validator does not enforce the ID pattern.
- AI elements name their owner page **by position** (`of: [key, "page<n>"]`; `ownersOf`, `document.ts:214-218`).
- Manual elements belong to a page by geometry (`lessonScope`, `timeline.ts:69-75`).

**Timing:**
- Timing is **derived, not stored**: `APPEAR`, `STAGGER`, `GAP`, `LEAD`, `TAIL`, and `readSeconds` at 0.43 s/word (`timeline.ts:21-25`), or the spoken clip length when narration exists.
- `filmOf` assigns each step to the furthest page its shapes reach (`timeline.ts:88-91`).
- The camera glides between pages (`lookAt`, `GLIDE` 0.9 s). Scene pages crossfade (`sceneAt`, `CUT` 0.8 s).

**Style:**
- Story-wide style is `Lesson.theme {look, accent, ink, paper}` (hex6, `document.ts:186-189`), plus the style preset `header.board.style`.
- Per-page style is only `paper`, `glow` and `wash`.
- Per-element style is the `Style` fields.

**Server:**
- `CANVAS_SCHEMA_VERSION = 1` (`apps/diagram-service/src/canvas-document.ts:34`).
- `stored()` throws on any other stored `schemaVersion` and on an invalid stored document (`canvas-store.ts:56-59`).
- `FORMAT_TOO_NEW` maps to 503 (`canvas-document.ts:16`).

**Database** — `apps/diagram-service/prisma/migrations/20261208120000_canvas_persistence/migration.sql`:
- `CanvasDocument_schemaVersion_check` is `"schemaVersion" = 1` (`:24`).
- `CanvasDocument_document_check` requires `document -> 'format' = '1'` (`:26-32`).
- `CanvasVersion` has the same two constraints (`:78`, `:82-84`).
- **Any format 2 write is impossible without a migration.**

**Client:**
- `CanvasSession.load` turns `FORMAT_TOO_NEW` into a read-only error with no save until `recover()` (`canvas-session.ts:350-384`).
- Jest covers "a document from a newer schema asks for an update" (`apps/next-app/specs/canvas-workspace.spec.tsx`).

## 3. What a scene is in today's model

A user-visible scene, in every existing style, is a **page** (`Frame`):
- the camera cuts or glides between pages;
- several steps (reveals, `enter` animations, `flow`, part motions and narration lines) play on one page;
- the page carries its own title and backdrop (`paper`/`glow`/`wash`).

Creative mode adds one scene item per step, so there one step maps to one page. Whiteboard, pipeline and other styles put several steps on a page.

So **Frame is the scene anchor** and **Lesson is the story**. This matches the clarification that a scene may hold several reveal steps, animations, camera actions and narration lines.

| Requirement | Today | Gap |
|---|---|---|
| Q-1 story ID | `Lesson.key`, stable, `[A-Za-z0-9_-]{1,40}` | none |
| Q-1 scene ID | `Frame.id`, positional, **replaced on recompile**; ownership `page<n>` is positional | IDs must survive recompile and future reorder |
| Q-2 duration | derived, deterministic | no per-scene duration |
| Q-2 playback | `film(t)` is pure for export; live play uses the wall clock | seek in Studio (C2b, no contract change) |
| Q-3 membership | derived: `of` owner `page<n>`, else geometry | positional; no explicit link for "the same object in several scenes" (compiler repeats Sender/Queue/Worker per page with different IDs) |
| Q-4 story style | `Lesson.theme` + preset | none |
| Q-4 scene style | `paper`/`glow`/`wash` only | no scene `theme` override, no inheritance rule |
| Q-5 targeted edits | canonical serialisation makes byte comparison possible | no operation layer (C3) |
| Q-6 3D | none | handled by the ladder (format 3 later), not by reserving fields now |

## 4. Options

| Option | Shape | Verdict |
|---|---|---|
| **A. Frame-anchored scenes** (recommended) | Format 2 adds optional, validated fields to `Frame` and `CanvasElement`; ownership moves from page position to scene ID | Smallest change. Matches how playback already works. No duplicated data |
| B. Step-grouped scenes | `LessonStep.scene` key groups steps; scenes declared on `Lesson` | Duplicates what pages already express; a second page↔scene mapping to keep consistent |
| C. Parallel `StoryDocument {scenes[]}` (PDF p. 10) | New top-level structure beside `elements`/`frames`/`lessons` | Rejected: a second authority inside the document; every element would be referenced twice |

## 5. Proposed format 2 (option A), exact delta

```ts
type Frame = {
  id; lesson; x; y; w; h; title; paper?; glow?; wash?;   // unchanged
  scene?: true;              // NEW: this frame is a story scene (present on every frame of a story lesson)
  durationMs?: number;       // NEW: integer 1000..120000; a floor (see 5.2), never compresses reveals
  theme?: Theme;             // NEW: scene override of Lesson.theme (same validator, hex6)
};
type CanvasElement = El & {
  ...;                       // unchanged
  of?: [lessonKey, owner, "pic"?];  // CHANGED meaning for format 2: owner "page<n>" becomes "scene:<frameId>"
  obj?: string;              // NEW (optional): semantic object key, [a-z0-9-]{1,40}, unique per frame,
                             // links "the same object" across scenes (e.g. "queue") for story-wide edits
};
type CanvasDocument = { format: 2; elements; frames; lessons };  // lessons unchanged
```

### 5.1 Identity (Q-1)
- **Scene ID = `Frame.id`.** No new ID field.
- New frames get `<key>:<n>` from the lesson counter, like elements, so they are covered by the existing `IdentityFloor` and never reissued.
- Recompile pairs existing frames by position and **keeps** their IDs. The floor stays `v:1`.
- Owner references become `scene:<frameId>`, so a later scene reorder does not retarget elements.
- Upgrade 1→2 rewrites `page<n>` to `scene:<id of the n-th frame of that lesson>`. This is deterministic and lossless.

### 5.2 Duration (Q-2)
- `durationMs` is a **floor**: scene time = `max(derived time, durationMs)`, with the remainder held on the last state.
- Narration and reveals are never cut.
- Derived timing stays the source of truth when the field is absent, so format 1 behaviour is unchanged.

### 5.3 Membership (Q-3)
- An element belongs to a scene if its `of` owner is `scene:<id>`; otherwise (manual content) by the existing geometry rule.
- Shared objects are linked by the optional `obj` key: one object per frame, several frames may share a key.
- Story-wide operations target `(obj, frames in scope)`; nothing else is implied.

### 5.4 Style inheritance (Q-4)
Precedence, highest first:
1. element's own `Style`
2. `Frame.theme`
3. `Lesson.theme`
4. style preset

A story-wide edit writes `Lesson.theme` and leaves frames that have their own `theme` key untouched, unless the user explicitly chooses "replace overrides" (D8). Contrast is checked with the existing `themeOf`/`cleanDesign`.

### 5.5 Targeted edits (Q-5)
C3 operations name a frame ID set and element IDs or `obj` keys.

Acceptance: the canonical serialisation of every element whose scene is outside the scope, and of every out-of-scope frame, is byte-identical before and after.

### 5.6 Future 3D (Q-6)
Not reserved now. A 3D scene arrives as format 3 with a typed `visual` on `Frame`, via the same ladder; a format 2 reader fails closed on it.

## 6. Persistence and migration strategy

| Layer | Change | Approval |
|---|---|---|
| canvas-core | `CANVAS_FORMAT = 2`; `UPGRADES[1]` = 1→2 rewrite (owners, `scene: true` on frames of lessons with a story style); the validator accepts 1 (upgraded on parse) and 2 | C2a implementation |
| Database | One additive migration on `CanvasDocument` and `CanvasVersion`: `schemaVersion IN (1, 2)` and `document->'format' IN ('1','2')`, with format equal to schemaVersion. No data rewrite; grants and triggers unchanged | **Separate migration approval** (test DB first, then dev) |
| Diagram Service | `CANVAS_SCHEMA_VERSION` = 2 for writes; `stored()` reads 1 and 2 (upgrades 1 in memory, no row rewrite) | C2a |
| Downgrade guard | A PUT whose document is format 1 while the stored row is format 2 is refused with 409 `FORMAT_DOWNGRADE`. An old browser tab would otherwise drop scene fields. The restore of a format 1 version is upgraded and written as 2 | C2a |
| Versions | Stored versions keep their format; list/preview upgrade in memory; restore writes format 2 | — |
| Identity floor | Unchanged (`v:1`); frames now draw from the lesson counters it already guards | — |
| Envelope | `schemaVersion: 2` on PUT; the server accepts 1 only while the stored row is 1 | — |
| Limits | 4 MiB, 600 frames, 40 lessons unchanged; new fields are bounded | — |

### Mixed-version matrix

| Client \ stored | format 1 row | format 2 row |
|---|---|---|
| Old client (format 1 only) | works as today | GET: `FORMAT_TOO_NEW` → read only, "update" notice (existing). PUT: refused `FORMAT_DOWNGRADE` |
| New client | reads (upgraded in memory); first save writes 2 | works |
| Old server, new client | PUT format 2 refused by the DB CHECK and the server: nothing written, the client keeps its draft (fail closed) | n/a |

### Deployment order (local, then any later environment)
1. Migration.
2. Server.
3. Client.

### Rollback
- Before any format 2 write: revert the code; the migration is harmless.
- After format 2 writes: forward-fix only. The server must keep reading 2.
- An emergency down-converter (2→1, drops `durationMs`/`theme`/`obj`, restores `page<n>`) is possible, but lossy, and needs its own approval.
- Whole-DB restore follows the existing backup procedure.

## 7. Tests the implementation must carry
- **Upgrade 1→2 is deterministic and lossless:** a fixture of every format 1 kind, plus the 40-lesson fixture; `filmOf` timing and frames are identical before and after the upgrade.
- **Format handling:**
  - 2 round-trips byte-identically (canonical);
  - 3 fails closed (client read only, server 503);
  - an unknown field in 2 is refused.
- **Recompile:**
  - keeps frame IDs and `obj` keys;
  - new frames take counter IDs above the floor;
  - an identity regression is refused.
- **Downgrade guard:** format 1 PUT over a stored 2 gives 409 with nothing written. Restore of a format 1 version writes 2 and keeps old element IDs.
- **DB (disposable container only):** the migration applies on a copy of the U6 rehearsal data; format 1 rows still read; format 2 writes pass the CHECK; the `CanvasVersion` mix lists.
- **Scope byte-identity:** for scene-scoped edits (lands with C3, using C2a fixtures).
- **Budget:** 40-lesson performance budget repeated (≤ 256 MB heap); 4 MiB envelope unchanged.

## 8. Decisions for review

| ID | Decision | Recommendation |
|---|---|---|
| C2a-1 | Scene anchor: Frame (A) vs step groups (B) vs parallel scenes (C) | A |
| C2a-2 | Scene ID = `Frame.id`; new frames use counter IDs; recompile keeps frame IDs; ownership `scene:<id>` | Approve |
| C2a-3 | `durationMs` is a floor, not a compression | Approve |
| C2a-4 | `obj` semantic key now (needed for story-wide edits of shared objects) vs later | Now, optional |
| C2a-5 | `Frame.theme` override with the precedence in 5.4 | Approve |
| C2a-6 | DB migration widening the two CHECK pairs to formats 1–2 | Approve the strategy; schedule the migration as its own approval (test DB, then dev) |
| C2a-7 | Lazy upgrade on read (no batch rewrite) + `FORMAT_DOWNGRADE` guard | Approve |
| C2a-8 | 3D via a future format 3 `visual` on `Frame`, nothing reserved now | Approve |

## 9. Points to verify during implementation (not assumptions)
- Every compiler path (`build`, `recompileLesson`, `pairOwner`, `pictureOf`, `scriptOf`, `unedited`) and `migrate.ts`/`restore.ts` that emits or reads `page<n>` (`grep "page\${"`).
- That the frame-counter change keeps the U4 migration's `verifyMigration` equality. Migrated documents are format 1 and upgrade on read, so the stored legacy hash is untouched.
- That client-side `canvas-sync` drafts saved as format 1 in browser storage upgrade on load and never PUT as 1 over a 2.
