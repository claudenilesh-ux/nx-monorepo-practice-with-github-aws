# V2.03 Unit 01 — Shared canvas libraries

- Parent: `overview.md` (APPROVED 2026-12-07). Scope approved there: port `libs/core`, `libs/react`, `libs/ui-web` from magic-canvas `57f74cc`; Jest specs; no app wiring.
- Status: **LOCALLY COMPLETE** (2026-12-07). This file was written with the implementation, not before it; the scope is the overview's unit 01 row.
- Approved dependencies added to the root `package.json` (exact): `mediabunny` 1.66.5 (MPL-2.0), `pdfjs-dist` 6.5.438 (Apache-2.0).

## What was built

| Project | Tags | Source | Public entry |
|---|---|---|---|
| `libs/canvas-core` | `scope:canvas`, `type:core` | magic-canvas `libs/core/src/*` + `libs/server/src/samples.ts` (pure lesson data, used by the engine checks and later by tutor-service) | `@nx-learning/canvas-core` |
| `libs/canvas-react` | `scope:canvas`, `type:ui` | `libs/react/src/useSession.ts` | `@nx-learning/canvas-react` |
| `libs/canvas-web` | `scope:canvas`, `type:ui` | `libs/ui-web/src/*` except `Sidebar.tsx` | `@nx-learning/canvas-web` |

Each has `project.json` (targets `lint` inferred, `typecheck`, and `test` where specs exist, using the `shared-ui` Jest ESM pattern), `tsconfig*.json`, `eslint.config.mjs`, `src/index.ts`, and a `tsconfig.base.json` path.

## Changes from the source (no duplicates)

- `.ts`/`.tsx` import suffixes dropped; `@tutor/*` deep imports replaced by the public entries.
- Same-name types exported by two engine modules are resolved in `canvas-core/src/index.ts`: `Rect`, `Scene`, `Kind`, `Part` keep the canvas meaning; `ReelScene`, `FindingKind`, `AnswerPart` name the others.
- **Dropped** `Sidebar.tsx` (local chat list, page-shape and settings drawer): projects, sharing, theme and settings come from the Archloom V2 shell (unit 04).
- **Dropped** the learner own-key (`ownKey`, `keyedFetch` in `platform.ts`): per G2 the AI key lives only in tutor-service. `Tutor`, `Chat`, `webExporter`, `speakAll` and `transcribe` take the host's `fetch` instead (unit 04 passes a Clerk-signed one). `Tutor` takes `voice` as a prop.
- Engine code is otherwise unchanged. Lib-level ESLint allows the engine's deliberate no-op callbacks and ternary statements; one control-character regex has an inline disable with its reason. Lib tsconfigs keep `strict: false` (the source's setting). `canvas-core` uses the `dom` lib for web-standard globals only (`fetch`, `AbortController`, `TextEncoder`, timers), which React Native and Node also provide.

## Boundaries

Root `eslint.config.mjs` gains two constraints (the existing `*` rule is unchanged): `type:core` may use only `type:core`/`type:design-tokens` libs (unit 02 corrected the tag name) and **no external package** (`bannedExternalImports: ["*"]`); `scope:canvas` may use only `scope:canvas` and `type:design-tokens` libs. This replaces magic-canvas `scripts/check-boundaries.ts`.

## Where every magic-canvas check went

| Check | Now |
|---|---|
| anim, board, draw, export, layout, plan, session | `libs/canvas-core/src/lib/check-*.spec.ts` (every assertion kept; each script body runs as one Jest test) |
| board: spotlight stage colours (needs `frame.ts`) | `libs/canvas-web/src/lib/check-frame.spec.ts` |
| boundaries | ESLint `@nx/enforce-module-boundaries` (above) |
| answer, creative, design, film, key, lesson, studio | Unit 03 (`tutor-service`), they test the server handlers |
| native (Skia surface) | Unit 08 (mobile) |

Spec files are not type-checked (as in the source, where `scripts/` was outside `tsc`); ts-jest transpiles them.

## Acceptance

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U01-D1 | Engine ported as Nx libs with public entries and tags | `nx show projects` | `canvas-core`, `canvas-react`, `canvas-web` listed | PASS |
| U01-D2 | Libs type-check | `nx run-many -t typecheck` | 3/3 succeeded | PASS |
| U01-D3 | Ported checks pass | `nx run-many -t test` | canvas-core 7/7 suites, canvas-web 1/1 | PASS |
| U01-D4 | Lint clean | `nx run-many -t lint` | 3/3 succeeded, 0 errors | PASS |
| U01-D5 | Core stays platform-free | Negative test: probe file importing `react` and `canvas-web` | `type:core is not allowed to import "react"`; circular dependency reported; probe removed | PASS |
| U01-D6 | Existing projects unaffected by the ESLint change | Lint of all other projects before and after | identical: 12 projects pass, same warning counts | PASS |
| U01-D7 | No app wiring | `git diff` | no change under `apps/` | PASS |
