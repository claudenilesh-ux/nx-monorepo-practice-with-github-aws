# Feature 13.04 — Frontend Integration & Manual Save

**Product:** Archloom  
**Status:** APPROVED — developer approval in ChatGPT, 2026-12-03, of final specification R1–R12, D1–D15 and V1–V6  
**Integration branch:** dev  
**Verified integration baseline:** d611b9131c5780ef05126b45790cafebe6ddda0d  
**Feature branch:** feature/diagram-frontend-manual-save  
**Approved visual package commit:** c99d5d2c11852ae6a0169d819ac45eb0ef18a771

**Specification path:**  
docs/context/feature-specs/13-diagram-persistence/04-frontend-manual-save.spec.md

**Companion report:**  
docs/context/feature-specs/13-diagram-persistence/04-frontend-manual-save.report.md

## Objective

Connect the existing Next.js React Flow editor to the accepted Diagram Service API. Allow authorized users to load, edit, manually save and reopen architecture diagrams in the verified isolated environment.

Preserve the existing Archloom design, graph interactions, authentication and authorization.

Prepare the frontend save controller for the subsequent autosave feature without implementing autosave in this unit.

## Dependencies

- Feature 13.01 — Accepted.
- Feature 13.02 — Accepted.
- Feature 13.03 — Accepted for isolated local persistence.
- Approved UI-04 V02 and UI-07 V02 visual contracts.
- Existing authentication, access lifecycle and canvas interaction contracts.

Verify relevant outstanding security and canvas prerequisites before dependent implementation.

## R1 — Isolated frontend activation

Introduce explicit default-disabled frontend persistence configuration and a dedicated Diagram Service origin.

Only the verified isolated Project and Diagram Service environment may enable persistence.

Use development Clerk credentials.

Normal development must retain the current temporary diagram notice, send no Diagram Service requests and expose no persistence controls.

Preserve all accepted backend activation and database identity safeguards.

Frontend configuration is not a security boundary.

Do not enable ordinary persistence before Feature 13.06 deletion lifecycle acceptance.

Do not introduce browser-visible signing keys, database credentials or other private configuration.

## R2 — Dedicated Diagram API client

Add a typed browser-safe Diagram API client, following existing ProjectsApi request patterns.

Implement:

- GET /api/projects/:projectId/diagram
- PUT /api/projects/:projectId/diagram

Use a fresh Clerk Bearer token for each request, validated service origin, credentials omit, cache no-store, redirect rejection and AbortSignal.

Use a 15-second client request deadline covering token retrieval, network requests and response processing, subject to browser scheduling limitations.

Validate exact successful response structures, supported schema version, revision, timestamps, graph integrity and operation ID.

Require a successful PUT receipt revision to equal expectedRevision + 1, including idempotent replay.

Preserve the accepted 13.03 error contracts.

Do not automatically retry mutations.

## R3 — Serialization and hydration

Convert React Flow nodes and edges into the exact accepted logical snapshot contract.

Preserve UUIDs, component IDs, world coordinates, directed edge identity and out/in handles.

Hydrate existing architecture node types, catalog icons, labels, accessibility labels, smoothstep connections and arrow markers.

Exclude selection, dragging, measured dimensions, DOM data, viewport, panel state and derived rendering fields.

Preserve meaningful array ordering.

Enforce accepted limits: 500 nodes, 2,000 edges, 1 MiB request body and coordinate magnitude at most 1,000,000.

Validate unsupported and malformed snapshots without silently deleting graph content.

Use the existing catalog as the component authority.

## R4 — Diagram loading

Begin GET only after current Clerk identity and Project Service access are verified.

Scope all requests by authenticated identity, session, project and access lifecycle.

Use independent request generations to reject stale responses, including A-to-B-to-A navigation.

Abort obsolete requests and discard late results regardless of whether cancellation succeeds.

Disable editing until the correct snapshot has loaded.

Revision 0 hydrates an authorized empty diagram.

A load failure must never produce an editable empty replacement.

Hydration does not trigger PUT.

## R5 — Frontend state ownership

Maintain one authoritative editable graph.

Use a focused diagram controller/hook to coordinate loading, confirmed baseline, revision, immutable submitted operations and recovery states.

Keep transient React Flow interaction state separate from logical persistence state.

Derive dirty state through logical snapshot comparison.

Adding, deleting, moving and connecting graph elements changes the logical snapshot.

Selection, viewport, panel visibility and measured rendering properties do not mark the graph dirty.

Returning to the confirmed logical snapshot clears dirty state.

Dirty tracking is internal; no permanent Unsaved changes message.

Use React hooks or useReducer without new state-management dependencies.

## R6 — Manual save

Owner and Editor may save after loaded access is verified.

Place the Save control with the existing save icon in the main navbar before Share, or the equivalent location for Editor without Share.

Capture an immutable complete snapshot, confirmed expectedRevision, schemaVersion 1 and a new operation UUID.

Enable Save only for valid, unsaved logical changes.

Do not save an intermediate active-drag snapshot.

Permit one in-flight PUT per workspace scope.

Suppress duplicate save actions synchronously.

Permit continued authorized editing during an in-flight save.

On success, advance the confirmed baseline to the submitted snapshot, not the latest editable graph.

Later edits remain dirty.

Do not automatically submit another save.

## R7 — Unknown outcomes and retry

Network failure, timeout, relevant dependency errors and ambiguous or malformed success responses may indicate an unknown commit outcome.

Retain the original immutable operation in memory.

Retry the same operation ID, expected revision, schema version and snapshot.

Every retry requires current session and authorized access.

Never reuse an operation ID with modified content.

Do not start a different save while an uncertain operation remains unresolved.

Never claim timeout or abort proves rollback.

Treat replay as confirmation of the submitted operation, not proof of the latest global server revision.

Respect the 24-hour logical receipt window and the possibility of earlier eviction.

Expired or evicted receipts require explicit reconciliation rather than inventing success.

No persistent recovery queue, automatic retry or offline storage.

## R8 — Revision conflict and reconciliation

Handle REVISION_CONFLICT without replacing the local draft.

Disable new save operations until the conflict is resolved.

Display a persistent Diagram changed on server error card and Reload latest action.

Require confirmation before discarding local changes.

Keep the draft until a valid replacement GET succeeds.

Preserve the draft if reload fails.

IDEMPOTENCY_KEY_REUSED stops retry and requires explicit reconciliation.

Do not automatically merge, force overwrite, reset the confirmed revision or retry with a newly observed revision.

A reload following an uncertain request must not imply that the original request was cancelled.

## R9 — Access lifecycle

Reuse existing session rejection for current-scope 401.

On 403, immediately suspend mutation and revalidate project access.

On confirmed downgrade to Viewer, clear mutable drafts and retry requests, then load an authorized read-only snapshot.

On conclusive PROJECT_NOT_FOUND, clear protected diagram state and use the existing generic access-denied screen.

On access dependency failure, fail closed and suspend protected interactions.

Do not expose stale protected graph content while access is unavailable.

Same-role successful focus revalidation must preserve the existing draft.

Late GET, PUT, token and error responses must never affect a different project or identity.

Viewer has no Save, Components, Connect, Delete or owner-only Share actions. Preserve authorized canvas viewing and zoom.

## R10 — Navigation and draft protection

Protect application-controlled navigation that would discard unsaved, in-flight or unresolved save state.

Cover project selection, relevant create/delete navigation and explicit workspace reload.

Use the approved Stay here / Leave and discard confirmation.

Register beforeunload protection only while necessary, subject to browser limitations.

Warn that departure during a pending operation does not guarantee server cancellation.

Account changes, completed sign-out and revocation take precedence over draft retention.

Do not retain protected drafts across identities.

Document unsupported browser navigation interception paths.

Full crash recovery and persistent offline recovery remain excluded.

## R11 — Approved visual contracts

Visual references are approved at commit:

c99d5d2c11852ae6a0169d819ac45eb0ef18a771

Contracts:

- docs/context/ui-design/contracts/UI-04-V02.md
- docs/context/ui-design/contracts/UI-07-V02.md

Workspace PNGs under docs/context/ui-design/mocks/:

- UI-04-V02-desktop.png — 1440x900
- UI-04-V02-tablet.png — 768x1024
- UI-04-V02-mobile.png — 390x844
- UI-04-V02-approved-desktop-direction.png — design direction only

Lifecycle PNGs:

- UI-07-V02-idle.png
- UI-07-V02-editing.png
- UI-07-V02-saving.png
- UI-07-V02-saved.png
- UI-07-V02-unknown.png
- UI-07-V02-conflict.png
- UI-07-V02-validation-error.png
- UI-07-V02-viewer.png
- UI-07-V02-loading.png
- UI-07-V02-load-error.png
- UI-07-V02-discard-navigation-desktop.png
- UI-07-V02-discard-navigation-mobile.png
- UI-07-V02-discard-reload-desktop.png
- UI-07-V02-discard-reload-mobile.png

UI-07-V02-autosaved.png is reserved for 13.05.

UI-04-V02-desktop.png illustrates the workspace layout with the future autosave message. Use UI-07-V02-saved.png for manual-save feedback acceptance.

### Required appearance

- Save button in the main navbar, before Share.
- Existing save icon and primary cyan styling.
- Dimmed cyan disabled styling when clean or unavailable.
- No Save toolbar inside the canvas.
- No permanent Unsaved changes label.
- Muted Saving feedback during a pending save.
- Muted check and Saved after confirmed manual saving when no later unsaved edits remain.
- Success feedback disappears automatically after 3 seconds without layout shift.
- Cancel stale success timers on scope changes or newer edits.
- Desktop/tablet feedback left of Save.
- Mobile feedback below the navbar, non-interactive and clear of canvas controls.
- Persistent actionable error cards at the canvas top-left.
- Compact mobile navbar below 768px, icon-only Save with accessible name, and truncated project title.
- Preserve existing shared UIC/SIC components and design tokens.

Do not implement Saved automatically feedback or autosave scheduling in 13.04.

Verify tablet and mobile error cards at runtime because standalone visual references for those states are incomplete.

Preserve existing UI-09 access-denial behavior.

## R12 — Verification and publication safeguards

Use genuine approved Clerk development identities and an isolated browser environment.

Verify actual isolated Project and Diagram database identities before tests.

Use synthetic fixtures and mock email mode.

Do not modify normal-development project data, migration state or privileges.

Preserve unrelated local developer changes, including ai-workflow-rules.md and artifacts/.

Inspect exact staged content before publication.

Secret scanning must fail closed: scanner execution errors and findings both block publication.

Do not publish raw sensitive evidence, tokens, credentials or private environment files.

Do not commit or push implementation changes without explicit authorization.

## Proposed implementation scope

Within apps/next-app/src/app/editor/:

- diagram-api.ts
- diagram-mapper.ts
- use-diagram.ts
- editor.tsx
- project-canvas.tsx
- Necessary local styling and focused integration changes

Additional scope:

- Safe frontend .env.example configuration.
- Existing frontend test directories.
- Necessary scoped integration fixtures.
- Feature report, tracker and specification index updates.

Use the exact existing repository component owners.

Avoid changing global shared component contracts. Obtain approval before necessary shared or backend scope expansion.

Do not import Prisma, server-only cryptography or database logic into browser code.

## Functional Definition of Done

D1 — Isolated persistence activation works; ordinary development remains temporary and sends no diagram requests.

D2 — API client validates origins, authentication, deadlines, cancellation and exact response/error contracts.

D3 — Serialization and hydration preserve stable graph identities, coordinates and connection integrity.

D4 — Empty and stored diagrams load correctly without unintended writes; failures do not create editable empty diagrams.

D5 — Genuine Owner and Editor can manually save, refresh and reopen a persisted diagram.

D6 — Dirty tracking distinguishes logical mutations from transient rendering changes.

D7 — Duplicate clicks are suppressed; later edits during an in-flight save remain dirty.

D8 — Unknown-outcome retry reuses the exact immutable operation and increments revision no more than once.

D9 — Real concurrent editing conflict preserves the draft; explicit reload succeeds only after confirmation and successful GET.

D10 — Late requests, errors and token responses cannot affect another project, account, session or request generation.

D11 — Genuine Owner, Editor, Viewer and Outsider role tests pass, including downgrade and revocation.

D12 — Navigation and discard confirmation work; supported unload behavior verified.

D13 — Existing project CRUD, sharing, canvas gestures, connection integrity, panels and responsive interactions pass relevant regression tests.

D14 — Lint, typecheck, tests, production build and diff checks pass. Relevant backend regression evidence recorded.

D15 — Implementation report, tracker and index contain exact verification evidence, tested revision and remaining limitations.

## Visual Definition of Done

V1 — Implement against the exact approved UI-04 V02 and UI-07 V02 visual package.

V2 — Capture actual isolated application at 1440x900, 768x1024 and 390x844.

V3 — Verify normal, editing, saving, saved, loading, failure, conflict, Viewer and confirmation states.

V4 — Verify three-second success dismissal, no layout shift, accessible Save control, focus management, no horizontal overflow and no obstruction of canvas controls.

V5 — Compare actual screenshots against the approved individual PNGs and record deviations.

V6 — Obtain developer visual acceptance separately from functional acceptance.

## Out of scope

Autosave scheduling, automatic retries, automatic merging, persistent offline storage, crash recovery, version history, project deletion lifecycle, WebSockets, Liveblocks, Redis diagram caching, new dependencies, Angular, cloud deployment and ordinary persistence activation.

Feature 13.05 begins only after 13.04 acceptance.

## Reporting

Follow the existing implementation report template.

Report COMPLETE, PARTIAL, BLOCKED or FAILED accurately.

Report Functional DoD and Visual DoD separately.

Include actual test counts, commands, screenshot references, deviations, security limitations and exact tested revision.

No merge without separate developer acceptance and merge authorization.

## Amendment A1 — Navbar revision (developer direction, 2026-12-03)

This amendment is distinct from the originally approved text above, which is preserved. Where they differ, A1 applies.

- Visual contracts: UI-04 V03 and UI-07 V03 (`docs/context/ui-design/contracts/UI-04-V03.md`, `UI-07-V03.md`) supersede the V02 navbar. V02 references are retained.
- R11 "primary cyan styling" and "dimmed cyan disabled styling" are replaced: Save is a neutral outlined button in every state, with muted disabled styling. AI remains the primary cyan action.
- Desktop and tablet show icon and label. Below 768px Save, Share and AI are icon-only with accessible names; the project title truncates with an ellipsis.
- Save stays disabled for an invalid or oversized graph (R6), including in the validation-error state.
- The revision applies to the persistence-enabled workspace only; the ordinary-development navbar is unchanged.
- **Outstanding ordinary-activation gate:** Browser Back/Forward inside the application discards an unsaved draft without confirmation. R10 allows this documented limitation for isolated verification; it must be resolved or explicitly accepted before ordinary persistence activation (13.06 or later).
- Below 768px, while the project drawer is open, persistent cards and the load-error card are placed at the bottom above the drawer so their recovery actions remain usable (UI-07 V03).
- Functional requirements and the Definition of Done are otherwise unchanged. No autosave.
