# V3.03 — Export content drawn by hand, and UI fixes

- Spec ID: V3.03. Revision: **2** (2026-12-20). Status: **APPROVED** by the developer on 2026-12-20 ("yes agree").
  Revision 1 → 2: AI editing of drawn content (old unit D2) removed by the developer's decision of 2026-12-20; listed
  in §5 as future work. Each unit starts with its own handoff.
- Baseline: `origin/dev` 7e56689. UI fixes (§4) land on top of PR 86 (`feature/v3.02-clear-glass-screens`) once it
  merges, because they touch files that PR is still changing.
- Request: the developer's message of 2026-12-20 with four screenshots: a board drawn by hand (two boxes, an arrow, a
  caption, a dashed group) that is "Not in a story", the History version row, and the Create visual story dialog.

## 1. Facts (verified on `origin/dev` and PR 86)

| # | Fact | Where |
|---|---|---|
| F1 | Export (PNG, JPG, PDF, MP4) works only on a **story**. The Studio Export button is `disabled={!film}`, and with no story there is no film. A hand-drawn board therefore cannot be downloaded at all | `creator-studio.tsx:223` |
| F2 | Both exporters already turn a `Film` (pages + elements) into PNG and PDF without network, deps or new code paths: web `webExporter` (`canvas-web/exporter.ts`), iOS `nativeExport` (`apps/mobile/src/export.ts`, Skia + share sheet, PR 72) | as named |
| F3 | Every element type the board draws is drawn by `drawEl` (`canvas-core/elements.ts:290`), which both exporters use | — |

## 2. Unit D1 — Download drawn content as PNG or PDF

**Behaviour**

- Export is enabled whenever the board has at least one element, story or not.
- The export dialog gains a **What** choice: `Story` (current behaviour, shown only when a story exists),
  `Whole canvas`, and `Selection (n)` (shown only when something is selected). Default: Selection if any, else Story
  if any, else Whole canvas.
- For Whole canvas and Selection the formats are **PNG and PDF** only (JPG kept if free, MP4 hidden: a drawing has no
  timeline). Watermark toggle as today.
- The picture is the bounding box of the chosen elements plus 40 world units of margin, on the board paper colour,
  at 2 px per unit (the existing `STILL`), capped so the long side is at most 8192 px (browser canvas limit); a
  larger drawing is scaled down and the dialog says so. PDF is one page of that size.
- Viewers may export (as today). Nothing is written to the document; no network call.

**Implementation (smallest path)**

- One pure function in canvas-core: `drawnFilm(doc, ids?) → DrawnLesson` building a one-page `Film` (page rect =
  bounds + margin, `els` = the chosen elements, `duration: 0`). Both exporters take it unchanged (F2, F3).
- Web: `ExportDialog` source choice; iOS: the same choice in the Studio share action, through `nativeExport`.
- No new dependency, no migration, no API change.

**Functional DoD**

| ID | Requirement | Verification |
|---|---|---|
| D1.1 | A board with no story exports Whole canvas as PNG and PDF; files open and show every element | browser, open the file |
| D1.2 | Selection exports only the selected elements, cropped to them | browser + pixel check |
| D1.3 | Story export unchanged (MP4/PNG/PDF) | existing export specs pass |
| D1.4 | Viewer can export; Outsider cannot reach the board | auth matrix (existing) |
| D1.5 | 8192 px cap and message | unit test on `drawnFilm` |
| D1.6 | iOS: same two sources to the share sheet | simulator (needs PR 72 merged) |

## 3. Decisions for the developer

| # | Decision | Recommendation |
|---|---|---|
| Q1 | Export sources: Whole canvas + Selection | Both |
| Q2 | Order | UI fixes (§4) → D1, one PR each |

## 4. UI fixes from the screenshots (unit U1)

Each needs an approved mock ID per `ai-workflow-rules.md` §1. Proposed: reuse the existing Clear Glass contracts
(UI-25 `uic-select`, the PR 86 tokens); no new screens.

| # | Screen | Problem | Fix |
|---|---|---|---|
| U1.1 | History, Create version | `Version name` label, input and both buttons are squeezed on one line with no gap; the input touches the label | Label above a full-width input; Cancel and Create right-aligned below; Enter creates, Escape cancels (`canvas-history.tsx:157`) |
| U1.2 | Create visual story | Style, Aspect and Length are native `<select>`: dark OS menu, blue OS focus ring, not Clear Glass | Use `uic-select` (UI-25) with the "More" group as a heading (`Chat.tsx:192-199`) |
| U1.3 | Create visual story, Brief | Green robot button inside the field | **Not ours:** no such control in `Chat.tsx`; it is a browser extension overlay. No change; noted so it is not chased again |
| U1.4 | Canvas Inspector, Stroke/Background | The last swatch repeats the current colour (looks like a duplicate black / pink); it is really the custom-colour picker | Show the custom swatch as a picker icon (colour wheel), filled only when the value is a custom colour (`Tools.tsx` `Swatches`) |
| U1.5 | Canvas Inspector | Close button shows a square blue selection highlight on open | Focus ring per Clear Glass tokens, not the default highlight; focus the heading, not the close button, on open |
| U1.6 | Canvas Inspector, Font size | `A−` / `A+` wrap onto a second row under S…2XL | One row: S M L XL 2XL with `A−`/`A+` as a compact stepper at the end, or drop `A−`/`A+` (sizes already cover it) |

Visual DoD: before/after screenshots at desktop 1440 and mobile 390, light and dark, for U1.1, U1.2, U1.4–U1.6.

## 5. Out of scope

MP4 of a drawing; transparent PNG; SVG export; turning a drawing into a story; **AI editing of drawn content**
(decided 2026-12-20: the Inspector already covers style edits; a future spec, if wanted, should target layout requests
such as "tidy this up" or "turn this sketch into a diagram"); server-side apply; any paid provider activation; DB migration; new dependencies.
