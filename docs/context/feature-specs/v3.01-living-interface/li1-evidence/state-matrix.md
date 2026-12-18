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
- BLOCKED: no valid way to reach the state on this build without faking it; reason given in the row.
- ‡: captured in the coordinated pass of 18 Dec 2026 with authorised writes on the synthetic fixture only (`fixture-writes.result.txt`). Clear Glass on the branch build (head `ee65417`, evidence-only since `0ee8cd6`), classic on `dev` `84afd0b`.
- PARTIAL: some evidence exists, with the gap named.
- SUPERSEDED: the approved UI-20 layout replaced this mock, so the replacement is evidenced instead.

## UI-19 (28 mock references)

| # | Mock state | Theme | Viewport | Classic (before) | Clear Glass (after) | Status | Remaining blocker |
|---|---|---|---|---|---|---|---|
| 19.1 | Preview with losses, confirmation unticked | light | 1440×900 | `classic-ui19-losses-light.png` ‡ | `clear-glass-ui19-losses-light.png` ‡ | MATCHED | — |
| 19.2 | Preview with losses | light | 768×1024 | `classic-ui19-losses-tablet-768-light.png` ‡ | `clear-glass-ui19-losses-tablet-768-light.png` ‡ | MATCHED | — |
| 19.3 | Preview with losses | light | 390×844 | `classic-ui19-losses-mobile-390-light.png` ‡ | `clear-glass-ui19-losses-mobile-390-light.png` ‡ | MATCHED | details collapsed by default on phones |
| 19.4 | Preview with losses | dark | 1440×900 | `classic-ui19-losses-dark.png` ‡ | `clear-glass-ui19-losses-dark.png` ‡ | MATCHED | — |
| 19.5 | Preview with losses | dark | 768×1024 | `classic-ui19-losses-tablet-768-dark.png` ‡ | `clear-glass-ui19-losses-tablet-768-dark.png` ‡ | MATCHED | — |
| 19.6 | Preview with losses | dark | 390×844 | `classic-ui19-losses-mobile-390-dark.png` ‡ | `clear-glass-ui19-losses-mobile-390-dark.png` ‡ | MATCHED | — |
| 19.7 | Edit command idle | light | 1440×900 | `classic-ui20-default-light.png` | `clear-glass-ui20-default-light.png` | MATCHED | — |
| 19.8 | Edit sheet (phone) | light | 390×844 | `classic-ui20-mobile-390-light.png` | `clear-glass-ui20-mobile-390-light.png` | SUPERSEDED, MATCHED | UI-20 (approved 15 Dec) puts the edit command under the stage on phones; there is no Edit sheet |
| 19.9 | Edit sheet (phone) | dark | 390×844 | `classic-ui20-mobile-390-dark.png` | `clear-glass-ui20-mobile-390-dark.png` | SUPERSEDED, MATCHED | same |
| 19.10 | Settling ("Saving your last change first…") | light | 1440×900 | `classic-ui19-settling-light.png` ‡ | `clear-glass-ui19-settling-light.png` ‡ | MATCHED | held with Slow 3G and 4× CPU (test tooling only). Extra: `clear-glass-ui19-settling-timeout-light.png` ("Your last change is still saving…"), Clear Glass only |
| 19.11 | Planning (spinner, Stop) | light | 1440×900 | `classic-ui19-planning-light.png` † | `clear-glass-ui19-planning-light.png` | MATCHED | held for the capture with Slow 3G and 20× CPU throttling (test tooling only) |
| 19.12 | Refused | light | 1440×900 | `classic-ui19-refused-light.png`, `classic-ui19-contrast-light.png`, `classic-ui19-refused-canvas-light.png` ‡ | `clear-glass-ui19-refused-light.png`, `clear-glass-ui19-contrast-light.png` | PARTIAL | refused layout matched with the `EDIT_UNSUPPORTED` and `LOW_CONTRAST` copy. The mock's `OUT_OF_SCOPE` copy comes only from a provider plan (`apps/tutor-service/src/ai/edit.ts:48`); the deterministic Rehearse planner (`edit-plan.ts:796`) never returns it, and providers stay off. BLOCKED for that copy. Supporting automated evidence: `check-edit-plan.spec.ts:147-151` (scope widening refused as `OUT_OF_SCOPE`) |
| 19.13 | Refused | light | 768×1024 | `classic-ui19-refused-tablet-768-light.png` † | `clear-glass-ui19-refused-tablet-768-light.png` | PARTIAL | same copy note as 19.12 |
| 19.14 | Preview, no losses | light | 1440×900 | `classic-ui19-preview-light.png` | `clear-glass-ui19-preview-light.png` | MATCHED | — |
| 19.15 | Preview, no losses | light | 768×1024 | `classic-ui19-preview-tablet-768-light.png` † | `clear-glass-ui19-preview-tablet-768-light.png` | MATCHED | — |
| 19.16 | Loss details expanded (phone) | light | 390×844 | `classic-ui19-losses-expanded-mobile-390-light.png` ‡ | `clear-glass-ui19-losses-expanded-mobile-390-light.png` ‡ | MATCHED | dark pair also exists |
| 19.17 | Applying | light | 1440×900 | `classic-ui19-applying-light.png` ‡ | `clear-glass-ui19-applying-light.png` ‡ | MATCHED | held with Slow 3G and 20× CPU |
| 19.18 | Applying | light | 390×844 | `classic-ui19-applying-mobile-390-light.png` ‡ | `clear-glass-ui19-applying-mobile-390-light.png` ‡ | MATCHED | same |
| 19.19 | Applied · saved | light | 1440×900 | `classic-ui19-applied-r4-light.png` ‡ | `clear-glass-ui19-applied-r4-light.png` ‡ | MATCHED | refreshed on the amended build. The older `*-ui19-applied-light.png` pair is HISTORICAL (pre-amendment) |
| 19.20 | Applied · saved | dark | 1440×900 | `classic-ui19-applied-r4-dark.png` ‡ | `clear-glass-ui19-applied-r4-dark.png` ‡ | MATCHED | amended build: AI action and tag `#0f0f10` on `#a88bfa` (7.06:1); classic keeps white (2.71:1, pre-existing, recorded only). The older `*-ui19-applied-dark.png` pair is HISTORICAL |
| 19.21 | Stale + Revalidate | light | 1440×900 | — | — | BLOCKED | no normal app path: while a preview is staged the board is read-only, and a competing save from a second tab surfaces at Apply as the 409 conflict (19.26), not as stale. Covered by automated tests only (`studio-edit.spec.tsx:202` "stale: a newer revision keeps the preview, hides Apply and offers Revalidate", `c3-staging.spec.ts:233-311`). Not forced |
| 19.22 | `VALUES_CHANGED` | light | 1440×900 | — | — | BLOCKED | same reason as 19.21; supporting automated evidence `c3-staging.spec.ts:233-311` |
| 19.23 | Whole-story scope | light | 1440×900 | `classic-ui19-story-light.png` † | `clear-glass-ui19-story-light.png` | MATCHED | — |
| 19.24 | Scene menu + duration | light | 1440×900 | `classic-ui19-scenemenu-light.png` † | `clear-glass-ui19-scenemenu-light.png` | MATCHED | menu opened only, nothing set |
| 19.25 | Scene menu + duration (bottom sheet) | light | 390×844 | `classic-ui19-scenemenu-mobile-390-light.png` † | `clear-glass-ui19-scenemenu-mobile-390-light.png` | MATCHED | — |
| 19.26 | Save conflict | light | 1440×900 | — | `clear-glass-ui19-conflict-light.png` ‡ | PARTIAL | Clear Glass only (real 409 from two Owner tabs). Classic pair not taken: it needs two more competing saves on the fixture, and further fixture writes are not authorised (18 Dec final execution). Supporting automated evidence: `studio-edit.spec.tsx:165` (conflict says Not saved; Applied · saved only after Keep mine) |
| 19.27 | Viewer | dark | 1440×900 | — | `clear-glass-ui19-viewer-dark.png` ‡ | PARTIAL | Clear Glass only (Viewer role, no Edit with AI). Classic pair not taken: it needs a new Viewer grant, and permission changes are not authorised (18 Dec final execution). Supporting automated evidence: `canvas-workspace.spec.tsx:619` (Viewer read only) and the round 1 Viewer check (`permissions.result.txt`) |
| 19.28 | MAINTENANCE | light | 1440×900 | — | — | BLOCKED | MAINTENANCE comes only from a canvas format refusal (`canvas-store.ts`, `schemaVersion > writeFormat`). Reaching it needs a different stack mode or a crafted document; not faked, no global switch. Supporting automated evidence: `canvas-workspace.spec.tsx:128` (FROZEN and MAINTENANCE read only, nothing saved) and `:619` |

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
| 20.11 | Rail tooltip | light | 1440×900 | DOM: `title` on each rail control | same | PARTIAL | two separate gaps. (a) Capture limitation: the tooltip is the native `title` attribute, which the browser draws outside the page, so a DevTools screenshot cannot capture it and neither look can style it. The titles are the same on both builds (Projects, Storyboard, History, AI Chat, More, Share, New story, Export, Dark theme). (b) Product limitation, pre-existing: a native `title` shows on mouse hover only, so keyboard focus gets no tooltip, which UI-20 rule 1 asks for. This predates LI-1 (same markup on `dev`), LI-1 does not change it, and fixing it is a product change outside LI-1 |

## Totals

There are 39 mock references.

| Status | Count | Rows |
|---|---|---|
| MATCHED (direct) | 29 | UI-19: 19.1–19.7, 19.10, 19.11, 19.14–19.20, 19.23–19.25. UI-20: 20.1–20.10 |
| SUPERSEDED and MATCHED | 2 | 19.8, 19.9: the approved UI-20 layout has no phone Edit sheet; the replacement layout is matched |
| PARTIAL | 5 | 19.12, 19.13 (`OUT_OF_SCOPE` copy), 19.26, 19.27 (Clear Glass only), 20.11 (native tooltip) |
| BLOCKED | 3 | 19.21 stale, 19.22 `VALUES_CHANGED`, 19.28 MAINTENANCE |

**Web state coverage is PARTIAL: 29 directly matched, 2 superseded and matched, 5 partial, 3 blocked (39).** R3-3 stays PARTIAL.

**Final execution audit (18 Dec 2026).** Every matched pair was rechecked: both files exist, both have the row's exact viewport in pixels, and spot checks (19.1) show the same content, panel state, selection, scope and playhead (0:05). The 8 unmatched rows were investigated again. None has a supported path that doesn't need a provider, a forced state, a fixture write or a permission change, so they stay PARTIAL or BLOCKED. Supporting automated evidence is named in each row. The next-app suite that contains those tests passed on the merged tree (see README, regression).

Still BLOCKED (host load 10 to 30 during this pass, never quiet):
- iOS UI-21 V01/V02 beyond Projects and Settings, mobile board/lesson comparison, Projects error contrast on iOS.
- Live Reduce Motion OFF→ON→OFF and Dynamic Type AX sizes.
- Visual recordings.
- Spec 05 performance measurements.
