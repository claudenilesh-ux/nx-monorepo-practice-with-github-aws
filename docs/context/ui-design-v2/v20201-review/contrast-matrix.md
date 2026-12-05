# V2.02.01 contrast matrix (2026-12-04)

WCAG 2.2 AA: 4.5:1 for text (all sizes used here are treated as normal text), 3:1 for focus indicators and icons or states needed to identify a control. Ratios are computed from the token values in the rendered previews; the rendered text audit of all 60 R03 previews is reported below. Hover, focus, selected and error pairs are computed from the CSS, not captured from interaction. Application behaviour is NOT RUN.


## Light

| Element | State | Pair | Ratio | Required | Result | Note |
|---|---|---|---|---|---|---|
| Primary text | default (app) | `#172454` on `#F7F7F8` | 13.84:1 | 4.5:1 | PASS |
| Primary text | default (surface) | `#172454` on `#FFFFFF` | 14.82:1 | 4.5:1 | PASS |
| Primary text | default (canvas) | `#172454` on `#FFFFFF` | 14.82:1 | 4.5:1 | PASS |
| Primary text | hover / selected (sel) | `#172454` on `#EEF0F6` | 13.01:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (app) | `#5D6B82` on `#F7F7F8` | 5.04:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (surface) | `#5D6B82` on `#FFFFFF` | 5.40:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (canvas) | `#5D6B82` on `#FFFFFF` | 5.40:1 | 4.5:1 | PASS |
| Secondary text and placeholder | hover / selected (sel) | `#5D6B82` on `#EEF0F6` | 4.74:1 | 4.5:1 | PASS |
| Error text | default (app) | `#B91C1C` on `#F7F7F8` | 6.04:1 | 4.5:1 | PASS |
| Error text | default (surface) | `#B91C1C` on `#FFFFFF` | 6.47:1 | 4.5:1 | PASS |
| Error text | default (canvas) | `#B91C1C` on `#FFFFFF` | 6.47:1 | 4.5:1 | PASS |
| Error text | hover / selected (sel) | `#B91C1C` on `#EEF0F6` | 5.68:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (app) | `#2463EB` on `#F7F7F8` | 4.83:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (surface) | `#2463EB` on `#FFFFFF` | 5.17:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (canvas) | `#2463EB` on `#FFFFFF` | 5.17:1 | 4.5:1 | PASS |
| Learning / link / chip text | hover / selected (sel) | `#2463EB` on `#EEF0F6` | 4.54:1 | 4.5:1 | PASS |
| Primary button | default | `#172454` on `#FC575B` | 4.70:1 | 4.5:1 | PASS |
| Primary button | hover | `#172454` on `#FF777A` | 5.77:1 | 4.5:1 | PASS |
| Destructive button | default | `#FFFFFF` on `#B91C1C` | 6.47:1 | 4.5:1 | PASS |
| Destructive button | hover | `#FFFFFF` on `#991B1B` | 8.31:1 | 4.5:1 | PASS |
| Selected drawing tool icon | pressed | `#172454` on `#FC575B` | 4.70:1 | 3:1 | PASS |
| Stroke swatch button | default | `#FFFFFF` on `#2463EB` | 5.17:1 | 4.5:1 | PASS |
| Notice / hint | default | `#794B10` on `#FFF0D6` | 6.61:1 | 4.5:1 | PASS |
| Notice / hint | composer | `#794B10` on `#FFF5E5` | 6.88:1 | 4.5:1 | PASS |
| Question bubble | default | `#172454` on `#E8EFFF` | 12.86:1 | 4.5:1 | PASS |
| Focus ring (2px) | against app | `#2463EB` on `#F7F7F8` | 4.83:1 | 3:1 | PASS |
| Focus ring (2px) | against surface | `#2463EB` on `#FFFFFF` | 5.17:1 | 3:1 | PASS |
| Focus ring (2px) | against canvas | `#2463EB` on `#FFFFFF` | 5.17:1 | 3:1 | PASS |
| Focus ring (2px) | against sel | `#2463EB` on `#EEF0F6` | 4.54:1 | 3:1 | PASS |
| Disabled controls | disabled (opacity .4) | `#172454` on `#FFFFFF` | 14.82:1 | — | EXEMPT | WCAG exempts inactive controls; native `disabled` carries the state
| Wordmark "LOOM" | logotype | `#FC575B` on `#F7F7F8` | 2.95:1 | — | EXEMPT | Logotype exemption (1.4.3)
| Panel divider | decorative | `#E8EAEC` on `#FFFFFF` | 1.21:1 | — | EXEMPT | Form controls use the token below

## Dark

| Element | State | Pair | Ratio | Required | Result | Note |
|---|---|---|---|---|---|---|
| Primary text | default (app) | `#F5F5F5` on `#252525` | 14.06:1 | 4.5:1 | PASS |
| Primary text | default (surface) | `#F5F5F5` on `#181818` | 16.29:1 | 4.5:1 | PASS |
| Primary text | default (canvas) | `#F5F5F5` on `#0D0D0D` | 17.83:1 | 4.5:1 | PASS |
| Primary text | hover / selected (sel) | `#F5F5F5` on `#303030` | 12.11:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (app) | `#A8B0BE` on `#252525` | 7.02:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (surface) | `#A8B0BE` on `#181818` | 8.13:1 | 4.5:1 | PASS |
| Secondary text and placeholder | default (canvas) | `#A8B0BE` on `#0D0D0D` | 8.90:1 | 4.5:1 | PASS |
| Secondary text and placeholder | hover / selected (sel) | `#A8B0BE` on `#303030` | 6.05:1 | 4.5:1 | PASS |
| Error text | default (app) | `#F87171` on `#252525` | 5.54:1 | 4.5:1 | PASS |
| Error text | default (surface) | `#F87171` on `#181818` | 6.42:1 | 4.5:1 | PASS |
| Error text | default (canvas) | `#F87171` on `#0D0D0D` | 7.03:1 | 4.5:1 | PASS |
| Error text | hover / selected (sel) | `#F87171` on `#303030` | 4.77:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (app) | `#80AAFF` on `#252525` | 6.65:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (surface) | `#80AAFF` on `#181818` | 7.70:1 | 4.5:1 | PASS |
| Learning / link / chip text | default (canvas) | `#80AAFF` on `#0D0D0D` | 8.43:1 | 4.5:1 | PASS |
| Learning / link / chip text | hover / selected (sel) | `#80AAFF` on `#303030` | 5.73:1 | 4.5:1 | PASS |
| Primary button | default | `#172454` on `#FC575B` | 4.70:1 | 4.5:1 | PASS |
| Primary button | hover | `#172454` on `#FF777A` | 5.77:1 | 4.5:1 | PASS |
| Destructive button | default | `#172454` on `#F87171` | 5.36:1 | 4.5:1 | PASS |
| Destructive button | hover | `#172454` on `#FCA5A5` | 7.81:1 | 4.5:1 | PASS |
| Selected drawing tool icon | pressed | `#172454` on `#FC575B` | 4.70:1 | 3:1 | PASS |
| Stroke swatch button | default | `#FFFFFF` on `#2463EB` | 5.17:1 | 4.5:1 | PASS |
| Notice / hint | default | `#794B10` on `#FFF0D6` | 6.61:1 | 4.5:1 | PASS |
| Notice / hint | composer | `#794B10` on `#FFF5E5` | 6.88:1 | 4.5:1 | PASS |
| Question bubble | default | `#172454` on `#E8EFFF` | 12.86:1 | 4.5:1 | PASS |
| Focus ring (2px) | against app | `#80AAFF` on `#252525` | 6.65:1 | 3:1 | PASS |
| Focus ring (2px) | against surface | `#80AAFF` on `#181818` | 7.70:1 | 3:1 | PASS |
| Focus ring (2px) | against canvas | `#80AAFF` on `#0D0D0D` | 8.43:1 | 3:1 | PASS |
| Focus ring (2px) | against sel | `#80AAFF` on `#303030` | 5.73:1 | 3:1 | PASS |
| Disabled controls | disabled (opacity .4) | `#F5F5F5` on `#181818` | 16.29:1 | — | EXEMPT | WCAG exempts inactive controls; native `disabled` carries the state
| Wordmark "LOOM" | logotype | `#FC575B` on `#252525` | 4.86:1 | — | EXEMPT | Logotype exemption (1.4.3)
| Panel divider | decorative | `#363636` on `#181818` | 1.47:1 | — | EXEMPT | Form controls use the token below

## Form-control borders (approved and applied 2026-12-04)

Dedicated token for inputs, selects, the composer box and color swatches; panel dividers keep the decorative border.

| Border | Theme | Adjacent background | Ratio | Result |
|---|---|---|---|---|
| `#7C879C` | Light | `#FFFFFF` | 3.62:1 | PASS |
| `#7C879C` | Light | `#F7F7F8` | 3.38:1 | PASS |
| `#7C879C` | Light | `#EEF0F6` | 3.18:1 | PASS |
| `#737373` | Dark | `#181818` | 3.74:1 | PASS |
| `#737373` | Dark | `#252525` | 3.23:1 | PASS |
| `#737373` | Dark | `#0D0D0D` | 4.10:1 | PASS |
| `#737373` | Dark | `#303030` (elevated) | 2.78:1 | Not used: form controls keep their own background on hover and are not placed on the elevated surface |

### Measured states in the previews

Computed styles in headless Chromium with forced hover and focus and `aria-invalid` set, against the actual parent background. Minimum across all visible, enabled controls:

| Control | Default | Hover | Focus | Error |
|---|---|---|---|---|
| Input | 3.62 | 5.40 | 5.17 | 6.42 |
| Select | 3.62 | 5.40 | 5.17 | 6.42 |
| Composer box | 3.62 | 5.40 | 5.17 | n/a |
| Color swatch and property buttons | 3.62 | 3.62 | 5.17 | n/a |

Icon-only buttons and the range accent: 808 measured, minimum 3.16:1 (required 3:1). Native checkboxes keep the browser appearance (user-agent exemption).

## SVG text (measured separately)

478 visible SVG text elements (all Excalifont). Each fill was compared with the dominant colors behind it, sampled from a screenshot with SVG text hidden. All visible labels pass; the tightest is "Important note!" on the dark selection states at 3.56:1, which is 34px large text (required 3:1). One further sample, "Freehand stroke" on the mobile tools state, is fully hidden behind the properties sheet and is not rendered to the user.

## Rendered audit (60 R03 previews)

HTML text: the only item below the threshold is the coral "LOOM" wordmark (39 pages, 2.95:1, logotype). Diagram node strokes are content graphics from the diagram palette in `V02-design-brief.md` and are unchanged, including the infrastructure stroke `#65748B`.

## Not changed

`#EF4444` (3.76:1 on white) and `#65748B` secondary text (4.43:1 on app, 4.17:1 on selected) are superseded for V2. V1 tokens are unchanged.

## Existing editor styles under V2 tokens

These existing rules paint text in the accent colours, so a plain token swap would fail. Proposed V2-scoped overrides in `v2.css`; not in the previews, NOT RUN in the application.

| Rule | Theme | Plain token swap | Proposed override | Override ratio |
|---|---|---|---|---|
| `.history-alert button` link | Light | 3.16:1 | learning #2463eb | 5.17:1 |
| `.share-owner-avatar` initials | Light | 2.09:1 | primary text #172454 | 12.05:1 |
| `.share-member-avatar` initials (copilot) | Light | 2.22:1 | `--accent-copilot` #6d28d9 | 4.91:1 |
| `.history-alert button` link | Dark | 5.63:1 | learning #80aaff | 7.70:1 |
| `.share-owner-avatar` initials | Dark | 5.48:1 | primary text #f5f5f5 | 12.92:1 |
| `.share-member-avatar` initials (copilot) | Dark | 4.54:1 | `--accent-copilot` #a88bfa | 4.54:1 |
