# V2.03D R3.11 — Read-only Legacy Content Compatibility (proposed spec)

## Specification metadata

- Feature / unit: V2.03D **R3.11** (new unit, between R3 and R4)
- Status: **APPROVED, revision 2 corrected** (2026-12-19). The developer approved revision 2 final and the parent amendments on 2026-12-19 **subject to corrections C1–C3**, which this revision applies (third change log), approved the UI-24 V01 corrected mocks as the design reference, and authorized **R3.11 S1–S5 by name**. Implementation proceeds on this branch only once this corrected text passes docs checks, CI and an independent review (S0); runtime acceptance is separate
- Revision 2 answers the independent engineering review of rev 1 (architecture approved in principle): decisions **D1–D6** are recorded (§10.1) and mandatory corrections **1–10** are applied (change log below); the review of rev 2 added decisions **OD-1–OD-5** (§10.2) and final corrections **F1–F10** (second change log)
- Base for analysis: `dev` at **`cab022d`** (PR #81 merged 2026-12-19, merge SHA `cab022de8d6a59e0d911171cd53eb252342ec86d`, final CI #205 PASS 3/3). R3 infrastructure is **COMPLETE**; **R3.8 activation stays BLOCKED** and the rollout switch stays **OFF** everywhere
- Branch: `feature/v2-03d-r3-11-legacy-readonly` (synced fast-forward to `cab022d`); the authorized implementation continues on it in draft PR #82 to `dev`
- Risk class: **STRICT** (persistence compatibility, authorization, local data, mobile)
- Companions: `02-safe-retirement.spec.md` rev 4 (amendments proposed in §11), `02-safe-retirement.report.md` §R3 RC-1–RC-8, UI contract `ui-design/contracts/UI-24.md` (V01 DRAFT)
- Constraints carried in: rollout OFF; no database write, migration, authority change, backup change, destructive cleanup, normal-stack shutdown or R4 work; no new dependency; no server contract change (D1); no second canvas engine

### Change log rev 1 → rev 2

| Review item | Where answered |
|---|---|
| D1 client classification + authority and access revalidation | §5.2 (confirm pass, access check) |
| D2 `migrateProject`, in memory only | §5.1, §5.6 (metadata join) |
| D3 N1/N2 on web and iOS, N3/N4 kept, M-1 replaced | §4 |
| D4 launcher verification deferred to a maintenance window | §9 (row "Launcher": DEFERRED), §12 |
| D5 UI-24 V01, reuse UI-20 web and UI-21 mobile | §5.9, `contracts/UI-24.md`, 18 mocks |
| D6 empty LEGACY pins stay read-only | §4 C4, §12 |
| 1 Preview flag is an independent entry path | §3 W3, §5.8 (EP-1…EP-3), OD-1 |
| 2 Chat `DocumentSync` is `writer: true` regardless of `writable` | §3 W5, §5.3 (no `CanvasStore` on the legacy path) |
| 3 `pruneBoards` and local storage mutation | §3 W6, §5.4, E3b |
| 4 `BoardApi.load(projectId, 'board')`, `GET /board` | §5.1 (rev 1's `'project'` argument and `?kind=project` were wrong) |
| 5 iOS legacy History preview, original version metadata | §5.6 |
| 6 Inconsistent reads, stale answers, project change, revocation, authority change; fail closed | §5.2, §5.7 |
| 7 Refresh is focus / foreground based, not periodic | §3 W7, §5.5 |
| 8 Board-only, diagram-only, combined, missing APIs, malformed data, failed version retrieval; layout offset | §9 E1, E7, E9; §5.1 |
| 9 LI-1 PR #78 overlap in `apps/mobile/src/app.tsx` and `history.tsx` | §7.1 |
| 10 Rev 5 amendments, acceptance matrix, estimate | §11, §9, §8 |

### Change log rev 2 → rev 2 final (review of rev 2, 2026-12-19)

| Item | Where answered |
|---|---|
| OD-1 EP-3 read-only for every project; `VIEWER` on `TutorWorkspace` is not enough (SessionStore chat writes, `pruneBoards`) | §5.8 (store-less presentation or explicit unavailable state), G2b, E5 |
| OD-2 legacy opens keep every local key of every account | §5.4 (decided) |
| OD-3 History footer approved | §5.6, UI-24 rule 6 |
| OD-4 UI-24 direction approved with mock corrections; 18 mocks for final review | §5.9, `contracts/UI-24.md`, mocks re-rendered |
| OD-5 synthetic fixtures only in verified disposable databases during implementation | §9 fixtures |
| F1 authentication and access revocation before History degradation; `VERSION_NOT_FOUND` ≠ `PROJECT_NOT_FOUND` | §5.2 step 6, error table §5.2.1 |
| F2 typed auth/authorization/network errors in role revalidation; no cached-role fallback | §5.2 step 5, §5.2.1 |
| F3 version-to-version preview switching, V1 → V2 → current, web and iOS | §5.6, E2b |
| F4 typed read-only History adapter, no unsafe casts | §5.6 `ReadOnlyHistoryApi` |
| F5 `session.recover()` checked before render | §5.3 |
| F6 version list in focus/foreground revalidation; stale answers dropped | §5.5 |
| F7 Hermes proven on the actual iOS simulator (mobile has no Jest target) | §8 S3, E10, RK2 |
| F8 launcher stays DEFERRED; not PASS, not waived | §9, §11 |
| F9 parent-spec rev 5 amendments applied for review, approval history preserved | `02-safe-retirement.spec.md` rev 5 (PROPOSED) |
| F10 R3.8 BLOCKED until R3.11 implemented, accepted and independently verified | metadata, §9 R3.8, §11 |

## 1. Objective

A genuine legacy project (format-1 `Diagram` rows and/or a project `Board`, no canvas document) opens on web and iOS in the unified canvas, **read only for every role**, showing its nodes, connections, component labels and positions and, when present, its board content, with its legacy versions viewable. Nothing is converted into storage: the legacy rows are converted **in memory** on every open with `migrateProject`, the converter a later operator migration would use. The legacy view performs **no write of any kind**: canvas, board, chat, tutor, versions, authority, local drafts or local memory. Every other project class keeps today's behaviour, and each class gets an accurate notice.

## 2. Evidence of the failure (R3 RC-2, report §R3)

| Where | Project | Observed (preview flag, or switch ON on the isolated instance) | Expected (R3.8 / R0.7(3)) |
|---|---|---|---|
| Web | `8ec39553…` (pre-U6 archive, no authority row, Diagram rev 10, 1 DiagramVersion, 3 nodes) | Canvas V2 shell with an **empty** legacy board; the 3 nodes are missing; no notice | the diagram, read only, with its version |
| Web | `d61f3521…` (rev 1, 0 versions, 3 nodes) | same | same |
| iOS | `8ec39553…` | "This story is empty.", History lists 0 versions | read-only diagram, N1 |
| Web, V1 editor (switch OFF) | both | React Flow shows the 3 nodes | (V1 goes away in R4) |

Both server readers work (`GET …/diagram`, `GET …/diagram/versions/:id`, format 1, 3 nodes; RC-2 item 4).

## 3. Root-cause analysis (code at `cab022d`)

`GET /canvas` (`canvas-store.ts` `authority()`) reports `LEGACY` (`writable: false`) when an authority row says `LEGACY` (an explicit pin, possibly with no content), or when there is no authority row and a `Diagram` or project-scope `Board` row exists. `route()` (`libs/canvas-sync/src/lib/canvas-sync.ts:25`) maps `LEGACY` to `{ kind: 'legacy', readOnly: false }` and `FROZEN`/`MAINTENANCE` with revision 0 to `{ kind: 'legacy', readOnly: true }`. Neither says whether legacy **content** exists.

| ID | Root cause | Location |
|---|---|---|
| W1 | On `route().kind === 'legacy'` the V2 workspace renders `props.legacy(readOnly)`, i.e. `TutorWorkspace` + `SessionStore` on the project `Board`. It never reads `Diagram` | `ui-v2/canvas-workspace.tsx:150,222`; host `editor/editor.tsx:797` |
| W2 | Only the V1 path (`diagram-api.ts`, `use-diagram.ts`, mappers, React Flow) reads `Diagram`; R4 deletes all of it | `apps/next-app/src/app/editor/*` |
| W3 | **Legacy writer, three entry paths.** For `LEGACY`, `readOnly` is `false`, so `TutorWorkspace` is mounted with the member's role and an Owner/Editor can `PUT /board` on a genuine legacy project (the database refuses legacy writes only once a project is on the canvas). This is reachable **with the rollout OFF**: EP-2 (`ARCHLOOM_UI_V2_PREVIEW=enabled`, `ARCHLOOM_CANVAS_DOCUMENT=1`) reaches the same `CanvasWorkspace` as EP-1 (rollout ON). EP-3 (preview on, canvas document off: `canvasOn` false, `editor.tsx:244`) renders `props.legacy(false)` for **every** project (`canvas-workspace.tsx:98`) | `canvas-sync.ts:26–28`, `canvas-workspace.tsx:98,223`, `preview-gate.ts`, R3 truth table |
| W4 | V2 History lists `CanvasVersion` rows only | `ui-v2/canvas-history.tsx` |
| W5 | **Chat writer independent of `writable`.** `CanvasStore` always creates `this.chat = new DocumentSync({ …, writer: true })`; any chat change on a non-writable canvas is still sent (`PUT /board/chat`, allowed at READ access). A "read-only" legacy view built on `CanvasStore` would not be read-only | `canvas-sync.ts:154–157` |
| W6 | **Local storage mutation on open.** `CanvasBoard` runs `pruneBoards(userId)` on mount (deletes other accounts' `archloom.v2.canvas:`, `…canvas-draft:`, `archloom.v3.canvas-draft:` and board keys) and `useTutor` defaults to `webStore` (localStorage) for chat, canvas memory and `tutor.rehearse`. Rendering the legacy view through `CanvasBoard`/`useTutor` would modify and delete local keys | `canvas-workspace.tsx:300,305–306`; `tutor-workspace.tsx:21–29`; `canvas-web/Tutor.tsx:36` |
| W7 | **Freshness is focus based.** The web re-reads `/canvas` only on `window` `focus`, and only once a store exists (so never in the legacy phase); iOS re-reads on `AppState` `active`. There is no timer. Rev 1's "periodic recheck" was wrong | `canvas-workspace.tsx:200–213`; `apps/mobile/src/app.tsx:211–225` |
| M1 | iOS treats `legacy` as a read-only empty canvas; never reads `Diagram` | `apps/mobile/src/app.tsx:166–167` |
| M2 | Notice `phase.canvas.revision ? TEXT.legacy : "This story is empty."`; LEGACY always has revision 0 | `app.tsx:261` |
| M3 (M-1) | "This project still uses the legacy board. Open it on the web to move it to the canvas. View only here." is false (migration is an operator CLI; R4/R5 remove the web legacy board) | `app.tsx:62` |
| M4 | iOS History lists `CanvasVersion` only, and **has no version preview at all** (`history.tsx:4`, ponytail note) | `apps/mobile/src/history.tsx` |
| M5 | The iOS `Project` screen also builds a `CanvasStore` (chat `writer: true`, W5) and a tutor session for every route | `app.tsx:193–204,283–300` |

Why earlier checks missed it: the first R3 LEGACY check used `7772fbed…`, an empty pin (RC-1).

## 4. Project classes and the experience each gets

Classification is on the client (D1) from existing GETs only, and **only when `GET /canvas` proves the authority** (C1): `GET /canvas` (authority, revision), `GET /diagram` (revision 0 = no row, `diagram-store.ts:112`), `GET /board` via `BoardApi.load(projectId, 'board')` (revision 0 = no row). For `LEGACY` the stored canvas revision is ignored: legacy rows are the source of truth. Legacy rows alone never prove anything: a migrated project keeps its `Diagram`/`Board` rows (C2b), and a CANVAS project may have none (C2a), so without a valid `/canvas` answer no class can be decided and the view is the unavailable state (§5.8).

| # | Class | Recognised by | Web | iOS | Writable |
|---|---|---|---|---|---|
| C1 | NEW | authority `NEW` | unchanged | unchanged | as today |
| C2 | CANVAS | authority `CANVAS` | unchanged | unchanged | as today |
| C2a | CANVAS, no legacy rows | authority `CANVAS`; Diagram and Board revision 0 | EP-1/EP-2 as C2; **EP-3: unavailable state** (never N2) | as C2 | as today |
| C2b | Migrated, legacy rows retained | authority `CANVAS` (or `FROZEN`/`MAINTENANCE` with a document); Diagram or Board revision > 0 | EP-1/EP-2 as C2/C6; **EP-3: unavailable state** (retained rows are never shown as current) | as C2 | as today |
| C3 | Genuine legacy | `LEGACY`; Diagram revision > 0 **or** Board revision > 0 | converted document, read only, **N1**, legacy History | same | **never** |
| C4 | Empty LEGACY pin | `LEGACY`; Diagram and Board revision 0 | empty canvas, read only, **N2** (D6: stays read-only) | same | never |
| C5 | FROZEN / MAINTENANCE, no canvas | state `FROZEN`/`MAINTENANCE`, canvas revision 0 | as C3 when legacy rows exist, else empty; **N3/N4** | same | never |
| C6 | FROZEN / MAINTENANCE with canvas | revision > 0 | unchanged | unchanged | never |
| C7 | LEGACY with a stored canvas document (aborted migration) | `LEGACY`, whatever the canvas revision | as C3/C4 (canvas document ignored) | same | never |
| C8 | No access | project 404 / canvas 403/404 | unchanged UI-09 | unchanged | — |
| CX | Cannot be shown | converter refusal, malformed or inconsistent reads (§5.2, §5.7) | error card (UI-24 §8) | same | never |

Content sub-cases of C3 (each has its own acceptance, §9 E1): **diagram-only**, **board-only**, **combined** (board + diagram; the converter may offset the architecture, §5.1).

Copy (D3, approved): **N1** "This project was created with an earlier version of Archloom. You can view it here, but editing is unavailable." **N2** "This project has no saved content and is currently read-only." **N3/N4** the existing `frozen`/`maintenance` texts. iOS replaces M-1 with N1/N2 and never shows "This story is empty." for a legacy class. Copy used on both platforms from one constant in `canvas-sync` (new export).

## 5. Design (reuse first)

### Change log rev 2 final → rev 2 corrected (approval with corrections, 2026-12-19)

| Item | Where answered |
|---|---|
| C1 EP-3 cannot prove authority without `/canvas`: unprovable current content → unavailable state, never N2 and never retained legacy rows shown as current; tests for a CANVAS project without legacy rows and a migrated project with retained rows; store-less, no writer, no pruning | §4 (C2a, C2b), §5.8 EP-3, E5 |
| C2 Wire shapes aligned with the routes at `cab022d` (`schemaVersion`, `revision`, `snapshot`, `updatedAt`, `{ versions }` envelope, version detail); stale `TutorWorkspace`/`currentRole` references removed; one typed `accessCheck` on load, focus/foreground, History open; sign-in and access loss first; `VERSION_NOT_FOUND` and version-only failures affect History only; no cached access after `accessCheck` fails; usable mobile-web preview with return to current | §5.1, §5.2, §5.2.1, §5.5, §5.6, §5.7, §9 E2c, E7 |
| C3 Parent rev 4 lines restored verbatim against `cab022d`; rev 5 as separate additions only (0 deleted lines, exact rev 4 reconstruction) | `02-safe-retirement.spec.md`, §11 |

### 5.1 Data path, no migration

1. **`LegacyApi`** (new, `libs/canvas-sync/src/lib/legacy-api.ts`, GET only, no write method): `diagram(projectId)` → `GET /api/projects/:id/diagram`, body exactly `{ schemaVersion, revision, snapshot, updatedAt }` (`diagram-routes.ts:86`; revision 0 means no row, then `updatedAt` is `null`); `versions(projectId)` → `GET …/diagram/versions`, body exactly `{ versions: VersionMetadata[] }` (`diagram-routes.ts:110`), each entry exactly `{ id, versionNumber, sourceRevision, name, createdBy, createdAt }` (`diagram-routes.ts:66`); `version(projectId, id)` → `GET …/diagram/versions/:id`, body exactly the six metadata fields plus `schemaVersion` and `snapshot` (`diagram-routes.ts:117`). The canvas authority comes from the existing `CanvasApi.load`, body exactly `{ schemaVersion, revision, document, updatedAt, authority }` (`canvas-routes.ts`, validated at `canvas-api.ts:105–113`); the board from `BoardApi.load`, body exactly `{ schemaVersion, revision, document, updatedAt }` (`board-api.ts:72–73`). Same origin (`diagramOrigin()`), Bearer token, `deadline()`, `redirect: 'error'`, `cache: 'no-store'`, `credentials: 'omit'` and error mapping (`BoardApiError`) as `BoardApi`/`CanvasApi`. Responses are checked with `exactRecord` (unknown or missing field → `UNAVAILABLE`), `schemaVersion` must be `1` (`SCHEMA_VERSION`, `snapshot.ts`), `revision` a non-negative integer with `updatedAt` `null` exactly when `revision` is 0, `snapshot` an object (at revision 0 the server answers the empty snapshot `{ nodes: [], edges: [] }`, `diagram-store.ts:112`), and a version detail must repeat the requested id and the metadata of its list entry.
2. **Board** through the existing reader: `boards.load(projectId, 'board')` → `GET /api/projects/:id/board` (rev 1's `'project'` argument does not exist; `BoardDoc` is `'board' | 'chat'`). A board in another format is refused by the reader (`UNSUPPORTED_FORMAT` → CX). The member's chat (`'chat'`) is **not** loaded on the legacy path.
3. **Converter (reused, unchanged, D2):** `migrateProject({ diagram?, board?, versions })` (`libs/canvas-core/src/lib/migrate.ts`), pure and deterministic (no `node:`/crypto import); it converts the Diagram (nodes 1:1 with ids, components, top-left positions; edges as connections), the project Board (lessons, frames, learner elements) and every DiagramVersion (architecture-only documents), verifies (V1–V5, incl. the determinism re-run) and refuses whole. `diagram` is passed only when Diagram revision > 0, `board` only when Board revision > 0.
4. **Layout offset:** when the board and the architecture overlap, the converter moves the architecture (and every version) down by `report.offset = [0, dy]` (`overlapOffset`, `ARCH_GAP_Y = 160`). Displayed positions are therefore `x + offset[0]`, `y + offset[1]`; diagram-only and board-only projects always have `[0, 0]`. Geometry acceptance (E1) compares against the snapshot **plus `report.offset`**, the same rule `verifyArchitecture` uses (`migrate.ts:228`).
5. **Loader** (new, `libs/canvas-sync/src/lib/legacy-view.ts`): `loadLegacyView(projectId, apis, signal)` returns `{ kind: 'content'; document; versions: LegacyVersionView[]; versionsError: boolean; offset; notice } | { kind: 'empty'; notice } | { kind: 'canvas' } | { kind: 'unauthorized' } | { kind: 'accessLost' } | { kind: 'unavailable' } | { kind: 'refused'; reason } | { kind: 'changed' }` (§5.2): one typed outcome, no exceptions to the caller. `kind: 'canvas'` hands the project back to the normal canvas route (EP-1/EP-2) or to the unavailable state (EP-3). Called only after `/canvas` was read.
6. **Labels:** format-1 snapshots store `componentId` only; labels come from the canvas-core component catalog (`COMPONENTS`, R1 D1), exactly as the converter writes them.

### 5.2 Classification consistency and access revalidation (D1, correction 6)

Reads are not atomic, and with the switch OFF the V1 editor can still save the same Diagram (and its versions) while someone views it. The loader therefore works in one **generation** and fails closed:

1. **Generation:** each load takes `mine = ++loads` and records `projectId`; any answer is dropped unless `mine === loads`, the component is mounted, and the project is unchanged (the existing G2 pattern, `canvas-workspace.tsx:143–145`). Leaving the project aborts outstanding requests (`AbortSignal`).
2. **Read pass:** `/canvas` first; if `route()` is not legacy, the normal path continues (no legacy reads). Otherwise `/diagram`, `/board` and `/diagram/versions` in parallel, then each version detail (at most 4 at a time).
3. **Convert** with `migrateProject` (§5.1).
4. **Confirm pass (authority revalidation):** `/canvas`, `/diagram`, `/board` and `/diagram/versions` again. The view is shown only if the authority state, the class, the Diagram revision, the Board revision and the version id list are identical to the read pass. A difference restarts the load once; a second difference gives `changed`, shown as the existing load-error card with Retry (no new copy). If the confirm pass shows `NEW`/`CANVAS`/`FROZEN`/`MAINTENANCE` with a document, the normal `route()` decides afresh; the result is never the legacy board writer.
5. **Access revalidation (typed, F2):** after the confirm pass the loader calls a new typed `accessCheck(projectId)` built on `ProjectsApi.detail` that returns `{ ok: true; role }` or `{ ok: false; error: 'UNAUTHORIZED' | 'FORBIDDEN' | 'PROJECT_NOT_FOUND' | 'UNAVAILABLE' }`, keeping the `ProjectsApiError` code. It replaces, on the legacy path, today's `currentRole()` / `roleNow()`, which swallow every error into `null` (`editor.tsx:794`, `apps/mobile/src/app.tsx:97`); the same `accessCheck` is the only access check of the legacy path on **load, confirm, focus/foreground recheck and History open**, on web and iOS. It **never** falls back to a cached role or to an earlier successful check (`project.accessRole`, `app.tsx:164`, is not used once `accessCheck` failed): `UNAUTHORIZED` → `onUnauthorized()`; `FORBIDDEN`/`PROJECT_NOT_FOUND` → `onAccessLost()` (UI-09); `UNAVAILABLE` → the load-error card with Retry (nothing shown, no assumption of access). The role does not change what is shown (read only for all), only whether anything is shown.
6. **Fail closed:** any malformed body, wrong `schemaVersion`, version detail mismatch, unsupported board format, converter refusal (`UNSUPPORTED`, `ID_COLLISION`, `NOT_DETERMINISTIC`, `LESSON_NOT_EXACT`) → CX error card. A `legacy` route **never** renders `props.legacy()` (the legacy board) or a writable canvas when `ARCHLOOM_CANVAS_DOCUMENT=1`; there is no fallback path to any writer.
7. **Error priority (F1), then version degradation.** Every answer of the load (canvas, diagram, board, version list, **each version detail**, confirm pass, access check) is classified first; the highest-priority outcome wins, whichever request produced it:
   1. `UNAUTHORIZED` (401) → `onUnauthorized()`; nothing is shown.
   2. `FORBIDDEN` (403) or `PROJECT_NOT_FOUND` (404 with that exact code) → `onAccessLost()` (UI-09); nothing is shown. A version request answering `PROJECT_NOT_FOUND` is access loss, **never** a History degradation.
   3. Malformed or inconsistent data, converter refusal outside `versions[…]` → CX / load-error card.
   4. Only then, **version-only failures** degrade History: `VERSION_NOT_FOUND` (404 with that exact code, a version that disappeared between list and detail), `UNAVAILABLE` on a version list or detail, a malformed version body, or a converter refusal whose `at` starts with `versions[`. The current document is converted with `versions: []` (its content and offset do not depend on versions: `migrate.ts:163–191`), shown normally, and History shows "Unable to load versions." with Retry (Retry re-runs the whole load). The current view is never partial.

   `LegacyApi` maps errors by **exact status and body code** (the `contractError` rule of `board-api.ts`): 404 + `PROJECT_NOT_FOUND` and 404 + `VERSION_NOT_FOUND` are different codes; any other 404 or body is `UNAVAILABLE`. Aborted requests (project change) produce no outcome at all.

#### 5.2.1 Error outcomes (typed)

| Source | Code | Outcome |
|---|---|---|
| any request | `UNAUTHORIZED` | sign-in flow (priority 1) |
| any request incl. version detail | `FORBIDDEN`, `PROJECT_NOT_FOUND` | UI-09 access lost (priority 2) |
| `accessCheck` | `UNAVAILABLE` | load-error card with Retry; never a cached role |
| canvas, diagram, board, confirm pass | `UNAVAILABLE`, malformed, `UNSUPPORTED_FORMAT` | load-error card / CX (priority 3) |
| version list or detail | `VERSION_NOT_FOUND`, `UNAVAILABLE`, malformed | History "Unable to load versions." (priority 4) |
| `/canvas` (EP-3 or any path) | route not mounted (404 without the contract code), malformed, or authority not provable | unavailable state (load-error card with Retry); never N2, never legacy rows as current |
| any | aborted (project changed, unmounted) | ignored |

Precedence is the same on load, confirm pass, focus/foreground recheck and History open: priority 1 and 2 close any open preview and History before anything else is shown; a priority 4 failure never closes the current view or an open preview of a version that is still loaded.

### 5.3 A genuinely read-only legacy session (correction 2)

The legacy view does **not** use `CanvasStore`, `DocumentSync`, `useTutor`, `CanvasBoard`, `tutorClient`, `editStory`, `useStudioEdit` or `TutorWorkspace`. It reuses the existing store-less preview pattern (`PreviewBoard`, `canvas-workspace.tsx:347–353`):

- `const session = new CanvasSession({ endpoint: '', fetch: refuse })`; then **`if (!session.recover(document)) → CX`** (F5): `recover()` returns `false` when `parseAnyCanvasDocument` refuses the document (`canvas-session.ts:422–425`), and the view is rendered only after it returned `true`. A refused document is never shown as an empty canvas; the same check applies to every version preview session. No `store` option, so `Session` never reads or writes any key (`session.ts:218–219,237–238`); `refuse` rejects every tutor request.
- Web: `<Whiteboard session={session} fonts={fonts} readOnly />` inside the UI-20 Studio frame in Canvas view (UI-24). iOS: `<Board session={session} readOnly />` in the UI-21 pager.
- No chat `DocumentSync` exists, so no `PUT /board/chat`; no canvas `DocumentSync`, so no `PUT /canvas`; no `TutorWorkspace`, so no `PUT /board`; History is the adapter of §5.6, so no `POST …/versions` or `…/restore`.
- Guards G1–G8:

| Guard | Rule | Proof |
|---|---|---|
| G1 | `writable` is `false` for every legacy class, every role | unit (loader result has no writable field); E6 |
| G2 | With `ARCHLOOM_CANVAS_DOCUMENT=1`, `CanvasWorkspace` never renders `props.legacy()` (EP-1, EP-2) | spec: legacy route renders the legacy view and not `TutorWorkspace`; E3 |
| G2b | On the V2 route `TutorWorkspace` and `SessionStore` are never mounted for any project when the canvas document is off (EP-3, OD-1) | spec per EP-3 row; E5 |
| G3 | The legacy view creates no `CanvasStore`/`DocumentSync`/`useTutor`; the session has no store | grep check + unit; E3 |
| G4 | No non-GET request on the legacy path: network spy in next-app specs; Diagram Service request log and browser/simulator network list at runtime | E3 |
| G5 | History receives a typed `ReadOnlyHistoryApi` (no create/restore members, no casts); `writer={false}`; `sync` absent | typecheck (a writable call does not compile); unit; E2 |
| G9 | A session is rendered only after `recover()` returned `true` (current and every preview) | unit with a refused document; E7 |
| G6 | Tutor, AI Chat composer, Studio edit, New story and Export are not available (UI-24) | spec + E6 |
| G7 | No client call can change authority; none is added | code review + G4 |
| G8 | iOS `LegacyProject` screen builds no `CanvasStore` and no tutor session (M5) | mobile unit/typecheck; E4 |

### 5.4 Local storage, account isolation and sign-out (correction 3)

- The legacy view reads and writes **no** `localStorage`/`DeviceCache` key: no `pruneBoards`, no `draftFor`/`writeDraft`/`dropLegacy`, no `tutor.rehearse`, no memory key.
- `pruneBoards(userId)` keeps running exactly where it runs today: on `CanvasBoard` mount (NEW/CANVAS/C6 opens), on `TutorWorkspace` mount on the V1-flag-off paths R5 owns (never on `/ui-v2/editor`, §5.8) and with no user on sign-out (`editor.tsx:206`). EP-3 mounts neither, so it prunes nothing. Account isolation is unchanged because the legacy view exposes no local key of any account (it reads none), and the next canvas open or sign-out prunes as today. **Decided (OD-2, 2026-12-19):** a legacy open preserves every existing local key of every account; sign-out and normal canvas isolation behave as today.
- Test E3b: seed, before opening a legacy project as Owner A, the A draft keys (`archloom.v3.canvas-draft:A:<p>`, `archloom.v2.canvas-draft:A:<p>`), A canvas memory, **B's** draft and memory keys (another account) and an unrelated key; after open, 2 min idle, History, preview, focus recheck and close: every key present with identical bytes (sha256 per key), no key added. Then (regression) open a CANVAS project as A → B's keys removed, A's kept; sign out → all pruned keys removed. iOS: AsyncStorage key list and value hashes identical before/after a legacy open (no prune exists on iOS).

### 5.5 Freshness: focus / foreground recheck (correction 7)

No timer is added. Behaviour:

- **Web:** while the legacy view is open, on `window` `focus` (and on History open) it re-reads `/canvas` (authority state and revision), `/diagram` (`revision`), `/board` (`revision`), **`/diagram/versions` (the id and `versionNumber` list, F6)** and `accessCheck`. Any change of authority state, class, Diagram or Board revision or version list → a full reload through §5.2 (which leads to the canvas route if the project was migrated, or to the unavailable state on EP-3). Errors follow §5.2.1 priority (401 → sign-in, 403/`PROJECT_NOT_FOUND` → UI-09, both closing History and any preview); an `UNAVAILABLE` content recheck changes nothing ("the next focus tries again", as today), but an `UNAVAILABLE` **`accessCheck`** is never answered from the last successful check: the view is replaced by the load-error card with Retry.
- **Stale rechecks are dropped (F6):** each recheck takes its own sequence number and the view's generation; an answer is applied only if it is the latest recheck, the generation and project are unchanged, and no load is running. Overlapping focus events never apply an older answer after a newer one, and a recheck never overwrites the result of a reload.
- **iOS:** the same on `AppState` → `active` and when the History sheet opens.
- **Limitation (documented, not a risk to data):** a member who keeps the page focused sees the legacy content as it was when loaded until the next focus or reload. Nothing can be written, so a stale view cannot overwrite anything.
- An open version preview is closed by a reload (web: `setPreview(null)` as today; iOS: §5.6).

### 5.6 Legacy History and preview, web and iOS (correction 5)

**Typed read-only contract (F4)** (`canvas-sync`, new exports):

```ts
export interface ReadOnlyHistoryApi {
  versions(projectId: string): Promise<VersionMeta[]>;
  version(projectId: string, versionId: string): Promise<VersionMeta & { document: AnyCanvasDocument }>;
}
export type WritableHistoryApi = ReadOnlyHistoryApi & Pick<CanvasApi, 'createVersion' | 'restore' | 'load'>;
```

`CanvasApi` already satisfies `WritableHistoryApi` structurally (no change to it). `CanvasHistory` (web) and `History` (iOS) take a discriminated prop: `{ writer: true; api: WritableHistoryApi; sync: DocumentSync; state: BoardState } | { writer: false; api: ReadOnlyHistoryApi }`, so the create/restore code paths only compile with a writable API; **no `as`/`as unknown as` cast** is used to pass the adapter (checked by `git grep` in E8). Existing CANVAS callers pass `writer: true` (or `writer` from the role) with the same values as today.

**Adapter** (`legacy-view.ts`, implements `ReadOnlyHistoryApi` from memory): `LegacyVersionView = VersionMeta & { document }`, built by joining each `MigratedVersion` (`legacyVersionId`, `versionNumber`, converted document) with its original `DiagramVersion` metadata by id. It keeps the **original** `id`, `versionNumber`, `sourceRevision`, `name`, `createdBy`, `createdAt`, sets `kind: 'LEGACY_ARCHITECTURE'`, and is ordered newest first by `versionNumber`. A join miss (id or number mismatch) is a CX refusal. It has no `createVersion`/`restore` member.

**Web** (`canvas-history.tsx`, existing component): receives the adapter with `writer: false` (no `sync`). Preview works as today: `onPreview(document)` → `PreviewBoard` with the existing text "Preview. Close it in History to return to the canvas."; the open row reads Close preview; closing History or the row returns to the current converted document; the legacy view stays read only throughout. **Switching (F3):** choosing V2 while V1 is previewed replaces the preview: `PreviewBoard` is keyed by version id, so a new store-less session is created from V2's document and V1's session is discarded; no element of V1 remains. Sequence V1 → V2 → current is tested (E2b).

**Phone web (below 768 px, C2):** the History panel covers the canvas there (`.copilot-panel` full width with a backdrop, `canvas-shell.css:52–53`), so today a preview would be hidden behind it. For the legacy view, choosing **Preview** at that width collapses the History panel (History stays logically open, so the preview is not dropped by `historyOpen` turning false) and shows the version on the board with the UI-24 iOS preview bar, the approved copy **"Viewing a saved version."** and two 44×44 px actions, **History** (re-expands the panel, the open row reads Close preview) and **Back to current** (drops the preview session and shows the current converted document with its notice). At 768 px and wider the web behaviour above is unchanged. Proven at runtime at 390×844 (E2c): preview visible, actions reachable, return to current, no horizontal overflow.

**iOS** (`history.tsx`, new preview mode, no preview exists today):
1. **Opening:** History opens from the sidebar as today (sheet). For a legacy project it receives the adapter, `writer={false}`, and an `onPreview(version)` prop. Rows show `V<n> · <name>`, `Architecture only, before migration · <createdAt> · revision <sourceRevision>` and a **Preview** button; no Create version, no Restore.
2. **Preview:** tapping Preview closes the sheet and swaps the board to a second store-less `CanvasSession` recovered from the version document (`recover()` must return `true`, F5; the current session is kept, not modified). The note box shows **"Viewing a saved version."** (OD-4) with actions **History** (reopens the sheet, the previewed row reads Close preview) and **Back to current** (primary), each at least 44×44 pt.
2a. **Switching (F3):** previewing another version from the reopened sheet creates a new preview session from that version (the board is keyed by version id) and discards the previous preview session; V1 → V2 → Back to current shows V1's, then V2's, then the current content, with no element carried over (E2b).
3. **Closing / returning:** Back to current, Close preview, or any reload (foreground recheck change, project change, access loss) drops the preview session and shows the current converted document with its notice (N1/N2/N3/N4).
4. **Read-only preserved:** both sessions have no store and `refuse` as fetch; the board stays `readOnly`; chat stays without composer; no request other than GET is possible.
5. **CANVAS projects on iOS:** unchanged by R3.11 (no preview for canvas versions; the existing ponytail note stays).

### 5.7 Project change, revocation and authority change during conversion (correction 6)

| Event during load / conversion / view | Behaviour |
|---|---|
| Another project selected, screen left | generation and project check drop late answers; requests aborted; nothing shown for the old project |
| Older load answers after a newer one | dropped (generation) |
| Reads disagree (V1 save, version created, migration started) | confirm pass mismatch → restart once → load-error card with Retry |
| Authority becomes `FROZEN`/`MAINTENANCE`/`CANVAS` | confirm pass or focus recheck → full reload; route decided afresh; C5/C6/C2 path |
| Access revoked (403 or 404 `PROJECT_NOT_FOUND` on any read, or `accessCheck` returns `FORBIDDEN`/`PROJECT_NOT_FOUND`) | `onAccessLost()` → UI-09; preview and History closed |
| `accessCheck` `UNAVAILABLE` (network, malformed) | load-error card with Retry; the last successful check and the cached role are not used |
| Session expired (401) | `onUnauthorized()` → existing sign-in flow |
| Diagram Service unavailable | existing "Unable to load the canvas…" card with Retry (R3.6) |
| Role changes (Owner → Viewer, etc.) | no effect on content (already read only); the next focus recheck revalidates access |

### 5.8 Entry paths (correction 1)

| Path | Flags | Reaches | R3.11 behaviour |
|---|---|---|---|
| EP-1 | rollout ON (`R=enabled`, `C=1`) | `/editor[/<id>]` 307 → `/ui-v2/editor[/<id>]`, `CanvasWorkspace` enabled | legacy view (§5.3); legacy writer never mounted |
| EP-2 | preview ON, `C=1`, rollout OFF (**R3 merged state**) | `/ui-v2/editor[/<id>]`, `CanvasWorkspace` enabled | identical to EP-1: the fix lives in `CanvasWorkspace`, not behind the rollout switch |
| EP-3 | preview ON, `C` not `1` | today: `CanvasWorkspace` disabled → `props.legacy(false)` → `TutorWorkspace` + `SessionStore` (chat writes, `pruneBoards`) for every project | **Decided OD-1, corrected C1:** read only for **every** project, no persistence-enabled component; `CanvasWorkspace` with `C` off no longer calls `props.legacy()`. Only `/canvas` can prove which content is current, and the Diagram Service mounts `/canvas` only with its own `ARCHLOOM_CANVAS_DOCUMENT=1` (`activation.ts:49–56`). The EP-3 loader therefore reads `/canvas` first: when it answers with a valid authority that is `LEGACY`, or `FROZEN`/`MAINTENANCE` with revision 0, the §5.2 load continues (`/diagram`, `/board`, versions, confirm pass, `accessCheck`) and shows the store-less legacy view (§5.3) with N1, or N2 for a proven C4 pin, or N3/N4. **Every other answer is the explicit unavailable state** (the existing load-error card with Retry, no content, no notice): `/canvas` not mounted, `UNAVAILABLE` or malformed, `NEW`, `CANVAS`, or `FROZEN`/`MAINTENANCE` with a document (C1, C2, C2a, C2b, C6), because EP-3 has no canvas editor and must not show N2 or retained legacy rows as current. With today's configuration (Diagram Service `C` off whenever the web `C` is off) EP-3 shows the unavailable state for every project. No `TutorWorkspace`, `SessionStore`, writer or `pruneBoards` on this path. `TutorWorkspace` stays only on the V1-flag-off paths R5 owns, never on `/ui-v2/editor` |
| EP-0 | preview OFF, rollout OFF | V1 editor only (React Flow, writes Diagram) | unchanged; V1 is the legacy editor until R4 |

Tests cover EP-1, EP-2 and EP-3 explicitly (flag matrix in next-app specs and E5): on EP-3 no `TutorWorkspace`/`SessionStore` mounts, no non-GET request, no local key changes; a stopped Diagram Service, an unmounted `/canvas`, a **CANVAS project without legacy rows (C2a)** and a **migrated project with retained legacy rows (C2b)** each give the unavailable state, never N2 and never the retained content.

### 5.9 UI (D5)

UI-24 V01 (DRAFT): `ui-design/contracts/UI-24.md`, source `ui-design/previews/UI-24-V01-legacy-read-only.html`, 18 PNGs in `ui-design/mocks/UI-24-V01-*`. Web keeps the UI-20 layout; iOS keeps the UI-21 layout. No new token, component or dependency.

### Visual contract
- UI ID / revision: UI-24 / V01
- PNG: `docs/context/ui-design/mocks/UI-24-V01-web-desktop-legacy.png` (primary), others in the contract table
- Contract: `docs/context/ui-design/contracts/UI-24.md`
- Approval: **APPROVED as the design reference** (developer, 2026-12-19); implementation authorized (R3.11 S1–S5). Visual DoD (runtime captures, developer sign-off) still pending
- Responsive states and viewports: web 1440×900, 768×1024, 390×844 light/dark; iOS 390×844 light/dark
- Reuse: UI-20 V01 workspace, UI-21 V01 mobile screens, existing `Whiteboard`/`Board`, `PreviewBoard`, `CanvasHistory`, `history.tsx`, existing notice styles and V2 / mobile tokens
- Functional DoD: §9 E1–E9
- Visual DoD: real-app captures compared with the UI-24 mocks, CANVAS/NEW unchanged against UI-20, accessibility (status/alert roles, 44 px targets, no overflow at 390), developer sign-off

## 6. Requirements

| ID | Requirement |
|---|---|
| R3.11.1 | Web and iOS: a C3/C7 project opens read only with every Diagram node (id, component, position + `report.offset`) and connection, and the project Board content when present; N1. Diagram-only, board-only and combined projects each pass. |
| R3.11.2 | Conversion is in memory only with `migrateProject` (unchanged). No row is written, no authority changes, the migration CLI is not called. |
| R3.11.3 | Every `DiagramVersion` appears in History (web and iOS) with its original number, name, date and source revision, opens as a read-only preview, and returns to the current document on close; it cannot be restored or copied. |
| R3.11.4 | No canvas, board, chat, tutor, version, restore, authority or local-storage write on any legacy class, for every role (G1–G8). |
| R3.11.5 | iOS: C3/C7 show N1, C4 N2, C5 N3/N4; "This story is empty." and M-1 never appear for a legacy class. |
| R3.11.6 | Classes C1–C8, C2a, C2b and CX are distinguished as in §4; C1, C2, C2a, C2b, C6, C8 behave exactly as at `cab022d` on EP-1/EP-2. |
| R3.11.7 | With `ARCHLOOM_CANVAS_DOCUMENT=1`, the legacy board writer is never mounted from `CanvasWorkspace` (EP-1, EP-2); EP-3 as decided in OD-1 and corrected in C1: legacy content only when `/canvas` proves a legacy authority, otherwise the unavailable state (C2a, C2b never shown as N2 or legacy content). |
| R3.11.8 | Owner, Editor and Viewer get the same read-only view; Outsider gets UI-09; web and iOS. |
| R3.11.9 | Converter refusal, malformed or inconsistent reads give CX or the load-error card, never an empty, partial or writable view; version failures degrade only History (§5.2 step 7). |
| R3.11.10 | Nothing on the new path imports a file R4 deletes or `@xyflow/react` (grep check). |
| R3.11.11 | No new dependency; existing `canvas-sync` exports keep their signatures; additions are new exports only. |
| R3.11.12 | Freshness as §5.5 (focus / foreground, History open); no timer. |
| R3.11.13 | Local keys of every account are byte-identical after a legacy open (§5.4); existing prune and sign-out behaviour unchanged. |
| R3.11.14 | Late, stale or other-project answers are ignored; access loss during load or view shows UI-09 (§5.7). |
| R3.11.15 | UI matches UI-24 V01 once approved. |

## 7. Dependency assessment

| Area | Change | Notes |
|---|---|---|
| `libs/canvas-core` | **none** | `migrateProject`, `CanvasSession` reused |
| `libs/canvas-sync` | + `legacy-api.ts`, + `legacy-view.ts` (loader, confirm pass, adapter, notice copy), new exports | `route()`, `CanvasStore`, `BoardApi` unchanged; mobile imports unaffected |
| `apps/next-app` | `ui-v2/canvas-workspace.tsx` (legacy phase → `LegacyView`; never `props.legacy()` on the V2 route, also with `C` off (OD-1); focus recheck), new `ui-v2/legacy-view.tsx` (store-less session, UI-24), `ui-v2/canvas-history.tsx` (typed writer/read-only props), `editor/editor.tsx` (pass `LegacyApi`, `accessCheck`, a `BoardApi` also when `C` is off on the V2 route) | `editor.tsx` V1 branches stay R4's |
| `apps/mobile` | `src/app.tsx` (legacy branch → new `LegacyProject` screen, M-1 removed, typed `accessCheck` on the legacy path), new `src/legacy.tsx`, `src/history.tsx` (typed props, preview mode) | needs the §11 amendment (mobile in scope for R3.11); mobile has **no Jest target**, so mobile logic lives in `canvas-sync` (tested there) and mobile is proven by typecheck, lint and the simulator |
| `apps/diagram-service`, `apps/express-api` | **none** | the GET routes exist and are retained |
| Database, dependencies | **none** | |
| R4 | after R3.11 the V2 path needs no V1 file to show legacy content | R4.1 list unchanged |
| R5 | R5.3a (M-1) resolved by R3.11; R5 stays DEFERRED | |

### 7.1 LI-1 overlap (PR #78, `feature/v3.01-li1-clear-glass-foundation` at `ec25c19`, base `1149052`, not merged)

LI-1 changes 19 app files; overlap with R3.11:

| File | LI-1 change | R3.11 change | Conflict |
|---|---|---|---|
| `apps/mobile/src/app.tsx` | colour tokens only: L246 `"#fff"` → `C.onAction`, L377 `<Glass small …>`, L417 `C.accent` → `C.action` | L62 (M-1 copy), L157–184 (load), L261 (notice), L387 (History props), new `LegacyProject` branch | different hunks; textual conflict unlikely, semantic none |
| `apps/mobile/src/history.tsx` | L93–102, L141: `#fff`/`C.accent` → `C.onAction`/`C.action` | header comment, props, list rows, buttons (L86–120) | **adjacent hunks, likely textual conflict** in the button block |
| `apps/next-app/src/app/ui-v2/canvas-workspace.css`, `workspace.css`, `creator-studio.css` | token values | none planned (UI-24 reuses classes) | none expected |
| `libs/canvas-web/Whiteboard.tsx`, `Tutor.tsx` | look tokens | none (read-only `Whiteboard` reused) | none |

Integration order: **LI-1 first** (it is further along and purely visual). If PR #78 merges before R3.11 implementation starts, R3.11 branches its code commits from that `dev` and uses `C.action`/`C.onAction` in new iOS code. If R3.11 must start first, it keeps LI-1's token names out of its hunks, and whichever PR merges second rebases on `dev`, resolving `history.tsx` by keeping LI-1's colour tokens and R3.11's structure; the LI-1 worktree, simulators and services are not touched by R3.11. Either way R3.11 records the order in its report.

## 8. Consolidated implementation plan (authorized 2026-12-19)

| Slice | Content | Check |
|---|---|---|
| S0 | Preconditions: spec rev 2 corrected (C1–C3) passes docs checks, CI and an independent review; checked spec SHA recorded; UI-24 V01 approved as the design reference and the unit authorized by name (2026-12-19); LI-1 overlap rechecked; branch synced with `dev` | recorded in the report |
| S1 | `canvas-sync`: `LegacyApi`, `loadLegacyView` (generation, read pass, confirm pass, access check, version degradation), adapter with metadata join, notice copy. Jest specs: diagram-only, board-only, combined with offset, empty pin, FROZEN/MAINTENANCE, malformed bodies, schemaVersion ≠ 1, unsupported board format, version list/detail failure, `VERSION_NOT_FOUND` vs `PROJECT_NOT_FOUND` on a version detail (degrade vs access lost), 401 on a version detail beating a degraded History, `accessCheck` error typing (no cached role), refused `recover()`, stale recheck dropped, detail id mismatch, converter refusal per status, confirm-pass mismatch once and twice, authority change to CANVAS, stale generation, abort; `ReadOnlyHistoryApi` typing | canvas-sync tests (Node Jest), mobile typecheck |
| S2 | Web: `LegacyView` (store-less session, UI-24), `CanvasWorkspace` legacy phase, EP-3 path and focus recheck, typed History props. Specs: EP-1/EP-2/EP-3 flag rows, no `TutorWorkspace`/`SessionStore`, network spy (GET only), localStorage before/after (incl. another account's keys), role matrix, preview V1 → V2 → current | next-app specs, typecheck, lint, build |
| S3 | iOS: `LegacyProject` screen (no `CanvasStore`, no tutor), N1/N2/N3/N4, M-1 removed, History preview mode with switching, foreground recheck. **Hermes proof (F7):** mobile has no Jest target, so `migrateProject` (incl. its headless `Session` and the V5 re-run) is proven by opening the fixtures in the **actual app on the iOS simulator** (Hermes engine confirmed from the running app, e.g. `global.HermesInternal` reported in the Metro log), never assumed from Node tests | mobile typecheck, lint; iOS simulator (own Metro/simulator, never LI-1's) |
| S4 | Runtime verification on fresh disposable restores (pre-U6 E9 archive + current E1, R3b method) on the isolated instance, web + iOS, four identities; normal stack untouched | §9 |
| S5 | Visual capture vs UI-24, report, tracker, draft PR, CI, native Codex review | — |

**Estimate (reassessed):** rev 1 said 250–350 lines. With the read-only session, consistency checks, version degradation, the iOS preview mode and local-storage tests: about **550–700 lines of code** (canvas-sync ~220, web ~180, iOS ~220, small edits ~50) plus **~600 lines of tests**; no file deleted. Effort about **3 working sessions**: S1–S2 one, S3 one, S4–S5 one (S4 is the heaviest: two restores, two platforms, four identities). After the final corrections (typed errors and History contract, EP-3 store-less path, preview switching, recheck sequencing, simulator-only Hermes proof) the estimate is **about 650–800 lines of code** and **~750 lines of tests**, still about **3 working sessions**, S4 possibly spilling into a fourth because the iOS runtime proof now carries the Hermes check. Risk drivers: converter behaviour on real board data (R2 dry-run first), Hermes execution of `migrateProject`, and the `history.tsx` merge with LI-1.

## 9. Acceptance evidence (proposed DoD for R3.11)

Fixtures (restored, read only): **`8ec39553…`** (diagram-only, Diagram rev 10, 3 nodes, 1 DiagramVersion), **`d61f3521…`** (diagram-only, rev 1, 0 versions); a **board-only** and a **combined** legacy project selected from the restores by a read-only query before S4 (IDs recorded; if none exists in the restores, a synthetic one is created only in the disposable database, as an own fixture, removed with it); one empty `PRE_CANVAS_PIN` project (C4); CANVAS `b597c106…` (pre-U6), `21b7815b…`, `3ff357a0…` (E1); a disposable NEW project. **Synthetic fixtures (OD-5):** board-only, combined and any other missing fixture may be created only in a **verified disposable database** (identity checked before the write, R0.7 method) during the approved implementation phase, and are dropped with it; original databases and backups are never written. Identities: Clerk development Owner, Editor, Viewer, Outsider (`424242`). Edge counts and component ids recorded from the restore before the run.

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| E1a | R3.11.1 diagram-only | canvas elements vs `GET /diagram` snapshot: ids, componentIds, x/y (offset `[0,0]`), edge source/target, ports | JSON diff = 0, screenshot, web + iOS | PASS (S4, `r3-11-evidence/s4/README.md`) |
| E1b | R3.11.1 board-only | converted lessons/frames/learner elements vs `migrateProject` report counts; displayed scene/frame count | counts equal, screenshot | PASS iOS (54 elements = combined minus Diagram), web open PASS, web on-screen counts PARTIAL (S4 pass 2, `r3-11-evidence/s4/README.md`) |
| E1c | R3.11.1 combined | nodes compared with **snapshot + `report.offset`**; board elements as E1b; offset value recorded | diff = 0 after offset | PASS (S4, `r3-11-evidence/s4/README.md`) |
| E2 | R3.11.3 History | web + iOS: original number/name/date/source revision; preview shows the version; close/Back to current returns to current; no Create/Restore | screenshots, DOM / accessibility tree | PASS (S4, `r3-11-evidence/s4/README.md`) |
| E2c | Phone-web preview (C2) | 390×844, light and dark: Preview collapses History, version visible on the board, "Viewing a saved version.", History and Back to current at least 44×44 px, return to current, no horizontal overflow | screenshots, DOM box sizes | PASS after `8ba88c2`, 390×844 light and dark (S4 pass 2, `r3-11-evidence/s4/README.md`) |
| E2b | Preview switching (F3) | web + iOS on a fixture with ≥ 2 versions (synthetic in the disposable DB if needed): V1 → V2 → current; element ids on screen equal V1's, then V2's, then current's, nothing carried over | element lists, screenshots | PASS web + iOS (S4 pass 2, `r3-11-evidence/s4/README.md`) |
| E3a | R3.11.4 no writes | open, 2 min idle, History, preview, keyboard/pointer edit attempts, chat attempt, focus recheck, as Owner: Diagram Service log, browser/simulator network list; DB fingerprint and project-scope legacy hash before/after | 0 non-GET requests; fingerprints identical | PASS (S4, `r3-11-evidence/s4/README.md`) |
| E3b | R3.11.13 local keys | §5.4 procedure incl. another account's drafts; prune and sign-out regression | per-key sha256 identical; regression as today | PASS web (pass 1) and iOS incl. sign-out (pass 2); web sign-out NOT RUN (`r3-11-evidence/s4/README.md`) |
| E4 | R3.11.5 iOS | simulator, Owner/Editor/Viewer on C3 (×3 content types), C4, C5 (if a fixture exists), CANVAS | screenshots, accessibility text (no "This story is empty.", no M-1) | PASS: Owner (pass 1), Editor (pass 2), Viewer and Outsider (pass 3, first login on their own fresh simulators); Outsider direct link N/A on iOS (no deep link), PASS on web and API; accepted by DR-2 (§10.2a) (`r3-11-evidence/s4/README.md`) |
| E5 | R3.11.6/7 classes and entry paths | each class on web (EP-1, EP-2, EP-3) and iOS; EP-3: no `TutorWorkspace`/`SessionStore`, GET only, local keys unchanged; Diagram Service stopped, `/canvas` not mounted, **C2a CANVAS without legacy rows** and **C2b migrated with retained rows** → unavailable state (never N2, never retained content) | class × path table | PASS: pass 1 classes and paths; pass 3 EP-3 C2a/C2b runtime unavailable state with only `/canvas` read, C2b on EP-2 and iOS opens the canvas route (`r3-11-evidence/s4/README.md`) |
| E6 | R3.11.8 roles | 4 identities × {C3 diagram-only, C3 combined, C4, CANVAS} × {web, iOS} | role matrix | PASS: web 4 roles; iOS Owner, Editor, Viewer PASS, Outsider sees no project and makes no project request (`r3-11-evidence/s4/README.md`) |
| E7 | R3.11.9 failures | unit: malformed `/diagram`, `/board`, versions, detail mismatch, schemaVersion 2, unsupported board format, converter refusal, refused `recover()` (never empty), confirm mismatch ×2, error priority (401/403/`PROJECT_NOT_FOUND` on a version detail beat History degradation; `VERSION_NOT_FOUND` degrades only History), `accessCheck` `UNAVAILABLE` never uses a cached role or an earlier successful check (load, focus/foreground, History open), 401/403 on a recheck close History and preview; runtime: Diagram Service stopped (own isolated instance only) → load-error card; a version detail blocked (DevTools request blocking) → History "Unable to load versions.", current view intact | spec results, screenshots | PASS units; runtime PASS by proxy fault injection and, in pass 3, by stopping and restarting the own Diagram Service (`r3-11-evidence/s4/README.md`) |
| E8 | R3.11.10/11 | `git grep` for R4 files and `@xyflow` on the new path, and for `as unknown as`/`as CanvasApi` around History props; `npm ls` diff; mobile typecheck/lint | command output | PASS (S4, `r3-11-evidence/s4/README.md`) |
| E9 | R3.11.12/14 | focus/foreground recheck after a V1 save and after a V1 version creation on the same project (switch OFF, isolated instance) → reload with the new content / new History entry; two overlapping focus rechecks → only the newest applied; access revoked while open → UI-09; project switched during load → no stale render; missing `/canvas` routes (`C` off on an isolated Diagram Service) → EP-3 unavailable state for every project (C1) | observations, network list | PASS: C1, access revoked (pass 2), recheck after V1 save and after V1 version, project switch during load (runtime, pass 3); overlapping rechecks and project switch by 4 legacy-specific unit tests; iOS guards code-identical, not unit-covered (`r3-11-evidence/s4/README.md`) |
| E10 | Hermes (F7) | iOS simulator, actual app: open diagram-only, combined and board-only fixtures; engine reported as Hermes; conversion succeeds; open time recorded | Metro log line, screenshots, timings | PASS (Hermes, conversion); RK3 open time measured per phase in pass 3: 1.3–6.3 s for content cases on dev and production-mode JS, conversion the largest phase; native Release on a device not measured; RK3 decided by DR-1 (§10.2a): accepted with a 3 s warm ceiling, follow-up F-RK3-1 (`r3-11-evidence/s4/README.md`) |
| R0.7 / A13 | restore → reachable | fresh disposable restores (pre-U6 + current E1): exit 0, counts, R3.11 view on web and iOS for Owner, format-1 reader, checksums unchanged | items (1)–(5) PASS, (3) by E1/E2/E4 | PASS (S4, `r3-11-evidence/s4/README.md`) |
| R3.8 | activation gate (per environment) | **stays BLOCKED until R3.11 is implemented, accepted and independently verified** (F10); then every class for Owner and Viewer, web and iOS, switch OFF then ON | class × identity table | BLOCKED |
| R3.9 | drafts | legacy classes create no draft and leave existing keys untouched (E3b); CANVAS drafts offered after switch ON | hash table | PARTIAL (S4, `r3-11-evidence/s4/README.md`) |
| R3.10 | isolated enabled-switch test | separate instance, test identities, switch ON | rows, matrix | NOT RUN |
| Launcher | R3.6 pending check | `tools/dev-archloom.cjs --local --diagram-persistence` in the **agreed maintenance window** (D4); the normal stack is not stopped by R3.11. **Not PASS and not waived (F8):** the retirement requirement stays open and is closed only by that run | launcher log, HTTP rows | **DEFERRED (D4)** |
| Visual | R3.11.15, A8 | UI-24 states at 1440/768/390 light/dark (web) and iOS light/dark; CANVAS/NEW unchanged vs UI-20 | screenshot set, developer sign-off | PASS with deviations V-1–V-3 accepted by DR-3 (pass 4, after the LI-1 merge, `r3-11-evidence/s4/README.md` "Pass 4") |

## 10. Decisions

### 10.1 Recorded (developer, 2026-12-19)

| ID | Decision |
|---|---|
| D1 | Client-side classification with authority and access revalidation (§5.2). No server contract change |
| D2 | `migrateProject`, in memory only |
| D3 | N1/N2 as quoted in §4 on web and iOS; N3/N4 kept; M-1 replaced |
| D4 | Launcher verification deferred to a scheduled maintenance window; the normal stack is not stopped |
| D5 | UI-24 V01 proposed, reusing UI-20 web and UI-21 mobile; visual contract and mocks prepared for approval; no redesign |
| D6 | Empty LEGACY pins remain read-only |

### 10.2 Decided after the rev 2 review (developer, 2026-12-19)

| ID | Decision |
|---|---|
| OD-1 | EP-3 is read-only for every project through a genuinely store-less presentation, or an explicit unavailable state when safe loading is impossible; no persistence-enabled fallback (`VIEWER` on `TutorWorkspace` rejected: `SessionStore` chat writes and `pruneBoards`) — §5.8 |
| OD-2 | Legacy opens preserve all existing local keys across accounts; existing sign-out and normal canvas isolation unchanged — §5.4 |
| OD-3 | History footer "You can view versions. Editing is unavailable for this project." approved |
| OD-4 | UI-24 V01 direction approved subject to mock corrections (connectors, topology, 44×44 targets, wrapping, iOS preview "Viewing a saved version.", History and Back to current kept); all 18 corrected mocks published for final visual review |
| OD-5 | Synthetic board-only, combined and other missing fixtures only in verified disposable databases during the approved implementation phase; originals and backups untouched |

Recorded 2026-12-19 (approval with corrections): spec rev 2 and the parent amendments approved subject to C1–C3 (applied in rev 2 corrected); UI-24 V01 corrected mocks approved as the design reference; R3.11 S1–S5 authorized by name. Still open for the developer: runtime acceptance (§9), Visual DoD sign-off, resolution of the PR review thread, and recording the parent rev 5 approval in the parent spec.

### 10.2a Architect decisions at R3.11 closure (2026-12-20, under the coordinator brief that delegates foundational decisions; the developer may reverse them)

| ID | Decision | Rationale and evidence |
|---|---|---|
| DR-1 (RK3) | The legacy read-only open is **accepted above 500 ms**, with a recorded ceiling instead of the reporting line: warm open at most 3 s for up to 116 elements on the iPhone simulator, behind the existing loading state ("Loading canvas…" on iOS, the canvas load status on web). No authority or access read is removed to save time. Follow-up F-RK3-1 profiles `migrateProject` on Hermes (memoise per revision, convert versions lazily) before R5; if R5 converts the remaining LEGACY projects to CANVAS, the cost disappears with them | 500 ms in RK3 was a reporting line, not a §9 acceptance gate. Pass 3 measured 1.3–2.5 s warm and higher under host load (`r3-11-evidence/s4/README.md` "RK3 open time"). Conversion is 50–65 % of the time; the rest is the double authority read and confirm pass that §5.2 requires for safety, so meeting 500 ms would mean weakening revalidation (rejected) or a converter rewrite (out of scope for a read-only bridge). Only LEGACY-authority projects take this path; none exist in the normal development database (R0 E7a/E13) and there are no real users. CANVAS and NEW projects are unaffected |
| DR-2 (Outsider iOS) | **Web and API evidence suffices** for the Outsider direct-link row; iOS records N/A | iOS has no deep link or URL entry: the only way into a project is the Projects list, which comes from the server already filtered by membership. Pass 3 signed the Outsider in on its own fresh simulator: no project listed and no project request made (E6). The direct-link case is a server decision (404 `PROJECT_NOT_FOUND` for every non-member read), verified on web and by API in passes 1–3; the iOS client cannot reach a project id it was never given |
| DR-3 (Visual DoD) | UI-24 Visual DoD **accepted** on the pass 4 captures, with three recorded deviations: V-1 web notice stays in the UI-20 canvas notice position, V-2 History row second line truncates on web (follow-up F-V2), V-3 Clear Glass colours instead of the Classic mock colours | D5 forbids a redesign and the runtime reuses the UI-20 notice; all copy, structure, controls, roles, 44 px targets and wrapping match; zero writes verified |

### 10.3 Risks

| ID | Risk | Mitigation |
|---|---|---|
| RK1 | Converter refuses real board data | read-only dry-run of `migrateProject` over every restored legacy project before S4; CX card, never partial |
| RK2 | `migrateProject` (headless `Session`) on Hermes | mobile has no Jest target: proven only on the actual iOS simulator (S3, E10); if it fails, the fallback is a developer decision, not an implementation choice |
| RK3 | Version fetch cost (N+1 GETs, conversion twice for V5) | concurrency 4; S4 measures open time for the largest restored project on the iPhone simulator; > 500 ms is reported for a decision  **Decided 2026-12-20 (DR-1)** |
| RK4 | `history.tsx` merge with LI-1 | §7.1 order |
| RK5 | Stale view while focused | documented limitation (§5.5); no data risk |

## 11. Proposed amendments to `02-safe-retirement.spec.md` (rev 4 → rev 5)

Applied for review in `02-safe-retirement.spec.md` as **revision 5 (PROPOSED)** (F9); revision 4 stays the approved text until the developer approves revision 5, and its approval history is kept unchanged. Every revision 4 sentence is kept verbatim; each rev 5 change is an addition marked "(rev 5, proposed)", so revision 4 is recoverable by ignoring those additions (checked line by line against `cab022d`). **Correction C3 (2026-12-19):** the parent diff against `cab022d` was re-checked after the correction: 0 deleted lines, 16 inserted blocks, and dropping the inserted lines reproduces revision 4 exactly. The developer approved these amendments on 2026-12-19 subject to corrections C1–C3; the parent's own status lines stay as written (rev 4 approved, rev 5 marked proposed) until the developer records that approval there.

| Section | Current (rev 4) | Proposed |
|---|---|---|
| Metadata, units | R0–R6 | R0–R6 **and R3.11** (between R3 and R4); R3 status **COMPLETE** (PR #81, `cab022d`, CI #205) with R3.8 **BLOCKED** on R3.11 |
| Dependencies | "no unit edits `apps/mobile` or changes an export it imports" | "…except **R3.11**, which edits `apps/mobile/src/app.tsx` and `src/history.tsx` and adds `src/legacy.tsx`, and adds new `canvas-sync` exports only; every existing export keeps its signature" |
| Retained, Mobile row | "`apps/mobile` unchanged" | "`apps/mobile` unchanged outside R3.11" |
| Out of scope | "…mobile changes…" | "…mobile changes other than R3.11…" |
| R3 truth table | rows P/C/R | add a column "legacy content (R3.11)": EP-1 and EP-2 → R3.11 read-only legacy view; `on/off/OFF` row → store-less read-only view or unavailable state for every project (OD-1) |
| R3.8 | "…with the expected view (Canvas V2, or the read-only legacy view/notice)" | "…with the expected view per the R3.11 class table: Canvas V2 for NEW/CANVAS, the read-only converted content with N1 for genuine legacy (diagram-only, board-only, combined), N2 for empty pins, N3/N4 for FROZEN/MAINTENANCE. **Activation requires R3.11 accepted.**" |
| R3.9 | drafts | add: "legacy classes create, modify and delete no local key of any account (R3.11 E3b)" |
| R4 gate | "R3 accepted … and active (R3.8)…" | add "**and R3.11 accepted**" |
| R5 gate / R5.3a / D-A8 | M-1 open, separate mobile change | "M-1 resolved by R3.11 (when accepted)"; R5 stays DEFERRED |
| DoD A10 | "open a LEGACY fixture read-only" | "open a **genuine** legacy fixture (`8ec39553…`) and see its 3 nodes read only, plus a board-only and a combined fixture, and an empty pin with N2" |
| DoD A13 | restore reachability | "…restored CANVAS and **genuine** LEGACY projects (with content) are reachable on web and iOS; an empty pin or NEW project is not evidence" |
| DoD (new) A15 | — | "No write of any kind on a legacy class: 0 non-GET requests, DB fingerprints identical, local keys of every account byte-identical (R3.11 E3a/E3b)" |
| DoD (new) A16 | — | "Legacy History on web and iOS shows original version metadata; preview open/close keeps read-only (R3.11 E2)" |
| Launcher check (R3.6) | pending | "DEFERRED to the agreed maintenance window (D4); not PASS and not waived; the retirement requirement stays open until that run" |
| States and edge cases | — | add C4, C5, C7, CX, version-unavailable, inconsistent-reads |
| Decisions | — | add D1–D6 (§10.1) and OD-1–OD-5 (§10.2) |

## 12. Not in this unit

R4 (React Flow removal), R5, R6, P5; any server, schema or migration change; running the migration CLI; changing any authority; making empty pins writable (D6); stopping the normal stack or the launcher check (D4, maintenance window); Android (BLOCKED, as before); turning the rollout switch ON anywhere users go; merging any PR; touching the LI-1 worktree, simulators or services.
