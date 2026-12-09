# V2.03C-U5 — Canvas workspace: acceptance report

Date: 2026-12-09 | Branch: `feature/magic-canvas-integration` (base `bac8650`; U5 local checkpoint commit on top, unpushed) | Spec: `u5-canvas-workspace.spec.md` (approved, U5-Q1..Q7 as recommended)
Scope authorized: code and Jest; U5.0 activation (D1-A, D2-A) and browser acceptance on the test project; local U5 checkpoint commit (approved 2026-12-09, §10). No cloud migration, cutover, dependency, paid AI call, push or merge.

## 1. Status

**ACCEPTED by the developer 2026-12-09 (local acceptance; local checkpoint commit, §10).** Browser acceptance run
2026-12-09 on the dev stack after U5.0 (§9): U5.2–U5.12 PASS in the browser (U5.7 with a second account the developer
signed in); U5.1 PASS in Jest and in the browser (flag on, pinned LEGACY project, and a flag-off restart). Export:
PNG and animated MP4 (720p 30 fps) verified in the browser; 4K, subtitles and voice variants not. AI: rehearsal tutor
verified; live AI not verified (no provider key, no paid call). Open browser gaps, carried to Batch B (§6): live AI,
legacy-version restore, migrated-document and held-lesson playback, FROZEN/MAINTENANCE display. One blocking defect found and
fixed (F4, §9). Both G4 proposals (§5) were approved by the developer on 2026-12-09 and applied: the workspace is mounted
on the V2 route behind `ARCHLOOM_CANVAS_DOCUMENT=1` (D2-A; the same variable and value the Diagram Service reads), and
the Whiteboard takes `Design.unified` (default off). With the flag off, the route renders exactly today's
`TutorWorkspace` (all existing suites unchanged and passing).

## 2. What works (Jest-verified)

- **G2 routing** (`canvas-sync.ts` `route`): NEW/CANVAS writable only when role and database allow; FROZEN/MAINTENANCE read
  only, legacy fallback read only when no canonical document; LEGACY → today's workspace; flag off → today's workspace.
  A server claiming FROZEN-writable is still read only.
- **G2 strict client** (`canvas-api.ts`): any response that is not exactly the U3 contract is `UNAVAILABLE`; a failed,
  unauthorized, invalid or newer-format load shows an error with Retry, never an empty writable canvas and never the
  legacy writer. Error codes mapped only when HTTP status and code agree.
- **G1 autosave** (generic `DocumentSync` in `board-sync.ts`, reused for canvas and chat): 1.5 s trailing debounce, one
  save in flight, an older ack never marks newer edits saved, unknown outcome resent with the same operation ID,
  backoff 10/30/60 s, conflict never auto-overwrites, Keep mine needs a confirmation that names the replacement,
  refused documents never resent, drafts kept per user+project on conflict, validation and network failure; draft
  offered on reload (with a "saved elsewhere since" warning), never sent silently.
- **G3 restore**: U3 `POST …/restore` with its own operation ID and `expectedRevision`; autosave held (waits for the save
  in flight), stale responses dropped by epoch, `rebase` to the restored revision; refused restore releases the hold and
  reloads; legacy (architecture-only) restore needs a confirmation dialog; create/restore blocked while unsaved.
- **G5 lifecycle**: role downgrade stops autosave and the tutor at once, keeps the draft, reopens read only; 401 → sign-in,
  403/404 → access lost, nothing more sent; answers to older loads ignored. Private chat stays `/board/chat`; memory
  stays in the browser; the canvas PUT carries no chat.
- **Viewer**: read-only board, no tools, tutor disabled, history list and read-only preview, no create/restore.

## 3. DoD acceptance matrix

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U5.1 | Flag off: V2 workspace unchanged | Jest + browser | next-app 26 suites / 471 tests; browser: test project mounts the canvas workspace, pinned LEGACY project `d61f3521…` opens today's workspace | PASS (Jest + browser: flag on, LEGACY, flag-off restart §9) |
| U5.2 | Authority routing | Jest + browser + DB | NEW test project opened writable with 0 rows written; first save → `CanvasWriteAuthority` CANVAS; pinned project LEGACY | PASS; FROZEN/MAINTENANCE Jest only |
| U5.3 | Mixed content, one PUT /canvas, no /diagram or /board PUT | Browser + network + DB | rectangle, rehearsal lesson, 3 components (EC2, MongoDB, Lambda), 2 bound connections, free arrow; network shows only `/canvas` and `/board/chat` writes; reload equal (rev 21, saved as version V2 "Mixed content U5.3") | PASS |
| U5.4 | Library and Connect, delete node with connections, one undo | Browser + DB | click-place and drag-place; Connect EC2→MongoDB (bound `start`/`end`); duplicate refused with V1 text; delete EC2 removed its arrow; one Cmd+Z restored both (rev 5→6) | PASS (finding F5) |
| U5.5 | 409 Load latest / Keep mine; lost response replays | Browser (two tabs) + DB | stale tab PUT → 409 → banner; Keep mine → confirmation → PUT 200, draft cleared; other tab Load latest → draft offered with "saved elsewhere" → Discard (confirmed) → latest | PASS (lost-response replay Jest only) |
| U5.6 | History: create, list both kinds, preview, restore both | Browser + API | create V1/V2 (POST 201), preview read only, restore (POST …/restore 200, reload) | PASS for canvas versions; legacy kind Jest only (no legacy version in the test project) |
| U5.7 | Viewer, revoked member locked | Jest + browser + DB | viewer tests, 403 on save, role downgrade | PASS: Jest + browser (second account as Viewer: "View only.", only view tools, drag pans, no chat composer, History preview only; forced `PUT /canvas`, `POST /versions`, `POST …/restore` all 403 `FORBIDDEN`; after the owner removed access the next request gave 404 `PROJECT_NOT_FOUND` and the workspace showed "You don't have access to this workspace."; no row changed, §9) |
| U5.8 | No chat in /canvas; chat per member | DB | chat text found only in the member's `Board` row (scope = user id); 0 matches in `CanvasDocument` and `CanvasVersion` | PASS |
| U5.9 | Export as drawn, no AI call (PNG) | Browser + network + DB (read only) | learner moved the "mixes" label in the latest lesson (rev 25), then chat "download PNG": `types-of-machine-learning-…png`, valid PNG 1800 × 1832, 1.7 MB, watermark; the file shows the label at its new place; during export only `PUT /board/chat` (chat message) and a Clerk token fetch, no `/tutor/` request, no `/canvas` write; `CanvasDocument` rev 25 and md5 unchanged, versions 2, save operations 25 (§9) | PASS for PNG and MP4 720p 30 fps (§9); 4K, subtitles, voice NOT RUN |
| U5.10 | 1440/768/390, light/dark, never `/editor` | Browser screenshots | all three widths render the board, toolbar, History; dark at 390 and 1440; URL stays `/ui-v2/editor/<id>` | PASS (findings F6) |
| U5.11 | 40-lesson heap ≤ 256 MB | Browser `performance.memory` | 40-lesson fixture (2,319 elements, 810,051 bytes, compiled by canvas-core) PUT to the test project (rev 22): `usedJSHeapSize` 42 MB after load, 37 MB after Play, 48 MB after 100 edits, 43 MB after 100 undos (peak used 48 MB; `totalJSHeapSize` never above 109 MB; budget 256 MB); 100 edits + 100 undos coalesced into 2 PUTs (rev 24) | PASS (approximate API, not a DevTools snapshot) |
| U5.12 | Typecheck, lint, suites, gitleaks | Nx/CLI | full working tree (U5 + P3) after F4: tsc 0, next-app 26 suites / 471 tests; committed tree alone (§10): tsc 0 (next-app, canvas-web), next-app 25 suites / 465 tests, canvas-web 2/2, eslint 0 errors (warnings equal to HEAD on every changed file; 3 non-null warnings in new test files), `git diff --check` clean; gitleaks §10 | PASS |
| G1–G5 | Mandatory safeguards | Jest | §2 above | PASS (Jest) |
| G4 | P3 work preserved; only approved G4 edits | git | The two approved G4 patches (§5) edited 5 P3 files plus `Tools.tsx`; no other P3 line changed. P3 stays uncommitted in the working tree; the checkpoint takes only U5, G4 and three P3 lines U5 needs (§10). `apps/next-app/tsconfig.tsbuildinfo` (generated) was rewritten once by an incremental `tsc` and restored; it is equal to HEAD (git shows it unmodified). See §6 | PASS with incident |

## 4. Changed files (the U5 checkpoint; composition and isolation in §10)

| File | Change |
|---|---|
| `apps/next-app/src/app/ui-v2/board-sync.ts` (modified, non-P3) | `DocumentSync` generic (U5-Q3): injected `send`, `writer`, `saved`, `busy`; `hold`/`release`/`rebase`/`put`/`stopWrites`; stale-response epoch; `base` (last confirmed revision, not moved by a conflict) for drafts; `onDraft`, `onReadOnly`; `combine` |
| `apps/next-app/src/app/ui-v2/board-api.ts` (modified, non-P3) | `BoardErrorCode` + `VERSION_NOT_FOUND`, `VERSION_LIMIT_REACHED`, `CANVAS_NOT_SAVED` |
| `apps/next-app/src/app/ui-v2/canvas-api.ts` (new) | Strict client for the six `/canvas` calls |
| `apps/next-app/src/app/ui-v2/canvas-sync.ts` (new) | `route`, `CanvasStore` (canvas + chat `DocumentSync`, local memory), draft storage |
| `apps/next-app/src/app/ui-v2/canvas-workspace.tsx` (new) | Load/route, draft offer, conflict UI, lifecycle, history, preview; StrictMode-safe `live` ref; F4 `chatNow` after restore |
| `apps/next-app/src/app/ui-v2/canvas-workspace.css` (new) | Board fills the stage (absolute inset); History toggle bottom-centre, clear of zoom and notice |
| `apps/next-app/src/app/ui-v2/canvas-history.tsx` (new) | Versions list/preview/create/restore (G3) |
| `apps/next-app/src/app/ui-v2/canvas-tools.tsx` (new) | Component library and Connect panel through the Whiteboard API |
| `apps/next-app/specs/canvas-sync.spec.ts` (new) | 28 tests: routing, store, G1, G2/G5, G3 |
| `apps/next-app/specs/canvas-workspace.spec.tsx` (new) | 25 tests: routing/failures, viewer, drafts/conflict, lifecycle, history, StrictMode mount, F4 chat after restore |
| `apps/next-app/specs/canvas-api.spec.ts` (new) | 34 tests: contract strictness and error mapping |
| `docs/…/u5-canvas-workspace.report.md` (new), `docs/context/progress-tracker.md` | This report; tracker line |
| `libs/canvas-web/src/lib/Whiteboard.tsx` (P3, G4-approved) | `Design.unified` (default off): full toolbar, free text, Properties; node-to-node arrow = connection. Carries two P3 lines U5 needs: `BoardApi.connect` (the Connect panel) and the `[hidden]` key guard (keys must not edit the live board while a version preview hides it) |
| `libs/canvas-web/src/lib/Tools.tsx` (non-P3) | Additive `UNIFIED_TOOLS` export |
| `apps/next-app/src/app/ui-v2/preview-gate.ts` (P3, G4-approved) | Server-only `canvasDocument()`: `ARCHLOOM_CANVAS_DOCUMENT === '1'` (D2-A) |
| `apps/next-app/src/app/ui-v2/editor/layout.tsx`, `apps/next-app/src/app/editor/editor-route.tsx` (P3, G4-approved) | Pass `canvas` through |
| `apps/next-app/src/app/editor/editor.tsx` (P3, G4-approved) | `CanvasApi`; `CanvasWorkspace` wraps today's `TutorWorkspace`. Committed as HEAD + the G4 mount only (no Design/Learn modes, no `onLesson`); the P3 modes stay in the working tree, where they are off when the flag is on |
| `apps/next-app/src/app/ui-v2/workspace.css` (P3 line) | The one P3 rule that places V1's Connect panel under the edit controls (used by the U5 Connect panel) |
| `apps/next-app/specs/ui-v2.spec.tsx` | Flag test: only `ARCHLOOM_CANVAS_DOCUMENT=1` turns the canvas on |
| `docs/…/u5-canvas-workspace.spec.md`, `u5-0-activation.runbook.md` (new); `u4-legacy-migration.{spec,report}.md`, `u4-8-migration-rehearsal.report.md` (U4.8 acceptance, the U5.0 prerequisite) | Specification, runbook and the accepted U4.8 record the tracker cites |

## 5. G4 changes (approved and applied 2026-12-09)

Patches kept at `~/.archloom/u5-g4-proposals/` (mode 700); pre-patch copies of the six files at
`scratchpad/u5/pre-g4/`. After applying in the working tree: next-app `tsc` 0 errors, canvas-web typecheck clean, eslint
0 errors (no new warnings: the one flagged line is an existing `ref.current!` re-indented), next-app 468/468,
canvas-web 2/2, canvas-core 70/70, `tsconfig.tsbuildinfo` unchanged.

1. **`g4-unified-canvas.patch`** (sha256 `7ab12f2a…`): `Whiteboard.tsx` (P3) + `Tools.tsx`. Reason: U5 needs today's
   drawing tools and components on one board (U5.4). Adds `Design.unified` (optional, **default off**): full toolbar plus
   the component tool, free text, Properties panel; only a node-to-node arrow becomes a connection, any other arrow is a
   drawing; erasing or duplicating a drawing behaves as on a lesson board. Off: P3 Design mode is byte-for-byte unchanged.
2. **`g4-mount.patch`** (sha256 `711603b5…`): `preview-gate.ts`, `layout.tsx`, `editor-route.tsx`, `editor.tsx` (all P3).
   Reason: the only render path to the V2 workspace. Adds server-only `canvasDocument()` (`ARCHLOOM_CANVAS_DOCUMENT ===
   '1'`, changed from `'enabled'` under D2-A), passes `canvas` through, and wraps today's `TutorWorkspace` in `CanvasWorkspace` (flag off → renders
   exactly `TutorWorkspace`). With the flag on, P3 Design/Learn modes are off (one workspace, per the U5 objective).

## 6. Known limitations and open browser gaps

- **Not verified in the browser (carried to Batch B):** MP4 4K, subtitles and voice variants (PNG and MP4 720p
  verified, U5.9); live AI (only the
  deterministic rehearsal tutor was used, `rehearse: true`; no provider key); restoring a legacy architecture-only
  version and playing a migrated document or a held lesson (no such data in the dev DB; Jest and U2/U4 evidence only);
  FROZEN/MAINTENANCE display (needs an owner authority change).
- **Flag off is not a rollback** for a project whose authority is already `CANVAS`: its newest content is in
  `CanvasDocument`, which today's workspace does not read. Seen in the browser (§9): the board accepts strokes but
  every save is refused (`409 LEGACY_READ_ONLY`), so nothing is lost on the server but local strokes are not kept.
  Rollback boundaries belong to U6.
- Continuing an older draft after the server moved on replaces the newer server revision once the member chooses
  "Continue with my changes" (the offer states it); it is not a second confirmation.
- A restore whose reload fails reloads the whole workspace (draft kept); the 3 s DB transaction bound may return
  `UNAVAILABLE` on very large boards (U4 finding, U6 timing check).

- **Incident (G4):** an early `tsc -p apps/next-app/tsconfig.json` without `--incremental false` rewrote the generated
  `apps/next-app/tsconfig.tsbuildinfo`. Both copies taken before that run (this session's scan snapshot and the 13.07a
  scan snapshot) are byte-identical to HEAD, and the file was restored to them; the rewritten copy is kept at
  `scratchpad/u5-tsbuildinfo-after-my-tsc`. If the P3 tree held a different uncommitted version of this cache file, no
  copy of it exists; it is regenerated by any TypeScript build. All later checks used `--incremental false`.

## 7. U5.0 activation runbook (for review; not executed)

Superseded by the full runbook with preflight evidence: `u5-0-activation.runbook.md` (2026-12-09). The outline below is kept for history.

Preconditions: U5.0 explicitly approved (G4 patches already applied); dev services stopped; no other session using the DB.

1. Backup `archloom_diagrams` (`pg_dump -Fc`, mode 600, sha256 recorded); keep the 2026-12-09 backup and rehearsal DB.
2. Record pre-state: table list, row counts + md5 per table, `_prisma_migrations`.
3. Apply migration `20261208120000_canvas_persistence` to `archloom_diagrams` as owner `archloom_local`
   (expected checksum `0d278877…`); apply the API-role canvas grants (`grants` script used on the rehearsal copy).
4. Verify: 4 canvas tables, triggers, functions; legacy projects have no authority row (→ `LEGACY`); existing rows
   unchanged (counts + md5); API role can read/write canvas tables, cannot call `canvas_set_authority`.
5. Env (superseded by D2-A: both read `ARCHLOOM_CANVAS_DOCUMENT=1`): diagram-service `ARCHLOOM_CANVAS_DOCUMENT=1`; next-app `ARCHLOOM_CANVAS_DOCUMENT=enabled` (with
   `ARCHLOOM_UI_V2_PREVIEW=enabled`, diagram persistence on). Start services; startup table check passes.
6. Browser acceptance: U5.1–U5.11 (new project NEW → CANVAS; legacy project stays on today's workspace; viewer;
   two-tab conflict; history; 1440/768/390 light/dark; 40-lesson heap); report held-lesson visibility and playback
   for migrated documents. No real-project authority change (U6).
7. Rollback: stop services, unset both flags (today's paths unaffected); if needed restore the step-1 backup.

## 8. Verification commands

```bash
cd apps/next-app && npx jest --config jest.config.cts   # 26 suites, 471 tests (2026-12-09, after F4)
npx tsc --noEmit --incremental false -p apps/next-app/tsconfig.json   # --incremental false keeps the P3 tsbuildinfo unchanged
```

## 9. Browser acceptance on the dev stack (2026-12-09, after U5.0)

Stack: `npm run dev:archloom -- --local --diagram-persistence --tutor` (launch entry `archloom-u5`). Effective flags,
one environment for every service: `ARCHLOOM_UI_V2_PREVIEW=enabled`, `ARCHLOOM_CANVAS_DOCUMENT=1` (Next and Diagram
Service), `ARCHLOOM_UNIFIED_DESIGN` unset (the entry runs `unset`), `COMPOSE_PROJECT_NAME=nx-learning`, AI keys blank.
Test project `b597c106-36af-4ebb-8422-815d06866bfd` ("U5 acceptance canvas"), created in the app; no existing project
edited (the pinned project `d61f3521…` was only opened, read). DB checks read only (`default_transaction_read_only`).
Browser: the app's built-in Chromium pane, 1440×900 unless stated.

Evidence highlights: first open wrote nothing (authority/document/board rows 0/0/0); autosave PUT 200 → revision chain
2…24; `CanvasSaveOperation` rows per save; versions V1 "Two nodes linked" (rev 8) and V2 "Mixed content U5.3" (rev 21);
the test project now holds the 40-lesson fixture (rev 24). Rehearsal AI: the V2 UI has no Rehearse switch, so for the
lesson tests a test-only `fetch` wrapper in the page added `rehearse: true` to tutor requests (no code change; the
tutor-service accepts it only outside production). Without it the tutor answers "The AI is not connected" (503), as
required. Rehearsal answer streamed; "Draw it on the board" drew the lesson on the same canvas; it was saved in the
canvas document (`lessons` 1, `frames` 1), survived reload, and "Play lesson" replayed it in place.

### Findings

| ID | Severity | Finding | Action |
|---|---|---|---|
| F4 | Blocking (fixed) | After a version restore the workspace rebuilt its store from the chat copy loaded with the page: if the member had chatted since, the chat's revision was stale, so the next chat save got `PUT /board/chat` 409 and the conflict banner (and the earlier chat messages vanished from the panel). Root cause `canvas-workspace.tsx` `onRestored` passed `phase.chat` | Fixed: the chat continues from its sync's last confirmed revision and text (`chatNow(store)`). Regression test `canvas-workspace.spec` "after a restore the chat continues…" failed before, passes after; browser: question → restore → question gives two chat PUTs 200, messages kept |
| F5 | Non-blocking | Click-placed components all land at the view centre, on top of each other (spec'd `addNode` behaviour, P3 `Whiteboard.tsx`) | Drag-place works at the drop point. Offset per placement would be a P3 change: proposal only |
| F6 | Non-blocking | Layout: the Properties panel opens over the left of the board when a drawing tool is picked (a drag that starts there selects panel text); the conflict banner overlaps the toolbar; the Connect panel can cover a node; free-drawn dark strokes are faint in dark mode | Record for UI polish |
| F7 | Non-blocking | The V2 workspace has no Rehearse switch (runbook §4 assumed "Settings → Rehearse") | Rehearsal reached only by a test-only request wrapper; add a dev-only switch if needed |
| F9 | Non-blocking | Share dialog on the canvas route still says "Project access is shared. Diagram content is not synchronized yet." (written for the legacy diagram); its controls also stayed disabled ("Checking access…") for a few seconds while the app pane was hidden, then recovered | Reword the note for the canvas route; no access defect |
| F8 | Withdrawn | Recorded earlier as "the launch entry sets `ARCHLOOM_UNIFIED_DESIGN=enabled`". Re-checked 2026-12-09: the entry runs `unset … ARCHLOOM_UNIFIED_DESIGN`, and no env file sets it. Either way the canvas route ignores it when `ARCHLOOM_CANVAS_DOCUMENT=1`, and the U5 checkpoint does not contain the P3 flag | None |

U5.9 export (approved by the developer 2026-12-09): in the latest lesson ("Types of machine learning", `w39`) the
"mixes" label (`w39:53`) was dragged to a new place; autosave PUT 200 → revision 25 (md5 `a63ee396…`). Then the chat
command "download PNG" made `types-of-machine-learning-20261209-104520.png` in the page (PNG signature, 1800 × 1832 px,
1 page, 1,690,363 bytes, SHA-256 `fd6dfbc6…a4ba07`, watermark "Made with Archloom"). Drawn in the page beside the board,
the file matches it and shows the label at its new place. Requests after the command: one `PUT /board/chat` (the chat
message and reply) and a Clerk session token; none to `/tutor/`, none to `/canvas`. Afterwards `CanvasDocument` revision
25 and md5 unchanged, `CanvasVersion` 2, `CanvasSaveOperation` 25; the chat row holds the messages but not the `blob:` URL.
The file stayed in the page (not saved to disk).

U5.7 viewer and revoke (approved by the developer 2026-12-09): the developer signed in a second dev Clerk account
(`archloom-editor+clerk_test@…`) in their own Chrome (driven through the extension); the owner stayed in the app pane.
Owner Share → Viewer → "Access updated." (`ProjectCollaborator` row `VIEWER`). As the viewer: the board loads with
"View only."; the tools panel has only zoom/follow/show-everything; a drag on a label pans the view and moves nothing;
the AI panel has no composer ("The tutor cannot draw on a view-only canvas.") and none of the owner's chat; History
lists V1/V2 with "Only owners and editors can create or restore versions." From the viewer's page with its own token:
`GET /canvas` 200 (rev 25), `PUT /canvas`, `POST /canvas/versions` and `POST /canvas/versions/:id/restore` each 403
`FORBIDDEN`. Owner Remove → Confirm remove → "No collaborators yet." (row count 0). The viewer's next requests
(`/canvas`, `/canvas/versions`, project) gave 404 `PROJECT_NOT_FOUND` and the workspace switched to "You don't have
access to this workspace." Before and after: `CanvasDocument` rev 25 / md5 `a63ee396…`, versions 2, save operations 25,
`Board` rows 1 (the viewer wrote no chat row). The viewer's "1 Issue" dev badge is a hydration warning from a Grammarly
extension (`data-gr-*` on `<body>`), not the app.

**MP4 export (U5.9, animated).** Chat "export as MP4 720p 30fps" on the test project (rev 25):
`types-of-machine-learning-1280x720-30fps-….mp4`, 1280 × 720, 30 fps, 0:12, 874,351 bytes, `ftyp isom`, "As drawn",
watermark; about 203 s in the page. During the export: Clerk token fetches, `GET` project, `PUT /board/chat` (chat
message only); no `/tutor/` request, no `/canvas` write. `CanvasDocument` rev 25 and md5 unchanged, versions 2, save
operations 25. Not run: 4K, subtitles, voice.

**Flag-off restart (U5.1).** Stack restarted from launch entry `archloom-u5-flagoff` (same command,
`ARCHLOOM_CANVAS_DOCUMENT` unset for every service). Pinned LEGACY project `d61f3521…`: today's workspace, opened read
only, no edit. Test project (authority `CANVAS`): today's workspace, "Workspace · Not saved"; the canvas route is off;
a test rectangle was drawn, its board `PUT` was refused `409 LEGACY_READ_ONLY`, then undone; no row changed
(`CanvasDocument` rev 25). Flag-on stack (`archloom-u5`) restored afterwards.

Heap figures (U5.11) are Chromium `performance.memory` readings, not DevTools heap snapshots.

Not run here: FROZEN/MAINTENANCE display (would need an owner authority change: rehearsal copy only),
legacy-version restore and migrated-document playback (no such data in the dev DB; rehearsal copy only).

## 10. Local checkpoint: composition and isolation (2026-12-09)

Approved by the developer 2026-12-09 ("I approve creating a local U5 checkpoint"; message
`feat(v2.03c): integrate unified canvas workspace`; no push or merge).

**In the commit:** the U5 files of §4; the two G4 patches; three P3 lines U5 depends on (`BoardApi.connect`, the
`[hidden]` key guard in `Whiteboard.tsx`, the Connect panel placement rule in `workspace.css`); U5 docs and the accepted
U4.8 record. Shared files were committed as *HEAD + U5/G4* (built from HEAD, not copied from the working tree):
`editor.tsx`, `editor-route.tsx`, `layout.tsx`, `preview-gate.ts`, `workspace.css`, `ui-v2.spec.tsx`.

**Left uncommitted (P3, preserved byte-for-byte in the working tree):** Design/Learn modes in `editor.tsx`
(`design-canvas.tsx`, `unifiedDesign`/`ARCHLOOM_UNIFIED_DESIGN`, mode switch and its CSS, `onLesson` in
`tutor-workspace.tsx`), `canvas-mapper.ts`, `use-diagram.ts`, `SYSTEM_FONTS` export (`Tutor.tsx`, `index.ts`),
`editor-design.spec.tsx`, the `editor-v2.spec.tsx` mock change, and the P3/P3R specs. After the commit, `git diff HEAD`
shows exactly these.

**Isolation check:** a detached worktree at `bac8650` received only the committed file set (node_modules linked):
next-app `tsc --noEmit --incremental false` 0 errors; canvas-web `tsc` 0 errors; next-app Jest 25 suites / 465 tests
(the full tree's 26th suite is P3's `editor-design.spec`); canvas-web Jest 2/2; eslint 0 errors, warnings per changed
file equal to HEAD (Whiteboard 21, Tools 1; 3 non-null warnings in new test files); `git diff --check` clean. The staged
tree is compared with that worktree's tree before committing (identical tree hash required).

Excluded: env files, `tsconfig.tsbuildinfo` (equal to HEAD), node_modules, scratch fixtures, the launcher entry (other
repository), `handoff-u2.md`, `rag2.jsonl`.
