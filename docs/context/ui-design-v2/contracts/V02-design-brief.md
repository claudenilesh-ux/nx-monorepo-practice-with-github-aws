# V02 design brief — DRAFT

## Token candidates (user supplied, not independently sampled)
| Role | Light value |
|---|---|
| Accent / primary | #FC575B |
| Text | #172454 |
| Surface / canvas | #FFFFFF |
| App background | #F7F7F8 |
| Selected | #EEF0F6 |
| Secondary text | #65748B |
| Border | #E8EAEC |
| Grid dots | #C5CBD4 |
| Learning highlight | #2463EB |
| Processing fill/stroke | #EFF6FF / #2463EB |
| Data fill/stroke | #FEF3C7 / #B4530B |
| Success fill/stroke | #F0FDF4 / #16A34A |
| AI fill/stroke | #F5F3FF / #7C3AED |
| Error fill/stroke | #FEE2E2 / #FC575B |
| Infrastructure fill/stroke | #F8FAFC / #65748B |

Dark candidates (proposed): app #252525, canvas #0D0D0D, panel #181818, elevated #303030, text #F5F5F5, muted #A8B0BE, border #363636, dots #555555. Check contrast; coral with white text may require a darker action variant or dark text for small labels. Preserve recognizable coral accent. Typography: Plus Jakarta Sans candidate for UI, Excalifont/Virgil or Kalam candidate for sketch lettering. Verify exact family/weights locally if possible and licensing; no font files bundled. Use local licensed fonts in implementation. 

## Geometry (estimated from references, tune in mock)
Desktop: rail 44–52px; expanded sidebar 240–272px; tutor 360–430px (resizable/collapsible); canvas flex remainder, 12–16px corner radius; panel gaps 10–14px; compact 36–44px controls; subtle 1px borders and restrained shadow; dots spaced ~24px. Exclude browser chrome. Reference screenshot dimensions differ; normalize to viewport before comparing. Sidebar contains new lesson/board, search, current board/page list, recents and settings. Tutor contains header, conversation, contextual chips, composer, audio/speed/language and submit/cancel. Canvas contains floating outline, zoom and select/pan/write tools. Use tooltips and focus states. Tablet collapses nav and uses drawer; mobile uses canvas and tutor tabs/sheet rather than three tiny columns. Export frame excludes application chrome.

## Boundaries
Reuse shared CSS token ownership (verify actual paths), Lit UIC/SIC and React Flow. No production design changes now. Visual reference does not grant functionality. Approved behavior/security specs retain priority. Standard vs Cinematic changes scene presentation only; vertical output reflows content rather than cropping. All mock labels/data synthetic. Keep existing professional editor available; defer new enterprise features. 

## R03 candidate freeze
See ../V02-R03-visual-reconciliation.md. Exact candidate values are review proposals; real fonts and final visual sign-off remain pending. No implementation improvisation.

## Readiness corrections (2026-12-04, approved)
Light secondary text and placeholders `#5D6B82` (supersedes `#65748B` for text); light error and destructive actions `#B91C1C` with white, dark `#F87171` with `#172454`; Excalifont Regular only; Plus Jakarta Sans 800 only for the wordmark. Live control placement and omitted mock items: [readiness review](../v20201-review/README.md).
Form-control borders use `#7C879C` (light) and `#737373` (dark); panel dividers unchanged. The developer approved these corrected visuals on 2026-12-04; application Functional and Visual DoD are recorded in the implementation report.
