# V2.03C-U5: V2 workspace on the canvas document (spec)

## Metadata

- Parent: `unified-canvas-document.spec.md` §12 (U5 row), §13 A4, A6, A8-A12, A17, A21, A22. Builds on U1 (`129a274`:
  contract), U2 (`2e67df5`: `CanvasSession`, one history, Play in place, export as drawn), U3 (`355a0cd`: `/canvas`
  routes, versions, restore, write authority) and U4 (`bac8650`: migration; U4.8 rehearsal PASS).
- Status: **SPECIFICATION APPROVED (decisions U5-Q1 to Q7 approved as recommended by the developer, 2026-12-09:
  "Approve as recommended"). Implementation AUTHORIZED 2026-12-09 (code and Jest only, safeguards G1-G5 of the authorization message); gate U5.0 not executed.** Gate U5.0 (backup,
  then additive U3 migration and grants on `archloom_diagrams`) is a separate approval (U5-Q2). STRICT for
  persistence, concurrency and authorization; the rest is UI.
- Size: M (about 900-1,300 lines incl. tests). Data change: **none in U5 itself**. Browser acceptance needs the U3
  tables in the database the app uses (U5-Q2: a separate approval). No new dependency, service or route on the server.

## Objective

Behind `ARCHLOOM_CANVAS_DOCUMENT`, a project in the `CANVAS` authority state opens in the V2 workspace as **one
canvas** backed by its `CanvasDocument`: one toolbar (draw, components library, Connect), the AI tutor drawing lessons
onto the same canvas, one autosave (`PUT /canvas`), one undo history, one version history (canvas and legacy
architecture versions), and a read-only viewer. There is no Design/Learn switch. Projects in `LEGACY` keep today's
paths unchanged; `FROZEN` and `MAINTENANCE` open read only.

## 1. Today (read 2026-12-09, HEAD `bac8650`)

| Need | Existing code | Use in U5 |
|---|---|---|
| Engine on the document | `CanvasSession` (`canvas-core/canvas-session.ts`): `doc`, one `History`, Play in place, `loadError` | The workspace session |
| Tutor on a document | `Tutor` prop `canvas` selects `CanvasSession` (`canvas-web/Tutor.tsx:39`, off by default) | Turned on in the canvas workspace |
| Canvas rendering, undo for a `CanvasSession` | `Whiteboard.tsx:61-62, 110` | Unchanged API |
| Server API | `GET/PUT /api/projects/:id/canvas`, `…/canvas/versions` (list, create), `…/versions/:versionId`, `…/restore` (`canvas-routes.ts`); GET returns `authority { state, writable }` | Only client; no server change |
| Autosave pattern | `DocumentSync` (`ui-v2/board-sync.ts`): 1.5 s trailing, one save in flight, unknown outcome resent unchanged, backoff 10/30/60 s, canonical text compare | Reused for the canvas document (U5-Q3) |
| Private chat | `GET/PUT …/board/chat` (`board-api.ts`), per member | Unchanged; never in `/canvas` (A12) |
| V2 routes | `ui-v2/editor/[projectId]/page.tsx` behind `ARCHLOOM_UI_V2_PREVIEW` (`preview-gate.ts`) | Mount point |
| Architecture on canvas | `node` / `arrow` elements with `component`, ports (U1); `MIGRATION_LOOK` style | Library and Connect create these |
| V1 connection rules | `graphErrors` (canvas-core), V1 refusal texts | Client-side refusal before save (A6) |

The uncommitted P3 tree changes `Tutor.tsx` (2 lines), `Whiteboard.tsx` (14), `editor.tsx`, `tutor-workspace.tsx`,
`preview-gate.ts`, `layout.tsx`, `workspace.css` and adds `design-canvas.tsx` (U5-Q1).

## 2. Design

### 2.1 Gate and routing
- Server-only flag `ARCHLOOM_CANVAS_DOCUMENT=1` (exact value, else off; the Diagram Service's own value, so one setting switches both; amended by U5.0 D2-A 2026-12-09),
  checked in the page on top of the V2 preview gate. Flag off: today's V2 workspace, byte-for-byte.
- Flag on: the page calls `GET /canvas` once. `authority.state` decides: `CANVAS` → canvas workspace (writable if
  `writable`); `NEW` (no rows) → canvas workspace, first save creates the document (`canvas_authority_init`);
  `FROZEN` / `MAINTENANCE` → canvas workspace read only with a status line ("Being migrated" / "Maintenance");
  `LEGACY` → today's workspace (U6 moves projects). 404/403 as today. Never redirects to `/editor` (A17).

### 2.2 Store and sync
- `canvas-api.ts`: typed client for the six `/canvas` calls (same origin and token rules as `board-api.ts`).
- `canvas-sync.ts`: a `DocumentSync` over `{ schemaVersion, revision, document }`; `operationId` per save
  (idempotent replay, A9); `409` → "Load latest / Keep mine" (Keep mine rebases onto `currentRevision` and resends
  the whole document, A8); `422 CANVAS_INVALID` → the save is not retried, the canvas shows "Not saved" with the
  reason path; `413` → "Too large". Never saves while the tutor streams (as today).
- `CanvasSession` gets its document from the store and writes through it; no `/diagram` or `/board` PUT from this
  workspace (A4). Chat keeps its own store.

### 2.3 One canvas, one toolbar
- Toolbar: today's drawing tools + **Components** (library panel: drag, or keyboard Enter to place at the viewport
  centre) + **Connect** (Arrow tool between two nodes, or a Connect panel: from, to). Refusals (self-loop,
  duplicate, missing end, port) show V1's text and change nothing (A6).
- Deleting a node deletes its connections in the same history entry; one undo restores both (A7).
- AI lessons draw onto the same canvas (U2); export as drawn, Fit to video only for unedited lessons (A21).

### 2.4 History
- One list: `CANVAS` versions and `LEGACY_ARCHITECTURE` versions (labelled "Architecture only, before migration").
- Create (name), preview (read-only overlay of the version's document), restore: canvas version → whole document;
  legacy version → `restoreArchitecture` (lesson elements kept), each a normal save with a new revision (A10).

### 2.5 Viewer and access
- `READ` members: same canvas, no write controls, no autosave; a forced `PUT` returns 403 (A11). Access revoked
  mid-session: next request 403/404 → the canvas locks with the access message (existing `use-project-access`).

## 3. Files (proposed)

New: `apps/next-app/src/app/ui-v2/canvas-api.ts`, `canvas-sync.ts`, `canvas-workspace.tsx`, `canvas-history.tsx`,
`component-library.tsx`, `connect-panel.tsx`, CSS module, and their specs. Changed: `ui-v2/editor/[projectId]/page.tsx`
(flag and state switch), `board-sync.ts` only if `DocumentSync` needs a generic type (U5-Q3). `libs/canvas-web`:
only if Tutor/Whiteboard need a prop for read-only and the library drop target (U5-Q1). No Diagram Service file.

## 4. DoD (proposed)

| ID | Requirement | Method |
|---|---|---|
| U5.1 | Flag off: V2 workspace unchanged (existing next-app suites and screenshots) | Jest + browser |
| U5.2 | Authority routing: `CANVAS`/`NEW` writable, `FROZEN`/`MAINTENANCE` read only, `LEGACY` today's workspace | Jest (mock API) + browser |
| U5.3 | A4 mixed content: drawing + AI lesson + 3 components + 2 connections + arrow lesson shape → component, one `PUT /canvas`, reload equal, renders; no `/diagram` or `/board` PUT | Browser + network |
| U5.4 | Library and Connect: add by drag and keyboard, move, connect both ways, refused connect shows V1 text, delete node with its connections, one undo restores | Jest + browser |
| U5.5 | A8/A9: two tabs → one 409, Load latest and Keep mine both end consistent; a lost response replays the receipt | Browser + API |
| U5.6 | A10 history: create, list both kinds labelled, preview, restore both kinds | Browser + API |
| U5.7 | A11 viewer: no write controls, forced PUT 403; revoked member locked on next request | Browser + API |
| U5.8 | A12: no chat text in any `/canvas` response or version; chat per member unchanged | API + DB |
| U5.9 | A21 export as drawn incl. learner edits; never writes the document or calls the AI | Jest + browser |
| U5.10 | A17 journey at 1440/768/390, light and dark, never lands on `/editor` | Screenshots |
| U5.11 | A22: 40-lesson board in the browser: load, Play, 100 undo steps; JS heap within budget (U5-Q6) | DevTools heap |
| U5.12 | Typecheck, lint, existing suites, gitleaks; files only from §3 | Nx |

## 5. Decisions for the developer

Approved as recommended, 2026-12-09.

| ID | Question | Decision |
|---|---|---|
| U5-Q1 | The uncommitted P3 tree touches `Tutor.tsx`, `Whiteboard.tsx` and V2 workspace files U5 needs | Keep P3 untouched: U5 writes new files; if a P3 file must change, stop and ask. (Alternative: shelve P3 as a patch first; needs your approval since it discards working-tree changes) |
| U5-Q2 | Browser acceptance needs the canvas tables where the app runs | Separate approval gate U5.0: backup, then additive U3 migration and grants on `archloom_diagrams` (legacy projects stay `LEGACY`, so today's paths are unaffected; restore from backup is the rollback). Alternative: run the app on `archloom_diagrams_test` with synthetic projects only |
| U5-Q3 | Reuse `DocumentSync` | Make it generic over the document type (small change in a committed, non-P3 file) rather than copying it |
| U5-Q4 | `FROZEN` projects in the canvas workspace | Read only with a status line, document from `GET /canvas` if present, else the legacy view |
| U5-Q5 | Legacy version restore | Architecture only (U3 `restoreArchitecture`), confirmed in a dialog that says lesson content is kept |
| U5-Q6 | A22 budget | JS heap ≤ 256 MB after load + Play + 100 undo on the 40-lesson fixture (Chrome, DevTools snapshot); measured, then fixed if over |
| U5-Q7 | Is U5 allowed to change `libs/canvas-web` props (read only, drop target) | Yes, additive props only, default off |

## 6. Out of scope

Cutover of existing projects (U6), dev or cloud migration apply (separate approval), removing `/diagram`, `/board`
or React Flow paths (P5), real-time collaboration, Redis caching, any Diagram Service change, any new dependency.

## 7. Risks

- P3 overlap (Q1) can block U5 files that need `Whiteboard` changes.
- 40-lesson documents are ~790 KiB: a full-document PUT every 1.5 s of editing; measured in U5.11 (U3.B1 save p95 196 ms).
- Two tabs editing the same project produce 409s by design; the UI must never lose the local document.
