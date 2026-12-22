# V3.01.05 — Rendering and performance

**Status:** DRAFT 17 December 2026; reconciled with UI-23 revision 25 on 18 December 2026. The budgets below are gates for every implementation unit; on real devices they are NOT RUN. Prototype measurements (headless Chrome on the developer's Mac) are recorded below as indications only.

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

**Measurement clarification (20 December 2026, architect decision during LI-1 closure; the budget numbers are unchanged).** "Frames over 16.7 ms" counts frames that had an update to show and were not presented on their 16.7 ms display refresh: on web the compositor's dropped frames (`PipelineReporter` `STATE_DROPPED`, the same count the DevTools performance panel reports as dropped frames) as a share of presented plus dropped frames; on iOS the hitches reported by Instruments Animation Hitches (or frames under 60 in the RN Perf Monitor UI and JS rows). Two things are **not** frames over budget and are reported only as diagnostics: `requestAnimationFrame` timestamp deltas (they land at 16.6–16.8 ms around a 16.7 ms refresh, so about half exceed 16.7 ms on any build) and display refreshes where nothing changed (input-driven journeys such as wheel pan and zoom produce a frame only when an input arrives). Measurements count only on a quiet host (1-minute load average at most one per core, recorded before and after each run); a run whose load rose above that during the journey is reported but not used for the gate. Reason and evidence: `li1-evidence/README.md` "Acceptance pass 6". The 25 ms "missed refresh" amendment proposed in LI-1 pass 5 was not adopted.

A unit that fails a budget is not accepted. The fix is in scope; a new dependency (for example Reanimated) needs its own approval (02 §6).

**r12 preview measurement (17 Dec 2026, headless Chrome on the developer's Mac, 390×844, CPU 1× and 4× throttled, 2 runs each):** frame rate stayed at about 60 fps in all modes, so this machine cannot show the gain; the measurable change is live blur layers on screen: home 6 → 2 (improved) → 0 (low power), chat 4 → 1 → 1. Real evidence still needs one low-end Android phone and an older iPhone (LI-0).

**r25 prototype measurement (18 Dec 2026, final lime and black backdrop, same method):** backdrop drawing 0.1–0.3 ms per frame at CPU 1× and 1.1–1.3 ms at 6× throttle; 50–57 fps on home and chat, light and dark. Indication only: the gate is §2 on the §1 devices (LI-2, LI-10).

## 3. Pausing rules

**22 Dec 2026, developer decision (UI-23 §4.0): the Flow backdrop is removed; every screen stands on the still ground.** The backdrop parts of the rules below, and the backdrop lines in §4, have no subject any more. Rule 4 and the rules for other motion still apply.

1. The Flow backdrop (and any state graphic) renders only when its screen is shown **and** its element is on screen. Web: `IntersectionObserver` plus `document.visibilityState`. Mobile: screen focus plus `AppState` `active` (the existing listeners in `app.tsx:89, 211` are the pattern).
2. Background or hidden: the rAF loop stops completely (not just the drawing). It resumes on return with no catch-up.
3. Idle for 10 s with no state change: the backdrop holds still and stops redrawing (UI-23 §4.6). A state change or screen change wakes it.
3a. **Reading pause (r26):** for 6 s after any scroll, text selection, typing, or touch on the board or Studio stage, the backdrop holds its last frame and stops redrawing; continued activity extends the hold. Verified on the prototype (06 §4 L13).
4. During canvas drawing, pan or zoom, and while a lesson plays (narration and video export), every decorative animation is paused so the canvas has the frame budget.
5. Reduced motion, Calm and Minimal: still backdrop; redraw only on state change.

**20 December 2026, developer decision (UI-23 §4.8):** rules 3 and 3a no longer apply to the backdrop: it now exists only on sign-in and Home and drifts continuously at display rate while shown. Rules 1, 2 and 5 still apply; Calm is a slower drift, and the Settings switch "Animated background" off is a still frame with no loop.

## 4. Rendering constraints

- **Backdrop shader (20 Dec 2026, supersedes the canvas 2D and Skia-picture backdrop lines below):** one fragment shader (`FLOW_SHADER`), WebGL at half the CSS resolution on the web, a Skia `RuntimeEffect` on iOS. Main-thread cost per frame on the web: uniforms and one draw call (measured below). Measured cost is recorded in `ui23-evidence/shader/README.md`.

- **Web:** canvas 2D, `devicePixelRatio` capped at 2, path sampling every 6 px, no continuous `filter: blur()` on animated layers (the background light is a static blurred layer translated with `transform` only); the blended screen entrance (02 §2.7) may blur for ≤ 520 ms during a transition, and the Loom glow is a cached half-resolution layer redrawn only while its state changes. `backdrop-filter` only on panels that do not animate their size. With a 4× throttle or `navigator.hardwareConcurrency ≤ 4`, glass falls back to solid surfaces (same tokens, opaque).
- **Mobile:** Skia picture per frame as in `board.tsx`. Paints and paths are created once and reused. No per-frame allocation in the hot loop. Glass panels (02 §2.6) use `expo-blur` `BlurView` only on static panels, at most six visible at once. `expo-blur` ~58.0.6 is already a dependency of `apps/mobile`, so glass needs no new package. Covers are rendered to cached `SkImage`s.
- **Shared:** the Loom parameter model is plain numbers (no objects per frame). Thread count is capped at 13, and at 9 on small or low-power screens.
- **Text first:** streaming text is never delayed for an animation. Parts are rendered on arrival and the fade is visual only.

## 5. Evidence per unit

Each unit stores in its evidence folder: before/after recordings (the same journey, the same data), one performance trace per platform, a numbers table against §2, and the device and build. Previously passed measurements are reused when nothing in their path changed (global rule: avoid repeated verification).

## 6. Repository assets: size breakdown and archive (r26; Option A applied)

The UI-23 mocks were 138 files, 66.6 MB (`docs/context/ui-design/mocks/UI-23-V01-*`, measured 18 December 2026 on the PR #76 branch at `c6619df`).

**Decision (18 December 2026): Option A APPROVED and applied.** The annotated tag [`ui-23-history-r26`](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/tree/ui-23-history-r26/docs/context/ui-design/mocks) points at `c6619df` and keeps every one of the 138 files. A later commit on the branch removed the 107 superseded files (46.1 MB); the 31 canonical files (20.5 MB), the prototype and the consolidated contract stay. Links in [UI-23-history.md](../../ui-design/contracts/UI-23-history.md) point at the tag. PR #76 is merged by a manual squash merge, so `dev` gains only the canonical files. The table below is the measurement the decision was based on.

| Set | PNG | Recordings | Size | Proposal |
|---|---|---|---|---|
| **20** r24 phone set, light and dark, no-blend overview, `20-journey(-dark).webm` | 8 | 2 | 5.8 MB | **keep** (canonical) |
| **21** r25 desktop set | 7 | 0 | 6.3 MB | **keep** (canonical) |
| **22** r26 accessibility variants and `22-reduced-motion-journey.webm` | 8 | 1 | 4.7 MB | **keep** (canonical) |
| **23** r26 contrast corrections (home light and dark, settings, desktop home, desktop reading) | 5 | 0 | 3.7 MB | **keep** (canonical) |
| Canonical subtotal | 28 | 3 | **20.5 MB** | |
| 01–11 r4–r11 base set, 12, 13 (r12 improved) | 30 | 0 | 7.9 MB | archive |
| Base journeys (`journey`, `journey-dark`, `journey-reduced-motion`, `loom-states`), duplicated by the 20 and 22 recordings | 0 | 4 | 2.4 MB | archive |
| 14 (mono r13), 15 and 16 (teal), 17 (teal vs lime), 18 (r22 lime), 19 (r23 dark fix) | 45 | 6 | 25.8 MB | archive |
| B Atelier Weave, C Night Loom (not chosen) | 20 | 2 | 10.0 MB | archive |
| Superseded subtotal | 95 | 12 | **46.1 MB** | |

The interactive prototype (`previews/UI-23-V01-living-interface.html`, one file) is kept: it is the source of every mock and the reference for LI-1 and LI-2.

Moving files inside the branch (`git mv` to an `archive/` folder) does not make the repository smaller, because every file is already in the PR #76 commits. Three options, none applied without the developer's approval:

| Option | What happens | Repository size on `dev` | History |
|---|---|---|---|
| **A (recommended)** | Push a tag `ui-23-history-r26` (the r26 head) at the current branch head (every file preserved there), remove the superseded 46.1 MB in a new commit on the branch, and **squash-merge** PR #76 | grows by about 20.5 MB, not 66.6 MB | nothing rewritten; the tag keeps every superseded file reachable |
| B | `git mv` the superseded files to `mocks/archive/UI-23/` and merge as usual | grows by 66.6 MB | nothing rewritten; working tree tidier only |
| C | Keep everything as is | grows by 66.6 MB | nothing rewritten |

No history was rewritten. Git LFS is not proposed (new tooling and a hosting quota).
