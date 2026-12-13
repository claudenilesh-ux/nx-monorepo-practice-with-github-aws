# C2b screenshot evidence index

Harness screenshots (`harness/`) show the real `CanvasWorkspace` → `CreatorStudio` → `Whiteboard` code, bundled with esbuild
against a local mock API (no Clerk, no database). The harness header is one row, so between 600 and 900 px wide it leaves
empty the room the editor reserves for its two-row header. Authenticated application screenshots (`app/`) come from the
signed-in run. **Developer visual acceptance of the implemented Studio: accepted 2026-12-13** (harness 01–15 and `app/` 01–14;
the UI-15 design direction was authorised separately).

## Harness (15)

| # | File | Viewport | Theme | Role | State shown |
|---|---|---|---|---|---|
| 01 | `01-desktop-1440-light-preview.jpeg` | 1440×900 | light | Owner | storyboard, 16:9 preview with captions, timeline, inspector, AI Chat open |
| 02 | `02-desktop-1440-canvas-selection-inspector.jpeg` | 1440×900 | light | Owner | Canvas view, real-click selection `2,000,000`, inspector Properties |
| 03 | `03-desktop-1440-export-dialog.jpeg` | 1440×900 | light | Owner | export dialog (MP4/PNG/PDF, aspect, captions, watermark) |
| 04 | `04-desktop-1440-dark-scene02.jpeg` | 1440×900 | dark | Owner | scene 02 current |
| 05 | `05-tablet-768-light.jpeg` | 768×1024 | light | Owner | medium layout: preview, timeline, storyboard row, inspector row |
| 06 | `06-mobile-390-light.jpeg` | 390×844 | light | Owner | narrow layout, Scenes / Inspector sheet buttons |
| 07 | `07-mobile-390-scenes-drawer.jpeg` | 390×844 | light | Owner | Scenes sheet open |
| 08 | `08-mobile-390-dark-viewer-inspector.jpeg` | 390×844 | dark | Viewer | view-only notice, no Canvas toggle |
| 09 | `09-mobile-844x390-landscape.jpeg` | 844×390 | light | Owner | phone landscape: preview left, timeline + sheets right (stage 289×163) |
| 10 | `10-desktop-1440-empty-chat-open.jpeg` | 1440×900 | light | Owner | empty state, New story, AI Chat open |
| 11 | `11-mobile-390-empty.jpeg` | 390×844 | light | Owner | empty state on a phone |
| 12 | `12-desktop-1440-preview-9x16.jpeg` | 1440×900 | light | Owner | portrait (9:16) preview of a landscape story |
| 13 | `13-mobile-390-export-dialog.jpeg` | 390×844 | light | Owner | export dialog on a phone, every control 44 px |
| 14 | `14-tablet-768-dark-scene02.jpeg` | 768×1024 | dark | Owner | tablet dark, scene 02 |
| 15 | `15-nb3-viewer-downgrade-export-done.jpeg` | 1440×900 | light | Owner → Viewer | NB3: export started as Owner, role downgraded mid-run (board reloaded as view-only), export completed with Download |

Coverage: desktop / tablet / mobile ✓; light / dark ✓ (desktop, tablet, mobile); portrait and landscape devices ✓ (390×844,
844×390); portrait frame (9:16) and square (1:1, measured) ✓; AI Chat open ✓; inspector ✓; empty ✓; Viewer ✓; export ✓.
Not in the harness set: Editor role (same UI as Owner without Share; covered by the signed-in run).

## Authenticated application (`app/`)

Signed-in, isolated stack `archloom-c1acc`, Clerk development test accounts, synthetic project "C2b acceptance synthetic k4cei".

| # | File | Viewport | Theme | Identity / role | Shows |
|---|---|---|---|---|---|
| 01 | `01-1440-light-owner-preview-scene02.png` | 1440×900 | light | owner / OWNER | Preview, scene 02 current, AI Chat |
| 02 | `02-1440-light-owner-canvas-selection-restyled.png` | 1440×900 | light | owner / OWNER | Canvas view, real-click selection, inspector, restyle saved |
| 03 | `03-1440-light-owner-export-done.png` | 1440×900 | light | owner / OWNER | MP4 export done, Download |
| 04 | `04-1440-dark-editor-canvas-selection.png` | 1440×900 | dark | editor / EDITOR | Canvas selection, New story, no Share |
| 05 | `05-1440-light-viewer-studio.jpeg` | 1440×900 | light | viewer / VIEWER | view-only, no Canvas toggle, no New story, Export |
| 06 | `06-1440-light-outsider-no-access.jpeg` | 1440×900 | light | outsider / none | no-access card |
| 07 | `07-1440-light-viewer-export-916-done.jpeg` | 1440×900 | light | viewer / VIEWER | 9:16 MP4 export done |
| 08 | `08-1440-dark-editor-downgraded-export-done.jpeg` | 1440×900 @2x | dark | editor / EDITOR → VIEWER | downgrade mid-export: export completed, Studio view-only |
| 09 | `09-1440-light-viewer-revoked-mid-export.jpeg` | 1440×900 | light | viewer / revoked | revocation at frame 765/899: workspace closed, no Download |
| 10 | `10-1440x900-light-owner-preview.jpeg` | 1440×900 | light | owner / OWNER | Preview, scene 04 |
| 11 | `11-1440x900-dark-owner-preview.jpeg` | 1440×900 | dark | owner / OWNER | Preview, scene 04 |
| 12 | `12-768x1024-dark-owner-scene02.jpeg` | 768×1024 touch | dark | owner / OWNER | medium layout, scene 02 at 7.5 s |
| 13 | `13-390x844-dark-owner-scene02.jpeg` | 390×844 @2x touch | dark | owner / OWNER | narrow layout, Scenes/Inspector sheets, scene 02 |
| 14 | `14-844x390-dark-owner-scene02.jpeg` | 844×390 @2x landscape | dark | owner / OWNER | phone landscape |

Measured: no horizontal overflow at 768, 390 or 844×390 (`scrollWidth` = viewport); 390×844 no Studio control under 44 px.
Not captured signed-in: invalid-document recovery (harness only); Viewer at tablet/phone sizes (harness `08`).
