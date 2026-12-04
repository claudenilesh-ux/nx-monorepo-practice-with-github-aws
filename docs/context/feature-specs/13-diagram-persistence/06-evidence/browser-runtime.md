# 13.06 browser runtime evidence (isolated, 2026-12-04)

Agent-run. Browser `chrome-devtools-viva` (approved `--isolated` fallback; `archloom-browser` not exposed to the session), separate isolated contexts per identity. Stack: Project Service build on 3911 (`archloom_test`, isolated test profile, lifecycle capture on), Diagram Service build on 3913 (`archloom_diagrams_test`, isolated persistence, ephemeral `isolated-test-` signing key generated for this run), production Next build with the isolated flags. Clerk development keys (`pk_test_`/`sk_test_` prefixes checked only). Identities: `archloom-owner+clerk_test@example.com` (Owner) and `archloom-viewer+clerk_test@example.com` (Viewer), signed in with the documented test code. Fixture: synthetic project `QA History 10587` created through the Project API; diagram and two checkpoints through the Diagram API. The Viewer grant was inserted as a synthetic row in `archloom_test` because the grant API needs Redis, which the isolated test profile disables by design. The project was deleted at the end (UI deletion run).

| Check | Identity / viewport | Observed | Result |
|---|---|---|---|
| History control between Save and Share, neutral; AI stays cyan | Owner 1440×900 | `desktop-1440-history.png` | PASS |
| List: heading, count "2 of 50 versions", newest first, Create version, Restore | Owner 1440×900 | snapshot + screenshot | PASS |
| Preview "Viewing version V1 · Read-only", V1 graph (S3 absent), Components/Connect hidden, zoom kept, live draft untouched | Owner 1440×900 | `desktop-1440-preview.png` | PASS |
| Restore confirmation wording | Owner 1440×900 | `desktop-1440-restore-dialog.png` | PASS |
| Restore → "Version restored", preview closed, live graph = V1, history still 2 | Owner 1440×900 | DOM check | PASS |
| Create dialog names revision 3 and count; name required; → V3 "After restore of V1", revision 3, "3 of 50" | Owner 1440×900 | `desktop-1440-create-dialog.png` + DOM | PASS |
| Tablet overlay; project sidebar closes; canvas narrows so zoom stays reachable | Owner 768×1024 | `tablet-768-history.png`, `tablet-768-preview.png`; elementFromPoint on Zoom in | PASS (after fix, below) |
| Mobile bottom drawer; icon-only History with accessible name; zoom reachable | Owner 390×844 | `mobile-390-history.png`, `mobile-390-preview.png` | PASS |
| Viewer: History and preview, no Create/Restore, explanatory note | Viewer 1440×900 | `desktop-1440-viewer.png` | PASS |
| Viewer API: list 200; create 403 `FORBIDDEN`; restore 403 `FORBIDDEN`; unknown version 404 `VERSION_NOT_FOUND` | Viewer | in-page fetch with own session | PASS |
| After Owner deletion: Viewer list 404 `PROJECT_NOT_FOUND`; reload shows UI-09 denial | Viewer | DOM | PASS |

Defects found and fixed during the run: (1) at 768×1024 the History panel covered the zoom bar and the project sidebar stayed open when History was already open before the resize; the canvas now narrows beside the panel (and sits above the mobile drawer) and the sidebar closes as it does for AI. (2) Truncated version names now carry the full name as a tooltip.

## Addendum — correction round 1 run (2026-12-04, Codex review of `5c1c229`)

Same isolated stack, rebuilt with the round 1 corrections (Diagram Service and production Next build). New synthetic project `QA History States` created in the UI by the Owner. Additional identity `archloom-editor+clerk_test@example.com`: first used as a genuine Outsider (no grant), then given a synthetic EDITOR row in `archloom_test` (grant API needs Redis). Lost responses were simulated in the page only (the request reached the server and committed; the browser discarded the answer); the load-error case used a real Diagram Service outage.

| Check | Identity / viewport | Observed | Result |
|---|---|---|---|
| Never-saved diagram: Loading versions…, then "0 of 50 versions", "No saved versions", Create disabled with "Save your changes before creating a version." | Owner 1440×900 | `desktop-1440-empty.png` | PASS |
| Keyboard: Enter on Create version opens the dialog with focus on Close; Shift+Tab wraps to Cancel; Escape closes and focus returns to Create version | Owner 1440×900 | DOM `activeElement` | PASS (after fix; before: focus fell to body) |
| Outsider: diagram, list, version (random and real V1 ID), create, restore all 404 `PROJECT_NOT_FOUND`, no project content in any body; editor route shows UI-09 "You don't have access to this workspace." | Outsider | in-page fetch with own session; DOM | PASS |
| Editor: History visible, Share absent; adds S3, saves revision 2, creates V2 "Editor added S3"; restores V1 → server revision 3, EC2 only, UI matches | Editor 1440×900 | DOM + server GET | PASS |
| Editor DELETE project → 404 `PROJECT_NOT_FOUND`; project row intact, 0 lifecycle outbox rows | Editor | fetch + `archloom_test` query | PASS |
| Create from stale revision 1 (server at 3) → 409; "Diagram changed on server" card, history actions disabled, no version added; Reload latest → revision 3 | Owner 1440×900 | `desktop-1440-create-conflict.png` | PASS |
| Create with lost response → "Version creation outcome unknown", Retry create version / Check history, graph editing hidden; exact retry → V3 once ("3 of 50", one DB row) | Owner 1440×900 | `desktop-1440-create-unknown.png`; DB | PASS |
| Restore with lost response → "Restore outcome unknown"; Reload latest with the GET failing keeps the card, Retry restore and blocked editing; Reload latest succeeding → card cleared, server revision 5, UI = server | Owner 1440×900 | `desktop-1440-restore-unknown-reload-failed.png`; server GET | PASS (after fix; the pre-fix build reproduced the Codex finding: card gone and editing re-enabled after the failed reload) |
| Diagram Service stopped: History shows "Unable to load versions." with Retry; service restarted, Retry lists V3–V1 | Owner 1440×900 | `desktop-1440-load-error.png` | PASS |
| 47 API creations → 47×201, 48th 409 `VERSION_LIMIT_REACHED`; panel "50 of 50 versions", "Version limit reached…", Create disabled; DB 50 rows, numbers 1–50 unique | Owner 1440×900, 768×1024, 390×844 | `desktop-1440-limit.png`, `tablet-768-limit.png`, `mobile-390-limit.png`; no horizontal overflow, Zoom in reachable at 768 and 390 | PASS |

| Round 2: restore acknowledged, result GET fails → "Version restored … could not be loaded. Reload to continue editing."; Components and Connect hidden (read-only); Reload latest → V2 graph (EC2, S3), editing back | Owner 1440×900 | `desktop-1440-restored-reload-failed.png` | PASS |
| Round 2: Owner deletes `QA History States` in the UI with the rebuilt publisher and the deletion worker running against the real broker → outbox PUBLISHED attempt 1, claim and lease cleared; worker `DELETED` 1 diagram, 50 versions, 6 receipts; project and collaborator rows gone; tombstone 1 | Owner | worker/publisher logs; `archloom_test` and `archloom_diagrams_test` queries | PASS (fixture cleaned up) |

Pixel comparison with new mock artwork remains deferred to V2 by the approved exception. Developer visual acceptance (V8) remains pending.

## Addendum — correction round 3 run (2026-12-04, final review of `530850d`)

Same isolated configuration (`chrome-devtools-viva` `--isolated`, Project Service 3911 on `archloom_test`, Diagram Service 3913 on `archloom_diagrams_test` with a new ephemeral `isolated-test-` key, production Next build with the isolated flags; Clerk `pk_test_`/`sk_test_` prefixes checked, DB hosts 127.0.0.1). Identity: Owner `archloom-owner+clerk_test@example.com`. Fixtures: synthetic projects `QA R3 A …` (EC2, V1) and `QA R3 B …` (EC2, S3, V1) created through the Project and Diagram APIs, deleted by the Owner at the end (DELETE 204, then 404); the lifecycle publisher and deletion worker were not running, so the two deletion events remain in the isolated outbox until they next run. A page-only fetch wrapper held A's version-list answer 4 s regardless of abort and counted list requests.

| Check | Identity / viewport | Observed | Result |
|---|---|---|---|
| A→B with History open, A's list sent and held: B gets exactly one list request and shows "B checkpoint"; A's late answer lands at ~4 s and changes nothing | Owner 1440×900 | requests `A,B`; samples B ready from 2 s to 7 s | PASS |
| A→B→A, A1 held, A2 also held: one request per visit (`A,B,A`); A2 stays "Loading versions" until its own answer, then "A checkpoint" | Owner 1440×900 | samples `L` to 3.5 s, then `A` | PASS |
| Same A→B→A on a pre-fix build (`530850d` hook): identical result | Owner 1440×900 | requests `A,B,A` | Defect not reachable through the shipped client (see report, round 3) |
| Preview V1 "Viewing version V1 · Read-only" → Back to current → live graph; A left in preview → B opens live, 2 nodes, no preview | Owner 1440×900 | DOM | PASS |
| Tablet: History, Close history, Create version, V1 row, Restore and the zoom bar visible and unobstructed, no horizontal overflow | Owner 768 wide | `tablet-768-round3-history.png`; elementFromPoint | PASS |
| Mobile: History (icon-only, accessible name "History") reopens the bottom drawer; Close, Create version, V1 row, Restore and Zoom in reachable, no horizontal overflow | Owner 390×844 (device emulation) | `mobile-390-round3-history.png`; elementFromPoint | PASS |
