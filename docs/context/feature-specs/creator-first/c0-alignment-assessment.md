# C0 — Creator-first alignment assessment (proposal vs repository)

- Date: 2026-12-09. Status: **ACCEPTED** (developer, 2026-12-09): D-1, D-4, D-5, D-6, D-7, D-13 approved; D-2 approved with
  safeguards (executed in C0); D-3 approved in principle (contract via the C2a proposal; a scene is **not** assumed to be
  one `LessonStep` — a scene may hold several reveal steps, animations, camera actions and narration lines); D-8 approved
  with clarification (hide general architecture authoring and free-form drawing tools, keep contextual selection and
  styling of generated 2D objects: fonts, text colours, boxes, fills, strokes); D-9 approved as a target subject to route
  verification; D-10 approved as a roadmap only (no destructive retirement); D-11 approved as a design direction (keep
  existing chat rows, separate migration approval); D-12 separate provider-call approval with a budget; D-14 deferred
  until the 2D MVP is accepted. §4 M-c and §7 B2 below are superseded by the C2a contract proposal.
- Inputs: `ARCHLOOM_Creator_First_Product_and_AI_Storytelling_Proposal.pdf` (26 pages, text and all figures read),
  integrated tree `integration/magic-canvas-dev` @ `fb67f24` (worktree `~/Desktop/nx-u5-reliability-rehearsal`),
  main checkout `feature/magic-canvas-integration` @ `034bf62` + uncommitted P3 (read only).
- All paths are relative to the integrated tree unless marked *(main checkout)*. Line numbers are at `fb67f24`.
- Developer decisions already given (2026-12-09): E5/F11 deferred; E9 retained, no chat-row deletion; E10 prioritised;
  E11 paused pending this revision; synthetic project cleanup deferred; R16 retained.

## 1. Verdict

The proposal assumes more has to be built than is the case. The engine already contains:

- **A 2D storyboard generator:** Creative mode makes 4–10 scenes, each with narration.
- **A deterministic, seekable frame renderer.**
- **A client-side MP4 exporter** with TTS narration and captions.
- **One canonical, versioned, revision-safe document** with stable IDs.

What is missing is mostly product surface, not engine:

- **No Studio shell:** no scene strip, scrubbable preview or export button.
- **Chat is not separate from the canvas.** Every question also draws a lesson on the shared board.
- **No typed edit operations.** AI edits re-emit whole lessons.
- **No first-class scene identity or duration in the document.**
- **No cost tracking or provider deadlines.**

The PDF's C4 "build MP4 export" becomes "expose and verify the existing exporter". C2 becomes "promote lessons and steps to stories and scenes" rather than a new document model.

Corrections to the PDF's own assumptions (p. 3, p. 18):

| PDF says | Repository fact |
|---|---|
| "PNG export was verified, not full narrated video export" | An MP4 path exists in code: `libs/canvas-web/src/lib/video.ts:58` `exportVideo` (WebCodecs H.264 + `mediabunny` 1.66.5, already in `package.json:98`), narration via `speakAll` (:15) → tutor-service `/speech`, captions in `frame.ts:130` `drawFilm`. **No acceptance evidence exists**, so C4 is verification and hardening. |
| Story generation is new | Creative mode: `apps/tutor-service/src/ai/lesson.ts:76` `CREATIVE` ("storyboard of 4 to 10 scenes"), rendered by `creativeScene` (`libs/canvas-core/src/lib/board.ts:626`), backgrounds and widgets in `reel.ts`. |
| Paper style and motion graphics need a theme system | 9 styles exist in `STYLES` (`board.ts:118`: whiteboard, pipeline, spotlight, codereel, creative, …). Paper/background presets are in `reel.ts:28` `BACKGROUNDS`; per-lesson `Theme {look, accent, ink, paper}` is in `design.ts:6`, with contrast checks in `cleanDesign`/`themeOf`. |
| 9:16 / 16:9 are new | `PageShape` square/portrait/landscape (`board.ts:90`, `RATIO` :101), `bestFilm(src, aspect)` (`timeline.ts:123`), export ratio parsing (`exportAsk.ts:54`). |
| Chat panels are new | Typed chat parts already exist: `Part` union with `flow`, `bars`, `sim`, `quiz`, `table`… (`libs/canvas-core/src/lib/answer.ts:6-17`). They are rendered by fixed React functions (`libs/canvas-web/src/lib/Parts.tsx:15-75`), never generated code. |

## 2. What already exists (mapped to the proposal)

| Proposal element (page) | Exists as | Files |
|---|---|---|
| One canonical document, stable IDs (p. 10–11) | `CanvasDocument {format:1, elements, frames, lessons}` with a strict validator, canonical serialisation, a 4 MiB envelope and FORMAT_TOO_NEW fail-closed | `libs/canvas-core/src/lib/document.ts:13,34,262,275,293`; server mapping `apps/diagram-service/src/canvas-document.ts:16` |
| Identity rules | Compiler IDs `<lessonKey>:<n>` never reissued; identity floor | `document.ts:253`; `identity.ts:15,39,50,58` |
| Format ladder (U3) | `UPGRADES` is empty; `upgradeCanvasDocument` | `document.ts:285-286` |
| Persistence, revision, idempotency (p. 11) | `CanvasDocument`, `CanvasVersion` (50), `CanvasSaveOperation` receipts, `CanvasWriteAuthority` with DB triggers | `apps/diagram-service/src/canvas-store.ts`, `canvas-routes.ts`, `prisma/migrations/20261208120000_canvas_persistence/migration.sql` |
| Undo/redo, one entry per AI landing (p. 14) | `History` (100 entries / 32 MiB); `CanvasSession.commit/undo/redo/land` with epoch + stamp stale guard | `history.ts:8,20`; `canvas-session.ts:48,93,106-109,190-221` |
| Story ≈ lesson, scene ≈ step (p. 10) | `Lesson {key, header, theme?, shape?, steps[]…}`, `LessonStep {say, items, show[]}` | `document.ts:25-33` |
| Deterministic timeline (p. 18) | `Film {pages, els, born, clips, shots, duration}`; `filmOf(doc, key, speech?)` shared by Play and export; pure `lookAt/sceneAt/clipAt(f,t)` | `timeline.ts:14-19,79,137,144,151` |
| Motion vocabulary (p. 12) | Entrances `rise/pop/blur/count/type`; flow dots on arrows; part verbs `pop/pulse/spin/swing/bob/blink/fill/drain/grow/flow`; 28 card animations | `elements.ts:40,355`; `compose.ts:21,31`; `anim.ts:7,603` |
| 2D renderer (p. 12) | Canvas2D `drawEl/drawNode` on a minimal `Surface`; export frame `drawFilm(ctx, film, t, w, h)` with safe area, captions band, watermark | `elements.ts:192,278,340`; `libs/canvas-web/src/lib/frame.ts:123,130,210` |
| Narration and captions (p. 18) | `say` lines → `Film.clips`; live `speechSynthesis`; export TTS via `/speech` (6 Orpheus voices) | `platform.ts:73`; `video.ts:15,44`; `apps/tutor-service/src/ai/speech.ts:7` |
| Export (p. 18) | `mp4 | png | jpg | pdf`; as-drawn or fit-to-video; `canExport` | `exportAsk.ts:3,15`; `exporter.ts:19`; `video.ts:55,58`; `pdf.ts:5` |
| Inspector (p. 7) | `Properties` panel (stroke, fill, font family/size, width, sloppiness, opacity, layers); `restyle(patch)` | `libs/canvas-web/src/lib/Tools.tsx`; `Whiteboard.tsx:322` |
| Fonts | 9 `Font` IDs → `SYSTEM_FONTS` | `elements.ts:12`; `Tutor.tsx:18` |
| Semantic nodes and relations (p. 8) | `node` element + 12-component catalog, ports, `canConnect`, `graphErrors`; arrows bound by `start`/`end` | `catalog.ts:9-95` |
| AI pipeline (p. 13) | tutor-service routes lesson/answer/icons/reference/speech/transcribe; NDJSON streaming; one repair follow-up; `<material>` injection fencing; clean* validators on all output | `apps/tutor-service/src/routes.ts:20-47`; `ai/lesson.ts:132-137,172,266-273`; `ai/answer.ts:33,89-91`; `board.ts:873,968,973` |
| Authorization (p. 20) | Live access check per call (2 s deadline, fail closed); WRITE for all AI routes; role downgrade stops the tutor | `libs/service-auth/src/guards.ts:14,44`; `access-client.ts:55,77`; `canvas-workspace.tsx` (~:278) |
| Lifecycle safety (p. 20) | Deletion worker, tombstones, reconciliation, `PROJECT_TABLES` guard, 13.07a/b deadlines | `apps/diagram-service/src/deletion-worker.ts`, `project-tables.ts`, `reconciliation.ts`; `deadline-canvas-lifecycle.integration.spec.ts` |
| Chat (p. 19) | Private per-member conversation, `Board` row with `scope = userId`, ≤ 60 messages, revision + idempotency | `apps/diagram-service/src/board-routes.ts:22,44`; `board.ts:21-24,162`; `prisma/schema.prisma:87-114` |

## 3. Reuse as is

- **Persistence:** canvas persistence and authority, the migration CLI, deletion, reconciliation, and the 13.07a/b deadline handling (all of §2 under `apps/diagram-service`).
- **Engine guarantees:** validator, canonical serialisation, identity floor, `History`, `CanvasSession` epoch/stamp guard.
- **Rendering:** `filmOf` + `drawFilm(f, t)` is the Studio preview *and* the export renderer, so preview equals export (PDF p. 18) by construction.
- **Export and narration:** `exportVideo`, `speakAll`, `soundtrack`, `webExporter`; the PDF writer.
- **Styles:** Creative and the other styles as the first 2D theme presets (paper = whiteboard/pipeline, motion graphics = creative/codereel).
- **Chat:** `Part` union and `Parts.tsx` as the chat panel registry base.
- **Platform:** `libs/service-auth` access client and guards; tutor-service rate limiting (`rate-limit.ts`, single instance); injection fencing.
- **Look and feel:** design tokens (`libs/design-tokens`), the V2 workspace shell (`apps/next-app/src/app/ui-v2/workspace-shell.tsx`), and V2 theming.

## 4. Needs modification

| # | Change | Why | Where |
|---|---|---|---|
| M-a | **Chat stops drawing.** A question calls `/answer` only; a lesson or story is generated only by an explicit "Create visual story" action | C-A1. Today every text question fires `/lesson` and `/answer` in parallel (`libs/canvas-core/src/lib/session.ts:360,365`), and the lesson lands on the shared canvas | `session.ts`, `canvas-session.ts`, `Chat.tsx` |
| M-b | **Private chat must not flow into shared content.** The lesson request carries `history: asked` (`session.ts:360`), so private chat text can shape a shared lesson | C-A6, PDF p. 6 "bounded source summary and selected answer references" | `session.ts`; `apps/tutor-service/src/ai/lesson.ts` input |
| M-c | **Scenes get identity and timing.** `LessonStep` has no ID, duration or style override; timing is derived (`timeline.ts:21-25`) | Scene strip, scoped edits, C-A2/C-A3 | `document.ts` + validator + upgrade ladder; `compile.ts`; `timeline.ts` (respect an optional `durationMs`) |
| M-d | **Story-wide defaults vs scene overrides.** The theme is per lesson only; frames carry free colour strings | D8 inheritance | `design.ts`, `document.ts` |
| M-e | **Seekable live preview.** Live play is wall-clock (`session.ts:216-262`, `canvas-session.ts:290,299`) | Play/pause/seek, edit at time t | Studio preview drives `drawFilm(f, t)` directly; leave `Session` play for chat/legacy |
| M-f | **Manual edits through typed operations.** `restyle` replaces the whole element list via `session.edit(els)` (`canvas-session.ts:140`) | Same validator for manual and AI (PDF p. 15) | `Whiteboard.tsx:164,322`, `Tools.tsx` → `ops.apply` |
| M-g | **AI edits become typed ops.** The `/lesson` `EDIT` prompt + `keep` re-emits items (`lesson.ts:124-128`) | L1 property patches, cost, scope accuracy | new tutor-service route (see §7) |
| M-h | **Provider calls get a deadline**, plus a usage record (tokens, attempts, latency). Today there is no LLM deadline (cancel only on client abort) and nothing reads `usage` | p. 21 cost control, ≤ 3 s p95 target, fail-closed UX | `apps/tutor-service/src/ai/key.ts`, handlers |
| M-i | **Creator naming.** "AI tutor", "lesson", "Tutor is drawing…" etc. | D1 | §5 list |
| M-j | **Root route.** `/` redirects to the V1 `/editor` (`apps/next-app/src/app/page.tsx:6`) | The creator journey must start in Studio | `page.tsx`; preview gate `ui-v2/preview-gate.ts` |
| M-k | **Over-limit save note (N6)** shows only in the AI panel | AI story creation will hit limits more often | `canvas-workspace.tsx` notice |

## 5. Hide from the primary UI (keep the code; no deletion)

- **Architecture authoring:**
  - Components button and the "Connect nodes" panel (`apps/next-app/src/app/ui-v2/canvas-tools.tsx`).
  - The component library web component (`libs/shared-sections/src/sic-component-library`).
  - `UNIFIED = {components, unified:true}` (`canvas-workspace.tsx:251`).
  - Node/connect tools in `Tools.tsx` (`DESIGN_TOOLS`, `UNIFIED_TOOLS`).
  - Nodes remain internal scene objects (D3).
- **Free-form drawing toolbar** (`Toolbar`/`TOOLS` in `Tools.tsx`) in the primary Studio. The inspector edits the selected object's properties only (PDF p. 8: "Selected visual properties"). Decision D-8 asks whether to keep a hidden "Advanced" toggle.
- **V1 `/editor`** as an entry point. It stays reachable read-only for recovery (already read only for CANVAS projects, `0d93070`).
- **Learner branding:**
  - `editor.tsx:688` "AI tutor"
  - `ui-v2/tutor-workspace.tsx:35-41,176`
  - `ui-v2/canvas-workspace.tsx:44`
  - `ui-v2/canvas-history.tsx:24`
  - `Whiteboard.tsx:382`
  - `Chat.tsx:50,80,93,143` (example prompt "Explain photosynthesis for kids")
  - `exporter.ts:11` (default filename "lesson")
  - gallery copy `ui-v2/gallery/gallery.tsx:58,99-100`
  - Internal names (`@nx-learning/*`, `tutor-*` classes, `--learning` token) stay. Renaming them is churn with no user value.
- **"Coming soon / Architecture assistant"** placeholder in the V1 AI panel.

## 6. Retire eventually (each its own approved change; no table dropped)

| Item | Precondition | Files |
|---|---|---|
| React Flow V1 editor | Every project is CANVAS and V1 is no longer needed for recovery; shared helpers moved first (plan §6.4) | `@xyflow/react` (`package.json:91`), `editor/project-canvas.tsx/.css`, `diagram-mapper.ts` flow mappers, `use-diagram.ts`, `version-history.tsx/.css`, V1 specs (`editor-persistence`, `editor-history`, `project-canvas`, `use-diagram`, `diagram-mapper`, `version-history`), gallery `workspace-fixture.tsx` usage |
| Dead code now | None | `apps/next-app/src/app/editor/canvas-mapper.ts` (no importer), `ui-v2/drawing-toolbar.tsx` (not rendered) |
| Duplicate catalog | After React Flow goes | `editor/component-catalog.ts` (mirror of `catalog.ts`, checked by `specs/canvas-catalog.spec.ts`) |
| Legacy board path | All projects CANVAS + authority retirement approved | `TutorWorkspace`, `board-sync.ts`, the `'board'` kind, `SessionStore`; split `CanvasSession` from `Session` first |
| P3 Design mode | Never integrated (see §8) | *(main checkout)* `design-canvas.tsx`, Design/Learn switch |
| Architecture-only lesson styles or tools | Only if creators don't use them (measure in C8) | — |
| Kept for recovery until separate data-retirement approval | — | `/diagram` routes/stores/tables, `/board` project scope, `canvas-migration.ts` + CLI, legacy replay |

## 7. What must be built

| # | Capability | Notes |
|---|---|---|
| B1 | **Studio shell**: scene strip, preview (play/pause/seek on `drawFilm`), inspector, AI edit panel, export button, story picker | Reuse the V2 shell and tokens; desktop first, drawers on mobile (p. 7) |
| B2 | **Scene identity and timing (format 2, additive)**: `LessonStep.id`, optional `durationMs`, optional `style` override; document- or lesson-level story settings (aspect) | `upgradeCanvasDocument` 1→2 assigns deterministic step IDs; old reads stay valid; future formats still fail closed. Server validation follows canvas-core |
| B3 | **Typed operations module** in canvas-core (`ops.ts`): `setOverlayStyle`, `setShapeStyle`, `setTheme` (+ later `setEnvironment`); validate (IDs exist, allowlisted fonts/tokens, ranges, contrast) → atomic apply → one `History` entry | Pure, platform-free (R19); used by the inspector and by AI |
| B4 | **Preview/apply/cancel staging** for an op batch, bound to a captured base revision and epoch | Extend `CanvasSession` (it already stages streamed AI previews) |
| B5 | **AI edit planner route** (tutor-service `/edit`): intent → ops JSON for an explicit scope; unknown or unsupported → refusal, no mutation | Smallest model that passes a fixed eval set; no full-document context |
| B6 | **Explicit "Create visual story" action**: length, style, aspect; source = selected chat answer(s) only | Reuses `/lesson` with Creative/board styles |
| B7 | **Export UI and job state** (requested → preparing → rendering → encoding → done/failed/cancelled), pinned revision, verified duration and audio | `exportVideo` already takes an `AbortSignal` |
| B8 | **Provider deadline and usage log** per generation/edit (tokens, attempts, latency, failures) | Local log first; no new infrastructure |
| B9 | **Registered chat panels**: cache-aside, queue simulator, comparison chart as `Part` kinds with bounded params | Extend `answer.ts` `Part` + `cleanPart` + `Parts.tsx` |
| B10 | **3D** (later): Three.js adapter behind a `SceneRenderer` interface, GLB asset catalog, environment presets | New dependency + asset licensing approval; spike only |

## 8. E10 and the P3 changes — safe resolution

**What P3 is** *(main checkout, uncommitted on `034bf62`)*:
- 13 modified + 8 untracked files.
- It adds a **Design | Learn mode switch** behind `ARCHLOOM_UNIFIED_DESIGN` that edits the V1 `/diagram` snapshot on a second Magic Canvas (`design-canvas.tsx`, `editor.tsx` +84 lines).
- Its own follow-up spec `p3r-unified-canvas.spec.md` is marked "NOT APPROVED, SUPERSEDED": the developer chose one canonical document (U5), and U5 states "There is no Design/Learn switch" (`u5-canvas-workspace.spec.md:20`).
- The creator-first direction removes Design/Learn modes outright (PDF p. 2, D1).

Classification:

| P3 content | Decision | Reason |
|---|---|---|
| Design/Learn switch, `design-canvas.tsx`, `editor-design.spec.tsx`, `ARCHLOOM_UNIFIED_DESIGN` gate (`preview-gate.ts`, `ui-v2/editor/layout.tsx`, `editor-route.tsx`), `workspace.css` mode-switch rules, `tutor-workspace.tsx` `onLesson`, `editor-v2.spec.tsx` mock change | **Archive, never integrate** | Superseded twice (U5, creator-first). It also overlaps 4 files the integration branch changed (`editor.tsx`, `use-diagram.ts`, `tutor-workspace.tsx`, `workspace.css`) |
| `canvas-mapper.ts` `canvasGraph`, `use-diagram.ts` `editSnapshot` split | **Archive** | Serve Design mode only; `canvas-mapper.ts` has no importer on the integrated tree |
| `SYSTEM_FONTS` export (`libs/canvas-web/src/index.ts`, `Tutor.tsx`) | **Re-implement when needed** (1 line in B3) | Useful for the font allowlist; not worth carrying the branch |
| `canvas-migration.integration.spec.ts` U6.B1 (40-lesson 3 s bound) | **Retain**: carry into the E5/F11 unit | The plan already keeps it for F11. Today it would fail (40 lessons ≈ 13 s), so it must not land before E5 |
| `progress-tracker.md` one-line edit | **Drop** | Superseded; the tracker is updated in C0 |
| `p3-design-mode.spec.md`, `p3r-unified-canvas.spec.md` | **Archive** as a SUPERSEDED record | History of the rejected options |
| `u6-p4-consolidated-approval.md`, `u6-cutover.runbook.md`, `p4-parity-matrix.md`, `u6-p4-p5-execution-plan.md` | **Retain and integrate** | The U6 record (cutover §9). They exist **only** untracked in the main checkout, not in the integrated tree |

Safe procedure (needs approval; best done by, or after sign-off from, the P3 session's owner):

1. Confirm the P3 session is finished or abandoned. Two writers in the main checkout is the real risk.
2. Preserve before touching anything: a full `git diff` patch + copies of the 8 untracked files under `~/.archloom/p3-archive-20261209/` (outside the repo). Verify the patch reapplies on `034bf62` in a scratch worktree.
3. Archive in git (reversible, nothing lost):
   - In the main checkout: `git switch -c archive/v2.03c-p3-design-mode` (keeps the working tree).
   - Commit the P3 code + the two P3 specs + U6.B1 there, excluding the four U6/P4 docs and the tracker line. Then `git switch feature/magic-canvas-integration`.
   - Copy the four U6/P4 docs into the integration worktree and commit them on `integration/magic-canvas-dev` (one docs commit).
4. Verify: the main checkout is clean except the four docs; `git merge-base --is-ancestor 034bf62 <tip>` holds.
5. Fast-forward: `git merge --ff-only <integration tip>` in the main checkout. This is a fast-forward and needs no merge commit; it was confirmed possible at `fb67f24`.
6. Re-run focused checks on the promoted tip: typecheck/lint/test for next-app, canvas-web, canvas-core. Run gitleaks before any push. Push is a separate approval.

Alternative if the P3 owner wants to keep working: they continue on `archive/v2.03c-p3-design-mode` or rebase onto the new tip. Not recommended, since the work is superseded.

## 9. Revised P5 scope (replaces the paused E11 plan)

| Phase | Content | Gate |
|---|---|---|
| **P5a — hide** (part of C1) | Root route to Studio; hide architecture panels, the drawing toolbar and branding (§5); V1 `/editor` stays reachable read-only. No deletion | C1 approval |
| **P5b — move shared helpers** | Plan §6.4 list: `exactRecord`, `isUuid`, `REQUEST_DEADLINE_MS`, `LOCK_NAMESPACE`, `TRANSACTION_BOUNDS`, `Tx`, `snapshot.ts` validators/`canonicalId`, `project-canvas.css` shared lines, `diagram-persistence.css` `.save-feedback`/`.discard-dialog`, `version-history.css`. Delete `canvas-mapper.ts` and `drawing-toolbar.tsx` (dead) | Own change; behaviour-neutral, tests unchanged |
| **P5c — retire React Flow V1** | §6 row 1 | All projects CANVAS (count to confirm read-only in C0), recovery check (Q6), approval |
| **P5d — retire legacy board path** | `TutorWorkspace`, `board-sync`, `'board'` kind, `SessionStore` (after the `CanvasSession`/`Session` split) | All boards migrated + authority-retirement approval |
| Out of P5 | Dropping tables, removing `/diagram` or `/board` routes, the migration CLI, `PROJECT_TABLES` entries | Separate data-retirement approval |

P4 reclassification (needs approval, D-10):
- **Architecture-editor-only rows become DEFERRED** (internal capability, not a primary UX gate): R1 (12 components by drag/keyboard), R2, R3, R4, the "connect without mouse" part of R5.
- **Kept as mandatory:** R6, R7, R8, R9, R11, R12, R15, **R16**, R17, R18, R19, R20.
- **Already SUPERSEDED:** R10, R13, R14.
- **Still open:** R16 browser evidence. It needs a seeded invalid document on the disposable DB; Jest coverage exists.

## 10. Mandatory security and reliability work (cannot be deferred to ship the creator MVP)

| # | Item | Status / action |
|---|---|---|
| S1 | **E9 membership removal (05b)** | Re-reviewed against the new collaboration model below. Still required |
| S2 | **Private chat stays out of shared stories** (M-b) | New finding: `history: asked` is sent with the lesson request today (`session.ts:360`). Must be fixed before the explicit story action ships (C-A6) |
| S3 | **Chat answers never write the shared document** (M-a) | C-A1 |
| S4 | **R16 invalid-document recovery** | Retained; browser evidence on the disposable DB |
| S5 | **Provider deadlines + fail-closed AI UX** (M-h) | Needed before AI edits (latency target, stale result handling) |
| S6 | **AI edit authorization and staleness** | Live WRITE check (exists) + base revision + epoch; revoke or downgrade cancels pending generation/export (role-downgrade stop exists; extend to export) |
| S7 | **Typed ops allowlist** | No arbitrary colours/URLs/fonts beyond allowlists; contrast check (`themeOf`); unknown ops refused |
| S8 | **Clear canvas-route browser drafts on sign-out** | From plan §7.3; privacy on shared machines |
| S9 | **Keep 13.07a/b, tombstones, `PROJECT_TABLES`, authority triggers** | Unchanged; any new story table must enter `PROJECT_TABLES` |
| S10 | **Gitleaks before every push; exact-revision STRICT review** | Unchanged |
| R-def | E5/F11 large-board conversion | Deferred per decision. It is **not** a data-integrity risk: over the bound it fails closed (`TIMEOUT`, nothing written). The new architecture does not need it unless a large legacy project must migrate |

**E9 review against the new collaboration model.** Under the PDF, Chat is private per member (p. 11 "Per-member isolation") and stories are shared project content with Owner/Editor/Viewer roles (p. 20). The 05b design still fits exactly:

- **Unchanged:** chat rows stay `Board` with `scope = userId`, removal keyed by `grantId`, event on the lifecycle topic, consumed by the deletion worker.
- **Q1** (reuse topic + worker): fits.
- **Q2** (`grantId` in the access answer): still needed. Today `AccessOutcome` has no grant (`libs/service-auth/src/access-client.ts:4`; wire format 5 exact keys, `express-api/.../diagram-access.ts:46-47`).
- **Q3** (per your instruction: no deletion): keep existing personal rows with `grantId NULL`.
  - Under 05b's key `(projectId, scope, grantId)` they become invisible to any re-invited member, who has a new `grantId`.
  - They remain stored as owner-less history until a separate, backed-up deletion approval.
- **Extra precondition:** `BoardGrantRemoval` (05b's new tombstone table; it does not exist yet) must be added to `PROJECT_TABLES` when it is created. Otherwise `assertKnownProjectTables` stops the deletion worker.
- **New for creator-first:**
  - If chat later moves outside projects (D-5 option B), 05b's project-scoped design covers only Studio-panel history. Standalone chat would then need user-scoped storage and account-deletion cleanup instead.
  - Export artifacts and any future media need the same removal/deletion coverage (PDF p. 20 "Cleanup").
- 05b still needs DB migrations (outbox CHECK/partial index, `grantId` columns, `BoardGrantRemoval`), so implementation waits for migration approval.

## 11. Proposed creator-first MVP (2D)

A creator can, in one project:

1. Open the workspace (no learner copy), ask questions in **Chat**: answers with inline flow, bar, sim and table parts, no canvas writes.
2. Press **Create visual story**, then choose length (20–60 s), style (paper or motion graphics) and aspect (9:16 or 16:9). The source is the selected answer(s) only. The result is a 4–6 scene story (existing Creative/board generation).
3. See the **scene strip** and a **seekable preview**; play the whole story.
4. Select a scene or an object and change heading font or colour, or the paper/background preset, **manually or by prompt**. The change is previewed, applied or cancelled, and is one undo step. Other scenes are byte-identical (C-A3).
5. Reopen the project: the same story with no LLM call (C-A2).
6. **Export MP4** 9:16 or 16:9 with captions; narration if TTS is approved (C-A8/C-A9).

**Out of the MVP:**
- 3D.
- Scene reorder, duplicate or delete.
- L2/L3 edits.
- Standalone chat outside projects.
- Server-side rendering or object storage.
- New registered simulations beyond the existing `sim`/`flow`/`bars`; those come in C5.

## 12. Implementation roadmap and dependencies

```
C0 alignment ──► C1a hide/rename (P5a) ──► C2b Studio shell ──► C3 ops + AI edit ──► C4 publish 2D ──► C8 beta
   │             C1b chat/story split ──┘        ▲                    ▲
   │                                              │                    │
   └──► C2a format 2 spec + validator + upgrade ──┴────────────────────┘
   └──► E9/05b (independent; needs migration approval)      C5 chat panels (after C1b, independent)
   └──► P5b helper move (independent)                       C6 3D spike (after approval, independent) ──► C7 3D
   └──► E5/F11 (deferred; carries U6.B1)
```

| Unit | Deliverable | Depends on | Size | Key acceptance |
|---|---|---|---|---|
| **C0** | E10 resolution (§8), tracker update, approval of the §13 decisions, read-only count of LEGACY/NEW/CANVAS projects | — | S | Clean main checkout at the integrated tip; tracker row |
| **C1a** | Root route → V2 workspace; branding copy; hide architecture panels and drawing toolbar | C0 | S | C-A11 visual review; R17/R18 still pass |
| **C1b** | Chat answer-only; explicit Create-story action with length/style/aspect; selected-answer source only (S2, S3) | C0 | M | C-A1, C-A6 negative tests (no PUT from a chat question; no chat text in the lesson request) |
| **C2a** | Format 2 spec and implementation: step ID, `durationMs?`, `style?`, story aspect; `UPGRADES[1]`; server validator; old-read test | C0 | M (material contract) | Format 1 reads; 2 round-trips; 3 fails closed; 40-lesson budget |
| **C2b** | Studio shell: scene strip, `drawFilm` seek preview, play/pause, inspector on the selection, export button wired to `webExporter` | C1a, C2a | M–L | C-A2, C-A8, C-A10, C-A11 |
| **C3** | `ops.ts` + staging (B3/B4); inspector via ops; tutor-service `/edit` with deadline + usage log (B5, B8, S5–S7) | C2a, C2b | L | C-A3, C-A5, p95 measured, 50-prompt eval set (fake provider in CI) |
| **C4** | Export job states, pinned revision, verified MP4 (duration, frames, audio), TTS narration, cancel leaves nothing | C2b (C3 for edits appearing in export) | M | C-A9; real TTS only after approval |
| **C5** | Registered panels (cache-aside, queue simulator, comparison chart) as `Part` kinds; chat → story handoff of a selected panel | C1b | M | Bounds validation, no generated code |
| **E9** | 05b implementation (migrations, event, worker, `grantId` contract, `PROJECT_TABLES`) | migration approval | M–L | Removal/rejoin/delayed-event tests on the disposable DB |
| **C6** | Three.js spike: one low-poly scene, day/night preset, camera, overlays, seek, dispose | dependency + licensing approval | M | C-A4 on a spike branch only |
| **C7** | 3D story payload (format 3 or a 2D/3D union), asset catalog, `setEnvironment` | C6, C3 | L | C-A4, C-A10 3D budget |
| **C8** | Beta with creators; usage and cost from the B8 log | C4 (C5 optional) | — | Product metrics |

Suggested batch order: **C0 → (C1a + C1b) → C2a → C2b → C3 → C4**. E9 runs whenever migrations are approved; C5 and C6 run in parallel only after explicit approval.

## 13. Material decisions requiring approval

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Adopt PDF decisions D1–D10 as amended by this assessment (corrections in §1) | Approve |
| D-2 | E10: archive P3 to `archive/v2.03c-p3-design-mode` (patch backup first), integrate the four U6/P4 docs, fast-forward `feature/magic-canvas-integration` to the integration tip; U6.B1 waits for E5. Git commits in the main checkout + a docs commit on the integration branch. Push separately | Approve, after the P3 owner confirms |
| D-3 | **Story format:** additive format 2 on `Lesson`/`LessonStep` (story = lesson, scene = step), *vs* the PDF's parallel `StoryDocument {scenes[]}` | Additive format 2. The PDF itself asks for "the smallest compatible extension" (p. 10). Revisit with a `visual: paper | 3d` union only at C7 |
| D-4 | Story ↔ project: a project holds several stories (lessons, ≤ 40), Studio shows one at a time, *vs* one story per project | Several per project (no schema change) |
| D-5 | Chat home: inside a project for the MVP (existing per-member `Board` chat, no migration), *vs* user-level chat outside projects (new table + migration + new deletion path) | Inside a project for the MVP; standalone chat later |
| D-6 | Chat stops auto-drawing on the canvas; a story only by the explicit action (C1b) | Approve (C-A1) |
| D-7 | Viewer chat: keep AI routes WRITE-only (today), *vs* allow `/answer` for Viewers (authz contract change, cost) | Keep WRITE-only for the MVP |
| D-8 | Studio hides the free-form drawing toolbar and architecture panels; keep an internal flag to re-enable, *vs* keep drawing visible | Hide, behind a flag |
| D-9 | Make the V2 workspace the default (`/` → Studio) once C1a passes, ending `ARCHLOOM_UI_V2_PREVIEW` as a gate for the primary route | Approve at the end of C1a |
| D-10 | Revised P5 (P5a–P5d, §9) and the P4 reclassification of R1–R4/R5-connect to DEFERRED | Approve |
| D-11 | E9: proceed with 05b unchanged, Q3 = keep existing rows invisible (no deletion); `grantId` internal contract change; add `BoardGrantRemoval` to `PROJECT_TABLES` | Approve the design; migrations approved when scheduled |
| D-12 | Provider usage: allow real Groq LLM/TTS calls for C3/C4 acceptance (counts as provider calls under the policy), with the usage log (B8) | Approve per batch, with a call budget |
| D-13 | Export stays client-side (WebCodecs + `mediabunny`, already a dependency) for the MVP; no render worker or object storage | Approve |
| D-14 | 3D: Three.js dependency and GLB licensing only at C6, after the 2D MVP ships | Defer |

## 14. Evidence for this assessment

| Check | Method | Result |
|---|---|---|
| PDF read completely | Text of all 26 pages; figures on pp. 4, 5, 7, 9, 16, 17, 19 viewed as rendered pages | Done |
| Integrated tip and ancestry | `git log`, `merge-base --is-ancestor 034bf62 fb67f24` | `fb67f24`; fast-forward possible |
| P3 content | `git diff` / untracked list *(main checkout, read only)* | 13 modified + 8 untracked; overlap with 4 integration files |
| Export, Creative mode, format, root route, `restyle`, chat history to lesson | `grep` on the integrated tree | Confirmed at the cited lines |
| Repository map | Three read-only exploration passes over `libs/canvas-*`, `apps/tutor-service`, `apps/next-app`, `apps/diagram-service`, `apps/express-api`, `libs/service-auth` | Cited above |
| Runtime | — | **NOT RUN.** No app started, no test run, no DB read (assessment only). The MP4 exporter's behaviour is unverified |
