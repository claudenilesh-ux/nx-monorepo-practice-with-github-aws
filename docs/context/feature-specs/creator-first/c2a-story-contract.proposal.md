# C2a — Story and scene contract (CanvasDocument format 2)

- **Status: revision 3, normative contract (2026-12-14).** Revision 2 was accepted with D1–D6 and implemented as C2a.1
  (library only, uncommitted). Revision 3 applies the "C2a.1 Final Correction and Acceptance" decisions: U5 legacy
  upgrade safety (§6), explicit structural operations and full-story replacement (§7.2), and the recorded
  implementation deviations (§4.1, §16). Revision 1 history is in §15, revision 2 → 3 in §16, implementation notes of
  C2a.2–C2a.3 in §17. C2a.1 (canvas-core) and C2a.2 (migration, isolated test DB only) are committed; C2a.3 (Diagram
  Service, reads 1 and 2, writes at `DIAGRAM_CANVAS_WRITE_FORMAT`, default 1) is implemented locally; no client writes
  format 2 yet (C2a.4).
- Review basis: "C2a Architecture Review Decision": approved in principle, with amendments M1–M5 and the accepted
  decisions R-1, R-2, R-3, C2a-3 (with limits), C2a-6 (strategy only) and C2a-8.
- Code base: `feature/magic-canvas-integration` @ `6172140` (C2b committed). Paths are repository-relative.
- Rules that hold throughout: one authoritative `CanvasDocument` per project; the existing `Lesson` is the story; the
  existing renderer (`filmOf` → `drawFilm`) and persistence model stay. No new entity, table or document.
- Notation: **[F]** = confirmed repository fact (re-read or executed at `6172140`); **[P]** = proposed behaviour (this
  contract). "Must", "never" and "refused" are normative.

## 0. Approval state

| Item | State |
|---|---|
| Frame-anchored scenes; `Lesson` is the story; one `CanvasDocument`; existing renderer and persistence | Approved |
| R-1 no `scene` marker; R-2 scene starts at its shot, holds before the next transition | Approved |
| C2a-3 requested duration is a floor; max 120 s requested per scene; max 600 s effective per story for new generation and duration extensions | Approved |
| `Frame.theme` beside `paper`/`glow`/`wash` | Approved; precedence defined in §7.6 (M3) |
| C2a-6 additive DB CHECK widening | Strategy approved; **execution needs its own approval** |
| C2a-8 typed renderer extension later, nothing speculative now | Approved |
| R-3 server-authoritative `DIAGRAM_CANVAS_WRITE_FORMAT`, default `1`, strict startup validation | Approved; signalling corrected in §9 (K7–K9) |
| Revision 2 (K1–K12, M1–M5 folded in) | Accepted (D1–D6) |
| Revision 3 (U5 rule, §7.2 operations, recorded deviations) | Decided ("C2a.1 Final Correction and Acceptance") |
| Implementation units C2a.1–C2a.4 (§13) | Each needs its own go-ahead after approval |

Not in C2a: C3 scene editing UI and AI scene edits (C2a only defines their semantics and makes the fields valid),
C4 export jobs and TTS, any 3D renderer, new dependencies, the isolated-profile Redis limitation recorded in C2b.

## 1. Requirements

| # | Requirement | Where |
|---|---|---|
| Q-1 | Stable story and scene IDs | §3, §6, §7.2, §8 |
| Q-2 | Scene duration and deterministic playback | §7.5 |
| Q-3 | Scene membership; objects made of several primitives; the same object across scenes | §3, §7.3 |
| Q-4 | Scene and story style, with user overrides preserved | §7.6 |
| Q-5 | Targeted edits that change nothing outside their scope | §7.3, §7.4 |
| Q-6 | Room for a future typed renderer (2D/3D) | §7.7 |
| Q-7 | Old documents readable; mixed versions fail closed; versions, drafts, receipts and identity preserved | §6, §8–§11 |

## 2. Confirmed repository facts (at `6172140`)

K1–K6 were found while preparing revision 1 and are folded in here as facts. K7–K12 were found while preparing this
revision. Executed checks ran the real compiler in a scratch script and a read-only `SELECT` of CHECK expressions on
the isolated Postgres container (no table read or written).

**Document and validator**

| # | Fact |
|---|---|
| F1 | `CANVAS_FORMAT = 1` (`libs/canvas-core/src/lib/document.ts:13`); `CanvasDocument = {format: 1, elements, frames, lessons}` (`:34`); `Frame = {id, lesson, x, y, w, h, title, paper?, glow?, wash?}` (`:24`); `Lesson` (`:26-33`); steps have no ID |
| F2 | Strict validator: unknown keys `UNKNOWN_FIELD` (`exact()`, `:81-87`); integer `format > 1` → `FORMAT_TOO_NEW` (`:262`); `UPGRADES` empty (`:285`); `upgradeCanvasDocument` runs on every client and server read |
| F3 | (K1) An owner `of[1]` is an item id, `link:<from>><to>`, `footer` or `page<n>` (`:21-23`, `ownersOf` `:215-220`). `page<n>` is page **furniture** only (title, subtitle, rule), assigned when a shot part has no item (`compile.ts:48`). Content stays item-owned |
| F4 | (K3) Element and frame IDs share one `seen` set inside a document (`DUPLICATE_ID`, `document.ts:224-226`). Compiler IDs `<key>:<n>` must be below `Lesson.next` — **elements only**; frames are not checked (`:253`) |
| F5 | Item IDs are `[a-z0-9_-]{1,20}` (`board.ts:712`), so they never contain `:`. **K10:** `cleanItems` accepts the IDs `footer` and `page0`. Executed: an item `page0` compiles into a valid format-1 lesson whose 6 elements are owned `page0` and its step lists no item (`compile.ts:72` drops `page\d+` owners). In format 1 such an item is indistinguishable from furniture; an item `footer` shares the footer's owner |
| F6 | (K4) `made` = FNV hash of the `MADE` keys (`document.ts:300-309`): geometry, text, style, ends, motion; excludes `id`, `of`, `group`. "Edited" = `made !== fingerprint(e)`: it says **that** an element changed, never **which** key |

**Compiler, scenes, timing**

| # | Fact |
|---|---|
| F7 | Frames are minted by position `` `${key}:frame${p}` `` (`compile.ts:49`); `recompileLesson` replaces the lesson's whole frame set (`:176-177`). Elements keep IDs only through `pairOwner` (`:101-111`), which pairs **inside one owner** by content signature or unique kind, never by position |
| F8 | On recompile a learner-changed element (`made` mismatch) takes the new compiled content and is reported in `replaced` (`compile.ts:138`); the session shows "The new version replaced your changes… Undo brings them back" (`canvas-session.ts:205`). Two callers: AI edit (`:202`) and card painting (`:249`) |
| F9 | `unedited()` compares compiled vs stored elements **including `of`** and compiles frames with `same(c.frames, frames)` (`compile.ts:250-260`): frame IDs and furniture owners must equal what the compiler emits |
| F10 | `filmOf` assigns a step to the furthest page its shapes reach: furniture by `page<n>`, other shapes by the frame holding their centre, **first match in `frames[]` order** (`timeline.ts:89-91`). Manual content (no `of`) is in a story by box overlap (`lessonScope`, `:69-75`) and visible from t = 0 (`:93`) |
| F11 | Timing is derived, never stored: `LEAD`, `STAGGER`, `APPEAR`, `GAP`, `TAIL`, `readSeconds` 0.43 s/word or the clip length (`timeline.ts:21-25`); a page change glides `GLIDE` 0.9 s or, between scene pages, cross-fades `CUT` 0.8 s, starting at the shot time (`:128-145`) |
| F12 | (K5) C2b `scenesOf` (`scenes.ts:19-31`): scenes = frames of the lesson in `frames[]` order; a scene's start = the first shot whose rect has the frame's `x`,`y` (`:22`); `SceneInfo.index` is positional. `storiesOf`: a lesson with at least one frame |
| F13 | Executed on all 12 repository samples (every style, `BEFORE_AFTER`, `MOTION`, `KAFKA`): up to 27 elements share one owner (one item = a composite of primitives); no owner had elements in more than one frame; no element centre lay outside or in two frames. Nothing in the compiler or validator forbids either case |

**Style**

| # | Fact |
|---|---|
| F14 | `Lesson.theme {look?, accent?, ink?, paper?}`, hex6 (`document.ts:186-190`). Frame surfaces are **resolved outputs**: `shot.paper = theme.paper ?? style.paper` (`board.ts:887`), wash from `theme.accent ?? style.accent` (`:893`), and a scene item's background overrides the page's glow and paper (`:642-643`). A theme paper is used only when light enough (`design.ts:34`). Elements store resolved style values; there is no render-time cascade |

**Identity**

| # | Fact |
|---|---|
| F15 | `IdentityFloor {v:1, lessons:[key, next, seen]}` (`identity.ts:14-15`). It records lesson counters only: **no frame identities, no kinds, no history** |
| F16 | `checkIdentity` (`identity.ts:39-47`): every `next >= floor`, and an element ID present in the **current stored revision** keeps its `type`. Frames are not checked. An ID absent from the current revision is not checked at all (documented limit, `identity.ts:9-11`). Restore raises counters (`raiseToFloor`, `:50-54`; `canvas-store.ts:221`); the client raises counters to the highest it has seen (`canvas-session.ts:84-89`) |

**Server and HTTP**

| # | Fact |
|---|---|
| F17 | `CANVAS_SCHEMA_VERSION = 1` (`canvas-document.ts:34`); the envelope must equal it (`:44`); `stored()` throws for any other stored schema (`canvas-store.ts:56-61`); every write sets `schemaVersion` to the constant (`:114-119`, `:141-144`) |
| F18 | **K11:** the request hash is `sha256(['SAVE_CANVAS', actor, project, operationId, expectedRevision, CANVAS_SCHEMA_VERSION, text])` where `text` is the canonical text **after** `upgradeCanvasDocument` (`canvas-document.ts:18-25,52-53`). Once an upgrade 1→2 exists, a format-1 body would hash format-2 text, and a committed format-1 retry would get `IDEMPOTENCY_KEY_REUSED` |
| F19 | **K12:** PUT order: envelope (400) → `projectAccess('WRITE')` (401/403/404) → document check (413/422/503) → transaction: project lock → receipt → authority → revision → identity → write (`canvas-routes.ts:110-124`, `canvas-store.ts:131-155`). A receipt replays only for the same actor and hash (`canvas-store.ts:104-111`), and only after current WRITE access |
| F20 | (K6) The client accepts the canvas GET only with exactly `schemaVersion, revision, document, updatedAt, authority` (`canvas-api.ts:94`) |
| F21 | **K7:** `authorityOf` rejects any `writable` that differs from `state ∈ {NEW, CANVAS}` (`canvas-api.ts:50-56`). Revision 1's signal "format-2 row with `writable: false`" would be read as `UNAVAILABLE`, not as read-only |
| F22 | **K8:** `canvasError` maps every unknown error code to `UNAVAILABLE` (`canvas-api.ts:39-48`); `DocumentSync` then keeps the save in doubt and retries after 10 s, 30 s, then every 60 s (`board-sync.ts:158-181`). New 409 codes would make old clients retry forever. Known 409 `CANVAS_READ_ONLY` stops writes and keeps the draft (`board-sync.ts:175`, `canvas-sync.ts:113-114`) |
| F23 | **K9:** a GET whose `schemaVersion` differs from the client's constant is `UNAVAILABLE` before the document is parsed (`canvas-api.ts:96`): an old client shows the generic error screen, not the "update" notice. Version detail has the same check (`:120`) |

**Drafts and database**

| # | Fact |
|---|---|
| F24 | Draft `{base, text}` under `archloom.v2.canvas-draft:<user>:<project>` (`canvas-sync.ts:33-35`). `usable()` **deletes** a draft its client cannot parse (`canvas-workspace.tsx:88-94`). A stale draft (`base !== revision`) is offered with a warning and, if continued, is saved against the **current** revision (`canvas-workspace.tsx:212-228`, `canvas-sync.ts:65-66`) |
| F25 | `CanvasDocument` and `CanvasVersion`: `"schemaVersion" INTEGER NOT NULL`, `CHECK ("schemaVersion" = 1)` (`migration.sql:14,24,66,78`); document CHECK `"document" -> 'format' = '1'::jsonb AND …` (`:26-32`, `:82-85`) |
| F26 | Executed `SELECT` of that expression: a document **without** `format` gives `NULL`, so **the current CHECK accepts it**; `null`, `"1"`, `2` are rejected; `1.0` passes (JSONB numeric equality) |

## 3. Normative model

| Term | Definition |
|---|---|
| Story | A `Lesson` with at least one frame (unchanged, F12) |
| Scene | A `Frame` of that lesson. Every frame of a lesson is a scene (R-1); there is no marker |
| Scene order | The order of the lesson's frames in `frames[]` |
| Scene ID | `Frame.id`. Permanent: kept through upgrade, recompile with an explicit map (§7.2), reorder and restore; never reissued |
| Owner | `of[1]`: item ID, `link:<from>><to>`, `footer`, or (format 2) `scene:<frameId>` for furniture. `page<n>` does not exist in format 2 |
| Logical object (M2) | The elements of one story with the same owner: `(of[0], of[1])`. One object may have any number of primitives, each with its own unique element ID. Group identity = the owner, assigned only by the compiler. No new field |
| Object instance | The elements of one logical object that belong to one scene (membership below) |
| Cross-scene correspondence (M2) | Two instances correspond **only** if they have the same owner. Furniture of different scenes never corresponds (each scene owns its own). Nothing is inferred from text, geometry, colour or `group` |
| Membership (M1) | Furniture: the scene named by `scene:<id>` (explicit). Content element: the one frame of its lesson containing its centre; centre in no frame or in two or more → **unplaced**. Manual element: no scene for editing; playback keeps the overlap rule (F10) |
| Scenes of an object | The set of scenes of its placed elements |
| Requested / derived / effective duration | `Frame.durationMs` / what `filmOf` computes today / `max(derived, requested)` (§7.5) |
| Effective scene theme | Per key: `Frame.theme[k] ?? Lesson.theme[k] ?? style preset` (§7.6) |
| Edited keys (M3) | `edited` on an element or frame: the keys the user changed since the compiler made it |

Playback may keep the legacy geometric rules (F10); edit scope may never be widened by geometry (§7.3).

## 4. Format-2 contract

### 4.1 TypeScript (`libs/canvas-core/src/lib/document.ts`, deltas only)

```ts
export const CANVAS_FORMAT = 1;   // rev 3: stays 1 until coordinated activation (C2a.3/C2a.4); format 2 = CANVAS_FORMAT_2

// unchanged list, now exported: the keys `made` fingerprints
export const MADE_KEYS = ["type", "x", "y", "w", "h", "points", "text", "size", "font", "bold", "center", "cells", "d", "tx",
  "ty", "s", "stroke", "fill", "width", "dash", "rough", "round", "opacity", "start", "end", "flow", "anim", "move", "enter",
  "component", "label", "startPort", "endPort"] as const;
export type MadeKey = (typeof MADE_KEYS)[number];
// style keys a recompile or restyle keeps when the user edited them
export const STYLE_KEYS = ["stroke", "fill", "width", "dash", "rough", "round", "opacity", "size", "font", "bold"] as const;
export const SURFACE_KEYS = ["paper", "glow", "wash"] as const;
export type SurfaceKey = (typeof SURFACE_KEYS)[number];

// Owner: item id | `link:<from>><to>` | "footer" | `scene:<frameId>`   (format 2 has no `page<n>`)
export type CanvasElement = El & {
  label?: string; startPort?: "in" | "out"; endPort?: "in" | "out";
  of?: [lesson: string, owner: string] | [lesson: string, owner: string, "pic"];
  made?: string;        // unchanged meaning: fingerprint of the compiler's output for this element
  edited?: MadeKey[];   // NEW: keys the user changed since the compiler made it
};
export type Frame = {
  id: string; lesson: string; x: number; y: number; w: number; h: number; title: string;
  paper?: string; glow?: string; wash?: string; // resolved surface; the only surface the renderer reads (unchanged)
  durationMs?: number;    // NEW: requested duration
  theme?: Theme;          // NEW: per-key scene override of Lesson.theme; a compile input, never read by the renderer
  edited?: SurfaceKey[];  // NEW: surface keys the user set
};
// rev 3: the format-1 type keeps its name; format 2 is a parallel type until activation
export type CanvasDocument2 = { format: 2; elements: CanvasElement[]; frames: Frame[]; lessons: Lesson[] }; // Lesson unchanged
export type AnyCanvasDocument = CanvasDocument | CanvasDocument2;

// Element key order (ORDER) gains "edited" after "made"; frame key order: id, lesson, x, y, w, h, title, paper, glow,
// wash, durationMs, theme, edited. CanvasReason gains no new code; the upgrade has its own result (U5, U8):
export type Upgraded2 = Parsed2 | { ok: false; reason: "UPGRADE_AMBIGUOUS"; at: string };
```

```ts
// libs/canvas-core: internal API (not persisted). Rev 3 (§16 R3-D3): format 2 is a parallel API beside the unchanged
// format-1 API, a compatibility boundary only: one builder, one film (`filmOf`), one renderer (`drawFilm`) for both
type Film = { /* as today */ shots: { at: number; rect: Rect; frame?: string }[] };  // filmOf names each shot's frame id
type SceneInfo = { id: string; index: number; title: string; start: number; end: number; // seconds
  requestedMs?: number; effective: number; frame: Frame };   // id, requestedMs, effective (s) added; index = position only
type SceneMap = (string | null)[];  // one entry per compiled page: an existing frame id of the lesson, or null = new scene
type ScenePlan = { scenes: SceneMap; scope?: string[]; named?: string[]; replace?: true };   // §7.2
type SceneSpec = { frames?: ({ id: string } & Partial<Pick<Frame, "durationMs" | "theme" | "edited" | "paper" | "glow" | "wash">>)[] };
compileLesson(src, origin?, scenes?: SceneSpec): Compiled;   // scenes given: format 2; frames: reuse these frames (§7.1)
recompileLesson(doc: CanvasDocument, key, src, targets?): Recompiled;                       // format 1, unchanged
recompileLesson2(doc: CanvasDocument2, key, src, targets: string[] | undefined, plan: ScenePlan): Recompiled<CanvasDocument2>;
sameScenes(doc, key): SceneMap;                                                             // current frame ids in order
sceneTheme(lesson, frame): Theme | undefined;                                               // §7.6
parseCanvasDocument(value): Parsed;            // the frozen format-1 reader (named readFormat1 in revision 2)
parseCanvasDocument2(value): Parsed2;  upgradeToFormat2(value): Upgraded2;  serializeCanvasDocument2(doc): string;
storyTooLong(doc, key, speech?): boolean;      // the §7.5 600 s gate (STORY_MAX_SECONDS)
```

### 4.2 JSON on the wire (shapes unchanged, F20)

```jsonc
// GET /api/projects/:id/canvas — schemaVersion always equals document.format
{ "schemaVersion": 2, "revision": 12, "document": { "format": 2, "…": "…" }, "updatedAt": "…",
  "authority": { "state": "CANVAS", "writable": true } }
// PUT envelope (unchanged keys): schemaVersion must equal document.format
{ "operationId": "uuid", "expectedRevision": 12, "schemaVersion": 2, "document": { "format": 2, "…": "…" } }
// Format refusals reuse the existing 409 CANVAS_READ_ONLY (F22); `reason` is new, optional, for logs and tests
{ "error": { "code": "CANVAS_READ_ONLY", "message": "…", "state": "MAINTENANCE", "reason": "FORMAT_OUTDATED" } }
// reason ∈ FORMAT_OUTDATED | FORMAT_NOT_ENABLED | FORMAT_DOWNGRADE
```

### 4.3 Example: "Why RAG works" (real compiler output, revision-1 dossier)

Format 1: 3 frames `l3:frame0..2`, 29 elements (17 furniture `page0..2`, 12 content: `q1` ×3, `docs` ×3, `pts` ×6),
`next = 29`; film 10.7 s, scenes 0–3.45, 3.45–6.1, 6.1–10.7 s. **Upgrade 1→2** changes only `format` and the 17 furniture
owners; frame IDs, element IDs, `made`, items, steps, `next` and the film stay identical:

```diff
-  "format": 1,
+  "format": 2,
-    { "id": "l3:1",  …, "of": ["l3", "page0"], "made": "baaf2ca6" },
+    { "id": "l3:1",  …, "of": ["l3", "scene:l3:frame0"], "made": "baaf2ca6" },
     { "id": "l3:14", …, "of": ["l3", "docs"],  "made": "f9764ba3" }          // content: unchanged
```

After later C3 edits (illustration of the new fields only):

```json
{ "id": "l3:frame1", "lesson": "l3", "x": 980, "y": 0, "w": 900, "h": 680, "title": "Why RAG works", "glow": "#3b6fd8", "durationMs": 5000 },
{ "id": "l3:frame2", "lesson": "l3", "x": 1960, "y": 0, "w": 900, "h": 680, "title": "Why RAG works", "glow": "#3b6fd8", "theme": { "accent": "#2f8f5b" } },
{ "id": "l3:14", "type": "rect", "fill": "#fff4d6", "of": ["l3", "docs"], "made": "f9764ba3", "edited": ["fill"], "…": "…" },
{ "id": "l3:29", "lesson": "l3", "x": 2940, "y": 0, "w": 900, "h": 680, "title": "Why RAG works", "…": "scene inserted by C3: counter id" }
```

Scene 2 derived 2.65 s, requested 5.0 s → effective 5.0 s (2.35 s hold before the next transition); scene 3 starts at
8.45 s. A story restyle recompiles all scenes, keeps `l3:14`'s `fill`, and keeps scene 3's `accent`.

## 5. Validation rules (format 2)

All format-1 rules stay. Every refusal uses an existing `CanvasReason`; the path names the field.

| # | Rule | Reason |
|---|---|---|
| V1 | `format` must be exactly `2` for the format-2 reader; an integer `> 2` → `FORMAT_TOO_NEW` | `INVALID_DOCUMENT` / `FORMAT_TOO_NEW` |
| V2 | `of[1]` is an item owner of the lesson, `link:…`, `footer`, or `scene:<id>` where `<id>` is a frame **of the same lesson**. `page<n>` is refused, except (rev 3, U5) as the owner of a legacy item of that lesson named `page<n>` with `n ≥` the lesson's frame count; it is never furniture | `INVALID_SEMANTICS` |
| V3 | `steps[].items` may not name `scene:…` (as `page<n>` today) | `INVALID_SEMANTICS` |
| V4 | A frame ID of the form `<K>:<n>` where `K` is a lesson key of the document must satisfy `n < K.next` (F4 extended to frames) | `INVALID_DOCUMENT` |
| V5 | `durationMs`: integer, `1000 ≤ v ≤ 120000` | `INVALID_NUMBER` |
| V6 | `Frame.theme`: same validator as `Lesson.theme` (hex6, `look`), and at least one key (absent = inherit; `{}` is refused) | `INVALID_DOCUMENT` |
| V7 | `edited` (element): non-empty, sorted, unique, ⊆ `MADE_KEYS`, every key present on the element, only on an element with `of` | `INVALID_SEMANTICS` |
| V8 | `edited` (frame): non-empty, sorted, unique, ⊆ `SURFACE_KEYS`, every key present on the frame | `INVALID_SEMANTICS` |
| V9 | Limits unchanged: 4 MiB, 600 frames, 10 000 elements, 40 lessons; new fields are bounded by V5–V8 | `LIMIT_EXCEEDED` |

Not validated in the document (operation gates instead, §7): the 600 s story cap (needs the film and speech
lengths), scene membership, scope, and new reserved item IDs.

## 6. Upgrade 1 → 2 (M5)

`UPGRADES[1]` is pure, deterministic and runs only on a document the frozen format-1 reader accepted. It uses no
geometry.

| # | Step | Rule |
|---|---|---|
| U1 | Parse with the frozen format-1 reader (`parseCanvasDocument`) | Any format-1 refusal stays a refusal (server: unavailable, as today; client: error) |
| U2 | Furniture | For each lesson `L` with frames `F[0..k-1]` in `frames[]` order, owner `page<n>` → `scene:<F[n].id>`. Only `n < k` is furniture (rev 3: format 1 also accepts an item named `page<n>` with `n ≥ k`, see U5). This is exactly the page `filmOf` plays them on (F10), so the film is identical |
| U3 | Legacy frame IDs | Kept verbatim (`l3:frame0` stays). They become permanent scene IDs. No format-2 code path mints `frame<p>` again |
| U4 | Counter-form frame IDs | A frame ID `<K>:<n>` with `n >= K.next` (possible in format 1, F4) raises `K.next` to `n + 1`, so V4 holds and the counter can never issue it to an element |
| U5 | Owner-name collisions (K10; rev 3) | An item named `page<n>`, `n ≥ k` (no page `n` exists): its elements are the item's alone; they keep owner `page<n>`, ids, references and playback (lossless). An item named `page<n>`, `n < k`: its elements and page `n`'s furniture share one owner and cannot be told apart, so the upgrade is refused with `UPGRADE_AMBIGUOUS` at that item; the format-1 document is returned untouched to the caller and keeps its format-1 read and playback (never reported as invalid, never emptied, nothing deleted or invented). An item `footer`: unchanged (shares the footer owner exactly as in format 1; nothing is rewritten). The upgrade never guesses which elements were the item's |
| U6 | Malformed references | Cannot reach the upgrade: format 1 already refuses dangling `of`, `start`, `end`, `intro`, `show` and frame lessons |
| U7 | Ambiguous geometry | Preserved as is. Unplaced content keeps first-match playback (F10) and is handled by the edit gates (§7.3) |
| U8 | Result | `Upgraded2`: parsed by the format-2 reader; failure = upgrade failure (fail closed); `UPGRADE_AMBIGUOUS` is the only upgrade-specific refusal. A format-2 input is returned unchanged |

New content gate (from C2a.1): `compileLesson` refuses item IDs `footer` and `page<n>` (`RESERVED_ITEM_ID`, an
in-memory compile result, not a document reason), so new collisions cannot arise. Stored documents that already have
them still load (changing `cleanItems` would make them invalid, so it is not changed). Rev 3: the gate applies to new
content only: a redraw of a stored story (`compileLesson` with `frames`) and a recompile keep items the lesson already
has (matched by item id); a new item with a reserved id is refused.

## 7. Operation semantics

### 7.1 Compile (new story)
- Elements `<key>:0 … <key>:p-1` (parts), then frames `<key>:p … <key>:p+k-1` (pages), `next = p + k`. All from the
  lesson counter, so the existing floor covers scene IDs.
- Furniture owner `scene:<frameId>`; content owners unchanged.
- `compileLesson(src, origin, { frames })` (rev 3: the recorded form of revision 2's `sceneIds`) reuses the given frames,
  one per page (else `SCENE_MAP_MISMATCH`): their IDs, requested durations, scene themes and user surfaces. With
  `{}` it issues fresh counter IDs. `unedited()` passes the lesson's own frame IDs, durations and themes in order: this is an equality check, like its positional element mapping (F9), not
  an identity decision. Upgraded lessons therefore stay "unedited" when they were (K4).
- `migrateLesson` (U4 legacy migration) is unchanged: its output is format 1 and is upgraded on read.

### 7.2 Recompile with an explicit scene map (M1; rev 3)

Format 2 recompiles through `recompileLesson2(doc, key, src, targets, plan)`, `plan = { scenes, scope?, named?,
replace? }`. `scenes` is required; there is no default and no positional pairing. `recompileLesson` stays the
unchanged format-1 path.

| Check (in order) | Refused with |
|---|---|
| `scenes.length` equals the compiled page count | `SCENE_MAP_MISMATCH` |
| Every non-null entry is a frame of this lesson, and no entry repeats | `SCENE_MAP_INVALID` |
| `replace` only with every entry `null` and `targets` absent (every owner targeted) | `SCENE_MAP_INVALID` |
| A map that keeps no scene of a story that has scenes, without `replace` | `REPLACE_REQUIRED` |
| A new item may not use a reserved id (items the lesson already has, by id, are kept). A kept item named `page<n>` may not be reached by the drawing (page `n` exists after the operation): refused at the item, never reclassified as furniture (V2, U5). Only the builder's own page furniture becomes `scene:<id>` | `RESERVED_ITEM_ID` |
| Every `scope` entry is a frame of this lesson | `SCENE_MAP_INVALID` |
| A page whose scene has its own theme is drawn with it; that drawing must have the same structure | `SCENE_THEME_MISMATCH` (§16 R3-D3) |
| Kept frames keep their IDs; `null` entries take fresh counter IDs; old frames not in the map are retired with their furniture. A kept frame whose geometry changes (reorder, insertion before it) takes its furniture along | — |
| For every **untargeted** owner: its scenes after equal its scenes before where its elements stay drawn; and the scenes the new drawing gives it under the map equal the scenes where the compiler drew it (its elements nobody moved since: `made` = fingerprint, or `edited` naming no geometry key `x y w h points tx ty s`). A user's own move or an element left between frames is not a map change; a restyle is not a move; an owner whose every element was moved makes no map claim | `SCENE_MEMBERSHIP_CHANGED` |
| No targeted owner has an unplaced element, unless the operation names that element ID | `SCENE_MEMBERSHIP_AMBIGUOUS` |
| With `scope` (scene IDs, plus scenes the operation creates): every frame not in scope and every element whose scenes are not all in scope is byte-identical (canonical) before and after; a targeted owner whose placed scenes reach outside scope. `replace` is not exempt | `SCOPE_WIDENS` |

Element identity inside an owner stays `pairOwner` (F7). Rev 3: an element with `edited` is also paired with its
edited keys masked on both sides, among the elements still unpaired, so a user override does not hide it from its
owner; an edited element that still cannot be paired is retired and reported in `replaced` (never silently lost).
Retired IDs are never reissued.

**Operations (rev 3).** The library distinguishes them only by the plan the caller states; it never infers one:

| Operation | Plan | Supported in C2a.1 |
|---|---|---|
| Targeted edit (AI edit or card painting, page count unchanged) | `scenes = sameScenes`, `targets` = changed owners, `scope` optional | Yes; any membership change is refused |
| Insertion | kept IDs where their pages are, `null` for new pages; owners whose page moves must be targeted | Yes, through the gates; an insertion that would leave untargeted content behind is refused |
| Removal | the kept IDs only; dropped scenes retired with their furniture and owners whose only scenes they were | Yes, through the gates |
| Reorder | a permutation of the kept IDs; the moved owners targeted | Yes, through the gates; furniture moves with its frame |
| Full-story replacement | `replace: true`, every entry `null`, no `targets` | Yes, only when explicit. Customisation policy: element style overrides follow their owner (S3) where the element pairs; an edited element that cannot pair is reported in `replaced`; scene-level customisations of the retired scenes (requested duration, scene theme, user surface) are not carried and are listed in `reset`. With `scope`, every retired scene must be in it |
| AI regeneration that changes the page count and cannot state a verified map | — | **Refused until C3** (no caller is changed in C2a.1; the format-1 session keeps its format-1 path) |

How callers will build maps (C2a.4/C3, no UI change in C2a.1): AI edit with an unchanged page count and card painting
use `sameScenes`; a changed page count needs an operation that states where pages went, or an explicit user choice
of "replace all scenes" (`replace`). Ambiguity is never resolved by guessing: when the map cannot be verified,
preservation is refused, never assumed.

### 7.3 Membership and scope (M1, M2)
- An operation's scope is explicit: a set of scene IDs, and within them owners (logical objects) or element IDs.
  Default scope of a scene edit = that scene only.
- A change to an item's meaning (text, points, picture) changes every instance of it. Allowed only if the scope
  contains every scene of that object; otherwise `SCOPE_WIDENS` and the UI lists the scenes it would touch.
- A style or geometry change to one instance (element IDs in scope) is allowed; other instances stay byte-identical.
- Manual elements are never in an AI scope unless the user selected them by ID.
- Acceptance for every scoped operation: canonical bytes of out-of-scope frames and elements identical before and after.

### 7.4 Structural operations (semantics now; implemented in C3)

| Operation | Scene IDs | Elements |
|---|---|---|
| Edit inside scene S | unchanged | only S's scope changes (§7.3) |
| Insert a scene | new frame, fresh counter ID | new furniture `scene:<new>`; new items get counter IDs |
| Remove scene S | S retired, never reissued | S's furniture retired; owners whose only scene is S retired; an owner also in other scenes → `SCOPE_WIDENS` unless the scope includes them; manual elements never moved or removed |
| Reorder | IDs unchanged; only `frames[]` order and frame/element geometry change | ownership unchanged (it names IDs) |
| Restore a version / undo | IDs as in the snapshot; counters raised (F16) | as in the snapshot |

### 7.5 Duration (C2a-3, R-2)
- Scene time = `[shot.at, next shot.at)`; the scene starts at its shot, when its glide or cross-fade begins (R-2). The
  last scene ends at the film's end (including `TAIL`).
- Effective = `max(derived, requested)`. The difference is a hold on the scene's last state, inserted **before** the
  next shot; every later time (`born`, clips, shots, duration) moves by the hold. Transitions keep their length and
  easing. Reveals and narration are never compressed or cut.
- A scene the camera never visits has effective 0; its `durationMs` has no effect (shown in the Studio).
- Absent `durationMs` everywhere → timing identical to format 1. Preview and export share `filmOf`, so they agree.
- Determinism is per input `(document, speech lengths)`.
- Caps: requested ≤ 120 s (V5). Effective story length ≤ 600 s is enforced by the **operation gate** of new story
  generation and of any change that increases a duration (`STORY_TOO_LONG`, nothing changed), measured with the same
  `filmOf` and the speech lengths known at that time (`readSeconds` when none). Historical documents over 600 s stay
  valid and playable; reducing a duration is always allowed; narration is never truncated.

### 7.6 Style, scene themes and user overrides (M3)

**Mechanism.** `made` cannot tell which key the user changed (F6), and stored values are resolved (F14), so presence
cannot mean "user set". The smallest reliable addition is per-key provenance: `edited`.

| Rule | Detail |
|---|---|
| S1 Recording (client, C2a.4) | Every editor operation that changes a `MADE_KEYS` value of an element with `of` adds that key to its `edited` (sorted union); every change of `paper`/`glow`/`wash` on a frame adds it to the frame's `edited`. Undo, redo and restore carry it inside snapshots. Manual elements never get it |
| S2 `made` | Stays the fingerprint of the compiler's output, never of the overridden element |
| S3 Recompile / restyle of an element in scope | Start from the new compiled element; for each key in `was.edited ∩ STYLE_KEYS` keep `was[k]`; keep those keys in `edited`; other edited keys (geometry, text, ends) take the new compiled values, as today, and leave `edited` |
| S4 Reporting | `replaced` = in-scope paired elements where an edited non-style key changed value, plus legacy elements (made mismatch, no `edited`), plus (rev 3) retired elements that carried `edited`, including those of owners and scene furniture the operation removes. Preserved style overrides are not reported |
| S5 Legacy edits | Elements edited before format 2 have no per-key record and cannot be classified. They keep today's documented behaviour (new values win, reported, undo restores, F8). The upgrade does not invent `edited` |
| S6 Reset | Clearing `edited` keys ("reset to generated") is an explicit C3 action only |

**Scene theme inheritance (compile/edit time only; no render-time cascade).**
- Effective scene theme, per key `k ∈ {look, accent, ink, paper}`: `Frame.theme[k] ?? Lesson.theme[k] ?? style preset`.
- Story restyle writes `Lesson.theme` and recompiles all scenes: a scene that overrides `accent` keeps its accent and
  still inherits a new `ink`. "Replace scene overrides" is an explicit option that deletes the named keys from every
  `Frame.theme`.
- Scene restyle writes that frame's `theme` and recompiles with `scope = [that scene]` (§7.2–§7.3).

**Exact precedence of the page surface.** The renderer reads only `Frame.paper`/`glow`/`wash` (F10, F14). On each
compile or restyle of scene S, `Frame.paper` is:
1. kept as is if `"paper" ∈ S.edited` (the user's surface);
2. else the scene item's background, when its item sets one (builder rule, `board.ts:642-643`);
3. else the effective theme's paper (`S.theme.paper ?? Lesson.theme.paper`), when the theme cleaner accepts it (`design.ts:34`);
4. else the style preset's paper (`board.ts:887`); else absent.

`glow` and `wash` follow the same order (1 user, then today's builder rules with the effective theme). `Frame.theme.paper`
is therefore an input that can never override a user-set `Frame.paper`, and the renderer never reads it.

### 7.7 Typed renderer extension (C2a-8)
Nothing reserved in format 2. A later format may add `Frame.visual?: { kind: "<renderer>", … }` with one exact
validator per `kind`; unknown kinds or fields fail closed through the format ladder. A 3D scene is still a frame of
the same lesson, with the same timeline, identity, durations, scope rules and persistence.

## 8. Identity guarantees and their limits (M5)

| # | Guarantee (format 2) | How it is enforced |
|---|---|---|
| G1 | No lesson counter goes back across saves, devices, undo and restores | floor `next >= floor` (F15–F16), unchanged |
| G2 | Every scene created in format 2 has a counter ID `<key>:<n>` with `n < next`, never issued again by a compliant engine | §7.1, V4, U4 |
| G3 | An ID present in the **current stored revision** keeps its kind: element `type` (today) and frame vs element (new) | `checkIdentity`, `IDENTITY_CONFLICT` |
| G4 | A frame ID present in the current stored revision keeps its `lesson` | `checkIdentity`, `IDENTITY_CONFLICT at frames[i].lesson` (new) |

Not guaranteed (stated, not claimed):
- **N1.** An ID absent from the current revision and submitted again (undo after a save, a version restore, or
  reuse by a faulty client) is not checked against history. The server cannot tell legitimate restoration (the same
  ID, kind and lesson it last had) from unrelated reuse; the floor has no history (F15). Compliant engines never reuse
  (G1–G2); undo and restore bring back IDs exactly as snapshotted.
- **N2.** Legacy `frame<p>` IDs are not counter IDs. The floor does not cover them; protection is that no format-2
  path mints that pattern.

Floor stays `{v:1}`; no schema change. **Optional extension (not recommended now):** a floor `v:2` that records every
frame ID ever stored with its lesson and kind would turn N1 into a check for frames, but grows with every structural
regeneration and would need an eviction bound, after which it is again not a guarantee. Proposed only if the
developer wants it (decision D3).

## 9. Persistence and HTTP (M4)

### 9.1 Write-format flag (R-3)
- `DIAGRAM_CANVAS_WRITE_FORMAT`: unset → `1`; exactly `"1"` or `"2"` accepted; anything else (empty, `" 2"`, `"02"`,
  `"3"`) stops startup before listening. Read once per process; every instance of one environment must use the same
  value (activation restarts all of them).
- Write format `W`; stored row format `R` (= its `schemaVersion`).

### 9.2 GET
- `schemaVersion` always equals the returned `document.format` (M4).
- `R ≤ W`: document returned at format `W` (upgraded in memory when `R < W`), `schemaVersion = W`. No row is rewritten.
- `R > W` (format-2 row after a rollback to `W = 1`): document returned as format 2, `schemaVersion = 2`, authority
  reported `{state: "MAINTENANCE", writable: false}` (computed for the response; the stored authority row is not
  changed). Old client: `UNAVAILABLE` (F23), nothing written. New client: read-only canvas.
- No row: empty document of format `W`.
- Version list unchanged; version detail returns the stored document with its own stored `schemaVersion` (consistent
  pair, no rewrite). The new client accepts version details of 1 and 2 (preview upgrades in memory).

### 9.3 PUT: hashing, gates and error precedence

Hashing (exact):
- Envelope `schemaVersion = 1`: `text1 = JSON.stringify(readFormat1(document))`, hash
  `sha256(['SAVE_CANVAS', actor, project, operationId, expectedRevision, 1, text1])` — byte-identical to today (F18),
  so a committed format-1 retry still finds its receipt.
- Envelope `schemaVersion = 2`: the same with `2` and the format-2 canonical text.

Precedence (first failing step answers):

| # | Step | Answer |
|---|---|---|
| 1 | Body over 4 MiB | 413 `PAYLOAD_TOO_LARGE` |
| 2 | Envelope exact; `schemaVersion ∈ {1, 2}` | 400 `VALIDATION_ERROR` |
| 3 | Authentication, project WRITE access | 401 / 403 / 404 |
| 4 | Document: integer `format > 2` | 503 `CANVAS_UNAVAILABLE` (`FORMAT_TOO_NEW`) |
| 5 | Document `format ≠` envelope `schemaVersion`, or any validator refusal | 422 `CANVAS_INVALID` |
| 6 | Canonical text over 4 MiB | 413 |
| 7 | Transaction: project deleted | 404 `PROJECT_NOT_FOUND` |
| 8 | Receipt for this `operationId` (24 h) | original answer; other actor or hash → 409 `IDEMPOTENCY_KEY_REUSED` |
| 9 | Stored authority not writable | 409 `CANVAS_READ_ONLY` (state) |
| 10 | Write-format gate: request `<` W | 409 `CANVAS_READ_ONLY`, `MAINTENANCE`, `FORMAT_OUTDATED` |
| 11 | Write-format gate: request `>` W | 409 `CANVAS_READ_ONLY`, `MAINTENANCE`, `FORMAT_NOT_ENABLED` |
| 12 | Revision | 409 `REVISION_CONFLICT` |
| 13 | Downgrade guard: request format `<` stored `R` (reachable only with `W = 1`) | 409 `CANVAS_READ_ONLY`, `MAINTENANCE`, `FORMAT_DOWNGRADE` |
| 14 | Identity (G1, G3, G4) | 422 `CANVAS_INVALID` (`IDENTITY_REGRESSION` / `IDENTITY_CONFLICT`) |
| 15 | Write `schemaVersion = document.format`, floor, receipt | 200 |

- Receipt replay is authorization-safe: it runs only after step 3 (current WRITE access) and only for the same actor
  and hash (F19, unchanged). A member who lost access learns a retry's outcome by reading the canvas.
- The format gates come after the receipt (committed retries are distinguished) and before the revision (an old
  writer never enters a conflict loop). All format refusals use `CANVAS_READ_ONLY`, which every client version
  handles by stopping writes and keeping its draft (F22); no new code reaches an old client.
- Atomicity: steps 7–15 run in one transaction under the exclusive project lock and the row's `FOR UPDATE` lock. The
  UPDATE also requires `"schemaVersion" = <R read under the lock>` and `revision = expected`; the floor moves in the
  same statement (today). The flag cannot change inside a process. The DB CHECK (§11) is the last line.

### 9.4 Restore and versions
- Restore: receipt → authority → version found (else 404) → write-format gate (version format `> W` →
  `FORMAT_NOT_ENABLED`; row `R > W` → `FORMAT_DOWNGRADE`) → revision → read the version (1 or 2, upgraded in memory) → `restoreArchitecture` for
  `LEGACY_ARCHITECTURE` → `raiseToFloor` → V4 and identity checks → write at format `W`. Restore hashing unchanged.
- Create version: copies the locked row inside the database with its own `schemaVersion` (today). Allowed for rows of
  either format.

### 9.5 Drafts
- Format-1 drafts stay under `archloom.v2.canvas-draft:`; the new client writes format-2 drafts under
  `archloom.v3.canvas-draft:<user>:<project>`. An old client (after a rollback) therefore never sees, and never deletes,
  a format-2 draft (F24). The new client reads v3 first, else v2; it removes a v2 draft only after its content is
  saved or discarded.
- A v2 (format-1) draft is upgraded in memory; its `base` is kept exactly.
- (PR #59 integration-review correction IR-1) The upgraded draft records its v2 source as `from` (exact text) and
  `fromBase` (that draft's own base, independent of the upgraded draft's later save base). The v2 draft is removed (on
  save, Discard, or a v3 draft equal to the server) only while both its text and its base still match; any other v2
  draft, including one with the same text against another base, is kept. A v3 draft without `fromBase` (written
  before IR-1) stays recoverable and never removes a v2 draft.
- `base = revision`: offered as today; continuing saves against `base`.
- `base ≠ revision` (stale upgraded draft): continuing sends its first save with `expectedRevision = base`, so the
  server answers `REVISION_CONFLICT` and the existing conflict recovery runs ("Load latest" or "Keep mine" with
  confirmation). It never overwrites silently. (Format-2 drafts keep today's accepted U5 behaviour.)
- A draft that cannot be upgraded is kept and reported, not deleted, by the new client.

### 9.6 Clients
- New client (C2a.4): accepts GET `schemaVersion` 2 normally. `schemaVersion` 1 (server still at `W = 1`): read-only
  canvas, no writes (it cannot write format 1). Writes exactly format 2.
- Old client: unchanged; meets format 2 only as `UNAVAILABLE` (GET) or `CANVAS_READ_ONLY` (PUT).

## 10. Persistence matrix

`W` = server write format; rows = what is stored for the project.

| Actor \ state | W=1, row 1 | W=1, row 2 (rollback) | W=2, row 1 | W=2, row 2 |
|---|---|---|---|---|
| Old client GET | works (today) | `UNAVAILABLE`, error screen | `UNAVAILABLE` | `UNAVAILABLE` |
| Old client PUT (new op) | saves 1 | `CANVAS_READ_ONLY` `FORMAT_DOWNGRADE` | `CANVAS_READ_ONLY` `FORMAT_OUTDATED` | `CANVAS_READ_ONLY` `FORMAT_OUTDATED` |
| Old client committed retry | original receipt | original receipt | original receipt | original receipt |
| New client GET | read-only (`schemaVersion` 1) | read-only (`MAINTENANCE`) | upgraded, writable | writable |
| New client PUT | `FORMAT_NOT_ENABLED` (not sent: read-only) | `FORMAT_NOT_ENABLED` | saves 2; row becomes 2 | saves 2 |
| Restore of a format-1 version | as today | `FORMAT_DOWNGRADE` | writes 2 | writes 2 |
| Restore of a format-2 version | `FORMAT_NOT_ENABLED` | `FORMAT_NOT_ENABLED` | writes 2 | writes 2 |
| Old server (before C2a.3), any format-2 PUT | refused at envelope (400) and by the DB CHECK | — | — | — |

No cell writes a format-1 document over a format-2 row, and no cell drops data.

## 11. Migration boundary, activation and rollback

### 11.1 Migration (C2a-6; created in C2a.2 `59f43e0`, applied to the isolated test database only)

```sql
-- prisma/migrations/20261214120000_canvas_format_2/migration.sql (created C2a.2; one explicit transaction)
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CanvasDocument"
  DROP CONSTRAINT "CanvasDocument_schemaVersion_check",
  ADD CONSTRAINT "CanvasDocument_schemaVersion_check" CHECK ("schemaVersion" IN (1, 2)),
  DROP CONSTRAINT "CanvasDocument_document_check",
  ADD CONSTRAINT "CanvasDocument_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND jsonb_typeof("document" -> 'format') IS NOT DISTINCT FROM 'number'
      AND ("document" -> 'format') IS NOT DISTINCT FROM to_jsonb("schemaVersion")
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'frames') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'lessons') IS NOT DISTINCT FROM 'array');
ALTER TABLE "CanvasVersion"
  DROP CONSTRAINT "CanvasVersion_schemaVersion_check",
  ADD CONSTRAINT "CanvasVersion_schemaVersion_check" CHECK ("schemaVersion" IN (1, 2)),
  DROP CONSTRAINT "CanvasVersion_document_check",
  ADD CONSTRAINT "CanvasVersion_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND jsonb_typeof("document" -> 'format') IS NOT DISTINCT FROM 'number'
      AND ("document" -> 'format') IS NOT DISTINCT FROM to_jsonb("schemaVersion")
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array');
COMMIT;
```

- C2a.2 (rehearsed on disposable Postgres 17): Prisma 7.10 applies a migration file **without** a transaction; without
  the explicit `BEGIN`/`COMMIT` a violating `CanvasVersion` row left `CanvasDocument` already changed. With it, a
  failure changes nothing and recovery is: fix the row, `prisma migrate resolve --rolled-back`, deploy again.
- `IS NOT DISTINCT FROM` makes a missing or `null` format **false**, closing the hole in F26. Executed on the
  expression (read-only `SELECT`): missing, `null`, `"1"`, `1.5`, format/schema mismatch and `3` are rejected; `1` with
  schema 1 and `2` with schema 2 pass; `1.0` passes (numerically 1, as today).
- Additive for valid data: every existing row has `format = 1` and `schemaVersion = 1`, so it satisfies the new
  constraints. Adding a CHECK validates existing rows; a row that fails (for example a missing format the old CHECK let
  through) aborts the migration with nothing changed, which is the wanted outcome. The rehearsal (C2a.2) runs a
  `SELECT` for such rows first.
- Unchanged: every other constraint (`revision`, `updatedBy`, `identity`, `kind`, names, hashes, keys), grants,
  triggers, indexes. No data rewrite. Down migration: the reverse pair, valid only while no format-2 row exists.
- Revert (rehearsed in C2a.2; not a Prisma migration, run by the owner only with its own approval). It keeps the F26 fix
  (`IS NOT DISTINCT FROM '1'::jsonb`: a missing format stays refused) and is refused by its own validation while any
  format-2 row or version exists (23514), changing nothing:

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CanvasDocument"
  DROP CONSTRAINT "CanvasDocument_schemaVersion_check",
  ADD CONSTRAINT "CanvasDocument_schemaVersion_check" CHECK ("schemaVersion" = 1),
  DROP CONSTRAINT "CanvasDocument_document_check",
  ADD CONSTRAINT "CanvasDocument_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND ("document" -> 'format') IS NOT DISTINCT FROM '1'::jsonb
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'frames') IS NOT DISTINCT FROM 'array'
      AND jsonb_typeof("document" -> 'lessons') IS NOT DISTINCT FROM 'array');
ALTER TABLE "CanvasVersion"
  DROP CONSTRAINT "CanvasVersion_schemaVersion_check",
  ADD CONSTRAINT "CanvasVersion_schemaVersion_check" CHECK ("schemaVersion" = 1),
  DROP CONSTRAINT "CanvasVersion_document_check",
  ADD CONSTRAINT "CanvasVersion_document_check" CHECK (
      jsonb_typeof("document") = 'object'
      AND ("document" -> 'format') IS NOT DISTINCT FROM '1'::jsonb
      AND jsonb_typeof("document" -> 'elements') IS NOT DISTINCT FROM 'array');
COMMIT;
```
- T-M4-SQL is versioned as `creator-first/c2a2-evidence/t-m4-sql.sql` (always rolled back).

### 11.2 Activation readiness and old-writer shutdown

| Step | What | Ready when |
|---|---|---|
| A0 | Migration applied (separate approval; isolated test DB, then development) | `pg_get_constraintdef` of the four constraints equals the normalized definitions recorded by the C2a.2 rehearsal (PostgreSQL normalizes the text, so §11.1 cannot match literally); T-M4-SQL passes |
| A1 | Server C2a.3 deployed with `W = 1` | old client behaviour unchanged (golden hash and response tests); format-2 rows readable; startup refuses bad flag values |
| A2 | Activation window: set `W = 2`, restart every diagram-service instance, deploy the C2a.4 client | — |
| A3 | Old-writer shutdown | No push exists to old tabs. Each old tab's next save gets `CANVAS_READ_ONLY` (`FORMAT_OUTDATED`): it stops writing and keeps its draft; on reload it gets the new client, which offers the upgraded draft (§9.5). A committed retry still gets its receipt |

Between A2's server restart and the client deploy, an old client that loads gets the error screen (fail closed, no
write). Locally that window is seconds.

### 11.3 Rollback

| When | Action | Effect |
|---|---|---|
| Before any format-2 row | Set `W = 1`, redeploy the old client | Exactly today; the widened CHECK is harmless |
| After format-2 rows exist | Set `W = 1`; keep the new client or redeploy the old one | Format-2 projects: read-only (`MAINTENANCE`) for the new client, error screen for the old one; never down-converted, never overwritten (`FORMAT_DOWNGRADE`). Format-1 projects: writable with the old client, read-only with the new one. Format-2 drafts stay under the v3 key |
| Return | Set `W = 2` again | All projects writable with the new client |
| Reverting the migration | Only while no row or version has format 2 | Otherwise refused by the constraint itself |

A lossy 2 → 1 down-converter remains out of scope (its own approval if ever wanted).

## 12. Acceptance tests

Each test names its unit. "Film identical" = equal `pages`, `born`, `clips`, shot times and rects, and `duration`.

**M1 Stable scene identity**
- T-M1-1 (C2a.1) Recompile with `sameScenes` after an item edit inside scene 2 keeps every frame ID; out-of-scope frames
  and elements are byte-identical.
- T-M1-2 Explicit full-story replacement (all-`null` map with `replace`, rev 3 §7.2): old scene IDs retired (absent,
  never reissued), fresh counter IDs above `next`; no old ID is preserved by position.
- T-M1-3 Map length ≠ pages → `SCENE_MAP_MISMATCH`; unknown, foreign-lesson or duplicate ID → `SCENE_MAP_INVALID`;
  document unchanged in each case.
- T-M1-4 A map that swaps two scenes whose untargeted owners stay put → `SCENE_MEMBERSHIP_CHANGED`.
- T-M1-5 Repeated item: fixture with one owner in scenes 1 and 3; a semantic edit scoped to scene 1 → `SCOPE_WIDENS`
  listing scene 3; with scope {1, 3} it passes.
- T-M1-6 Overlapping frames: a content element whose centre is in two frames → `SCENE_MEMBERSHIP_AMBIGUOUS` when its
  owner is targeted; passes when the element ID is named; playback (first match) unchanged.
- T-M1-7 Card painting with a changed page count is refused; with an unchanged count IDs are kept.
- T-M1-8 Insert, remove and reorder fixtures follow §7.4; no retired ID returns after undo, redo and restore.
- T-M1-9 `scenesOf` returns frame IDs; shots match frames by ID (two frames at the same `x`,`y` stay distinct).

**M2 Composite objects**
- T-M2-1 A card of up to 27 primitives is one logical object: all share the owner, each keeps a unique ID.
- T-M2-2 Cross-scene correspondence only by owner: two scenes with identical headline text and geometry but different
  owners never correspond; a story-wide object operation on owner `docs` touches only `docs` elements.
- T-M2-3 No `obj` field exists: an element with `obj` is refused `UNKNOWN_FIELD`.

**M3 Styles and overrides**
- T-M3-1 Element with `edited: ["fill"]`: story restyle changes its stroke, keeps its fill; `made` = new compiler
  fingerprint; not in `replaced`.
- T-M3-2 Element with `edited: ["x", "fill"]`: recompile keeps fill, takes new x, `edited` becomes `["fill"]`, reported
  in `replaced`.
- T-M3-3 Legacy element (made mismatch, no `edited`): behaviour equals `6172140` (new values, reported).
- T-M3-4 `sceneTheme`: per-key inheritance; a story restyle of `ink` reaches a scene that overrides only `accent`.
- T-M3-5 Surface precedence: user `edited: ["paper"]` beats scene item background beats `Frame.theme.paper` beats
  `Lesson.theme.paper` beats preset; the renderer output depends only on `Frame.paper`.
- T-M3-6 V6–V8 refusals (`theme: {}`, unsorted, unknown key, key not present, `edited` without `of`).

**M4 Persistence, drafts, deployment**
- T-M4-1 (C2a.3) Golden hash: for a fixture body, the format-1 hash computed by C2a.3 equals the hash computed by code
  at `6172140`, byte for byte.
- T-M4-2 Committed format-1 save, then `W = 2`, then the same request → original answer, nothing written.
- T-M4-3 New format-1 save with `W = 2` → 409 `CANVAS_READ_ONLY` `FORMAT_OUTDATED`, even over a format-1 row, even with
  a stale revision (before `REVISION_CONFLICT`); the old client stops writing (Jest on `board-sync`).
- T-M4-4 `W = 1`: format-2 PUT → `FORMAT_NOT_ENABLED`; format-1 PUT over a format-2 row → `FORMAT_DOWNGRADE`; nothing
  written; receipts still replay.
- T-M4-5 Precedence: one request per row of §9.3 proves the order (including receipt before authority and format).
- T-M4-6 Replay safety: another actor with the same `operationId` → `IDEMPOTENCY_KEY_REUSED`; a member without WRITE →
  403 before any receipt lookup.
- T-M4-7 GET `schemaVersion` equals `document.format` in all four matrix columns; `R > W` reports `MAINTENANCE`, and the
  new client parses it as read-only (not `UNAVAILABLE`); the old client fails closed (`UNAVAILABLE`, nothing written).
- T-M4-8 Atomicity: concurrent saves and a restore under the lock; the UPDATE refuses a changed `schemaVersion`; no
  partially written floor.
- T-M4-9 Startup: unset → 1; `"1"`, `"2"` accepted; `""`, `" 2"`, `"02"`, `"3"` stop startup.
- T-M4-10 (C2a.4) Stale upgraded v2 draft → first save uses `base` → conflict recovery; `base = revision` → saves 2.
- T-M4-11 Rollback: a v3 draft is invisible to the old client's `usable()` and survives; a v2 draft that cannot be
  upgraded is kept by the new client.
- T-M4-SQL (C2a.2, isolated test DB only) For both tables, inserts with format missing, `null`, `"1"`, `3`, and
  format/schema mismatch are rejected; format 1/schema 1 and format 2/schema 2 accepted; every other constraint still
  rejects its own violation; existing rows of the U6 rehearsal copy pass.

**M5 Historical identity and upgrade safety**
- T-M5-1 Upgrade is deterministic (same bytes twice) and idempotent (format 2 unchanged) on every repository sample, the
  RAG fixture and the 40-lesson fixture; film identical before and after.
- T-M5-2 Legacy `l3:frame0..2` kept verbatim; furniture rewritten to the n-th frame of the lesson in `frames[]` order,
  including a fixture whose frames were reordered in format 1.
- T-M5-3 Counter-form frame ID `l3:35` with `next = 29` → upgraded `next = 36`; the compiler then never issues `l3:35`.
- T-M5-4 (rev 3, U5) Item `page0` collision fixture: upgrade refused with `UPGRADE_AMBIGUOUS` at the item, the
  format-1 document unchanged and playable; an out-of-range `page9` keeps its owner; `compileLesson` refuses new
  `page<n>`/`footer` item IDs (`RESERVED_ITEM_ID`).
- T-M5-5 Upgrade uses no geometry: moving content elements between frames in the input changes no owner in the output.
- T-M5-6 Identity: frame ID in the stored revision returning as an element, or frame changing lesson →
  `IDENTITY_CONFLICT`; a removed frame restored by undo or version restore passes; reuse of an absent ID is accepted
  (documents N1; asserted so the limit cannot silently change).
- T-M5-7 Restore of a format-1 version into a format-2 project: upgrade → `raiseToFloor` → counters above floor; no
  element ID reissued.

**Carried from revision 1 (unchanged in intent)**
- Format 2 round-trips byte-identically; format 3 fails closed (client error, server 503); unknown field refused.
- Held lessons, manual content, Code Reel captions and `LEGACY_ARCHITECTURE` restore: film identical after upgrade.
- Duration: absent → identical film; 2.65 s derived + 5 s requested → 5 s effective, later times +2.35 s; transitions
  unchanged; 600 s gate refuses a generation or extension and accepts a reduction; a historical 700 s document loads
  and plays.
- Budget: 40-lesson performance budget (≤ 256 MB heap) and 4 MiB envelope unchanged.

**Revision 3**
- T-R3-1 (U5) Out-of-range page-like item (`page9`, 3 frames): upgrade keeps its owner, IDs and film; it redraws in
  place. In-range (`page1`, and K10's single-page `page0`): `UPGRADE_AMBIGUOUS` at the item; the format-1 document
  still parses and plays. Item `footer`: nothing rewritten. Format 2 refuses `page<n>` once frame `n` exists.
- T-R3-2 (§7.2) All-null map without `replace` → `REPLACE_REQUIRED`; `replace` with targets or a kept ID →
  `SCENE_MAP_INVALID`; `replace` with a narrower scope → `SCOPE_WIDENS`; insertion after and before kept scenes;
  insertion that leaves untargeted content behind → `SCENE_MEMBERSHIP_CHANGED`; `reset` lists retired customised
  scenes; an edited element that pairs keeps its override, one that cannot is reported.
- T-R3-3 (T-M3-5) A scene item's background beats `Frame.theme.paper`; the user's surface beats both.
- T-R3-4 (S5) Historical format-1 edits: upgrade invents no `edited` and keeps every value; untargeted and manual
  elements stay byte-identical on recompile; targeted legacy edits are reported exactly as the format-1 path does.
- T-R3-5 Preview/export source frames: for every sample and the U5 fixture, format 1 and its upgrade give the same
  duration and, at every 1/30 s, the same camera (`lookAt`), scene change (`sceneAt`), caption (`clipAt`) and set of
  visible elements.
- T-R3-6 (review 2) A story grown past a kept `page<n>` item → `RESERVED_ITEM_ID` at the item for every target set, the
  stored story untouched; below `n` the item keeps owner and IDs. Removing a scene, and a replacement, report retired
  elements that carried `edited`. A user's move of one element (or one left between frames) does not block a targeted
  edit of another owner; a map that moves an owner's page still does, also when the owner was only restyled (it is
  not refused only when every element of the owner was moved). A redraw with kept counter-form frame IDs returns
  `next` above them, and its element IDs skip those frame IDs.

## 13. Implementation units (sequence kept)

| Unit | Content | Writes | Approval |
|---|---|---|---|
| C2a.1 | canvas-core: format-2 types and validator (V1–V9), frozen `readFormat1`, `UPGRADES[1]` (U1–U8), compile/recompile with scene maps and gates (§7.1–§7.3), `edited` handling (S2–S5), `sceneTheme`, duration holds and `Film.shots[].frame`, `scenesOf` IDs, identity G3–G4; tests M1–M3, M5 and carried tests | library only; no server, DB or UI | go-ahead |
| C2a.2 | Migration §11.1 created and applied to the **isolated test database** only; T-M4-SQL; rehearsal on the U6 copy | test DB | **separate migration approval**; development DB later, separately |
| C2a.3 | diagram-service: reads 1 and 2, flag, GET rules, PUT/restore precedence, hashing, gates, atomic UPDATE; tests M4-1…9 | server | go-ahead |
| C2a.4 | client: `schemaVersion` 1/2 handling, v3 drafts, stale-draft rule, `edited` recording (S1), Studio scene IDs and requested/effective display; tests M4-10, M4-11 | client | go-ahead |

## 14. Decisions requested

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Approve this revision as the normative C2a contract (K1–K12, M1–M5) | Approve |
| D2 | M2: logical object = existing owner; `obj` withdrawn (no new field) | Approve |
| D3 | M5: keep the floor at `v:1` with N1/N2 documented, rather than a history-recording floor `v:2` | Keep `v:1` |
| D4 | M4: all format refusals as `CANVAS_READ_ONLY` + `MAINTENANCE` + `reason`, instead of new codes | Approve |
| D5 | M4: the stale-draft rule applies to upgraded (format-1) drafts only; format-2 drafts keep U5 behaviour | Approve |
| D6 | C2a-6: the corrected CHECK in §11.1 (also closes the missing-format hole F26) | Approve the text; execution stays separate |

Revision 3 decisions ("C2a.1 Final Correction and Acceptance", decided):

| ID | Decision | Where |
|---|---|---|
| R3-D1 | Legacy upgrade safety: lossless resolution where possible, refusal (`UPGRADE_AMBIGUOUS`) where ownership is genuinely ambiguous, the format-1 document preserved | §6 U2, U5, U8; §5 V2 |
| R3-D2 | Structural AI edits: gates kept; targeted edit, insertion, removal, reorder and explicit full-story replacement distinguished by the plan; all-null maps need `replace` and keep scope protection; unverifiable regeneration refused until C3 | §7.2 |
| R3-D3 | Recorded deviations approved: parallel format-2 API as a compatibility boundary (no second renderer); `{frames}` compile option; internal `SCENE_THEME_MISMATCH`; `CANVAS_FORMAT` stays 1 until coordinated activation | §4.1, §7.1, §7.2, §16 |

## 15. Change record

| Revision-1 item | Status in revision 2 |
|---|---|
| §5.1/A1 "recompile pairs frames by position", page-count rule `min(old, new)` | **Withdrawn** (M1). Replaced by explicit scene maps with verification (§7.2) |
| §5/§6 `Frame.scene: true` | **Withdrawn** (R-1) |
| §5.3/A5/C2a-4 `obj` key, unique per frame | **Withdrawn** (M2). Logical object = owner (§3) |
| §5.1 "AI elements name their owner page by position"; upgrade rewrites all owners | **Corrected** (K1): only furniture `page<n>` is rewritten (§6 U2) |
| A1 "elements owned by a removed scene are removed with it" | **Corrected** (K2): §7.4 removal rule |
| A1/A2 kind check across saves | **Corrected** (K3): G3/G4 against the current revision; N1 stated |
| A4/C2a-5 "explicit by presence" for style | **Replaced** (M3): per-key `edited`, per-key theme inheritance, surface precedence (§7.6) |
| A3/C2a-3 duration floor | **Kept**, with the approved caps and the gate placement (§7.5) |
| A7/§12.5 `FORMAT_DOWNGRADE` and `FORMAT_NOT_ENABLED` as new 409 codes; `writable: false` signal | **Replaced** (K7–K9): `CANVAS_READ_ONLY` + `reason`; `MAINTENANCE` for `R > W` (§9) |
| A7 "hash with the request's version" | **Made exact** (K11): frozen format-1 canonical text (§9.3) |
| A7 drafts "upgraded on load; saved as 2" | **Made safe** (M4): base kept, stale → conflict recovery, v3 key (§9.5) |
| §6 deploy order migration → server → client → flag | **Replaced**: A0 → A1 → A2 (flag and client together) → A3 (§11.2) |
| C2a-6 CHECK widening | **Kept**, CHECK text corrected for missing/null format (F26) |
| C2a-8 typed `visual` later | **Kept** (§7.7) |
| C2a-9 frame/element cross-use | **Kept** as G3, plus G4 |
| R-2 scene start and hold | **Kept** (§7.5) |
| R-3 flag | **Kept**, startup validation exact (§9.1) |
| §11/§12 review dossier text | Superseded by this revision; its RAG example kept in §4.3 |

## 16. Change record, revision 2 → 3

| Revision-2 text | Revision 3 |
|---|---|
| §4.1 `CANVAS_FORMAT = 2`; `CanvasDocument = { format: 2 }` | **Deferred** to coordinated activation (C2a.3/C2a.4): `CANVAS_FORMAT` stays 1, the format-1 type and API are unchanged; format 2 is `CANVAS_FORMAT_2`, `CanvasDocument2`, `AnyCanvasDocument` |
| §4.1 `readFormat1`, `UPGRADES[1]` | **Named as built**: the frozen reader is `parseCanvasDocument`; the upgrade is `upgradeToFormat2` (returns `Upgraded2`); `upgradeCanvasDocument` stays the format-1 ladder until activation |
| §4.1/§7.1 `compileLesson(src, origin, sceneIds)` | **Named as built**: `compileLesson(src, origin, { frames? })`, which also carries each kept scene's duration, theme and user surface |
| §4.1/§7.2 `recompileLesson(…, scenes, scope?)` | **Named as built**: `recompileLesson2(…, targets, { scenes, scope?, named?, replace? })`; `recompileLesson` stays the format-1 path. One builder and one renderer serve both; the parallel API is a compatibility boundary only |
| §7.2 refusals | **Added**: `SCENE_THEME_MISMATCH` (a scene theme that changes a page's structure), `REPLACE_REQUIRED`; `SCENE_MAP_INVALID` also covers `replace` misuse and unknown `scope` IDs. All are in-memory operation results, not document reasons |
| §7.2 caller table "AI edit, page count changed → all `null`, no refusal" | **Corrected** (R3-D2): an all-null map is a full-story replacement and must be explicit (`replace`); it targets every owner and keeps scope protection. Unverifiable regeneration is refused until C3 |
| §7.2 membership "scenes after (under the map)" | **Made exact**: checked where untargeted elements stay drawn, and the map's placement against where the compiler drew the owner (unchanged elements only, review 2 N3). A moved kept frame takes its furniture |
| §7.2 legacy `page<n>` items on recompile | **Added** (review 2 N1): only builder furniture becomes `scene:<id>`; a drawing that reaches a kept `page<n>` item is refused (`RESERVED_ITEM_ID`). A redraw with kept counter-form frame IDs keeps `next` above them (N4) and numbers its elements around them (review 3 F2). Restyle-only elements count as compiler-placed for the map check (review 3 F1). Future (review 3): F3 a multi-page content owner with partly moved elements may be refused (`drawn ⊆ planned` would relax it; no sample reaches it); F5 removals could also report `reset` for dropped customised scenes |
| §6 U2 "`n < k` is guaranteed by format 1"; U5 "`page<n>` items become furniture" | **Corrected** (R3-D1): false for items named `page<n>` with `n ≥ k`; those keep their owner (lossless). `n < k` is ambiguous and refused (`UPGRADE_AMBIGUOUS`). §5 V2 allows that legacy owner only while no frame `n` exists |
| §6 new content gate | **Made exact**: new content only; redraws and recompiles keep items the lesson already has |
| S3/S4 pairing and reporting | **Added**: edited keys masked when pairing; unpairable edited elements, and edited elements of removed owners and furniture (review 2 N2), reported in `replaced` |
| §7.5 shot matching | **Made exact**: format 2 matches shots to frames by ID (T-M1-9); format 1 keeps matching by place, unchanged |

## 17. Implementation notes, C2a.2–C2a.4 (2026-12-14)

| Item | Record |
|---|---|
| §11.1 transaction (C2a.2) | `BEGIN` / `SET LOCAL lock_timeout = '5s'` / `COMMIT` added in the implementing commit `59f43e0` (Prisma 7.10 does not wrap a migration in a transaction; rehearsed). Revert text and T-M4-SQL now recorded in §11.1; A0 restated against normalized definitions (independent STRICT migration review, PASS WITH NON-BLOCKING) |
| §9.3 format refusals | `CANVAS_READ_ONLY` carries `state: "MAINTENANCE"` and `reason` (`FORMAT_OUTDATED`, `FORMAT_NOT_ENABLED`, `FORMAT_DOWNGRADE`, `UPGRADE_AMBIGUOUS`); the stored authority's own refusal carries no `reason`. The old client maps it to `READ_ONLY` by `state` (verified) |
| §9.4 at `W = 1` | Restore is exactly as before C2a.3 (§10 "as today"): the format-2 reader and the identity rules G3–G4 apply to restores written at `W = 2` |
| **Amendment A-17.1 (approved by the developer 2026-12-14)**: U5 row at `W = 2` | A format-1 row whose upgrade is `UPGRADE_AMBIGUOUS` cannot be returned at format `W` (§9.2). Implemented, fail-safe: GET returns it unchanged with `schemaVersion = 1` and `{state: "MAINTENANCE", writable: false}` (computed, stored authority unchanged); every save and restore over it at `W = 2` is `CANVAS_READ_ONLY` `UPGRADE_AMBIGUOUS` (enforced as reported), nothing written. Recovery: roll back to `W = 1` (writable as today) until an approved repair exists. §10 deviation: the old client at `W = 2` reads this one case as a read-only canvas instead of `UNAVAILABLE` (it still cannot write). A restore of an ambiguous **version** into a non-ambiguous project at `W = 2` is 422 `UPGRADE_AMBIGUOUS` at `version.…` |
| A-17.1 precedence (C2a.3 delta review, non-blocking) | `UPGRADE_AMBIGUOUS` is checked after §9.3 step 13 for saves (so receipt replay, `FORMAT_OUTDATED` and `REVISION_CONFLICT` answer first) and, for restores, after the revision check (row first, then the version's own 422) |
| **Amendment A-17.2 (developer decision 2026-12-14, "Dual-format")**: §9.6 and §10 for the new client | The C2a.4 client is dual-format and follows the server: GET `schemaVersion` 1 opens a format-1 canvas that stays **writable** under its authority (`W = 1`: saved as format 1, v2 drafts, exactly as before); `schemaVersion` 2 opens format 2 (saved as format 2, v3 drafts). The envelope `schemaVersion` is the format of the text the session wrote, the session never converts a document, so a format-2 canvas is never sent as format 1 (no silent downgrade). §10 cells changed: "New client GET, W=1 row 1" = writable format 1 (was read-only); "New client PUT, W=1 row 1" = saves 1. §11.3 "Format-1 projects: … read-only with the new one" becomes writable with the new one. Unchanged: format-2 rows at `W = 1` read-only (`MAINTENANCE`); A-17.1 rows read-only; every format refusal stops writes and keeps the draft |
| §10 cell "W=1, row 1, restore of a format-2 version" | Not reachable through the service (a format-2 version needs a format-2 row, which never returns to format 1); its gate (`FORMAT_NOT_ENABLED`) is tested over a format-2 row |

