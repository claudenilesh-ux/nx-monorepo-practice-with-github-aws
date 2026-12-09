# C1 STRICT independent review 1 — revision `0ef5b02` — verdict FAIL

Reviewer: independent read-only agent, 2026-12-09, `git diff 0ef5b02~1 0ef5b02` against `c1-chat-studio.spec.md` and the
tracker Q1–Q7 decisions. Not closed until a corrected revision passes a new independent review.

| ID | Class | Finding | Resolution |
|---|---|---|---|
| B1 | Blocking | `apps/diagram-service/src/board.spec.ts` built diagrams through `Session.ask`, which no longer draws (8/8 failing; suite was not in the earlier run) | Fixed: `createStory({ brief })`; 8/8 |
| N1 | Non-blocking | No automated component test for the creator-mode restrictions (`Whiteboard.tsx` guards) | Developer decision 2026-12-09: no new test dependency or broad Jest change; covered by authenticated browser checks |
| N2 | Non-blocking | No Length control; New story not in the workspace header (spec §4.2) | Developer decision: implement Short (~4 scenes) / Standard (~6 scenes) and a header New story button |
| N3 | Non-blocking | Documents and long pasted text go to `/answer` (Q2 wording) | Developer decision: current answer-only behaviour approved |
| N4 | Non-blocking | Retry/Edit on a story request message asked the chat | Fixed: hidden on `STORY_LABEL` messages |
| N5 | Non-blocking | `fetch-bridge.ts` adds a reaction to the pending deadline promise per streamed chunk; no usage line on handler rejection | Usage line fixed; listener release fixed in the spec-fix commit with a regression test (developer decision) |
| N6 | Non-blocking | 504 mapping untested | Fixed: `client.spec.ts` |
| N7 | Non-blocking | `r.style in STYLES` accepts prototype keys | Fixed: `Object.hasOwn` |
| F1–F4 | Future | Unsalted ID hash in usage lines; icon painting adds history entries; unreachable recompile branch; authoring flag is UI-only (spec §3.3) | Recorded, not in C1 scope |

Checked and found sound: privacy split, one undo + one save per story, creator-mode bypass paths (keyboard, drag,
resize, double-click, panels, drop, add/connect), Viewer controls, authoring flag server-only, deadlines and usage,
R16 gating, flag-off routing.

After corrections (working tree on `e6ab488`): typecheck + lint PASS (6 projects); canvas-core 70/70, canvas-web 3/3,
tutor-api 6/6, tutor-service 40/40, diagram-service 484 passed + 83 skipped (DB-gated, not counted), next-app 481/481;
production build PASS; gitleaks no leaks.
