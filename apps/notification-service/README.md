# Notification Service foundation

Start PostgreSQL separately, then run `npx nx serve notification-service`. The service listens on `127.0.0.1:3002`; `curl --fail http://127.0.0.1:3002/health` checks database readiness. Stop with Ctrl+C (SIGINT) or SIGTERM. Run `npx nx test notification-service`, `npx nx lint notification-service`, `npx nx typecheck notification-service`, and `npx nx build notification-service` independently. Validate Prisma with `npx prisma validate --config apps/notification-service/prisma.config.ts`.

For local development, copy `.env.example` to the ignored `.env.local` and privately set `DATABASE_URL` to the development runtime connection. Process environment variables take precedence over the local file. Keep the distinct test runtime connection in an ignored `.env.test.local` and supply it explicitly with `RUN_DATABASE_TESTS=1`; test mode does not load the development file. The test guard accepts only loopback `archloom_notifications_test` and rejects alternate connection overrides. Never put administrator connections in runtime configuration. Runtime roles cannot run migrations.

For Docker or a remote runtime, supply `DATABASE_URL` in the process environment. Set `HOST=0.0.0.0` for a container that must receive mapped-port traffic; the default remains `127.0.0.1`. Local migration targets remain guarded and use the administrator only through the separately supplied migration variable.

## Local database provisioning

Back up both existing project databases and record their ACLs before changing privileges. Using an administrator psql session (`docker exec -it nx-learning-postgres-1 sh -c 'exec psql -U "$POSTGRES_USER" -d postgres'`), run the following commands, then set each password interactively using `\password <role>`. Never put a password in SQL history.

```sql
CREATE ROLE archloom_project_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE archloom_project_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE archloom_notification_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE archloom_notification_test LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE DATABASE archloom_notifications OWNER archloom_local;
CREATE DATABASE archloom_notifications_test OWNER archloom_local;
REVOKE CONNECT, TEMPORARY ON DATABASE archloom, archloom_test, archloom_notifications, archloom_notifications_test FROM PUBLIC;
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE archloom TO archloom_project_dev;
GRANT CONNECT ON DATABASE archloom_test TO archloom_project_test;
GRANT CONNECT ON DATABASE archloom_notifications TO archloom_notification_dev;
GRANT CONNECT ON DATABASE archloom_notifications_test TO archloom_notification_test;
```

Run these commands in the same psql session:

```sql
\connect archloom
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_project_dev;
GRANT USAGE ON TYPE public."ProjectRole" TO archloom_project_dev;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Project", public."ProjectCollaborator" TO archloom_project_dev;
\connect archloom_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_project_test;
GRANT USAGE ON TYPE public."ProjectRole" TO archloom_project_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Project", public."ProjectCollaborator" TO archloom_project_test;
\connect archloom_notifications
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_notification_dev;
\connect archloom_notifications_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_notification_test;
```
 Do not grant access to `_prisma_migrations`. Future tables and sequences need reviewed runtime grants after migration. Revoking `PUBLIC` connections on maintenance databases affects other non-admin roles.

## Migrations

Set `NOTIFICATION_MIGRATION_URL` privately to a loopback `archloom_local` URL, and set `NOTIFICATION_MIGRATION_TARGET` to the exact notification database name. For the isolated test database, use `RUN_DATABASE_TESTS=1 NOTIFICATION_MIGRATION_TARGET=archloom_notifications_test npx prisma migrate deploy --config apps/notification-service/prisma.config.ts`. Unset inherited `DATABASE_URL`, `DIRECT_URL`, and PostgreSQL connection overrides first. For project migrations, set `PROJECT_MIGRATION_URL` privately to the matching local administrator URL; run Prisma with the existing correct local or test profile and test runtime URL. Never place administrator URLs in runtime configuration. `migrate dev` requires a separately approved disposable shadow database; do not reset an application database. Restricted migration identities are required for a future production deployment.

If rollback is necessary, restore the recorded ACLs and prior project runtime configuration, disable the new roles, and preserve all databases and volumes. Restore a backup only with separate authorization.

## Isolated notification consumer (12A.4)

The consumer is a separate opt-in process; the health server does not start it. It accepts only the restricted notification test role, the loopback `archloom_notifications_test` database, loopback Kafka brokers, and disposable topic and group names beginning `archloom-notification-test-`. Create the topic separately with Kafka administration; the consumer never creates topics. Set the test `DATABASE_URL` privately in the process environment before starting:

```sh
RUN_DATABASE_TESTS=1 KAFKA_BROKERS=127.0.0.1:9092 \
  KAFKA_TOPIC=archloom-notification-test-example \
  KAFKA_GROUP_ID=archloom-notification-test-example \
  npx nx consumer notification-service
```

Use a fresh topic and group for each isolated exercise. Stop with Ctrl+C or send SIGTERM to the consumer process. The process disconnects Kafka and Prisma; shutdown is bounded to ten seconds. The normal health service still uses `npx nx serve notification-service`.

Apply the additive migration only to the guarded test database using the administrator procedure above. Grant the restricted test role `SELECT, INSERT` on `NotificationJob`, `EventQuarantine`, `FailureOutbox`, and `ConsumerGroupRegistry`; do not grant migration-table access or use administrator credentials at runtime.

Jobs use the event ID and grant ID as durable unique identities. Replays with identical validated fields do not create another job. Invalid or conflicting records create a quarantine record and failure outbox entry together; raw records are not stored. Jobs expire one hour after occurrence and are isolated mock-only. The delivery worker and failure publisher are independent opt-in processes and remain unverified. Records are retained; cleanup and tombstone compaction require a separately approved retention and replay policy.

New groups receive the current earliest offsets before consumption and are registered in the test database. Existing groups must have offsets for every partition within the broker's retained range. A missing, expired, or conflicting group stops for operator review rather than silently resetting. The consumer also stops if the next visible record does not match the committed offset; Kafka-filtered control records or compacted gaps can therefore require operator review. Do not reuse a registered group after deleting its topic or offsets. Commits occur only after durable persistence; commit failure can replay a record safely. A startup interruption during group initialization also requires operator review.

The consumer is restricted to isolated synthetic tests. It does not enable Project Service event capture, business-topic consumption, email, or the remaining Feature 12 acceptance gates. Producer idempotence acceptance remains open.

## Service access revalidation (12A.5, verification in progress)

The access client accepts an endpoint URL, key ID and private signing key from its caller. It creates a fresh RS256 token for each request; the isolated mock worker invokes it before each attempt. Configure the Project Service with `NOTIFICATION_SERVICE_PUBLIC_KEYS` as a JSON object mapping key IDs to PEM public keys. Keep the private key only in Notification Service configuration, and provide the same key ID to the client. Multiple public keys permit rotation. Do not print or commit keys or tokens. The example configuration contains placeholders only.

The internal endpoint is `/internal/v1/notification-access/resolve`. Use loopback HTTP only for isolated local tests. Deployed services require HTTPS and private networking; process-local rate limiting requires shared enforcement before multi-replica deployment. The check must run immediately before every future delivery attempt; a concurrent revocation after the check remains possible. This unit does not enable delivery or event capture. Security, loopback integration, browser regression and acceptance verification remain open.

Focused checks from the repository root:

```sh
npx jest --config apps/notification-service/jest.config.cts --runInBand apps/notification-service/src/service-token.spec.ts apps/notification-service/src/access-client.spec.ts
npx jest --config apps/express-api/jest.config.cts --runInBand apps/express-api/src/app/projects/notification-access.spec.ts
npx nx test express-api --runInBand
npx nx test notification-service
npx nx lint notification-service
npx nx typecheck express-api
npx nx typecheck notification-service
npx nx build express-api
npx nx build notification-service
git diff --check
```

The current Project Service entry point is HTTP-only. Its internal route rejects non-loopback plaintext; production TLS termination and private routing require a reviewed deployment design. The health server does not load or invoke the access client.

## Isolated mock delivery (12A.6)

The delivery and failure publisher processes are isolated test processes, not accepted for normal capture. The delivery process defaults to disabled; mock mode is explicitly opt-in. Both require `RUN_DATABASE_TESTS=1` and the restricted test database connection. The worker additionally requires `NOTIFICATION_DELIVERY_MODE=mock`, a loopback `NOTIFICATION_ACCESS_URL`, `NOTIFICATION_SIGNING_KEY_ID`, a test signing key in `NOTIFICATION_SIGNING_KEY`, and a 32-byte base64 test key in `NOTIFICATION_SNAPSHOT_KEY`. The publisher requires `NOTIFICATION_FAILURE_PUBLISHER=1`, `KAFKA_BROKERS=127.0.0.1:9092`, and a pre-created disposable `NOTIFICATION_DLT_TOPIC` beginning `archloom-notification-test-`. Supply sensitive values privately in the process environment.

```sh
RUN_DATABASE_TESTS=1 NOTIFICATION_DELIVERY_MODE=mock npx nx delivery notification-service
RUN_DATABASE_TESTS=1 NOTIFICATION_FAILURE_PUBLISHER=1 KAFKA_BROKERS=127.0.0.1:9092 npx nx failure-publisher notification-service
```

Stop each process with SIGTERM or Ctrl+C. The migrations and reviewed test-only role grants were applied to the isolated test database. The additional grants are `UPDATE` on `NotificationJob` and `FailureOutbox`, and `SELECT, INSERT` on `MockAcceptance`; existing ingestion grants remain necessary. The isolated tests cover integration, crash recovery, retry classifications and target isolation; integrated and production acceptance remain open. The Resend adapter is implemented for isolated tests; no live provider call has been authorized or made. A revocation can race the access check. Mock acceptance is not inbox delivery.

The optional `NOTIFICATION_TEST_EVENT_ID` and `NOTIFICATION_TEST_FAILURE_ID` limit the respective process to a single synthetic fixture. Synthetic jobs and disposable Kafka topics created during validation are retained for replay evidence; no cleanup runs automatically.

Focused tests (with the restricted test connection supplied privately):

```sh
npx nx build notification-service
RUN_DATABASE_TESTS=1 npx jest --config apps/notification-service/jest.config.cts --runInBand
npx prisma validate --config apps/notification-service/prisma.config.ts
npx prisma generate --config apps/notification-service/prisma.config.ts
RUN_DATABASE_TESTS=1 NOTIFICATION_MIGRATION_TARGET=archloom_notifications_test npx prisma migrate status --config apps/notification-service/prisma.config.ts
npx nx lint notification-service
npx nx typecheck notification-service
npx nx build notification-service
git diff --check
```

Supply the guarded administrator migration connection privately for `migrate status`, with alternate database overrides unset.

Real PostgreSQL tests cover concurrent claims, stale leases, expired jobs, uncertain outcomes, changed recipients, retry delays and the attempt limit. A disposable Kafka test covers failure publication and replay after simulated acknowledgement loss. The process-recovery integration test exercises worker crashes after reservation and acceptance with independent restarts. Separate isolated process checks covered worker SIGTERM and publisher crash after acknowledgement. Worker SIGTERM during an in-flight access check completed cleanly. Full acceptance remains open.

The isolated crash fixtures use `NOTIFICATION_TEST_CRASH_AFTER_RESERVATION=1` or `NOTIFICATION_TEST_CRASH_AFTER_ACCEPT=1` with `NOTIFICATION_TEST_EVENT_ID`, and `NOTIFICATION_TEST_CRASH_AFTER_ACK=1` with `NOTIFICATION_TEST_FAILURE_ID`. These flags deliberately terminate the selected test process; never set them for ordinary operation.

## Approved UI-10 and offline Resend (12A.7)

The [UI-10 review preview](../../docs/context/ui-design/previews/UI-10-email-preview.html) was approved for template implementation. The email renders HTML and plain text, escapes project names, uses the existing `/editor/[projectId]` route and accepts only a configured HTTPS application origin. Browser checks do not establish rendering in every email client.

Offline adapter and worker tests use synthetic inputs and injected transports only. The isolated migration permits new `resend` test jobs while preventing changes to a job's mode or environment. Normal ingestion continues to create mock jobs. Requests use a frozen encrypted payload and stable key; the configured account and request cap are bound to that snapshot. Retry scheduling respects the original one-hour expiry and the provider's 24-hour idempotency window. Mock jobs cannot be promoted to real mode.

Live Resend calls remain **unapproved**. A separate approval must specify the verified sender, recipient and request cap before any smoke test. The future isolated entry point requires `RUN_DATABASE_TESTS=1`, `NOTIFICATION_DELIVERY_MODE=resend`, `NOTIFICATION_RESEND_LIVE_APPROVED=1`, one `NOTIFICATION_TEST_EVENT_ID`, a sender, verified domain, account identifier, private API key, HTTPS `NOTIFICATION_APP_ORIGIN`, `NOTIFICATION_RESEND_TEST_RECIPIENT=delivered@resend.dev`, and an explicit `NOTIFICATION_RESEND_MAX_ATTEMPTS` from 1 to 3. The worker also requires the existing test database, access endpoint and snapshot-key settings. It rejects any resolved recipient other than the simulated address. The approval flag defaults to `0`; do not set it without the separate approval. A verified sender domain and sending-only key must be checked by the operator.

Focused offline checks, after building and supplying the restricted test connection privately:

```sh
npx nx build notification-service
RUN_DATABASE_TESTS=1 npx jest --config apps/notification-service/jest.config.cts --runInBand apps/notification-service/src/email-template.spec.ts apps/notification-service/src/resend-adapter.spec.ts apps/notification-service/src/resend-config.spec.ts apps/notification-service/src/resend-worker.spec.ts apps/notification-service/src/resend-worker.integration.spec.ts apps/notification-service/src/resend-process.integration.spec.ts
```

The mocked response ID is not evidence of provider acceptance or inbox delivery. Provider documentation: [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys), [error codes](https://resend.com/docs/api-reference/errors), and [test addresses](https://resend.com/changelog/sending-test-emails).
