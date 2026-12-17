# V3.01.05 — Rendering and performance

**Status:** DRAFT 17 December 2026. The budgets below are gates for every implementation unit. Nothing is measured yet: all results are NOT RUN.

## 1. Representative devices

| Platform | Device | State |
|---|---|---|
| iOS | iPhone 17 Pro simulator (iOS 26.5), the same one as the UI-21 captures | available |
| iOS physical | the developer's iPhone (haptics, battery, thermal) | developer-run |
| iOS low end | an older physical iPhone if available; otherwise the simulator with CPU throttling as an approximation, recorded as such | to confirm |
| Web | Chrome desktop 1440×900; Chrome with 4× CPU throttle at 390×844; Safari desktop | available |
| Android | — | BLOCKED |

## 2. Budgets

| Metric | Budget | Method |
|---|---|---|
| Interaction frame rate | ≥ 58 fps median, ≤ 1 % frames over 16.7 ms during each recorded journey | web: Chrome DevTools performance trace (MCP `performance_start_trace`); iOS: Xcode Instruments (Animation Hitches, Time Profiler) or the RN Perf Monitor on the simulator |
| Loom draw cost | ≤ 2 ms per frame on the main thread (web, desktop); ≤ 4 ms at 4× throttle; mobile JS thread ≤ 4 ms per frame | trace self-time of the draw function |
| Ambient frame rate | Loom idle capped at 30 fps; active states at display rate; still under reduced motion and Calm | code review plus trace |
| Input latency | tap → first visual response ≤ 100 ms; press feedback in the same frame | trace (Event Timing / INP on web) |
| App startup (mobile) | cold start to first interactive screen no slower than baseline + 5 % | 3 runs each, before and after; same simulator, same build type |
| Web load | LCP and INP no worse than baseline + 5 %; no new network request; the Loom script is part of the existing bundle (< 6 KB gzip) | Lighthouse (MCP `lighthouse_audit`) + bundle size diff |
| Memory | no growth across 10 open/close cycles of chat and board (heap returns within 5 % of the start) | web heap snapshots; iOS Instruments Allocations |
| CPU idle | Home with the Loom idle, 60 s: web main thread < 5 % busy; iOS CPU < 8 % on the simulator | trace and Instruments |
| Battery and thermal | 10 min on Home + 10 min chat on the physical iPhone: no thermal state above "fair"; energy impact "Low" for idle screens | Xcode Energy gauge, developer-run |
| Canvas | board pan and zoom and the story preview keep their current frame times (no regression from the camera tween or the covers) | trace before/after on the same story |

A unit that fails a budget is not accepted. The fix is in scope; a new dependency (for example Reanimated) needs its own approval (02 §6).

**r12 preview measurement (17 Dec 2026, headless Chrome on the developer's Mac, 390×844, CPU 1× and 4× throttled, 2 runs each):** frame rate stayed at about 60 fps in all modes, so this machine cannot show the gain; the measurable change is live blur layers on screen: home 6 → 2 (improved) → 0 (low power), chat 4 → 1 → 1. Real evidence still needs one low-end Android phone and an older iPhone (LI-0).

## 3. Pausing rules

1. A Loom renders only when its screen is shown **and** its element is on screen. Web: `IntersectionObserver` plus `document.visibilityState`. Mobile: screen focus plus `AppState` `active` (the existing listeners in `app.tsx:89, 211` are the pattern).
2. Background or hidden: the rAF loop stops completely (not just the drawing). It resumes on return with no catch-up.
3. Idle for more than 20 s on a screen with no interaction: the ambient Loom eases to still. Any interaction or state change wakes it.
4. During canvas drawing, pan or zoom, and while a lesson plays (narration and video export), every decorative animation is paused so the canvas has the frame budget.
5. Reduced motion, Calm and Minimal: still Loom; redraw only on state change.

## 4. Rendering constraints

- **Web:** canvas 2D, `devicePixelRatio` capped at 2, path sampling every 6 px, no continuous `filter: blur()` on animated layers (the background light is a static blurred layer translated with `transform` only); the blended screen entrance (02 §2.7) may blur for ≤ 520 ms during a transition, and the Loom glow is a cached half-resolution layer redrawn only while its state changes. `backdrop-filter` only on panels that do not animate their size. With a 4× throttle or `navigator.hardwareConcurrency ≤ 4`, glass falls back to solid surfaces (same tokens, opaque).
- **Mobile:** Skia picture per frame as in `board.tsx`. Paints and paths are created once and reused. No per-frame allocation in the hot loop. Glass panels (02 §2.6) use `expo-blur` `BlurView` only on static panels, at most six visible at once. `expo-blur` ~58.0.6 is already a dependency of `apps/mobile`, so glass needs no new package. Covers are rendered to cached `SkImage`s.
- **Shared:** the Loom parameter model is plain numbers (no objects per frame). Thread count is capped at 13, and at 9 on small or low-power screens.
- **Text first:** streaming text is never delayed for an animation. Parts are rendered on arrival and the fade is visual only.

## 5. Evidence per unit

Each unit stores in its evidence folder: before/after recordings (the same journey, the same data), one performance trace per platform, a numbers table against §2, and the device and build. Previously passed measurements are reused when nothing in their path changed (global rule: avoid repeated verification).
