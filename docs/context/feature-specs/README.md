# Feature specification index

All prior feature IDs, requirements, decisions and verification records remain in their documents. Use the current progress tracker and exact developer-approved revision for implementation. Historical/superseded specs are retained for traceability, not authorization.

## Execution sequence

Use `NN-descriptive-name.spec.md` (and matching `NN-descriptive-name.report.md` for new reports). Preserve existing feature and unit numbers; use lowercase suffixes for inserted units (e.g. `02a`). Read the family overview first, then its numbered units; dependencies and developer approval govern execution, not filenames alone. Unit 07 Resend is historical, not an extra execution step; SMTP is the active replacement. Every feature family directory must use its feature-number prefix and descriptive lowercase name (e.g. `12a-email-notifications`, `12b-distributed-rate-limiting`, `13-diagram-persistence`). Use the original feature and unit IDs; do not renumber approved units.

| Previous path (relative to feature-specs) | Current document |
|---|---|
| `01-design-system.md` | [01-design-system.spec.md](01-design-system.spec.md) |
| `02-editor-layout.md` | [02-editor-layout.spec.md](02-editor-layout.spec.md) |
| `03-feature-02-clerk-authentication.md` | [03-clerk-authentication.spec.md](03-clerk-authentication.spec.md) |
| `04-local-project-management.md` | [04-local-project-management.spec.md](04-local-project-management.spec.md) |
| `05-postgresql-prisma-setup.md` | [05-postgresql-prisma-setup.spec.md](05-postgresql-prisma-setup.spec.md) |
| `06-secure-express-project-apis.md` | [06-secure-project-apis.spec.md](06-secure-project-apis.spec.md) |
| `07-frontend-api-integration.md` | [07-frontend-api-integration.spec.md](07-frontend-api-integration.spec.md) |
| `07A-prisma-postgres-cloud.md` | [07a-cloud-postgresql-integration.spec.md](07a-cloud-postgresql-integration.spec.md) |
| `08-project-workspace-canvas.md` | [08-project-workspace-canvas.spec.md](08-project-workspace-canvas.spec.md) |
| `09-architecture-component-library.md` | [09-architecture-component-library.spec.md](09-architecture-component-library.spec.md) |
| `10-drag-and-drop-nodes.md` | [10-drag-and-drop-nodes.spec.md](10-drag-and-drop-nodes.spec.md) |
| `11-node-connections.md` | [11-node-connections.spec.md](11-node-connections.spec.md) |
| `12-project-access-sharing.md` | [12-project-access-sharing.spec.md](12-project-access-sharing.spec.md) |
| `12a/01-kafka-infrastructure.md` | [12a-email-notifications/01-kafka-infrastructure.spec.md](12a-email-notifications/01-kafka-infrastructure.spec.md) |
| `12a/02-notification-service.md` | [12a-email-notifications/02-notification-service-foundation.spec.md](12a-email-notifications/02-notification-service-foundation.spec.md) |
| `12a/03-transactional-outbox.md` | [12a-email-notifications/03-transactional-outbox.spec.md](12a-email-notifications/03-transactional-outbox.spec.md) |
| `12a/04-notification-consumer.md` | [12a-email-notifications/04-notification-consumer.spec.md](12a-email-notifications/04-notification-consumer.spec.md) |
| `12a/05-service-authentication.md` | [12a-email-notifications/05-service-authentication.spec.md](12a-email-notifications/05-service-authentication.spec.md) |
| `12a/06-email-delivery.md` | [12a-email-notifications/06-email-delivery-reliability.spec.md](12a-email-notifications/06-email-delivery-reliability.spec.md) |
| `12a/07-resend-integration.md` | [12a-email-notifications/07-resend-integration.spec.md](12a-email-notifications/07-resend-integration.spec.md) |
| `12a/07-smtp-delivery.md` | [12a-email-notifications/07-smtp-email-delivery.spec.md](12a-email-notifications/07-smtp-email-delivery.spec.md) |
| `12a/08-acceptance.md` | [12a-email-notifications/08-notification-service-acceptance.spec.md](12a-email-notifications/08-notification-service-acceptance.spec.md) |
| `12a/overview.md` | [12a-email-notifications/overview.md](12a-email-notifications/overview.md) |
| `12b/01-redis-infrastructure.md` | [12b-distributed-rate-limiting/01-redis-infrastructure.spec.md](12b-distributed-rate-limiting/01-redis-infrastructure.spec.md) |
| `12b/02-redis-client.md` | [12b-distributed-rate-limiting/02-redis-client.spec.md](12b-distributed-rate-limiting/02-redis-client.spec.md) |
| `12b/02a-automated-browser-auth.md` | [12b-distributed-rate-limiting/02a-automated-browser-authentication.spec.md](12b-distributed-rate-limiting/02a-automated-browser-authentication.spec.md) |
| `12b/03-sliding-window-limiter.md` | [12b-distributed-rate-limiting/03-redis-sliding-window-limiter.spec.md](12b-distributed-rate-limiting/03-redis-sliding-window-limiter.spec.md) |
| `12b/04-project-service-integration.md` | [12b-distributed-rate-limiting/04-project-service-rate-limiter-integration.spec.md](12b-distributed-rate-limiting/04-project-service-rate-limiter-integration.spec.md) |
| `12b/05-distributed-verification.md` | [12b-distributed-rate-limiting/05-distributed-rate-limiter-verification.spec.md](12b-distributed-rate-limiting/05-distributed-rate-limiter-verification.spec.md) |
| `12b/06-acceptance.md` | [12b-distributed-rate-limiting/06-distributed-rate-limiter-acceptance.spec.md](12b-distributed-rate-limiting/06-distributed-rate-limiter-acceptance.spec.md) |
| `12b/overview.md` | [12b-distributed-rate-limiting/overview.md](12b-distributed-rate-limiting/overview.md) |

The Resend integration specification is historical and superseded by the SMTP delivery specification. Keep both. The two overview documents retain their original contents and feature IDs.

## Feature 03A — Passwordless authentication V2 (SPEC APPROVED)

| Unit | Specification | State (see tracker) |
|---|---|---|
| Overview | [overview.md](03a-passwordless-authentication/overview.md) | APPROVED 2026-12-17 (revision 4) |
| 03A.01 | [01-authentication-architecture.spec.md](03a-passwordless-authentication/01-authentication-architecture.spec.md) (flags, dependencies for approval, password transition) | APPROVED |
| 03A.02 | [02-web-mobile-login-ui.spec.md](03a-passwordless-authentication/02-web-mobile-login-ui.spec.md) (UI-22 V01, reconciled with UI-21) | APPROVED |
| 03A.03 | [03-otp-and-social-signin.spec.md](03a-passwordless-authentication/03-otp-and-social-signin.spec.md) | APPROVED |
| 03A.04 | [04-security-and-acceptance.spec.md](03a-passwordless-authentication/04-security-and-acceptance.spec.md) (web, iOS, Android matrices A1–A40) | APPROVED |

## Feature 13 — Diagram persistence

| Unit | Specification | Report | State (see tracker) |
|---|---|---|---|
| Overview | [overview.md](13-diagram-persistence/overview.md) | — | Approved |
| 13.01 | [01-diagram-service-foundation.spec.md](13-diagram-persistence/01-diagram-service-foundation.spec.md) | [report](13-diagram-persistence/01-diagram-service-foundation.report.md) | Accepted (local) |
| 13.02 | [02-authentication-authorization.spec.md](13-diagram-persistence/02-authentication-authorization.spec.md) | [report](13-diagram-persistence/02-authentication-authorization.report.md) | Accepted (local) |
| 13.03 | [03-diagram-persistence-api.spec.md](13-diagram-persistence/03-diagram-persistence-api.spec.md) | [report](13-diagram-persistence/03-diagram-persistence-api.report.md) | Accepted (local) |
| 13.04 | [04-frontend-manual-save.spec.md](13-diagram-persistence/04-frontend-manual-save.spec.md) | [report](13-diagram-persistence/04-frontend-manual-save.report.md) | Accepted (local functional and visual) |
| 13.05 | [05-autosave-recovery.spec.md](13-diagram-persistence/05-autosave-recovery.spec.md) | [report](13-diagram-persistence/05-autosave-recovery.report.md) | Accepted (local functional and visual) |
| 13.06 | [06-version-history-deletion.spec.md](13-diagram-persistence/06-version-history-deletion.spec.md) | [report](13-diagram-persistence/06-version-history-deletion.report.md) | Accepted (local functional and visual); PR #41 merged |
| 13.07 | [07-integrated-acceptance.spec.md](13-diagram-persistence/07-integrated-acceptance.spec.md) | [report](13-diagram-persistence/07-integrated-acceptance.report.md) | Accepted (local functional and visual); PR #43 merged; ordinary local activation accepted 2026-12-05 |
| 13.07a | [07a-authorization-client-deadline-reliability.spec.md](13-diagram-persistence/07a-authorization-client-deadline-reliability.spec.md) | [report](13-diagram-persistence/07a-authorization-client-deadline-reliability.report.md) | Merged: PR #57 into `dev` as `2c4cd1a` (2026-12-09), hosted CI PASS, STRICT review PASS WITH NITS; required before final 13A.02 acceptance |
| 13.07b | [07b-reconciliation-client-deadline-reliability.spec.md](13-diagram-persistence/07b-reconciliation-client-deadline-reliability.spec.md) | [report](13-diagram-persistence/07b-reconciliation-client-deadline-reliability.report.md) | Implemented and verified locally on `fix/reconciliation-client-deadline`, rebased onto `dev` `2c4cd1a` (13.07a merged); STRICT review PASS WITH NITS (2026-12-09); publication, hosted CI and acceptance pending |

## Feature 13A — Redis caching

| Unit | Specification | Report | State (see tracker) |
|---|---|---|---|
| Overview | [overview.md](13a-redis-caching/overview.md) | — | Approved |
| 13A.01 | [01-cache-infrastructure.spec.md](13a-redis-caching/01-cache-infrastructure.spec.md) | [report](13a-redis-caching/01-cache-infrastructure.report.md) | Accepted (scoped local operational); PR #47 and forward-fix PR #48 merged; D13 under accepted combined-review recovery; application caching disabled |
| 13A.02 | [02-cache-client.spec.md](13a-redis-caching/02-cache-client.spec.md); [Transport recovery amendment A1](13a-redis-caching/02a-cache-transport-recovery.amendment.md) | — | Approved specifications; implementation PR #52 blocked pending separately authorized correction; not accepted |

Units 13A.03–13A.06 are listed in the overview; their specifications are not yet written.

## Historical reference note

The original 12A candidate formerly reported at `docs/context/12a-project-sharing-email-notifications.md` is not present in the current tree. This path is historical only; the approved 12A overview and unit specifications in `12a-email-notifications/` govern implementation. Do not recreate the missing candidate or infer its contents. The architecture guide has moved to [docs/learning/architecture-guide/Archloom_Architecture_Guide.md](../../learning/architecture-guide/Archloom_Architecture_Guide.md).

## UI V2

[V2.02.01 design system and workspace](v2.02-foundational-ui/01-design-system-workspace.spec.md) and its [report](v2.02-foundational-ui/01-design-system-workspace.report.md).

### Feature V3.01 — Experience Design V3: Living Interface (DRAFT; D-1 approved, review corrections r26)

| Unit | Specification | State (see tracker) |
|---|---|---|
| Overview | [overview.md](v3.01-living-interface/overview.md) (decisions D-1 to D-8, roadmap LI-0 to LI-10) | DRAFT; D-1 APPROVED; D-2, D-3, D-5, D-6, D-7 approved in principle 2026-12-18 |
| V3.01.01 | [01-design-direction.spec.md](v3.01-living-interface/01-design-direction.spec.md) (audit F-01 to F-10, direction A approved, the event-driven AI states) | DRAFT |
| V3.01.02 | [02-motion-design-system.spec.md](v3.01-living-interface/02-motion-design-system.spec.md) (motion tokens; LI-1 scope and consumer audit §8; visual values in UI-23 r25; history Appendix A) | DRAFT; not applied |
| V3.01.03 | [03-haptic-feedback.spec.md](v3.01-living-interface/03-haptic-feedback.spec.md) (closed event map r26; `expo-haptics` deferred to LI-3, not installed) | DRAFT |
| V3.01.04 | [04-personalized-experience.spec.md](v3.01-living-interface/04-personalized-experience.spec.md) | DRAFT |
| V3.01.05 | [05-rendering-performance.spec.md](v3.01-living-interface/05-rendering-performance.spec.md) (budgets, pausing and reading pause, asset archive §6, Option A applied) | DRAFT |
| V3.01.06 | [06-accessibility-and-acceptance.spec.md](v3.01-living-interface/06-accessibility-and-acceptance.spec.md) (matrix L1 to L53; prototype checks L49 to L53 run) | DRAFT |

### Feature V2.03D — Safe legacy canvas retirement (APPROVED spec; V2.03C P5 + Final)

| Unit | Specification | State (see tracker) |
|---|---|---|
| Overview | [overview.md](v2.03d-legacy-canvas-retirement/overview.md) | APPROVED 2026-12-17 (rev 4); units need their own approval |
| V2.03D.01 | [01-dependency-audit.md](v2.03d-legacy-canvas-retirement/01-dependency-audit.md) (evidence at `dev` `d02cabd`, environments §9) | APPROVED |
| V2.03D.02 | [02-safe-retirement.spec.md](v2.03d-legacy-canvas-retirement/02-safe-retirement.spec.md) (units R0–R6, rollout and rollback) | APPROVED; R0 COMPLETE 2026-12-18 (accepted; A10 PASS; cleanup P1–P4 done; R1 not authorized; R4/R5 blocked) |
| V2.03D.02 report | [02-safe-retirement.report.md](v2.03d-legacy-canvas-retirement/02-safe-retirement.report.md) (R0 inventory, backups, restores, access, web and iOS draft checks, developer confirmations, R3.9 draft baseline, cleanup results, acceptance matrix) | R0 evidence |

## Adaptive chat answers

[AC.01 adaptive chat answers](adaptive-chat/01-adaptive-chat-answers.spec.md) (draft, written after implementation, awaiting approval) and its [evaluation report](adaptive-chat/evaluation-report.md).
