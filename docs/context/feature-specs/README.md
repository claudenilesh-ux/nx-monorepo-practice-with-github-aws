# Feature specification index

All prior feature IDs, requirements, decisions and verification records remain in their documents. Use the current progress tracker and exact developer-approved revision for implementation. Historical/superseded specs are retained for traceability, not authorization.

## Execution sequence

Use `NN-descriptive-name.spec.md` (and matching `NN-descriptive-name.report.md` for new reports). Preserve existing feature and unit numbers; use lowercase suffixes for inserted units (e.g. `02a`). Read the family overview first, then its numbered units; dependencies and developer approval govern execution, not filenames alone. Unit 07 Resend is historical, not an extra execution step; SMTP is the active replacement. For future feature families, use a feature-number prefix on the folder (e.g. `13-diagram-persistence`) or explicitly record its feature number in this index. Existing family folder names remain unchanged.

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
| `12a/01-kafka-infrastructure.md` | [email-notifications/01-kafka-infrastructure.spec.md](email-notifications/01-kafka-infrastructure.spec.md) |
| `12a/02-notification-service.md` | [email-notifications/02-notification-service-foundation.spec.md](email-notifications/02-notification-service-foundation.spec.md) |
| `12a/03-transactional-outbox.md` | [email-notifications/03-transactional-outbox.spec.md](email-notifications/03-transactional-outbox.spec.md) |
| `12a/04-notification-consumer.md` | [email-notifications/04-notification-consumer.spec.md](email-notifications/04-notification-consumer.spec.md) |
| `12a/05-service-authentication.md` | [email-notifications/05-service-authentication.spec.md](email-notifications/05-service-authentication.spec.md) |
| `12a/06-email-delivery.md` | [email-notifications/06-email-delivery-reliability.spec.md](email-notifications/06-email-delivery-reliability.spec.md) |
| `12a/07-resend-integration.md` | [email-notifications/07-resend-integration.spec.md](email-notifications/07-resend-integration.spec.md) |
| `12a/07-smtp-delivery.md` | [email-notifications/07-smtp-email-delivery.spec.md](email-notifications/07-smtp-email-delivery.spec.md) |
| `12a/08-acceptance.md` | [email-notifications/08-notification-service-acceptance.spec.md](email-notifications/08-notification-service-acceptance.spec.md) |
| `12a/overview.md` | [email-notifications/overview.md](email-notifications/overview.md) |
| `12b/01-redis-infrastructure.md` | [distributed-rate-limiting/01-redis-infrastructure.spec.md](distributed-rate-limiting/01-redis-infrastructure.spec.md) |
| `12b/02-redis-client.md` | [distributed-rate-limiting/02-redis-client.spec.md](distributed-rate-limiting/02-redis-client.spec.md) |
| `12b/02a-automated-browser-auth.md` | [distributed-rate-limiting/02a-automated-browser-authentication.spec.md](distributed-rate-limiting/02a-automated-browser-authentication.spec.md) |
| `12b/03-sliding-window-limiter.md` | [distributed-rate-limiting/03-redis-sliding-window-limiter.spec.md](distributed-rate-limiting/03-redis-sliding-window-limiter.spec.md) |
| `12b/04-project-service-integration.md` | [distributed-rate-limiting/04-project-service-rate-limiter-integration.spec.md](distributed-rate-limiting/04-project-service-rate-limiter-integration.spec.md) |
| `12b/05-distributed-verification.md` | [distributed-rate-limiting/05-distributed-rate-limiter-verification.spec.md](distributed-rate-limiting/05-distributed-rate-limiter-verification.spec.md) |
| `12b/06-acceptance.md` | [distributed-rate-limiting/06-distributed-rate-limiter-acceptance.spec.md](distributed-rate-limiting/06-distributed-rate-limiter-acceptance.spec.md) |
| `12b/overview.md` | [distributed-rate-limiting/overview.md](distributed-rate-limiting/overview.md) |

The Resend integration specification is historical and superseded by the SMTP delivery specification. Keep both. The two overview documents retain their original contents and feature IDs.
