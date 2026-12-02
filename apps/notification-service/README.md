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

Step B accepts broker-delivered offset gaps while rejecting offsets behind committed progress. It commits only after durable processing and still rejects missing or out-of-range group offsets. Isolated Kafka tests covered committed and aborted transactions, control records, actual compaction gaps, independent partitions, deduplication, database failure, rebalance and process crash before commit. An injected commit failure after durable persistence left the offset uncommitted; restart replayed the event, retained one job and committed offset 1. Step B passes in isolation. Both existing business topics currently use `cleanup.policy=delete`; access-granted retention is 7 days and DLT retention is 30 days. Recheck these settings for deployment, because compaction can remove unprocessed records within retained bounds.

The consumer is a separate opt-in process; the health server does not start it. It accepts only the restricted notification test role, the loopback `archloom_notifications_test` database, loopback Kafka brokers, disposable topics beginning `archloom-test-`, and groups beginning `archloom-notification-test-`. Create the topic separately with Kafka administration; the consumer never creates topics. Set the test `DATABASE_URL` privately in the process environment before starting:

```sh
RUN_DATABASE_TESTS=1 KAFKA_BROKERS=127.0.0.1:9092 \
  KAFKA_TOPIC=archloom-test-example \
  KAFKA_GROUP_ID=archloom-notification-test-example \
  npx nx consumer notification-service
```

Use a fresh topic and group for each isolated exercise. Stop with Ctrl+C or send SIGTERM to the consumer process. The process disconnects Kafka and Prisma; shutdown is bounded to ten seconds. The normal health service still uses `npx nx serve notification-service`.

Apply the additive migration only to the guarded test database using the administrator procedure above. Grant the restricted test role `SELECT, INSERT` on `NotificationJob`, `EventQuarantine`, `FailureOutbox`, and `ConsumerGroupRegistry`; do not grant migration-table access or use administrator credentials at runtime.

Jobs use the event ID and grant ID as durable unique identities. Replays with identical validated fields do not create another job. Invalid or conflicting records create a quarantine record and failure outbox entry together; raw records are not stored. Jobs expire one hour after occurrence and are isolated mock-only. The delivery worker and failure publisher are independent opt-in processes. Records are retained; cleanup and tombstone compaction require a separately approved retention and replay policy.

New groups receive the current earliest offsets before consumption and are registered in the test database. Existing groups must have offsets for every partition within the broker's retained range. A missing, expired, or conflicting group stops for operator review rather than silently resetting. Broker-visible offset gaps are permitted; delivered offsets behind committed progress are rejected. Do not reuse a registered group after deleting its topic or offsets. Commits occur only after durable persistence; commit failure can replay a record safely. A startup interruption during group initialization also requires operator review.

The consumer now retries recognized transient Kafka connection/request failures and the narrowly identified test-database connectivity failures with exponential backoff and jitter capped at 30 seconds. Each retry closes the previous session and revalidates the test database identity, broker, topic, group and offsets. Unknown, configuration and integrity errors stop the process; no offset is reset. SIGTERM interrupts retry waiting. A real isolated PostgreSQL/Kafka integration test injected a startup connection failure and a commit failure after durable persistence with the broker offset still at zero; the same process recovered, replayed the record, committed offset one and retained one job. The commit fault was injected before the broker commit, so this test does not independently prove a lost broker acknowledgement after commit. Production process supervision remains open.

The consumer supports the isolated synthetic-test mode and the explicitly guarded local-development mode described below. Neither mode enables real email or closes the remaining Feature 12 acceptance gates. Producer idempotence acceptance remains open.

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

## Local-development notification mode

The unified launcher selects real SMTP delivery by default; `--mock-email` selects mock mode. Live mode requires the SMTP mode migrations, the dedicated live topic, `NOTIFICATION_SMTP_*` settings and an HTTPS application origin. See [local SMTP setup](../../docs/runbooks/local-smtp-setup.md) for configuration and delivery rules. Only the delivery worker receives SMTP settings from the launcher; other service processes receive blank values. Processes of the same OS user can still read the private file.

## Isolated mock delivery (12A.6)

The delivery and failure publisher processes are isolated test processes, not accepted for normal capture. The delivery process defaults to disabled; mock mode is explicitly opt-in. Both require `RUN_DATABASE_TESTS=1` and the restricted test database connection. The worker additionally requires `NOTIFICATION_DELIVERY_MODE=mock`, a loopback `NOTIFICATION_ACCESS_URL`, `NOTIFICATION_SIGNING_KEY_ID`, a test signing key in `NOTIFICATION_SIGNING_KEY`, and a 32-byte base64 test key in `NOTIFICATION_SNAPSHOT_KEY`. The publisher requires `NOTIFICATION_FAILURE_PUBLISHER=1`, `KAFKA_BROKERS=127.0.0.1:9092`, and a pre-created disposable `NOTIFICATION_DLT_TOPIC` beginning `archloom-test-`. Supply sensitive values privately in the process environment.

```sh
RUN_DATABASE_TESTS=1 NOTIFICATION_DELIVERY_MODE=mock npx nx delivery notification-service
RUN_DATABASE_TESTS=1 NOTIFICATION_FAILURE_PUBLISHER=1 KAFKA_BROKERS=127.0.0.1:9092 npx nx failure-publisher notification-service
```

Step A failure producer verification passed in isolation with Confluent Kafka JavaScript 1.11.0: acknowledgement loss and internal retry, broker pause/recovery, process crash after acknowledgement, claim expiry, stale-token fencing, stable replay payload and graceful SIGTERM. At-least-once replay can produce duplicate DLT records. Run `npx nx run notification-service:failure-publisher-build` to generate the separate package in `dist/apps/notification-failure-publisher`; install dependencies on the target platform so the native client and existing KafkaJS admin repair are included. `node tools/test-kafka-ack-loss.cjs --failure-dlt` exercises a disposable DLT. Integrated and production acceptance remain open.

Stop each process with SIGTERM or Ctrl+C. The migrations and reviewed test-only role grants were applied to the isolated test database. The additional grants are `UPDATE` on `NotificationJob` and `FailureOutbox`, and `SELECT, INSERT` on `MockAcceptance`; existing ingestion grants remain necessary. The isolated tests cover integration, crash recovery, retry classifications and target isolation; integrated and production acceptance remain open. Isolated tests are mock-only. A revocation can race the access check. Mock acceptance is not inbox delivery.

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

## Approved UI-10 email and SMTP delivery (12A.7)

The [UI-10 review preview](../../docs/context/ui-design/previews/UI-10-email-preview.html) was approved for template implementation. The email renders HTML and plain text, escapes project names, uses the existing `/editor/[projectId]` route and accepts only a configured HTTPS application origin. Browser checks do not establish rendering in every email client.

SMTP (Nodemailer) replaced the earlier Resend adapter on 2026-12-02; see [the spec](../../docs/context/feature-specs/12a-email-notifications/07-smtp-email-delivery.spec.md). Temporary failures retry after 60 s and 300 s (three attempts, one hour); an attempt that may have reached the server and has an unknown outcome is `DELIVERY_UNKNOWN` and never repeated; mock and SMTP are separated by an immutable per-grant mode, separate topics and groups; Amazon SES needs only configuration changes. Email text elements carry an inline Arial stack. Historical `resend` jobs in the isolated database are kept unchanged and no worker claims them. Adapter and worker tests use injected transports only:

```sh
npx jest --config apps/notification-service/jest.config.cts --runInBand smtp delivery-runtime-safety email-template
```
