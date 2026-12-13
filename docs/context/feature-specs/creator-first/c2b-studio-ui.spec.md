# C2b — Creator Studio shell: scene strip, seekable preview, inspector, export

- Status: **AUTHORISED FOR IMPLEMENTATION** (developer C2b handoff from checkpoint `4a76074`, 2026-12-13; recorded per the developer's C2b final-acceptance continuation). Implemented and accepted locally (functional + Visual DoD, developer 2026-12-13): `c2b-evidence/acceptance.md`. Original status line, kept for history: **DRAFT, for developer assessment.** Implementation is not authorised. It needs: (1) approval of this spec, (2) approval of the visual mock and contract **UI-15 V01** (`docs/context/ui-design/contracts/UI-15.md`, DRAFT), (3) C1 accepted.
- Parent: `c0-alignment-assessment.md` §8 (C2b row: scene strip, `drawFilm` seek preview, play/pause, inspector on the selection, export button wired to `webExporter`; acceptance C-A2, C-A8, C-A10, C-A11).
- Base: `feature/magic-canvas-integration` @ `269bbd9` (C1 spec fixes). Paths are repository-relative.
- Size: M–L. Expected 600–900 changed lines plus tests. **No new dependency, no schema change, no migration, no format 2, no provider call.** Acceptance uses Rehearse mode and the provider-free MP4 smoke (`c1-evidence/mp4-smoke/`).
- Workflow: STANDARD (UI over existing, accepted engines). STRICT only for the export path, which reads the document and must write nothing.

## 1. Objective

The workspace becomes a creator Studio around **one story at a time**:

- **Scene strip.** The selected story's scenes in order, with a thumbnail, a number and a duration. Selecting a scene seeks the preview to it.
- **Seekable preview.** A canvas renders the story's film at any time `t`. Play, pause, a scrubber and the current/total time.
- **Inspector.** Shows the selected object's existing restyle controls (C1 Q4 set: stroke, fill, font, size, style, opacity, text), next to the preview instead of floating.
- **Export.** One button opens the existing export choices (MP4 / PNG / PDF, aspect, captions, watermark) and runs `webExporter`. The chat phrases ("export as MP4") keep working.

Chat stays as C1 left it: answers only, stories only through Create visual story (now also in the header).

## 2. Constraint: C2b runs on format 1

C2a (scene identity, `durationMs`, format 2) is **not approved**, and its migration is not authorised. So C2b must work on today's `CanvasDocument` format 1. Everything it needs is derivable at runtime:

| Need | Format-1 source (no contract change) |
|---|---|
| Scene list of a story | `filmOf(doc, key)` → `Film.pages` (one page per scene in creative mode; whiteboard pages otherwise); `isScene(page)` |
| Scene start/end times | `Film.shots[i].at`, the next shot's `at`, `Film.duration` |
| Scene at time `t` | `sceneAt(f, t)`, `lookAt(f, t)`, `clipAt(f, t)` for the caption |
| Frame at time `t` | `drawFilm(ctx, f, t, w, h, { pen, captions, watermark })` (pure, already used by MP4 export) |
| Scene thumbnail | `drawPage(ctx, f, p, scale, …)` or `drawFilm` at the scene's mid time |
| Selected object → story | `element.of[0]` is the lesson key; `lessonScope(doc, key)` |

Scene identity is **positional** (index in `Film.pages`), so a selection or a scroll position is not stable across a recompile. That is acceptable for C2b, which edits nothing structurally. Stable scene IDs (C2a A1) arrive with format 2.

### 2.1 Which C2b features work on format 1, and which need C2a

| Feature (UI-15 V01) | Format 1 (C2b now) | Needs C2a (format 2) |
|---|---|---|
| Story selection | Yes: `doc.lessons[]` (key, header title); current = last created | — |
| Scene thumbnails / storyboard | Yes: `doc.frames` of the story (each has `title`), rendered with `drawPage` | Stable scene identity across a recompile (A1) |
| Scene durations shown | Yes, **derived, read-only**: from `Film.shots` times | Editable requested duration vs effective duration (A3) |
| Central preview, play / pause / seek | Yes: `drawFilm(t)`, wall clock while playing | — |
| Timeline (scene segments, playhead, captions) | Yes, derived from `Film` | Per-scene duration handles (A3) |
| Inspector on a selected object | Yes: C1 restyle and text set on existing elements | Explicit vs inherited style per scene, scene-level style (A4) |
| Aspect ratio | Yes for **preview and export target** only (16:9 / 9:16 / 1:1; "Fit to video" re-layout at export, not saved). The story's own shape stays `lesson.shape`, set at creation | Persisting an aspect change of an existing story (a re-layout written to the document) |
| Export | Yes: `webExporter`, unchanged | Pinned revision and export jobs (C4) |
| AI scene editing | Reserved slot only, no controls | Scene IDs (A1), grouping (A5), `/edit` + ops (C3) |
| Scene reorder / duplicate / delete | No | A1 + C3 operations |

**No duplicate state, no temporary contract, little rework.** Everything above is *derived* from the saved `CanvasDocument` on each revision (memoised by revision): no new persisted field, no Studio-only copy of the story, no local cache that could disagree with the document. Studio UI state (selected story key, selected scene index, playhead time, preview aspect) is component state and never saved. All scene reads go through one adapter, `scenesOf(doc, key) → { index, title, start, end, frame }[]`; when C2a lands it adds `id` (and the requested duration) in that one place, so the strip, timeline and inspector do not change shape. Nothing built here becomes throw-away except the positional `index` used as a key today.

## 3. Reusable components (verified at `269bbd9`)

| Component / API | File | Reuse in C2b |
|---|---|---|
| `film`, `filmOf`, `lessonScope`, `sceneAt`, `lookAt`, `clipAt`, `isScene`, timing constants | `libs/canvas-core/src/lib/timeline.ts` | scene list, seek, captions; **unchanged** |
| `drawFilm`, `drawPage`, `pageSize`, `paint`, `fit`, `viewOf`, `FrameOptions` | `libs/canvas-web/src/lib/frame.ts` | preview canvas and thumbnails; **unchanged** (it is what the MP4 encoder draws, so preview = export by construction) |
| `webExporter(fonts, speechUrl, send)` | `libs/canvas-web/src/lib/exporter.ts` | Export button; `DrawnLesson` source for "as drawn", `fit` for "Fit to video" |
| `exportVideo`, `canExport`, `speakAll`, `soundtrack` | `libs/canvas-web/src/lib/video.ts` | via `webExporter` only; `canExport` decides whether MP4 is offered |
| `parseExport`, `ExportAsk` | `libs/canvas-core/src/lib/exportAsk.ts` | the dialog builds an `ExportAsk` instead of parsing a phrase |
| `CanvasSession.replay`, `playing`, `pause`, `stop`, `canReplay`, `framesOf` | `libs/canvas-core/src/lib/canvas-session.ts` | "Play on canvas" stays; the Studio preview uses its own clock (below) |
| `Whiteboard` (`authoring=false`), `Properties`, `TextBox` | `libs/canvas-web/src/lib/Whiteboard.tsx`, `Tools.tsx` | the canvas and the inspector controls; `Properties` moves into the inspector panel |
| `PreviewBoard` pattern (read-only `CanvasSession.recover` + `Whiteboard readOnly`) | `apps/next-app/src/app/ui-v2/canvas-workspace.tsx` | the History preview stays; same pattern for a read-only Studio preview |
| `TutorFrame`, `TutorStyles`, `useTutor` | `libs/canvas-web/src/lib/Tutor.tsx` | fonts and styles for the new panels |
| Header actions (History, Share, New story, AI) | `apps/next-app/src/app/editor/editor.tsx`, `ui-v2/workspace.css` | Export joins the header actions |
| MP4 smoke fixture | `docs/context/feature-specs/creator-first/c1-evidence/mp4-smoke/` | C-A8 provider-free check, extended to Studio export |

New code (estimate): `StudioPreview` (canvas + clock + scrubber, ~150 lines), `SceneStrip` (~100), `Inspector` wrapper (~60), `ExportDialog` (~120), workspace layout and CSS (~150), tests.

## 4. Behaviour

### 4.1 Layout (UI-15 V01, `docs/context/ui-design/contracts/UI-15.md`, DRAFT)
- Desktop 1440×900: header (story selector, save status; History, Share, New story, Export, AI); left storyboard; centre preview with Preview/Canvas toggle and aspect control; timeline under the preview; right inspector with the reserved (empty) AI scene-editing slot at its foot.
- Tablet 768×1024: preview, timeline, then a horizontal storyboard; the inspector is a one-row sheet that opens over the page.
- Mobile 390×844: icon-only header actions; preview; timeline; **Scenes** and **Inspector** drawers (bottom sheets).
- With no story yet: an empty state with **New story** and a one-line hint; play disabled.

### 4.2 Story selection
- The current story is the last one created, or the one the user picks from a story menu in the strip header. Each story is a `lessons[]` entry.
- Selecting an object on the canvas whose `of[0]` is another story switches the strip to that story.

### 4.3 Preview and playback
- Two views, one toggle: **Canvas** (today's editable board) and **Preview** (the film at time `t`).
- The preview clock is `requestAnimationFrame` time while playing; paused, `t` is set by the scrubber or a scene click. `drawFilm` is pure, so seeking is a redraw (C2a Q-2: export uses `film(t)`, live play uses the wall clock).
- Play/Pause (Space while the preview has focus), scrubber (arrow keys ±1 s, Home/End), current/total time, captions on/off.
- Narration in the preview uses the existing browser speech (`speak`) only; no paid TTS (C4).
- The preview never writes the document. Leaving Preview restores the Canvas view unchanged.

### 4.4 Inspector
- Shows the C1 creator set for the selection (restyle and text edit only). Move, resize, delete, layers and drawing stay behind `ARCHLOOM_AUTHORING_TOOLS` (C1 Q4).
- One restyle = one undo entry and one logical save (C1 behaviour, unchanged).
- Viewer: inspector is read-only (values shown, controls disabled), with the C1 read-only notice.

### 4.5 Export
- Header **Export** (writers and viewers: export reads the document and writes nothing).
- Dialog: format (MP4 when `canExport`, else hidden with a reason; PNG; PDF), aspect (16:9 / 9:16 / 1:1), captions, watermark, "Fit to video" when offered. Progress, Cancel (abort → nothing downloaded, `AbortError` swallowed), done → download.
- The file comes from the same `webExporter` as the chat phrase path; both paths stay covered by tests.

## 5. Authorization, privacy and data integrity
- No new routes, no server change. Writes go through the existing `CanvasSession` commit/save path with its revision checks.
- Viewer: preview, play and export allowed; inspector, New story and chat composer disabled (C1).
- Role downgrade or lost access while the Studio is open: **amended by the NB3 decision (2026-12-13), see §9.**
  - **Downgrade to Viewer:** customization is disabled and writes stop at once (C1 G5: `stopWrites`, `session.stop()`, `writable` false). The server rejects unauthorized writes with 403. Playback and an authorized local export keep going, because Viewers may export.
  - **Confirmed complete revocation:** the editor's access check reports no access (`unavailable` / denied). The workspace closes, and its unmount cancels playback and pending operations, aborts an active export and releases the export's object URLs.
  - **Server refusal before the check confirms it:** a 403/404 on a write is not yet confirmed revocation. Writes stop and the notice shows; playback and export stay as they are until the access check decides.
  - **Temporary network failure:** it never marks access as lost (only 403/404 do). A file the user already downloaded cannot be revoked.
  - **Accepted limitation NB3-G1 (developer decision 2026-12-13: fail-closed approved for C2b; no access-recovery or retry mechanism in C2b):** the editor re-checks access on window focus, on tab visibility, after a server 403/404 (`onAccessLost`) and after a rename. If the check fails for any reason other than 401/403/404/validation (a network failure, 5xx or 429), the editor shows "Unable to verify project access." with Retry instead of the workspace. This is an existing fail-closed behaviour, not shown as revocation, but closing the workspace also ends a running export. This is recorded as an accepted limitation, not as confirmed access revocation. The C1 access-verification boundary is unchanged.
  - **Export snapshot:** the dialog keeps the in-memory document it was opened with. After a reload (downgrade, newer canvas) it can still export that content, including the user's own unsaved edits or a story another member has since removed. This is content the user was already authorized to read; nothing is sent anywhere.
- R16 unchanged: an invalid or future-format document never opens the Studio; the existing "Unable to load" / "newer version" states show instead.

## 6. Definition of Done (proposed)

Functional (Jest + authenticated browser):

| ID | Requirement |
|---|---|
| S1 | The strip lists the current story's scenes in `Film.pages` order, with times from `Film.shots`; clicking scene *n* seeks to its start |
| S2 | Seek, play, pause and scrubbing render `drawFilm` at `t`; the frame at `t` equals the MP4 export's frame at `t` (pixel hash at 3 sample times) |
| S3 | Reload restores the same story and scenes with no AI call (C-A2) |
| S4 | Inspector restyle = one undo entry, one save; Delete/Backspace/drag/resize still refused in creator mode |
| S5 | Export MP4/PNG/PDF from the dialog; Cancel leaves no download and no document change; chat phrases still export (C-A8) |
| S6 | Viewer: preview/play/export work; no write control is enabled; forced writes 403 (existing) |
| S7 | (amended, NB3) Role downgrade to Viewer during playback, customization or export: no write (forced writes 403); customization disabled; an authorized local export keeps running and completes. Confirmed complete revocation: the workspace closes; playback stops and an active export is aborted with its files released; nothing is offered. A temporary network failure is not treated as revocation; completed downloads are not revocable |
| S8 | Preview and strip never mutate the document (document hash before = after) |
| S9 | R16: invalid / future-format stored document shows the existing states, no save |
| S10 | Flag off (`ARCHLOOM_UI_V2_PREVIEW`, `ARCHLOOM_CANVAS_DOCUMENT`): today's workspace unchanged |
| S11 | Performance: 60 s story, seek → frame within 50 ms p95 at 1440×900 (C-A10 2D budget) |

Visual (UI-15 V01, C-A11): 1440×900, 768×1024, 390×844; light and dark; empty, playing, paused, inspector with selection, export dialog (idle, progress, done, cancelled, MP4 unavailable), viewer. Focus order header → strip → preview controls → inspector; no overflow; visible focus.

## 7. Out of scope
Format 2 and scene IDs (C2a); scene add/remove/reorder, per-scene duration and AI edit (C3); export jobs, pinned revisions, real TTS (C4); 3D (C6/C7); publishing.

## 8. Open questions for the developer (resolved by the C2b handoff)
1. **Preview vs canvas:** one toggle (recommended, least layout risk) or a split view on desktop?
2. **Story picker:** strip-header menu (recommended) or a separate story list panel?
3. **Export visibility for Viewers:** allowed (recommended; export writes nothing) or Owner/Editor only?
4. **UI-15 V01:** the mock and contract are prepared (`contracts/UI-15.md`, DRAFT). Do you approve them, or which changes do you want?

## 9. Change record

| Date | Change | Source |
|---|---|---|
| 2026-12-13 | **NB3: export and playback on access change.** Old text (§5): "an export already running finishes from the in-memory film", and the implementation closed the dialog on any server 403/404. New text: §5 and S7 as above. A Viewer downgrade keeps an authorized local export. Confirmed complete revocation closes the workspace and aborts the export. A network failure is not treated as revocation. Implementation: the export dialog is rendered by `CanvasWorkspace` above the canvas loader, so the reload on a role change keeps it, and the workspace's unmount aborts it. The Studio no longer stops playback or export on an unconfirmed 403/404. This supersedes the review fixes N7 (Play/Export disabled on access loss) and NB1 (Space ignored on access loss). | Developer decision "C2b Final Acceptance", NB3; review record `c2b-evidence/strict-review-2.md` |
| 2026-12-13 | **S9 acceptance exception (reported):** S9 is verified with the harness and unit tests; the authenticated-browser check is NOT RUN (needs an invalid row in the isolated database). C1 R16 covers the same states signed-in, and C2b does not change that path. No requirement changed. | `c2b-evidence/acceptance.md` |
| 2026-12-13 | **NB3-G1 accepted:** an access re-check that fails because of a network error, 429 or 5xx keeps the existing C1 fail-closed workspace closure, which may cancel an active export. This is an accepted limitation, not confirmed revocation. C2b adds no access-recovery architecture and no retry mechanism. | Developer decision "C2b Final Integrated Acceptance" |
