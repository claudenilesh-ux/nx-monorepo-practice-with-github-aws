# Feature 13.01 — Diagram Service Foundation

## Specification metadata

- Feature ID: 13.01
- Status: APPROVED — developer approval in ChatGPT, 2 December 2026
- Integration branch: dev
- Verified baseline: a0c9e8f70073c3b15cb0f169755dbe6267ab4c2c
- Feature branch: feature/diagram-service-foundation
- Specification: docs/context/feature-specs/13-diagram-persistence/01-diagram-service-foundation.spec.md
- Companion report: 01-diagram-service-foundation.report.md

## Objective

Create an independently runnable Express and TypeScript Diagram Service within the existing Nx monorepo, with isolated PostgreSQL databases, Prisma configuration and a verified health endpoint.

Do not implement diagram persistence functionality yet.

## Dependencies

- Existing Nx workspace.
- Existing Express and TypeScript dependencies.
- PostgreSQL 17 Docker infrastructure.
- Existing Prisma dependencies and configuration conventions.
- Notification Service foundation as an architectural reference.
- AGENTS.md, CLAUDE.md and authoritative project context.

## Requirements

### R1 — Nx application

Create `apps/diagram-service/` using existing workspace conventions.

Provide independent Nx targets for serve, build, test, lint, typecheck and Prisma client generation.

Reuse existing compatible dependencies. Do not introduce unrelated packages or upgrades.

### R2 — Runtime configuration

Proposed local address: `127.0.0.1:3003`.

Verify port availability before starting the service.

Use ignored app-local `.env.local` configuration, tracked `.env.example` placeholders and process environment precedence.

Use Diagram Service-specific environment variables. Prevent inherited Project or Notification Service database configuration from selecting an unintended database.

Never expose credentials in logs, tests or reports.

### R3 — Database ownership

Reuse the existing PostgreSQL server.

Proposed databases:

- Development: `archloom_diagrams`
- Isolated testing: `archloom_diagrams_test`

Provide separate restricted runtime credentials for each environment.

Runtime roles must not have superuser, database creation, role creation, schema ownership or unnecessary DDL permissions.

Verify database access isolation, including PostgreSQL PUBLIC grants.

Before provisioning databases or changing permissions, present the exact planned SQL and obtain explicit authorization where required by AGENTS.md.

Preserve existing databases, roles, data and volumes.

### R4 — Prisma foundation

Create an independent app-local Prisma schema and Prisma configuration.

Generate a dedicated Diagram Service Prisma client.

Follow existing migration safety conventions.

Do not create speculative diagram, version-history or idempotency tables. Do not create an empty migration merely to demonstrate migration execution.

### R5 — Database target protection

Validate database targets before connecting or performing migration operations.

Development runtime must use the intended local Diagram Service database.

Database tests must use only the isolated loopback Diagram Service test database.

Reject Project Service, Notification Service, cloud and unintended development database targets.

Reject conflicting connection overrides.

Verify actual database and runtime role identities through the established database connection.

### R6 — Health endpoint

Expose:

`GET /health`

Healthy service and database:

HTTP 200

```json
{"status":"ok"}
```

Unavailable database:

HTTP 503

```json
{"status":"unavailable"}
```

Use a bounded, lightweight database readiness query.

Do not return connection strings, database errors, credentials or internal implementation details.

### R7 — Service lifecycle

Start independently of the Project and Notification services.

Handle SIGINT and SIGTERM.

Stop accepting new requests and close active HTTP and Prisma resources with bounded shutdown behavior.

Do not start Kafka consumers or Redis connections.

### R8 — Local development startup

Provide and document independent startup first.

Preserve existing Archloom launcher behavior in this unit.

Integrate Diagram Service into the unified local launcher when frontend integration requires it, under a separately approved specification.

Cloud startup behavior remains unchanged.

## UI requirements

Not applicable. This is a backend-only foundation unit.

Do not modify the Next.js editor, Angular application or shared UI components.

## Implementation scope

- `apps/diagram-service/`
- Necessary Nx workspace registration only.
- Relevant startup and database setup documentation.
- Feature 13 progress tracker entry.
- Companion implementation report.

## Out of scope

- Diagram load and save APIs.
- Nodes and edges persistence.
- Clerk authentication.
- Service-to-service authorization.
- Autosave and revision control.
- Version history.
- Kafka and Redis integration.
- Frontend modifications.
- Unified launcher modifications.
- Cloud infrastructure and deployment.
- Unrelated refactoring.

## Proposed verification commands

Verify the actual configured Nx targets before running:

```bash
npx nx show project diagram-service
npx nx run diagram-service:prisma-generate
npx nx run diagram-service:typecheck
npx nx run diagram-service:lint
npx nx run diagram-service:test
npx nx run diagram-service:build
npx nx run diagram-service:serve
curl -i http://127.0.0.1:3003/health
git diff --check
```

Discover and document the exact guarded database integration test commands during implementation.

Do not interrupt shared PostgreSQL infrastructure merely to simulate health failures. Use an isolated failure fixture.

## Definition of Done

| ID | Requirement |
|---|---|
| D1 | Independent Nx application registered with required targets. |
| D2 | Development and test databases provisioned with approved isolated credentials. |
| D3 | Database role and cross-service access restrictions independently verified. |
| D4 | Independent Prisma validation and client generation pass. |
| D5 | Unsafe database targets and connection overrides rejected. |
| D6 | Real HTTP health endpoint returns 200 with successful database probe. |
| D7 | Database failure returns sanitized 503 within the configured deadline. |
| D8 | SIGINT and SIGTERM close service resources cleanly. |
| D9 | Tests, lint, typecheck, build and diff checks pass. |
| D10 | Existing infrastructure and protected application files remain unchanged. |
| D11 | Startup documentation, progress tracker and implementation report completed. |

Browser verification is not applicable because this unit introduces no user-facing functionality.

Existing Feature 03–12 acceptance gates remain open unless separately verified.

## Reporting and safeguards

Use `docs/context/implementation-report-template.md`.

Record actual changed files, exact verification commands, database identity evidence, test counts, PASS/FAIL/BLOCKED/NOT RUN results and outstanding limitations.

Do not commit, push or merge implementation changes without explicit developer authorization.

Do not implement Feature 13.02 until Feature 13.01 is accepted.
