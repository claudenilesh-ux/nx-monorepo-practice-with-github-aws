# V3.01.06 — Accessibility, roadmap and acceptance

**Status:** DRAFT 17 December 2026; updated 18 December 2026 after the independent review of PR #76 (r26). Implementation items L1–L48 are NOT RUN. Prototype checks L49–L53 were run on the UI-23 prototype (results in §4). The visual reference for every item is [UI-23](../../ui-design/contracts/UI-23.md) revision 25.

## 1. Accessibility requirements

| Area | Requirement |
|---|---|
| Reduced motion | as in 02 §5, on web and iOS; the stricter of the system and app settings wins |
| Screen readers | the Loom and covers are hidden from assistive tech; state text is announced once per state change (not per part); quiz results, sign-in status and "Saved" are live regions; shared-element ghosts are `aria-hidden` and removed after the move |
| Focus and keyboard (web) | each moving element keeps focus order; focus moves to the new screen's heading after a push; nothing receives focus while it animates out; visible focus ring (`#2463eb`, 3 px, offset 3) on pills, options, segments and switches; Esc closes panels as UI-20 |
| Dynamic Type (iOS) and zoom (web) | display type scales up to the iOS AX sizes with line wrapping (no `adjustsFontSizeToFit` on reading text); layouts reflow at 200 % web zoom without horizontal scroll at 390 px |
| Contrast | body text ≥ 4.5:1 and large display ≥ 3:1 on every surface, including over glass and over covers (scrim required); thin display weights (C 200, A 300) are only allowed at ≥ 34 pt |
| Transparency | glass panels (UI-23 §3.1) take the solid fill when the system asks to reduce transparency or the platform has no backdrop blur; text contrast is measured on the glass as rendered, over the busiest part of the backdrop or picture |
| Touch targets | ≥ 44×44 pt (pills 52, icons 44, segments 40 inside a 48 track) |
| No blocking | no animation delays an essential action; Send, Stop, Continue, Apply and Back are usable during any transition; no input is ignored while a transition runs |
| Flashing | nothing flashes more than 3 times per second; the success "knot" brightens once |
| Haptics | never the only feedback; a setting to turn them off (03) |
| Reading | decorative motion pauses while the person reads, scrolls, selects, types, or draws on the board or Studio stage (UI-23 §4.6, 01 §4.4) and stops while text is read aloud; long answers keep 16 px body text, 1.6 line height and a 45–75 character line (36 em cap on wide screens) |
| Icons and labels | navigation and action controls keep a recognisable icon or visible label and an accessible name (UI-23 §3.4); restyling never removes one |

## 2. Definition of Done (feature)

A unit is done when its functional DoD and visual DoD both pass with evidence, its performance budgets pass (05 §2), accessibility items that apply pass, the haptic checklist passes on a physical iPhone where haptics are involved, and the developer accepts it. Functional and visual DoD are reported separately (visual workflow rule 6).

## 3. Phased roadmap

Each unit has its own approval, branch, draft PR to `dev`, CI, independent review and developer acceptance. No unit starts before LI-0 is approved.

| Unit | Scope | Depends on | Design reference | Architecture note | Key tests | Performance | Haptics | Recordings |
|---|---|---|---|---|---|---|---|---|
| LI-0 | This specification, UI-23 direction choice | — | UI-23 V01 | — | — | — | — | the 5 prototype recordings |
| LI-1 | The shared design foundation (02 §8): Clear Glass colour tokens, glass materials, type and semantic colours, motion tokens, reduced motion and reduced transparency, reversible rollout behind one switch. **No** Flow backdrop, haptics or personal home | LI-0 approval and the developer's explicit go-ahead | UI-23 §2–§3, 02 §2, §5, §8 | tokens in `libs/design-tokens` + `theme.ts`; canvas, export, Clerk and legacy editor pinned (02 §8.3) | token unit test; canvas and export colour snapshots unchanged; saved documents unchanged; auth and permission suites green; existing suites green | startup baseline | — | before/after of every V2 screen, light and dark |
| LI-2 | (Backdrop part removed 22 Dec 2026, UI-23 §4.0) State adapter in `canvas-core` (01 §4.2); Flow backdrop (UI-23 §4) on web (canvas 2D) and mobile (Skia); reading pause; replace the timer steps (F-04) in chat on both platforms | LI-1 | UI-23 states sheet | pure `loomState(session)`; renderer per platform | adapter tests for every row of 01 §4.2 (incl. interrupted vs failed); no `setInterval` in Waiting/Working | Loom draw cost, ambient cap, pause rules | — | chat ask, stop, fail |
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
| L13 | Decorative motion pauses while reading, scrolling, selecting, typing and drawing (UI-23 §4.6) | runtime check + recording | LI-2/LI-6 |
| L14 | Haptic map matches 03 §3 exactly: no haptic per keystroke, per code digit or per streamed part; one haptic per user action (quiz answer gives one, not selection plus result); user save and background autosave distinguished | unit test | LI-3 |
| L15 | Haptics felt correctly on a physical iPhone (mandatory; simulator evidence is not accepted) | developer checklist | LI-3 |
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
| L45 | Contrast on every surface over the whole animated cycle | automated sweep (as L49) + manual | LI-1, LI-2, LI-10 |
| L46 | Dynamic Type AX sizes and web 200 % zoom | simulator + browser | LI-10 |
| L47 | Keyboard and focus order through all prioritised screens | browser | LI-10 |
| L48 | Android parity | — | BLOCKED |

**Prototype checks (r26, 18 December 2026, UI-23 prototype with `?dir=a&improved=1&mono=1`, headless Chrome on the developer's Mac).** These validate the contract before implementation; they do not replace L1–L48 on the real build.

| ID | Requirement | Method | Result |
|---|---|---|---|
| L49 | Text contrast ≥ 4.5:1 (≥ 3:1 for large text) over the whole animated cycle | text made transparent, backdrop driven through sweep, waiting, streaming, success and idle (about 25 frames per screen); every text box measured against every frame (10th percentile of its pixels); 10 screens × light/dark × phone 390 × 844 / desktop 1440 × 900 | **PASS after corrections.** r25 values: 97 of 572 boxes failed (faint and muted text on see-through glass over the black body or lime, placeholders, the subject-card title over a pale card top, a scene counter on the backdrop edge). Fixes (UI-23 §2, §3.2, §4.4): muted `#53565c`, faint = muted, muted placeholders, ink scene counter, keep-out for text on glass widened to 56 px, title scrim. Re-run: 8 of 504 after the first round; 0 of 354 on the affected screens after the second. Only exemption: the disabled "Open the board" button during story generation (WCAG 1.4.3 inactive control). Evidence: 23a–e |
| L50 | Keyboard order, visible focus, named controls | Tab through home, chat, quiz, sign-in, settings, desktop home and Studio; read the accessibility tree | PASS: every stop reached in visual order with the 3 px ring; 0 unnamed controls; project rows are buttons; rail items have icons and visible labels. Evidence: 22a, 22b |
| L51 | Reflow and large text | 320 px width; desktop at 200 % zoom (720 × 450) | PASS: no horizontal scroll, 0 clipped elements; desktop falls back to the phone layout below 768 px. Evidence: 22c–e. iOS Dynamic Type AX sizes: NOT RUN (LI-1 on the simulator) |
| L52 | Reduced motion and reduced transparency | `?reduced=1`, `?solid=1`, `prefers-reduced-transparency` CSS | PASS on the prototype: cross-fades only, still backdrop; opaque glass with the same contrast. Evidence: 22f–h, reduced-motion journey |
| L53 | Reading pause and long answers | scroll, typing and a board touch during streaming; compare backdrop frames; measure the answer paragraph | PASS: backdrop held its frame through the 6 s hold for all three triggers and resumed after; answers 16 px / 1.6, 41 characters per line (phone) and 69 (desktop, was 86). Evidence: 23e |

## 5. Risks

| Risk | Mitigation |
|---|---|
| Visual regression across many screens | units are small; before/after recordings; one direction only; LI-1 behind one reversible switch |
| Shared tokens leak into saved diagrams or exports | canvas roles and export palette pinned to today's values with snapshot tests (02 §8.3, BLOCKING item) |
| JS-thread jank on mobile from the Loom | Skia picture pattern, 30 fps ambient cap, pause rules; Reanimated only by separate approval |
| Overuse of motion over time | the "do not animate" list in 02 §3 and the haptic map in 03 §3 are closed lists changed only by spec |
| Glass cost on web | solid fallback (05 §4) |
| Conflicts with PRs #74/#75 | separate files; the shared index and tracker rows are additive; UI-22 is referenced, not edited |
