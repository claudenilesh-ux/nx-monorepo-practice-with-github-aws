# Feature V3.01 — Experience Design V3: Living Interface (overview)

**Status:** DRAFT, awaiting final specification approval. Visual direction APPROVED 17 December 2026 (D-1: A Clear Glass, UI-23 revision 25). D-2, D-3, D-5, D-6 and D-7 approved in principle 18 December 2026 after the independent review of PR #76; review corrections applied the same day (r26). Specification and visual review only. No implementation, no LI-1 work, no dependency installation, no Clerk change and no paid service is authorized by this document.
**Base:** `dev` at `e7945b5` (PRs #74 and #75 merged; no change under `apps/` or `libs/` since `d02cabd`, so every source reference still holds). Independent of V2.03D (legacy canvas retirement) and 03A (passwordless authentication, UI-22): V3.01 neither edits nor depends on their specs.
**UI contract:** [UI-23](../../ui-design/contracts/UI-23.md), canonical revision 25: the **only** authoritative visual contract. Earlier revisions are kept, marked superseded, in [UI-23-history.md](../../ui-design/contracts/UI-23-history.md) and 02 Appendix A.
**Strictness:** STRICT for every implementation unit (user-facing behaviour on two platforms, accessibility and performance gates).

## 1. Why

The developer's assessment on 17 December 2026: ARCHLOOM "feels like just another app": no graphic motion, no tactile feedback, a basic static website rather than a piece of art, and nothing that feels personal. The audit in [01 §2](01-design-direction.spec.md#2-audit-of-the-current-experience) confirms it with source references: abrupt screen changes, generic spinners, timer-driven "progress" that is not real progress, card-on-card layouts, no haptics anywhere, and no reduced-motion handling on mobile.

## 2. Goal

Turn ARCHLOOM from a functional AI tool into a calm, premium and personal learning studio, without changing what the product does:

1. **One signature identity:** the Clear Glass look on a still ground (the Flow backdrop was removed 22 Dec 2026, UI-23 §4.0), with a short status text that shows what the AI is actually doing (the Loom state machine of 01 §4.2: states driven by real application events, never by timers). The original thread graphic is history.
2. **One colour and motion language:** the Clear Glass colour, glass and type tokens of UI-23 §2–§3 and shared tokens for duration, easing, springs, distance, opacity, stagger and reduced motion (02 §2), with reduced-motion and reduced-transparency support. Delivered first as LI-1 (02 §8).
3. **Touch that answers back:** a small semantic haptic service on iOS (Android BLOCKED), one haptic per meaningful user action from a closed event map (03 §3), with a user setting. Deferred to LI-3.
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
| V3.01.06 | [06-accessibility-and-acceptance.spec.md](06-accessibility-and-acceptance.spec.md) | accessibility requirements, prototype accessibility results (r26), phased roadmap LI-0 to LI-10, per-unit gates, acceptance matrix L1–L53 |

## 4. Scope

**In scope (design now, implement later per approved unit):** the eight prioritised surfaces: passwordless onboarding and sign-in (on top of UI-22), Home and Projects, AI chat and streaming, interactive explanations and quizzes, visual-story generation, board navigation, Studio scene transitions with edit preview and apply, Settings and theme transitions. Web (`apps/next-app` V2 routes, `libs/canvas-web`, `libs/design-tokens`) and mobile (`apps/mobile`, Expo SDK 58).

**Out of scope:** any change to authentication, AI prompts or providers, document contracts (`CanvasDocument`, story format), permissions, persistence, canvas editing behaviour or approved flows; new tracking, analytics or profiling; additional LLM calls; server-side storage of preferences (deferred, see 04 §7); Android verification (BLOCKED); Angular.

## 5. Constraints carried from the request

- Reference images are inspiration only; the identity is original (01 §3 records what was taken as principle and what was deliberately not taken).
- Motion states are driven by actual events. No fabricated progress. The current timer-driven step lists are retired (01 §2, finding F-04).
- No heavyweight renderer for small effects. Existing capabilities first: CSS, Web Animations API, canvas 2D on web; React Native `Animated` with the native driver, `LayoutAnimation` and the already-installed `@shopify/react-native-skia` on mobile.
- Nothing is installed in this unit. Dependencies are proposed for separate approval: `expo-haptics` (needed for LI-3); `react-native-reanimated` with `react-native-worklets` is **not** proposed now and becomes a candidate only if LI-2 measurements fail the budget with the native driver (02 §6).

## 6. Decisions requested from the developer

| ID | Decision | Status |
|---|---|---|
| D-1 | Visual direction: A Clear Glass, B Atelier Weave or C Night Loom | **APPROVED 17 Dec 2026 (developer: "design is approve"): A Clear Glass as shown in UI-23 r25**: grey and white page with a black (light) or white-fog (dark) body and a lime glow that never touch, lime and black fills, see-through subject-coloured cards, Flow backdrop instead of the line Loom. B and C not chosen. (Original recommendation: A with C's thread rendering; superseded when line graphics were dropped in r6.) |
| D-8 | Apply the Clear Glass tokens (UI-23 §2–§3) to `libs/design-tokens` and `apps/mobile/src/theme.ts` | folded into LI-1 (02 §8); **not authorized** until the developer's explicit go-ahead after final spec approval |
| D-2 | The Loom states and their event mapping (01 §4.2), rendered as Flow moods | **approved in principle** 18 Dec 2026 |
| D-3 | The motion tokens (02 §2) as the shared names for web and mobile | **approved in principle** 18 Dec 2026 |
| D-4 | Add `expo-haptics` at LI-3 | **deferred**: decided at LI-3 against an exact version and lockfile diff; nothing installed now |
| D-5 | Personal data used: first name from the signed-in account, local clock, the person's own projects and a local "last opened" record (no server change) | **approved in principle** 18 Dec 2026 |
| D-6 | Settings: Motion (Full / Calm / Minimal), Haptics (on/off), Greet me by name, Continue where I left off | **approved in principle** 18 Dec 2026 |
| D-7 | Roadmap order LI-0 to LI-10 (06 §3) and that each unit is approved separately | **approved in principle** 18 Dec 2026 |

## 7. Roadmap summary

LI-0 spec and direction approval (this document) → LI-1 the shared design foundation: colour, glass, type and motion tokens, reduced motion and reduced transparency, reversible rollout (02 §8) → LI-2 the state adapter (and the Flow backdrop, removed 22 Dec 2026), replacing timer steps → LI-3 haptics service → LI-4 sign-in motion (after 03A U1/U3) → LI-5 Home and Projects → LI-6 chat and quiz → LI-7 story generation and board navigation → LI-8 Studio transitions → LI-9 Settings and theme transition → LI-10 integrated acceptance. Details, gates and evidence in [06 §3](06-accessibility-and-acceptance.spec.md#3-phased-roadmap).

## 8. Status record

| Item | State |
|---|---|
| Specification | DRAFT, review corrections applied (r26); awaiting final approval and manual merge of PR #76 |
| UI-23 | revision 25 canonical (direction A approved); r26 prototype accessibility fixes; history in UI-23-history.md |
| Decisions | D-1 approved; D-2, D-3, D-5, D-6, D-7 approved in principle; D-4 deferred to LI-3; D-8 folded into LI-1 |
| Implementation | Not authorized (LI-1 included) |
| Dependencies | None installed; `expo-haptics` deferred to LI-3 |
| Android | BLOCKED (no Android test environment) |
| Acceptance matrix | prototype checks L49–L53 recorded (06 §4); L1–L48 NOT RUN (implementation units) |
