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

## Pass 3 (2026-12-19, from `fb87cfd`)

Fresh disposable restores rebuilt with the pass-2 method (pre-fixture fingerprint identical to pass 2, `fp3-before.tsv`); E1 dump, R0.7 derived and U6 backup checksums re-verified OK; own processes and ports only (Express :3151, Diagram :3163 behind the logging, fault and delay proxy on :3153, Next :3250, Metro :8095, a local mark sink on :3199 for RK3 only). Two **new dedicated simulators**, used one at a time: `R311 Viewer iPhone` (`B8DB2434-…`) and `R311 Outsider iPhone` (`CE6E6D34-…`); the shared simulator was not used. Each identity signed in as the **first login** on its own fresh simulator (no sign-out before typing); input was checked before each run by reading back the typed email. Synthetic fixtures on the disposable legacy copy only: `fixtures3-project.sql` (Viewer on the CANVAS control `eb64dc0b`), `fixtures4-c2b*.sql` (C2b: CANVAS document plus retained project Board, created in migration order because the database refuses it any other way), and for E9 `sim-v1-save.sql` / `sim-v1-version.sql` (another client's V1 save and version, written by SQL on the copy). The legacy hashes of `fp3-fixtures.tsv` differ from pass 2 only because the fixtures stamp `now()`; the pre-fixture baselines match. Captures and tables in `pass3/`. No product code changed in this pass.

### Results

| ID | Result | Evidence |
|---|---|---|
| E4/E6 iOS Viewer | **PASS** (first login). `Shared with me · 7` (8 after the C2b fixture). Combined `8ec39553` (58 elements, chat notice, V1 preview), diagram-only `d61f3521` (V1, V2 previews, History 2), FROZEN `…-f0` (N3), empty LEGACY `…-e0` (N2), board-only `…-b0`, two lessons `…-b2`: read only, no edit control, light and dark on the combined case. CANVAS control `eb64dc0b` opens the normal canvas (and, as a CANVAS project, reads chat once: expected). C2b `…-c2` opens the canvas route and never reads its retained Board or Diagram | `pass3/ios-viewer-*.png` |
| E3b drafts (iOS Viewer) | **PASS**. 38 seeded AsyncStorage keys (Owner, Editor, Viewer drafts for every fixture, plus an unrelated key) **byte-identical** to the seed after every Viewer open, preview, History and app relaunch | value-by-value comparison against `as-seeded.json` |
| E4/E6 iOS Outsider | **PASS** (first login). Signed in; Projects list shows no shared project; the Diagram Service received **zero** project requests from the Outsider; AsyncStorage holds only `tutor:intro-seen`. The iOS app has no project deep link (no `Linking` handler), so "direct link" is not reachable on iOS: recorded as **N/A on iOS**, covered on web below | `pass3/ios-outsider-projects-empty.png` |
| Outsider direct link (web) | **PASS**. Signed in as Outsider, `/ui-v2/editor/8ec39553…` → "You don't have access to this workspace." Express answered `404` for the project; the Diagram Service received **no** request at all for it, so no content bytes reached the browser (nothing to flash); no local or session storage keys written | `pass3/web-outsider-direct-link-denied.jpg`, proxy log |
| Web sign-out | **PASS**. Viewer signed out from the open legacy view via the user menu → `/sign-in`; no app keys in local or session storage; Back returns to the sign-in redirect, never to the content. (Sign-in lands on `/editor`, not on `redirect_url`: pre-existing, unchanged) | `pass3/web-viewer-before-signout.jpg` |
| E5 EP-3 C2a/C2b | **PASS** runtime. Own Next restarted with the canvas document off (preview on), Diagram Service with `/canvas` mounted: legacy `8ec39553` shows the read-only legacy view; C2a `eb64dc0b` and C2b `…-c2` show "Unable to load the canvas." with Retry; only `/canvas` was read for both (no `/diagram`, `/board`, versions, chat), so the retained rows were never fetched. With the canvas document back on (EP-2) C2b opens the normal canvas with the same rule | `pass3/web-ep3-*.jpg` |
| E7 Diagram Service stopped | **PASS**. Own Diagram Service process stopped while `d61f3521` was open: focus recheck failed at the network (preflight 502) and **kept** the view; History and a V1 preview kept working from the loaded data. Restarted: the next focus recheck read every route (200) and found no change | proxy log, `MARK diagram stopped/restarting` |
| E9 recheck after V1 save | **PASS**. Simulated V1 save on the copy (S3 node added, revision 1 → 2) → focus recheck reloaded and showed the S3 node | `pass3/web-e9-after-v1-save.jpg` |
| E9 recheck after V1 version | **PASS**. Simulated V3 version → History open rechecked, reloaded, History lists V3, V2, V1 | `pass3/web-e9-after-v1-version.jpg` |
| E9 project switch during load | **PASS** runtime + unit. `8ec39553`'s `/board` delayed 8 s at the proxy; switched to `d61f3521` from the projects drawer while it loaded; the delayed answers arrived 4 and 7 s after the switch and the board stayed on `d61f3521`. Unit: new `E9: a project switched during the legacy load never shows the earlier project` (canvas document on: remount per project as in the editor; off: same instance, `projectId` change) | `pass3/web-e9-switch-during-load.jpg`, `canvas-workspace.spec.tsx` |
| E9 overlapping rechecks | **PASS** unit (deterministic; a runtime overlap cannot be ordered reliably through the proxy). New `E9: two overlapping focus rechecks, the older answering last: its stale access loss is dropped` and `E9: an older recheck that saw a change does not reload once a newer recheck answered same`. Mutation check: removing the newest-recheck guard in `legacy-workspace.tsx` fails both; removing the load guard fails the same-instance project switch. iOS `legacy.tsx` uses the same two guards (lines 56, 71) but has no component test harness: code-identical, not unit-covered | `apps/next-app/specs/canvas-workspace.spec.tsx` |
| Zero writes | **PASS**. After every Viewer and Outsider run, fingerprints equal the post-fixture baseline (`fp3-afterviewer.tsv` = `fp3-fixtures.tsv`). Later diffs are only the declared synthetic C2b fixture (`fp3-fixtures4.tsv`) and the two simulated V1 writes (`fp3-after-e9sim.tsv`); closing fingerprint identical to that (`fp3-close.tsv`) | `pass3/fp3-*.tsv` |

The earlier E9 citations were sequential rechecks (`legacy-view.spec.ts` "recheck (§5.5)") and a regular canvas load test; neither covered out-of-order answers on the legacy view. The four new tests above do.

### RK3 open time (decision stays open, threshold 500 ms unchanged)

Measured from the tap on a project in the Projects list (`select`) to the first frame after the read-only session exists, with temporary local marks (kept as `pass3/rk3-local-instrumentation.patch`, **not** in the PR code). Phases: app authority read (`GET /canvas` in `app.tsx`), loader authority read, legacy rows (`/diagram`, `/board`, versions list), version details, conversion (`migrateProject`), confirm pass (authority and rows again), access check, session plus first frame. iOS simulator (iPhone 17 Pro, iOS 26.5) on Expo Go with Hermes; local services; the same Mac also ran Docker, Next dev and the simulator, so **host load was high and is recorded** (1-minute load average about 45–500 during the runs; dev samples were taken without a load reading).

| Case | Build | Run | Total | App authority | Loader authority | Rows | Details | Convert | Confirm | Access | Session + frame |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Combined `8ec39553` (58 el., 1 version) | dev | first open after bundle | 6,332 | 2,881 | 212 | 957 | 229 | 1,294 | 223 | 33 | 450 |
| | dev | warm ×3 | 1,319 / 1,319 / 1,384 | 74–99 | 50–68 | 77–159 | 46–52 | 617–778 | 133–206 | 16–18 | 99–140 |
| | dev | cold relaunch ×4 | 1,798 / 1,318 / 5,812 / 3,931 | 53–238 | 55–140 | 95–474 | 46–178 | 588–3,224 | 144–449 | 19–337 | 256–1,092 |
| | prod JS | cold, load 170–300 | 10,150 / 4,281 | 312–1,323 | 100–352 | 348–1,450 | 113–664 | 2,510–4,410 | 284–1,125 | 105–303 | 260–591 |
| | prod JS | cold, load 45–110 | 2,913 / 1,491 | 114–718 | 93–182 | 105–157 | 120–140 | 722–1,122 | 162–178 | 23–248 | 101–126 |
| Two lessons `…-b2` (116 el., board only) | dev | warm ×4 | 1,643 / 2,527 / 2,009 / 1,485 | 67–314 | 48–67 | 87–151 | 0–1 | 970–1,404 | 131–227 | 14–23 | 151–371 |
| | dev | cold relaunch ×3 | 2,426 / 2,061 / 2,435 | 160–421 | 55–154 | 108–135 | 2–3 | 1,086–1,360 | 153–224 | 26–39 | 318–372 |
| | prod JS | cold | 3,840 (load ~170) / 1,629 / 1,646 (load 45–110) | 104–236 | 58–191 | 107–156 | 2–4 | 932–2,728 | 155–235 | 22–38 | 116–200 |
| Diagram-only `d61f3521` (5 el.) | dev | warm | 691 | 93 | 58 | 114 | 78 | 25 | 218 | 17 | 70 |
| FROZEN `…-f0`, empty `…-e0` | dev | warm | 496 / 482 | 100–114 | 50–57 | 88–102 | 0 | 0–12 | 143–147 | 15 | 43–63 |

Reading (no waiver, no change made): every content case is over 500 ms in every build tried; only the near-empty cases come close. **Conversion is the largest phase** (roughly 50–65 % in the warm and lower-load runs: 0.6–0.8 s for 58 elements, 0.9–1.4 s for 116). The remaining reads are sequential and repeat: `/canvas` is read three times (app, loader, confirm) and the rows twice; together with the access check they cost about 0.35–0.45 s warm even on loopback, so removing conversion alone would still not reach 500 ms. "prod JS" is Expo Go with `--no-dev --minify` (no `__DEV__`, minified JS, Hermes interpreting source): it showed **no** measurable speedup over dev here. A native Release build (Hermes bytecode) on a physical device was **not** measured: it needs a native iOS build and signing this pass did not set up, so no release speedup is assumed. Samples are few (2–4 per cell) and host load varied widely; treat cells as ranges, not means.

## Pass 4: Visual DoD after the LI-1 merge (20 Dec 2026)

Branch `ef61c08` (dev `876acc0` with LI-1 merged in; Clear Glass is the default look). One fresh disposable restore `archloom-r311-legacy` (pre-U6 E9 + R07 c2a2, label `v203d-r311-disposable`, loopback :55483) with the pass 1 and pass 2 synthetic fixtures; own processes only (Express :3151, Diagram Service :3163 behind the logging proxy :3153, Next dev :3250 with the preview flag, Metro :8095 production JS); a fresh ephemeral `isolated-test-` service key, deleted at cleanup. Web: Chrome DevTools MCP, isolated context, Owner test account. iOS: this session's own simulator "LI-1 iPhone 17 Pro (exclusive)". Captures in `pass4/`.

| UI-24 state (mock) | Runtime capture | Result |
|---|---|---|
| Genuine legacy N1, 1440 light / dark (`web-desktop-legacy`, `-dark`) | `web-1440-legacy-light.png`, `web-1440-legacy-dark.png` | MATCH in content, copy and controls; placement deviation V-1 |
| 768 and 390 (`web-tablet-legacy`, `web-mobile-legacy`) | `web-768-legacy-dark.png`, `web-390-legacy-dark.png` | MATCH. 390: no horizontal overflow (scrollWidth 390), every button ≥ 44×44, N1 wraps to 4 lines |
| History (`web-desktop-history`, `web-mobile-history`) | `web-1440-history-light.png`, `web-390-history-dark.png` | MATCH: one version, footer sentence, Preview only, no Create or Restore; V-2 |
| Preview (`web-desktop-preview`) | `web-1440-preview-light.png` ("Preview. Close it in History to return to the canvas.", Close preview) | MATCH |
| AI Chat (`web-desktop-chat`) | `web-1440-chat-light.png` (N1 in the panel body, no composer) | MATCH |
| N2 FROZEN | `web-1440-n2-frozen-dark.png` ("This project is being moved to the new canvas. It is view only for now.") | MATCH |
| Empty (`web-desktop-empty`) | `web-1440-empty-dark.png` | MATCH |
| Load error (`web-desktop-error`) | `web-1440-load-error-dark.png` (proxy answered 503 on `GET /diagram`: "Unable to load the canvas.", Retry load, `role=alert`) | MATCH |
| iOS board light / dark (`ios-board`, `ios-board-dark`) | `ios-cg-board-light.png`, `ios-cg-board-dark.png` | MATCH: N1 in the note box, wraps |
| iOS History (`ios-history`) | `ios-cg-history-light.png` | MATCH: V1 row wraps in full, Preview V1, footer sentence |
| iOS preview (`ios-preview`) | `ios-cg-preview-light.png` ("Viewing a saved version.", History, Back to current) | MATCH; Back to current now uses `C.action` / `C.onAction` (LI-1 token) |
| iOS chat (`ios-chat`) | `ios-cg-chat-light.png`, `ios-cg-chat-dark.png` (N1 centred, no composer) | MATCH |
| Versions error, iOS empty and iOS error | not recaptured; pass 1–3 runtime evidence stands (`pass2/`, `pass3/`); only colours changed with LI-1 | Carried over |

Deviations (architect decision DR-3, spec §10.2a):
- **V-1** On web, N1/N2 show in the existing UI-20 canvas notice at the bottom right of the board, not as a line under the header as the mock draws it. D5 says reuse the UI-20 workspace with no redesign, and pass 1 showed the same placement; the notice is `role="status"`, wraps, and does not cover the header. Accepted.
- **V-2** On the web History panel the row's second line ("Architecture only, before migration · date · revision") is cut with an ellipsis by the shared list item; the full text is the row's accessible name and wraps on iOS. Accepted as non-blocking; follow-up F-V2 lets the line wrap.
- **V-3** The mocks are drawn in the Classic look; runtime is Clear Glass since LI-1. Copy, structure and placement are compared; colours follow the LI-1 tokens.

Zero writes: 109 GET and 94 CORS preflight requests reached the Diagram Service, nothing else; the restore fingerprint before and after is identical (`pass4/fp4-fixtures.tsv`, `pass4/fp4-close.tsv`). The theme toggle used for dark captures writes only the browser's own theme preference.

### Cleanup

Only own resources, after the evidence was saved: own Express, Diagram Service, proxy, Next, Metro and mark-sink processes stopped by PID; containers `archloom-r311-legacy`, `archloom-r311-e1` and their volumes removed; simulators `R311 Viewer iPhone` and `R311 Outsider iPhone` deleted; the ephemeral isolated-test service key deleted; the browser test session signed out. The shared simulator, normal stack, original data, backups (checksums re-verified OK at close) and PR #78 were not touched.

### Integration notes (flag only)

- LI-1 is now at `36328be` (PR #78). Refreshed `git merge-tree` of this branch against it: conflicts in `apps/mobile/src/history.tsx` and `docs/context/progress-tracker.md` only (unchanged from `69ed7cc`).
- When LI-1 lands, verify the paired action colours in `apps/mobile/src/legacy.tsx` (Retry and Back to current, white on `C.accent`, lime under Clear Glass).
