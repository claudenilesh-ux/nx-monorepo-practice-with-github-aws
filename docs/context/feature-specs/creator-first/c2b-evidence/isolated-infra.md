# C2b isolated infrastructure: bootstrap script review (2026-12-13)

Script: session scratchpad `c2b/bootstrap-isolated.sh` (not in the repository; it sources the private `secrets.env` beside
it). Run by the developer; the agent's own `psql` apply was refused by the session permission checker and was not retried
or worked around.

| Item | Verified value / behaviour |
|---|---|
| Compose | `docker compose -p archloom-c1acc -f compose.yaml -f c1-evidence/integrated-unauth/compose.c1acc.override.yaml up -d postgres redis` (Kafka not started: profile `notifications`, not needed by C2b) |
| Resolved names (`docker compose config`, placeholder env) | project `archloom-c1acc`; containers `archloom-c1acc-postgres-1`, `archloom-c1acc-redis-1`; network `archloom-c1acc_default`; volumes `archloom-c1acc-postgres`, `archloom-c1acc-redis` |
| Isolation | override uses `!override` for ports and volumes: Postgres `127.0.0.1:55440`, Redis `127.0.0.1:56379`. The primary stack (project `nx-learning`, 5432/6379/9092, volumes `postgres-data`, `archloom-redis-data`, `archloom-kafka-data`) is not referenced by the resolved config |
| Target identities | `archloom_test` (project, runtime role `archloom_project_test`), `archloom_diagrams_test` (canvas/diagram, runtime role `archloom_diagrams_test`, cleanup role `archloom_diagrams_cleanup_test`); administrator `archloom_local` (refuses to run otherwise) |
| Ownership | both databases and every migrated object owned by `archloom_local`; runtime roles own nothing |
| Migration order | directory (timestamp) order. Project: `20261125090945_init_project` → `…_project_outbox` → `…_outbox_environment` → `…_outbox_delivery_mode` → `…_outbox_smtp_mode` → `…_project_lifecycle_outbox` → `…_lifecycle_local_environment`. Diagram: `20261202180000_diagram_persistence` → `20261204100000_version_history_deletion` → `20261207120000_board_persistence` → `20261208120000_canvas_persistence`. Each in one transaction (`psql -1`); no non-transactional statements in them |
| Why `psql` | the project Prisma config accepts only port 5432 (`projectMigrationTarget`), a repository safeguard left unchanged; `_prisma_migrations` is therefore not recorded (no runtime code reads it) |
| Privileges (minimum, as documented) | project role: `USAGE` on schema and `ProjectRole`; `SELECT, INSERT, UPDATE, DELETE` on `Project`, `ProjectCollaborator`; `SELECT, INSERT, UPDATE` on `ProjectLifecycleOutbox`. Diagram roles: `runtime-grants-test.sql` unchanged. No DDL, TRUNCATE, ownership or `_prisma_migrations` access. `ProjectOutbox` not granted (not in the documented test grants) |
| Failure / rerun | `set -euo pipefail` + `ON_ERROR_STOP`; ERR trap prints the isolated-only reset command; refuses (exit 2, no change) when either test database already exists |
| Secrets | passwords passed by environment name (`docker compose exec -e NAME`) and read with `\getenv`; never on a command line, never echoed; script and `secrets.env` live outside the repository and are not staged |
| Destructive operations | none (no DROP, TRUNCATE, DELETE, `down -v`). Reset is a manual developer step limited to `archloom-c1acc` |

Execution command (developer):

```bash
/private/tmp/claude-501/s/501954191030/scratchpad/c2b/bootstrap-isolated.sh
```

API-lifecycle checks (projects, collaborators and roles created through the express-api) and any SQL fixture are reported
separately in `acceptance.md`; a fixture never stands in for an API check.
