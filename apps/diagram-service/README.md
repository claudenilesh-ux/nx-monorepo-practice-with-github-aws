# Diagram Service (Features 13.01-13.02)

Independent Express and TypeScript service for future diagram persistence. The running service exposes only `GET /health`, with a guarded PostgreSQL connection and a Prisma client with no models. It starts without the Project or Notification services and uses no Kafka or Redis.

## Run

```sh
npx nx serve diagram-service          # 127.0.0.1:3003, builds first
curl -i http://127.0.0.1:3003/health  # 200 {"status":"ok"}; 503 {"status":"unavailable"} when the database fails
```

Stop with Ctrl+C (SIGINT) or SIGTERM: the listener closes, idle connections drop at once (in-flight ones after 3 s), Prisma disconnects, exit code 0 (forced exit 1 after 8 s). Other targets: `typecheck`, `lint`, `test`, `build`, `prisma-generate` (`npx nx run diagram-service:<target>`). Validate Prisma with `npx prisma validate --config apps/diagram-service/prisma.config.ts`. The unified launcher (`dev:archloom`) does not start this service yet.

## Configuration

Copy `.env.example` to the ignored `.env.local` and set the password privately. Only `DIAGRAM_*` variables are read (`DIAGRAM_DATABASE_URL`, `DIAGRAM_HOST`, `DIAGRAM_PORT`, `DIAGRAM_DB_TIMEOUT_MS`); process variables take precedence over the file. Generic `DATABASE_URL` and `PORT` (for example from the Project service) are never consulted.

The target guard accepts only a loopback URL for database `archloom_diagrams` and role `archloom_diagrams_dev` (test mode: `archloom_diagrams_test` and role `archloom_diagrams_test`), and rejects the Project, Notification and cloud databases, administrator and other service roles, `PG*`, `DIRECT_URL`, host/port/dbname URL overrides and migration URLs at runtime. `/health` runs one `SELECT current_database(), current_user` under the deadline, so a connection that lands on a different database or role also reports 503. Errors never include URLs, passwords or database messages.

## Authorization (Feature 13.02)

No diagram route exists yet. Feature 13.03 mounts routes behind these server-only pieces:

```ts
const { clerk, project } = loadAccessConfig();                 // throws unless all six variables are valid
const allow = (action) => projectAccess(action, (request) => resolveDiagramAccess(request, project));
router.use(userGuard(clerk));                                   // verified Clerk Bearer session only
router.get('/:projectId', allow('READ'), load);                 // the route, never the caller, picks the action
router.put('/:projectId', allow('WRITE'), save);
```

Every call asks the Project Service (`POST /internal/v1/diagram-access/resolve`) with a 60 s RS256 token bound to user, project and action; one 2 s deadline from the start of the call (signing to parsing), no cache, no retry. The token is not single-use: `jti` is not recorded, so a captured token can repeat the same lookup until it expires. Public outcomes: 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN` (viewer writing), 404 `PROJECT_NOT_FOUND`, 503 `ACCESS_UNAVAILABLE`. Contract: `libs/diagram-access`.

Before real writes (13.03): a request authorized just before a revocation may still be in flight, so an in-flight write policy is required.

**Local keys.** Generate a Diagram-only pair; put the private key and its ID in `apps/diagram-service/.env.local` (`DIAGRAM_SIGNING_KEY`, `DIAGRAM_SIGNING_KEY_ID`) and `{"<id>":"<public PEM>"}` in `apps/express-api/.env.local` as `DIAGRAM_SERVICE_PUBLIC_KEYS`, then restart the Project Service. An empty value rejects every Diagram call; a key shared with the Notification Service stops startup.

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

No tables exist and no migration was created. Table and sequence grants for the runtime roles arrive with the first reviewed migration (Feature 13.03). Migrations will use `DIAGRAM_MIGRATION_URL` (administrator, loopback, matching `DIAGRAM_MIGRATION_TARGET`), never runtime configuration. Rollback, on request only: drop these two databases and roles.
