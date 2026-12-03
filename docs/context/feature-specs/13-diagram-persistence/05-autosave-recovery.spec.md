# Feature 13.05 — Autosave & Recovery

**Product:** Archloom
**Status:** APPROVED — developer approved R1–R12, D1–D15, V1–V6 and timing/recovery decisions in ChatGPT on 2026-12-03; subsequently explicitly approved reuse of UI-04 V03, UI-07 V03 and V02 autosave feedback, skipping V04, and authorized specification publication.
**Integration branch:** dev
**Verified baseline:** 25f1fad7277b4a25eac8411d59e92730715d3fb6
**Feature branch:** feature/diagram-autosave-recovery
**Specification path:** docs/context/feature-specs/13-diagram-persistence/05-autosave-recovery.spec.md
**Companion report:** docs/context/feature-specs/13-diagram-persistence/05-autosave-recovery.report.md

## Objective

Extend the accepted manual diagram persistence lifecycle with debounced autosave, safe scheduling, immutable operation recovery and accurate save feedback.

Retain manual Save, existing backend contracts, optimistic concurrency, access enforcement and isolated activation.

## Dependencies

- Accepted Feature 13.01–13.04; implementation PR #22 merged and acceptance documentation PR #23 merged.
- Feature 13.03 API specification and C1 receipt-retention clarification.
- Feature 13.04 specification, Amendment A1 and accepted G1–G3 corrections.
- Approved UI-04 V02/V03 and UI-07 V02/V03, with V03 precedence as described below.
- Accepted synthetic AI Development Pipeline (PR #35), used through the developer-driven manual workflow only.

## R1 — Activation

Autosave operates only in the existing verified isolated persistence environment.

Ordinary development retains temporary diagrams, no persistence controls and no Diagram Service requests.

Do not weaken frontend or backend activation gates.

## R2 — Debounced scheduling

Use a trailing-edge debounce of 1,500 milliseconds.

Schedule only after an authorized, successfully loaded, valid logical graph becomes dirty.

Reset the debounce on each qualifying logical edit.

Do not schedule because of hydration, selection, measurement, viewport changes, panel changes or other rendering-only updates.

Suspend scheduling during active node dragging. Evaluate the final logical graph when dragging ends.

Cancel scheduling when the graph returns to its confirmed baseline.

Continuous editing may postpone autosave until a quiet interval occurs. Do not introduce a periodic forced-save timer in this unit.

## R3 — Shared save admission

Manual and automatic saves must use the same synchronous admission boundary and immutable operation lifecycle.

Manual Save bypasses a pending debounce and cancels its scheduled callback.

At admission, verify the originating workspace identity, Clerk session, project, role, access lifecycle, generation, current graph validity, dirty state and absence of an unresolved operation.

Permit at most one in-flight PUT per active workspace lifecycle.

Capture the latest eligible complete snapshot, current confirmed revision, schemaVersion 1 and a new operation UUID only when a new save is admitted.

Do not save an intermediate drag snapshot.

Do not create a second persistence controller or API client.

## R4 — Edits during a save

Allow continued authorized editing while an operation is in flight.

Do not mutate its submitted snapshot or operation identity.

On confirmation, advance the baseline to the submitted snapshot and the revision to the confirmed receipt revision.

If later logical changes remain, schedule the latest draft for a subsequent autosave after the current operation settles and a fresh 1,500-millisecond debounce interval.

Do not enqueue every intermediate snapshot.

If the draft equals the newly confirmed baseline, do not schedule another save.

A queued draft is not a submitted operation and has no operation UUID until admitted.

## R5 — Scope-bound asynchronous work

Bind scheduled callbacks, manual actions, retry actions, confirmation callbacks and feedback timers to their originating identity, project, role and non-reusable generation.

Revalidate eligibility at execution time.

A stale callback from Project A must never initiate a save in Project B, including A-to-B-to-A navigation.

Invalidate scheduled work on scope replacement, confirmed access loss, account or session change, sign-out, unmount and successful diagram replacement.

Cancel pending scheduling during access revalidation, loading, explicit reconciliation and active dragging.

Resume with a fresh debounce only when the same valid dirty workspace is authorized again.

Protect against stale callbacks even if timer cancellation fails.

Preserve the accepted bounded in-flight authorization policy.

## R6 — Unknown outcomes and retries

Preserve the accepted exact API error and receipt validation.

Network failures, timeouts and ambiguous responses retain the original immutable request.

Stop scheduling new operations while its outcome remains unknown.

Keep the latest editable draft in memory while access remains authorized.

Expose the existing Retry save action.

Retry only through explicit user action, using the identical original operation ID, expected revision, schema version and snapshot with a fresh authorized request.

Preserve the original operation's creation time and save origin.

After a confirmed retry, schedule remaining eligible changes normally.

Respect the strict 24-hour receipt window and possible earlier eviction.

Expired or unrecognizable receipts require explicit reconciliation.

Do not implement automatic retry loops, exponential retry scheduling, offline queues or persistent draft storage.

## R7 — Conflicts and definitive rejection

Preserve the existing conflict and unconfirmed-operation recovery lifecycle.

A revision conflict blocks new operations and retains the draft.

Reload latest requires the approved confirmation and a successful replacement GET.

Failed reload retains the draft and blocked state.

Never force overwrite, silently merge, reset the revision or retry against a newly discovered revision automatically.

A definitive validation or size rejection must not repeatedly autosave the same rejected content.

A subsequent meaningful valid edit may re-enable automatic scheduling.

Manual retry of a definitively rejected but locally valid draft remains explicit.

Invalid or oversized local graphs are retained but never submitted.

## R8 — Access lifecycle

Preserve G1–G3 and the accepted Project Service authorization authority.

Only Owner and Editor may initiate saves.

Viewer remains read-only and cannot schedule autosave or retry.

During same-role revalidation, preserve the draft and permitted read-only display but block new mutations and scheduling.

Failed access verification hides protected content.

Confirmed downgrade or denial clears obsolete mutable drafts and operations and cancels scheduled work.

Conclusive PROJECT_NOT_FOUND immediately uses the generic access-denied experience.

Preserve current-scope session rejection and fresh token acquisition.

Do not automatically retry a refused save merely because access revalidation completes.

## R9 — Navigation and draft protection

Retain the accepted application-controlled navigation and unload safeguards.

Dirty debounce-pending state, active dragging, in-flight operations and unresolved outcomes remain unsafe to discard.

Pause new automatic saves while a discard or destructive navigation confirmation is active.

Cancelling the dialog retains the draft and resumes eligible scheduling with a fresh debounce.

Confirming departure invalidates scheduled saves for the departing scope.

Do not silently flush a save during departure, page unload or project deletion.

Preserve the warning that departure does not guarantee cancellation of an already submitted operation.

Resolve stale dialog and delayed navigation callbacks within the originating scope.

Browser Back/Forward draft loss remains an explicit ordinary-activation gate unless separately resolved and verified.

Do not introduce persistent browser recovery storage.

## R10 — Save feedback

Preserve the accepted V03 neutral outlined Save control.

Display muted Saving… for an active save, whether manually or automatically initiated.

After a confirmed manual operation with no newer unsaved changes, display Saved.

After a confirmed automatic operation with no newer unsaved changes, display Saved automatically.

An explicit Retry save retains the original operation origin for feedback.

Dismiss success feedback after three seconds without layout shift.

Cancel obsolete feedback timers on newer edits and scope changes.

Never display success for an uncertain operation or while newer logical edits remain dirty.

Reuse existing persistent error cards, accessible names, responsive layout, dialogs and UI-09 denial.

No new toolbar, autosave setting, permanent Unsaved changes label or global component variant.

## R11 — Architecture and implementation scope

Primary owners:

- apps/next-app/src/app/editor/use-diagram.ts
- apps/next-app/src/app/editor/editor.tsx
- apps/next-app/src/app/editor/diagram-persistence.css

Minimal changes to existing canvas or mapper integration are allowed only where required for the approved autosave lifecycle.

Add focused deterministic scheduler and lifecycle tests using existing frontend testing infrastructure.

Preserve existing API client and backend behavior. No new endpoint, database migration, privilege change or dependency.

Use existing React hooks and TypeScript conventions.

## R12 — Verification and publication

Use the approved isolated browser, genuine Clerk development identities, isolated Project and Diagram databases, synthetic fixtures and mock email mode.

Verify database and runtime role identities before writes.

Use deterministic fake-timer tests for debounce and race conditions, and real browser/network/database evidence for persistence and recovery.

Preserve existing worktrees and unrelated local changes.

Use fail-closed secret scanning and publish sanitized evidence only.

After specification and visual approval, Claude Code implements and verifies the complete approved milestone in a developer-driven session.

Resolve minor in-scope defects independently within the approved correction limit.

Publish one feature PR only under explicit scoped publication authorization.

Require current-revision hosted CI, manually initiated native Codex review, confirmed finding resolution and one consolidated ChatGPT review.

Maximum three correction rounds. Material scope changes, failed safety gates or exhausted correction allowance require developer action.

No paid API fallback, automatic agent execution or automatic merge.

## Approved visual contract — reuse, no V04

The developer explicitly approved reuse of the existing visual contracts with V02 autosaved feedback, and skipping the additional V04 design cycle. No new mock artwork is approved or required. The generated concept illustrations are not implementation references. Existing visual assets and contracts remain unchanged.

All paths below are relative to docs/context/ui-design/ and pinned to baseline 25f1fad7277b4a25eac8411d59e92730715d3fb6.

Contracts:
- contracts/UI-04-V03.md — authoritative navbar/workspace styling.
- contracts/UI-07-V03.md — authoritative lifecycle and mobile recovery card positioning.
- contracts/UI-04-V02.md and contracts/UI-07-V02.md — inherited layout/feedback, except where V03/A1 supersede them.
- contracts/UI-09.md — existing generic denial.

Workspace reference PNGs:
- mocks/UI-04-V03-desktop.png (1440x900).
- mocks/UI-04-V03-tablet.png (768x1024).
- mocks/UI-04-V03-mobile.png (390x844).

Lifecycle reference PNGs:
- mocks/UI-07-V03-idle.png and mocks/UI-07-V03-editing.png (idle and debounce-pending).
- mocks/UI-07-V03-saving.png and mocks/UI-07-V03-saved.png.
- mocks/UI-07-V02-autosaved.png (automatic success wording and placement only; old cyan Save styling is superseded).
- mocks/UI-07-V03-unknown.png, mocks/UI-07-V03-conflict.png, mocks/UI-07-V03-validation-error.png.
- mocks/UI-07-V03-loading.png and mocks/UI-07-V03-load-error.png.
- mocks/UI-07-V02-viewer.png and mocks/UI-07-V02-discard-navigation-desktop.png, mocks/UI-07-V02-discard-navigation-mobile.png, mocks/UI-07-V02-discard-reload-desktop.png, mocks/UI-07-V02-discard-reload-mobile.png (inherit V03 navbar where applicable).

Preserve the existing UIC/SIC controls, typography, colors, spacing, icons and graph layout. Save is neutral outlined, muted when disabled, and AI remains cyan. Desktop/tablet keep icon and label; below 768px Save, Share and AI are icon-only with accessible names. Title remains visible with truncation. Feedback is immediately left of Save on desktop/tablet and below navbar on mobile. Preserve non-interactive feedback, three-second dismissal, no layout shift, no overlap, role-specific controls and V03 recovery-card placement with mobile drawer open. A valid dirty debounce-pending draft uses the existing editing appearance; no countdown or permanent unsaved label. Runtime captures at all three viewports verify the combined references; do not claim a new composite mock or pixel-exact reference exists.

## Functional Definition of Done

D1 — Ordinary development remains temporary; isolated persistence alone enables autosave.

D2 — Qualifying edits debounce correctly; hydration and transient interaction changes never write.

D3 — Active dragging, invalid graphs and return-to-baseline behavior correctly suppress writes.

D4 — Manual Save and autosave share one admission boundary; simultaneous triggers cannot create duplicate requests.

D5 — Genuine Owner and Editor autosave successfully; refresh and reopen reproduce the stored graph.

D6 — Edits during a delayed save remain dirty; the next autosave uses the confirmed revision and latest complete snapshot.

D7 — Timeout and ambiguous response preserve the exact operation; explicit retry replays without an extra revision increment.

D8 — Unknown outcomes, conflicts and rejected content do not create automatic retry loops.

D9 — Real concurrent-editor conflict preserves the draft; failed and successful confirmed reloads behave correctly.

D10 — Project switching, A-to-B-to-A, account switching, stale timers and feedback callbacks cannot cross scopes.

D11 — Viewer, outsider, downgrade, revocation and same-role revalidation preserve all authorization guarantees.

D12 — Pending debounce, in-flight and unresolved states receive appropriate navigation protection; confirmation and cancellation behave safely.

D13 — Manual save, loading, serialization, project management, sharing and existing canvas regressions pass.

D14 — Focused local tests, typecheck, lint, production builds, diff check and applicable hosted CI pass.

D15 — Companion report, tracker, specification index and visual evidence identify the exact implementation revision, commands, results, deviations and outstanding gates.

## Visual Definition of Done

V1 — Preserve UI-04 V03 and UI-07 V03, with the existing V02 autosaved feedback reference.

V2 — Verify actual desktop 1440×900, tablet 768×1024 and mobile 390×844.

V3 — Capture clean, debounce-pending, saving, manually saved, automatically saved, unknown, conflict, invalid and read-only states.

V4 — Verify three-second success dismissal, stable layout, accessible status announcements, focus, no overflow and reachable recovery controls.

V5 — Compare against the approved exact reference PNGs and document deviations, including preserved V03 navbar styling.

V6 — Obtain developer visual acceptance independently of automated functional tests.

## Out of scope

Persistent offline drafts, crash recovery, background sync, automatic retry, automatic conflict merging, version history, deletion lifecycle, WebSockets, Liveblocks, Redis diagram caching, Angular changes, cloud deployment, ordinary persistence activation and new pipeline infrastructure.

## Consolidated workflow and reporting

Read AGENTS.md and required context; follow the approved report template and local safety rules. Discover actual Nx targets. Verify existing prerequisite runtime behavior before dependent edits; preserve 13.04 activation gates and documented limitations. Use existing API contract (GET/PUT /api/projects/:projectId/diagram; 15-second deadline; exact immutable operation and receipt; existing graph limits, revision and C1 rules). Use the existing isolated browser procedure and approved fallback if needed. Record exact commands and evidence, not just pass assertions. Update report, tracker and specification index with actual results, not premature acceptance. No separate visual approval cycle before implementation: use the approved references; final visual acceptance remains mandatory.

Before AI execution, verify Claude Max session and native Codex subscription allowance and billing settings through the developer's existing accounts; no additional paid API usage or API fallback. Do not print secrets. No hosted AI execution, live controller/lease activation, automatic agent handoff or new notification service. Existing hosted CI is automated; native Codex review is manually initiated. The controller and Docker infrastructure remain synthetic. Apply a maximum of three confirmed in-scope correction rounds, with fresh CI and review evidence for revised heads. Stop on material scope/security changes or exhausted allowance. Publication requires explicit scoped commit/push authorization; merge requires separate final developer authorization. The developer manually initiates handoffs. Preserve unrelated local files and other worktrees.

Use one feature PR; subscribe through GitHub where available. Publish structured statuses: IMPLEMENTATION COMPLETE — INDEPENDENT REVIEW PENDING; CORRECTION REQUIRED; BLOCKED — DEVELOPER ACTION REQUIRED; READY FOR ACCEPTANCE; MERGED. Include exact revision, applicable CI, browser evidence, limitations and developer action. Verify notification delivery with developer; comment visibility does not prove receipt. Do not claim independent execution from agent-reported results, or PASS for unrun checks. V6 stays pending until actual developer acceptance.

## Acceptance boundary

This is the approved specification, not evidence of implementation or acceptance. Publication of this specification is authorized. Implementation and scoped implementation publication require developer-driven authorization under the consolidated workflow; do not infer merge authorization. Ordinary persistence stays disabled until deletion lifecycle acceptance and resolution or explicit acceptance of the Browser Back/Forward draft-loss gate. Do not begin Feature 13.06 or 13.07.
