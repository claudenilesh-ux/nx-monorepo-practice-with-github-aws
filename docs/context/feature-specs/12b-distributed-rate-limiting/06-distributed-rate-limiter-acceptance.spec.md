# Feature 12B.06 — Final Local Acceptance

**Status:** DONE - local acceptance 2026-12-02 (tracker 3I and 3I-2). D1-D8 PASS after the developer-approved G1 (`#!lua` memory protection) and G2 (test import) corrections. Production-only limitations remain recorded and OPEN. Feature 13 not started.
**Depends on:** `overview.md`, local implementation and reported verification of 12B.01–05 and 12B.02A.

## 1. Objective

Close Feature 12B for local development after reconciling the original acceptance requirements with actual evidence. Preserve the existing Redis-backed recipient lookup contract and restart-safety gate. No new product functionality.

## 2. Accepted architecture

```text
Authenticated owner --> Project Service A / B --> shared Redis
    --> atomic restart gate --> atomic rolling-window check
    --> admitted: existing Clerk recipient lookup / business logic
    --> quota denied: 429 + Retry-After
    --> quarantine: 503 + Retry-After
    --> other Redis failure: 503 (no Retry-After)
```

10 eligible lookups per owner per rolling 60 seconds, across projects. Invalid/unauthorized calls do not consume quota. No local fallback or automatic command retry. PostgreSQL remains authoritative for permissions. A missing gate or changed Redis run_id starts a full 60-second quarantine on first detection; denied calls do not extend it. Corrupt gate or missing run_id fails closed. The gate is persistent per scope; owner request keys expire after the last accepted request.

## 3. Requirements

- Inspect branch, HEAD, working tree, actual unit specs and tracker. Map the parent acceptance requirements to existing evidence, including the original 12B.05 D1–D9 and the restart-gate verification matrix. Do not repeat successful checks merely to produce fresh logs.
- Confirm the exposed local Redis password was rotated with approval: old credential rejected, new accepted, original volume preserved. Reuse sanitized evidence if already completed; otherwise keep security closure OPEN and request authorization for rotation. Never print credentials, session tokens, cookies or raw network headers. Do not imply transcript content was deleted.
- Confirm the two actual Express processes, authenticated HTTP quota tests, owner/project isolation, Express-only restart, outage/reconnection, quarantine, cleanup and unchanged downstream side effects have supporting evidence. Run only genuinely missing checks with isolated fixtures and mock email.
- Record the full default test run as 100 PASS / 1 FAIL until resolved or explicitly deferred. Inspect the notification-runtime RSA-generation timeout using focused reproduction; do not weaken assertions, blanket-increase timeouts, or alter unrelated production code. Reuse the 68 Redis tests, typecheck, lint, build and diff results where still applicable. Run one final affected regression check if changes require it; distinguish skipped tests from passes.
- Confirm bounded owner state, finite gate scope count, noeviction, configured memory limit, and fail-closed handling of Redis write errors. Use existing injected error evidence where sufficient; if actual OOM testing is necessary, use a disposable Redis instance only. Record actual versus simulated evidence. No destructive operations against the development stack.
- Record single-node and reliable wall-clock assumptions (both backward and forward clock adjustments can affect a wall-clock limiter), inability to detect individual owner-key loss without gate loss/restart, and the availability cost of quarantine. Host power loss and production HA are not established by local restart tests. Do not claim unconditional crash safety.
- Reconcile the launcher runtime and dedicated MCP smoke status against the latest tracker. Use the approved isolated chrome-devtools-viva fallback for browser checks if necessary. Dedicated archloom-browser smoke and production-only hardening may remain separately OPEN or explicitly deferred, not silently PASS. CORS Retry-After exposure is a known deferred UI limitation; no change here.
- Verify final diff preserves unrelated changes and contains no credentials; document exact runtime startup/shutdown commands and cloud-profile 503 behaviour. Use mock email; no real sends. Update existing tracker, overview and canonical architecture docs without creating a second tracker.

## 4. Files

- `docs/context/feature-specs/12b-distributed-rate-limiting/06-distributed-rate-limiter-acceptance.spec.md` — final checklist/status.
- `docs/context/feature-specs/12b-distributed-rate-limiting/overview.md` — reconcile approved restart-safety contract and final scope.
- `docs/context/progress-tracker.md` — concise evidence mapping and remaining gates.
- Existing architecture/README documentation, only where stale.
- Existing focused tests only when justified and authorized; report any necessary scope change before implementation.

## 5. Definition of Done

- [x] D1 — All parent acceptance requirements mapped to actual evidence; original unit specs and gate decisions reconciled.
- [x] D2 — Credential rotation and secret-safe verification confirmed.
- [x] D3 — Distributed authenticated quota, authorization order, side-effect protection and owner/project isolation supported by evidence.
- [x] D4 — Outage, reconnect, rolling expiry, Express restart and Redis restart quarantine evidence confirmed.
- [x] D5 — Memory/TTL safeguards, cleanup and unchanged unrelated functionality confirmed; limitations recorded.
- [x] D6 — Relevant tests, lint, typecheck, build and git diff checks reconciled; known failing test resolved or explicitly deferred by developer, with actual status retained.
- [x] D7 — Local launcher/browser workflow status and remaining production/security limitations recorded; no unsupported PASS claims.
- [x] D8 — Final documentation and tracker updated; no secrets or unrelated changes; developer acceptance requested.

Use PASS / FAIL / BLOCKED / NOT RUN / explicitly approved DEFERRED. Report any missing mandatory evidence before closure. Do not treat a known failing suite as green. Feature 12B may be marked DONE (local scope) only after mandatory gates pass and any deferrals are explicitly accepted.

## 6. Out of scope

Feature 13, caching, AWS, production HA, Redis Cluster/Sentinel, CORS/UI changes, broad Kafka/SMTP retesting, unrelated refactoring. No real emails, database resets, volume removal, commits or pushes. Stop after final acceptance report; do not start Feature 13 automatically.
