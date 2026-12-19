# R3.11 S4 runtime acceptance (2026-12-19)

Isolated instance only: Express :3141, Diagram Service :3143, Next :3240, Metro :8091, all own processes.
Databases: two fresh disposable restores (Docker label `archloom.purpose=v203d-r311-disposable`, loopback only):
`archloom-r311-legacy` (R07 c2a2 project dump + pre-U6 E9 diagrams dump, genuine `LEGACY` authority) and
`archloom-r311-e1` (current E1). Synthetic fixtures (OD-5) only in `archloom-r311-legacy`: board-only `a3110000-…-b0`,
FROZEN `a3110000-…-f0` (reason `SYNTHETIC_FIXTURE`), versions `…-a1` / `…-a2` on `d61f3521…`.
Normal stack, original databases and backups untouched. Backup checksums re-verified after the run:
`u6-cutover-20261209` 4/4, `c2a-rollout-20261214` 6/6, `20261204-pre-1307-activation` 2/2, `c2a2-20261214` 5/5 OK.
Identities: Clerk development Owner, Editor, Viewer, Outsider (email code `424242`), isolated browser contexts.

## Results

| ID | Result | Evidence |
|---|---|---|
| E1a diagram-only | PASS web + iOS. `d61f3521` (3 nodes, 2 edges) renders all nodes and connections | `web-1440-d61-diagram-only.png`, `ios-frozen-dark.png` (same snapshot) |
| E1b board-only | PARTIAL. `a3110000-…-b0` opens read only with the board scene "CDN Caching"; converted counts not compared on screen | `web-1440-board-only.png` |
| E1c combined | PASS web + iOS. `8ec39553` (Diagram + project Board): 3 nodes at snapshot + offset `[0, 732.5]`, 1 edge source/target, 58 elements, 1 frame, 1 lesson; iOS loads the same 58 elements | `e1a-8ec.json`, `web-1440-legacy-history.png`, `ios-legacy-8ec-light.png` |
| E2 History | PASS web + iOS (Owner, Editor on web): original number, name, date, source revision; Preview; Close preview / Back to current returns; no Create or Restore | `web-1440-legacy-preview-v1.png`, `web-1440-editor-legacy-history.png`, `ios-legacy-8ec-preview-v1.png` |
| E2b switching | PASS web: V1 (1 node) → V2 (3 nodes, 2 edges) → current. iOS NOT RUN (only fixture with ≥ 2 versions is `d61f3521`) | `web-1440-d61-preview-v1.png`, `web-1440-d61-preview-v2.png` |
| E2c phone-web | NOT RUN | — |
| E3a no writes | PASS. Every app request on the legacy path is GET (`/canvas`, `/diagram`, `/diagram/versions[/id]`, `/board`, `/board/chat`, project reads); POST only to Clerk. Fingerprints and project-scope legacy hash of both restores identical before and after all web and iOS sessions, including the E1 CANVAS open | `fp-before-ui.tsv`, `fp-after-ui.tsv`, `fp-close.tsv` (taken after the last iOS attempt: identical to the fixture baseline) |
| E3b local keys | PASS web: seeded A drafts, A memory, B draft and memory, unrelated key; after legacy open, History, preview, close and focus recheck every key byte-identical, no key added (only Clerk's own `__clerk_environment` cache changed). Regression: opening CANVAS `21b7815b` on E1 removed B's keys, kept A's and the unrelated key. Sign-out regression and iOS AsyncStorage NOT RUN | this file |
| E4 iOS | PARTIAL. Owner PASS on combined (`8ec39553`), FROZEN diagram-only, light and dark. Editor/Viewer/Outsider BLOCKED: the shared simulator stalled at Clerk sign-in, crashed and shut down; after a reboot and app relaunch, typed input no longer reached the app (empty accessibility tree). Role enforcement is server side and PASS on web (E6). Sidebar lesson focus fix (`fb29659`) typechecked and linted; device run NOT RUN | `ios-*.png` |
| E5 classes and entry paths | PARTIAL. LEGACY combined, diagram-only, board-only and FROZEN show the right notice on web; FROZEN on iOS; `/canvas` not mounted → unavailable state ("Unable to load the canvas.", View only, no writer); C2a/C2b runtime NOT RUN (no fixture in the restores; covered by unit tests) | `web-1440-frozen.png`, `web-1440-ep3-canvas-routes-off.png` |
| E6 roles (web) | PASS on C3: Owner view only + Share; Editor view only, no Share, New story off, view tools only; Viewer view only, no Share, no New story; Outsider "You don't have access to this workspace.", project read 404, no Diagram Service request. iOS: Owner only | `web-1440-viewer-d61.png`, `web-1440-editor-legacy-history.png` |
| E7 failures | Unit PASS (canvas-sync 33/33, next-app specs). Runtime: `/canvas` routes missing → unavailable state. Diagram Service stopped and request blocking NOT RUN | — |
| E8 scope | PASS. No R4 file, no `@xyflow` on the new path, no dependency change since `cab022d`; History props have no casts (one `as unknown as typeof fetch` stub for the absent tutor in `legacy-view.ts`) | command output in the report |
| E9 rechecks | PARTIAL. Missing `/canvas` (C1) PASS; focus recheck with unchanged rows keeps the view (E3b run). Recheck after a V1 save or version creation, overlapping rechecks, access revoked, project switch NOT RUN | — |
| E10 Hermes | PASS on the actual iOS app: `hermes-check` 9/9 PASS (engine Hermes, `migrateProject`, format-2, streaming + cancel); Metro log `[legacy] content 58 elements, 1 versions on Hermes`. Board-only on iOS and open timing NOT RUN | Metro log |
| R0.7 / A13 | PASS. Restores exit 0, counts recorded, R3.11 view on web and iOS for Owner, checksums unchanged | `fp-*.tsv` |
| Rollback rehearsal | PASS. Next restarted with the canvas document switch OFF (preview on, EP-3): `8ec39553` shows the read-only legacy view, View only, New story off, never the legacy writer | `web-1440-rollback-switch-off.png` |
| R3.8 | BLOCKED (unchanged; activation not authorized) | — |

## Defects found and fixed in this run (8dc8fa7)

- The editor header did not say "View only" on the read-only legacy view and New story stayed clickable: `LegacyWorkspace` now reports itself through `onLegacy`.
- The whiteboard's accessible name said "Empty whiteboard" for page-less legacy content: it now says "Whiteboard" when elements exist.

## Non-blocking, pre-existing

- History header says "1 versions" (web `canvas-history.tsx`, iOS `history.tsx`), present before R3.11.

## Pass 2 (2026-12-19, from `3794fc3`)

Fresh disposable restores rebuilt (`archloom-r311-legacy` pre-U6 E9 on 127.0.0.1:55483, `archloom-r311-e1` on :55484; baseline fingerprint identical to pass 1), own processes only (Express :3151, Diagram :3163 behind a logging and fault-injecting proxy on :3153, Next :3250 with the preview flag, Metro :8095), a dedicated simulator created for this pass (`R311 iPhone 17 Pro`, `904F9C00-…`; the shared simulator was not used). Pass-2 synthetic fixtures on the legacy restore only: `…-b2` two-lesson board (116 elements), `…-e0` empty LEGACY pin. Captures in `pass2/`.

### Code changes in this pass

| Commit | Change | Check |
|---|---|---|
| `9dd24ee` | §5.1: web and iOS read authority before any chat load; a legacy open never requests `/board/chat`; stale-load and access guards kept; CANVAS/NEW unchanged | new web regression test fails on the old ordering, passes on the fix (next-app `canvas-workspace` 55/55); mobile typecheck; runtime proxy log below |
| `aa397ff` | An empty legacy project's History told "Unable to load versions." even with zero versions (found on iOS). The shared loader's `empty` result now carries `versionsError`; web and iOS show "No saved versions" for zero and the error with Retry only for a failed list. Dev-only open timing in the iOS `[legacy]` log | canvas-sync spec (empty LEGACY and failed list), next-app 55/55, iOS runtime |
| `8ba88c2` | Phone web (E2c): Back to current dropped the preview but re-expanded History over the board, the row still reading Close preview. It now closes History so the current document and notice show | phone-web test extended, fails before (1 failed), passes after; next-app `canvas-workspace` 55/55; runtime at 390 light and dark |

### Results

| ID | Result | Evidence |
|---|---|---|
| §5.1 chat | PASS web + iOS. With `GET /board/chat` forced to 503 at the proxy, `8ec39553` opens on iOS (Editor, 58 elements) and every web open (Viewer) works; the proxy logged **0** chat requests in 328 requests, all GET or CORS OPTIONS | `pass2/ios-editor-8ec-chat-down-light.png`, proxy log |
| E1b board-only | PASS iOS. `…-b0` shows 54 elements = 58 combined − 3 nodes − 1 edge (the board alone) | `pass2/ios-editor-b0-board-only-dark.png` |
| E2b switching | PASS web (Viewer, 390 dark) and iOS (Editor): V1 (EC2 only) → V2 (3 nodes, 2 edges) → current, nothing carried over | `pass2/ios-editor-d61-preview-v1.png`, `…-v2.png`, `…-current.png`, `pass2/web390-viewer-d61-preview-v2-dark.jpg` |
| E2c phone web | PASS after `8ba88c2`, Viewer at 390×844 light and dark: Preview collapses History, the version is on the board, "Viewing a saved version.", History 73×44 and Back to current 127×44 px, History re-expands with the row reading Close preview, Back to current shows the current document and notice with History closed, `scrollWidth` 390 (no overflow). The defect capture is kept | `pass2/web390-*.jpg` |
| E3b local keys (iOS) | PASS. 38 seeded synthetic AsyncStorage keys (Owner, Editor, Viewer drafts for every fixture) byte-identical (sha256 per key) after every Editor open, History, preview, lesson focus and **sign-out** | before/after key hash lists (counts in report) |
| E4 iOS | Editor PASS on combined, diagram-only (2 versions), board-only, two-lesson, FROZEN and empty LEGACY, light and dark. **Viewer and Outsider BLOCKED**: after sign-out the dedicated simulator stopped accepting input ("could not finish sending input … within 4 seconds", empty or stale accessibility tree), as on the shared simulator in pass 1; Screen Recording permission for a desktop-control fallback was not granted. Not counted as passed. Role enforcement is server side and PASS on web | `pass2/ios-*.png` |
| fb29659 lesson focus | PASS iOS on `…-b2`: lesson 1 framed, lesson 2 framed, pan away then pick lesson 2 again reframes, back to lesson 1 reframes | `pass2/ios-editor-b2-*.png` |
| Empty History | PASS iOS after `aa397ff` on `…-e0`: zero versions → "0 versions / No saved versions"; list forced to 503 → "Unable to load versions." with Retry | `pass2/ios-editor-e0-history-*.png` |
| E7 failures (runtime) | PASS web (Viewer): version detail forced to 503 → History "Unable to load versions.", current board intact; every Diagram Service route forced to 503 → "Unable to load the canvas." with no retained content, Retry load recovers once cleared. The service itself was not stopped (proxy injection instead) | `pass2/web-viewer-d61-version-detail-503-dark.jpg`, `pass2/web-viewer-d61-diagram-outage-dark.jpg` |
| E9 access revoked | PASS web: Viewer's collaborator row removed on the disposable restore while the project was open; opening History rechecked access → "You don't have access to this workspace." (UI-09), no content retained; row restored byte-for-byte afterwards | `pass2/web-viewer-d61-access-revoked-ui09.jpg` |
| E9 overlap / project switch / save recheck | Unit only (stale-load, newest-recheck-wins and reload tests in `canvas-workspace.spec.tsx` and `legacy-view.spec.ts`); runtime NOT RUN | — |
| E10 Hermes timing | Recorded (dev bundle, simulator, cold, includes network): empty 862 ms, FROZEN 5 elements 752 ms, combined 58 elements 2,870 ms, board-only 54 elements 2,550 ms, two lessons 116 elements 4,793 ms; Hermes self-check PASS on the dedicated simulator. All above RK3's 500 ms reporting line: **decision needed** (a production build on a device is expected to be faster; not measured) | Metro `[legacy]` lines |
| E5 C2a/C2b, EP-3 | Not rerun in pass 2 (pass 1 result stands) | — |
| Zero writes | PASS. Closing fingerprint of both restores identical to the post-fixture baseline | `fp2-fixtures.tsv`, `fp2-after.tsv` |

### Integration notes (flag only)

- LI-1 (PR #78) first once it is independently cleared; a `git merge-tree` dry run (this branch against LI-1 head `69ed7cc`) conflicts in `apps/mobile/src/history.tsx` and `docs/context/progress-tracker.md`.
- `apps/mobile/src/legacy.tsx` Retry and Back to current use white text on `C.accent`, which turns lime under Clear Glass: check the paired action colours at integration.
