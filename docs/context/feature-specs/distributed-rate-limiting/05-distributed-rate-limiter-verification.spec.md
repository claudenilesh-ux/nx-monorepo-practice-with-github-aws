# Feature 12B.05 — Distributed Verification

**Status:** Implemented and locally accepted 2026-12-02 (tracker 3H and 3H-2): D1–D9 PASS including the developer-approved restart-safety quarantine gate. 12B.06 not started.
**Depends on:** `overview.md`, accepted local 12B.01–04 implementation.

## 1. Objective

Prove that two actual Project Service processes enforce one shared recipient-lookup quota and recover safely from Redis failures. Preserve existing infrastructure and data.

## 2. Architecture

```text
Same authenticated Owner --> Express A (isolated test port)
                         --> Express B (isolated test port)
Both Express processes   --> same Redis server and limiter namespace
Both Express processes   --> same approved isolated Project DB
```

No load balancer or additional microservice is required. Use the actual HTTP route `POST /api/projects/:id/collaborators` with synthetic non-eligible recipient inputs that reach the limiter but cannot create grants. A downstream 422 may establish admission when confirmed by the response contract and Redis evidence.

## 3. Requirements

- Inspect branch, HEAD, working tree, approved specifications and tracker. Reuse existing evidence; verify actual ports, database identity, Redis identity and process IDs. Do not run concurrent Prisma generation/builds.
- Before tests, rotate the exposed local Redis password **only with explicit developer approval**. Use existing ignored configuration, coordinated Redis recreation and client restart/reconnection as required; preserve the named volume. Verify old credentials rejected and new credentials accepted without logging either. Do not expose tokens or credentials in commands, errors or reports. If approval is absent, record the security gate and defer credential-dependent distributed acceptance.
- Start two independently running Express processes using existing managed client and real Clerk development sessions. Use approved isolated browser MCP fallback when necessary; sanitize all network evidence. Use mock email mode and isolated synthetic fixtures. No new grants, events or real emails during quota tests.
- Use the verified isolated test database (`archloom_test`, runtime role `archloom_project_test`) or another explicitly approved isolated fixture environment. Verify actual connection identity before writes. Use a dedicated synthetic owner/key and ensure no other process consumes its quota. Never clear unrelated limiter keys.
- Alternate requests across both processes: prove exactly 10 admissions in one rolling 60-second window and 429 for subsequent eligible requests. Repeat with a concurrent burst across both processes (e.g. 25 requests), using a fresh test window/owner. Verify actual HTTP responses, unique sorted-set members, Retry-After rounding, and no downstream lookup/write on denied requests using existing focused instrumentation/evidence.
- Verify owner isolation, shared quota across projects, and rolling-window recovery; reuse 12B.03/04 evidence where unchanged. Restart one Express process and demonstrate that its restart does not reset the shared quota.
- During a controlled Redis outage, verify both processes return 503 for eligible recipient lookups and unrelated authenticated reads return 200. Restore Redis and verify both clients reconnect on the same PIDs, with no unsafe command retry or local fallback.
- Verify controlled Redis restart preserves recent persisted quota. Distinguish graceful restart from abrupt crash and acknowledge AOF everysec may lose recent acknowledged writes.
- Perform abrupt Redis crash/recovery testing only against a dedicated disposable Redis instance with equivalent version, AOF and memory settings, separate port/volume and isolated test processes; never kill or corrupt the normal development Redis instance. Explicitly verify the target before SIGKILL. Record actual results, including whether recent acknowledged reservations were lost. A successful sample does not establish zero-loss durability.
- Restart safety: demonstrate or design a conservative fail-closed recovery mechanism that prevents fresh admission while prior quota may be uncertain (e.g. a full 60-second quarantine after a potentially state-losing Redis restart). A process-local reconnect delay alone is insufficient because new replicas may join or reconnect at different times. Identify a shared reliable recovery gate, startup/restart detection, and clock assumptions. If the approved architecture cannot guarantee this, report the gap and propose a minimal design for approval before implementing any new mechanism. Do not silently change persistence settings or claim strict crash safety based on a single test. Keep restart safety OPEN if unresolved.
- Verify TTL cleanup and bounded per-owner sorted sets. Do not stress the shared development Redis to OOM; use disposable Redis if needed. Restore original service state and remove only test-owned resources.

## 4. Files

- Existing focused Redis/project integration tests or a minimal distributed verification harness, only as necessary.
- `docs/context/progress-tracker.md` — update existing Feature 12B rows with actual evidence and blockers.
- Existing architecture documentation — record confirmed distributed behavior and restart limitations.

No new dependency or unrelated refactoring. Report any necessary production code change for approval before implementing it. Preserve all existing changes.

## 5. Definition of Done

- [x] D1 — Exposed local Redis credential rotated with approval; old credential rejected, new credential works, existing volume preserved.
- [x] D2 — Two actual Express PIDs verified against same Redis and isolated test DB; real authenticated HTTP requests on both.
- [x] D3 — Combined sequential requests enforce exactly 10 admissions per owner/window, correct 429 and Retry-After.
- [x] D4 — Concurrent requests across both processes cannot exceed quota; independent owners and across-project scope preserved.
- [x] D5 — Rolling expiry restores quota; Express-only restart does not reset it.
- [x] D6 — Redis outage returns 503 on both instances, unrelated authenticated reads succeed, same-process clients recover.
- [x] D7 — Graceful persistence and isolated abrupt-crash evidence recorded; strict restart safety verified or explicitly OPEN pending approved remediation.
- [x] D8 — TTL/bounded state, denied-request side-effect protection and fixture cleanup verified; existing infrastructure preserved.
- [x] D9 — Relevant focused tests and `git diff --check` pass; tracker and architecture updated with actual results.

Report PASS / FAIL / BLOCKED / NOT RUN / explicitly approved DEFERRED per check. D7 is not PASS merely because a crash sample retained its keys; it passes through the quarantine gate (5A). Do not close Feature 12B if mandatory restart-safety evidence is missing.

## 5A. Approved remediation: restart-safety quarantine gate

Approved by the developer after the first run found no restart detection (a state-losing Redis restart let one owner use 2x the limit). Implemented inside the existing Lua script: persistent per-scope gate hash `archloom:ratelimit-gate:<scope>` `{run_id, until}`; a missing gate or different Redis `run_id` quarantines every decision for one full window (60 s) from first detection, shared by all Express instances because it lives in Redis; the gate is written only on detection (denied calls never extend it) and never expires; quarantine returns 503 `RATE_LIMIT_UNAVAILABLE` plus `Retry-After`; unreadable `run_id`/gate or any Redis error fails closed. Detects a Redis restart or lost gate, **not** loss of one limiter key while Redis runs. Assumptions: single node, Redis `TIME` not stepped back, `noeviction`. Verified items 1–10 (graceful restart, state-losing restart, concurrent A/B, missing gate, repeated restarts, recovery after 60 s, no extension, Retry-After, 68 regression/new tests, latency +20 µs server-side): tracker 3H-2.

## 6. Out of scope

Caching, AWS, production HA, Redis Cluster/Sentinel, load balancers, UI redesign, CORS changes, broad Kafka/SMTP retesting and unrelated cleanup. No real emails, destructive volume operations, database resets, commits or pushes. Stop after 12B.05; do not begin 12B.06 automatically.
