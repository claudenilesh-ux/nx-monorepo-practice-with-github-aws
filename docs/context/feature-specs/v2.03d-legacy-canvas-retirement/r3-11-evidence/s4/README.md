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
