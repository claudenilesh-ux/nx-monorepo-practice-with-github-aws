# V2.03 Unit 06 — Web acceptance

- Parent: `overview.md` unit 06 row and feature Definition of Done; unit 04 W1 (mocks governing the screens, pixel
  sign-off in this unit) and W5 (export off); unit 05 (board persistence, approved with A1).
- Depends on: units 01-05 implemented; U03-D4 PASS (2026-12-08); U05-D11 member-removal cleanup DEFERRED (2026-12-08).
- Base: `feature/magic-canvas-integration` at `4c9901f` plus the uncommitted documentation and `key.spec.ts` of 2026-12-08.
- Status: **ACCEPTED** (developer, 2026-12-08; V7 signed off). Spec **APPROVED** (developer, 2026-12-08): Q1-Q5 as recommended. This unit is verification. It changes code only to fix a defect it
  finds, inside already approved scope, and records each fix. No commit, push, merge, migration or deployment.

## Objective

Accept V2.03 milestone A (web) with runtime evidence: every role works end to end in the V2 workspace at the three
target viewports, the screens match the governing mocks closely enough for developer sign-off, and V1 `/editor`
with Features 08-13 behaves as before.

## Scope boundary

- Regression here means **V1 is unchanged by V2.03**. It does not close Features 08-12's own open gates (touch pan,
  physical touch, cross-account checks; see the progress tracker). Those stay open and are not re-tested.
- Evidence already recorded is reused, not repeated, unless code it covers changed (table "Reused evidence").
- Mobile app (milestone B), export UI (UI-17), settings UI (W6), V2.03C work: out of scope.

## Environment and identities

- Stack: `npm run dev:archloom -- --local --diagram-persistence --tutor`, `ARCHLOOM_UI_V2_PREVIEW=enabled`,
  tutor-service with `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-3.5-flash-lite` (free tier, key never printed).
- Browser: two isolated headless Chrome instances driven over CDP (12B.02A procedure), Clerk test identities with
  email code only: Owner, Editor, Viewer, Outsider (Outsider authorised 2026-12-08).
- Fixture: Owner creates one synthetic project in the V2 UI (`V203 U06 synthetic <suffix>`), grants Editor and
  Viewer in the Share dialog, leaves Outsider ungranted. Existing `V203 P0 U03-D4 synthetic 112637` is deleted at
  the end (it also serves as the deletion check).
- Viewports: **1440×900** desktop, **768×1024** tablet (touch emulation), **390×844** phone (mobile emulation).
  Themes: light everywhere; dark at 1440 and 390. `prefers-reduced-motion: reduce` for the UI-18 row.
- Real AI calls: at most 6 (lessons + answers) for the whole run (Q4).

## Functional DoD

| ID | Requirement | Method |
|---|---|---|
| F1 | Owner creates a project from the V2 sidebar; lands on `/ui-v2/editor/<id>`; `/ui-v2/editor` without an ID shows the landing (project list or empty state with Create Project) | Browser |
| F2 | Owner asks the tutor; the lesson is drawn and animated; playback (play, pause, replay) works; board autosaves; reload shows the same board | Browser + board GET revision |
| F3 | Owner renames the project; the title updates in sidebar and header for Owner and, after focus, for Editor | Browser, two instances |
| F4 | Share dialog: Owner grants Editor and Viewer; Share is absent for Editor and Viewer | Browser |
| F5 | Editor asks the tutor and edits the board; autosave; Editor's chat stays private (Owner's chat empty) | Browser + chat GET per identity |
| F6 | Viewer: board visible, no drawing tools, replay works, chat shows "Viewers can't ask the tutor."; board PUT 403 | Browser + API |
| F7 | Outsider: "You don't have access to this workspace" on V2 and V1 routes | Reuse U03-D4 |
| F8 | No session 401; Viewer tutor 403; non-member 404 | Reuse U03-D4 |
| F9 | Editor downgraded to Viewer while open: next save 403, page turns "View only." without reload | Reuse U05-D13 |
| F10 | Two writers: 409 conflict, Load latest / Keep mine | Reuse U05-D13 |
| F11 | Owner deletes a project from the sidebar: board, chat, receipts and diagram gone; GET/PUT 404; an open Viewer page shows no access | Browser + DB counts (on `V203 P0 U03-D4 synthetic 112637`) |
| F12 | AI not connected / provider errors reach the learner as plain messages | Reuse U04-D5 (Jest) and A6 (live bad-key status) |
| F13 | Keyboard: every control reachable with a visible focus ring; Escape closes panels | Reuse U04-D8 at 1440; repeat at 390 only for the tutor panel open/close |

## Visual DoD

| ID | Requirement | Method |
|---|---|---|
| V1 | Every viewport × role (Owner, Editor, Viewer): no horizontal overflow, no control clipped or covered; every tool button passes a hit test (the element at its centre is the button) | Browser script + screenshots |
| V2 | Board notice ("Saved to this project…" and the Viewer notice) never overlaps a lesson title or a control | Browser hit test + screenshot (Q2) |
| V3 | Dark theme at 1440 and 390: board panel, tools, chat and dialogs on dark surfaces, text contrast as in the light theme | Screenshots |
| V4 | Tutor panel against **UI-12**: welcome, streaming, completed, follow-up, cancelled | Side-by-side screenshots, differences listed |
| V5 | Board playback against **UI-18**: playback, paused, reduced-motion | Side-by-side screenshots, differences listed |
| V6 | Drawing tools against **UI-06**: write-toolbar, write-toolbar-dark | Side-by-side screenshots, differences listed |
| V7 | Developer visual sign-off on V4-V6 (W1 "pixel sign-off happens in unit 06") | Developer |

Mock files: `docs/context/ui-design-v2/mocks/UI-12-V02-{welcome,streaming,completed,follow-up,cancelled}.png`,
`UI-18-V02-{playback,paused,reduced-motion}.png`, `UI-06-V02-write-toolbar{,-dark}.png`. Other UI-06/UI-12 mocks
(banana sequence, acknowledgement, unsupported question, delayed image, drawing limit, component library, text
selection, mobile tools, unsaved-drawings warning) describe states outside W1 and are not compared.

## V1 regression (Features 08-13)

| ID | Requirement | Method |
|---|---|---|
| R1 | `/editor` landing, project list, create and open a project (React Flow canvas), pan, zoom 25-200 %, reset (08) | Browser, Owner, 1440 |
| R2 | Component library: 12 entries, search, add by drag and by keyboard (09, 10) | Browser |
| R3 | Connect out to in; self-loop and duplicate rejected; delete node removes its edges (11) | Browser |
| R4 | Share dialog and roles in V1: Viewer read-only, no Save (12) | Browser, Owner + Viewer |
| R5 | Diagram persistence: autosave 1500 ms, reload keeps the graph, version create and restore (13) | Browser + diagram GET |
| R6 | V2 never requests `/diagram`; V1 never requests `/board` | Network log |
| R7 | Automated: `nx run-many -t lint,typecheck,test` on next-app, canvas-core, canvas-react, canvas-web, tutor-api, tutor-service, design-tokens, diagram-service, express-api; `nx build next-app` and `tutor-service` | CLI (DB suites reused unless their code changed) |

## Reused evidence (not repeated)

U03-D4 (2026-12-08, non-member 404, no session 401, Viewer 403); U03-D7 real Gemini lesson; A6 bad-key status;
U04-D5 errors (Jest); U04-D8 1440/1000/390, dark at 1440, keyboard at 1440; U05-D13 two-browser save, focus refresh,
conflict, role downgrade, deletion; U05-D4/D5/D6 authorization, database and deletion worker; diagram-service DB
suite 465/465.

## Exit criteria

All F, V1-V6, R rows PASS or reused PASS; V7 signed off; defects found are fixed and re-verified, or recorded as
non-blocking with developer agreement; tracker and overview DoD updated. Then V2.03 milestone A is ready for
developer acceptance (P0 of V2.03C).

## Decisions (please approve or change)

| ID | Question | Recommendation |
|---|---|---|
| Q1 | Overview G3 and G4 are still listed as open | Record both as decided by unit 04: G3 = W1 (UI-12, UI-18, UI-06 govern; sign-off here), G4 = W5 (export off until UI-17 approval) |
| Q2 | Board notice overlapping a lesson title (seen 2026-12-08) | In scope as a V2 defect: CSS-only fix in `ui-v2/workspace.css` if V2 confirms it |
| Q3 | Where evidence goes | Selected screenshots and the run log in `feature-specs/v2.03-magic-canvas/06-evidence/` (local; committed only with the unit's commit approval). Scratchpad copies are not durable |
| Q4 | Real AI budget | At most 6 Gemini calls; everything else uses recorded lessons on the board |
| Q5 | 768×1024 | Tablet emulation with touch (Chrome device metrics, `mobile: true`); U04-D8 used 1000×800, which does not count for this row |

## Results (run 2026-12-08)

Fixture `V203 U06 synthetic 134422` (renamed `… renamed`, id `8ec39553…`), Owner/Editor/Viewer/Outsider Clerk test
identities, two headless Chrome instances. Real Gemini calls: 4 of 6. Evidence: `06-evidence/` (JPEG, q80).

| ID | Status | Evidence |
|---|---|---|
| F1 | PASS | Created from the V2 sidebar, landed on `/ui-v2/editor/<id>`; landing without ID lists projects (`u06-F1-created-1440`) |
| F2 | PASS | Owner lesson (Gemini) drawn and animated; pause/resume and replay work; board rev 2 saved; reload shows "Load Balancer" (`u06-F2-paused`, `u06-F2-reload`). Replay does not write the board (revision unchanged): playback is view state |
| F3 | PASS | Rename in the sidebar; Owner header and sidebar update; Editor sees it on focus (`u06-F3-renamed-editor`) |
| F4 | PASS | Grants 201 for Editor (EDITOR) and Viewer (VIEWER) in the Share dialog; Share absent for both (`u06-F4-shared`) |
| F5 | PASS | Editor answer 200 and lesson drawn; rectangle edit autosaved (board rev 4); chat GET per identity: Owner holds only its lesson, Editor only its own, Viewer empty (`u06-F5-editor-drawn`) |
| F6 | PASS | Viewer: "View only.", no tools, replay works, "Viewers can't ask the tutor."; board PUT with a valid body 403 `FORBIDDEN` (`u06-F6-viewer`) |
| F7, F8 | PASS (reused) | U03-D4 2026-12-08 |
| F9, F10 | PASS (reused) | U05-D13 |
| F11 | PASS | Viewer granted and board, chat and diagram seeded on `V203 P0 U03-D4 synthetic 112637` (DB: boards 2, receipts 4, diagrams 1). Owner deleted it from the V2 sidebar: DB 0/0/0, deletion tombstone processed; board GET 404 (Owner, Viewer), valid board PUT 404, diagram GET 404, project GET 404 (`PROJECT_NOT_FOUND`); the open Viewer page turned "You don't have access to this workspace" on focus (`u06-F11-confirm`, `u06-F11-viewer-after`) |
| F12 | PASS (reused) | U04-D5, A6 |
| F13 | PASS | 390×844: Tab reaches AI with a 2 px focus ring; Enter opens the tutor and focuses "Close AI tutor"; Escape closes it and returns focus to AI (`u06-F13-390-open`) |
| V1 | PASS | 1440/768/390 × Owner/Editor/Viewer: no horizontal overflow, no covered control. Re-run with the Pen tool selected found the properties card over Hide tools, Keep tool, Hand, Select and Rectangle at every size (lib places it for a dock at 12 px; V2 moves the dock to `--edit-top`). Fixed in `workspace.css` (card 52 px under the moved dock); 1440 and 768 clear; at 390 the tool strip scrolls sideways by design (`u06-V6-pen-1440`, `u06-V6-pen-390`) |
| V2 | PASS | Notice moved bottom right above the zoom bar (`workspace.css`); hit test clear of zoom bar, dock, title and props at 1440/768/390 (`u06-V-fix-*`) |
| V3 | PASS | Dark at 1440 and 390 (`u06-V-dark-owner-*`) |
| V4 | Compared | `cmp-UI-12-*` (mock left, build right). Differences: the mocks are the local-fixture prototype shell (left board list, Studio, "LOCAL MOCK"); the build uses the V2 workspace shell. Welcome: hint text instead of "Hello, there." and two lesson buttons. Streaming: progress checklist ("Reading your question…") instead of streamed text plus lesson outline. Completed/follow-up: rich answer cards, quick check and "Play lesson" instead of the lesson outline and "Review step"/"Kafka lesson" chips; no speed select. Cancelled: "Stopped." instead of "Lesson cancelled. Your drawings and existing visual are preserved." |
| V5 | Compared | `cmp-UI-18-*`. Playback/paused: compact Paused/Play/Stop control at the top left instead of the bottom transport bar (Replay, previous/next, speed, CC, Mute, scrubber, scene count). Reduced motion: states shown at once (fixed this run, 1 distinct frame in 3 s vs 10); no "Reduced motion: static lesson states only." message. The F2 playing capture predates the notice fix |
| V6 | Compared | `cmp-UI-06-*`. Tools are a top dock with key hints instead of a bottom bar; properties card has Stroke, Stroke width (3), Opacity and no Fill or text size; no undo/redo or image in the dock (undo/redo sit in the zoom bar) |
| V7 | PASS | Developer accepted V4-V6 as-is 2026-12-08: the listed differences are not defects for milestone A |
| R1 | PASS | V1 project opens on React Flow; zoom 100 → 200 % (Zoom in disabled) → 25 % (Zoom out disabled); Reset 100 %; pan 150/80 px then Reset (`u06-R1-v1-open`) |
| R2 | PASS | Library 12 entries; search "lam" → Lambda; added by keyboard and by drag (`u06-R2-added`) |
| R3 | PASS | API Gateway → Lambda creates one edge; duplicate and self-loop rejected (Connect disabled, message shown); deleting Lambda removes its edge (`u06-R3-delete`) |
| R4 | PASS | V1 Share lists Owner, Editor, Viewer with roles; Viewer: no Save, Share, Connect or Components, drag does not move a node, revision unchanged (`u06-R4-share-v1`, `u06-R4-viewer-v1`) |
| R5 | PASS | Edits autosave ("Saved automatically"; PUT 2.9 s after a connect: 1500 ms trailing debounce restarted by follow-up graph reports); reload keeps the graph; version V1 created at revision 5; restore → server revision 9 with 3 nodes, "Version restored", canvas updated within 2 s (`u06-R5-created`) |
| R6 | PASS | Resource log per role (Owner, Editor, Viewer): V1 requests only `/diagram`; V2 only `/board` and `/board/chat` |
| R7 | PASS | `nx run-many -t lint,typecheck,test`: next-app 366/366 (after the `matchMedia` guard; first run 2 failed: jsdom has no `matchMedia`), canvas-core 7/7, canvas-web 1/1, tutor-api 5/5, tutor-service 33/33, design-tokens 8/8, express-api 214 passed/46 DB-skipped, diagram-service 402 passed/63 DB-skipped (DB suite 465/465 reused); lint 0 errors (warnings only); typecheck clean. `nx build next-app tutor-service` exit 0 |

Fixes made in this unit (approved scope, recorded): `apps/next-app/src/app/ui-v2/workspace.css` (board notice position, AI
panel overflow, pen properties card under the moved dock); `libs/canvas-web/src/lib/Whiteboard.tsx` (UI-18 reduced
motion; `globalThis.matchMedia?.` so jsdom tests run).

Harness note: the first CDP mouse click after a page load is sometimes dropped; scripts retry it. Not an app defect.
