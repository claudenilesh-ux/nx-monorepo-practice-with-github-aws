# V3.01.02 — Motion design system

**Status:** motion tokens (§2.1–2.4) APPROVED IN PRINCIPLE 18 December 2026 (D-3); spec DRAFT for final approval. Visual reference: [UI-23 revision 25](../../ui-design/contracts/UI-23.md), the only authoritative visual contract. Implementation not authorized.

## 1. Principles

1. **Motion explains.** It shows where something came from, what changed, or what the system is doing. Decoration alone is not a reason to move.
2. **Short and interruptible.** Micro-interactions take 90–240 ms, and nothing blocks input. A newer gesture or event always cancels an older animation.
3. **Few moving things at once.** No ambient element behind a screen (the Flow backdrop was removed 22 Dec 2026, UI-23 §4.0), and at most one choreographed group at a time.
4. **The same on both platforms.** Web and mobile use the same token names and values, so the product feels like one.
5. **Respect the person.** Reduced motion and the app's Motion setting are honoured everywhere (§5).

## 2. Tokens

The tokens are proposed for `libs/design-tokens` (SCSS custom properties in `v2.scss`, values exported from `tokens.ts`) and mirrored as plain numbers in `apps/mobile/src/theme.ts` (new `M` export). The token names are the contract.

### 2.1 Duration

| Token | Value | Use |
|---|---|---|
| `dur-instant` | 90 ms | press scale, toggle knob start, colour of a pressed control |
| `dur-quick` | 160 ms | exits, tooltips, chips, small fades |
| `dur-standard` | 240 ms | panels, segmented controls, inline expansion |
| `dur-gentle` | 360 ms | screen enter, staggered lists, explanation reveal |
| `dur-scene` | 520 ms | shared-element moves, board camera, Studio before/after sweep |
| `dur-ambient` | 6000 ms | reserved; the backdrop uses the values in §2.6 |

### 2.2 Easing

| Token | Curve | Use |
|---|---|---|
| `ease-standard` | `cubic-bezier(.2, 0, 0, 1)` | moves that start and end on screen |
| `ease-enter` | `cubic-bezier(.16, 1, .3, 1)` | things arriving (decelerate) |
| `ease-exit` | `cubic-bezier(.4, 0, 1, 1)` | things leaving (accelerate, always shorter than the enter) |
| `ease-emphasized` | `cubic-bezier(.3, 0, 0, 1.15)` | small overshoot for toggles and selection knobs only |

### 2.3 Springs (mobile `Animated.spring`; web approximated by the curves above)

| Token | damping / stiffness / mass | Use |
|---|---|---|
| `spring-snappy` | 22 / 260 / 1 | press release, knobs, chips |
| `spring-standard` | 24 / 180 / 1 | sheets, cards |
| `spring-gentle` | 18 / 140 / 1 | hero and shared-element settle |

These replace today's ad hoc spring (16/160 in `splash.tsx:79`).

### 2.4 Distance, opacity, stagger

- Distance `move-xs` 4, `move-sm` 8, `move-md` 16 and `move-lg` 32 (px or pt). Screen enter uses `move-md` and exit `move-sm`. Nothing travels more than `move-lg` unless it is a shared element.
- Opacity: enter from 0, never animate to less than 0.4 for content that stays visible, and a disabled control uses 0.4 (static).
- Stagger `stagger` 40 ms per item, at most 6 items (240 ms total). Later items appear without delay.

### 2.5 Colour, glass, cards and backdrop (canonical: UI-23 revision 25)

The final approved values live in one place: [UI-23](../../ui-design/contracts/UI-23.md) §2 (colour tokens), §3 (glass, subject cards, type, controls) and §4 (the still page ground). This spec does not repeat them, so there is one source of truth. The design history r2 to r25 that led there (Rose Porcelain, white orbs, the silk Loom, the Aura, coloured Flow, studio light, teal) is kept in Appendix A, marked superseded.

### 2.6 Motion values used by the backdrop

| Value | Final |
|---|---|
| *all backdrop rows below, down to "Animated background off"* | **superseded 22 Dec 2026:** the backdrop, Motion "Calm" and the switch are removed (UI-23 §4.0) |
| screen-change sweep | 2.4 s, sine-shaped energy bump |
| mood easing | time constant 1.2 s |
| drift | (0.25 + 0.9 × energy) ÷ 3 per second |
| idle rest | holds still after 10 s idle (**superseded 20 Dec 2026**: the sign-in and Home shader drifts continuously, UI-23 §4.8) |
| reading pause | holds still for 6 s after scroll, text selection, typing or a board or Studio-stage touch (r26) (**superseded 20 Dec 2026**: no backdrop remains on the reading screens, UI-23 §4.8) |
| where | **20 Dec 2026, developer decision:** sign-in / sign-up and Home only; every other screen the static ground (UI-23 §4.8) |
| Calm | **20 Dec 2026:** the drift at 35 % speed (was: still) |
| Animated background off | **20 Dec 2026:** one still frame, no loop, whatever the Motion setting |
| screen entrance | fade + 16 px rise from `blur(10px)` over `dur-scene`; exit into `blur(8px)` over `dur-standard`; blur only for the length of the transition |
| reduced motion | 120 ms crossfades, no blur, no movement |

## 3. Patterns

| Pattern | Spec |
|---|---|
| Screen push and pop | The new screen rises `move-md` and fades in over `dur-gentle` `ease-enter`. The old one fades out over `dur-quick` `ease-exit`. Web: View Transitions API where it is supported (same-document), with a CSS class fallback. Mobile: the existing pager and modal containers get the same values. |
| Shared element (cover → chat or board) | FLIP over `dur-scene` `ease-standard`: the tapped cover grows into the destination band and dissolves. Only one shared element per transition. |
| Panels and sheets (UI-20 rail panels, mobile sheets) | Slide `move-lg` + fade over `dur-standard`. On the phone, the scrim fades over `dur-quick`. |
| Lists | Stagger as in §2.4, only on first appearance of a screen, never on refresh or on sort. |
| Press | Scale to 0.97 over `dur-instant`, release with `spring-snappy`. |
| Streaming text | Each received part fades in (opacity 0 → 1 with a 2 px blur, `dur-gentle`). Words never "type" letter by letter. |
| Canvas camera (board navigation) | One camera tween per scene change over `dur-scene` `ease-standard`. This replaces jumps where the session changes `focus`. The existing exponential follow (`Whiteboard.tsx:114`) stays for live drawing. |
| Studio preview | The before/after reveal is a left-to-right clip sweep over `dur-scene` with a thin seam. Apply shows a check and "Saved" in place, with no full-screen overlay. |
| Theme change | A clip reveal from the control (web View Transitions; mobile a snapshot crossfade over `dur-standard`). Under reduced motion it is an instant swap. |

**Do not animate:** text content after it has arrived, numbers in reading flow, table and list re-sorts, scroll position (except "jump to latest"), error messages (they appear at once), anything while the person is dragging on the canvas.

## 4. Choreography per prioritised surface

| # | Surface | Motion (see the journey recordings) |
|---|---|---|
| 1 | Passwordless sign-in (UI-22 layout) | Backdrop idle. Continue starts `receiving` and the step slides `move-lg`. Code cells lift 2 px as they fill. While Clerk verifies, the backdrop mood is `waiting`, then `success`. Home enters with a stagger. No Verify button (UI-22 rule kept). |
| 2 | Home and Projects | The greeting rises. The continue cover grows into chat on tap (shared element). Projects are a typographic list with covers, staggered once. |
| 3 | AI chat and streaming | The backdrop mood and the status text follow the AI states. Parts fade in. The Stop button replaces Send while busy. Next actions rise after success. The backdrop holds still while the person reads (reading pause). |
| 4 | Explanations and quizzes | Selection moves the marker (`dur-quick`). The result shows the right answer with a check, and a wrong answer gets a neutral warning outline, never a shake. The explanation rises over `dur-gentle`. |
| 5 | Visual story generation | The backdrop mood is `generating`. Each real scene adds a frame that fades and scales from 0.94 over `dur-scene`. "Open the board" enables on `reply.ready`. |
| 6 | Board navigation | Camera tween per scene, with a progress track that grows to the scene index. The focus ring moves with the camera. |
| 7 | Studio | Rail panels as UI-20 (§3 panel pattern), the preview sweep, then apply (`waiting` → `success`) and "Saved". The scene switcher crossfades the stage over `dur-standard`. |
| 8 | Settings and theme | The segmented knob uses `ease-emphasized`, followed by the theme reveal. Toggles use `spring-snappy`. |

## 5. Reduced motion and the Motion setting

| Setting | Source | Effect |
|---|---|---|
| System Reduce Motion | web `prefers-reduced-motion: reduce`; iOS `AccessibilityInfo.isReduceMotionEnabled()` plus its change event (new on mobile, F-06) | Movement distances become 0. Durations ≤ 120 ms as crossfades. Springs become timing. The backdrop draws its mood as a still picture and updates only when the state changes. No camera glide (cut). No shared-element move (crossfade). Theme is an instant swap. |
| App Motion: Full | default | everything in this spec |
| App Motion: Calm | Settings (04 §6) | The backdrop drifts at 35 % speed (20 Dec 2026; was: still). Feedback and transitions are kept. |
| App Motion: Minimal | Settings | Same as system Reduce Motion, even when the system setting is off |

The stricter of the system setting and the app setting wins. The recording `UI-23-V01-a-porcelain-22-reduced-motion-journey.webm` shows the reduced-motion journey.

## 6. Implementation approach and technology evaluation

| Option | Verdict |
|---|---|
| Web: CSS transitions and keyframes, Web Animations API, View Transitions API (same-document), canvas 2D for the backdrop | **Use.** No new dependency. View Transitions is progressive: browsers without it get the CSS fallback. |
| Mobile: React Native `Animated` with `useNativeDriver: true` (transform, opacity), `LayoutAnimation` (iOS only today) | **Use** for screens, presses, sheets and lists. Already used in `app.tsx`, `splash.tsx` and `chat.tsx`. |
| Mobile: `@shopify/react-native-skia` 2.14.0 (installed) | **Use** for the backdrop and covers, following the board's pattern: record one `SkPicture` per changed frame in a `requestAnimationFrame` loop (`board.tsx:70-154`). No Reanimated is needed for this pattern. |
| `react-native-reanimated` 4 + `react-native-worklets` | **Not now.** It requires the New Architecture and a Babel plugin, and it changes the build. It is a candidate only if LI-2 measurements show JS-thread jank above budget (05 §2) that the native driver cannot fix. It would be a separate dependency approval. |
| Rive, Lottie | **No.** They need authored assets and a runtime for effects drawn procedurally. Reconsider only for an illustrated onboarding, if one is ever requested. |
| WebGL or shaders (web), Skia `RuntimeEffect` shaders (mobile) | **Use (developer decision 20 Dec 2026, UI-23 §4.8)** for the sign-in and Home backdrop: one shared fragment shader, WebGL on the web, SkSL on iOS. Was "Not in V1". No new dependency. |
| three.js or any 3D renderer | **Rejected.** Disproportionate for this feature. |

**Shared code:** a pure `aiState(session)` adapter (spec 01 §4) and the backdrop mood model live in `libs/canvas-core` (platform-free, unit-tested). Renderers live in `libs/canvas-web` (canvas 2D) and `apps/mobile/src` (Skia). Motion tokens live in `libs/design-tokens` and are mirrored in `theme.ts`.

## 7. Acceptance (summary; full matrix in 06)

Tokens exist on both platforms with the same names and values. No call site uses a literal duration or curve after its unit lands (lint check by grep in review). Reduced motion and Calm/Minimal behave as in §5 on web and iOS. Recordings before and after each unit.

## 8. LI-1: the shared design foundation (scope approved in principle, implementation NOT authorized)

LI-1 lays the foundation that every later unit builds on. It starts only on the developer's explicit go-ahead, on its own branch and draft PR to `dev`, independent of V2.03D (legacy retirement) and 03A (passwordless authentication).

### 8.1 In scope

1. **Clear Glass colour tokens** (UI-23 §2) for the V2 chrome roles: web `libs/design-tokens/src/v2.scss` (`[data-ui="v2"]`, dark), the TypeScript mirror `tokens.ts` and its `tokens.spec.ts`, and mobile `apps/mobile/src/theme.ts` (`LIGHT`, `DARK`). New semantic roles: `--text-faint`, `--state-warning`, display-light colour, `--text-on-accent` dark value.
2. **Shared glass materials** (UI-23 §3.1): the glass tokens; one web class each for large glass and small glass in `libs/design-tokens`; the mobile `Glass` component in `apps/mobile/src/ui.tsx` retuned (large) plus a small, non-blurred variant. No new component library.
3. **Typography and semantic colours:** display size, weight and tracking tokens (UI-23 §3.3); Plus Jakarta Sans and Instrument Serif only (already in the repository).
4. **Shared motion tokens** (§2.1–2.4) on both platforms with identical names and values. Call sites are not migrated in LI-1 except where a touched file already uses a motion literal.
5. **Reduced motion and reduced transparency support:** web `prefers-reduced-motion` and `prefers-reduced-transparency` (plus the no-`backdrop-filter` fallback) on the tokens; mobile `useMotion()` reading `AccessibilityInfo.isReduceMotionEnabled()` and `isReduceTransparencyEnabled()` with their change events (F-06). Glass takes `--glass-solid` under reduced transparency.
6. **A reversible rollout:** the Clear Glass values are a second value set beside today's, selected by one switch (web: a `data-look="clear-glass"` attribute on the V2 root, set in one place; mobile: one `LOOK` constant picking the sets in `theme.ts`). Rolling back is one line or a revert of the LI-1 PR; today's values stay in the files until LI-10 integrated acceptance. No data migration, no stored preference.

### 8.2 Out of scope for LI-1 (later units, each separately approved)

The animated Flow backdrop and the AI state adapter (LI-2), haptics and `expo-haptics` (LI-3, D-4), sign-in motion (LI-4), personalised Home, covers and subjects (LI-5), chat, quiz, story, board and Studio motion (LI-6 to LI-8), the Settings controls for Motion, Haptics and personal options (LI-9), and any copy, layout or component restructuring. No new dependency.

### 8.3 Consumer audit of the shared tokens (at `dev` `e7945b5`)

Every consumer of a token LI-1 changes, what it means, and the rule LI-1 must follow. Counts are files that use `var(--name)` (`git grep`, excluding Markdown).

| Consumer | Tokens read | Effect of new values | LI-1 rule |
|---|---|---|---|
| Web V2 chrome: `apps/next-app/src/app/ui-v2/v2.css`, `workspace.css`, `canvas-workspace.css`, `creator-studio.css`, `workspace-shell.tsx` (account button `colorNeutral`) | all chrome roles (`--accent-primary` 19 files, `--bg-surface` 24, `--border-default` 27, `--text-primary` 26, `--text-muted` 22, `--focus-ring` 18) | intended restyle (UI-19, UI-20 screens) | before/after captures of every UI-19 and UI-20 mock state; coral fills that carry white text become the black primary pill, lime only where UI-23 puts the accent (send, one accent pill) |
| **Canvas look**: `libs/canvas-web/src/lib/Whiteboard.tsx` `lookOf()` reads `--canvas-bg`, `--canvas-dot`, `--border-default`, `--learning`, `--bg-surface`, `--text-primary`, `--accent-primary` from the host | node surface, border, ink and accent; edges; selection | **would change diagram colours**, and `Whiteboard.tsx:208` and `:317` write `lookOf(canvas).node.accent` into the stroke of every new connection, which is **saved in the document** | **blocking:** LI-1 gives the canvas its own roles (`--canvas-node-surface`, `--canvas-node-border`, `--canvas-ink`, `--canvas-accent`, `--canvas-edge`) pinned to today's values, and `lookOf()` reads only those. Diagram colours, saved strokes and existing documents stay byte-identical (snapshot test on a saved document and a new connection) |
| Canvas frames and export: `libs/canvas-web/src/lib/frame.ts` uses `tokens.color.light/dark` from `tokens.ts` | text ink in dark frames, frame colours | would change exported frames and videos | `tokens.ts` splits chrome roles from canvas roles; canvas roles keep today's values; `tokens.spec.ts` checks both; export output compared before/after on one story |
| Lesson player: `libs/canvas-web/src/lib/Tutor.tsx` | chrome roles for its controls, `--canvas-bg` | controls restyle; the lesson canvas stays paper | canvas background through the pinned canvas role |
| Legacy editor: `apps/next-app/src/app/editor/*` (`project-canvas.css`, `share-dialog.css`, `version-history.css`, `access-state.css`, `diagram-persistence.css`, `diagram-mapper.ts` edges `var(--accent-primary)`) | chrome roles inside its V2 appearance | would restyle a surface V2.03D is retiring; React Flow edge colours | **not touched:** the legacy editor is excluded from `data-look` (its root does not get the attribute), so its colours, edges and share or permission dialogs are unchanged until V2.03D removes it |
| Clerk: `apps/next-app/src/app/layout.tsx` appearance (`var(--accent-primary)` etc.) on `/sign-in`, `/sign-up` | V1 `:root` values (`_colors.scss`), outside `[data-ui="v2"]` | none | `_colors.scss` and `global.scss` are not edited; no Clerk setting or appearance change in LI-1 (sign-in restyle is 03A/UI-22 plus LI-4) |
| Angular app and shared Angular libraries (`apps/angular-app`, `libs/shared-ui` `uic-*`, `libs/shared-sections` `sic-*`) | V1 `:root` palette | none | not touched, except the scoped `shared-ui` deviation in §8.3.1 |
| Mobile chrome: `apps/mobile/src/theme.ts` `C` (14 files import it); `C.accent` fills in `app.tsx:417`, `board.tsx:576, 578`, `chat.tsx:368, 374, 385`, `history.tsx:141`, `projects.tsx:182, 199`, `splash.tsx:128`, `story.tsx:76`, `studio.tsx:353, 384` | `base`, `surface`, `accent`, `text`, `muted`, `border`, `glass`, `rim`, `inverse` | intended restyle | each `C.accent` fill is classified: primary action → black pill (`inverse`) with white text; send-type or highlight → lime with ink text; progress fills → ink. White text never sits on lime |
| Mobile board and lessons: `board.tsx` Skia drawing, `C.paper` | board paper and story palettes from `canvas-core` | none intended | `paper`, story palettes and the dark-mode board inversion are unchanged; checked on one lesson before/after |
| E-mail (UI-10), server, AI, persistence, permissions | none | none | not touched |

#### 8.3.1 Recorded deviation: `shared-ui` semantic action and focus tokens (approved in principle 18 December 2026)

The developer approved, in principle, a minimal `libs/shared-ui` change, conditional on regression evidence that Angular, the legacy editor and the classic look are unchanged. Scope, all in `libs/shared-ui/src`:

1. `uic-button.styles.ts`: the primary button reads `var(--action-primary, var(--accent-primary))`, `var(--text-on-action, var(--text-on-accent))` and `var(--action-hover, var(--accent-hover))`.
2. Nine controls (`uic-button`, `uic-icon-button`, `uic-input`, `uic-textarea`, `uic-list-item`, `uic-modal`, `uic-profile`, `uic-scroll-area`, `uic-tabs`): the focus outline reads `var(--focus-ring-width, var(--focus-width))` and `outline-offset: var(--focus-ring-offset, <the component's previous offset>)`.

**Why.** `shared-ui` controls render inside V2 (`canvas-tools`, `canvas-history`). Without (1) the V2 primary button becomes lime with ink text instead of the Clear Glass black pill; without (2) the shadow-root controls keep a 2 px ring while 06 §1 requires 3 px with a 3 px offset (Codex review P2 on `1ce1f20`).

**Why it is safe.** Only `[data-ui="v2"]` defines `--action-*`; only `[data-look="clear-glass"]` defines `--focus-ring-width` and `--focus-ring-offset`. Every other host resolves the fallback, which is the previous value. No token is added to `:root`, `_colors.scss` or `global.scss`.

**Regression evidence (LI-1 evidence folder).** Angular app on `dev` `84afd0b` and on the LI-1 branch, focused controls computed inside their shadow roots: identical (`regression/angular-shared-ui.result.txt`). Legacy editor after load, same document, viewport and theme: identical apart from the Clerk avatar image (`legacy-editor-compare.result.txt`). Classic look in V2: `--focus-ring-*` unset, the classic `--action-primary` equals the classic accent `#fc575b`, and the classic rollback capture is pixel-identical (F5).

#### 8.3.2 Token amendments: Clear Glass contrast (approved 18 December 2026, LI-1 review round 3)

Two Clear Glass pairs measured below WCAG AA 4.5:1 for text on the LI-1 build. The developer approved these exact values. Classic is unchanged.

| Role | Look and theme | Was | Now | Ratio before → after |
|---|---|---|---|---|
| `textOnCopilot` / `--text-on-copilot` (new role: text on a copilot fill; Studio AI action, PREVIEW tag) | Clear Glass dark | white (hard-coded `#fff`) | `#0f0f10` | 2.71 → 7.06 on `#a88bfa` |
| `danger` / `--state-error` (also the mobile `error` key) | Clear Glass light | `#d92d20` | `#b42318` | 4.15 → 5.65 on `#eceef0`; 4.23 → 5.75 on `#fdeceb`; 4.83 → 6.57 on white |

`--text-on-copilot` is `#ffffff` in classic (both themes) and in Clear Glass light, so every other consumer keeps today's colour. `tokens.spec.ts` keeps web and mobile in parity and checks both ratios. Classic dark keeps its pre-existing 2.71:1 AI action (classic must not change in LI-1); recorded in `li1-evidence/contrast-findings.result.txt`.

### 8.4 LI-1 Definition of Done (for the later approval)

Token unit tests on both platforms (same names and values; chrome and canvas roles separate); existing suites green (`design-tokens`, `canvas-web`, `canvas-core`, `next-app` UI-V2 specs, mobile tests); a document snapshot proves saved diagrams and new connections are unchanged; before/after captures of UI-19, UI-20, UI-21 and the legacy editor (legacy unchanged); Viewer and Outsider permission checks unchanged; reduced motion and reduced transparency verified on web and the iOS simulator; contrast measured on the real build; rollback demonstrated by flipping the switch. Functional and visual DoD reported separately.

## Appendix A — Design history r2 to r25 (SUPERSEDED, do not implement)

> Kept as reviewed on 17–18 December 2026. Every value below was replaced; the canonical values are in UI-23 revision 25. In particular the thread and silk Loom, the Aura, the lavender/blush/sky/indigo Flow, studio-lit and tinted cards, teal, the 50 % glass fill and six live blur layers are **not** requirements.

#### A.5 (was 2.5) Colour tokens: Clear Glass (r4, developer direction 17 December 2026)

History: r2 sampled a rosy-sand colour reference ("Rose Porcelain"). The developer then rejected it as dull and too cream and asked for a **white, clean glass interface with minimal cream and punchy contrast elements** (reference images: frosted white panels over a single saturated orb, light-plus-bold display type, a lime highlight bar with a black action). r4 replaces r2. The values below are the **proposed** V3 values for the existing V2 roles in `libs/design-tokens/src/v2.scss` (`[data-ui="v2"]`, `[data-theme="dark"]`) and the mobile set in `apps/mobile/src/theme.ts` (`LIGHT`, `DARK`). Role names do not change. **Not applied yet:** these files restyle the whole running web and mobile app at once, so they change only with the developer's go-ahead (LI-1).

| Role (web `--name` / mobile `C.name`) | Today light | Proposed light | Proposed dark | Contrast check |
|---|---|---|---|---|
| `--bg-base` / `base` | `#f7f7f8` / `#f4f5f8` | `#f9f9f8` near white (cream kept to a trace) | `#0c0c0e` | — |
| `--bg-surface` / `surface` | `#ffffff` | `#ffffff` | `#151518` | — |
| `--bg-hover` / `hover` | `#eef0f6` | `#f1f1f2` | `#1e1e22` | — |
| glass set | — | see §2.6 | see §2.6 | — |
| `--bg-overlay` | `rgb(23 36 84 / 44%)` | `rgb(15 15 16 / 36%)` | `rgb(0 0 0 / 60%)` | — |
| `--text-primary` / `text` | `#172454` navy | `#0f0f10` ink | `#f5f5f6` | 19:1 on base |
| display light weight | — | `#44474d` (300 weight; the emphasis word is ink 700) | `#c3c6cc` | 8.8:1 |
| `--text-muted` / `muted` | `#5d6b82` | `#5c5f66` | `#a9acb4` | 6.1:1 on base; 8.6:1 dark |
| `--text-faint` (eyebrows, metadata) | — | `#6e727a` | `#8f939b` | 4.6:1 on base, 4.8:1 on white; 6.3:1 dark |
| `--accent-primary` / `accent` | `#fc575b` coral | `#d4f55a` **electric lime** (send, highlight pill, progress, Loom shuttle) | `#d4f55a` | ink on lime 15.5:1 (`--text-on-accent` `#0f0f10`) |
| primary action fill (`inverse`) | `#172454` | `#0f0f10` black pill, white text | `#f5f5f6` pill, `#0c0c0e` text | 19:1 |
| punch hues (covers, orbs, Loom) | — | pink `#ff4f86`, orange `#ff7a3d`, indigo `#5b5ff0`, lime `#a9d40f` | `#ff7aa0 #ff8a4c #8a8dff #d4f55a` | decorative; never carry text without a glass plate |
| `--border-default` / `border` | `#e8eaec` | `rgb(15 15 16 / 8%)` | `rgb(255 255 255 / 9%)` | decorative |
| `--control-border` / `control` | `#7c879c` | `#8b8f97` | `#8f939b` | 3.3:1 (non-text ≥ 3:1) |
| `--focus-ring` | `#2463eb` | `#2463eb` (kept) | `#8ab4ff` | 5.2:1 |
| `--state-error` / `error` | `#b91c1c` | `#d92d20` | `#ff7a6e` | 4.8:1 |
| `--state-success` / `mint` | `#15803d` | `#12813c` | `#4ade80` | 5.0:1 |
| `--state-warning` | — | `#b45309` | `#fbbf24` | 5.0:1 |
| `--learning` / `learning` | `#2463eb` | `#2463eb` (kept) | `#8ab4ff` | 5.2:1 |
| `--canvas-bg` / `paper` | `#ffffff` | unchanged | unchanged | — |

Consumers to check when applied: the UI-20 Studio rail and panels, UI-19 edit bar, UI-22 sign-in (coral primary becomes the black pill; UI-22 copy and structure unchanged), and the mobile screens through `theme.ts`. The email template (UI-10) and canvas content colours (`board.ts` story palettes) do not change. The lime is a highlight, not a fill for large areas: at most one lime element per view region (the send button, one accent pill, or a progress mark).

#### 2.6 Glass panels (r3, retuned to white glass in r4; developer requests 17 December 2026)

The developer asked for glass effect panels. In direction A every raised surface is one **glass material**: a translucent white fill, a diagonal sheen, a bright white rim, a top-edge highlight with a hairline, a soft neutral shadow and a backdrop blur. The ground stays clean white; a few saturated orbs (pink, orange, indigo, lime) sit behind the glass so the frosting reads, as in the developer's references (r4). Proposed as new tokens next to §2.5, **not applied** until LI-1.

| Token (web `--name` / mobile `G.name`) | Light | Dark | Use |
|---|---|---|---|
| `--glass-fill` / `fill` | `rgb(255 255 255 / 50%)` | `rgb(30 30 34 / 46%)` | panels over the ambient backdrop |
| `--glass-fill-strong` / `fillStrong` | `rgb(255 255 255 / 86%)` | `rgb(22 22 26 / 88%)` | panels over imagery (covers, board, media) |
| `--glass-sheen` | `linear-gradient(155deg, #fff 72% → 18% at 52% → 38%)` (white alphas) | same with 12 % → 2 % → 5 % | layered over the fill |
| `--glass-rim` / `rim` | `rgb(255 255 255 / 92%)` 1 px | `rgb(255 255 255 / 13%)` | border |
| `--glass-highlight` | `inset 0 1px 0 #fff`, `inset 0 0 0 1px rgb(15 15 16 / 4%)` | 16 % / 4 % white | edge light |
| `--glass-shadow` | `0 1px 2px rgb(16 18 24 / 5%), 0 14px 36px rgb(16 18 24 / 8%)` | `0 18px 40px rgb(0 0 0 / 45%)` | depth |
| `--glass-blur` / `blur` | `blur(30px) saturate(1.8)` | same | `backdrop-filter`; iOS `BlurView` intensity is chosen at LI-1 |
| `--glass-solid` / `solid` | `#ffffff` | `#1c1c20` | fallback fill |

Rules:

1. **Where glass goes.** Fields and the composer, ghost pills, chips, icon buttons, quiz options and the explanation, segmented controls, code cells, the Studio edit bar, the desktop rail, the Home project list (one panel holding the rows, not a card per row), Settings groups, and the caption plate on the continue cover. Primary ink pills, the white board paper and the Studio stage are **not** glass.
2. **Text never sits on raw backdrop through glass alone.** Panels over the ambient backdrop use `--glass-fill`; panels over a picture use `--glass-fill-strong`. r3 measurement: a 42 % fill over a saturated cover gave muted text only 2.4:1, which is why the strong fill exists. With r4 the glass is white over a white ground, so muted `#5c5f66` stays near its 6.1:1 base; the strong plate over the gradient cover is re-measured at LI-1 on the real build (target ≥ 4.5:1).
3. **Reduce transparency.** With the system setting (`prefers-reduced-transparency` on web, iOS Reduce Transparency via `AccessibilityInfo.isReduceTransparencyEnabled`), or where the platform has no backdrop blur, every glass panel keeps its shape, rim and shadow and takes `--glass-solid`. Prototype: `?solid=1`, mock 12.
4. **Cost.** Blur is the most expensive thing on screen. At most six blurred layers visible at once on mobile; no blur on elements that animate every frame (the Loom, scrolling rows inside a panel blur once as a panel, not per row); budgets and measurement in spec 05.
5. **Motion.** Glass does not animate its backdrop blur. Panels enter with the blended rise (§2.7); pressed pills scale as before.
6. **Reuse.** Mobile already has a `Glass` component (`apps/mobile/src/ui.tsx`, `expo-blur` `BlurView`, intensity 40 / 55 strong, white rim, outer shadow). LI-1 retunes it to these tokens and adds the reduce-transparency branch instead of adding a new component. Web gets one shared `.glass` class in `libs/design-tokens`.

#### 2.7 Blended motion (r5, developer request 17 December 2026)

**r9 change:** the developer found the orb and lime dots cheap. A has **no orb and no dots**; the full-screen Flow (§2.8) is the only AI-state graphic, with the state also written in the status text. **r6 change (superseded):** the developer rejected the line ("wireframe") graphics and gradient cards. In A the silk Loom below is replaced by the **Aura**: one soft pink orb whose position, size and pulse carry the AI state (drifts toward a sent question, pulses while waiting, settles on success, turns grey and still on failure) and a small lime dot that marks progress (moves across once per streamed chunk; one per scene event). Covers are flat. Points 2 to 4 below still apply; point 1 is superseded for A. Motion is defined again only after the r6 mocks are approved.

The developer asked for smoother, more blended motion graphics. In direction A:

1. **Silk Loom.** Threads are smoothed curves (quadratic through midpoints, sampled every 5 px) whose ends fade to transparent, so the graphic melts into the page instead of ending at a hard edge. Coloured threads carry a soft glow (two wide faint strokes, 11 px at 7 % and 6 px at 12 %, stronger on dark); neutral ink threads stay crisp on white. Pairs of threads share a faint ribbon of colour (8–10 %). Overlaps mix by alpha on light and additively on dark, so crossings blend into new tints (multiply and screen were tried and cost about 3.5× the frame time).
2. **States morph, not switch.** Loom parameters ease toward the new state with a 0.5 s time constant (about 1.5 s to settle), up from 0.24 s, so idle → receiving → waiting → streaming read as one continuous movement. The streaming shuttle is a glowing lime point.
3. **Screens blend in.** A screen enters from `blur(10px)` + fade + 16 px rise over `dur-scene` (520 ms) and leaves into `blur(8px)` over `dur-standard`; staggered items rise from `blur(6px)` and 98.5 % scale. Under reduced motion there is no blur and no movement: a 120 ms crossfade only.
4. **Cost rules.** Blur on a moving layer is allowed only for the length of a transition (≤ 520 ms), never continuously. The Loom glow in production is drawn without a per-frame canvas filter: Skia `BlurMaskFilter` on mobile (GPU), and on web a half-resolution glow layer redrawn only while the state is changing, then cached. Budgets in spec 05.

#### 2.8 Flow: the animated glass gradient (r7, developer request 17 December 2026)

The developer approved the r6 mocks and asked for the background gradient to move "all around the screen while transitioning or processing". In A one full-screen gradient wash sits behind every screen, under the glass, blurred so it reads as soft glass light, not a shape. **r8 (developer: "too strong, make it soft and spread"):** pale tints (r9: lavender `#9ea0f7` → blush `#f8c4d0` → sky `#a9c7f5`; no warm or yellow tones), one wide wash at 30 % (34 % dark) plus a 16 % body, no hard core, a 56 px blur, and a smaller sweep bump (0.35).

| Moment | Flow behaviour |
|---|---|
| Rest (home, sign-in, settings, idle chat) | a soft arc in the top-right corner, low opacity, drifting slowly |
| Screen change | the ribbon swings across the screen over 2.4 s (r11; was 1.1 s) (a sine-shaped energy bump), then settles back to its mood |
| Processing (receiving, waiting, streaming, generating) | energy rises to 0.7–1: the ribbon grows and travels around the screen edges, faster while waiting and streaming; the centre, where the text is, stays clear |
| Success | energy falls to 0.3: the ribbon slows and returns toward its corner |
| Failed | the ribbon fades to grey and slows (with the error text; colour is never the only signal) |
| Reduced motion | no sweep and no travel: the ribbon jumps to the still picture of the current mood |

**r10 liquid and studio light (developer references: a liquid gradient still, studio-lit card posts, and a recording of frosted cards over a moving purple gradient):** Flow is now a liquid, not a ribbon. Three soft blobs with rippling outlines (three sine harmonics, slowly animated) pool in the top-right at rest and travel around the edges and stretch while the AI works; a pale fold of light (white on light, `#c9c6ff` on dark) crosses them like a studio highlight; a 44 px blur melts them together. Light palette lavender `#b8b5fb`, blush `#f9cdd8`, sky `#b9d4fb`; dark palette indigo `#4b4fd6`, violet `#9a4fd0`, blue `#3a7bd5`. Glass panels are lit from above: a white light falloff at the top of each panel (78 % light, 13 % dark), so cards read as objects under a soft key light. That is light, not a colour gradient on the card. Small outline tags ("Scene 3 of 5") follow the card references.

**r11 (developer: "animation speed is too fast"):** the liquid runs at a third of its r10 pace (drift rate 0.25 + 0.9·energy, divided by 3), the screen-change sweep lasts 2.4 s instead of 1.1 s, and mood changes ease with a 1.2 s time constant instead of 0.6 s, so states blend slowly into each other. Implementation: web draws it to a quarter-resolution canvas blurred by CSS (`blur(56px)`), one path and two strokes per frame; mobile uses one Skia path with a `BlurMaskFilter`, drawn behind the existing `Glass` panels. It pauses when the app is backgrounded (spec 05). Text over it must keep 4.5:1; the edge path keeps the ribbon away from body text, and anything that must sit on it sits on glass.

#### 2.9 Suggested improvements (r12, PROPOSED, preview `?improved=1` and `?lowpower=1`)

The developer asked for the performance and polish suggestions as mocks (mocks 13 to 13h). Not approved yet.

1. **Fake glass on small panels.** Chips, fields, options, icon buttons, code cells, segmented controls and tags drop the live backdrop blur and use a denser translucent fill (white 80 %, dark `rgb(30 30 34 / 82%)`). Over the already-blurred liquid they look the same. Live blur stays on large panels only: at most 2 on screen (was 6 on home, 4 on chat, measured in the preview). On Android no live blur at all (spec 05).
2. **Denser large panels for text.** `--glass` rises from 50 % to 64 % (dark 46 % to 62 %) so text keeps 4.5:1 wherever the liquid sits.
3. **Lime is a fill, never the only marker.** Lime on white is about 1.3:1. Progress dashes, the scene track and filled code cells use ink; the board focus ring is ink with a lime halo; the current point on the track is a lime knob with an ink ring. Lime stays on the send button and accent fills with black text.
4. **The liquid rests.** In the idle mood, once a sweep and easing have finished, the liquid holds still after 10 s and stops redrawing until a screen change or AI work wakes it.
5. **Low power.** System low-power mode, reduce motion, reduce transparency or a weak device (spec 05 §1) show the liquid as a still picture and turn off live blur everywhere.

#### 2.10 Mono backdrop, colour glass cards (r13, PROPOSED, preview `?mono=1`)

Developer, 17 December 2026: keep the background black and white and use colourful gradients only inside the glass cards (reference: frosted capsule cards with a blurred teal or orange light inside, over a grey backdrop). This replaces the r6 "no gradient on cards" rule for feature cards.

- **Backdrop:** greys only. Light: `#f7f8f9` → `#e6e8eb` → `#d6d9dd` top to bottom; dark: `#17181a` → `#0b0b0c` → `#050506`. Flow keeps its motion (r11 pace, r12 rest) in grey and white smoke; the charcoal smoke rests at the right edge, away from text.
- **Colour cards:** the continue card, project and subject tiles and scene tiles carry the only colour: a dark glass base (`#2a2c31` → `#1b1c20`) with a blurred light field of two or three hues per subject rising from below (systems teal `#0fb5a0` / blue `#1e6fe0`; nature green `#5aa82a` / teal `#0e8f7a`; science orange `#f2640f` / pink `#e0245e`), a white top light and a white rim. Text on them is white on the dark upper half; the continue card's action is a white pill.
- Everything else stays black, white and glass; lime remains the send and accent fill (r12 rules apply).
- **r14 (developer: "the black gradient is too soft compared to the reference; black text must not blend with it"):** the smoke becomes one bold, near-solid black body (`#08090b` at 96 %, firmer 30 px edge; a pale fog at 34 % in dark mode) over two grey washes. Each screen parks it in its own empty space (sign-in top right, home lower right, other screens right side) and it glides between parks; while the AI works it swells and rises and falls along the right edge. **Text keep-out:** every line of text, the question bubble and the black pills that sit straight on the backdrop cut a feathered gap in the body (about 36 px soft margin), so ink never sits on black and white text never sits on the fog. Text on glass and cards is already safe.
- **r15 (developer: "make our card look clear like this reference"):** colour cards are clear glass, not dark tiles. The card itself has a backdrop blur (24 px, saturate 1.5), so the backdrop shows through its see-through grey top (`rgb(104 110 118 / 62%)`, dark `rgb(70 72 78 / 62%)`). A luminous colour field sits low in the card: a deeper hue under the text, paler hues to the right and a cream highlight at the bottom (nature `#3f9a4a` / `#1f9e8a` / `#a8e08f` / `#f6f3df`; systems `#1f9e95` / `#4f8ff0` / `#8fe3d2` / `#eef6ff`; science `#e0702a` / `#d9467e` / `#ffb27a` / `#fff0de`). The edge is a bright rim with an inner glow, like light refracting at the glass edge. White title text keeps at least 3:1 (large text): measured median 3.95:1 light and 5.19:1 dark behind the home card title, helped by a faint shade under the title and a soft text shadow.
- **r16 (developer: "this border does not look good; match the colours to the reference"):** card colours are sampled from the reference: a lighter see-through grey top (`rgb(150 156 163 / 58%)`), deep teal under the text, luminous mint in the middle, a dark green-teal at the edge, pale mint and a cream highlight at the bottom (nature `#2a8a78` / `#5fd3b8` / `#2c6e58` / `#a8ead8` / `#eef0e8`; systems the same family toward aqua blue; science a soft amber family). Board cards drop the black and lime ring: a thin white glass rim, and focus is a white halo with a soft coloured lift; the track knob is white. Title contrast measured again: median 3.56:1 light, 5.14:1 dark (shade under the title raised to 26 %).
- **r17 (developer: "card borders also need to match"):** colour cards have no outline. Their edge is a hairline of light, as in the reference: bright along the top (80 % white), fading to nothing by the middle of the sides and returning faintly (30 %) at the bottom. On the continue card it is a masked 1 px gradient border; on tiles and board cards, whose canvas cannot show an inset border, the same gradient is drawn into the tile. The current board card is shown by lift and a coloured shadow, with no ring.
- **r18 (developer: cards too sharp and opaque, casting white instead of a clear blurred view; remove the studio light on cards):** colour cards have no studio light, no inner glow, no white sheen and no cream highlight. The glass base drops to about 30 % (light `rgb(120 126 134 / 30%)`, dark `rgb(70 74 80 / 26%)`) and the colour field to 70–80 %, so the blurred backdrop shows through. The edge hairline is fainter (34 % at the top, gone by the middle, nothing at the bottom). Title contrast: median 3.73:1 light, 6.96:1 dark. Studio light stays on the plain white glass panels only.
- **r19 (developer: "still a white cast; make it completely see-through; black with teal or yellow, whichever suits best"):** colour cards have no glass tint at all: only a 24 px backdrop blur (no saturation boost) and the colour field, so what is behind shows through, blurred. The edge is a barely visible 18 % hairline along the top. **One accent with black:** every colour card glows in the accent family and the accent fill (send, Create visual story, progress) uses it, so the UI is black, white and one colour. **Teal is recommended** (`#2fd5bd`, cards `#0e7c72` / `#2fd5bd` / `#0a4f4a` / `#8eeadb`): it keeps white titles readable on the cards (median 3.63:1 light, 7.94:1 dark, against 3.25:1 and 7.09:1 for yellow), it is calmer for long study sessions and it matches the reference card. Yellow stays available as `?accent=lime` (`#d4f55a`, cards `#6a7a10` / `#c9ea45` / `#3a450a` / `#e6f59c`); black text on either accent fill is above 10:1.
- **r20 (developer: "keep the cards as before, without the white cast and studio light; the one colour with black is for the background animation"):** cards go back to their per-subject colours (r16 hues) and stay fully see-through (r19). The accent moves to the backdrop: teal (`#2fd5bd`, dark `#1fb8a3`) glows from behind the black body, offset up and in so a rim of colour shows around its edge, with a faint teal wash in the opposite corner. In dark mode the body is deeper than the page (`#020203`), so the teal reads as its rim. The text keep-out still clears both black and teal from behind text. **r21 (developer: "get back this colour, I like it for the UI"):** buttons and accent fills return to lime `#d4f55a` with black text; teal stays only in the backdrop glow (`?glow=teal|lime`, `?accent=teal|lime` for comparisons).
- **r22 (developer chose lime, 17 Dec 2026: "yes lime looks good"):** the backdrop glow is lime (`#c9ea45`, dark `#d4f55a`) behind the black body, the same colour as buttons and accent fills, so A is black, white, grey and lime, with colour inside the subject cards only. Teal is kept as `?glow=teal` for reference. Mocks 18a–g and two journeys.
- **r23 (developer: "on dark theme the white and lime app background is not visible"):** in dark mode the body behind the glow was near-black (`#020203`, 90 %), which hid the lime and left only a faint rim. The dark body is now a pale white fog (`#e4e6e9` at 34 %), the lime glow rises to 75 % with a 40 % opposite wash, the grey washes are lighter (`#5a5d63`, `#4a4d52`) and the white light fold is 30 %. The text keep-out still clears the backdrop from behind every line of text, so white text never sits on the fog. Light theme unchanged. Mocks 19e–g.
- **r24 (developer: "make sure black and lime, or white and lime, do not blend, because blended they turn grey"):** lime and the body never share space. The body (black on light, white fog on dark) takes the right side; lime owns the bottom-left corner. Before lime is drawn, a ring around it (lime radius + 9 % of the width, wider than the 30 px CSS blur) is erased from everything beneath, so the two fade into the plain page before they meet and no olive or grey mix forms. Lime always wins its corner, even when the body swells while the AI works. The faint second lime wash is removed. Mocks 20a–g and two journeys.
- **r25 (desktop):** the backdrop shapes are sized by the shorter side of the screen (`min(width, 0.6 × height)`), not by the width, so on a wide desktop the lime and black keep the phone's proportions (lime bottom-left, black bottom-right, plain page between) instead of filling half the screen. Phones are unchanged. Desktop mocks 21a–f (1440 × 900).


