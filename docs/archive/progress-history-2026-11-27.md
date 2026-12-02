# Progress Tracker

## Feature 12 regression investigation — 2026-11-27

New reports reopen UI-08 multi-collaborator layout and Viewer runtime/access acceptance. Earlier successful checks below remain historical evidence, not current acceptance. Feature 12 remains open; Feature 12A has not started.

- UI-08 contract specifies a 520px maximum and scrolling, but does not specify removal confirmation. Proposed minimum addition for review: an inline, compact confirmation within the affected collaborator row; use existing destructive styling for Confirm remove and secondary styling for Cancel; retain responsive wrapping and access to all dialog content. This proposal is not visual approval.
- Current investigation: Next responded on 3000. Express initially listened on 3001, then its Node process exited and the port refused connections while its Nx executor remained running; the exit reason and terminal stack are not available. Chrome DevTools was signed out: direct project navigation returned 307 to Clerk sign-in, then 200. No project API request or Viewer canvas was observed. Console showed a Clerk development-mode warning and no application error in this signed-out path. The reported Nx error and stack trace, actual membership, authorized sessions, and supplied screenshot remain unavailable in this session.
- Owner session later loaded the reported project (detail 200); collaborator GET 200 showed one Editor and no reported Viewer. The owner canvas initialized. The earlier API connection refusal displayed retry; a subsequent shared-project GET returned 200 after the API restarted. The precise Nx error and Viewer crash remain unconfirmed. No memberships were changed.
- UI-08: Chrome measured a 695px modal with one removal confirmation and a 470px body. Giving the body a definite viewport-constrained width in a temporary browser experiment reduced the modal to 520px. App CSS now applies that sizing and reserves additional vertical space; confirmation uses existing destructive and secondary buttons. User subsequently declined further Chrome MCP testing, so visual and viewport verification remain open; screenshot saving was denied by the browser tool.
- Verification: five focused Jest suites passed 62 tests; Next lint, standalone TypeScript, webpack build and git diff --check passed. next-env.d.ts retained its original SHA-256.
- Functional DoD: OPEN — reproduce Viewer access, access denial, retry, revalidation and revocation without unnecessary membership changes. Confirm actual membership and session state. No authorization change or database write made.
- Visual DoD: OPEN — inspect computed modal and slot sizing, scrolling and confirmation state; capture before/after evidence at 1440×900, 768×1024 and 390×844 for zero, one and multiple collaborators. Compare with approved UI-08 references. The focused confirmation test passes, but final layout has not been visually verified.


## UI-08 scrollbar — 2026-11-26

The user clarified that desktop should fit without scrolling and mobile may show a scrollbar. Short desktop viewports now use tighter spacing; native scrollbars remain available for overflow. Chrome at 1340x750 measured 528px of content in a 528px scroll area and no dialog overflow; at 390x600, 648px of content occupied a 432px scroll area and programmatic scrolling reached 216px. Screenshots at 1440x900, 768x1024 and 390x844 are in `tmp/ui08-evidence/after-fit-*.png`. Functional DoD: PASS for the scoped fit and scroll behavior; Visual DoD: pending user review. Existing Feature 12 acceptance and security gates remain open.

## UI-08 Copy link and UI-09 alignment — 2026-11-26

User approved the existing UI-08 visual implementation, accepting its header and backdrop differences, and approved Copy link. The owner dialog now copies the existing project URL with accessible success/failure feedback; it grants no access. Chrome on the existing owner workspace observed “Link copied”; Jest covers the URL, clipboard failure and absence of grant calls. At 390px the dialog content fit after compact spacing. No membership mutation was made.

UI-09 reference approved for implementation; final screenshot approval remains pending. Conclusive unavailable/forbidden access now shows a generic full-screen card without the workspace shell or project metadata; network failure shows a separate retry card. Chrome used a nonexistent UUID for before/after captures at 1440x900, 768x1024 and 390x844, observed Back to Editor navigate to `/editor`, and used offline emulation to verify the retry card and recovery to the existing authorized workspace. The card uses repository tokens; its typography and icon rendering differ slightly from the illustrative mock. Before/after images and an offline image are in `tmp/ui09-evidence/`.

Functional DoD: PARTIAL — focused Jest suites passed 33 tests, including forbidden classification, stale workspace removal on simulated revocation and clipboard success/failure; actual unauthorized-account and live revocation checks remain NOT RUN. TypeScript (`npx tsc --noEmit --incremental false -p tsconfig.json`), Next lint and webpack build passed. Visual DoD: BLOCKED pending user review of UI-09 screenshots. `next-env.d.ts` retained its original SHA-256. Feature 12 two-account downgrade/revocation, unrelated-user isolation, database concurrency, lookup abuse and token checks remain open.

## UI-08 share dialog alignment — 2026-11-26

User approved the V01 UI-08 layout, including its desktop, tablet and mobile share-dialog references; final screenshot review remains pending. The scoped dialog now uses compact controls, framed access rows, a loaded people count, collaborator initials and mobile row wrapping. Copy link remains unimplemented. Existing modal header and backdrop cannot match the mock fully without shared internal changes; the local backdrop is dimmed but not blurred. UI-01 token differences remain unresolved.

Functional DoD: PARTIAL — focused Share dialog, access hook and editor Jest suites passed (30 tests); no live grant, role change or removal was performed. Chrome at the existing owner workspace showed the existing collaborator; simulated focus revalidation preserved an email draft, and Escape restored Share focus. Real tab switching and role/access-loss lifecycle were not rechecked. Existing Feature 12 security gates remain open.

Visual DoD: BLOCKED pending user review. Chrome screenshots before and after captured at 1440x900, 768x1024 and 390x844 in `tmp/ui08-evidence/`; actual dialog widths were 508px desktop/tablet and 358px mobile. Mobile document width was 390px and the notice fit without content overflow. Console had no errors; development-mode warnings remained. Inspected project and collaborator GETs returned 200; no sharing mutations were made. `NX_DAEMON=false NX_ISOLATE_PLUGINS=false npx nx lint next-app`, focused Jest, `npx tsc --noEmit -p tsconfig.json` and `npx next build --webpack` passed. `next-env.d.ts` retained its original SHA-256. Next: user reviews final screenshots; obtain separate approval before shared modal changes or Copy link functionality.

## Visual workflow adoption — 2026-11-26

Phase A documentation adopted the V01 visual workflow. The package and UI-01 contract were inspected; all mock IDs remain draft pending individual user approval. Future UI tasks require an approved ID, revision, PNG and contract, with separate Functional and Visual DoD and user visual sign-off. No application styles changed.

Open design decisions: UI-01 proposes 10px control and 20px panel radii, absent from the current 4/8/12/16px radius scale; its 12/14/18/22–25px typography differs from the actual 12/14/16/20/24/32px scale. Existing button and input use 8px radius; modal uses 12px. UI-01 does not specify a shared role-selector contract; approve any new shared variant before implementation. Existing `ui-context.md` token names and values also differ from actual SCSS tokens and need reconciliation separately. Palette and fonts in the draft mock are illustrative, not approved token replacements.

Functional DoD: PASS for documentation adoption; application tests/build and browser verification NOT RUN (documentation-only). Visual DoD: BLOCKED pending individual mock approval and future runtime comparison. Next: user review of draft IDs and decisions before UI implementation; existing feature acceptance gates remain open.

## Share dialog visual remediation — 2026-11-26

Follow-up after visual rejection: application-level styling now includes mail and owner icons, single-letter collaborator avatar, custom select chevrons, matching form heights and wider Done button. Chrome screenshots captured inline at 1440, 768 and 390px with the existing collaborator; 390px document/content had no horizontal overflow and the grant controls were 52px high. The shared modal title remains 24px/700 with browser-default 19.92px vertical margins inside its shadow root, so the mock's header cannot be matched through application CSS alone. User approval is needed before modifying shared modal internals; visual acceptance remains open. Jest 29 tests, Next lint, standalone TypeScript and webpack build passed. An earlier concurrent TypeScript run failed while the build regenerated `.next` types; the subsequent run passed. `next-env.d.ts` matched its pre-build bytes. No live membership mutations were performed.

Visual acceptance remains pending user review. Chrome inspected the existing owner and collaborator at 1440, 768 and 390px. The existing share CSS was loaded and its layout and screen-reader-only selectors matched; the originally reported merged text was not reproduced in this session. The application dialog markup and layout were adjusted for collaborator text order, restricted access, notice and equal-height form controls. Dialog width was 508px at desktop/tablet and 358px at mobile; document and content scroll widths matched their visible widths. Screenshots were captured inline; Chrome MCP denied file saving. Escape restored Share focus, and a simulated focus event retained an email draft. No collaborator membership was changed. Close, Done, real browser-tab switching, live grant/role/remove and access-loss behavior were not rechecked in this session.

PASS: focused Share dialog and access hook Jest suites (6 tests), editor Jest suite (23 tests), Next TypeScript, Next lint, webpack production build and `git diff --check`. `next-env.d.ts` matched its pre-build bytes. The first Jest attempt from the workspace root failed because Next could not find the app directory; rerunning from `apps/next-app` passed. The visual reference still differs in typography, avatar/icon treatment and control styling. Full Feature 12 acceptance remains open.

Update this file when a feature changes status. Keep one concise entry per feature; record only actual results and outstanding checks.

## Current Phase
- Feature 12 implementation in progress; Features 10/11 and earlier security gates remain open.

## Current Goal
- Complete Feature 12 backend verification, sharing UI and two-account acceptance.

## Completed Implementation

- Foundation — Nx workspace with Angular, Next.js and Express; shared design-tokens, shared-ui and shared-sections libraries; main/dev workflow.
- Feature 01: Design System — Shared SCSS tokens, Lit UICs and Lucide icons implemented. Shadow DOM icon rendering and accessible tabs corrected. Focused tests, lint, type checks and browser checks passed.
- Feature 02: Editor Layout — Shared editor navbar, floating project sidebar, tabs, empty states and reusable dialog pattern implemented in both apps. Responsive layout, sidebar controls and unchanged canvas bounds verified.
- Feature 05: PostgreSQL 17 and Prisma 7 local database foundation, initial migration and reusable Express client implemented and verified.
- Feature 07A: Free-plan Prisma Postgres cloud startup verified; restored records matched local source, migration status was current, and authenticated create/reload/rename/delete smoke passed. Local Docker mode and isolated test guard remain available; cloud and local writes do not synchronize.
- Feature 03: Clerk Authentication — Clerk integrated with protected editor routes and native account UI. Next.js Clerk URLs are configured locally; sign-in and sign-up force redirects to the editor, and sign-out uses the configured destination. Next.js sign-in/sign-up screens use Archloom branding, the supplied split-screen visual reference and existing design tokens; sign-in copy matches the mock and responsive form layout was checked. Developer reports sign-in and sign-out working; remaining acceptance checks are listed below.

## In Progress

- Updated workspace reference, 2026-11-26: Added a presentational AI Copilot toggle, responsive canvas resizing, rounded grid surface with token-based ambient colors, compact controls, selected-project accent, segmented tabs, and owner-only Share icon. React Flow remains the sole diagram engine. Chrome at 1440px observed canvas width change from 1122px to 830px with Copilot, and a temporary node and connection survived panel toggling. At emulated 768px and 390px, Copilot and canvas did not overlap vertically; document widths equalled viewport widths. At 390px, catalog activation added a node, ArrowRight moved it 5px, and Zoom in reached 110%; mobile controls were wrapped after initially obscuring the node. A desktop notice/sidebar overlap, mid-width notice/control overlap and closed-sidebar sliver were corrected. The Share dialog retained its draft and node through a simulated focus revalidation and sidebar tab-change; Escape returned focus. Authenticated detail, collaborator and shared-list requests returned 200 and no diagram write appeared in inspected fetch/XHR. Browser screenshots captured inline; emulation is not physical touch evidence. Feature 12 role and database acceptance gates remain open. The earlier Share revalidation fix remains in place.

  Focused Next Jest: 39 tests passed. Shared UI and sections tests, affected lints, Next TypeScript, webpack production build and `git diff --check` passed. The pre-existing `next-env.d.ts` contents were preserved. The API briefly became unavailable during the session and was restarted; final inspected requests succeeded and console had no errors. Viewer and Editor behavior were not independently verified with another signed-in identity in this pass.

- Feature 12 sharing polish, 2026-11-26: The user reports granting Editor access to a second existing account, which opened the shared project and saw its Editor role under Shared. This is user-reported partial two-account evidence; downgrade, revocation, unrelated-user isolation and database concurrency remain open. Focus revalidation previously unmounted the owner Share dialog during its loading state; it now retains the dialog and draft while disabling mutations until access is confirmed, and closes on loss or change of access. Chrome observed the retained dialog and draft after a focus event, a simulated sidebar tab-change, and switching browser tabs; at emulated 390px the document width was 390px and the dialog width 358px. Escape, Close and Done returned focus to Share. Owner modal and empty incoming-shares state were observed; no membership was changed during this polish check. Native modal behavior prevents clicking the sidebar while it is open, so the sidebar tab-change check was simulated. Focused Next Jest 28 tests, shared UI 9 tests, shared sections 13 tests, Next typecheck, affected lints, webpack build and diff check passed. Full Feature 12 acceptance remains blocked.

- Feature 12: PARTIAL. Shared sidebar loads collaborator projects on tab entry and focus, displays roles, hides owner actions and discards stale identity responses. Chrome after API restart observed 200 for owned list, authorized project detail, shared list and collaborator list; API PID 99862 had established loopback connections to Docker PostgreSQL. An unauthenticated detail request returned 401. Owner Share modal showed Viewer default and no collaborators; Escape restored Share focus at emulated 390px. Document width was 390px and modal width 358px. Desktop notice was initially obscured by the sidebar; positioning was corrected and Chrome measured notice left 296px versus sidebar right 280px. Screenshot capture succeeded inline at desktop and mobile; saving files through MCP was denied. Console had no errors after reload. Adding a temporary node produced no project or diagram write in the inspected fetch/XHR list. Shared sections tests 13 passed, shared UI tests 9 passed, frontend focused suite 47 passed plus 20 editor and 10 canvas tests; backend focused suite 25 passed. Both typechecks, affected lints, Express build and Next.js webpack build passed; pre-existing lint warnings remain. Isolated-database integration and two-account lifecycle remain NOT RUN. D1–D6 remain BLOCKED: database concurrency, complete authorization coverage, two-account lifecycle and acceptance remain open. Ten earlier manual checks are user-reported evidence, not full Feature 10/11 acceptance. Existing gates remain open.

- Feature 10: React Flow 13.0.3 (MIT) replaces the custom canvas engine, with temporary catalog nodes and Lit activation/drag events. TypeScript, Next.js lint, mocked canvas tests (5), and webpack build passed after fixing stale drops when the library closes mid-drag. Earlier editor tests (16), library tests (3), and shared-sections lint passed. Default Turbopack remains blocked by the known worker-port restriction. The running API connected to local Docker PostgreSQL at loopback port 5432. Chrome verified panned drop centers within 0.13 CSS pixels at 25%, 100%, and 200%, distinct IDs, external drag release and recovery, search-field deletion guards, synthetic invalid drops, and reset preserving node positions. Earlier checks covered keyboard node movement/deletion, reload, project switch, and sign-out. At 390px emulated viewport, click-add and visible delete worked without overflow; physical touch remains unverified. Node drag movement scaling and interrupted node movement remain open: the browser drag tool did not move the node. Cross-account and token-security gates remain open; the existing monitoring-extension discrepancy remains unexplained.

- Feature 09: Browse-only 12-component catalog and panel implemented. Focused tests, lint, TypeScript and webpack build passed; Nx Turbopack build hit the existing worker-port restriction. Local Docker Chrome verified search, clear, no-results, close focus, owned-project switching and reset, keyboard scrolling and tile/search interaction without canvas changes, unavailable UUID, and desktop/mobile fit. A narrow-screen sidebar overlap was fixed and rechecked. A disposable local project was created and deleted. Sign-out removed the panel and redirected to sign-in; switching between distinct identities and physical wheel/touch gesture isolation remain unverified.

- Feature 08: Workspace routes, verified project title and temporary canvas implemented. Focused Next.js tests (19), shared-sections tests (8), TypeScript, both lints and webpack production build passed; default Turbopack build was blocked by port binding. Local Docker Chrome checks passed for create, rename, reload, history, unavailable UUID, active deletion, keyboard and mouse pan, wheel and button zoom, reset, and 1440px/390px layout; the disposable local project was removed. Signed-out routes redirected to sign-in. Desktop and mobile workspace screenshots were inspected. A synthetic pointer cancellation during a mouse drag released capture; a subsequent drag succeeded. Touch pan remains unverified: Chrome DevTools drag emits mouse events under touch emulation. Cross-account verification remains a pre-production gate: no second account was available. Feature 06/07 security gates remain open.

- Feature 07: Authenticated Chrome checks passed for create, rename with stable UUID, reload persistence, duplicate validation, simulated load failure and retry, legacy preservation, and last-delete focus at 390px. Destructive-button contrast now passes at 5.41:1; delete-dialog Lighthouse accessibility is 100 at 390px and desktop. Simulated 400, 404, 409, 413, 500 and 503 responses and pending dismissal were checked. The editor now ends only the rejected Clerk session and blocks project state while sign-out is pending or fails; focused tests cover sign-out failure and stale 401 responses. Live 401 verification: an invalid token received API 401, ended the current Clerk session, and the protected editor redirected to a stable sign-in screen; after reauthentication the editor reopened and fetched the original projects with HTTP 200. Three test projects survived reload and were removed; at desktop and 390px the footer remained visible while a 30-row simulated list scrolled independently. Escape and deletion restored focus. Cross-account checks remain blocked. Existing focused tests, lint, TypeScript and webpack build passed; default Turbopack build remained blocked by sandbox port binding.

- Feature 06: Implemented — automated tests and available live API verification passed. Remaining live security checks blocked by unavailable fixtures. Mandatory before production: verify wrong-instance token rejection, non-session token rejection, untrusted authorized-party rejection, and cross-account isolation.

- Feature 05A: PASS — configuration checks and production builds passed; Chrome observed signed-in editor access, sign-out and protected-route redirect. Compose loaded app-local settings; synthetic Docker context checks, private-file Git ignores, current Nx cache scan and Angular diff check passed.

- Feature 04: deletion focus passed regression tests and authenticated desktop/390px browser checks. Mobile dialog accessibility: Lighthouse 100, no failed audits; Escape restores focus and no horizontal overflow. Live account switching remains unverified: no second account visible in the current Clerk session.

## Next Up

- Resume the local API, then run Feature 12 isolated-database and two-account authorization, revocation and identity-isolation checks with authorized disposable fixtures.

- Complete Feature 09 distinct-identity and physical wheel/touch gesture isolation verification when available.

- Complete blocked cross-account verification when a second existing account is available. Finish Feature 06 security checks before production.
- Feature 04: Local Project Management — `docs/context/feature-specs/04-local-project-management.md`.
- Future: Express API authentication, project ownership and frontend integration (separate specs).

## Verification

- PASS: Latest Angular and Next.js production builds, TypeScript checks, lint and `git diff --check`.
- PASS: Focused authentication tests (Angular 3, Next.js 2); shared UI and sections tests passed in prior runs.
- PASS: Editor layout browser checks in both apps at 390, 768 and 1440px.
- PASS (agent-observed, temporary local servers): Signed-out editor redirects, auth form rendering and token-based styling in both apps.
- Developer-reported: Clerk sign-in and sign-out working.
- Pending: Confirm authenticated flows, session refresh, sign-out route protection and configuration loading on both normal app ports; confirm selected Clerk application and remaining accessibility checks.
- Known issue: Full Angular test suite fails on the pre-existing missing `./nx-welcome` fixture. Existing build/lint warnings remain.
- PASS: Chrome DevTools observed signed-out Next.js `/editor` redirect to Clerk sign-in after sign-out.
- PASS: Clerk sign-in and sign-up URLs moved to local Next.js configuration; signed-out `/editor` redirected to sign-in and sign-up rendered in Chrome DevTools. Next.js tests (6), lint and TypeScript passed; lint retained the existing preview warning.
- PASS: Focused project-data, shared-ui, shared-sections and next-app tests, including editor mutations and simulated identity change; lint for shared-ui, shared-sections and next-app; project-data ESLint; Next.js TypeScript; `git diff --check`; Next.js production build with webpack.
- PASS: Chrome DevTools observed Next.js create from both entry points, slug validation and collisions, rename with stable ID, persistence across reload, confirmed deletion, preserved selection when deleting another row, empty and Shared states, Escape focus return, and simulated storage read/write failures. Mobile 390px had no horizontal overflow; desktop was checked at 1440px.
- BLOCKED: Default Nx Next.js build: Turbopack could not bind a worker port in this environment. Webpack production build passed.
- PASS: Desktop create/rename/delete cancellation preserved storage; Enter created projects; validation feedback was associated with its input; row actions preserved selection and cancel restored action focus. Lighthouse desktop dialog snapshot: accessibility 100, no failed audits. Current-user storage key matched the Clerk user ID.
- PASS: Focused Next.js tests (6), TypeScript and lint after the deletion focus change; lint retains one existing preview warning.
- PASS: Last-project deletion returns focus to New Project on desktop and at 390px; mobile dialog Escape restores focus. Lighthouse mobile dialog accessibility 100 with no failed audits; no horizontal overflow. Focus regression tests passed (2 cases).
- NOT RUN: Live identity switch with a second Clerk account and developer-terminal default Nx build result.

- PASS: Feature 05 PostgreSQL 17 Compose health, Prisma 7.10 validation/generation, initial migration and status, synthetic CRUD/uniqueness/stable-ID checks, restart persistence and fixture cleanup. Express Nx test, lint, typecheck, clean-generation build and existing `/api` endpoint passed. Browser checks not applicable.

## Open Questions

- Feature 07A: Previously observed monitoring-extension catalog mismatch remains unexplained; no extension was intentionally modified.
- No unresolved Feature 04 requirements recorded; confirm any new decisions against the approved spec.
- Complete the remaining Clerk acceptance checks before treating authentication as fully verified.

## Architecture Decisions

- Next.js is the only active Architecture Studio frontend; Angular is reserved for a separate future project and its existing contracts remain intact. Express remains available when required.
- Shared SCSS design tokens; no duplicated component implementations or hardcoded theme colors.
- Clerk owns authentication UI and sessions; frontend integrations stay outside shared Lit libraries.
- Feature 04 legacy localStorage remains preserved and exportable. Feature 07 uses the owner-scoped API for active projects; live verification remains pending.
- Private Express project APIs require server-side authentication and ownership checks before exposure.
- Implement approved feature specs on dev; verify changes before PR to main.

## Session Notes

- Last updated: 2026-11-25.
- Active local URLs: Next.js `http://localhost:3000/editor`; Express `http://localhost:3001` when needed.
- Latest recorded versions: Nx 24.0.6, Angular 22.2.7, Next.js 16.4.6, Lit 3.3.3.
- Agent environment previously restricted Nx sockets and Next.js build ports. Both frontend builds later passed outside the sandbox; no permanent Nx restrictions were disabled.
- Keep detailed test output and screenshots in implementation reports or PRs, not in this tracker.

## Feature 11 — Node connections (implementation in progress, 2026-11-26)

Approved contract: `docs/context/feature-specs/11-node-connections.md`. Changed `apps/next-app/src/app/editor/project-canvas.tsx`, `project-canvas.css`, `apps/next-app/specs/project-canvas.spec.tsx`, and this tracker. Existing untracked specification preserved. React Flow 13.0.3 owns handles and edge geometry; canvas owns temporary edge state and a keyboard Connect form. No new dependency, diagram persistence, API or backend changes.

- D1 BLOCKED: Handles, native connect callbacks and keyboard control implemented; real drag, click/tap and keyboard browser verification unavailable.
- D2 BLOCKED: Expected invalid/self/duplicate rejection and reverse/cycle support. Mock tests observed self/duplicate rejection, reverse direction and rapid native duplicate rejection; cycles, stale callbacks and wrong handles lack focused evidence.
- D3 BLOCKED: Expected directional anchors, selection and reset. TypeScript/build pass; real geometry, focus, edge selection and movement not verified.
- D4 BLOCKED: Mock test observed incident edge removal after node deletion; edge deletion, unrelated edge preservation, input guards and interrupted gesture recovery need further evidence.
- D5 BLOCKED: Existing identity/project keyed canvas boundary retained, with temporary edge state; actual lifecycle and network verification not run.
- D6 BLOCKED: `npx tsc --noEmit -p apps/next-app/tsconfig.json` PASS; `NX_DAEMON=false NX_ISOLATE_PLUGINS=false npx nx lint next-app` PASS; focused Nx Jest PASS (eight tests), direct Jest from `apps/next-app` PASS (eight tests). `npx next build --webpack` from `apps/next-app` PASS; `git diff --check` PASS. Chrome DevTools MCP: port 3000 refused connection; `npm run dev:archloom -- --local` failed because Docker socket access was denied, so no browser interaction, screenshots, console or network evidence. No synthetic input claimed as physical proof.
- D7 BLOCKED: Scope inspection shows no dependency/backend/Angular/Liveblocks changes; full acceptance and verification remain open. Feature 10 pointer movement/interruption, physical touch/panel isolation, cross-account/identity, token gates, Turbopack restriction and prior monitoring discrepancy remain open.

Continued development only; Feature 11 is not acceptance-closed or production-ready. Remaining tests include native gestures, accessible edge deletion, stale scope and cancellation, cycles, unrelated-edge preservation, lifecycle, viewport geometry and 390px browser checks.

### Feature 11 browser follow-up — 2026-11-26

Chrome DevTools MCP reached the manually started frontend and an existing authorized project. Project-list GET returned 200; diagram interactions produced no diagram write in the inspected fetch/XHR list. The backend answered on port 3001; `/api/health` and `/health` returned 404, so these requests do not establish database profile. Docker socket inspection was denied; local database profile was not independently confirmed. Console had no errors in the inspected workspace; Lit development mode, Clerk development mode and a preload warning appeared.

- D1 BLOCKED: Desktop native drag created EC2 → PostgreSQL and Frontend → S3; the Connect form created Frontend → EC2. Click-to-connect and complete keyboard-only activation remain unverified. Mobile emulation used clicks, not physical touch.
- D2 BLOCKED: The form disabled self and duplicate pairs and created the reverse pair. Other invalid handles, stale callbacks, cycles and interrupted gestures remain unverified in browser.
- D3 BLOCKED: Screenshot showed arrowheads at targets. After keyboard-moving EC2 by 5 pixels, its incoming and outgoing SVG paths changed by 5 pixels at the EC2 endpoint while the unrelated path remained unchanged. Panned 25%/100%/200% geometry, reset and single-selection coverage remain incomplete.
- D4 BLOCKED: Delete on a focused edge removed only that edge; deleting EC2 removed its incoming and outgoing edges and preserved Frontend → S3. At 390px, Backspace/Delete in catalog search preserved two nodes and one edge. Interrupted gesture recovery remains open.
- D5 BLOCKED: Switching between existing owned projects and returning yielded an empty graph; reload of a two-node/two-edge graph yielded zero nodes and edges. Signing out with a node present redirected to sign-in; sign-out with an edge present and access-loss behavior remain unverified. No project/database records were created or modified.
- D6 BLOCKED: Desktop screenshot `/private/tmp/archloom-feature11-desktop.png` shows the connected graph; mobile screenshot `/private/tmp/archloom-feature11-mobile.png` shows a connected pair at 390px. Both panels opened separately; mobile Connect form created an edge and document scroll width equaled viewport width. Full mobile gesture/visible-edge deletion, all zoom levels, runtime network failure inspection and physical touch remain open. Prior passing automated checks were not rerun because no production code changed.
- D7 BLOCKED: No production code changes in this follow-up; existing untracked spec and other workspace changes preserved. Feature 10 pointer movement/interruption, physical touch/panel isolation, cross-account and token gates, Turbopack restriction and monitoring discrepancy remain open. A successful native connection drag does not prove node drag movement or physical touch.

Recommendation: ready for continued development with these gates open; not acceptance-closed or production-ready. Smallest manual follow-up: exercise click-to-connect and interruption, edge anchors under panned 25%/100%/200%, reset, mobile touch/visible deletion, sign-out with an edge and access loss; inspect console/network and verify the intended local database profile without revealing credentials.


## UI-04 and UI-05 reference alignment — 2026-11-26

UI-04 and UI-05 V01 were approved for implementation. The requested editor URL redirected to sign-in in Chrome DevTools, so the required baseline screenshots and direct visual comparison are blocked pending an authenticated session. Shared sidebar, tabs and project-row internals require separate approval before modification. No production changes made in this attempt; existing workspace changes remain in place. Functional and Visual DoD remain open, and user visual approval is required before closure.

Pre-change checks: focused Next.js editor, canvas, sharing and access tests PASS; Next.js TypeScript PASS; Next.js lint PASS; webpack production build PASS; `git diff --check` PASS. `next-env.d.ts` was verified byte-for-byte against its pre-build copy. These checks do not establish visual or full functional acceptance.

### UI-04/UI-05 follow-up — 2026-11-27

The user approved scoped shared sidebar, tabs and list-item changes. Owned rows now omit duplicate slugs; tabs are equally sized; the editor uses a 272px sidebar, a 304px AI panel, compact controls and visible token-based canvas glow. Existing behavior and permissions remain in place.

- Functional DoD: BLOCKED pending full acceptance. Shared UI (9 tests), shared sections (13 tests), focused Next.js editor/canvas/share/access (43 tests), lint, TypeScript and webpack build passed. TypeScript was rerun after a concurrent build regenerated Next types. Lint retained existing warnings. Chrome observed owned rows, Shared empty state, AI toggle, zoom from 100% to 110%, and Share dialog with Copy link. Full CRUD, Copy link activation, collaborator roles with a live second account, and Angular consumer browser checks were not repeated.
- Visual DoD: BLOCKED pending user visual approval and live shared-role fixture. Chrome screenshots captured at 1440×900, 768×1024 and 390×844 before and after in `/private/tmp/archloom-ui04-{before,after}-{1440,768,390}.png`; additional AI/shared screenshot `/private/tmp/archloom-ui04-after-ai-shared-1440.png`. No document overflow at the three viewports. At 1440px the sidebar is 272px and canvas starts at x=296px; at 390px controls fit on one row. Console had development-mode and preload warnings, no errors in inspected sessions; project GETs returned 200.
- Remaining mock differences: existing projects and empty React Flow canvas differ from illustrative sample diagram; toolbar uses text zoom labels, actual Clerk avatar, and React Flow attribution. AI placeholder lacks mock's future-capabilities card. Long-name, shared Editor/Viewer appearance and physical touch were not visually verified. User visual sign-off is required.


### UI-04/UI-05 visual review — 2026-11-27

User accepted the supplied 1440×900, 768×1024 and 390×844 workspace and owned-sidebar screenshots, including sample-content, Clerk-avatar and React Flow-attribution differences. Incoming Editor/Viewer rows, AI panel, functional and security gates remain unverified and open. UI-06 and UI-07 V01 approved for implementation; user separately approved shared component-library styling. UI-06 mock places the panel over controls; its contract requires essential controls accessible, so the panel must leave them accessible.


### UI-06/UI-07 alignment — 2026-11-27

Approved V01 UI-06 and UI-07 and shared library styling. The component panel is inset and scrollable; tiles are compact with hover/focus/active feedback. Canvas nodes and handles are smaller, the grid is less prominent, and the registered plus icon supplies the labelled zoom-in control. Existing zoom-out and reset labels remain because matching registered icons are unavailable. No catalog, backend, persistence, or dependency changes.

- Functional DoD: BLOCKED pending remaining interaction and role checks. Focused canvas tests 11/11 and library tests 3/3 PASS; Next TypeScript, lint, webpack build and diff check PASS. Chrome observed click-to-add, alias search and clear, three Connect-form edges, zoom and keyboard node movement with connected paths updating. A second diagram used synthetic drop events for screenshot placement; physical drag/touch, edge deletion, Viewer restrictions and identity/access lifecycle were not reverified.
- Visual DoD: BLOCKED pending user review. Chrome captures `/private/tmp/archloom-ui0607-before-{1440,768,390}.png` and `/private/tmp/archloom-ui0607-after-{1440,768,390}.png`; `/private/tmp/archloom-ui06-before-panel.png` and `/private/tmp/archloom-ui07-after-mobile-diagram.png` add panel/diagram detail. Before nodes overlap; mobile/tablet after screenshots reflect existing viewport position and panel/sidebar occlusion, so comparison is limited. At 1440/768/390 document width equals viewport; panel bottom clears controls, including a 12px gap at 390 with selected-node toolbar wrapped. Runtime console had development/preload warnings and no errors inspected.
- Confirmed defect fixed: the former full-height panel covered controls; an initial bottom-inset attempt was overridden by inherited height, and at mobile the selected toolbar wrapped. Explicit auto height and mobile clearance now prevent the measured overlap.
- Angular compatibility: existing Angular template consumes tabs and list items; Angular `ngc --noEmit` and TypeScript PASS. Angular production build FAILED because Dart Sass crashed in macOS CPU detection; port 4200 refused connection, so Angular runtime interaction is NOT RUN. UI-04/05 incoming roles, AI, outstanding functional and security gates remain open. UI-06/07 visual approval remains pending.


### UI-06/UI-07 visual review — 2026-11-27

User accepted the desktop component library, nodes, connections and canvas styling, and tablet/mobile component-panel styling. Tablet/mobile diagram usability and existing functional and security gates remain open. Toolbar refinement approved; existing library and node designs remain unchanged.


### UI-07 toolbar refinement — 2026-11-27

User approved registering the existing Lucide Minus icon. Connect and authorized selection deletion use registered icons; zoom uses minus/plus, percentage and Reset remain visible. Buttons have labels and tooltips. The toolbar fits one row with no selection, selected node and selected edge at 1440×900, 768×1024 and 390×844; measured icon controls are 46×40px. A 2px tablet panel/toolbar overlap introduced by taller controls was fixed; measured clearance is 6px.

- Functional checks: focused canvas tests 12/12 and icon test 1/1 PASS; Next TypeScript, Next/shared UI lint, webpack build and `git diff --check` PASS. Lint retains an existing preview warning. `next-env.d.ts` matches its pre-build bytes. Chrome observed Connect cancel focus restoration; keyboard Tab produced a visible zoom-out focus outline; zoom 100→90→100 and reset; temporary selected-edge and selected-node deletion each restored canvas focus. Opening/closing component panels at 768 and 390 preserved four nodes, one edge and viewport transform. No document overflow at tested sizes.
- Chrome screenshots: `/private/tmp/archloom-toolbar-{none,node,edge}-{1440,768,390}.png`, `/private/tmp/archloom-toolbar-panel-open-{1440,768,390}.png`, and `/private/tmp/archloom-toolbar-panel-closed-{768,390}.png`. Diagram placement used synthetic drag events. No authorized Viewer browser session was available; Viewer restriction tests passed, but live Viewer verification remains open. Physical touch, full responsive diagram gestures, broader Feature 10–12 functional/security gates and UI-04/05 incoming-role/AI review remain open. Existing desktop UI-06/07 and responsive panel acceptance are unchanged.


### UI-14 project dialogs — 2026-11-27

User approved UI-14 V01 for implementation. The requested local stack could not start because Docker socket access was denied; the already-open editor was inspected without submitting mutations, but its database profile is unconfirmed. Before screenshots were captured for create, rename and delete at 1440×900, 768×1024 and 390×844. Shared project-dialog and modal internals require separate approval for scoped styling. UI-06/07 toolbar final visual approval, physical gestures, Viewer and Angular runtime checks and Feature 12 security gates remain open.


### UI-14 implementation follow-up — 2026-11-27

User approved scoped changes to the shared project dialog and modal. UI-14 now uses contextual headings and descriptions, a framed project name with the existing delete icon, a 420px maximum dialog, responsive width, and a project-dialog-only backdrop and spacing. Create/rename retain the required live slug preview (Feature 07 explicitly requires it despite the mock omitting it). Existing destructive button remains solid red rather than the mock's outlined red; approval for scoped button/input hooks is pending. No project mutations were performed.

- Functional DoD: BLOCKED pending full CRUD and owner authorization acceptance. Focused editor tests 24/24, project dialog tests 3/3 and shared modal tests 2/2 PASS; lint and webpack build PASS. Chrome confirmed rename prefill, delete consequence and name, disabled duplicate submission, associated validation, and Escape returning focus. Pending and error display are covered by focused tests. No real project was deleted.
- Visual DoD: BLOCKED pending user approval and destructive styling decision. Before/after screenshots: `/private/tmp/archloom-ui14-{before,after}-{create,rename,delete}-{1440,768,390}.png`. Create dialog measured 420×286px at desktop/tablet and 358×286px at mobile; document width equalled viewport. Input measured 370×42px desktop and 308×42px mobile. Backdrop is dark but not blurred; slug preview and solid destructive button differ from mock. Chrome console showed development/preload warnings and no inspected errors.
- Local-stack evidence: sandbox Docker access was denied; an authorized retry started a healthy local PostgreSQL container, but existing Nx processes already owned both app targets. The already-running API's database profile remains unconfirmed; no CRUD mutations were submitted. Prior UI-06/07 final screenshot approval, physical gesture, Viewer, Angular runtime and Feature 12 security gates remain open.


## UI-07A Connect nodes panel — 2026-11-27

User approved UI-07A. Existing keyboard connection form now has the approved compact panel, native styled selectors, close control, direction and validation feedback, and existing UIC buttons/icons. No shared internals, graph engine or connection rules changed. The index addendum and visual-only Feature 11 reference were merged; previous gates remain open.

- Functional DoD: BLOCKED pending full Feature 11 and real Viewer acceptance. Focused canvas tests 13/13, Next TypeScript, lint, webpack build and `git diff --check` PASS. Chrome observed empty disabled action, self and duplicate rejection, valid submit producing one edge, reverse pair enabled, distinct IDs for duplicate names, and Cancel/Close/Escape preserving edge count and returning focus. Opening/closing preserved three nodes, one edge and viewport transform. Tab reached the native selector with visible focus. Temporary nodes were placed with synthetic drop events; physical touch/native gesture and real Viewer session not reverified.
- Visual DoD: BLOCKED pending user visual approval. Before and after screenshots at `/private/tmp/archloom-ui07a-{before,after}-{1440,768,390}.png`; valid selections at `/private/tmp/archloom-ui07a-valid-{1440,768,390}.png`; invalid mobile at `/private/tmp/archloom-ui07a-invalid-390.png`. The panel measured 360px desktop/tablet, 332px mobile and cleared the toolbar by 14px at all three; no document overflow. Native selectors show instance IDs instead of option icons; the mobile valid screenshot uses a synthetically positioned diagram partly outside the viewport. Chrome console showed development/preload warnings and a React Flow nodeTypes warning during hot reload, with no inspected errors. `next-env.d.ts` was preserved byte-for-byte.
- Earlier UI-14 visual review, UI-06/07 gesture/Viewer/Angular runtime and Feature 10/11/12 functional/security gates remain open. UI-07A visual review remains pending; future master PDF revision should include the UI-07A references.


### UI-07A readable instance names — 2026-11-27

Connect selectors and the direction summary display component names; duplicate labels receive numbers in current node order. Option values remain unique node UUIDs, so validation and graph identities are unchanged. Numbers can change when same-named nodes are added or removed. Canvas focused tests 14/14, Next TypeScript, lint and webpack build passed; lint retains an existing warning. Chrome confirmed two distinct Frontend values displayed as Frontend (1) and Frontend (2), a single PostgreSQL without a suffix, and a direction summary identifying the two instances. Screenshots: `/private/tmp/archloom-ui07a-readable-{1440,768,390}.png`. UI-07A user visual approval and all prior acceptance/security gates remain open.


### UI-07A visual review — 2026-11-27

User accepted the demonstrated desktop and tablet Connect panel, readable instance names, direction summary, dropdown styling and toolbar spacing. No further visual changes are requested for those layouts. Mobile visual review, physical gestures, Viewer and functional acceptance gates remain open.


### UI-02/UI-03 inspection — 2026-11-27

The user requested continuation of authentication and editor-home alignment. UI-02 and UI-03 remain marked DRAFT in the index and contracts; individual V01 mock approval has been requested before visual implementation. A Chrome session was signed in for editor-home inspection; screenshot baselines remain pending individual mock approval. Authentication currently offers configured Apple, GitHub and Google methods, which must be preserved. No UI-02/UI-03 production changes or screenshot baselines have been made.


### UI-02/UI-03 implementation approval — 2026-11-27

User approved UI-02 and UI-03 V01 for implementation. Authentication retains configured Clerk providers and session behavior; editor home retains existing project lists, access behavior and both create entry points. Screenshot and functional acceptance remain pending.


### UI-02/UI-03 alignment — 2026-11-27

UI-02 and UI-03 V01 were approved for implementation. Authentication now uses an app-owned centered branded card around the existing Clerk components; component appearance classes are passed through Clerk's appearance API, with configured Apple, GitHub and Google methods retained. Editor home now uses the existing workspace surface, a branded title, guidance and the existing Create Project action. At tablet width, home content is positioned outside the open sidebar. No shared component internals or authentication/session rules were changed.

- Functional DoD: BLOCKED pending full authentication/session and project acceptance. Focused editor tests 25/25, Next TypeScript, lint, webpack build and `git diff --check` PASS; lint retains the existing preview warning. Chrome observed sign-in/sign-up navigation, all three configured provider buttons, required-field validation, keyboard focus, editor-home Create Project opening and Escape focus restoration, and existing project selection opening its UUID route. No project or account was created, renamed or deleted. Full sign-in, sign-up, verification and identity-switch scenarios were not reverified after styling.
- Visual DoD: BLOCKED pending user approval. Before/after sign-in and sign-up screenshots: `/private/tmp/archloom-ui02-{before,after}-{signin,signup}-{1440,768,390}.png`; editor home: `/private/tmp/archloom-ui03-{before,after}-{1440,768,390}.png`. No document overflow at the tested sizes. Authentication cards measure 420px on desktop/tablet and 358px on mobile. Tablet home content was initially obscured by the sidebar; the final screenshot shows the corrected layout. Clerk's current providers, flow copy and development footer differ from the illustrative mock; the editor-home Create Project action is retained by the functional spec. Clerk development/preload warnings and Lit development warnings remain; no inspected browser errors.
- `next-env.d.ts` matched its pre-build bytes. UI-07A desktop/tablet visual approval is recorded; mobile, physical gesture, Viewer and functional/security gates remain open. Earlier UI-14 and Feature 10–12 acceptance gates remain open.

### UI-02/UI-03 desktop visual approval — 2026-11-27

The user visually approved the 1440 × 900 UI-02 sign-in and sign-up and UI-03 editor-home screenshots. Existing Clerk providers, authentication copy and development footer are accepted. Tablet and mobile visual approvals and full authentication acceptance remain open.

### UI-12 implementation approval — 2026-11-27

The user approved UI-12 V01 for implementation. Final visual approval remains pending. Chrome DevTools captured the existing panel at `/private/tmp/archloom-ui12-before-{1440,768,390}.png` after sign-in. The existing stacked narrow layout conflicts with the UI-12 contract, which specifies hiding the panel or a separately approved overlay; a responsive decision is pending. At mobile width the existing panel overlaps the projects sidebar. No UI-12 implementation or after screenshots yet.

### UI-12 responsive overlay implementation — 2026-11-27

The user approved the responsive overlay and the UI-12 contract now records its behavior. The app-owned panel has the two placeholder cards, registered icons and a close action. Desktop docks beside the canvas; tablet and mobile use a backdrop and inert canvas, close competing panels, support Escape and restore focus to AI. No AI functionality was added.

- Functional DoD: BLOCKED pending responsive graph checks. Focused editor and canvas tests passed 40/40; TypeScript and direct ESLint passed, with one existing unused-variable warning. Chrome confirmed desktop canvas width changed from 1416px to 1100px; tablet remained 744 × 940px and mobile 366 × 760px. Tablet and mobile panels measured 320px and 366px, with no document overflow and the canvas inert. Escape restored focus at all three widths. A desktop diagram with two nodes and one edge retained its viewport transform through opening and closing. Opening the tablet AI panel closed the project and component panels; desktop project and AI panels coexisted. The local project API intermittently refused connections, interrupting further responsive graph checks.
- Visual DoD: BLOCKED pending user approval. After screenshots: `/private/tmp/archloom-ui12-after-{1440,768,390}.png`. The registered sparkle icon substitutes for the mock's assistant icon, and the required close control adds a header action absent from the mock. Project-list loading errors are visible in the desktop screenshot after the local API interruption.
- Final webpack build and `git diff --check` passed. The build temporarily rewrote `next-env.d.ts`; its original bytes were restored. The Nx lint wrapper could not access its daemon socket; direct ESLint completed instead.

### UI-12 targeted review — 2026-11-27

The user approved the tablet and mobile overlay layouts and accepted desktop panel styling. Final desktop visual acceptance remains pending review of the corrected screenshot; existing functional and security gates remain open.

Chrome identified the obscured text and cyan action as the project-list error and retry control. Their absolute container overlapped the AI panel: its right edge was 1424px while the panel began at 1124px. The notice now ends at 1112px beside the panel; narrow overlays hide the notice until dismissed. No AI panel redesign or backend changes were made.

Earlier failed project requests showed `ERR_CONNECTION_REFUSED`; the Express listener subsequently returned, and project detail and list requests both returned 200 after reload. The running Express process uses a loopback database endpoint; the local PostgreSQL 17 container is healthy and published on loopback port 5432. No application-level backend cause for the listener interruption was established.

With two temporary nodes, one connection and a 110% panned viewport, Chrome confirmed node positions, edge identity and viewport transform remained unchanged through AI open and Escape close at 1440 × 900, 768 × 1024 and 390 × 844. Focus returned to AI; no horizontal overflow occurred. Desktop canvas narrowed from 1132px to 816px with projects open; tablet and mobile canvas dimensions remained 744 × 940px and 366 × 760px. Opening AI closed the component library at all sizes; narrow layouts closed the project sidebar. Final screenshots: `/private/tmp/archloom-ui12-final-{1440,768,390}.png`. After reload, Chrome showed no console errors and project requests returned 200. The temporary graph remains in memory only.

After the notice layout change, focused editor/canvas tests passed 40/40, direct TypeScript and ESLint passed (one existing unused-variable warning), webpack build passed, and `git diff --check` passed. A TypeScript run concurrent with the build initially encountered changing generated files; a post-build rerun passed. `next-env.d.ts` matched its pre-build bytes.

### UI-12 final visual approval — 2026-11-27

The user approved the desktop, tablet and mobile UI-12 visual layouts. No further UI-12 changes are required. All outstanding functional and security gates and other screens' visual gates remain open.

### Feature 12 security verification follow-up — 2026-11-27

Feature 12 remains PARTIAL, not acceptance-closed or production-ready. Branch `dev`, HEAD `8c3f7ae`; existing worktree changes were preserved. Frontend 3000 and Express 3001 listened; healthy Docker PostgreSQL listened on loopback 5432. The active API database profile and a specifically approved isolated disposable database were not established, so no database writes or integration tests were run. The earlier connection refusal did not recur. Chrome DevTools redirected both signed-out `/editor` and a direct UUID route to sign-in; no authorized browser session was available. An attempted browser fetch from the Clerk sign-in document was blocked by its CSP, so it is not API evidence. Direct HTTP requests to project list and detail without a token, and list with an invalid bearer, returned 401.

- D1 BLOCKED: Backend project access and route Jest suites passed 19 tests with mocked dependencies; live wrong-instance, non-session and untrusted authorized-party tokens, and complete real role/route coverage remain unverified.
- D2 BLOCKED: Mock tests cover owner checks before recipient lookup, duplicate conflict, eligibility and provider failure. Database uniqueness, concurrent grant, cascade and actual verified-account grant remain unverified. Clerk lookup abuse protection remains a production gate; no rate-limit conclusion was established in this pass.
- D3 BLOCKED: Five focused frontend Jest suites passed 62 tests, including role and canvas coverage; actual Editor and Viewer browser restrictions remain unverified.
- D4 BLOCKED: Prior user-reported Editor access is partial evidence. Live downgrade, revoke, workspace clearing, unauthorized account and cross-account isolation still need authorized sessions and disposable fixtures.
- D5 BLOCKED: Focused Jest passed and `git diff --check` passed. TypeScript, lint and builds were not rerun because this follow-up changed documentation only; prior results are recorded above. The database integration suite was not run.
- D6 BLOCKED: Chrome reached sign-in and checked the signed-out direct URL; no signed-in role, network lifecycle, desktop/mobile security or screenshot evidence was collected this pass. Earlier visual and functional evidence remains as recorded.

No production code was changed, no defect was confirmed or fixed, and no account or database mutation was made. The existing `next-env.d.ts` was not touched. Other screens' outstanding gates remain unchanged.

### Feature 12 signed-in follow-up — 2026-11-27

After the user signed in, Chrome DevTools showed one owner session. The owned project list and its workspace detail returned 200; the owner workspace showed Share and editing controls. A signed-in request for a nonexistent UUID and its collaborator list each returned 404 with `Cache-Control: no-store`. Direct navigation to that UUID returned 404 and displayed the generic unavailable screen without workspace metadata. This does not verify denial for another account's existing project. The owner workspace was restored. No writes were made. All D1–D6 statuses and other outstanding gates above remain blocked; the collaborator session, approved disposable database and live token fixtures remain needed.

### Feature 12 isolated database verification — 2026-11-27

Feature 12 remains PARTIAL. The user approved a separate disposable database. Compose and Docker inspect confirmed PostgreSQL 17 published only on `127.0.0.1:5432`; the development database is `archloom`, distinct from the newly created `archloom_test`. The test profile validates loopback, the exact test database name and absence of a direct URL. The approved `20261125090945_init_project` migration was deployed to the test database only. No development or cloud database writes were made. The disposable test database remains available.

- D1 BLOCKED: Real PostgreSQL service tests verified OWNER, VIEWER and EDITOR access resolution, revocation denial, and cross-project membership update/delete rejection. Complete role-by-route authentication remains unverified. Wrong-instance, non-session and untrusted-party checks need approved signed token fixtures and a compatible verification setup; the existing route spec uses mocked Clerk authentication, not those fixtures.
- D2 BLOCKED: Concurrent duplicate grants produced one success and one rejection; a direct duplicate membership insert returned `P2002`; collaborator deletion removed its row, and project deletion cascaded to memberships. The project service's existing mock tests cover denial before recipient lookup, but request-rate abuse protection is unverified. The project router contains no lookup rate limit; protection elsewhere was not established. Actual verified-account grant remains unverified.
- D3 BLOCKED: No new signed-in Editor or Viewer browser evidence. Prior frontend test results remain historical evidence.
- D4 BLOCKED: PostgreSQL verified cross-project membership isolation and role changes/revocation at service level. User-reported Editor access remains partial evidence; actual two-account downgrade, revocation and identity lifecycle remain unverified.
- D5 BLOCKED: `prisma migrate deploy` succeeded against the isolated target. Jest with `RUN_DATABASE_TESTS=1` and the test profile passed both existing PostgreSQL suites: 4 tests across 2 suites, including the expanded isolation test. Node emitted a localstorage-file warning. Typechecks, lint and builds were not rerun because no production code changed. Remaining security gates prevent acceptance.
- D6 BLOCKED: Chrome DevTools showed only a blank tab; navigating to `http://localhost:3000/editor` redirected to sign-in. No signed-in role checks or browser mutations were performed. Earlier user-reported and browser results remain historical evidence.

No production defect was confirmed or fixed. No new account, Clerk lookup, live bearer token or cloud write was used. Protected files were not inspected. The existing project integration spec and this tracker were updated.

### Feature 12 remaining security gates — 2026-11-27

Feature 12 remains PARTIAL. Preserve the user's 15 confirmed manual two-account checks as user-reported evidence, the four passing isolated PostgreSQL integration tests and the 62 focused tests reported after the Share dialog fix. No database tests or writes were repeated in this follow-up.

- D1 BLOCKED: The project router configures Clerk authorized parties and requests session tokens, but this configuration is not cryptographic rejection evidence. The existing project route spec mocks Clerk; no approved signed fixtures for expired, wrong-instance, non-session or untrusted-party tokens were found in the inspected project and database specs. Verification needs a valid signed session control and separate signed fixtures for each case, with approved trusted verification keys/JWKS and issuer/audience/party configuration compatible with the installed Clerk verifier. No tokens were logged or signature verification bypassed. Protected files were not inspected.
- D2 BLOCKED: `project-access.spec.ts` passed 15 tests. New deterministic checks show invalid grant input causes no database access or lookup, and three owner-authorized ineligible attempts invoke the lookup three times and each return 422. Existing tests cover authorization before lookup, eligibility, provider failures and duplicate conflict; prior PostgreSQL tests cover concurrent grants, uniqueness and cascade. The inspected app entry, project router and service have no lookup request limiter. Thus repeated authorized lookup requests are unthrottled within this application path; any external protection is unverified. This is a production abuse-control gap under the specification. Proposed for approval: reuse an applicable existing limiter if one can be established; otherwise approve a bounded per-identity lookup limiter and its threshold, response and deployment scope before implementation. A process-local limit alone would not enforce a shared limit across replicas.
- D3 BLOCKED: No authorized Viewer browser session was available; previous focused results and user-confirmed checks remain evidence, not newly observed browser verification.
- D4 BLOCKED: Preserve all 15 user-confirmed manual checks. Their exact coverage was not independently reverified here; any lifecycle requirements not established by those checks remain open.
- D5 BLOCKED: Focused project access Jest suite passed 15/15; `git diff --check` passed. Node emitted a localstorage-file warning. No production code changed, so typechecks, lint and builds were not rerun. Security acceptance remains open.
- D6 BLOCKED: Chrome DevTools opened a separate isolated context at `/editor`, which redirected to sign-in. On the sign-in page neither reported extension attribute appeared and no hydration warning was observed; the console showed a Clerk development warning and unresolved network resources. Context isolation alone does not prove extensions were disabled. The Viewer workspace was not available, so the hydration mismatch cause remains unconfirmed. Reproduce the same Viewer URL in a verified extension-free browser with an authorized Viewer session, then compare the console and DOM against the affected browser. No workaround code was added.

### Feature 12 security remediation — 2026-11-27

The approved lookup limit is documented in the Feature 12 specification and implemented in the project service. It reserves an attempt synchronously after input and owner validation, before provider access. The rolling window permits 10 attempts per owner across projects; excess requests return 429 and `Retry-After`. Provider failures consume attempts. Expired entries are pruned on subsequent attempts; storage is capped at 10,000 owners and fails closed at capacity. This is process-local protection for single-instance development only, not shared production protection.

- D1 BLOCKED: An isolated installed Clerk `verifyToken` experiment used an ephemeral RSA key and signed synthetic tokens. A valid session-category control passed; expired, wrong issuer, machine-category and untrusted authorized-party cases were rejected. The issuer and trusted key were explicitly supplied for the experiment; this does not establish live middleware or deployment trust behavior. Live verification and complete route/role coverage remain open. No token or key was logged.
- D2 BLOCKED: Focused backend Jest passed 22 tests across project access and route suites. Tests cover ten attempts, cross-project denial, 60-second and partially elapsed `Retry-After`, expiry, separate owners, concurrent requests, invalid and unauthorized input, and 429 header handling. Existing eligibility and duplicate tests passed. Cleanup at the global capacity bound was not independently exercised. Prior database uniqueness, cascade and concurrency evidence remains valid. Multi-replica shared enforcement remains a production security gate.
- D3 BLOCKED: Frontend API and Share dialog Jest suites passed 21 tests, including 429 mapping and a readable retry message without success. UI-08 styling is reused. Viewer runtime evidence remains open.
- D4 BLOCKED: Preserve all 15 user-confirmed manual two-account checks and prior database results. No membership or database changes were made in this follow-up.
- D5 BLOCKED: Focused backend and frontend suites passed, both application TypeScript checks passed, and direct ESLint passed with one existing unused-parameter warning. Node emitted its localstorage-file warning. Builds were not run: the usual build/config loaders may read protected local configuration, which current instructions prohibit. `next-env.d.ts` retained SHA-256 `0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`.
- D6 BLOCKED: Chrome DevTools had no available authorized page or session; the Share dialog error state was verified by component tests, not browser interaction. The Viewer hydration check still needs the affected URL and an authorized, verified extension-free session.

### Feature 12 local closure verification — 2026-11-27

- Local development acceptance: BLOCKED. The focused project access Jest suite passed 17 tests. A controlled-clock test filled all 10,000 owner slots, observed 429 and no further lookup or mutation for a new owner, then advanced 60 seconds and observed a lookup permitted after expiration cleanup. Existing user-confirmed 15 manual two-account checks, four PostgreSQL integration tests, 43 focused tests and isolated cryptographic verification remain preserved as earlier evidence. No database or Clerk calls were made in this follow-up.
- Full Feature 12 acceptance: BLOCKED. An authorized browser session was unavailable in Chrome DevTools; the controlled 429 Share dialog browser check and Viewer hydration investigation remain open. The isolated Clerk verifier evidence does not prove the application's live authentication path. The current router does not expose a test-only trust-key injection seam, and changing production trust configuration or inspecting protected files was not authorized. A safe isolated application-level verification setup remains a prerequisite.
- Production deployment readiness: BLOCKED. Multi-replica shared lookup limiting and live deployment token verification remain mandatory gates.

Express and Next.js builds remain NOT RUN: the available application build/config loaders may read protected local configuration. An isolated build environment with permitted configuration and without protected files is needed. No blocked build was rerun. `next-env.d.ts` retained SHA-256 `0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`. D1–D6 remain blocked as recorded above; no acceptance requirements are waived.
