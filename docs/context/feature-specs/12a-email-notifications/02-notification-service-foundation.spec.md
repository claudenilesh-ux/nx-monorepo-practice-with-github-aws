# 12A.2 — Notification Service Foundation

Status: Proposed for approval. Prerequisite: 12A.1 PASS.

## 1. Objective

Create an independent Express + TypeScript Nx application with its own PostgreSQL database and Prisma setup. No notification processing yet.

## 2. Architecture

- `apps/notification-service/` runs independently on `127.0.0.1:3002` locally.
- Reuse the existing PostgreSQL 17 instance on port 5432; do not create another container.
- Development DB: `archloom_notifications`; test DB: `archloom_notifications_test`.
- Existing Project Service, its databases and Kafka remain unchanged.

## 3. Requirements

- Follow existing Nx/Express conventions; verify installed dependency compatibility before generating files. Avoid unnecessary packages or workspace-wide upgrades.
- Provide independent serve, build, test and typecheck commands; document them.
- Add app-local Prisma schema, config, generated client and migrations directory. Do not import the Project Service Prisma client or invent notification-job tables before unit 04.
- Provision only the two notification databases with separate restricted credentials for development and tests. Use database-specific migration ownership and runtime permissions; runtime roles must not own schema or have DDL privileges. No superuser, role creation or database creation privileges for service runtime roles.
- Explicitly prevent notification roles from connecting to project databases and project runtime roles from connecting to notification databases. Account for PostgreSQL PUBLIC grants; report any required changes to existing database privileges for approval before applying them.
- Keep credentials in ignored app-local configuration; commit only safe example placeholders. Never print secrets or inspect unrelated protected files.
- Runtime configuration uses process environment variables over ignored app-local `.env.local`; `.env.example` contains placeholders only. Test credentials remain separate and are supplied explicitly. Runtime accepts local or remote PostgreSQL targets; test and local migration guards remain strict.
- Test setup must fail closed unless the target is loopback and exactly `archloom_notifications_test`; reject alternate connection overrides and development/cloud targets before any migration or write.
- `GET /health` returns HTTP 200 with `{ "status": "ok" }` when the service and its database are ready; HTTP 503 with `{ "status": "unavailable" }` on DB failure. Use a bounded lightweight DB probe; no credentials or error internals in responses.
- Close HTTP and Prisma connections on shutdown. Do not connect to Kafka or send email.
- No changes to default Archloom startup behavior; start this service independently.

## 4. Files

- `apps/notification-service/` — Nx configuration, Express entry, health route, Prisma setup and focused tests.
- Root workspace configuration/lockfile only if necessary for the new app.
- `docs/learning/architecture-guide/Archloom_Architecture_Guide.md` — startup and database setup commands.
- `docs/context/progress-tracker.md` — update existing row, not a session log.
- Inspect existing `apps/express-api/prisma/schema.prisma`, Prisma config and database client as patterns only.

## 5. Out of scope

Kafka clients, event contracts, outbox, jobs, service authentication, email, UI, Redis, AWS and project sharing changes. No main DB reset, unrelated cleanup or commits.

## 6. Definition of Done

- [ ] Verify port 3002 and intended local PostgreSQL target before setup.
- [ ] Both notification databases exist; credentials are isolated and access-denial checks prove the service boundary without writing to project databases.
- [ ] Prisma validation and generation pass; migration setup is independent. No empty or speculative migration required.
- [ ] Test guard rejects development, project and cloud targets; only isolated notification test DB is used.
- [ ] Focused tests cover health success/failure and configuration guards.
- [ ] Service starts independently; real local HTTP health and DB probe pass; graceful shutdown works.
- [ ] Notification Service build, lint, typecheck, tests and `git diff --check` pass.
- [ ] Existing PostgreSQL and Kafka healthy; original project volume preserved; no project data writes.
- [ ] Exact startup, provisioning and verification commands documented; tracker updated with evidence.

Browser verification: not applicable (backend-only HTTP endpoint). All Feature 12 D1–D6 gates remain open. Stop on permission, configuration or specification conflicts; do not bypass them.
