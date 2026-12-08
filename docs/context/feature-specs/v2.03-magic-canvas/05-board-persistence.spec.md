# V2.03 Unit 05 — Board persistence and sharing

- Parent: `overview.md` (APPROVED 2026-12-07), unit 05 row; DD3 (board persistence is a separate unit with its own approval; existing persistence contracts are not modified without approval).
- Depends on: unit 04 (V2 workspace, temporary browser board), Feature 13.01–13.07 (Diagram Service, its auth, lifecycle deletion, local `--diagram-persistence` stack).
- Status: **APPROVED with Amendment A1** (developer, 2026-12-07): B1–B8 approved first; A1 approved afterwards with P1 (a), P2 as written and P3. A1 supersedes B1–B8 where they differ.
- Includes a **database migration** and **runtime-grant changes**. Applying them to any database is a separate approval.
- Verification level: **STRICT**. The unit adds a migration, a shared document store and authorization-sensitive behaviour.
- Implementation: reworked to A1 (2026-12-07). Nothing is committed, and no migration is applied without separate approval.

### Implementation notes (2026-12-07)

- P1 (a) is one `Board` table keyed by `(projectId, scope)`: scope `project` is the shared board; a Clerk user ID is that member's own conversation. A CHECK ties each scope to its document shape and a personal row to its owner. No second table.
- The lesson index (A1.4) is the lessons themselves: each keeps its `key` and its header title, and a click on a page replays that lesson.
- `/board/chat` needs READ: any member keeps their own chat; the scope is always the verified session's user. Reads already require current membership, so a removed member cannot read an old chat. Deleting it when they leave needs a Project Service member-removed event, which is outside this unit.
- Finding: the engine stores each step's `add` exactly as the model sent it and draws only the first 4 items, and `previous`/steps reach 40/24 at most. The 8-item limit therefore bounds raw model output (the prompt asks for 1–3); a board over it is refused with `TOO_MANY_ITEMS`, never trimmed.

## Objective

A V2 board belongs to its project, not to one browser:

- Owner/Editor changes are saved to the account automatically;
- every project member sees the same board, on any device;
- Viewers can open it and replay its lessons without editing;
- deleting the project deletes its board.

The Diagram Service already does this for React Flow diagrams. This unit adds a second document kind beside it. It does not change the diagram contract.

## What a board is (read from `canvas-core` `Session.save`, 2026-12-07)

```
{ messages: Msg[]   (last 60; pictures and export files are already stripped),
  diagrams: Source[] (each lesson as the AI's own lines: key, row, y, header, steps, previous, theme, shape, held),
  edits: { over, added, removed, order } (the learner's changes to the drawing) }
```

- Lessons are rebuilt from `steps` by `build()` on load, so the stored form is compact text, not drawings.
- The tutor's per-learner memory (`<key>.memory`: preferences and review findings) is a **separate** item and stays personal (B2).

## Design

### Diagram Service (data, API)

**Prisma models**, in a new migration `2026120900000_board_persistence` (name fixed at implementation):

- `Board`: `projectId` UUID PK, `document` JSONB, `schemaVersion` Int, `revision` Int, `createdAt`, `updatedAt`, `updatedBy`. One per project; no cross-service FK.
- `BoardSaveOperation`: `projectId`, `operationId`, `actorId`, `requestHash`, `revision`, `committedAt`. Same receipt and idempotency pattern as `DiagramSaveOperation`, same pruning.
- CHECK constraints in the migration SQL mirror the diagram ones: revision ≥ 1, schemaVersion = 1.

**Grants:**
- Runtime dev/test roles get `Board` and `BoardSaveOperation` SELECT/INSERT/UPDATE, plus DELETE on receipts for pruning.
- The cleanup role gets DELETE on both.
- The launcher's `--diagram-persistence` privilege preflight lists the new tables.

**Routes:** existing guards (Clerk session, then project access through the Project Service), mounted beside the diagram routes.

| Method and path | Access | Request | Success |
|---|---|---|---|
| `GET /api/projects/:projectId/board` | READ | — | `{ schemaVersion: 1, revision, board, updatedAt }`; empty board: `revision 0`, `board null`, `updatedAt null` |
| `PUT /api/projects/:projectId/board` | WRITE | `{ operationId, expectedRevision, schemaVersion: 1, board }` | `200 { operationId, revision, updatedAt }`; identical replay returns the original commit |

**Errors:** as the diagram API.
- `409 REVISION_CONFLICT` with `currentRevision`.
- `409 IDEMPOTENCY_KEY_REUSED`.
- `413 PAYLOAD_TOO_LARGE`.
- `422 VALIDATION_ERROR`, with a reason code only and no echoed content.
- `401` / `403` / `404` / `503` from the auth chain.
- A tombstoned (deleted) project answers `404` and is never recreated.

**Validation (`board.ts` in the service, B6 limits):**
- Exact envelope: `messages`, `diagrams` and `edits`, with no other keys.
- Each message has `role ∈ {user, tutor, note}` and a string `text` of at most 12,000 characters. Only the known optional fields are allowed. `image` and `file` are refused; they are stripped client-side already.
- `diagrams` holds at most 40 lessons. Each lesson has a string `key` (≤ 40 characters, unique) and at most 60 steps.
- `edits.added` holds at most 5,000 elements. `over`, `removed` and `order` hold at most 5,000 entries each, with ids of at most 64 characters. Whether an id matches a drawn element is only known after `build()`, so the client checks that on load.
- The body is at most 2 MiB, and nesting is at most 32 levels deep.
- Every string is checked:
  - no data or `javascript:` URLs anywhere;
  - no control characters except tab and newline.
- Inner lesson items are **not** re-modelled on the server. The client's `canvas-core` cleaners (`build`, `cleanItems`, `cleanPart`) re-clean them on every load, as they do for AI output today. Board content reaches the screen only as canvas drawing and React text, never as HTML.

**Deletion:**
- The lifecycle deletion worker (13.06/13.07) deletes the project's `Board` and `BoardSaveOperation` rows in the same transaction as its diagram rows. The tombstone covers both.
- Reconciliation's dry-run also counts orphan boards.

### Frontend (`apps/next-app`, V2 route only)

- **`board-api.ts`** (beside `diagram-api.ts`): GET and PUT with the session token, against the same Diagram Service origin (`diagramOrigin()`). It is only active when diagram persistence is active (B8).
- **Server store:** the tutor session already takes a `store` (`getItem` / `setItem`). A V2 store adapter sends the board key to `board-api` and keeps the `.memory` key in `localStorage` (personal). No `canvas-core` change is needed.
- **Autosave (B3):** 1,500 ms trailing debounce (the 13.05 timing). It starts once the tutor has finished drawing (never mid-lesson) and only for Owner/Editor. The V2 title shows the existing feedback words ("Saving…", "Saved", "Saved automatically"). One save is in flight at a time, and the latest board is queued.
- **Conflict (B4):** a 409 stops autosave and shows a board notice: "This board was changed elsewhere." with **Load latest** (discards local changes) and **Keep mine** (saves over it, against the current revision).
- **Freshness:** when the page regains focus and nothing is unsaved, a newer server revision is loaded. Live co-editing is out of scope.
- **Rejected saves:** 413 or 422 stop autosave for that content and show "This board is too large to save. Start a new project for new lessons." (or the validation reason), so the same board isn't resent.
- **Browser boards from unit 04 (B5):**
  - If an Owner/Editor opens a project whose server board is empty while this browser holds a W3 board for it, they are asked "Save this browser's board to the project?" (Save / Discard).
  - Either answer removes the browser copy. Viewers are never asked.
  - From then on, boards are not kept in `localStorage`.
- **Notices:** the unit 04 notices change to "Saved to this project. Members can view it." (writer) and "View only." (Viewer). Without persistence (B8), unit 04's browser-only notice stays.
- **Leaving with unsaved changes:** the unit 04 project switch gains the existing 13.05 guard ("Leave without saving?") while a save is pending or failed.

### Not changed

- `Diagram`, `DiagramSaveOperation`, `DiagramVersion` and the diagram routes, validator and specs.
- V1 `/editor`.
- tutor-service.
- The Project Service: no new route, since board access reuses `READ`/`WRITE` diagram access.
- No new npm dependency.

## Decisions (please approve or change)

| ID | Question | Recommendation |
|---|---|---|
| B1 | Where boards live | **Diagram Service DB, new `Board` + `BoardSaveOperation` tables** (DD3's "new document kind, new routes and model"). Reuses its auth, deletion and local stack. Not inside `Diagram.snapshot`, which would change an accepted contract. |
| B2 | What members share | **Board lessons, learner edits and the chat** (≤ 60 messages, no pictures): the chat holds each lesson's Play / Draw buttons and context. The **tutor memory stays per user in the browser**. |
| B3 | Save mode | **Autosave only** (1,500 ms debounce after the tutor finishes), with status in the title. No Save button, since there is no approved V2 mock for one. |
| B4 | Two editors at once | **Revision conflict → "Load latest" / "Keep mine"**; a newer board loads on focus when nothing is unsaved. Real-time co-editing is a later unit. |
| B5 | Unit 04 browser boards | **Offer once** to save it to the project when the server board is empty; remove the browser copy either way. |
| B6 | Limits | **2 MiB body, 40 lessons, 60 steps each, 60 messages, 5,000 added elements, 12,000 characters a message.** Over a limit: refuse and say so (never drop lessons silently). |
| B7 | Board version history | **Out of scope** (diagram versions stay as they are); propose after unit 06. |
| B8 | When it is on | **Only where diagram persistence is on** (`--local --diagram-persistence`, or the isolated-test mode). Otherwise unit 04's browser board continues unchanged. |

## Amendment A1 (developer corrections, 2026-12-07)

The developer approved the architecture and the direction of this unit, with the corrections below. Where A1 differs from the design above, A1 wins.

### A1.1 Review of the existing engine contract (done before any network code)

Read from `libs/canvas-core/src/lib/session.ts` and `memory.ts` (2026-12-07):

| Topic | What the engine does today | Consequence for persistence |
|---|---|---|
| Store contract | `Store.getItem` may return a value or a Promise. `Session.save()` calls `void store.setItem(...)` and ignores the result. | A network store must never throw into the session. It owns its own state, errors and retries, and reports them to the page. |
| Save calls | `save()` runs after edits settle (400 ms), when a lesson starts and ends, on draw, replay, clear and forget. Some calls happen **while the tutor is still drawing** (`busy`). | Saving waits until the tutor is idle. A save is never sent from the middle of a lesson. |
| Two writes per save | The board (`<key>`) and the memory (`<key>.memory`) are separate `setItem` calls, in that order, with no shared transaction. | They are separate documents with separate owners: the board is shared, the memory is personal (A1.4). No cross-document ordering is needed. |
| Message truncation | `save()` keeps only the **last 60 messages**. Older ones are silently dropped on every save, as they already are in unit 04's browser board. | The server limit (60) equals the engine's, so the server never refuses for message count. Truncation is the engine's existing behaviour and is documented, not changed, in this unit. Chat is personal under A1.4. |
| Pictures and files | `image` becomes `pic: true`; `file` is removed before saving. | The server refuses `image` and `file` fields as a second line of defence. |
| Load | `load()` tolerates missing fields and rebuilds lessons through `build()` → `startBoard()` and the cleaners. | Client cleaning stays, but it is **not** the protection. The server validates first (A1.2). |

### A1.2 Versioned schema and nested limits, enforced on the server

- The stored document carries a **format version** (`format: 1`) in addition to the API `schemaVersion`. The server refuses unknown formats. A client that receives a format it does not know shows an error and never overwrites the board.
- The server validates the **whole tree**, not only the envelope. Every lesson, step, item and element is checked by type, by allowed keys and by size, using the limits below. Content is stored **exactly as sent** once it passes: nothing is stripped or rewritten.
- Limits sit at about twice the engine's own caps, so real boards always pass. Over a limit, the board is refused with a reason code. Nothing is dropped silently.

| Level | Limit (recommended) | Engine cap today |
|---|---|---|
| Request body | 2 MiB | — |
| Lessons per board | 40 | — |
| Steps per lesson | 24 | `MAX_STEPS` 12 |
| Items added per step | 8 | 4 (`add.slice(0, 4)`) |
| `previous` items per lesson | 80 | 40 (`cleanItems`) |
| Learner-added elements | 5,000 | — |
| Points per element | 2,000 | — |
| `over` / `removed` / `order` entries | 5,000 each, IDs ≤ 64 characters | — |
| Narration (`say`) | 2,000 characters | 900 |
| Any other string | 4,000 characters (message text 12,000) | — |
| Keys per object | 64 | — |
| Nesting depth | 32 | — |
| Numbers | finite only, \|n\| ≤ 10⁷ | — |
| Strings | no control characters except tab and newline; no `javascript:`, `vbscript:` or `data:` URL values | — |

### A1.3 What is preserved

- Lesson geometry (`row`, `y`, `shape`, `theme`), stable IDs (lesson `key`, element `id`), animation metadata (`anim`, `move`, `flow`) and `held` state are stored and returned **byte-for-byte**.
- A round-trip check proves that a board from the real engine loads into an equal scene.
- The board records its `format` so a later engine can migrate it, rather than guess.

### A1.4 Personal and shared content (supersedes B2)

- **Shared project content:** lessons, learner edits on the drawing, and a lesson index (key and title) so every member can open and replay any lesson.
- **Personal, never shared:** the tutor's memory of the learner, and the chat conversation (the learner's questions, the tutor's replies, notes).
- Where personal content is kept is an **open decision**: see P1 below.

### A1.5 Concurrency and idempotency

- Every save carries `expectedRevision`. The service compares and increments it in **one statement**, under the project lock. A stale revision always gets 409 with `currentRevision`.
- One operation ID is bound to its actor and exact payload for 24 hours:
  - the same ID with the same payload returns the original commit, with no new revision;
  - the same ID with a different payload or actor gets 409 `IDEMPOTENCY_KEY_REUSED`.
- After a network failure, the client resends the **same** request (same ID, same payload, same expected revision) before anything newer. A commit that already happened therefore replays instead of conflicting.
- **Keep mine** is an ordinary save against the revision the server just reported. If the board changed again meanwhile, it conflicts again. Nothing ever bypasses the revision check.

### A1.6 Browser boards from unit 04 (supersedes B5)

- The browser copy is removed only after one of these:
  - the server **confirms** the migration save (200, with the new revision);
  - the user **explicitly confirms Discard** in a second step ("Discard this browser's board? This cannot be undone.").
- After a failed, refused or unconfirmed migration, the browser copy is kept, and the offer returns the next time the project opens.

### A1.7 Failure handling

| Situation | Behaviour |
|---|---|
| Server unavailable on load | A "Unable to load the board" card with Retry. **No** fallback to a browser board, and no empty board that could later overwrite the server's. |
| Server unavailable on save | Changes stay in the page, marked "Not saved". The same request is retried with backoff (10 s, then 30 s, then 60 s). The leave guard and `beforeunload` stay active. |
| Overlapping saves | One save in flight at a time; the newest board is queued. Responses are applied in order. |
| Project switch or sign-out with unsaved or in-flight changes | The 13.05 "Leave without saving?" guard. On leaving, pending saves are cancelled and never sent to another project. |
| Permission revoked (403/404) | Saving stops, the editor re-checks access, and the board turns read-only or closes. Nothing is retried for the old role. |
| Session ended (401) | The editor's existing sign-out flow. Nothing is retried. |
| Refused board (413/422) | Autosave stops for that content, and the reason is shown. |

### A1.8 Deletion and orphans

- The lifecycle deletion and the reconciliation cleanup delete the board, its receipts and its personal rows (if P1 puts them on the server) in the same transaction as the diagram rows, under the same tombstone.
- After the tombstone, every board read and write answers 404. A first save, or a retried earlier save, never recreates the board.
- The reconciliation dry-run lists projects that have only a board (no diagram) as candidates.

### A1.9 Unchanged

- The V1 `/editor`, React Flow, the `Diagram*` tables, their routes, validator, grants, CHECKs and specs, and every behaviour accepted in Features 08–13.
- The diagram integration suites and the 13.07 runbook stay valid; the board grants are additive.

### A1.10 Production gate (tutor-service, recorded here and in unit 03)

The in-memory tutor rate limiter (T3) is approved **for local development only**. Before any production exposure, three things are mandatory:
- distributed rate limiting (Redis);
- concurrent-request limits;
- usage controls.

### Open decisions in A1

| ID | Question | Options | Recommendation |
|---|---|---|---|
| P1 | Where the personal chat lives (memory stays in the browser, as in unit 04) | (a) server, one private row per member and project, readable and writable only by that member, deleted with the project and when the member leaves it; (b) this browser only, per user and project, as in unit 04; (c) keep B2: chat shared with members | **(a)** It works across devices, is never shown to others, and keeps "no silent browser fallback" true for everything the user expects to keep. It adds a second table, and a member-removal cleanup that needs a Project Service event. |
| P2 | Nested limits | the A1.2 table as written, or other values | **As written** (about twice the engine caps) |
| P3 | Board format version | `format: 1` inside the document, written by the V2 adapter | **Yes** |

## Out of scope

- Board version history.
- Real-time co-editing and presence.
- Pictures in saved chats.
- Mobile (milestone B uses the same API later).
- Deployment and cloud databases.
- Any change to the diagram contract.

## Acceptance (STRICT; replaces the earlier table)

Every row needs runtime evidence. Code inspection alone is never PASS.

| ID | Requirement | Method | Status |
|---|---|---|---|
| U05-D1 | Server schema (A1.2): accepts real engine boards (several lesson styles, edits, animations) unchanged; refuses each nested limit, unknown keys and formats, unsafe URLs, control characters, depth and attachments, with a reason code and no echoed content | `diagram-service` unit specs, with boards produced by the real `canvas-core` Session | PASS — `board.spec.ts` (four real engine lessons in different styles, animations, edits; every limit and refusal) |
| U05-D2 | Round trip (A1.3): engine → save → load → engine gives an equal scene (geometry, IDs, animation metadata, held state); an unknown format is refused and never overwritten | Unit specs (service, and the client adapter with the real Session) | PASS — `board.spec.ts` (engine → JSONB key order → engine: equal scene and chat); `board-sync.spec.ts` (client load and no resend); unknown format: `editor-v2.spec.tsx` |
| U05-D3 | HTTP contract: GET empty and stored; PUT first save revision 1; stale revision 409 with `currentRevision`; identical replay returns the original commit; key reuse with a different payload or actor 409; 413; 422 reason only | Route specs | PASS — `board-routes.spec.ts` (22/22) |
| U05-D4 | Authorization: Owner and Editor read and write; Viewer reads, and gets 403 on write; outsider 404; no session 401; token for another Clerk instance 401; the diagram routes unchanged (full existing suite) | Route specs; full `diagram-service` suite | PASS — `board-routes.spec.ts` (roles, outsider, 401, other Clerk instance); full diagram-service suite with the test database on the final source 2026-12-08: 21 suites, 465/465, none skipped |
| U05-D5 | Database: migration applies cleanly on an empty test database; CHECKs refuse bad rows; the API role cannot DELETE boards or UPDATE receipts, `projectId` or `createdAt`; atomic compare-and-increment under concurrent saves (exactly one wins); receipts pruned; existing `Diagram*` tables untouched | Integration specs on the isolated test database (needs Docker and **migration approval**) | PASS — 2026-12-08, `archloom_diagrams_test`: migration and test grants; `board-store.integration.spec.ts` 8/8 (exactly one of three concurrent saves wins; replay, key reuse, lost-answer retry; receipts honoured at 23:59:30 and not at 24:00:01, expired ID starts a new save whose pruning removes the old row; 1,000-receipt cap evicts the oldest; CHECK and grant refusals); `version-history.integration` 30/30; rolled-back `SET ROLE` probes. Development `archloom_diagrams` 2026-12-08 (developer approval): backup `~/Desktop/archloom-drafts/backups/archloom_diagrams-pre-unit05-20261208-020753.dump` (pg_dump custom, 0600, data and ACLs listed), `prisma migrate deploy` (Node 22.23.2) applied `20261207120000_board_persistence`, `migrate status` up to date; `runtime-grants-dev.sql` committed; 11 constraints and 3 indexes present; existing rows preserved (0 diagrams, 4 tombstones before and after); roles unchanged (no admin attributes, no memberships) |
| U05-D6 | Deletion: a Kafka deletion and a reconciliation remove board, receipts and personal rows atomically; after the tombstone, read, first save and retried save all answer 404 and create nothing; the dry-run lists board-only projects | Integration specs | PASS — 2026-12-08: real `deletion-worker` (built `dist`, cleanup role only, `DIAGRAM_DATABASE_URL` unset) on disposable topic `archloom-test-v203-board-d6-1796675616` and group `archloom-diagram-deletion-test-v203-d6-1796675616`: synthetic project with board, two receipts, two member chats (3 boards, 4 receipts) → `DIAGRAM_DELETION_APPLIED outcome DELETED`, offset 1 committed; afterwards 0 boards, 0 receipts, 1 tombstone; board and chat load, first save and chat save all `DELETED`, nothing recreated. Spec level: store deletion test and reconciliation (dry-run lists a board-only project; cleanup role removes it atomically; save afterwards `DELETED`) pass in `board-store.integration.spec.ts`. The `reconciliation-dry-run` CLI against a live Project Service was not run. Note: the worker log counts only diagram receipts, not board rows |
| U05-D7 | Client saving: 1,500 ms trailing autosave; never while the tutor draws; one save in flight, newest queued; Viewer never saves; a retry after an unknown outcome resends the same operation; backoff; "Not saved" state; leave guard and `beforeunload` while unsafe; no request to the old project after a switch | `next-app` Jest with fake timers | PASS — `board-sync.spec.ts` (fake timers); leave guard `editor-v2.spec.tsx` Runtime: autosave after 1.5 s and single save in flight observed in U05-D13 (2026-12-08). |
| U05-D8 | Conflict: a 409 stops autosave; Load latest reloads; Keep mine saves against the reported revision, and conflicts again if it changed again | `next-app` Jest | PASS — `board-sync.spec.ts`, `editor-v2.spec.tsx` Runtime: Load latest / Keep mine in two real browsers, U05-D13 (2026-12-08). |
| U05-D9 | Failures: load unavailable shows Retry with no browser fallback; 403/404 stop saving and re-check access; 401 signs out; 413/422 stop for that content | `next-app` Jest | PASS — `board-sync.spec.ts`, `editor-v2.spec.tsx` |
| U05-D10 | Browser board (A1.6): offered once to a writer when the server board is empty; removed only after a confirmed save or a confirmed Discard; kept after a failed, refused or unknown save; Viewers never asked | `next-app` Jest | PASS — `editor-v2.spec.tsx`, `board-sync.spec.ts` |
| U05-D11 | Personal content (A1.4, P1): memory and chat are never in the shared document; another member never receives them | Unit, route and integration specs per P1 | PASS for personal-content isolation (unit, route and database parts, 2026-12-08). Member-removal cleanup **DEFERRED** (developer, 2026-12-08): `05b-member-removal-cleanup.spec.md` needs DB migrations, which this milestone forbids. Known limitation: after removal the member's private chat row stays stored until project deletion; reads and writes stop at once because every request needs membership (outsider 404, `board-routes.spec.ts`); if the same user is re-invited, the old chat becomes visible to them again |
| U05-D12 | Persistence off (B8): unit 04 behaviour is unchanged | `next-app` Jest | PASS — `editor-v2.spec.tsx` |
| U05-D13 | Two real browsers on the `--local --diagram-persistence --tutor` stack: an Editor saves; a Viewer sees it on focus; a second Editor gets the conflict; the project is deleted and the board is gone and cannot be recreated | Built-in browser with test identities (needs Docker, Clerk development keys, env files, and approval to apply the migration) | 2026-12-08, two isolated headless Chrome instances driven over CDP (12B.02A procedure), Owner and Editor/Viewer Clerk test identities, disposable project `V203 acceptance synthetic 090811`. Editor save: autosave after 1.5 s, "Saving…" then "Saved automatically", server revision 1→2. Viewer sees it on window focus without reload (1 → 2 rectangles). Viewer board PUT 403, no tools. Conflict: A at an old revision gets 409, UI shows "This board was changed elsewhere. Load latest / Keep mine"; Load latest adopts the server copy without sending; Keep mine (clean rerun, other browser idle) sends one PUT against the reported revision, 200, conflict cleared. Role downgrade Editor→Viewer while the page is open: next PUT 403, page switches to "View only." with tools removed. Deletion from the Owner sidebar dialog: `DELETE /api/projects/:id` 204; within 5 s the worker left boards 3→0, receipts 39→0, diagram 1→0, tombstone 1; board, chat and project GET 404 `PROJECT_NOT_FOUND`, board PUT 404 (no recreation); Viewer's open page shows "You don't have access to this workspace". No unprompted PUT stream reproduced (0 PUTs in 30 s idle per browser, after a draw, with the AI panel open and closed); the earlier revision climb is attributed to overlapping scripted drags. Screenshots in the session scratchpad (`ui-*.png`, `m-*.png`) | PASS |
| U05-D14 | Regression: lint, typecheck, test and build of every touched project; full `diagram-service` and `next-app` suites; V1 editor specs; launcher privilege preflight with the board tables | `nx run-many`; launcher | PASS — lint, typecheck, test and build PASS; `dev-archloom.test.cjs` 14/14; launcher privilege SQL PASS for both development roles; 2026-12-08 real `npm run dev:archloom -- --local --diagram-persistence --tutor` (Node 22.23.2, Compose project pinned to the existing `nx-learning` containers, dry run showed no recreation): full preflight passed including the board tables, deletion worker `DIAGRAM_DELETION_WORKER_READY`, `diagram-service persistence enabled (local-development)`, health 200 on 3003 and 3004, Project Service listening on 3001, lifecycle and outbox backlogs 0; launcher log has no URL, secret key or private key |

**Defect found 2026-12-08 (real Gemini run) and fixed:** a chat holding half an emoji (an unpaired UTF-16 surrogate, from `canvas-core` clipping text by code units) made PostgreSQL `jsonb` fail (`P2010`); the route answered 503 and the client retried forever ("Not saved"). Fixes: the four free-text clips in `canvas-core` (`answer.ts`, `anim.ts`, `reel.ts`, `board.ts`) never end on a high surrogate; `board.ts` validation refuses an unpaired surrogate as `INVALID_FIELD` (422, no retry), whole emoji accepted (`board.spec.ts`, `check-answer.spec.ts`). Re-run on the live stack: chat PUT 200.
