# Diagram Service (Features 13.01-13.03)

Independent Express and TypeScript service for diagram persistence. In normal development it exposes only `GET /health`; the diagram API exists for isolated tests and for the opt-in local profile (below). It starts without the Project or Notification services and uses no Kafka or Redis.

## Run

```sh
npx nx serve diagram-service          # 127.0.0.1:3003, builds first
curl -i http://127.0.0.1:3003/health  # 200 {"status":"ok"}; 503 {"status":"unavailable"} when the database fails
```

Stop with Ctrl+C (SIGINT) or SIGTERM: the listener closes, idle connections drop at once (in-flight ones after 3 s), Prisma disconnects, exit code 0 (forced exit 1 after 8 s). Other targets: `typecheck`, `lint`, `test`, `build`, `prisma-generate` (`npx nx run diagram-service:<target>`). Validate Prisma with `npx prisma validate --config apps/diagram-service/prisma.config.ts`. The unified launcher (`dev:archloom`) starts this service only with `--local --diagram-persistence`.

## Configuration

Copy `.env.example` to the ignored `.env.local` and set the password privately. Only `DIAGRAM_*` variables are read (`DIAGRAM_DATABASE_URL`, `DIAGRAM_HOST`, `DIAGRAM_PORT`, `DIAGRAM_DB_TIMEOUT_MS`); process variables take precedence over the file. Generic `DATABASE_URL` and `PORT` (for example from the Project service) are never consulted.

The target guard accepts only a loopback URL for database `archloom_diagrams` and role `archloom_diagrams_dev` (test mode: `archloom_diagrams_test` and role `archloom_diagrams_test`), and rejects the Project, Notification and cloud databases, administrator and other service roles, `PG*`, `DIRECT_URL`, host/port/dbname URL overrides and migration URLs at runtime. `/health` runs one `SELECT current_database(), current_user` under the deadline, so a connection that lands on a different database or role also reports 503. Errors never include URLs, passwords or database messages.

## Authorization (Feature 13.02)

`src/diagram-routes.ts` mounts the diagram routes behind these server-only pieces:

```ts
const { clerk, project } = loadAccessConfig();                 // throws unless all six variables are valid
const allow = (action) => projectAccess(action, (request) => resolveDiagramAccess(request, project));
router.use(userGuard(clerk));                                   // verified Clerk Bearer session only
router.get('/:projectId', allow('READ'), load);                 // the route, never the caller, picks the action
router.put('/:projectId', allow('WRITE'), save);
```

Every call asks the Project Service (`POST /internal/v1/diagram-access/resolve`) with a 60 s RS256 token bound to user, project and action; one 2 s deadline from the start of the call (signing to parsing), no cache, no retry. The token is not single-use: `jti` is not recorded, so a captured token can repeat the same lookup until it expires. Public outcomes: 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN` (viewer writing), 404 `PROJECT_NOT_FOUND`, 503 `ACCESS_UNAVAILABLE`. Contract: `libs/diagram-access`.

A save authorized just before a revocation may still finish within its transaction bounds (2 s to start, 3 s enforced by PostgreSQL). Every new request and retry is authorized again.

**Local keys.** Generate a Diagram-only pair; put the private key and its ID in `apps/diagram-service/.env.local` (`DIAGRAM_SIGNING_KEY`, `DIAGRAM_SIGNING_KEY_ID`) and `{"<id>":"<public PEM>"}` in `apps/express-api/.env.local` as `DIAGRAM_SERVICE_PUBLIC_KEYS`, then restart the Project Service. An empty value rejects every Diagram call; a key shared with the Notification Service stops startup.

## Persistence (Feature 13.03, isolated tests only)

`GET` and `PUT /api/projects/:projectId/diagram`; contract in `docs/context/feature-specs/13-diagram-persistence/03-diagram-persistence-api.spec.md`.

| Setting | Effect |
|---|---|
| `DIAGRAM_PERSISTENCE` unset | Off: diagram routes do not exist |
| `DIAGRAM_PERSISTENCE=isolated-test` with `RUN_DATABASE_TESTS=1`, all authorization variables, Clerk development keys (`pk_test_`, `sk_test_`), an access URL not on port 3001 and a key ID starting with `isolated-test-` | On, against `archloom_diagrams_test` only |
| Anything else | Startup fails |

The Project Service it points at must run in the isolated test profile (`RUN_DATABASE_TESTS=1`, `ARCHLOOM_DATABASE_PROFILE=test`) and hold the reserved public key; any other Project Service answers 401 or refuses to start, whatever its port. Start it from the build with explicit variables, because `nx serve` can load `.env.local`.

After a 503 the outcome of a save is unknown: repeat the identical request (same `operationId`) within 24 hours.

## Version history and deletion (Feature 13.06, isolated tests only)

Checkpoint routes: `POST|GET /api/projects/:projectId/diagram/versions`, `GET …/versions/:versionId`, `POST …/versions/:versionId/restore`. `nx run diagram-service:deletion-worker` consumes `PROJECT_DELETED` with the restricted cleanup role (`DIAGRAM_DELETION_WORKER=isolated-test`, `DIAGRAM_CLEANUP_DATABASE_URL`, disposable `archloom-test-*` topic and `archloom-diagram-deletion-test-*` group; `DIAGRAM_DELETION_INITIALIZE_GROUP=earliest` only for a new group). `nx run diagram-service:reconciliation-dry-run` classifies stored diagrams against the Project Service existence endpoint and changes nothing; cleanup of existing data needs separate approval.

## Ordinary local persistence (Feature 13.07, off by default)

`npm run dev:archloom -- --local --diagram-persistence` (never with `--live-email` or `--cloud`) enables it for `archloom_diagrams` only. Before any application starts the launcher checks the configuration, the matching `local-development-` signing key pair, the live database and role of the Project, Diagram API and cleanup connections, their privileges, the lifecycle migration and the Kafka topic; any failure stops it. The Diagram API starts only after the deletion worker consumes. Provisioning, migrations, backup, shutdown and recovery: the activation runbook in `docs/context/feature-specs/13-diagram-persistence/07-integrated-acceptance.report.md`. Nothing there has been executed on development data.

## Tests

`npx nx test diagram-service` runs the unit tests (including isolated failure fixtures: refused connection and a socket that never answers; no shared PostgreSQL interruption). Database tests are opt-in and use only the isolated test database, with the test URL kept in the ignored `.env.test.local`:

```sh
set -a; . apps/diagram-service/.env.test.local; set +a
RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand
```

## Local database provisioning

Run once in an administrator psql session (`docker exec -i nx-learning-postgres-1 sh -c 'exec psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1'`). Generate each password privately (for example `openssl rand -hex 24`), pipe the SQL through stdin so nothing reaches shell history, and store the URLs only in the ignored env files (`chmod 600`). Existing databases, roles and volumes are not touched.

```sql
CREATE ROLE archloom_diagrams_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '<generated>';
CREATE ROLE archloom_diagrams_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '<generated>';
CREATE DATABASE archloom_diagrams OWNER archloom_local;
CREATE DATABASE archloom_diagrams_test OWNER archloom_local;
REVOKE CONNECT, TEMPORARY ON DATABASE archloom_diagrams, archloom_diagrams_test FROM PUBLIC;
GRANT CONNECT ON DATABASE archloom_diagrams TO archloom_diagrams_dev;
GRANT CONNECT ON DATABASE archloom_diagrams_test TO archloom_diagrams_test;
\connect archloom_diagrams
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_diagrams_dev;
\connect archloom_diagrams_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO archloom_diagrams_test;
```

Migrations use `DIAGRAM_MIGRATION_URL` (administrator `archloom_local`, loopback, matching `DIAGRAM_MIGRATION_TARGET`), never runtime configuration, and need explicit approval each time. Supply the URL privately: `RUN_DATABASE_TESTS=1 DIAGRAM_MIGRATION_TARGET=archloom_diagrams_test npx prisma migrate deploy --config apps/diagram-service/prisma.config.ts`, then run `prisma/runtime-grants-test.sql` in an administrator psql session on that database. Both were applied to `archloom_diagrams_test` only; `archloom_diagrams` has no tables. Database tests leave synthetic diagrams behind because the runtime role cannot delete them. Rollback, on request only: drop these two databases and roles.
