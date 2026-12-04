# Feature 13.07 — Integrated Acceptance and Local Activation

**Product:** Archloom
**Status:** APPROVED — developer approved Option A and R1–R13, D1–D21, V1–V6 in ChatGPT; authorized specification publication and 13.06 documentation reconciliation.
**Integration branch:** dev
**Verified baseline:** 1af95692f08a173f06724fa7e080bf46e7925aeb
**Feature branch:** feature/diagram-integrated-acceptance
**Pipeline:** STRICT
**Companion report:** docs/context/feature-specs/13-diagram-persistence/07-integrated-acceptance.report.md

## Objective

Complete Feature 13 by verifying the integrated diagram persistence system, resolving the outstanding browser navigation draft-loss defect and preparing safe ordinary local-development activation.

Preserve the accepted service boundaries, authorization model, persistence contracts, version history, deletion lifecycle and existing UI architecture.

## Dependencies

- 13.01 — Diagram Service Foundation: accepted.
- 13.02 — Authentication and Authorization: accepted.
- 13.03 — Diagram Persistence API: accepted.
- 13.04 — Frontend Integration and Manual Save: accepted.
- 13.05 — Autosave and Recovery: accepted.
- 13.06 — Version History and Deletion: accepted and merged through PR #41.

The exact approved specifications and their amendments remain authoritative except where this specification explicitly introduces an approved change.

## R1 — Evidence reconciliation

Create one consolidated acceptance matrix covering all applicable Feature 13 requirements.

Reuse valid existing evidence from 13.01–13.06. Identify the original tested revision, environment, verification method and continued applicability.

Do not repeat accepted tests solely to increase test counts.

Distinguish agent-reported evidence, independently inspected source, hosted CI and developer-confirmed acceptance.

Any affected or previously missing mandatory evidence must receive targeted verification.

## R2 — Browser Back/Forward draft protection

Resolve the outstanding draft-loss limitation identified in 13.04 Amendment A1 and retained in 13.05.

Protect same-document application history navigation when a workspace contains:

- Unsaved logical edits.
- Pending autosave.
- In-flight save.
- Unknown save outcome.
- Unresolved revision conflict.
- Unresolved checkpoint or restore operation.

When such navigation would abandon the workspace, present the existing approved Stay here / Leave and discard confirmation.

Stay here must preserve the current project, draft, confirmed revision, operation identity and appropriate recovery state.

Leave and discard must allow the intended navigation without creating an additional save or restoring discarded state later.

Clean workspaces must permit normal Back/Forward navigation without unnecessary confirmation.

Preserve native beforeunload protection for document-level departure, subject to browser limitations.

## R3 — Navigation integrity

Inspect the actual Next.js routing and browser history behavior before selecting the implementation mechanism.

Reuse the existing editor departure controller and committed lifecycle safeguards wherever possible.

The solution must not:

- Introduce duplicate or unbounded browser history entries.
- Create a Back/Forward navigation trap.
- Allow stale callbacks to modify a different workspace.
- Automatically save a discarded draft.
- Introduce persistent browser draft storage.
- Depend on undocumented router internals without explicit approval.

Verify repeated Back/Forward navigation, cancellation, confirmed departure, rapid navigation and A-to-B-to-A transitions.

Account switching, completed sign-out, confirmed access loss and role downgrade take precedence over retaining protected drafts.

An already-submitted operation may have committed. Navigation confirmation must not imply cancellation or rollback.

If the installed browser/router architecture cannot meet these requirements safely within approved scope, report the blocker rather than implement a fragile workaround.

## R4 — Integrated persistence lifecycle

Verify the complete user journey using genuine Clerk development identities and newly created synthetic projects:

1. Create a project.
2. Load its authorized empty diagram.
3. Add, move and connect components.
4. Manually save.
5. Make further edits and autosave.
6. Refresh and reopen the stored diagram.
7. Switch projects and return.
8. Create immutable checkpoints.
9. Preview historical content.
10. Restore an earlier version.
11. Restart the relevant application processes.
12. Verify the restored diagram remains correct.

Preserve the existing graph schema, component catalog, UUIDs, revision rules, 1,500 ms autosave debounce and immutable operation contracts.

Hydration, selection, viewport changes and preview must not cause unintended writes.

## R5 — Authorization and isolation

Verify the integrated application with Owner, Editor, Viewer and Outsider identities.

Owner and Editor can perform authorized diagram mutations.

Viewer can load diagrams and preview history but cannot mutate through the UI or direct API.

Outsider receives the existing generic access-denied contract without protected data disclosure.

Verify role downgrade, revocation, session rejection, account switching and stale asynchronous responses.

Project Service remains authoritative for access decisions.

Do not introduce permission caching, cross-service database access or client-side authorization trust.

## R6 — Concurrency and recovery

Preserve the accepted optimistic concurrency, operation receipt and explicit retry policies.

Verify concurrent editing with independent authorized sessions.

A stale expected revision must not overwrite the newer revision.

A failed or unknown operation must preserve the correct recovery state.

Exact retry must not create a duplicate logical mutation.

Preserve the strict 24-hour logical receipt window, maximum 1,000 receipts per diagram and existing lazy physical cleanup behavior.

Reuse accepted fault-injection and concurrency evidence where unaffected.

No automatic conflict merge, force overwrite, automatic mutation retry or offline queue.

## R7 — Integrated deletion lifecycle

Verify the complete Project Service to Diagram Service deletion path.

Owner project deletion and lifecycle outbox insertion must commit atomically.

The existing publisher delivers PROJECT_DELETED through Kafka.

The Diagram Service worker commits durable cleanup before acknowledging the event.

Cleanup removes the diagram, versions and save/restore receipts and records a permanent tombstone.

Verify immediate access denial after authoritative project deletion, eventual cleanup and no resurrection.

Preserve existing duplicate handling, quarantine, lease fencing, offset safety and retention-gap behavior.

Reuse accepted 13.06 outage, replay and concurrency evidence unless affected by integration or activation changes.

Existing historical orphan reconciliation remains dry-run only. Cleanup of retained synthetic records is excluded.

## R8 — Ordinary local activation readiness

Introduce or prepare an explicit, default-disabled ordinary local-development persistence profile.

Do not weaken or repurpose the isolated-test activation profile.

The proposed local profile must distinguish:

- Ordinary local-development databases and runtime roles.
- Isolated-test databases and roles.
- Local-development and isolated service-signing identities.
- Dedicated lifecycle topics and consumer groups.
- Browser-safe frontend configuration and private backend configuration.

Verify actual database and role identities using live connections, not only configured URLs or port numbers.

Cloud and production targets must not be accepted by the local activation profile.

Partial, mixed or invalid environment configurations must fail closed.

Do not mount persistence routes or expose usable persistence controls under an incomplete profile.

## R9 — Deletion safety during ordinary activation

Ordinary persistence must not become available unless the Project Service deletion-capture contract is enabled and compatible with the Diagram Service environment.

Define startup and readiness behavior for the Project Service, Diagram Service, lifecycle publisher and deletion worker.

Transient Kafka unavailability must not cause the loss of an authoritative deletion event.

A temporarily unavailable worker may delay cleanup, but deleted projects must remain inaccessible.

Do not make every project deletion wait synchronously for Kafka or physical diagram cleanup.

Document the operational behavior of stopping, disabling and restarting persistence.

Disabling frontend persistence must not silently disable required deletion capture for projects that may already contain stored diagrams.

## R10 — Migration and provisioning plan

Prepare the exact ordinary local-development migration and provisioning plan before any real environment changes.

Include:

- Existing migration histories and target identity.
- Required migration sequence and checksums.
- Private backup and verification procedure.
- Exact runtime privilege requirements.
- Dedicated lifecycle topic and group configuration.
- Signing identity separation.
- Launcher process and readiness requirements.
- Safe shutdown and recovery procedure.

No database reset, volume deletion, password change, broad grants or automatic destructive rollback.

Normal-development migration execution, privilege changes and existing-data modification require separate explicit developer authorization.

Do not apply migrations to cloud or production databases.

## R11 — UI and regression requirements

Reuse the existing approved UI-04 V03 and UI-07 V03 contracts, inherited V02 discard confirmations, UI-09 access-denial contract and accepted 13.06 History implementation.

No new design system, shared UI variants or visual redesign.

Reuse the existing discard dialog for browser history navigation.

Verify desktop 1440×900, tablet 768×1024 and mobile 390×844.

Preserve focus management, accessible controls, canvas interaction, mobile drawer behavior, error recovery and History controls.

No claim of pixel-exact compliance with a new mock that does not exist.

Verify relevant existing project CRUD, sharing, temporary mode and graph interaction regressions.

## R12 — Operational safety and observability

Preserve existing service health, bounded requests, safe error handling and structured logging.

Verify relevant service restarts, lifecycle recovery and isolated database/Kafka failure behavior.

Logs and reports must not expose tokens, credentials, raw private snapshots or personal information.

Document operator-visible indicators for unavailable dependencies, pending deletion events, quarantined events and blocked consumer progress.

No new monitoring platform or AWS infrastructure.

## R13 — Engineering workflow

Use the approved STRICT adaptive pipeline.

Before implementation:

- Read AGENTS.md and required repository context.
- Verify the exact approved specification revision.
- Inspect the branch and local working tree.
- Discover actual Nx projects and targets.
- Run task-policy analysis against the precise scope.
- Record protected paths and the approved publication boundary.

Account for the preapproved specification commit correctly in the scope check. Do not modify the controller or reset its state to bypass OUT_OF_SCOPE_DIFF.

Use one implementation PR targeting dev.

Mandatory focused and affected checks, real isolated integration verification, browser evidence, secret scanning and hosted Archloom CI.

Require exact-revision native Codex review, maximum three confirmed correction rounds and fresh evidence for revised heads.

Use the existing subscription workflow without paid API fallback.

Developer acceptance and human merge remain mandatory.

## Functional Definition of Done

| ID | Acceptance requirement |
|---|---|
| D1 | Accepted 13.01–13.06 evidence reconciled against the integrated baseline. |
| D2 | Dirty Back/Forward navigation is protected. |
| D3 | Stay here preserves draft and operation state. |
| D4 | Confirmed departure discards safely without unintended mutations. |
| D5 | Clean, rapid and repeated history navigation works without trapping the user. |
| D6 | Full manual Save and autosave lifecycle verified. |
| D7 | Refresh, project switching and service restart preserve stored content. |
| D8 | Owner, Editor, Viewer and Outsider authorization verified. |
| D9 | Downgrade, revocation and account switching remain safe. |
| D10 | Optimistic concurrency and unknown-outcome recovery verified. |
| D11 | Checkpoint creation, preview and restore work in the integrated lifecycle. |
| D12 | Project deletion results in durable event and eventual physical cleanup. |
| D13 | Duplicate events, failure recovery and permanent no-resurrection protection retain valid evidence. |
| D14 | Ordinary local activation profile is explicit, default-disabled and environment-bound. |
| D15 | Invalid or incomplete activation configurations fail closed. |
| D16 | Deletion capture remains safe throughout persistence activation and deactivation. |
| D17 | Exact local migration, grants, topics and recovery plan documented. |
| D18 | Relevant existing project, sharing and canvas regressions pass. |
| D19 | Required browser, focused tests, builds, lint, typecheck and secret checks pass. |
| D20 | Hosted CI and native Codex review succeed at the exact final revision. |
| D21 | Companion report, tracker and index accurately record acceptance and outstanding activation gates. |

## Visual Definition of Done

V1 — Existing approved visual contracts and references reused.

V2 — Actual application verified at desktop, tablet and mobile reference sizes.

V3 — Back/Forward discard confirmation, Stay and Leave interactions verified.

V4 — Focus restoration, keyboard accessibility, responsive layout and recovery controls verified.

V5 — Existing Save, autosave, conflict, read-only and History interfaces retain accepted behavior.

V6 — Developer functional and visual acceptance obtained.

## Out of scope

- Feature 13A caching.
- Feature 14 real-time collaboration.
- Feature 15 AI Copilot.
- AWS or cloud deployment.
- Angular changes.
- New dependencies without approval.
- Persistent offline drafts or crash-recovery storage.
- Historical orphan cleanup.
- Unrelated notification publisher corrections.
- Pipeline infrastructure redesign.
- Merge into main.

## Acceptance and activation boundary

Integrated isolated acceptance, code readiness for ordinary local activation and actual activation are distinct milestones.

The implementation may prepare and verify activation support within the approved test environment.

Actual ordinary local-development migrations, runtime grants, topic provisioning and launcher activation require an explicitly authorized operational step after all applicable safety gates pass.

Do not declare ordinary persistence active before runtime evidence establishes that it is active and safe.

Do not start Feature 13A automatically.

## Required deliverables

- 07-integrated-acceptance.spec.md
- 07-integrated-acceptance.report.md
- Consolidated acceptance matrix.
- Sanitized integrated runtime and browser evidence.
- Ordinary local activation and recovery runbook.
- Updated progress tracker and specification index.
- One reviewed implementation PR to dev.
