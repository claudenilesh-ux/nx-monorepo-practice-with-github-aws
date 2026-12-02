# Feature 12A.01 — Kafka Infrastructure

**Status:** Draft for approval — infrastructure only.
**Depends on:** `overview.md` (dedicated broker approved).

## 1. Objective

Run a dedicated local Kafka broker for Archloom using the existing Docker Compose project. Preserve PostgreSQL and its data.

## 2. Architecture

```text
Mac / Node.js clients --> 127.0.0.1:9092 --> Kafka (KRaft)
Docker-network clients --> kafka:29092 --> same Kafka broker
PostgreSQL (existing) --> 127.0.0.1:5432 (unchanged)
```

## 3. Requirements

- Verify port 9092 is still free; learning containers/volumes have been removed.
- Reuse the installed Apache Kafka image if compatible; verify and pin its actual tag (previously observed `apache/kafka:4.2.2`). No new dependency without approval.
- Use single-node KRaft broker/controller, optional Compose profile `notifications` and dedicated named volume `archloom-kafka-data` (proposed names).
- Bind external listener to `127.0.0.1:9092`; advertise that host address. Advertise internal listener as `kafka:29092` on the Compose network. Do not publish internal/controller ports to the host.
- Configure stable cluster identity, persistent log directory, single-node internal topic replication settings, health check and graceful startup/shutdown. Verify image-specific configuration before execution.
- Disable automatic topic creation; provision explicitly after broker readiness:

| Topic | Partitions | Replication | Retention |
|---|---:|---:|---|
| `archloom.project-access-granted.v1` | 3 | 1 | 7 days |
| `archloom.project-access-granted.dlt.v1` | 3 | 1 | 30 days (proposed) |

- These are local-only settings, not production HA/security. Keep event contract and production topology for later units.
- Use a separate disposable smoke-test topic (not the business topics) for synthetic producer/consumer and persistence checks; delete only that test topic after verification.

## 4. Files

- `compose.yaml` — add Kafka profile/service/volume only; keep existing PostgreSQL configuration intact.
- Relevant existing local infrastructure documentation — record exact startup, shutdown, topic provisioning and verification commands.

Repository: existing Nx workspace, expected branch `dev`. Check branch, HEAD and `git status --short` first. Preserve existing changes. Proposed names/settings above require approval before implementation.

## 5. Out of scope

Notification Service scaffolding, Prisma/database creation, sharing changes, event schema, app startup-script changes, email, Redis, AWS and unrelated cleanup. No changes to existing PostgreSQL volume `nx-learning_postgres-data`. Never run `docker compose down -v` or volume prune.

## 6. Definition of Done

- [ ] Verify port/image; validate Compose using existing env-file configuration without exposing secrets.
- [ ] Start only Kafka and verify broker health/readiness; list/describe both business topics and confirm configuration.
- [ ] Prove host and Docker-network connectivity with synthetic producer/consumer messages.
- [ ] Recreate only Kafka container; verify smoke-test message and topics persist in named volume.
- [ ] Remove only disposable smoke-test topic; verify PostgreSQL container remains healthy and its original volume mount is unchanged.
- [ ] Record exact commands, results, changed files, limitations and PASS/FAIL/BLOCKED; run `git diff --check`.

Browser verification: N/A (infrastructure only). No real emails, paid calls, database mutations or unauthorized commits. Stop on conflicts; do not invent workarounds.
