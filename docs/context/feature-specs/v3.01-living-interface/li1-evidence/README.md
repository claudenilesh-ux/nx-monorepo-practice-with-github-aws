# V3.01 LI-1 — Clear Glass foundation: acceptance evidence

**Status: IMPLEMENTED — ACCEPTANCE PENDING.** Branch `feature/v3.01-li1-clear-glass-foundation`, draft PR #78 to `dev`. Base `dev` `0830a65`; `dev` `84afd0b` (PR 77, R0) merged in, its docs and tracker rows kept. Contract UI-23 canonical r25 + r26 corrections, scope 02 §8.

## Approved decisions applied (developer go-ahead, 18 Dec 2026)

1. Own branch, draft PR to `dev`; no merge, deploy, database change, dependency, Flow graphics, haptics or LI-2. R0 and passwordless auth untouched.
2. Clear Glass is the default on web (`apps/next-app/src/app/ui-v2/theme.tsx` `LOOK`) and mobile (`apps/mobile/src/theme.ts` `LOOK`), so it goes live when this PR is accepted and merged. Both looks were tested before acceptance.
3. Mobile parity is checked by `libs/design-tokens/src/tokens.spec.ts` (no new test runner). The tested definitions live in `tokens.ts`, which imports nothing from React Native.
4. Canvas colours, diagram rendering, saved connection strokes, documents and export keep today's values: the canvas reads only pinned `--canvas-*` roles, set outside the look switch.
5. The legacy editor (`/editor/*`) is outside `[data-ui="v2"]`, never gets `data-look`, and is unchanged.
6. Rollback is one line per platform (`LOOK = 'classic'`) or a revert of this PR. On mobile `LOOK` is a build-time constant: changing it needs a Metro reload in development or a new build; it is not a runtime switch.
7. `shared-ui` semantic action and focus tokens: approved in principle on condition of regression evidence; recorded as a scoped deviation in 02 §8.3.1 with that evidence.

## Review corrections (round 1, on `1ce1f20`)

| Item | Finding | Correction | Evidence | Status |
|---|---|---|---|---|
| A1 | Codex P2: in dark, the reduced-transparency and no-`backdrop-filter` fallbacks lost to the dark glass rule (specificity 0,2,0 vs 0,3,0) | the fallback rules also list `[data-look="clear-glass"][data-theme="dark"]` (`v2.scss`) | `glass-fallback-check.mjs` + `.result.txt`: computed styles, both themes, default, reduced transparency and forced no-blur branch: solid fill, no blur, no sheen | PASS |
| A2 | Codex P2: shadow-root controls kept the 2 px ring | nine `shared-ui` controls read `--focus-ring-width` / `--focus-ring-offset` with their old values as fallback | `focus-check.result.txt`: Tab ×12 on the real V2 page, Clear Glass 3 px / offset 3 px on native and shadow controls; classic keeps each component's old values; `web-focus-ring-native-clear-glass.png` | PASS |
| A3 | Codex P2: export comparison not run | real `drawFilm` / `drawPage` / `paint` on the same deterministic stories, `dev` `84afd0b` worktree vs branch | `export-compare/`: 48/48 outputs pixel-identical and PNG bytes identical; a second `dev` run is identical to the first, so no metadata is nondeterministic | PASS |
| B4 | legacy capture taken while loading, different viewport | both captures after load, 1440×900 at scale 1, same document, theme and account | `legacy-editor-compare.result.txt`: identical except 191 px inside the Clerk avatar image (max channel delta 14) | PASS |
| B5 | Viewer and Outsider not checked | Viewer granted on the LI-1 fixture, checked, grant revoked; Outsider ungranted | `permissions.result.txt`, `web-viewer-clear-glass-light.png`, `web-outsider-clear-glass-light.png` | PASS |
| B6 | iOS Reduce Motion not shown to change state and tokens | temporary on-screen probe of `useMotion()` (not committed: `regression/ios-motion-probe.patch`) | off: `ios-reduce-motion-off.png` (`reduceMotion:false`, durations 90…6000, travel 4/8/16/32). On (round 2): `ios-reduce-motion-on.png` (`reduceMotion:true`, instant 90, every other duration 120, travel 0/0/0/0). The setting was switched while the simulator was shut down (its accessibility preferences file), then the app was cold-started; a live toggle with the app open is not shown, see Blockers | PASS (on/off states); live toggle BLOCKED |
| B7 | evidence not mapped to UI-19/20/21 | round 2: Clear Glass captures of the UI-19 and UI-20 states in `states/`, UI-21 Projects and Settings in both themes; mapping below names what is still missing | this file, `states/` | DONE (gaps named) |
| B8 | test counts attributed to the wrong projects | per-project counts from this run below | this file | DONE |
| C | `shared-ui` outside 02 §8.3 | scoped deviation in 02 §8.3.1 | `regression/angular-shared-ui.result.txt` (Angular on `dev` and branch identical), B4, F5 | PASS |

## Functional DoD

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| F1 | Token parity web ↔ mobile, chrome and canvas roles separate | `libs/design-tokens/src/tokens.spec.ts`; a mutated value fails the suite | design-tokens: 18 tests pass | PASS |
| F2 | Saved diagrams, new connection strokes and frame paint byte-identical in both looks | `libs/canvas-web/src/lib/check-look.spec.ts` (5 of the 9 canvas-web tests) | canvas-web: 9 tests pass | PASS |
| F3 | Canvas roles identical under both looks in the real app | computed `--canvas-*` on the V2 root, classic vs Clear Glass, light and dark | light `#fff/#c5cbd4/#e8eaec/#2463eb/#fff/#e8eaec/#172454/#fc575b`, dark `#0d0d0d/#555/#363636/#80aaff/#181818/#363636/#f5f5f5/#fc575b` in both looks | PASS |
| F4 | Legacy editor unchanged | B4 | `legacy-editor-before.png` (`dev` `84afd0b`), `legacy-editor-after.png` (branch) | PASS |
| F5 | Web rollback | `LOOK = 'classic'`, reload | `web-studio-classic-light-rollback.png` is pixel-identical (0 px) to the pre-change `web-studio-classic-light.png` | PASS |
| F6 | Mobile rollback | `LOOK = "classic"`, Metro reload, iPhone 17 Pro simulator | `ios-projects-classic-light-rollback.png`, `ios-projects-classic-dark-rollback.png` | PASS |
| F7 | Export unchanged | A3 | `export-compare/` | PASS |
| F8 | Viewer and Outsider unchanged | B5 | `permissions.result.txt` | PASS |
| F9 | Angular and classic hosts of `shared-ui` unchanged | C | `regression/angular-shared-ui.result.txt` | PASS |
| F10 | Zero paid AI calls | stacks run with `TUTOR_PROVIDER_CALLS=off`, `AI_PROVIDER_CALL_LIMIT=0`; no chat or story sent | — | PASS |
| F11 | Isolated test data | Owner, Viewer and Outsider Clerk development test accounts; fixture `LI-1 synthetic 51wo4d` (created for LI-1); one VIEWER grant, revoked after the check; mock email | `permissions.result.txt` | PASS |

## Visual and accessibility DoD

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| V1 | Web Clear Glass light and dark (Studio, chat, canvas) | archloom-browser, 1440×900 | `web-studio-clear-glass-{light,dark}.png`, `web-chat-canvas-clear-glass-{light,dark}.png`; before: `web-studio-classic-light.png`, `web-chat-canvas-classic-{light,dark}.png` | PASS (gaps in the mapping below) |
| V2 | Mobile Clear Glass light and dark, glass sheet | iPhone 17 Pro simulator (iOS 26.5, Expo Go) | `ios-projects-clear-glass-{light,dark}.png`, `ios-glass-sheet-clear-glass-light.png` | PASS (gaps below) |
| V3 | Contrast on the real build | computed token pairs, WCAG ratio | light: text 19.16, muted 7.36 (6.33 on base), black pill 19.16, ink on lime 15.52, focus 5.17, control border 3.24, error 4.83, success 4.96, warning 5.02. Dark: text 16.73, muted 8.02, pill 17.94, lime 15.83, focus 8.72, border 5.91, error 7.17, success 10.46, warning 10.92 | PASS |
| V4 | Focus indicator | keyboard Tab on the V2 page | 3 px solid `#2463eb`, offset 3 px, native and shadow-root controls (A2) | PASS |
| V5 | Web reduced motion | `prefers-reduced-motion: reduce` emulated | durations 120 ms, travel 0, stagger 0, sidebar 0 | PASS |
| V6 | Web reduced transparency and no-blur fallback, both themes | A1 | `glass-fallback-check.result.txt` | PASS |
| V7 | iOS reduce transparency | simulator accessibility setting on, app reloaded | `ios-glass-sheet-reduce-transparency.png` vs `ios-glass-sheet-clear-glass-light.png` | PASS |
| V8 | iOS reduce motion changes shared state, durations and travel (06 L3) | on-screen probe of `useMotion()` | off `ios-reduce-motion-off.png`, on `ios-reduce-motion-on.png` (`reduceMotion:true`, durations ≤ 120, travel 0) | PASS (live toggle BLOCKED) |

Choreography under Reduce Motion is LI-2 (no animation is migrated in LI-1).

## UI-19, UI-20, UI-21 and legacy mapping (02 §8.4)

Before = classic look on `dev` (runtime captures in `creator-first/c3-evidence/` or this folder). After = Clear Glass on this branch, LI-1 fixture, Owner, 1440×900 unless stated. Web states are driven by `regression/states-driver.js` (`window.li1(state)`, the page's own controls). UI-19 runs on the deterministic edit planner with Rehearse on: no provider call. iOS captures still show the temporary motion probe line at the bottom (debug only, not committed; Metro did not pick up its revert before the simulator stalled).

| Contract | State | Before (classic) | After (Clear Glass) | Status |
|---|---|---|---|---|
| UI-20 Studio | default, light | `web-studio-classic-light.png`, `ui20-01-desktop-default.png` | `states/clear-glass-ui20-default-light.png`, `web-studio-clear-glass-light.png` | captured |
| UI-20 | default, dark | `ui20-10-dark-story-picker.png` (dark, picker open) | `states/clear-glass-ui20-default-dark.png` | captured |
| UI-20 | storyboard panel, light / dark | `ui20-02-desktop-storyboard.png` | `states/clear-glass-ui20-storyboard-{light,dark}.png` | captured |
| UI-20 | projects panel | `ui20-04-desktop-projects.png` | `states/clear-glass-ui20-projects-light.png` | captured |
| UI-20 | chat panel | `ui20-03-desktop-chat.png` | `states/clear-glass-ui20-chat-light.png` | captured (dark not captured) |
| UI-20 | mobile width 390 | `ui20-05-mobile-default.png` | `states/clear-glass-ui20-mobile-390-dark.png` | captured (light not captured) |
| UI-20 | tablet width 820 | `ui20-07-tablet-default.png` | `states/clear-glass-ui20-tablet-820-dark.png` | captured (light not captured) |
| UI-20 | Viewer read-only / Outsider no access | — | `web-viewer-clear-glass-light.png`, `web-outsider-clear-glass-light.png` | after only |
| UI-12 chat + canvas | light and dark | `web-chat-canvas-classic-{light,dark}.png` | `web-chat-canvas-clear-glass-{light,dark}.png` | captured |
| UI-19 AI scene edit | preview (before / after, Apply / Cancel) | `ui20-09…17` (edit states on `dev`) | `states/clear-glass-ui19-preview-light.png` ("make the heading red") | captured |
| UI-19 | preview with a note | `ui20-11-contrast-suggests-colours.png` | `states/clear-glass-ui19-preview-note-light.png` ("make the background light yellow") | captured |
| UI-19 | refused edit | — | `states/clear-glass-ui19-refused-light.png` ("That edit is not supported…") | after only |
| UI-19 | applied and saved | `ui20-15-moved-in-preview.png` | — | missing: Apply writes to the fixture; not run in this round |
| UI-21 V01 mobile | projects, light and dark | `ios-projects-classic-{light,dark}-rollback.png` | `ios-projects-clear-glass-{light,dark}.png`, `states/clear-glass-ui21-ios-projects-{light,dark}.png` | captured |
| UI-21 V01 | settings, light and dark | UI-21 mocks | `states/clear-glass-ui21-ios-settings-{light,dark}.png` | after only |
| UI-21 V01 | glass sheet, reduce transparency | — | `ios-glass-sheet-*.png` | after only |
| UI-21 V01 | sign-in, intro, story board, chat, sidebar | UI-21 mocks | — | BLOCKED: board stuck on "Loading canvas…" and the simulator stopped answering under host load (see Blockers) |
| UI-21 V02 mobile Studio | storyboard, preview, applied | UI-21 V02 mocks | — | BLOCKED (same) |
| Legacy editor | loaded project | `legacy-editor-before.png` | `legacy-editor-after.png` | captured, identical |

## Tests (this revision)

`npx nx run-many -t test -p design-tokens canvas-web canvas-core canvas-react shared-ui next-app --skip-nx-cache`: 5 projects, 63 suites, 837 tests, all pass.

| Project | Suites | Tests |
|---|---|---|
| design-tokens | 1 | 18 |
| canvas-web | 4 | 9 (5 are `check-look.spec.ts`) |
| shared-ui | 7 | 13 |
| next-app | 28 | 607 |
| canvas-core | 23 | 190 |
| canvas-react | — | no test target (typecheck and lint only) |

Typecheck and lint (`design-tokens canvas-web canvas-core shared-ui next-app`): 0 errors (warnings 114, 41, 28 and smaller, unchanged in kind). Mobile `tsc --noEmit`: 0 errors. `nx build next-app`: success.

The PR #78 description attributed counts to the wrong projects ("design-tokens (18), canvas-web (13), shared-ui (9), canvas-core (607) and next-app (190)"): 13 is shared-ui, 9 is canvas-web, 607 is next-app and 190 is canvas-core. The table above is the corrected per-project count from this run.

## Blockers

- **iOS Reduce Motion live toggle.** On and off states are verified (V8), each after a cold start. Toggling with the app open was not possible: the iOS 26.5 simulator's Settings app froze on every attempt (host load average 80–200 from another session's simulator). To verify by hand: `git apply docs/context/feature-specs/v3.01-living-interface/li1-evidence/regression/ios-motion-probe.patch`, run the app, toggle Settings › Accessibility › Motion › Reduce Motion with the app open; the yellow line must switch between the two recorded states without a restart; revert the patch.
- **UI-21 iOS screens beyond Projects and Settings** (sign-in, intro, story board, chat, sidebar, V02 Studio): the simulator stalled on "Loading canvas…" and then stopped answering screenshots under the same host load. Needs a re-run on a quieter host or the developer's manual pass.
- **Remaining web gaps:** UI-19 applied/saved (writes to the fixture), UI-20 chat dark and narrow widths in light.

## Not in LI-1

Flow backdrop and state adapter (LI-2), haptics (LI-3), personal home (LI-5), screen layouts. `.glass` and `.glass-small` exist but are applied to screens in later units. Android remains BLOCKED (no SDK on this Mac).
