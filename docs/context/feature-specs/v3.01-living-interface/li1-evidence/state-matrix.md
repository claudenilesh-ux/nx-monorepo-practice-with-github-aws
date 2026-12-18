# LI-1 — UI-19 and UI-20 state evidence matrix

Built from every mock reference in `ui-design/contracts/UI-19.md` (28 references) and `ui-design/contracts/UI-20.md` (11 references), one row per reference, plus the states the developer added on 18 Dec 2026 (whole-story scope, scene menu and duration, expanded mobile loss details, dark Viewer, exact 768×1024 tablet). Developer-directed manual follow-up after round 3; the automatic correction loop stays at 3/3.

All files are in `states/` unless a path is given. Account: Owner test identity. Fixture: `LI-1 synthetic 51wo4d`, story "How a web page loads". Playhead at 0:05. Rehearse on (deterministic planner, no provider call). Every state is driven by `regression/states-driver.js` (`window.li1(state)`), with the page reloaded between the follow-up states.

**Where "before" comes from.**
- Round 3 rows: the branch with `LOOK = 'classic'` set for the capture and then reverted.
- Follow-up rows (marked †): the `dev` `84afd0b` stack, so no product code changed. That stack runs the same fixture, account, viewport and driver.
- The two sources are equivalent: F5 shows the branch classic look is pixel-identical to the pre-change `dev` look.

**What the follow-up did and did not do.** It made no canvas or board write; only GET requests went to the canvas and board APIs, in both stacks. The only POSTs were to the tutor `edit` planning endpoint, with Rehearse on and no provider call. See `followup-capture.result.txt`.

**Status.**
- MATCHED: a classic and a Clear Glass capture of the same state, theme and viewport.
- HISTORICAL: captured before the round 3 token amendments; needs a fresh capture to verify.
- BLOCKED-W*n*: needs the fixture write `W`*n* in `fixture-write-verification-plan.md`; not authorized yet.
- PARTIAL: some evidence exists, with the gap named.
- SUPERSEDED: the approved UI-20 layout replaced this mock, so the replacement is evidenced instead.

## UI-19 (28 mock references)

| # | Mock state | Theme | Viewport | Classic (before) | Clear Glass (after) | Status | Remaining blocker |
|---|---|---|---|---|---|---|---|
| 19.1 | Preview with losses, confirmation unticked | light | 1440×900 | — | — | BLOCKED-W1 | needs the Owner's own change on the fixture before the preview |
| 19.2 | Preview with losses | light | 768×1024 | — | — | BLOCKED-W1 | same |
| 19.3 | Preview with losses | light | 390×844 | — | — | BLOCKED-W1 | same |
| 19.4 | Preview with losses | dark | 1440×900 | — | — | BLOCKED-W1 | same |
| 19.5 | Preview with losses | dark | 768×1024 | — | — | BLOCKED-W1 | same |
| 19.6 | Preview with losses | dark | 390×844 | — | — | BLOCKED-W1 | same |
| 19.7 | Edit command idle | light | 1440×900 | `classic-ui20-default-light.png` | `clear-glass-ui20-default-light.png` | MATCHED | — |
| 19.8 | Edit sheet (phone) | light | 390×844 | `classic-ui20-mobile-390-light.png` | `clear-glass-ui20-mobile-390-light.png` | SUPERSEDED, MATCHED | UI-20 (approved 15 Dec) puts the edit command under the stage on phones; there is no Edit sheet |
| 19.9 | Edit sheet (phone) | dark | 390×844 | `classic-ui20-mobile-390-dark.png` | `clear-glass-ui20-mobile-390-dark.png` | SUPERSEDED, MATCHED | same |
| 19.10 | Settling ("Saving your last change first…") | light | 1440×900 | — | — | BLOCKED-W2 | needs an unsaved canvas change |
| 19.11 | Planning (spinner, Stop) | light | 1440×900 | `classic-ui19-planning-light.png` † | `clear-glass-ui19-planning-light.png` | MATCHED | held for the capture with Slow 3G and 20× CPU throttling (test tooling only) |
| 19.12 | Refused | light | 1440×900 | `classic-ui19-refused-light.png`, `classic-ui19-contrast-light.png` | `clear-glass-ui19-refused-light.png`, `clear-glass-ui19-contrast-light.png` | PARTIAL | captured copy is "That edit is not supported" and "That colour would be hard to read"; the mock's `OUT_OF_SCOPE` copy (Selection scope, heading instruction) is not captured. It looks reachable without writes but was not attempted |
| 19.13 | Refused | light | 768×1024 | `classic-ui19-refused-tablet-768-light.png` † | `clear-glass-ui19-refused-tablet-768-light.png` | PARTIAL | same copy note as 19.12 |
| 19.14 | Preview, no losses | light | 1440×900 | `classic-ui19-preview-light.png` | `clear-glass-ui19-preview-light.png` | MATCHED | — |
| 19.15 | Preview, no losses | light | 768×1024 | `classic-ui19-preview-tablet-768-light.png` † | `clear-glass-ui19-preview-tablet-768-light.png` | MATCHED | — |
| 19.16 | Loss details expanded (phone) | light | 390×844 | — | — | BLOCKED-W1 | needs the W1 loss state |
| 19.17 | Applying | light | 1440×900 | — | — | BLOCKED-W3 | needs an Apply |
| 19.18 | Applying | light | 390×844 | — | — | BLOCKED-W3 | same |
| 19.19 | Applied · saved | light | 1440×900 | `classic-ui19-applied-light.png` | `clear-glass-ui19-applied-light.png` | HISTORICAL | taken before the round 3 amendments; needs refreshed verification through W3 |
| 19.20 | Applied · saved | dark | 1440×900 | `classic-ui19-applied-dark.png` | `clear-glass-ui19-applied-dark.png` | HISTORICAL | taken before the round 3 amendments. In this capture the dark AI action and tag are white on `#a88bfa` (2.71:1); the amended build is 7.06:1. Needs refreshed verification through W3 |
| 19.21 | Stale + Revalidate | light | 1440×900 | — | — | BLOCKED-W4 | needs a second writer to change the canvas while the preview is open |
| 19.22 | `VALUES_CHANGED` | light | 1440×900 | — | — | BLOCKED-W5 | needs a second writer to change a value the preview is based on |
| 19.23 | Whole-story scope | light | 1440×900 | `classic-ui19-story-light.png` † | `clear-glass-ui19-story-light.png` | MATCHED | — |
| 19.24 | Scene menu + duration | light | 1440×900 | `classic-ui19-scenemenu-light.png` † | `clear-glass-ui19-scenemenu-light.png` | MATCHED | menu opened only, nothing set |
| 19.25 | Scene menu + duration (bottom sheet) | light | 390×844 | `classic-ui19-scenemenu-mobile-390-light.png` † | `clear-glass-ui19-scenemenu-mobile-390-light.png` | MATCHED | — |
| 19.26 | Save conflict | light | 1440×900 | — | — | BLOCKED-W6 | needs two competing saves |
| 19.27 | Viewer | dark | 1440×900 | — | — (light, Clear Glass only: `../web-viewer-clear-glass-light.png`, round 1) | BLOCKED-W7 | needs a Viewer grant on the fixture; the round 1 grant was revoked |
| 19.28 | MAINTENANCE | light | 1440×900 | — | — | BLOCKED-W8 | needs a read-only canvas authority; no fixture write, but the stack must run in a different mode |

Implemented UI-19 states with no mock row, kept as supporting evidence:
- Preview with a note (`*-ui19-preview-note-{light,dark}.png`): MATCHED.
- Contrast refusal in dark (`*-ui19-contrast-dark.png`): MATCHED.
- Dark preview (`*-ui19-preview-dark.png`): MATCHED.
- Dark refusal (`*-ui19-refused-dark.png`): MATCHED.

## UI-20 (11 mock references)

| # | Mock state | Theme | Viewport | Classic (before) | Clear Glass (after) | Status | Remaining blocker |
|---|---|---|---|---|---|---|---|
| 20.1 | Default, all collapsed | light | 1440×900 | `classic-ui20-default-light.png` | `clear-glass-ui20-default-light.png` | MATCHED | — |
| 20.2 | Default | dark | 1440×900 | `classic-ui20-default-dark.png` | `clear-glass-ui20-default-dark.png` | MATCHED | — |
| 20.3 | Default | light | 768×1024 (exact) | `classic-ui20-tablet-768-light.png` † | `clear-glass-ui20-tablet-768-light.png` | MATCHED | the earlier 820×1180 pairs stay as extra evidence |
| 20.4 | Default | light | 390×844 | `classic-ui20-mobile-390-light.png` | `clear-glass-ui20-mobile-390-light.png` | MATCHED | dark pair also exists |
| 20.5 | Storyboard open | light | 1440×900 | `classic-ui20-storyboard-light.png` | `clear-glass-ui20-storyboard-light.png` | MATCHED | dark pair also exists |
| 20.6 | Storyboard open (overlay) | light | 768×1024 | `classic-ui20-storyboard-tablet-768-light.png` † | `clear-glass-ui20-storyboard-tablet-768-light.png` | MATCHED | — |
| 20.7 | Storyboard open (bottom sheet) | light | 390×844 | `classic-ui20-storyboard-mobile-390-light.png` † | `clear-glass-ui20-storyboard-mobile-390-light.png` | MATCHED | — |
| 20.8 | Projects open | light | 1440×900 | `classic-ui20-projects-light.png` | `clear-glass-ui20-projects-light.png` | MATCHED | dark pair also exists |
| 20.9 | AI Chat open | light | 1440×900 | `classic-ui20-chat-light.png` | `clear-glass-ui20-chat-light.png` | MATCHED | dark pair also exists |
| 20.10 | Canvas selection, Inspector | light | 1440×900 | `classic-ui20-inspector-light.png` † | `clear-glass-ui20-inspector-light.png` | MATCHED | one click with no movement selects the "web" group (7 objects); no write |
| 20.11 | Rail tooltip | light | 1440×900 | DOM: `title` on each rail control | same | PARTIAL | the tooltip is the native `title` attribute, which the browser draws outside the page. A DevTools screenshot cannot capture it and neither look can style it. The titles are the same on both builds (Projects, Storyboard, History, AI Chat, More, Share, New story, Export, Dark theme). Observation for the developer: there is no focus tooltip, as UI-20 rule 1 asks; this predates LI-1 and LI-1 does not change it |

## Totals

There are 39 mock references.

| Status | Count | Rows |
|---|---|---|
| MATCHED | 19 | UI-19: 19.7, 19.8, 19.9, 19.11, 19.14, 19.15, 19.23, 19.24, 19.25 (19.8 and 19.9 are SUPERSEDED by the UI-20 layout). UI-20: 20.1–20.10 |
| PARTIAL | 3 | 19.12, 19.13 (refusal copy), 20.11 (native tooltip) |
| HISTORICAL | 2 | 19.19, 19.20 |
| BLOCKED (needs W1–W8) | 15 | 19.1–19.6, 19.10, 19.16, 19.17, 19.18, 19.21, 19.22, 19.26, 19.27, 19.28 |

**Web state coverage is PARTIAL.**

Still BLOCKED, as directed:
- iOS UI-21 screens beyond Projects and Settings.
- Live Reduce Motion toggle and Dynamic Type AX sizes.
- Visual recordings.
- Spec 05 performance measurements.
