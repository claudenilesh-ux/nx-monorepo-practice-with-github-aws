# V02 R03 actual-font visual evidence — DRAFT, developer approval pending (2026-12-04)

Review in order: [specimen.png](specimen.png) → [master PDF](../ARCHLOOM-UI-V02.pdf) → [UI index](../ui-index-v02.md). Raw results: [render-audit.json](render-audit.json). Fonts: [FONTS.md](../fonts/FONTS.md).

Rendered with HeadlessChrome/151.0.7922.34 (R03 substitute renders used Chromium 144.0.7559.96). Static mock evidence only; application Functional and Visual DoD are NOT RUN.

## Results (60 R03 previews)

| Check | Result |
|---|---|
| Platform fonts (CDP) | Plus Jakarta Sans 41524 glyphs and Excalifont 8578 glyphs, both custom fonts. 1275 glyphs (2.5%) use system fonts, all symbol placeholders: ↻ ⌄ ⌕ ▣ ▤ ▧ ▱ ◉ ◷ ☰ ♡ ♧ ⚙ ✓ ✦ ＋ and ideographic space. No letter or digit falls back. |
| Computed weights | Plus Jakarta Sans 400, 600, 700, and 800 for the wordmark only. Excalifont 400 only |
| Panel widths vs R03-render-metrics.json | PASS: rail, sidebar, tutor and canvas identical on every page that reports them |
| Document overflow / off-viewport text | PASS: none |
| Multi-line wraps in buttons, pills, headings | PASS: none |
| Text clipping | Only content below the fold of the scrollable tutor thread. One new item: "3. Peel" on UI-13 mobile-keyboard |
| Text contrast (HTML text, disabled excluded) | PASS after corrections, except the coral part of the wordmark (2.95:1, logotype exemption). Full state matrix: [contrast-matrix.md](../v20201-review/contrast-matrix.md) |
| Visual inspection (contact sheets) | Pre-existing: "Check understanding" wraps in the lesson outline; "Freehand stroke" label touches the wave (UI-06, Spec 02); UI-18 zoom control sits under the playback bar (Spec 03) |
| Historical R01 (UI-16, UI-17: 8 PNGs, 8 HTML) | Unchanged |

## Measured geometry (CSS px, from the previews)

| Item | Desktop 1440×900 | Tablet 768×1024 | Mobile 390×844 |
|---|---|---|---|
| Shell inset / gap | 10 / 10 | 10 / 10 | 8 (bottom 62) / 5 |
| Rail / rail button | 46 / 40 | 46 / 40 | 44 / 44 |
| Sidebar / tutor | 242 / 380 docked | tutor overlay 350 | tutor 325 over canvas |
| Canvas radius / dot grid | 14 / 24 | 14 / 24 | 14 / 24 |
| Tutor header height | 60 | 60 | 54 |
| Composer padding / textarea height | 12 / 66 | 12 / 66 | 8 / 66 |
| Toolbar button / gap / icon | 36 / 3 / 19 | 36 / 3 / 19 | 44 / 2 / 19 |
| Toolbar height / radius / bottom offset inside border | 48 / 12 / 14 | 48 / 12 / 14 | 54 / 12 / 9 |
| Body type | 14/21 | 14/21 | 14/21 |

## Corrections applied after the readiness review (2026-12-04)

Light secondary text `#5D6B82`; light error and destructive `#B91C1C`; dark error `#F87171` (proposed); Excalifont Regular only; Plus Jakarta Sans 800 for the wordmark only. Open decisions, control placement and the source change list: [readiness review](../v20201-review/README.md).
