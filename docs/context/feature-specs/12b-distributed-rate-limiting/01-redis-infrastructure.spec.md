# Feature 12B.01 — Redis Infrastructure

**Status:** Ready for implementation — infrastructure only.
**Depends on:** `overview.md` (Redis architecture approved).

## 1. Objective

Run a dedicated local Redis server for Archloom using the existing Docker Compose project. Preserve PostgreSQL, Kafka and their existing data.

## 2. Architecture

```text
Mac / Node.js clients --> 127.0.0.1:6379 --> Redis
Docker-network clients --> redis:6379 --> same Redis

Redis --> dedicated persistent volume (/data)

PostgreSQL --> 127.0.0.1:5432 (unchanged)
Kafka      --> 127.0.0.1:9092 (unchanged)
```

Project Service integration is reserved for Unit 12B.02.

## 3. Requirements

- Verify port 6379 availability. Do not stop unrelated containers to resolve conflicts.
- Use the official Redis 8.2 image; verify and pin its supported patch version and machine compatibility before installation.
- Add a single Redis service to the existing Docker Compose project with a dedicated named volume `archloom-redis-data`, mounted at `/data` (proposed name).
- Bind the host port only to `127.0.0.1:6379`. Preserve existing Compose networking conventions.
- Require authenticated Redis access. Follow existing protected environment configuration rules. No hardcoded credentials, insecure defaults or secret exposure.
- Configure persistence, memory management and authenticated PING health checks.

| Configuration    | Value                          |
| ---------------- | ------------------------------ |
| Port             | 6379                           |
| appendonly       | yes                            |
| appendfsync      | everysec                       |
| maxmemory        | 128mb (proposed local default) |
| maxmemory-policy | noeviction                     |
| Data directory   | /data                          |

- Allow sufficient memory headroom for persistence and Redis overhead.
- Preserve existing unified launcher behaviour. Redis may start independently in this unit.
- Use uniquely named synthetic keys under `archloom:learning:*` for connectivity, expiration and persistence checks.
- Remove only the synthetic keys created by these checks.

These are local-development settings, not production HA or durability guarantees.

## 4. Files

- `compose.yaml` — add Redis service and dedicated volume; preserve existing services.
- Existing configuration templates or dedicated Redis configuration file, only where required.
- Existing infrastructure documentation — record startup, shutdown, secure CLI access and verification commands.
- `docs/context/progress-tracker.md` — record current unit and actual acceptance evidence.

Repository: existing Nx workspace, expected branch `dev`. Check branch, HEAD and `git status --short` first. Preserve existing changes.

## 5. Out of scope

Node-redis installation, application client integration, launcher changes, Lua scripts, rate-limiter replacement, caching, UI changes, AWS and unrelated cleanup.

No modifications to existing PostgreSQL or Kafka volumes. Never run `docker compose down -v`, volume prune, FLUSHALL or FLUSHDB.

## 6. Definition of Done

- [ ] Verify port and pinned image; validate Compose configuration without exposing secrets.
- [ ] Start only Redis; verify container health, actual version and loopback-only port binding.
- [ ] Verify authenticated PING returns PONG and unauthenticated data commands are rejected.
- [ ] Verify SET, GET, EXISTS, INCR and DEL using synthetic keys.
- [ ] Verify EXPIRE, TTL and automatic key expiration.
- [ ] Verify actual AOF, appendfsync, maxmemory and noeviction settings.
- [ ] Verify the dedicated named volume and synthetic key persistence across a controlled Redis-only container recreation.
- [ ] Remove only synthetic test keys; confirm PostgreSQL and Kafka health and original volume mounts are preserved.
- [ ] Confirm existing application health and authorized read-only smoke checks where available.
- [ ] Record exact commands, results, changed files and limitations; run `git diff --check`.
- [ ] Update the existing progress tracker and infrastructure documentation.

Browser visual verification: N/A (infrastructure only).

No real emails, paid calls, database mutations or unauthorized commits. Report PASS/FAIL/BLOCKED/NOT RUN for acceptance checks. Stop on genuine security or architecture conflicts; do not invent workarounds.
