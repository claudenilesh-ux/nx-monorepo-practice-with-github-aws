# V3.01 LI-1 — Clear Glass foundation: acceptance evidence

Base `dev` `0830a65`, branch `feature/v3.01-li1-clear-glass-foundation`, contract UI-23 canonical r25 + r26 corrections, scope 02 §8.

## Approved decisions applied (developer go-ahead, 18 Dec 2026)

1. Own branch, draft PR to `dev`; no merge, deploy, database change, dependency, Flow graphics, haptics or LI-2. R0 and passwordless auth untouched.
2. Clear Glass is the default on web (`apps/next-app/src/app/ui-v2/theme.tsx` `LOOK`) and mobile (`apps/mobile/src/theme.ts` `LOOK`), so it goes live when this PR is accepted and merged. Both looks were tested before acceptance.
3. Mobile parity is checked by `libs/design-tokens/src/tokens.spec.ts` (no new test runner). The tested definitions live in `tokens.ts`, which imports nothing from React Native.
4. Canvas colours, diagram rendering, saved connection strokes, documents and export keep today's values: the canvas reads only pinned `--canvas-*` roles, set outside the look switch.
5. The legacy editor (`/editor/*`) is outside `[data-ui="v2"]`, never gets `data-look`, and is unchanged.
6. Rollback is one line per platform (`LOOK = 'classic'`) or a revert of this PR. On mobile `LOOK` is a build-time constant: changing it needs a Metro reload in development or a new build, it is not a runtime switch.

## Functional DoD

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| F1 | Token parity web ↔ mobile, chrome and canvas roles separate | `tokens.spec.ts` (18 tests); a mutated value fails the suite | jest run | PASS |
| F2 | Saved diagrams, new connection strokes and frame paint byte-identical in both looks | `libs/canvas-web/src/lib/check-look.spec.ts` (5 tests) | jest run | PASS |
| F3 | Canvas roles identical under both looks in the real app | computed `--canvas-*` on the V2 root, classic vs Clear Glass, light and dark | light `#fff/#c5cbd4/#e8eaec/#2463eb/#fff/#e8eaec/#172454/#fc575b`, dark `#0d0d0d/#555/#363636/#80aaff/#181818/#363636/#f5f5f5/#fc575b` in both looks | PASS |
| F4 | Legacy editor unchanged | `/editor/<id>` with Clear Glass on: no `data-look`, no V2 scope, `--accent-primary` `#06c4d4`; before/after captures | `legacy-editor-before.png`, `legacy-editor-after.png` (only difference: the before capture was taken while the diagram was loading) | PASS |
| F5 | Web rollback | `LOOK = 'classic'`, reload | `web-studio-classic-light-rollback.png` is pixel-identical (0 px) to the pre-change `web-studio-classic-light.png` | PASS |
| F6 | Mobile rollback | `LOOK = "classic"`, Metro reload on the iPhone 17 Pro simulator | `ios-projects-classic-light-rollback.png`, `ios-projects-classic-dark-rollback.png` show the coral classic look | PASS |
| F7 | Zero paid AI calls | stack run with `TUTOR_PROVIDER_CALLS=off`, `AI_PROVIDER_CALL_LIMIT=0`; no chat or story sent | no tutor requests in the run | PASS |
| F8 | Isolated test data | Owner test account, synthetic project `LI-1 synthetic 51wo4d`; no database write beyond creating it | — | PASS |

## Visual and accessibility DoD

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| V1 | Web Clear Glass light and dark (Studio, chat, canvas) | archloom-browser, 1440×900 | `web-studio-clear-glass-{light,dark}.png`, `web-chat-canvas-clear-glass-{light,dark}.png`; before: `web-studio-classic-light.png`, `web-chat-canvas-classic-{light,dark}.png` | PASS |
| V2 | Mobile Clear Glass light and dark, glass sheet | iPhone 17 Pro simulator (iOS 26.5, Expo Go) | `ios-projects-clear-glass-{light,dark}.png`, `ios-glass-sheet-clear-glass-light.png` | PASS |
| V3 | Contrast on the real build | computed token pairs, WCAG ratio | light: text 19.16, muted 7.36 (6.33 on base), black pill 19.16, ink on lime 15.52, focus 5.17, control border 3.24, error 4.83, success 4.96, warning 5.02. Dark: text 16.73, muted 8.02, pill 17.94, lime 15.83, focus 8.72, border 5.91, error 7.17, success 10.46, warning 10.92 | PASS |
| V4 | Focus indicator | keyboard Tab on the V2 rail | 3 px solid `#2463eb` ring, 2 px offset (`web-focus-ring-clear-glass.png`) | PASS |
| V5 | Web reduced motion | `prefers-reduced-motion: reduce` emulated | durations 120 ms, travel 0, stagger 0, sidebar 0 | PASS |
| V6 | Web reduced transparency and no-blur fallback | rule served in the page CSS; rule body applied to a `.glass` probe (the DevTools tool here cannot emulate `prefers-reduced-transparency`) | probe: `backdrop-filter: none`, solid `#fff`, rim and shadow kept; default probe: `blur(30px) saturate(1.8)` | PASS (rule body; media emulation not available) |
| V7 | iOS reduce transparency | simulator accessibility setting on, app reloaded | glass sheet turns solid: `ios-glass-sheet-reduce-transparency.png` vs `ios-glass-sheet-clear-glass-light.png` | PASS |
| V8 | iOS reduce motion | same store as V7 (`useMotion`), setting on | value read through the shared accessibility store proven by V7; LI-1 migrates no animations, so there is no visible motion to compare | PARTIAL (visible check arrives with LI-2 motion) |

## Not in LI-1

Flow backdrop and state adapter (LI-2), haptics (LI-3), personal home (LI-5), screen layouts. `.glass` and `.glass-small` exist but are applied to screens in later units. Android remains BLOCKED (no SDK on this Mac).

## Deviation recorded

`libs/shared-ui/src/uic-button/uic-button.styles.ts` reads `--action-*` with the old `--accent-*` as fallback. 02 §8.3 lists `shared-ui` as untouched; it is used inside V2 (`canvas-tools`, `canvas-history`), and without this change V2 primary buttons would become lime with ink text instead of the black pill. Hosts without `--action-*` (Angular, legacy) render exactly as before.
