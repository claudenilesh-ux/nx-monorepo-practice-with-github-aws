# V3.01.06 — Accessibility, roadmap and acceptance

**Status:** DRAFT 17 December 2026. Every acceptance item is NOT RUN.

## 1. Accessibility requirements

| Area | Requirement |
|---|---|
| Reduced motion | as in 02 §5, on web and iOS; the stricter of the system and app settings wins |
| Screen readers | the Loom and covers are hidden from assistive tech; state text is announced once per state change (not per part); quiz results, sign-in status and "Saved" are live regions; shared-element ghosts are `aria-hidden` and removed after the move |
| Focus and keyboard (web) | each moving element keeps focus order; focus moves to the new screen's heading after a push; nothing receives focus while it animates out; visible focus ring (`#2463eb`, 3 px, offset 3) on pills, options, segments and switches; Esc closes panels as UI-20 |
| Dynamic Type (iOS) and zoom (web) | display type scales up to the iOS AX sizes with line wrapping (no `adjustsFontSizeToFit` on reading text); layouts reflow at 200 % web zoom without horizontal scroll at 390 px |
| Contrast | body text ≥ 4.5:1 and large display ≥ 3:1 on every surface, including over glass and over covers (scrim required); thin display weights (C 200, A 300) are only allowed at ≥ 34 pt |
| Transparency | glass panels (02 §2.6) take the solid fill when the system asks to reduce transparency or the platform has no backdrop blur; text contrast is measured on the glass as rendered, over the busiest part of the backdrop or picture |
| Touch targets | ≥ 44×44 pt (pills 52, icons 44, segments 40 inside a 48 track) |
| No blocking | no animation delays an essential action; Send, Stop, Continue, Apply and Back are usable during any transition; no input is ignored while a transition runs |
| Flashing | nothing flashes more than 3 times per second; the success "knot" brightens once |
| Haptics | never the only feedback; a setting to turn them off (03) |
| Reading | the Loom collapses while reading (01 §4.4); ambient motion is off near text being read aloud |

## 2. Definition of Done (feature)

A unit is done when its functional DoD and visual DoD both pass with evidence, its performance budgets pass (05 §2), accessibility items that apply pass, the haptic checklist passes on a physical iPhone where haptics are involved, and the developer accepts it. Functional and visual DoD are reported separately (visual workflow rule 6).

## 3. Phased roadmap

Each unit has its own approval, branch, draft PR to `dev`, CI, independent review and developer acceptance. No unit starts before LI-0 is approved.

| Unit | Scope | Depends on | Design reference | Architecture note | Key tests | Performance | Haptics | Recordings |
|---|---|---|---|---|---|---|---|---|
| LI-0 | This specification, UI-23 direction choice | — | UI-23 V01 | — | — | — | — | the 5 prototype recordings |
| LI-1 | Motion tokens (web + mobile), reduced-motion plumbing on mobile, Motion setting stored | LI-0 | 02 §2, §5 | tokens in `libs/design-tokens` + `theme.ts`; `useMotion()` hook on mobile | token unit test; reduced-motion snapshot; existing suites green | startup baseline | — | before/after splash + sidebar |
| LI-2 | Loom adapter in `canvas-core`, web renderer in `canvas-web`, Skia renderer on mobile; replace the timer steps (F-04) in chat on both platforms | LI-1 | UI-23 states sheet | pure `loomState(session)`; renderer per platform | adapter tests for every row of 01 §4.2 (incl. interrupted vs failed); no `setInterval` in Waiting/Working | Loom draw cost, ambient cap, pause rules | — | chat ask, stop, fail |
| LI-3 | Haptics service and Settings toggle (iOS) | LI-1, `expo-haptics` approval | 03 | `apps/mobile/src/haptics.ts` | mapping unit test | none expected | physical iPhone checklist (03 §7) | — |
| LI-4 | Sign-in motion on UI-22 | 03A U1 (web) / U3 (mobile) merged, LI-2 | UI-23 signin + UI-22 | no auth logic change; Clerk untouched | UI-22 flows unchanged (03A matrix rows re-run where touched) | input latency | sign-in rows | sign-in journey |
| LI-5 | Personal Home and Projects, covers, subjects, empty state | LI-2 | UI-23 home | local "last opened" store; subject table in `canvas-core` | 04 §8 | memory, CPU idle, LCP | refresh | home → continue |
| LI-6 | Chat and quiz micro-interactions, band collapse while reading | LI-2 (LI-3 for haptics) | UI-23 chat, quiz | — | AC.01 suites unchanged | interaction fps | chat, quiz rows | chat + quiz |
| LI-7 | Story generation frames, board camera tween, scene track | LI-2 | UI-23 story, board | camera tween in the existing renderers | canvas-core/canvas-web suites; story contract unchanged | canvas frame times | story, board rows | story → board |
| LI-8 | Studio: panel motion (UI-20), preview sweep, apply settle | LI-1, LI-2 | UI-23 studio + UI-19/20/21 V02 | no change to C3 edit plans or saving | C3 suites unchanged; Viewer read-only unchanged | interaction fps | Studio rows | preview → apply |
| LI-9 | Settings: Motion, Haptics, Personal; theme transition | LI-1, LI-3, LI-5 | UI-23 settings | — | settings persistence tests | — | settings rows | theme change |
| LI-10 | Integrated acceptance on web and iOS; Android BLOCKED | all | UI-23 (approved revision) | — | full matrix §4 | full §2 table | full checklist | full journey, before and after, light/dark, reduced motion |

## 4. Acceptance matrix (all NOT RUN)

| ID | Requirement | Method | Unit |
|---|---|---|---|
| L1 | Motion tokens exist with identical names and values on web and mobile | unit test + review | LI-1 |
| L2 | No literal durations or curves remain in touched call sites | grep in review | each |
| L3 | iOS Reduce Motion is read and observed live | simulator toggle | LI-1 |
| L4 | Web `prefers-reduced-motion` gives the reduced behaviour of 02 §5 | DevTools emulation | LI-1 |
| L5 | Motion Calm stops ambient motion only; Minimal equals reduced | runtime | LI-1/LI-9 |
| L6 | Loom state follows 01 §4.2 for ask: receiving → waiting → streaming → success | adapter test + recording | LI-2 |
| L7 | Stop gives interrupted (no error colour, no error haptic) | adapter test + device | LI-2/LI-3 |
| L8 | Connection loss gives failed with retry copy | network offline test | LI-2 |
| L9 | Story generation adds one frame per real page/scene; success only on `reply.ready` | adapter test + recording | LI-2/LI-7 |
| L10 | No timer advances any progress text (F-04 retired) | code review + test | LI-2 |
| L11 | State text announced once per state (VoiceOver, web screen reader) | VoiceOver on simulator; NVDA/VoiceOver web | LI-2 |
| L12 | Loom paused when hidden, offscreen, backgrounded | trace shows no rAF | LI-2 |
| L13 | Loom collapses while reading | recording | LI-6 |
| L14 | Haptic map matches 03 §3 exactly; no haptic per streamed part | unit test | LI-3 |
| L15 | Haptics felt correctly on a physical iPhone | developer checklist | LI-3 |
| L16 | Haptics off in Settings silences all | device | LI-3 |
| L17 | Web runs without any haptic call or error | console check | LI-3 |
| L18 | Sign-in motion keeps every UI-22 behaviour (no Verify button, cooldown, errors) | 03A matrix rows | LI-4 |
| L19 | Clerk configuration unchanged | diff review | LI-4 |
| L20 | Greeting by first name and local time; no name → neutral | unit + runtime | LI-5 |
| L21 | Continue card opens the stored story at the stored scene | runtime | LI-5 |
| L22 | Continue record dropped on 403/404 and cleared on sign-out/toggle | runtime | LI-5 |
| L23 | Subjects from the fixed table only; no network call added | unit + network inspection | LI-5 |
| L24 | Covers stable per project, change on rename, readable titles | unit + visual | LI-5 |
| L25 | Empty state as 04 §5 | visual | LI-5 |
| L26 | Viewer and Outsider see only what they could before | Clerk test accounts | LI-5 |
| L27 | Streaming parts fade in without delaying text | trace | LI-6 |
| L28 | Quiz feedback: right/not-quite, no shake, explanation reveal | runtime + visual | LI-6 |
| L29 | AC.01 behaviour unchanged (quiz gate, follow-ups, provider cap) | AC.01 tests | LI-6 |
| L30 | Board camera tween per scene; cut under reduced motion | recording | LI-7 |
| L31 | Story document contract and persistence unchanged | canvas-core tests | LI-7 |
| L32 | Studio preview sweep and apply settle; C3 plans and saves unchanged | C3 suites + recording | LI-8 |
| L33 | UI-20 one-panel rule and Esc kept with panel motion | runtime | LI-8 |
| L34 | Viewer remains read-only in Studio | Clerk Viewer account | LI-8 |
| L35 | Settings persist per user locally | runtime | LI-9 |
| L36 | Theme transition; instant under reduced motion | recording | LI-9 |
| L37 | Interaction fps budget | trace | LI-10 |
| L38 | Loom draw cost budget | trace | LI-10 |
| L39 | Input latency budget | trace | LI-10 |
| L40 | Mobile startup within budget | timing runs | LI-10 |
| L41 | Web LCP/INP and bundle within budget | Lighthouse + bundle diff | LI-10 |
| L42 | Memory stable over 10 cycles | heap snapshots / Instruments | LI-10 |
| L43 | CPU idle within budget | trace / Instruments | LI-10 |
| L44 | Battery and thermal on a physical iPhone | Energy gauge, developer | LI-10 |
| L45 | Contrast on every surface | automated + manual | LI-10 |
| L46 | Dynamic Type AX sizes and web 200 % zoom | simulator + browser | LI-10 |
| L47 | Keyboard and focus order through all prioritised screens | browser | LI-10 |
| L48 | Android parity | — | BLOCKED |

## 5. Risks

| Risk | Mitigation |
|---|---|
| Visual regression across many screens | units are small; before/after recordings; one direction only |
| JS-thread jank on mobile from the Loom | Skia picture pattern, 30 fps ambient cap, pause rules; Reanimated only by separate approval |
| Overuse of motion over time | the "do not animate" list in 02 §3 and the haptic map in 03 §3 are closed lists changed only by spec |
| Glass cost on web | solid fallback (05 §4) |
| Conflicts with PRs #74/#75 | separate files; the shared index and tracker rows are additive; UI-22 is referenced, not edited |
