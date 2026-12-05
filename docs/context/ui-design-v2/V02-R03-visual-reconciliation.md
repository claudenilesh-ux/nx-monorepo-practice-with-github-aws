# ARCHLOOM V02 R03 — Visual reconciliation and approval record (DRAFT)

Review patch only. Preserve original R01 package and V1. All mock filenames are existing paths where available; new scoped states use noncolliding suffixes. Do not publish or overwrite approved screenshot baselines before explicit authorization. This package does not include application source or runtime tests. The consolidated master PDF now includes the existing R03 renders and distinctly labeled retained R01 states; it is a draft review compilation, not a final-font authority.

## Candidate visual freeze (not approved)

| Semantic role | Light | Dark |
|---|---|---|
| App | #F7F7F8 | #252525 |
| Panel | #FFFFFF | #181818 |
| Canvas | #FFFFFF | #0D0D0D |
| Selected/elevated | #EEF0F6 | #303030 |
| Text | #172454 | #F5F5F5 |
| Secondary | #65748B | #A8B0BE |
| Border | #E8EAEC | #363636 |
| Grid | #C5CBD4 | #555555 |
| Primary | #FC575B | #FC575B |
| On primary | #172454 | #172454 |
| Learning | #2463EB | #80AAFF |

Default V2 light proposed; original V1 defaults unchanged. Semantic diagram palette retains draft processing, data, success, AI, error and infrastructure roles. Accessibility: check WCAG AA text, relevant controls and focus indicators in actual app; low-contrast decorative grid not text. Candidate font roles Plus Jakarta Sans 400/500/600/700 and Excalifont regular 400; UI body 14/21, supporting 12/18, heading 20/28; canvas notes 24/32, labels 18/24, heading 30/40. Actual font builds acquired and applied on 2026-12-04; see [provenance](fonts/FONTS.md) and [actual-font review](actual-font-review/README.md). Substitute Inter / Comic Neue renders are superseded (retained in Git history at af001f6).

Desktop proposed geometry: shell inset/gaps 10px; rail 46px, sidebar 242px, tutor 380px, header 60px, canvas radius 14px, dot grid 24px; toolbar bottom 14px, 36px controls, 3px gap, 19px icons, horizontal overflow when needed; properties 174px; composer padding 12px, textarea 66px. Tablet overlay 350px; mobile rail and controls 44px, shell inset 8px, bottom tabs 62px; use canvas-first layout. R03-render-metrics.json gives actual screenshot viewport/layout dimensions (static mocks). Verify computed font faces, spacing, contrast, keyboard focus and overflow on actual approved renders; if layout differs, revise contract and get approval, never improvise in source.

## Affected mock inventory

### UI-01 — 2 rendered review states
- [PNG](mocks/UI-01-V02-design-system-light.png) · [HTML](previews/UI-01-V02-design-system-light.html) — 1440×900
- [PNG](mocks/UI-01-V02-design-system-dark.png) · [HTML](previews/UI-01-V02-design-system-dark.html) — 1440×900

### UI-03 — 1 rendered review states
- [PNG](mocks/UI-03-V02-home-new-lesson.png) · [HTML](previews/UI-03-V02-home-new-lesson.html) — 1440×900

### UI-04 — 8 rendered review states
- [PNG](mocks/UI-04-V02-active-collapsed-nav-dark.png) · [HTML](previews/UI-04-V02-active-collapsed-nav-dark.html) — 1440×900
- [PNG](mocks/UI-04-V02-active-collapsed-nav-light.png) · [HTML](previews/UI-04-V02-active-collapsed-nav-light.html) — 1440×900
- [PNG](mocks/UI-04-V02-active-dark.png) · [HTML](previews/UI-04-V02-active-dark.html) — 1440×900
- [PNG](mocks/UI-04-V02-active-light.png) · [HTML](previews/UI-04-V02-active-light.html) — 1440×900
- [PNG](mocks/UI-04-V02-collapsed-tutor.png) · [HTML](previews/UI-04-V02-collapsed-tutor.html) — 1440×900
- [PNG](mocks/UI-04-V02-empty-dark.png) · [HTML](previews/UI-04-V02-empty-dark.html) — 1440×900
- [PNG](mocks/UI-04-V02-empty-light.png) · [HTML](previews/UI-04-V02-empty-light.html) — 1440×900
- [PNG](mocks/UI-04-V02-full-canvas.png) · [HTML](previews/UI-04-V02-full-canvas.html) — 1440×900

### UI-05 — 4 rendered review states
- [PNG](mocks/UI-05-V02-board-menu.png) · [HTML](previews/UI-05-V02-board-menu.html) — 1440×900
- [PNG](mocks/UI-05-V02-collapsed-sidebar.png) · [HTML](previews/UI-05-V02-collapsed-sidebar.html) — 1440×900
- [PNG](mocks/UI-05-V02-expanded-sidebar.png) · [HTML](previews/UI-05-V02-expanded-sidebar.html) — 1440×900
- [PNG](mocks/UI-05-V02-recents-settings.png) · [HTML](previews/UI-05-V02-recents-settings.html) — 1440×900

### UI-06 — 8 rendered review states
- [PNG](mocks/UI-06-V02-component-library.png) · [HTML](previews/UI-06-V02-component-library.html) — 1440×900
- [PNG](mocks/UI-06-V02-text-selection.png) · [HTML](previews/UI-06-V02-text-selection.html) — 1440×900
- [PNG](mocks/UI-06-V02-write-toolbar.png) · [HTML](previews/UI-06-V02-write-toolbar.html) — 1440×900
- [PNG](mocks/UI-06-V02-write-toolbar-dark.png) · [HTML](previews/UI-06-V02-write-toolbar-dark.html) — 1440×900
- [PNG](mocks/UI-06-V02-text-selection-dark.png) · [HTML](previews/UI-06-V02-text-selection-dark.html) — 1440×900
- [PNG](mocks/UI-06-V02-unsaved-drawings-warning.png) · [HTML](previews/UI-06-V02-unsaved-drawings-warning.html) — 1440×900
- [PNG](mocks/UI-06-V02-drawing-limit.png) · [HTML](previews/UI-06-V02-drawing-limit.html) — 1440×900
- [PNG](mocks/UI-06-V02-mobile-tools.png) · [HTML](previews/UI-06-V02-mobile-tools.html) — 390×844

### UI-07 — 5 rendered review states
- [PNG](mocks/UI-07-V02-camera-focus.png) · [HTML](previews/UI-07-V02-camera-focus.html) — 1440×900
- [PNG](mocks/UI-07-V02-diagram-illustration.png) · [HTML](previews/UI-07-V02-diagram-illustration.html) — 1440×900
- [PNG](mocks/UI-07-V02-mixed-content-dark.png) · [HTML](previews/UI-07-V02-mixed-content-dark.html) — 1440×900
- [PNG](mocks/UI-07-V02-registry-gallery-light.png) · [HTML](previews/UI-07-V02-registry-gallery-light.html) — 1440×900
- [PNG](mocks/UI-07-V02-registry-gallery-dark.png) · [HTML](previews/UI-07-V02-registry-gallery-dark.html) — 1440×900

### UI-09 — 3 rendered review states
- [PNG](mocks/UI-09-V02-maintenance.png) · [HTML](previews/UI-09-V02-maintenance.html) — 1440×900
- [PNG](mocks/UI-09-V02-offline.png) · [HTML](previews/UI-09-V02-offline.html) — 1440×900
- [PNG](mocks/UI-09-V02-recoverable-failure.png) · [HTML](previews/UI-09-V02-recoverable-failure.html) — 1440×900

### UI-12 — 15 rendered review states
- [PNG](mocks/UI-12-V02-acknowledgement.png) · [HTML](previews/UI-12-V02-acknowledgement.html) — 1440×900
- [PNG](mocks/UI-12-V02-cancelled.png) · [HTML](previews/UI-12-V02-cancelled.html) — 1440×900
- [PNG](mocks/UI-12-V02-completed.png) · [HTML](previews/UI-12-V02-completed.html) — 1440×900
- [PNG](mocks/UI-12-V02-delayed-image.png) · [HTML](previews/UI-12-V02-delayed-image.html) — 1440×900
- [PNG](mocks/UI-12-V02-follow-up.png) · [HTML](previews/UI-12-V02-follow-up.html) — 1440×900
- [PNG](mocks/UI-12-V02-streaming.png) · [HTML](previews/UI-12-V02-streaming.html) — 1440×900
- [PNG](mocks/UI-12-V02-welcome.png) · [HTML](previews/UI-12-V02-welcome.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-01-introduction.png) · [HTML](previews/UI-12-V02-banana-01-introduction.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-02-hold.png) · [HTML](previews/UI-12-V02-banana-02-hold.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-03-peel.png) · [HTML](previews/UI-12-V02-banana-03-peel.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-04-eat.png) · [HTML](previews/UI-12-V02-banana-04-eat.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-05-clean-up.png) · [HTML](previews/UI-12-V02-banana-05-clean-up.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-06-complete.png) · [HTML](previews/UI-12-V02-banana-06-complete.html) — 1440×900
- [PNG](mocks/UI-12-V02-unsupported-question.png) · [HTML](previews/UI-12-V02-unsupported-question.html) — 1440×900
- [PNG](mocks/UI-12-V02-banana-dark.png) · [HTML](previews/UI-12-V02-banana-dark.html) — 1440×900

### UI-13 — 6 rendered review states
- [PNG](mocks/UI-13-V02-mobile-keyboard.png) · [HTML](previews/UI-13-V02-mobile-keyboard.html) — 390×844
- [PNG](mocks/UI-13-V02-mobile-overflow.png) · [HTML](previews/UI-13-V02-mobile-overflow.html) — 390×844
- [PNG](mocks/UI-13-V02-mobile-tutor-closed.png) · [HTML](previews/UI-13-V02-mobile-tutor-closed.html) — 390×844
- [PNG](mocks/UI-13-V02-mobile-tutor-open.png) · [HTML](previews/UI-13-V02-mobile-tutor-open.html) — 390×844
- [PNG](mocks/UI-13-V02-tablet-tutor-closed.png) · [HTML](previews/UI-13-V02-tablet-tutor-closed.html) — 768×1024
- [PNG](mocks/UI-13-V02-tablet-tutor-open.png) · [HTML](previews/UI-13-V02-tablet-tutor-open.html) — 768×1024

### UI-14 — 3 rendered review states
- [PNG](mocks/UI-14-V02-delete-board.png) · [HTML](previews/UI-14-V02-delete-board.html) — 1440×900
- [PNG](mocks/UI-14-V02-new-board.png) · [HTML](previews/UI-14-V02-new-board.html) — 1440×900
- [PNG](mocks/UI-14-V02-rename-board.png) · [HTML](previews/UI-14-V02-rename-board.html) — 1440×900

### UI-15 — 2 rendered review states
- [PNG](mocks/UI-15-V02-theme-dark.png) · [HTML](previews/UI-15-V02-theme-dark.html) — 1440×900
- [PNG](mocks/UI-15-V02-theme-light.png) · [HTML](previews/UI-15-V02-theme-light.html) — 1440×900

### UI-18 — 3 rendered review states
- [PNG](mocks/UI-18-V02-paused.png) · [HTML](previews/UI-18-V02-paused.html) — 1440×900
- [PNG](mocks/UI-18-V02-playback.png) · [HTML](previews/UI-18-V02-playback.html) — 1440×900
- [PNG](mocks/UI-18-V02-reduced-motion.png) · [HTML](previews/UI-18-V02-reduced-motion.html) — 1440×900

## Review/acceptance gates
- [ ] Expanded whiteboard and resource limits (proposed, app benchmark not run).
- [ ] Temporary annotations and loss warnings; actual navigation guard limitations.
- [ ] Actual target fonts and final exact colors/tokens/geometry.
- [ ] Workspace and component gallery (including draft registry-specific artwork, selection/handle states and semantic colors).
- [ ] Drawing toolbar/properties, mobile overflow and dark.
- [ ] Banana six safe static states and mixed content, secondary technical fixture.
- [ ] Re-render all affected states with approved fonts and sign off.
- [ ] Workflow readiness and owner-visible required-check/ruleset verification.
- [ ] Explicit exact file publication authorization and applicable policy verification.

Original vector drawings are local original illustrations, not copied from the storyboard. HTML previews are static visual evidence, not interactive applications; legacy mock panels and all final font-rendered views still need final design comparison. Actual product functional and visual DoD NOT RUN.

## Local static render verification
60 R03 PNGs rerendered with actual fonts; results in [actual-font review](actual-font-review/README.md). Static mocks only; no application acceptance. Developer visual approval pending. Benchmark host/measurements are in R03-synthetic-svg-benchmark.json; limits remain provisional.

## Readiness corrections (2026-12-04, approved)
Light secondary text and placeholders `#5D6B82` (supersedes `#65748B` for text); light error and destructive actions `#B91C1C` with white, dark `#F87171` with `#172454`; Excalifont Regular only; Plus Jakarta Sans 800 only for the wordmark. Live control placement and omitted mock items: [readiness review](v20201-review/README.md).
Form-control borders use `#7C879C` (light) and `#737373` (dark); panel dividers unchanged. The developer approved these corrected visuals on 2026-12-04; application Functional and Visual DoD are recorded in the implementation report.
