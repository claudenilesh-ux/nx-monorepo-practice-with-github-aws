# V2.03 Unit 02 — Global design tokens

- Parent: `overview.md` (APPROVED 2026-12-07), unit 02 row; developer decision DD5: one TypeScript token source plus a parity test.
- Depends on: unit 01 (LOCALLY COMPLETE).
- Status: **LOCALLY COMPLETE** (2026-12-07). Approved by the developer 2026-12-07: Q1 yes (dark board world, pages keep their paper), Q2 add Instrument Serif, Q3 shadow stays local.

## Objective

Make the web app and the future mobile app share one set of V2 design tokens. Today the same values are written three times:

| Where | What | Problem |
|---|---|---|
| `libs/design-tokens/src/v2.scss` (+ `_spacing`, `_radius`, `_typography`) | V2 light/dark roles as CSS variables, scoped to `[data-ui="v2"]` | Web only. Native code cannot read SCSS. |
| `libs/canvas-web/src/lib/Tutor.tsx` (`.tutor { --bg-base: … }`) | A hard-coded copy of the V2 **light** values | Ignores dark theme. Drifts when `v2.scss` changes. |
| magic-canvas `apps/mobile/src/theme.ts` (arrives in unit 08) | Its own light/dark palette, with different values (e.g. dark base `#0f1320` against V2 `#252525`) | A second design system. |

After this unit there is one data source for native and canvas code, `tokens.ts`. It is guarded against drift from `v2.scss`, and the canvas web UI uses the live V2 CSS variables.

## Approach

`v2.scss` stays the **web owner**, as its header already says. It is accepted V2 work, and V2 routes and Lit components read its CSS variables. It is not rewritten or generated. `tokens.ts` is the same roles as plain data, for code that cannot read CSS: React Native (milestone B), and canvas drawing on a 2D context. A Jest **parity spec** fails when the two disagree.

Rejected alternative: generate `v2.scss` from `tokens.ts`. That adds a build step to an accepted, working stylesheet, and the gain only matters if tokens change often.

## Scope

### 1. `libs/design-tokens` becomes a TypeScript-importable library too

- `src/tokens.ts`: a typed, `as const` object.
  - `color.light` and `color.dark`: every colour variable in `[data-ui="v2"]` and `[data-ui="v2"][data-theme="dark"]`, keyed by **role** using the role map in the `v2.scss` header (`primary`, `primaryHover`, `app`, `surface`, `selected`, `overlay`, `copilot`, `focus`, `text.primary`, `text.secondary`, `text.onPrimary`, `divider`, `danger`, `dangerContrast`, `success`, `learning`, `canvas`, `canvasDot`, `control.border`). Dark repeats the light values it does not override (`primary`, `primaryHover`, `text.onPrimary`), so each theme is complete.
  - `font`: `application` (Plus Jakarta Sans), `handwritten` (Excalifont), font sizes and line height, and the font file names in `src/fonts`.
  - `space` (`--space-1…8`), `radius` (`--radius-sm…full`, `--radius-panel`), `size` (control height, rail/sidebar/panel widths, shell gap, icon). Includes the `max-width: 767px` overrides as `size.compact`.
  - `cssVar`: role → CSS variable name (for example `primary → --accent-primary`). Web code can then refer to a role without spelling out the variable.
- `src/index.ts` re-exports `tokens.ts`. Add a `tsconfig.base.json` path `@nx-learning/design-tokens`. Existing SCSS `@use` paths are unchanged.
- `project.json`: add `test` and `typecheck` targets, using the same Jest ESM pattern as the canvas libs. The existing tag `type:design-tokens` is kept.
- The V1 `:root` palette (`_colors.scss`) is **not** mirrored. Only V1 routes use it, and the canvas and mobile app are V2-only.

### 2. Parity spec (`libs/design-tokens/src/tokens.spec.ts`)

- Reads `v2.scss`, `_spacing.scss`, `_radius.scss` and `_typography.scss` as text. Extracts each `--name: value;` per block: light, dark, and the 767 px media block.
- Asserts **both directions**:
  - every `tokens.ts` value equals its SCSS value;
  - every SCSS colour or size variable in those blocks is either mapped in `tokens.ts` or on an explicit, commented `WEB_ONLY` list. Examples for that list: `--control-font`, `--canvas-*-glow`, `--motion-sidebar`.
- Also asserts that every font file named in `tokens.ts` exists in `src/fonts`.
- A negative check is recorded as evidence: change one hex in a scratch copy and show the spec fails with the variable name.

### 3. Canvas libraries use the tokens (no second palette)

- `canvas-web/Tutor.tsx`: delete the hard-coded `--bg-base … --shadow` declarations from `.tutor`. The panel inherits the V2 CSS variables from the host's `[data-ui="v2"]` element, so light and dark both work. The selectors already use those variable names, so no selector changes. `--shadow` and `--radius-md/lg` fall back to their V2 or base values.
- `canvas-web/Whiteboard.tsx`: the selection colour (`SELECT = "#2463eb"`) and the handle fill (`#fff`) are read once per paint from the host's computed `--learning` and `--bg-surface`. If no host provides them, the `tokens.color.light` values are used. The canvas then follows the theme.
- `canvas-web/Tutor.tsx` `SYSTEM_FONTS` / `fonts` prop: the defaults for `hand` and `sans` become `tokens.font.handwritten` and `tokens.font.application`. The engine's text metrics (`FACE_EM.hand = 0.53`, `sans = 0.62`) were already measured on Excalifont and Plus Jakarta Sans in magic-canvas, so layout is unchanged.
- **Not changed:** the lesson styles' own paper, ink and accent (`board.ts` `STYLES`, `reel.ts` backgrounds). They are part of each lesson's content look and are covered by the ported checks, not UI chrome. The overview's line "canvas-core takes its paper/ink/accent from these roles" is narrowed to the **board world** (outside lesson pages, see Q1) and corrected in `overview.md`.

### 4. Boundary rule correction (from unit 01)

Unit 01's ESLint constraints name `type:tokens`, but the existing project is tagged `type:design-tokens`. The rule is changed to `type:design-tokens`, so canvas libs may import `@nx-learning/design-tokens`. The accepted project's tag is not changed. `overview.md` and `01-…spec.md` get the same wording fix. A boundary test is recorded: `canvas-core` imports `@nx-learning/design-tokens` (allowed), and a probe that imports `@nx-learning/shared-ui` (refused).

## Out of scope

- Mobile use of `tokens.ts` (unit 08). Mobile-only tints in magic-canvas `theme.ts` (`accentSoft`, `mint`, `sun`, `glass`, …) are **not** added here. Any that unit 08 still needs are proposed then as new V2 roles in `v2.scss` first, so the web stays the owner.
- Changes to V1 tokens, `global.scss`, Lit components or any V2 route styling.
- Visual changes to the existing V2 shell. Only the canvas panel and the board change, and they are not wired into a route until unit 04.

## Decisions (approved 2026-12-07 as recommended)

| ID | Question | Recommendation |
|---|---|---|
| Q1 | In dark theme, should the board's **world** (the area around lesson pages) follow `--canvas-bg` / `--canvas-dot` (`#0d0d0d` / `#555555`), while the lesson pages keep their own paper colour? | **Yes.** The board then matches the V2 dark canvas, and lessons keep their look, like slides on a dark desk. The alternative keeps the whole board light in both themes, which magic-canvas mobile does today. |
| Q2 | Lessons use **Instrument Serif** (OFL 1.1) for the Serif look and Spotlight italic subtitles. Archloom does not ship it. | **Add** `InstrumentSerif-Regular.ttf` and `-Italic.ttf`, with the OFL text, to `design-tokens/src/fonts`, loaded only by the canvas route. Without them, Georgia is used (the current fallback), and Spotlight subtitles lose their designed look. |
| Q3 | Should the canvas panel's drop shadow (`--shadow`, used only by the tutor panel) become a V2 role? | **No.** Keep it as a local value in `canvas-web`, since V2 has no shadow role. Add one later only if UI-06/07/12 mocks require it. |

## Implementation notes (2026-12-07)

- `libs/design-tokens`: `src/tokens.ts` (roles `app, surface, selected, overlay, primary, primaryHover, copilot, focus, textPrimary, textSecondary, textOnPrimary, divider, danger, dangerContrast, success, learning, canvas, canvasDot, controlBorder`; flat names instead of the dotted ones above, same roles), `src/index.ts`, `tokens.spec.ts`, `project.json` targets `test` + `typecheck` (tag unchanged), tsconfigs, `jest.config.cts`, `eslint.config.mjs` (gives the project a lint target), path `@nx-learning/design-tokens`. Instrument Serif Regular + Italic + OFL text added to `src/fonts` (copied from magic-canvas).
- The parity spec takes `SCSS_DIR` so a scratch copy can be checked (negative test).
- `canvas-web`: `frame.paint` takes a `World` (canvas, dot, page edge; light tokens by default, so video/PNG export is unchanged); `Whiteboard` reads `--canvas-bg`, `--canvas-dot`, `--border-default`, `--learning`, `--bg-surface` from the host and repaints when they change (live theme switch). `Tutor` lost its copied palette (only `--shadow` stays local, Q3); pastel answer-card backgrounds use `color-mix(…, var(--bg-surface))` so they read in dark; `fonts` is optional and defaults to the token fonts. The host loads the font files (unit 04: `next/font/local` on the canvas route).

## Acceptance

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U02-D1 | `tokens.ts` holds every mapped V2 role for light and dark, plus space, radius, size and font | Parity spec | `design-tokens:test` 8/8 passed (light, dark, dark-only keys, sizes/fonts, every V2 variable mapped or `WEB_ONLY`, compact, base partials, font files + licences) | PASS |
| U02-D2 | A changed SCSS value fails the parity spec, naming the variable | Scratch copy with dark `--learning: #80aafe` | 1 failed / 7 passed; failure shows `"--learning"` expected `#80aafe`, received `#80aaff` | PASS |
| U02-D3 | Canvas libs import `@nx-learning/design-tokens`; disallowed imports still refused | Probe in `canvas-core` | design-tokens import: no error; shared-ui import: `type:core can only depend on libs tagged with "type:core", "type:design-tokens"`; probe removed | PASS |
| U02-D4 | Tutor panel follows the host's V2 light and dark theme; no copied palette in `canvas-web` | Scratch host (`[data-ui="v2"]`, compiled `v2.scss`, fake fetch replaying the Whiteboard sample), built with esbuild, served locally; theme toggled live | Light: board world `#ffffff`, chat `rgb(255,255,255)` / text `rgb(23,36,84)`. Dark: world `#0d0d0d`, chat `rgb(24,24,24)` / text `rgb(245,245,245)`; lesson page keeps its paper in both; Excalifont and Instrument Serif loaded; no console errors. Harness deleted afterwards | PASS |
| U02-D5 | Existing V2/V1 styling unchanged; existing projects' lint, test, build pass | `git diff` of `*.scss` and `apps/`; lint and test of all other projects; `nx build next-app` | No `*.scss` or `apps/` change. Lint: 12 projects pass, same warnings as before. Tests: project-data, config, shared-ui (13), shared-sections (16) pass; notification-service failed to compile on a fresh clone (no generated Prisma client: its `test` target does not depend on `prisma-generate`, pre-existing), after `prisma-generate` 105 passed / 31 skipped (integration needs Kafka/Postgres). `next-app` build: compiled and type-checked; prerender stopped on `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is required` (no `.env.local` in this clone) | PASS (build: BLOCKED by missing local env) |
| U02-D6 | Canvas checks still pass | `nx run-many -t lint,typecheck,test -p design-tokens canvas-core canvas-react canvas-web` | 4/4 projects: lint, typecheck, test (8 + 7 + 1 suites) succeeded | PASS |
