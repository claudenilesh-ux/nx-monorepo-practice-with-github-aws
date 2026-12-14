# C1 signed-in browser acceptance (2026-12-10)

Revision under test: `4bf3088` (code = `5cb0ecd`) on `feature/magic-canvas-integration`, not pushed.
Stack: isolated Compose `archloom-c1acc` (Postgres 127.0.0.1:55440, own volumes), express-api :3101, diagram-service :3103 (`DIAGRAM_PERSISTENCE=isolated-test`), tutor-service :3004 (no provider keys; Rehearse canned replies only), next-app :3000 (`next dev`, `ARCHLOOM_UI_V2_PREVIEW=enabled`, `ARCHLOOM_CANVAS_DOCUMENT=1`).
Identities: Clerk development instance, test accounts Owner / Editor / Viewer (`+clerk_test@example.com`, code `424242`), each in its own isolated browser context (`archloom-browser` MCP). Fixture: synthetic project `7d22fb6d-…` "C1acc synthetic story k7". No paid AI call, no shared database, no migration, no new dependency.

## Functional DoD

| ID | Identity / role | Method | Result | Status |
|---|---|---|---|---|
| F1 | Owner | network log | chat question sent only `POST …/tutor/answer` (200); no `/lesson`, no `PUT /canvas`; canvas revision unchanged | PASS |
| F2 | Owner | DOM + screenshot `f01-f02-…` | flow, sim, bars and table parts render; "Create visual story" on the answer | PASS |
| F3 | Owner | request body (Rehearse) | `/lesson` body keys `purpose, question, source, length, rehearse`; `source` equals the preview; no `history`/`prefs`/`notes`/`design`/`board` | PASS |
| F4 | Owner | tutor-service tests + live forced POST | tests `routes.spec.ts` F4, `check-lesson.spec.ts` (`PURPOSE_REQUIRED`, `PRIVATE_FIELD` for every private field); live: `history` → 400 `PRIVATE_FIELD`, `prefs` → 400 `PRIVATE_FIELD`, no purpose → 400 `PURPOSE_REQUIRED` | PASS |
| F5 | Owner | network + DB | story landed as one `PUT /canvas` (revision 0→1), one undo entry; reload made no tutor call (`f05-…`) | PASS |
| F6 | Owner | network + DB | provider failure ("AI is not connected"): no `PUT`, revision 4 unchanged; Stop: `AbortError`, no `PUT`, revision unchanged | PASS |
| F7 | Viewer, Editor→Viewer | UI + forced requests + DB log | Viewer: no ask/create controls; forced `/lesson`, `/answer`, `PUT /canvas` → 403. Downgrade mid-generation (Slow 3G): focus revalidation returned VIEWER, generation stopped, **no `PUT /canvas`**, view-only notice (`f07-downgrade-mid-generation-stopped.jpeg`); where the client had not yet revalidated, the server refused the `PUT` (403) and the draft was kept | PASS |
| F8 | Owner, signed out | browser | flag on: `/` → `/ui-v2/editor` (R17 landing valid, `f08-root-…`); `/editor/<id>` still reachable for recovery (Save disabled); signed out: `/` and `/ui-v2/editor/<id>` → `/sign-in`. Flag off (R18): `/` → `/editor`, `/ui-v2/*` 404, canvas row md5/revision/save-operations unchanged (`r18-…`) | PASS |
| F9 | Owner | browser + network | creator toolset = Hand, Select, zoom, follow, Undo, Redo (no drawing tools). Generated text restyled (stroke, font family, size, opacity), card background (fill), connector stroke width; each autosaved (`PUT` rev 6→12, "Saved automatically"); Undo restored every step (`PUT` rev 12→14, `f09-undo-restored.jpeg`) | PASS |
| F10 | Owner | browser | `ARCHLOOM_AUTHORING_TOOLS=enabled`: Component, Rectangle, Diamond, Ellipse, Arrow, Line, Pen, Text, Table, Sticky note, Eraser restored (`f10-…`) | PASS |
| F11 | all | browser + source | panel "AI Chat" / "Ask anything. Create a visual story when you are ready."; view-only "View only: you can watch and play stories."; dialog "Create visual story" | PASS |
| F12 | — | tutor-service tests | `routes.spec.ts` F12 ×3 (stalled provider → 504 `PROVIDER_TIMEOUT` within the bound, stream stall ends on `PROVIDER_TIMEOUT`, one usage line per call without text or keys) | PASS |
| F13 | — | local CI-equivalent (`--skip-nx-cache`) | lint 0 errors (4 projects, warnings only), typecheck PASS (canvas-web, canvas-core, tutor-service; next-app `tsc --noEmit` exit 0); tests next-app 483/483, canvas-core 70/70, canvas-web 3/3, tutor-service 45/45; build next-app + tutor-service PASS; gitleaks v8.30.0 no leaks (32 unpushed commits + this folder) | PASS |
| R16 | Owner | DB fixture + browser | stored document replaced by a valid-JSON invalid canvas: `GET /canvas` 503, "Unable to load the canvas" + Retry, no `PUT`, row md5 unchanged; row restored from backup (md5 matches original), Retry loads (`r16-…`) | PASS |

Other required checks:

| Check | Result | Status |
|---|---|---|
| Private chat | Share: "Members see the canvas; your chat stays private."; private chat is per-user (`board/chat`, READ scope) | PASS |
| Escape, light-DOM dialog | first Escape closes only Create visual story, second closes the panel | PASS |
| Escape, Shadow DOM dialog (Share `uic-modal`) | Escape closes only Share | PASS |
| Body-focus Escape (R3-N1) | clicking non-focusable content focuses the `<dialog>` (light and shadow), not `<body>`; Escape closes only the dialog. Not reproducible in normal use: recorded limitation, no change | PASS (limitation kept) |
| Pending New story | New story → Escape → Escape → AI reopened: no stale dialog | PASS |
| Role change during generation, server | stale-revision `PUT` probe every ~80 ms while the Owner downgraded: 17 authorized (409, no write), every request whose access check ran after the downgrade `UPDATE` (05:11:09.362) refused 403 | PASS |

## Visual DoD (approved by the developer 2026-12-13)

`visual/{1440,768,390}-{light,dark}-{panel,dialog}.png`, real app, Owner. Measured: no horizontal overflow at any size; panel 380×880 (1440), 350×1004 (768), 374×766 (390); dialog 520×482 centred (1440, 768), 356×511 (390), fits the viewport, no inner scroll; focus starts in Brief; tab order Brief → Style → Aspect → Length → Add a picture → Cancel (Create story disabled until a brief exists).

## Findings

- **Earlier `PUT /canvas` 200 after a downgrade (04:58):** not a defect. The diagram service checks access live on each request (no cache); a write is allowed only if its check ran before the role change committed. The DB statement log shows the check→commit window at 70–150 ms; the 04:58 write committed ~0.5 s after the downgrade timestamp, with its check before it. Closing that window needs a role version or fencing token across services (architecture change). Future improvement, not C1.
- **Stack gap:** Redis is not configured in this isolated stack, so the share-grant recipient lookup fails closed (503 `RATE_LIMIT_UNAVAILABLE`). Initial collaborator rows were inserted as the isolated project role; role changes went through the real UI/API.
- **Method note:** the MCP browser has no coordinate click, so one canvas selection per object was made through the canvas element's own React pointer handler; all Properties edits, Undo, Escape and dialog actions used real clicks and keys.
- Rehearse canned content contains the word "Lesson" in an answer heading (fixture text, not primary UI copy).
