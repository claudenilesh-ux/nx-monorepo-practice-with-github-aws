# Feature V3.01 — Experience Design V3: Living Interface (overview)

**Status:** DRAFT 17 December 2026; visual direction APPROVED 17 December 2026 (D-1: A Clear Glass, UI-23 revision 25). Specification and visual review only. No implementation, no dependency installation, no Clerk change and no paid service is authorized by this document.
**Base:** `dev` at `d02cabd` (PR #72 mobile foundation merged). Separate from PR #74 (V2.03D legacy canvas retirement) and PR #75 (03A passwordless authentication, UI-22).
**UI contract:** [UI-23](../../ui-design/contracts/UI-23.md) V01 DRAFT (three directions, Loom states, 40 PNG mocks, 5 recordings, interactive prototype).
**Strictness:** STRICT for every implementation unit (user-facing behaviour on two platforms, accessibility and performance gates).

## 1. Why

The developer's assessment on 17 December 2026: ARCHLOOM "feels like just another app": no graphic motion, no tactile feedback, a basic static website rather than a piece of art, and nothing that feels personal. The audit in [01 §2](01-design-direction.spec.md#2-audit-of-the-current-experience) confirms it with source references: abrupt screen changes, generic spinners, timer-driven "progress" that is not real progress, card-on-card layouts, no haptics anywhere, and no reduced-motion handling on mobile.

## 2. Goal

Turn ARCHLOOM from a functional AI tool into a calm, premium and personal learning studio, without changing what the product does:

1. **One signature identity, the Loom:** an original procedural graphic of woven threads that shows what the AI is actually doing (7 states driven by real application events, never by timers).
2. **One colour and motion language:** Clear Glass colour and glass tokens (02 §2.5 and §2.6: white ground, frosted white glass, black and electric-lime contrast, per the developer's references) and shared tokens for duration, easing, springs, distance, opacity, stagger and reduced motion, applied with restraint.
3. **Touch that answers back:** a small semantic haptic service on iOS (Android BLOCKED), used only at meaningful moments, with a user setting.
4. **A space that feels like the person's own:** greeting, continue-learning from their own history, subject-aware covers derived from existing project data, kind empty states, user-controlled preferences.

## 3. Documents

| Unit | Document | Content |
|---|---|---|
| Overview | this file | scope, decisions, roadmap summary |
| V3.01.01 | [01-design-direction.spec.md](01-design-direction.spec.md) | audit with screenshots and source references, reference analysis, three directions with trade-offs and a recommendation, the Loom and its event-driven states |
| V3.01.02 | [02-motion-design-system.spec.md](02-motion-design-system.spec.md) | motion tokens, springs, choreography per screen, reduced motion, web and React Native implementation, technology evaluation |
| V3.01.03 | [03-haptic-feedback.spec.md](03-haptic-feedback.spec.md) | semantic haptic types, event map, service design, `expo-haptics` proposal, settings, web behaviour |
| V3.01.04 | [04-personalized-experience.spec.md](04-personalized-experience.spec.md) | personal home, continue learning, subject-aware graphics, covers, preferences, empty states, privacy limits |
| V3.01.05 | [05-rendering-performance.spec.md](05-rendering-performance.spec.md) | budgets, measurement method, pausing rules, canvas and Skia constraints |
| V3.01.06 | [06-accessibility-and-acceptance.spec.md](06-accessibility-and-acceptance.spec.md) | accessibility requirements, phased roadmap LI-0 to LI-10, per-unit gates, acceptance matrix L1–L48 |

## 4. Scope

**In scope (design now, implement later per approved unit):** the eight prioritised surfaces: passwordless onboarding and sign-in (on top of UI-22), Home and Projects, AI chat and streaming, interactive explanations and quizzes, visual-story generation, board navigation, Studio scene transitions with edit preview and apply, Settings and theme transitions. Web (`apps/next-app` V2 routes, `libs/canvas-web`, `libs/design-tokens`) and mobile (`apps/mobile`, Expo SDK 58).

**Out of scope:** any change to authentication, AI prompts or providers, document contracts (`CanvasDocument`, story format), permissions, persistence, canvas editing behaviour or approved flows; new tracking, analytics or profiling; additional LLM calls; server-side storage of preferences (deferred, see 04 §7); Android verification (BLOCKED); Angular.

## 5. Constraints carried from the request

- Reference images are inspiration only; the identity is original (01 §3 records what was taken as principle and what was deliberately not taken).
- Motion states are driven by actual events. No fabricated progress. The current timer-driven step lists are retired (01 §2, finding F-04).
- No heavyweight renderer for small effects. Existing capabilities first: CSS, Web Animations API, canvas 2D on web; React Native `Animated` with the native driver, `LayoutAnimation` and the already-installed `@shopify/react-native-skia` on mobile.
- Nothing is installed in this unit. Dependencies are proposed for separate approval: `expo-haptics` (needed for LI-3); `react-native-reanimated` with `react-native-worklets` is **not** proposed now and becomes a candidate only if LI-2 measurements fail the budget with the native driver (02 §6).

## 6. Decisions requested from the developer

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Visual direction: A Clear Glass, B Atelier Weave or C Night Loom | **APPROVED 17 Dec 2026 (developer: "design is approve"): A Clear Glass as shown in UI-23 r25**: grey and white page with a black (light) or white-fog (dark) body and a lime glow that never touch, lime and black fills, see-through subject-coloured cards, Flow backdrop instead of the line Loom. B and C not chosen. (Original recommendation: A with C's thread rendering; superseded when line graphics were dropped in r6.) |
| D-8 | Apply the Clear Glass colour and glass tokens (02 §2.5, §2.6) to `libs/design-tokens` and `apps/mobile/src/theme.ts` (restyles the whole running app) | requested by the developer 17 Dec; apply in LI-1 on their go-ahead |
| D-2 | Approve the Loom states and their event mapping (01 §4) | approve |
| D-3 | Approve the motion tokens (02 §2) as the shared names for web and mobile | approve |
| D-4 | Approve adding `expo-haptics` (Expo SDK 58 compatible version chosen by `npx expo install`) at LI-3, after a lockfile review | approve, at LI-3 only |
| D-5 | Personal data used: first name from the signed-in account, local clock, the person's own projects and a local "last opened" record (no server change) | approve |
| D-6 | Settings: Motion (Full / Calm / Minimal), Haptics (on/off), Greet me by name, Continue where I left off | approve |
| D-7 | Roadmap order LI-0 to LI-10 (06 §3) and that each unit is approved separately | approve |

## 7. Roadmap summary

LI-0 spec and direction approval (this document) → LI-1 tokens and reduced-motion plumbing → LI-2 the Loom and the state adapter, replacing timer steps → LI-3 haptics service → LI-4 sign-in motion (after 03A U1/U3) → LI-5 Home and Projects → LI-6 chat and quiz → LI-7 story generation and board navigation → LI-8 Studio transitions → LI-9 Settings and theme transition → LI-10 integrated acceptance. Details, gates and evidence in [06 §3](06-accessibility-and-acceptance.spec.md#3-phased-roadmap).

## 8. Status record

| Item | State |
|---|---|
| Specification | DRAFT, awaiting developer review |
| UI-23 V01 | DRAFT, three directions awaiting a choice |
| Implementation | Not authorized |
| Dependencies | None installed; `expo-haptics` proposed (D-4) |
| Android | BLOCKED (no Android test environment) |
| Acceptance matrix | L1–L48 NOT RUN |
