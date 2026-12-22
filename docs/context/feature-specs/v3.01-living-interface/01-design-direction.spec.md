# V3.01.01 — Design direction, audit and the Loom

**Status:** DRAFT 17 December 2026; D-1 APPROVED 17 December 2026 (A Clear Glass); D-2 approved in principle 18 December 2026; reconciled with the PR #76 review on 18 December 2026. Visual contract: [UI-23](../../ui-design/contracts/UI-23.md) canonical revision 25, the only authoritative visual source. Source references below were taken at `d02cabd`; `dev` at `e7945b5` has no change under `apps/` or `libs/` since then, so every reference still holds.

## 1. Purpose

This unit records why the current experience feels static, with evidence. It also sets out what the developer's references teach, three original directions with their strengths and trade-offs, a recommendation, and the Loom: the signature graphic whose states follow real application events.

## 2. Audit of the current experience

**Method.** Source read at `dev` `d02cabd` (web: `apps/next-app/src/app/ui-v2`, `libs/canvas-web/src/lib`, `libs/design-tokens/src`; mobile: `apps/mobile/src`). The screens are runtime captures already committed on `dev`. All were taken from the running apps, not mock-ups: mobile [UI-21 V01/V02](../../ui-design/contracts/UI-21.md) (iPhone 17 Pro simulator, Expo Go SDK 58), web Studio `creator-first/c3-evidence/ui20-*.png` (UI-20 as merged in PR #69), and web chat `v2.03-magic-canvas/06-evidence/cmp-UI-12-V02-*.jpg`. No fresh signed-in capture was taken in this spec unit. Each implementation unit records its own before and after recordings (06 §3).

| # | Finding | Evidence (screenshot) | Source reference |
|---|---|---|---|
| F-01 | **Abrupt screen changes.** Mobile screens swap with no transition except the sidebar pager. Web V2 routes and Studio panels switch instantly (UI-20 panels have no enter or exit motion). | [UI-21 02 projects](../../ui-design/mocks/UI-21-V01-02-projects.png) → [04 story board](../../ui-design/mocks/UI-21-V01-04-story-board.png); `c3-evidence/ui20-01…04` | `apps/mobile/src/app.tsx:316-373` (only the sidebar pager animates); `apps/next-app/src/app/ui-v2/workspace.css`, `canvas-workspace.css`, `v2.css`: 0 `transition` rules; `creator-studio.css`: 1 |
| F-02 | **Missing interaction feedback.** The mobile app has no haptics anywhere. Press states change opacity only. Save, apply, a correct answer and send have no confirmation motion. | [UI-21 V02 08 applied/saved](../../ui-design/mocks/UI-21-V02-08-studio-applied-saved.png) | `grep -r "Vibration\|Haptics" apps/mobile/src` → none; `apps/mobile/package.json` has no haptics module |
| F-03 | **Generic loading indicators.** System spinners show for applying, saving, planning, settling, history and members. | [UI-21 V02 05 preview](../../ui-design/mocks/UI-21-V02-05-studio-preview-after.png) | `apps/mobile/src/studio.tsx:120, 241, 242, 276`; `history.tsx:102, 110`; `projects.tsx:102, 161`; `auth.tsx:40`; web `creator-studio.css:195-196` (`v2-studio-spin`) |
| F-04 | **Fabricated progress.** The "Preparing your lesson" step list advances on a 2.6 s timer, not on events. Its last step waits ("Almost there") until the lesson arrives. This contradicts "drive states from actual events". | [06-evidence cmp-UI-12-V02-streaming](../v2.03-magic-canvas/06-evidence/cmp-UI-12-V02-streaming.jpg) | web `libs/canvas-web/src/lib/Waiting.tsx:7-12` (`STEP_MS = 2600`, `setInterval`); mobile `apps/mobile/src/chat.tsx:27, 305-308` (same 2600 ms interval) |
| F-05 | **Inconsistent animation behaviour.** Each call site picks its own duration and curve (90, 200, 220, 250, 420, 800 and 1400 ms; cubic, quad, ease; springs 16/160). There are no shared tokens, and `LayoutAnimation` runs on iOS only. | — | `apps/mobile/src/splash.tsx:75-80`; `chat.tsx:50, 52, 127, 309`; `app.tsx:131`; web `Tutor.tsx:153, 160, 191-200` |
| F-06 | **No reduced-motion handling on mobile.** Web honours `prefers-reduced-motion` in 4 places. The mobile app never reads the iOS Reduce Motion setting, so the splash rise, the chat pulse loop and the board camera all run regardless. | — | web `libs/design-tokens/src/v2.scss:185-187`, `creator-studio.css:160, 275`, `Tutor.tsx:201`, `Whiteboard.tsx:105-106`; mobile: `grep -r "isReduceMotionEnabled\|AccessibilityInfo" apps/mobile/src` → none |
| F-07 | **Excessive card-based layouts.** Projects are a stack of identical white cards. Chat suggestions are cards, and Settings is cards inside cards. Everything has the same visual weight. | [UI-21 02](../../ui-design/mocks/UI-21-V01-02-projects.png), [05 chat](../../ui-design/mocks/UI-21-V01-05-chat.png), [07 settings](../../ui-design/mocks/UI-21-V01-07-settings.png) | `apps/mobile/src/projects.tsx` (`SectionList` rows as cards), `settings.tsx:98-120` |
| F-08 | **Weak typography and hierarchy.** Text uses one weight band (600–700) at 15–22 pt, so titles and metadata compete. The display serif already shipped in the tokens (Instrument Serif) is unused outside the board. | [UI-21 02](../../ui-design/mocks/UI-21-V01-02-projects.png), `ui20-01` | `libs/design-tokens/src/v2.scss:15-29` (Instrument Serif, Plus Jakarta Sans variable 200–800 available) |
| F-09 | **Nothing personal.** Projects show the account e-mail and dates. There is no greeting and no "continue where you left off". A biology lesson looks the same as a system design story. | [UI-21 02](../../ui-design/mocks/UI-21-V01-02-projects.png) | `apps/mobile/src/projects.tsx` header; web projects panel in `workspace-shell.tsx` |
| F-10 | **Strong assets already exist and can be reused.** Mobile has native-driver `Animated` (sidebar pager, splash, voice level), Skia picture recording per frame with `requestAnimationFrame` (board), `expo-blur` and `AppState` listeners. Web has a rAF camera that freezes under reduced motion, CSS variables and a `--motion-sidebar` token. The splash intro slides are the one place that already feels alive. | [UI-21 03 intro](../../ui-design/mocks/UI-21-V01-03-intro.png) | `apps/mobile/src/board.tsx:70-154` (Skia rAF), `splash.tsx:69-111`, `app.tsx:89, 211` (`AppState`), `libs/canvas-web/src/lib/Whiteboard.tsx:105-139` |

**Opportunities for meaningful personalisation** (detail in 04): a greeting by first name and local time, "continue" from the person's own last opened project and scene, subject-aware covers built from project titles and story styles that already exist, empty states that invite a first question, and preferences the person controls.

## 3. Reference analysis and directions

### 3.1 What the references show (inspiration only)

The developer supplied six still images and two screen recordings on 17 December 2026. They are not committed: they are third-party work, used for principles only. Both recordings were viewed frame by frame (12 frames each).

- **Stills:** frosted glass panels over soft gradients, large light-weight display type paired with small bold words, pill buttons and round icon buttons, one abstract organic graphic per screen as the emotional centre, generous spacing and few cards.
- **Recording 1 (6 s):** a stacked list of rich tiles. Tapping one grows it into a full-screen page (a shared-element transition) with a personal "Good Morning" layout, and back reverses the motion.
- **Recording 2 (42 s):** iridescent frosted surfaces. A card branches into connected child cards along visible threads, and an image card expands to full screen. It also shows a personal greeting ("Good morning, …") on a soft colour field and a dark map of connected nodes.

**Principles taken:** depth from translucency, one expressive graphic per screen, big light type with one emphasised word, pills, motion that preserves continuity (shared elements, branching threads) and a personal greeting. **Not taken:** any layout, logo, illustration, colour set or copy from these works, photography-led cards and 3D renders.

### 3.2 Direction A — Clear Glass (APPROVED, D-1; final form in UI-23 revision 25)

A clean white ground with only a trace of warmth, a few saturated orbs (pink, orange, indigo, lime) blurred behind frosted white glass panels, and punchy contrast: black pills, one electric-lime highlight (`#d4f55a`) per region, flat covers (r6: one solid shape on a light tile, no gradients, no line drawings), and the AI state shown only by the soft full-screen Flow gradient (02 §2.8; r9 removed the orb and dots). Display type is Plus Jakarta Sans 300 in soft graphite with one word at 700 in ink. **History (17 December 2026):** r2 recoloured A to a rosy-sand reference ("Rose Porcelain"), r3 added glass panels, and r4 replaced the cream palette after the developer found it dull, keeping the glass (02 §2.5, §2.6).
Mocks: `UI-23-V01-a-porcelain-01…09`, dark home and chat `02b` and `03e`, desktop `10` and `11`. Recording: `UI-23-V01-a-porcelain-journey.webm` (history, archived at tag [`ui-23-history-r26`](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/tree/ui-23-history-r26/docs/context/ui-design/mocks)).

- **Strengths:** it keeps the current type (Plus Jakarta Sans) and token roles, so web and mobile change by new values for the same roles (02 §2.5) rather than a rewrite. It gives the best reading comfort for long answers. Light and dark both come naturally, and glass can fall back to solid surfaces where blur is expensive.
- **Trade-offs:** glass and blur cost GPU time on older phones and on web (05 §4 sets a fallback). It is quieter than C, so the Loom carries most of the personality. If the Loom and the type are not done well, it risks looking like other "glass" apps.

### 3.3 Direction B — Atelier Weave (not chosen; history only)

Warm paper and ink. Display type is Instrument Serif with italic accent words, and hairline rules replace cards. The palette is terracotta, ochre and sage, and the Loom becomes thick stitched ribbons with an over-under pattern.
Mocks: `UI-23-V01-b-atelier-01…09`, desktop `10`. Recording: `UI-23-V01-b-atelier-journey.webm` (history, archived at tag [`ui-23-history-r26`](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/tree/ui-23-history-r26/docs/context/ui-design/mocks)).

- **Strengths:** it is the most distinctive and "crafted". It solves the card problem (F-07) most completely. The serif is already in the token package, and with no blur it is the cheapest to render.
- **Trade-offs:** it is furthest from today's look, which means a bigger visual migration and more regression surface. The serif display needs careful Dynamic Type handling. The editorial tone may feel less like an AI tool, and the dark theme (espresso) is less proven.

### 3.4 Direction C — Night Loom (not chosen; history only)

Deep ink with luminous, additive threads and node points, like a constellation of connected ideas. Display type is a thin 200 weight with one gradient word, on dark glass.
Mocks: `UI-23-V01-c-night-01…09`, desktop `10`. Recording: `UI-23-V01-c-night-journey.webm` (history, archived at tag [`ui-23-history-r26`](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/tree/ui-23-history-r26/docs/context/ui-design/mocks)).

- **Strengths:** it is the most expressive and the closest to "a piece of art". The AI identity is unmistakable, and glow reads well in the dark.
- **Trade-offs:** dark-first conflicts with the paper-like board, which stays light (UI-21 rule "the whiteboard itself stays light"). Thin type at small sizes fails contrast more easily. Additive glow is the most expensive to draw and the most likely to distract during reading.

### 3.5 Recommendation

**Decided (D-1, 17 December 2026):** A Clear Glass, in the form fixed by [UI-23](../../ui-design/contracts/UI-23.md) revision 25. B's lesson stays as a rule: fewer cards, hairlines and type carry hierarchy.

> SUPERSEDED (kept as history): the r4 recommendation to use C's luminous thread rendering as the dark-theme Loom, and the optional serif greeting. Line and thread graphics were dropped in r6; the dark theme is the white-fog and lime backdrop of UI-23 §4.

## 4. The Loom

> **Rendering is superseded, states are not (r25).** The state machine in §4.2 (D-2, approved in principle) is what the product implements. Its picture is one short status text; the Flow backdrop's mood that used to accompany it was removed on 22 December 2026 (UI-23 §4.0). The thread band described in §4.1 and in the "Visual" column of §4.2 is design history (UI-23 §6) and is **not** a requirement.

### 4.1 Form (SUPERSEDED rendering, history)

The Loom is an abstract band of 7 to 13 threads, depending on the direction and size, drawn procedurally. Each thread is a smooth curve with parameters for amplitude, speed, convergence, twist and spacing. The parameters ease toward the current state's targets with the `standard` spring (02 §2.3).

It appears as a hero on sign-in and Home, as a 76 px band above the conversation, as a 120 px band during story generation, as a thin strip under a quiz, and as a 3 px line while the person reads (4.4). It never covers text and never takes focus.

### 4.2 States and the real events that drive them

The state is a pure function of session state that already exists. No timer may change a state. The event sources below are the current code paths in `libs/canvas-core/src/lib/session.ts` at `d02cabd`, shared by web and mobile.

| State | Visual | Enters on (actual event) | Leaves on |
|---|---|---|---|
| idle (ready) | slow breathing on a 6 s cycle; static under reduced motion | no request in flight (`busy === false`) and the screen is shown | any request starts |
| receiving | threads gather toward the composer (~400 ms) | `ask()` or `createStory()` pushes the user message and sets `busy = true` (`session.ts:375-379`, `398-403`) | the first response line arrives, or 650 ms pass with none (then waiting). This is a visual settle, not a progress claim |
| waiting | a slow braid at the centre; no percentage, no step list | the request is open and no part has arrived yet | the first `cleanPart` (ask, `session.ts:382`) or the first staged step (`show()`, `session.ts:411-419`) |
| streaming | the shuttle moves one pass **per received part**, leaving woven rows behind it | each `reply.parts.push(…)` + `changed()` (ask) | `busy = false` |
| generating | threads open one frame **per new page or scene** of the story | the first `show()` stages the draft; each new shot title (`at > page`, `session.ts:415`) adds a frame | `busy = false` |
| success | threads converge, knot once and settle (≤ 700 ms), then return to idle | `busy = false` with parts and no `problem` (ask), or `reply.ready = true` (story, `session.ts:460`) | automatic return to idle |
| interrupted | threads go slack and still in a neutral colour, with no error colour and no error haptic | the person pressed Stop: `abort.signal.aborted`, message "Stopped." (`session.ts:383, 408`) | the next request |
| failed | slack threads with one frayed thread in the error colour; the copy explains and offers a retry | `reply.error = true`, or `problem` is set with no parts ("Connection lost…", refusals) (`session.ts:384-385, 463-465`) | the next request |

Other surfaces use the same states with their own events:

- **Sign-in:** `waiting` while Clerk verifies the code, `success` when the session is created, `failed` on a mapped error. The UI-22 copy is unchanged.
- **Studio:** `waiting` while an edit plan is requested, and `success` when the edit is applied and saved (the C3 events in `studio.tsx` and `studio-edit.tsx`).
- **Quiz:** `success` on a correct answer only.

**Retired:** the timer step lists (F-04). If words are needed while waiting, they state facts that are true ("Thinking", "Answering", "2 scenes ready"), never a guessed stage.

### 4.3 Accessibility of the states

The Loom is decorative (`aria-hidden`, `accessibilityElementsHidden`). Its meaning is always repeated in one short live text: `role="status"` (polite) on web, and `accessibilityLiveRegion="polite"` or `AccessibilityInfo.announceForAccessibility` on mobile. The text is announced when the state changes, not per chunk. Colour is never the only signal: failed shows a frayed shape and text as well.

### 4.4 Unobtrusive while reading

Decorative motion pauses while the person reads or works (UI-23 §4.6, the r26 reading pause): the backdrop holds its last frame for 6 s after any scroll, text selection, typing, or touch on the board or Studio stage, and stops entirely while text is read aloud, in the Calm and Minimal settings and under Reduce Motion. State changes still show (a still picture of the new mood and the status text). Measured on the prototype: see 06 §4 L13.

## 5. Visual contract

- UI ID / revision: UI-23 / V01, **canonical revision 25** (r26 added accessibility fixes to the prototype only)
- Canonical PNG and recordings: the `UI-23-V01-a-porcelain-20*`, `-21*` and `-22*` files listed in UI-23 §1; everything else under `UI-23-V01-*` is history (asset proposal: 05 §6)
- Contract: `docs/context/ui-design/contracts/UI-23.md`
- Source: `docs/context/ui-design/previews/UI-23-V01-living-interface.html`
- Approval: D-1 APPROVED 17 December 2026: **A Clear Glass** as shown in UI-23 revision 25. B and C were not chosen; their mocks predate the glass work and are kept for history only.
- Viewports: phone 390×844 and desktop 1280×800. Each implementation unit adds tablet 768×1024 and desktop 1440×900, per the visual workflow rules.
