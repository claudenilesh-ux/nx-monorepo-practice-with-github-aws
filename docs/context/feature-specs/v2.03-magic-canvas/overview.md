# Feature V2.03 — Magic Canvas integration (overview)

## Specification metadata

- Feature ID: V2.03 (web Magical Canvas, per `ui-design-v2/R03-review-status.md` roadmap) and V2.03B (native, mobile milestone)
- Numbered feature directory: `v2.03-magic-canvas`
- Execution sequence: units 01-06 (web milestone), then 07-09 (mobile milestone). Each unit gets its own `NN-name.spec.md` before implementation.
- Integration branch / base: `dev` at `a9ca9b8`
- Feature branch: `feature/magic-canvas-integration`
- Status: **APPROVED** (developer, 2026-12-07, in session: overview approved, G1, G2, G5 decided; G3, G4 decided via unit 04 W1/W5, recorded 2026-12-08)
- Source repository merged in: `claudenilesh-ux/magic-canvas` `main` at `57f74cc`
- Companion report: `overview.report.md` (after units close)

## Objective

Bring the Magic Canvas (whiteboard + AI tutor engine) into Archloom as the behaviour behind the V2 workspace, without duplicating functionality that Archloom already has, and keep every accepted feature (01-13A, V2.02.01) working as it is. Web first; the mobile app follows as a separate milestone on the same shared core.

## Developer decisions (2026-12-07)

| ID | Decision |
|---|---|
| DD1 | **Amended 2026-12-08 (developer approval, in session): one editor, one rendering engine, one workspace.** The Magic Canvas becomes the single editor; architecture design (Diagram) moves onto it under V2.03C (`../v2.03c-unified-canvas/unified-canvas-retirement.spec.md`). Diagram and Board stay independent persistent documents. Until React Flow retirement is separately approved and accepted, V1 `/editor` keeps React Flow and Features 08-13 stay unchanged; the V2 workspace (`/ui-v2/editor/[projectId]`) renders the Magic Canvas (whiteboard + tutor); projects, sharing and roles are shared by both. React Flow deletion, permanent redirects and dependency removal each need separate approval. _Original 2026-12-07 wording: "V1 keeps React Flow, V2 uses Magic Canvas."_ |
| DD2 | **New microservice `apps/tutor-service`** holds all AI endpoints (today Next.js routes in magic-canvas): lesson, answer, icon studio, reference, speech, transcribe. Signed-in users only; no unauthenticated access to live AI endpoints. |
| DD3 | **Board persistence is a separate unit with its own approval.** Existing persistence contracts (13.03 snapshot, Diagram Service routes and models) are not modified without separate approval. Until that unit is approved, a V2 board is temporary (browser-local per user and project), with the same "not saved or shared" notice pattern as Feature 08. |
| DD4 | **Mobile is a separate milestone after web is verified.** Reuse the existing magic-canvas Expo app, do not rebuild it. Target: Clerk sign-in, project management, sharing, Magic Canvas and tutor. Shared core, API contracts and rendering interfaces support web and React Native from the first unit. Exact mobile dependency versions, compatibility analysis and justification are presented for approval before any install. |
| DD5 | **Global design tokens: TypeScript source + parity test.** `libs/design-tokens/src/tokens.ts` holds the V2 roles (light and dark). Mobile imports it; `v2.scss` stays the accepted web output; a test fails if the two differ. Approved web visuals do not change. |

## What already exists, and what is reused (no duplicates)

| Capability | Archloom (kept, authoritative) | Magic-canvas (merged as) |
|---|---|---|
| Projects: list, create, rename, delete | Express Project Service + `projects-api.ts` + V2 sidebar, UI-14 | Its local chat list and sidebar are **dropped**; a board = an Archloom project |
| Sharing and roles | Feature 12 Share dialog, OWNER/EDITOR/VIEWER, outbox email (12A), limiter (12B) | Nothing; the board reads `accessRole` (Viewer = read-only) |
| Auth | Clerk (Next.js, Express services) | Nothing on web; mobile adds Clerk Expo (milestone B) |
| Diagram editor (architecture) | React Flow, Features 08-13 | Not touched |
| Design system | Lit UICs/SICs, `libs/design-tokens` (V1 + V2 light/dark), Plus Jakarta Sans + Excalifont | Its theme/settings drawer is **dropped** for the V2 theme (UI-15); its colours map to V2 tokens |
| Canvas engine (whiteboard, animation, camera, review loop) | V2 drawing toolbar is layout-only ("Spec 02") | **New shared libraries** (below); implements V2.02.02 drawing behaviour, UI-06/07/18 |
| AI tutor | UI-12 placeholder panel ("Coming soon") | `tutor-service` + tutor panel content |
| Video/PNG/PDF export | UI-17 mocks (R01, not approved for R03) | Kept in the canvas web library; UI decision pending (G4) |
| Mobile app | None | `apps/mobile` in milestone B |

## Target Nx architecture

```
apps/
  next-app            (existing) V2 route hosts the Magic Canvas
  express-api         (existing) Project Service: projects, sharing, roles — unchanged contracts
  diagram-service     (existing) unchanged; board persistence only after its own approval (unit 05)
  notification-service(existing) unchanged
  tutor-service       (NEW, unit 03) Express, 127.0.0.1:3004, Clerk Bearer guard, AI providers server-side only
  mobile              (NEW, milestone B) the magic-canvas Expo app, ported
libs/
  canvas-core         (NEW) platform-free engine: board, anim, elements, session, review, memory, timeline, compose
                      — no DOM, no React, no Node APIs; runs on web, React Native and Node
  canvas-react        (NEW) useSession hook (React only; web and React Native)
  canvas-web          (NEW) browser renderer: Whiteboard canvas, frame painter, MP4/PNG/PDF export
  tutor-api           (NEW) typed request/response contracts + fetch client for tutor-service (web and mobile)
  design-tokens       (existing) + tokens.ts (V2 roles as data) and its parity test
  shared-ui, shared-sections, config, project-data, diagram-access, notification-events (existing, unchanged)
```

Nx alignment rules for the new projects:
- Each lib has `project.json`, tags (`scope:canvas` / `scope:tutor` / `scope:shared`, `type:core|ui|api` (tokens: the existing `type:design-tokens`)), a public `src/index.ts` and a `tsconfig.base.json` path `@nx-learning/<name>`. Apps import public entry points only (no deep paths).
- Module boundaries for the new tags: `type:core` depends on nothing but `type:design-tokens`; `canvas-web` and `canvas-react` may depend on `canvas-core`; apps may depend on libs; libs never depend on apps. Existing projects keep their `*` constraint (no change to accepted projects).
- The magic-canvas `scripts/check-*.ts` suites become Jest specs inside each lib/app (`nx test <project>`), preserving every assertion; nothing is dropped silently.
- Imports drop the `.ts` extensions to match the workspace TypeScript settings (TS 6.0.3, `moduleResolution: bundler`).

## Units

### Milestone A — web

| Unit | Scope | Depends on | Needs |
|---|---|---|---|
| 01 Shared canvas libraries | Port `libs/core`, `libs/react`, `libs/ui-web` to `canvas-core`, `canvas-react`, `canvas-web`; Jest specs; no app wiring yet | — | This overview approved |
| 02 Global design tokens | `tokens.ts` (V2 light/dark roles, fonts, spacing, radii) + parity spec against `v2.scss`; the canvas UI and the board world (outside lesson pages) take their colours from these roles; lesson styles keep their own paper/ink/accent (unit 02 spec) | 01 | — |
| 03 tutor-service | New Express service: `POST /api/tutor/{lesson,answer,icons,reference,speech,transcribe}` wrapping the existing handlers; Clerk `userGuard` pattern from Diagram Service; CORS to the frontend origin; body limits; `no-store`; app-local `.env.local` + `.env.example`; launcher entry; `tutor-api` client lib | 01 | Decisions G1, G2 |
| 04 V2 workspace integration | `/ui-v2/editor/[projectId]` renders the Magic Canvas inside the existing V2 shell; sidebar boards = projects (existing ProjectsApi, UI-14 dialogs); Share = existing dialog; Viewer: view and replay only; tutor panel (UI-12) talks to tutor-service; temporary board per user + project (DD3) | 01-03 | Approved mock IDs per screen (G3) |
| 05 Board persistence | Save/load/version the board through the Diagram Service (new document kind, new routes and model) | 04 | **Separate spec and approval (DD3)** |
| 06 Web acceptance | Functional and Visual DoD at 1440x900, 768x1024, 390x844 with Owner/Editor/Viewer/Outsider test identities; regression of V1 `/editor` and Features 08-13 | 04 (and 05 if approved) | **ACCEPTED 2026-12-08** (`06-web-acceptance.spec.md` results; V7 signed off as-is) |

### Milestone B — mobile (after unit 06)

| Unit | Scope |
|---|---|
| 07 Mobile dependency review | Exact versions (Expo, React Native, Skia, Clerk Expo, `@nx/expo` or plain project targets), React version alignment with the web app, Metro in the Nx workspace, licences; presented for approval before install |
| 08 Mobile app port | Move magic-canvas `apps/mobile` in; swap its local store for Clerk sign-in, `ProjectsApi` and `tutor-api`; Skia surface over `canvas-core`; tokens from `tokens.ts` |
| 09 Mobile acceptance | Same flows as web on iOS simulator: sign in, project CRUD, share, board, tutor |

## Open decisions (need developer answers before the unit that needs them)

| ID | Question | Recommendation |
|---|---|---|
| G1 | Tutor-service authorization | **Decided 2026-12-07:** verified Clerk session **plus** project WRITE check through the existing internal resolve endpoint; `libs/diagram-access` is extended with a tutor-service identity (approved contract extension). Viewers and Outsiders are refused. |
| G2 | AI provider in local development | **Decided 2026-12-07:** Groq free tier with the developer's key in `apps/tutor-service/.env.local` (never committed), local development only, no paid calls, no production; tests use a mocked provider. Learner own-key option out of scope for now. Amended 2026-12-08 by unit 03 **G2-A**: Gemini allowed as a second provider (`LLM_PROVIDER`), voice routes off with Gemini (V1). |
| G3 | V2 mocks UI-06, UI-07, UI-12, UI-18 exist but their contracts are DRAFT; UI work needs an approved mock ID. | **Decided via unit 04 W1 (recorded 2026-12-08, unit 06 Q1):** UI-12, UI-18 and UI-06 govern the V2 screens; pixel sign-off in unit 06. Approve per unit 04 screen set before implementation; until then unit 04 reuses the approved Spec 01 shell (UI-04/05/13/14/15) only. |
| G4 | Export (MP4/PNG/PDF): UI-17 mocks are R01 and not approved for R03. | **Decided via unit 04 W5 (recorded 2026-12-08, unit 06 Q1):** export off until UI-17 approval. Keep the engine in `canvas-web`; expose the existing chat command ("export as MP4") only after UI-17 approval. |
| G5 | Tutor panel technology | **Decided 2026-12-07:** thin React panel in `canvas-web` for milestone A, using existing Lit UICs (`uic-textarea`, `uic-button`, `uic-icon-button`) where they exist; a Lit SIC is a possible later unit. |

## Out of scope (whole feature)

Changes to Features 01-13A contracts, Prisma schemas or migrations (except unit 05 after approval); Angular app; React Flow editor; real-time collaboration (Feature 14); production deployment (Feature 16); paid AI; committing, pushing or merging without explicit approval.

## Definition of Done (feature)

- [ ] Every accepted feature still passes its tests; V1 `/editor` unchanged (regression run recorded).
- [ ] Web: a signed-in Owner creates a board (project), asks the tutor, sees the lesson drawn and animated, renames, shares with Editor and Viewer; Editor can ask and edit; Viewer can only view and replay; Outsider gets no access. Evidence per identity.
- [ ] No duplicate project, sharing, auth, theme or token implementation in the merged code.
- [ ] tutor-service rejects unauthenticated requests (401) and, if G1 is approved, Viewers (403/404) — negative tests recorded.
- [ ] `nx run-many -t lint test build` for affected projects passes.
- [ ] Mobile milestone: same flows on iOS simulator after unit 07 approval.
- [ ] Progress tracker and reports updated with actual evidence.
