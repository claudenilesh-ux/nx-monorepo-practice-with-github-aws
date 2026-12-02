# Archloom — Feature 12: Project Access & Sharing

Status: PROPOSED — approval required before implementation.
Branch: dev. Baseline: Features 01–11 implemented; 10/11 approved for continued development, not fully acceptance-closed. User subsequently reported all ten manual checks passed (2026-11-26); record as user-reported manual evidence, not automated or full D1–D7 closure. Preserve all unresolved gates.

### Visual contract — Share dialog

- UI ID / revision: UI-08 / V01; current visual implementation and Copy link approved 26 November 2026.
- PNGs: `docs/context/ui-design/mocks/UI-08-share-dialog.png`, `UI-08-tablet-share.png` and `UI-13-mobile-share.png` (same directory).
- Contract: `docs/context/ui-design/contracts/UI-08.md`; reuse existing UICs and design tokens. Copy link grants no access.
- Viewports: 1440x900, 768x1024 and 390x844. Functional DoD preserves the existing sharing and access behavior. Visual DoD requires mock comparison, layout and accessibility checks, and user review of final screenshots.

### Visual contract — Access denied

- UI ID / revision: UI-09 / V01; reference approved 26 November 2026; final implementation review pending.
- PNGs: `docs/context/ui-design/mocks/UI-09-access-denied.png`, `UI-09-network-error.png` and `UI-13-mobile-access-denied.png` (same directory).
- Contract: `docs/context/ui-design/contracts/UI-09.md`; reuse existing UICs and tokens at 1440x900, 768x1024 and 390x844.
- Functional DoD: preserve authorization, generic denial, retry and stale-state clearing. Visual DoD: compare screenshots and obtain user sign-off.

## 1. Objective
Allow owners to grant, change and revoke access to projects for existing Archloom users. A collaborator can open an authorized project from Shared or a direct UUID URL. Owner and Editor can edit their own temporary canvas; Viewer can inspect/pan/zoom but not mutate it. No diagram content is saved or shared in this feature. Display this limitation clearly to every role. Never describe granting project access as real-time collaboration.

## 2. Approved-on-signoff product contract

| Action | OWNER | EDITOR | VIEWER | No access |
|---|---|---|---|---|
| List/open authorized project | Yes | Yes | Yes | No |
| Pan/zoom/reset | Yes | Yes | Yes | No |
| Mutate temporary nodes/edges | Yes | Yes | No | No |
| Rename/delete project | Yes | No | No | No |
| List/manage collaborators | Yes | No | No | No |

OWNER is derived from Project.ownerId, never stored as a ProjectCollaborator. Collaborator roles are EDITOR or VIEWER only. No public links, ownership transfer, editor sharing, self-service leave, invitations, email notifications or pending invite states. Grant access immediately only to an existing active Clerk account with an exact, verified primary email. An unregistered recipient must register first and the owner can retry. Label the action Grant access, not Send invitation. Shared contains collaborator projects only; My Projects remains owned projects only. Duplicate grants return conflict, never silently change a role. Role changes use an explicit separate action. Removal requires confirmation. Default role VIEWER (least privilege); user may explicitly choose EDITOR. Project metadata can be shared, but each Editor/Owner has independent ephemeral graph state and Viewer sees an empty read-only canvas. No fake shared nodes.

## 3. Data and architecture
Reuse Project and ProjectCollaborator (UUID id, projectId FK, userId Clerk ID, role, timestamps; unique projectId + userId; cascade on project deletion). Verify actual Prisma schema, migrations, indexes and service contracts. No new tables, schema migrations, user table, Clerk organization, or diagram storage. If schema differs, report conflict before changing it. Do not duplicate identity data. Store only Clerk user ID in membership; email is used for lookup/display, not authorization. Express is the sole authority. Clerk verifies identity, PostgreSQL determines project roles. React renders role-aware UX; Lit stays presentational. Use existing shared config and authenticated API helpers. Do not change Angular.

## 4. Backend API contract
Keep existing GET /api/projects (owned only), POST /api/projects, PATCH /api/projects/:projectId and DELETE /api/projects/:projectId contracts and owner restrictions. Add the following routes (register static /shared before parameterized route):

| Method + route | Authorized role | Success |
|---|---|---|
| GET /api/projects/shared | Authenticated session | 200 shared project list, each with accessRole EDITOR/VIEWER |
| GET /api/projects/:projectId | Owner/Editor/Viewer | 200 existing project metadata DTO plus accessRole OWNER/EDITOR/VIEWER |
| GET /api/projects/:projectId/collaborators | Owner | 200 collaborator list |
| POST /api/projects/:projectId/collaborators | Owner | 201 created membership; body {email, role} |
| PATCH /api/projects/:projectId/collaborators/:collaboratorId | Owner | 200 updated membership; body {role} |
| DELETE /api/projects/:projectId/collaborators/:collaboratorId | Owner | 204 |

New response DTOs use existing API envelope conventions, explicit allowlisted metadata (no raw Prisma/Clerk objects). Collaborator DTO: id, userId, role, email (verified primary email or null); optional name only if existing safe UI contract already supports it. Owner displayed separately as You/Owner, not as a membership. Return only owner-authorized collaborator details. Existing response envelope and error naming conventions must be inspected and preserved. Shared list query uses membership userId = verified session identity and excludes owned projects, with deterministic sorting consistent with existing owned list. No broad table/user scans. Validate UUIDs for project and membership IDs, strict payload keys, allowed role enum, trimmed bounded email (max 254), no client ownerId/userId or role claims for authorization. Reject unsupported mutation fields. Authentication before resource lookup; for new routes 401 missing/invalid session, 400 malformed inputs, 404 missing or inaccessible project (same generic response), 403 known collaborator attempting owner-only action, 404 unknown/cross-project collaborator ID, 409 existing membership or self-grant, 422 generic eligible-account-not-found for missing/unverified/ambiguous/ineligible recipient, 503 sanitized provider failure. Preserve existing endpoint error contracts; do not introduce regressions. No raw error details or credentials. Private responses must not be shared-cacheable.

### Role resolution and authorization
- Reuse current verified Clerk Bearer session guard, issuer/instance and authorized-party restrictions; accept session tokens only. Never use caller-supplied userId, ownerId, email, or JWT custom project-role claims as authority. Query live membership on every protected request; no role cache or localStorage auth. Owner precedence, no unknown-role fallback. Missing membership = no access.
- All existing rename/delete paths remain owner-filtered, including direct API calls; no editor privilege escalation. Scope every membership read/update/delete to projectId and membershipId, plus owner authority. Authorization and mutations must be race-safe (transaction/owner-scoped predicates where needed, handle FK/unique conflicts safely); no writes after stale project/owner check. Do not use unchecked upsert on grants. Concurrent duplicate grant yields exactly one row. Do not return project metadata or membership list to unrelated users.
- Owner authorization before any Clerk user lookup. Use existing server-side Clerk SDK/client and exact emailAddress filter, no partial query, directory endpoint or full scan. Verify returned user's primary email matches submitted trimmed case-insensitive address exactly, verification.status is verified, account is not banned/locked/deleted, and exactly one eligible match with no ambiguous/truncated result; otherwise fail closed. Do not strip plus tags/dots. Prevent self-grant using resolved stable ID. No account creation, mail, tokens sent to invitees or Clerk mutation. Handle provider failure without granting. For collaborator list, resolve only membership user IDs using bounded batches supported by installed SDK; no polling or per-render lookups. If identity lookup fails/missing, keep membership manageable by ID and show generic unavailable identity, never grant by that fallback. Explicitly disclose unresolved identity display. Rate-limit expensive lookup using existing rate limiter if present; if absent, report this as a production abuse gate rather than install new middleware or invent distributed infrastructure. No PII/token logging. Owner must explicitly submit, no autocomplete lookup.
- Official references (verify installed SDK contracts): https://clerk.com/docs/reference/backend/user/get-user-list ; https://clerk.com/docs/reference/backend/types/backend-email-address ; https://clerk.com/docs/guides/sessions/manual-jwt-verification .

## 5. Frontend contract
- Preserve owned list, CRUD, existing error/401 session recovery and role-independent routing. Load Shared using authenticated endpoint, with loading/empty/retry/error states. Keep stale response guards across identity and project switches. No shared project in owned list and no owner-only controls on collaborator cards.
- Resolve workspace access by authorized detail endpoint, not owned list membership. Route remains /editor/[projectId]. Direct URL and reload must work for authorized users. Generic unavailable for missing/forbidden; never mount editable graph until role confirmed. Role derived only from server DTO. On workspace entry, browser focus/visibility return, and explicit retry, revalidate access (deduplicate in-flight requests, no polling). Suspend edit interactions during revalidation; keep graph only if same confirmed identity/project/role. On revoke, 401, unknown role, or changed role clear graph and pending interactions and hide old access UI; revoked/missing shows unavailable, downgraded Viewer mounts read-only empty canvas. On network failure fail closed with retry; do not silently continue editing. Revalidation is not instant push revocation: server rejects unauthorized API calls immediately; local temporary UI reflects change on next revalidation, no claim of immediate cross-client updates. Guard stale results with identity/project/request generation. Refresh Shared on tab entry and focus where relevant, no continuous polling.
- Owner-only Share action in workspace navbar or existing suitable slot; reuse approved UI components/tokens. Modal includes current project, labeled email field, role selector (Viewer default), explicit Grant access button, owner and collaborators, role change and confirmed remove actions, restricted-access notice and temporary-diagram warning. No public link toggle; no email invitations. Clear sensitive form state on close/identity change; loading/error/success states; prevent duplicate pending actions; refresh list after successful mutations; do not pretend success. Keyboard accessible, focus returns, Escape closes, responsive desktop/390px, no panel overlap. Use existing modal if available; if missing capability, propose smallest reusable seam and report decision, do not invent parallel framework. No new dependency.
- Editor can use Feature 10/11 temporary graph controls but cannot rename/delete/share project. Viewer: component library/add, Connect, delete, keyboard deletion, node movement, handle gestures, edge changes and programmatic UI mutation handlers disabled/gated; disable React Flow mutation flags plus guard all application mutation callbacks and stale events. Pan/zoom/reset remain. Role/identity/project key or equivalent synchronous isolation. No hidden-but-active controls. Never expose auth tokens or rely on frontend role for server security. No diagram writes for any role.

## 6. Scope and files
Known owners (verify actual HEAD before edits):
- apps/express-api/src/app/projects/projects.routes.ts
- apps/express-api/src/app/projects/projects.service.ts
- apps/next-app/src/app/editor/projects-api.ts
- apps/next-app/src/app/editor/editor.tsx
- apps/next-app/src/app/editor/[projectId]/page.tsx
- apps/next-app/src/app/editor/project-canvas.tsx and project-canvas.css (role guard only)
- apps/next-app/specs/editor.spec.tsx and project-canvas.spec.tsx
- Existing Express project tests/auth/config and actual sidebar/navbar/modal UIC/SIC owners: discover by targeted imports; report exact paths. New narrowly scoped tests or modal adapter only when needed. Keep shared sections presentational.
- docs/context/progress-tracker.md, architecture.md (actual authorization contract), ui-context.md only if actual UI contract changes.
Do not rewrite existing docs from stale uploaded templates. No unrelated refactor, schema change, persistence, Liveblocks, invitations, realtime, Angular, dependency update, global auth redesign or cloud write. No commits/push/merge/switch without approval.

## 7. Definition of Done

### Approved recipient lookup limit — 2026-11-27

For single-instance local development and testing, permit at most 10 recipient lookup attempts per authenticated owner in any rolling 60-second window, shared across projects. Validate input and authorize ownership before consuming an attempt; count provider failures and ineligible results. Reject excess attempts with HTTP 429 and `Retry-After`, without invoking Clerk or mutating the database. Concurrent requests must not bypass the limit. Bound stored state, expire entries safely and fail closed if capacity is exhausted. Display a readable retry message in the existing Share dialog error style. This process-local control does not provide multi-replica production protection; a verified shared enforcement mechanism remains a production gate.

Acceptance is tracked separately for local development, full Feature 12 acceptance and production deployment. Local verification does not waive the D1–D6 requirements above. Production requires verified shared lookup limiting for multiple replicas and live deployment token verification.
D1 Backend auth: focused tests for unauthenticated, invalid token, malformed input, owner/editor/viewer/unrelated access for every route, direct UUID access, cross-project membership IDs, spoofed IDs/roles, missing projects, owner-only rename/delete. Preserve existing CRUD. Live wrong-instance, non-session and untrusted authorized-party checks must be recorded separately; require before production or mark BLOCKED with exact missing fixture. No weakening auth.
D2 Sharing: existing verified account grant, missing/unverified/ambiguous recipient rejection, self-grant, duplicate and concurrent duplicate, role change, revoke, provider failure, no lookup for unauthorized caller, no raw sensitive data; existing FK cascade and unique constraint verified in local integration. Test with mocked provider before minimal real lookup. No unapproved persistent fixture.
D3 Frontend: My Projects vs Shared, owner-only modal, role badges, direct navigation/reload, pending/retry states, focus/keyboard access, 390px. Editor graph mutations work and Viewer graph mutation paths are blocked, including keyboard and stale events; pan/zoom/reset allowed. Temporary-state notice visible. No diagram writes.
D4 Lifecycle: actual authorized two-account browser sequence (A owner, B viewer then editor, downgrade, revoke; direct URL and API denied after revocation; B cannot alter metadata or membership); identity switch clears graph/metadata, stale requests ignored; on focus/retry role revalidated. Test unrelated user with available authorized fixture or local isolated service test; live unrelated case remains unverified if not available. No new accounts without permission. Restore only authorized disposable membership/project test changes, never modify existing real memberships without explicit permission. Actual two-account evidence is essential for sharing acceptance, not optional; if blocked, feature remains partial and not ready for production. Cross-account/role-change tests cannot be replaced solely by mocks.
D5 Regression: relevant Jest tests, backend and frontend typecheck/lint, production builds via actual Nx targets, git diff --check. Existing Turbopack worker-port blocker may use established webpack path; no workaround code. Run only relevant suites. Retain pending Feature 10/11 checks with actual user manual evidence; do not mark all previous gates closed.
D6 Chrome DevTools MCP: localhost:3000/editor and /editor/<authorized-existing-or-approved-disposable-uuid>, Express 3001, confirmed local Docker database; desktop + 390px, verify roles/permissions, modal, network status and no diagram writes, console, screenshots with no secrets/PII. Test owner and collaborator in separate authorized browser contexts or sequential sign-in with isolation. If unavailable, report BLOCKED; complete independent work. Confirm no cloud mutations. Physical touch separate from emulation. Record exact expected/observed status.

## 8. Commands and report
Repo: /Users/nilesh/Documents/Interview Learning/nx-monorepo-practice-with-github-aws/nx-learning . Check git branch, HEAD and status. Use npm run dev:archloom -- --local; if socket blocked, user can start locally; never kill unrelated process. Confirm profile safely, no DB URLs printed. Use actual focused Jest targets, npx tsc --noEmit -p apps/next-app/tsconfig.json, corresponding existing Express tsconfig/targets, npx nx lint next-app and actual Express lint target, established webpack production build and Express build, git diff --check. Run affected shared library tests/lint if changed. No cloud integration tests. Do not repeatedly run blocked targets.
Report exact files, test commands/results, D1–D6 PASS/FAIL/BLOCKED/NOT RUN, actual two-account/role-revocation evidence, screenshots, known limitations and decisions. Update tracker with user-reported ten manual checks and current acceptance gates. Distinguish implementation, continued development, full acceptance and production readiness.

## 9. Approval decisions
Direct access for existing verified-primary-email users only; no invitations; Viewer default; owner-only metadata/sharing; existing membership schema; separate shared and detail APIs; refresh-on-focus revocation rather than realtime; temporary graph not shared; no new dependencies. Approve this contract before code changes. Agent must reconcile against real repo and raise substantive conflicts; local source was not inspected in preparing this draft.
