# Implementation report — Reusable Redis cache client

- Feature ID / execution unit: 13A.02
- Filename: `02-cache-client.report.md`
- Spec path: `docs/context/feature-specs/13a-redis-caching/02-cache-client.spec.md` (blob `dcf785802afc10c57a44a89fe555e7a8d34915d6`); overview blob `61af89b338c47a1ac9f26fee9e4a2f9075312e14`; 13A.01 spec blob `77e722129a8a1516f03b82feef1304a8ffcc86eb`
- Approved spec commit SHA / approval reference: `fb6f5675464bb74435c06df4517cb801e804c350` (PR #51, merged). Developer authorizations: implementation and local verification, then (2026-12-05, conditional) commit, push, one draft PR and the STRICT review loop. Acceptance and merge not authorized
- Integration branch and base SHA: `dev` at `ba1f83a282c3927fa4d45b31691345028225a441`
- Feature branch / PR: `feature/redis-cache-client` (identical to the base before this work) / draft PR to `dev`; hosted CI and review results for the exact published revision are recorded on the PR, not in this file
- Tested implementation: working tree `edd4fad8e90e76878d2a80658fa6699ba765c3bf` on `ba1f83a`; Git subtree `apps/diagram-service` = `10e8b6b103155a4e44a626189fb5f0669e181893`. Only documentation and evidence text changed after that tree; the subtree is the same in the published revision
- Pipeline: STRICT (`tools/ai-controller/task-policy.mjs`; complexity HIGH, risk HIGH)
- Implementation status: implemented and locally verified; D14, D18 and D20 PARTIAL (below)
- Acceptance: PENDING

## Objective and actual result

A disabled-by-default, resource-bounded Redis cache client owned by the Diagram Service, with typed operations, cache-aside composition and lifecycle integration. No diagram or version route uses it, so **no request is faster** and no performance claim is made. Not done at the time of writing: hosted CI and independent review.

## Files created, modified or deleted

| Path | Change |
|---|---|
| `apps/diagram-service/src/cache/config.ts` | New. Pure parser, default off, isolated-test only |
| `apps/diagram-service/src/cache/client.ts` | New. One managed connection, verification, deadlines, admission, close |
| `apps/diagram-service/src/cache/entry.ts` | New. Keys, versioned envelope, byte limit, TTL jitter |
| `apps/diagram-service/src/cache/cache.ts` | New. Typed `get`/`set`/`del`, `readThrough`, counters, runtime factory |
| `apps/diagram-service/src/cache/{config,entry,cache,transport}.spec.ts` | New. Unit and controlled RESP transport tests |
| `apps/diagram-service/src/cache/redis.integration.spec.ts`, `run-redis-tests.sh` | New. Opt-in real Redis tests and their disposable fixture |
| `apps/diagram-service/src/main.ts` | Create the cache; start it after HTTP listens (not on a listen error); pass it to shutdown |
| `apps/diagram-service/src/shutdown.ts`, `shutdown.spec.ts` | Stop admission on signal; close after HTTP drain, before Prisma disconnect |
| `apps/diagram-service/.env.example` | Commented isolated-test variables |
| `docs/context/architecture.md`, `progress-tracker.md`, `feature-specs/README.md` | Current status |
| `13a-redis-caching/02-cache-client.report.md`, `evidence/02-*` | This report and sanitized evidence |

No change to package manifests, lockfile, Compose, launcher, Project Service, CI, review tooling, routes, stores, workers or approved specifications. `tmp/ai-loop/task.json` is git-ignored.

## Module structure and typed API

```text
createRuntimeCache(env, runtime, log)  -> DiagramCache      // refused config => disabled cache + one fixed diagnostic
DiagramCache: start() stop() close() status() metrics()
  get(resource, validate)            -> hit(value) | miss | bypass(reason)
  set(resource, payload, validate, ttlMs?) -> stored | skipped(invalid|oversized|disabled) | bypass(unavailable|timeout|auth|busy|error)
  del(resource)                      -> deleted(removed) | not-executed(reason) | uncertain(reason)
resource: { kind: 'diagram', projectId, revision } | { kind: 'version', projectId, versionId }
readThrough(cache, resource, validate, load) -> value
```

No raw command, key string, `KEYS`, `SCAN`, flush or script is reachable through this interface. `PING` is the driver's keepalive; `CONFIG GET` is used only for verification.

## Configuration rules

Absent, empty or `off` mode: disabled, no client constructed, other variables ignored. `isolated-test` needs `runtime.test` (`RUN_DATABASE_TESTS=1`, which the existing guard binds to the loopback test database and which never loads `.env.local`), a non-production `NODE_ENV` and database profile, exactly `redis://127.0.0.1:16380`, a 64-hex password, a namespace `[a-z0-9][a-z0-9-]{0,47}` and a 25–500 ms timeout (default 100). The accepted address is deliberately narrower than "any 127.x". Port and password checks are not server identity; the tests separately compare the instance `run_id` with the owned container before writing.

## Connection states and verified readiness

`connecting → ready` only after `AUTH` and `CONFIG GET maxmemory-policy appendonly save maxmemory` return `allkeys-lfu`, `no`, empty and a non-zero limit. `ready → reconnecting` on socket loss; verification repeats. Rejected authentication, a settings mismatch or a refused `CONFIG` → `failed` until restart. `closing → closed` on shutdown. Operations are admitted only when verified; status `ready` never means merely socket-ready. A memory-limit check is an addition to the two settings the spec names.

## node-redis 6.4.0 behaviour (inspected and measured)

Probe: [script](evidence/02-driver-probe.cjs), [output](evidence/02-driver-probe-output.txt).

| Question (R5) | Finding |
|---|---|
| 1 Deadline start | When the command is queued |
| 2 Queued command | Can time out before transmission and is then removed and never sent |
| 3 Sent command | Without `rejectInFlight` no driver timer remains; with it the caller is rejected but the entry stays |
| 4 Late replies | Matched by position and discarded; the next command gets its own reply |
| 5 Retention after caller rejection | Yes, until reply or socket loss |
| 6 Queue limit | Counts queued plus sent-unanswered commands |
| 7 Socket closure | Every pending command rejects |
| 8 Socket inactivity timeout | Drops an idle healthy connection too; writes refresh it; the default strategy would not reconnect after it |
| 9 Replay | None with the offline queue disabled |
| 10 Authentication | `ErrorReply` reaches the reconnect strategy, which can stop for good |

Design that follows: driver `timeout` for queued commands; `rejectInFlight` off, with the caller deadline applied in `client.ts`, so a slot is released exactly when the driver releases the command; protocol RESP2 with `AUTH` as the only handshake command; `pingInterval` 1 s.

## Stalled-connection recovery (R5, D14 PARTIAL)

Method: [probe script and output](evidence/02-transport-measurements.txt) (publication follow-up), running the unchanged `client.ts` against a scripted RESP server.

1. **Inactivity semantics.** node-redis passes `socketTimeout` to `net.Socket#setTimeout` once TCP is connected and destroys the socket on `timeout`. It is not a reply deadline: Node restarts the timer on bytes read and on writes, and its `_onTimeout` also suppresses expiry while a pending write is still progressing. The driver's default reconnect strategy gives up on this error; the strategy in `client.ts` reconnects.
2. **Why the 1 s `PING`.** An idle healthy connection has no traffic and would be destroyed every 2 s and re-verified (probe 02: four connections in 1.7 s at a 500 ms timeout without a ping, one with it).
3. **Bounds shared with the ping.** The driver's limit of 16 counts queued plus unanswered commands, `PING` included, so the driver never retains more than 16. The application counters `pending` and `pendingBytes` do not include it. At saturation one admitted command can therefore be refused as `busy`. At most one ping is outstanding: the next is scheduled only after it settles. A ping refused by a full queue writes nothing.
4. **Can the ping postpone expiry for ever?** Not against a silent server: one unanswered ping is written and no more (measured). Against a replying server the replies restart the timer anyway.
5. **The 34 s figure.** For a server that sends nothing after time t0, only writes restart the timer, at most 16 can follow (the driver limit), and each must come less than 2 s after the previous activity: (16 + 1) × 2 s = 34 s. This is a conservative derivation. The ping is due within 1 s of the last ping reply, which fixes one of the 16 writes early: 1 + 15 × 2 + 2 = 33 s. **Measured** with the adverse schedule (silent right after a ping reply, then one write per 1.98 s): ping at 1.00 s, 15 writes up to 30.71 s, socket destroyed at **32.71 s**, verified ready at 33.21 s (including a deliberate 500 ms `CONFIG` delay). The 16th write was refused `busy`. Event-loop delay is not covered by either figure.
6. **Can the bound be exceeded?** Continuous traffic: no, it reaches the cap sooner (6.5 s at one command per 300 ms). **Partial replies: yes.** A server that sent one byte of a pending reply every 1.5 s still held the connection at 60 s: 16 slots occupied, every new call `busy`; the socket was destroyed 0.63 s after the bytes stopped. **No upper bound exists while bytes keep arriving less than 2 s apart.** Slow reading of writes (64 KiB per 1.5 s, 16 × 1 MiB `SET`) did not extend it in the one configuration tried: the connection had been replaced by the first check at 10 s; other drain rates are not established.
7. **Timers after failure and shutdown.** After terminal authentication failure and terminal mismatch (before and after `close()`), after closing an idle connection and after closing with a ping unanswered (forced at 1.50 s): no command received in the next 2.5 s, no active timer, and the probe process exited by itself.
8. **Readiness after reconnect.** Every new socket starts unverified. With the `CONFIG` reply withheld on the second connection, `get` returned `unavailable`; the server saw `AUTH`, `CONFIG`, then the first `GET`. A mismatch found after a reconnect is terminal (existing test).

**Conclusion and conflict with R5/D14.** Recovery is bounded for a silent or half-open connection and for continuous traffic. It is **not** bounded against a server that keeps delivering partial reply bytes. Callers are still released at their 100 ms deadline and retained work stays at 16 commands, but cache capacity can stay exhausted for as long as the trickle lasts. An alternative (for example destroying the connection when the oldest unanswered command exceeds a maximum age) was **not** introduced; it needs a developer decision. The source comment in `client.ts` describes the silent case only and was left unchanged to keep the tested source.

## Bounds and measurements

[Transport](evidence/02-transport-measurements.txt), [real Redis](evidence/02-redis-integration-output.txt). Local single runs on a laptop, not benchmarks.

| Measurement | Result |
|---|---|
| Burst of 100 with replies withheld | 16 sent, 84 `busy`; after their callers timed out a second burst of 100 was all `busy`; server saw 16 |
| Retained SET payload | ≤16 commands, ≤16 MiB; counted in `status().pendingBytes` |
| 16 × 1 MiB SET into a non-reading server | 2–3 written and retained, the rest removed unwritten and never sent (varies with socket buffers) |
| 100 ms deadline, command sent | Caller released after 101–102 ms |
| Timed-out SET and DEL | Both later ran on the server; each sent exactly once |
| Offline operation | Bypass in under 1 ms |
| Withheld `AUTH` / `CONFIG` reply | Retried after about 2.1 s / 3.0 s |
| Silent server, adverse write schedule | Socket destroyed 32.71 s after the last reply byte |
| Server trickling one reply byte per 1.5 s | Not destroyed within 60 s; 16 slots held |
| Frozen real server (`docker pause`) | Callers released at the deadline, 16 slots freed 2.0 s after the burst, ready 20 ms after unpause |
| Close: reply pending 30 ms / never | About 133 ms graceful / 1.50 s forced |
| Real Redis `PTTL` | Inside 48–60 s and 240–300 s; a hit did not extend it |
| 1 MiB entry SET then GET | 45 ms and 110 ms in two runs |

The deadline is a JavaScript timer: a blocked event loop delays it. The ping counts against the driver's limit of 16, so at saturation one admitted command can be refused as `busy`.

## Serialization and cache-aside

Envelope `{ v: 1, kind, projectId, revision | versionId, payload }`, validated with the caller's validator on write and on read. Values JSON would drop or rewrite (`undefined`, non-finite numbers, `BigInt`, functions, symbols, sparse arrays, class instances, `toJSON`, cycles) are refused. The 1 MiB limit is on UTF-8 bytes of the whole envelope. `readThrough` loads once on anything but a hit, propagates loader errors, and writes after `miss`, `invalid`, `oversized` or `error`, but not after `disabled`, `unavailable`, `busy`, `auth` or `timeout`.

**Reply size is not bounded at the transport.** The 1 MiB envelope check runs only after node-redis has received, buffered and decoded the whole reply, so it limits what is accepted, not the memory a reply can use. Anyone able to write to the cache could store a value up to the server's memory limit (64 MiB in the approved infrastructure).

**Prerequisite for Feature 13A.03:** settle a response-size bound before any actual diagram data is cached. No solution is implemented here.

## Observability

Process-local counters: hits, misses, read bypasses, timeouts, busy, invalid, oversized, write failures, reconnect attempts. Log lines are fixed strings (state, failure class), identical lines at most once per 30 s, so a repeated transition may not be re-logged; `status()` is always current. Tests with synthetic markers confirm no key, project ID, payload, password, endpoint or driver message is logged. No endpoint added.

## Startup and shutdown

[Built-service smoke](evidence/02-startup-shutdown-smoke-output.txt), isolated-test mode against an unused database port: disabled, credential-only, Redis offline, ordinary-runtime refusal, wrong port and Redis ready all listened, returned the same `/health` 503, and exited 0 on SIGTERM within 45 ms. Only the ready case opened a connection, to 16380; the service wrote no key. Health 200 was not exercised in the smoke. A separate check with the cache enabled and the HTTP port already taken exited instead of staying alive. Shutdown order and cache-close failure are covered in `shutdown.spec.ts`.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | Baseline equals branch, PR #51 merged, three blobs match, STRICT |
| D2 | PASS | `config.spec.ts`; smoke: no peer connection when disabled, credential-only or refused |
| D3 | PASS | `config.spec.ts` endpoint, credential, namespace, timeout and sanitized errors |
| D4 | PASS | Integration `beforeAll` identity check (label, image, `run_id`, empty keyspace); mismatch tests; only 16380 used |
| D5 | PASS | Repeated `start()` gives one connection (transport) |
| D6 | PASS | Smoke `redis-offline`; transport offline start |
| D7 | PASS | Real Redis miss, `SET … PX`, hit, exact `DEL` |
| D8 | PASS | `entry.spec.ts`; real Redis altered, mismatched and wrong-type entries |
| D9 | PASS | ASCII, 3-byte and 4-byte boundary; TTL rejection and jitter bounds; real 1 MiB entry |
| D10 | PASS | Offline bypass; socket drop and real `CLIENT KILL` / restart reconnect |
| D11 | PASS | `WRONGPASS`, no-password server, four settings mismatches, refused `CONFIG`, mismatch after reconnect; one connection each; real wrong password: one connection received |
| D12 | PASS | Queued and sent deadlines, late replies, uncertain write and delete, no retry |
| D13 | PASS | Burst of 100 (controlled and real); retention and byte counters |
| D14 | **PARTIAL** | Quiet, saturated, steady-traffic, handshake, `docker pause` and adverse silent stalls recover (32.71 s measured, 34 s derived upper bound). A server trickling partial replies is not recovered while it continues; slots stay exhausted |
| D15 | PASS | `cache.spec.ts` for every bypass reason; real repair of a bad entry |
| D16 | PASS | Graceful, repeated, forced, connecting and unstarted close; shutdown order and Prisma disconnect after cache failure |
| D17 | PASS | Counters and log sanitization assertions |
| D18 | **PARTIAL** | Typecheck, lint, build, unit and integration runs pass and routes are unchanged, but one of 11 database-profile runs failed in the unchanged `access-client.spec.ts`; the same failure is reproduced from a latent defect in unchanged `access-client.ts` |
| D19 | PASS | Before/after container identities identical; fixtures removed |
| D20 | **PARTIAL** | Local scope, policy and secret scan pass; hosted CI and independent review had not run when this file was written (results on the PR) |
| D21 | PASS | This report, architecture, index, tracker |

Visual DoD: not applicable.

## Verification

Node v22.23.2. Dependencies installed in the new worktree with `npm ci` from the existing lockfile.

| Check | Command | Result |
|---|---|---|
| TypeScript | `nx run diagram-service:typecheck --skip-nx-cache` | PASS |
| ESLint | `nx run diagram-service:lint --skip-nx-cache` | PASS, no warnings |
| Build | `nx run diagram-service:build --skip-nx-cache` | PASS |
| Unit, default profile | `nx run diagram-service:test --skip-nx-cache` | PASS: 418 passed, 63 skipped (opt-in integration) of 481 |
| Isolated database profile | `.env.test.local` and `.env.cleanup.test.local` loaded into the process, `RUN_DATABASE_TESTS=1 jest --config apps/diagram-service/jest.config.cts --runInBand` | 11 full runs: 10 PASS (473 passed, 8 real-Redis tests skipped, 481 total), 1 FAIL (472 passed, 1 timeout; see below) |
| Real Redis | `bash apps/diagram-service/src/cache/run-redis-tests.sh` | PASS 8/8, Redis 8.2.11 |
| Cache and shutdown, open handles | `jest … --detectOpenHandles --testPathPatterns="src/cache/\|shutdown"` | PASS 54 passed, 8 skipped; no handle reported |
| CI selector / pipeline policy | `node --test tools/ci/select-projects.test.mjs` / `tools/ai-controller/task-policy.test.mjs` | PASS 6/6, 22/22 |
| Task policy on the actual diff | `task-policy.mjs check tmp/ai-loop/task.json ba1f83a <tree>` | PASS, `DIFF CONFIRMED: STRICT`; no protected specification, manifest, lockfile, Compose, CI or tooling path in the diff |
| Diff whitespace | `git diff --check` on the same tree | PASS |
| Secret scan | gitleaks 8.30.0 built from the CI-pinned module; positive control; snapshot of the tree | PASS: control detected (exit 17); tree snapshot and changed files, no leaks. PR commit-range scan NOT RUN (no commit) |
| CI-selected dependent `next-app` (selector: `diagram-service`, `next-app`) | lint; unit tests with `--ci` excluding integration; build with synthetic Clerk values | PASS; 310/310; build PASS (its rewrite of `next-env.d.ts` was reverted) |
| Publication follow-up: cache and shutdown specs ordered before `access-client.spec.ts` | `jest --runInBand` with a scratch sequencer and observation setup | PASS 3/3 runs, 98 passed, 8 skipped each |
| Publication follow-up: unchanged `access-client.spec.ts` with forced garbage collection | `jest -t "default deadline"` with a scratch setup file | FAIL as reproduction: same test, same 5 s timeout; the "no response headers" case passed |
| Chrome DevTools MCP | — | NOT RUN: no browser-reachable change |

## Intermittent failure (D18)

**Original run, preserved** (database profile, first full run with the new tests): `Test Suites: 1 failed, 1 skipped, 20 passed, 21 of 22 total`; `Tests: 1 failed, 8 skipped, 472 passed, 481 total`; `access-client.spec.ts (8.119 s)`, "applies the 2 s default deadline to a body that never ends", `thrown: "Exceeded timeout of 5000 ms for a test."`. It did not recur in the 10 other database-profile runs with the new tests, in 4 runs of that profile without the cache specs, in 5 runs of the file alone, or in the default-profile runs.

**Reproduction** ([scripts and output](evidence/02-transport-measurements.txt)), unchanged `access-client.ts`, a server that sends headers and `{` and never ends, Node 22.23.2:

| Case | Result |
|---|---|
| Standalone, no forced garbage collection, 10 calls | 9 returned `UNAVAILABLE` at about 2.0 s, 1 still pending at 5 s |
| Standalone, forced collection every 100 ms, 10 calls | 10 of 10 still pending at 5 s |
| Control: no response headers, forced collection, 10 calls | 10 of 10 `UNAVAILABLE` at about 2.0 s |
| Forced collection, one call observed to the end | `UNAVAILABLE` after 301.6 s |
| Unchanged spec under Jest with forced collection | Same test fails with the same message |

So the 2 s deadline in `resolveDiagramAccess` can fail to interrupt a response body that has started: a latent defect in unchanged production code, dependent on garbage-collection timing. It still fails closed, but a request can be held far beyond its deadline. The mechanism (the abort signal no longer reaching the body stream inside Node's bundled `fetch`) is an inference, not verified.

| Checked | Finding |
|---|---|
| Needs the cache code, other tests or test order | No: reproduced standalone. Cache specs ordered first: 3/3 passed |
| Timer or socket leakage from cache specs | None observed after any cache or shutdown file; the earlier `--detectOpenHandles` run reported none |
| Unhandled rejections | None observed or reported |
| Event-loop delay | Not needed to reproduce: the probe's own 5 s timer fired on time. Maximum delay in `access-client.spec.ts` about 0.41 s (that file busy-waits on purpose) |
| Cause of the original run | Consistent with this defect, **not proven**: that run was not instrumented. Whether the added tests change how often it occurs is not established. Load averages during follow-up work ranged from about 20 to 136; load is not claimed as the cause |

No test, timeout or `access-client.ts` was changed. A fix is outside this unit. `reconciliation.ts` and the Notification Service `app-origin.ts` also use `AbortSignal.timeout`; they were not examined.

## Isolated database use

The isolated database tests ran against `archloom_diagrams_test` with its restricted roles on the local PostgreSQL server and, as documented in the service README, leave synthetic rows there. `archloom_diagrams` was not used. No migration or grant.

## Infrastructure isolation

Ordinary containers `nx-learning-redis-1` (6379), `nx-learning-redis-cache-1` (6380), `postgres-1` and `kafka-1`: ID, image, start time, restart count, Compose config hash, ports, mounts and networks identical before and after; volume, network and container sets identical. The ordinary cache password was not read and neither ordinary Redis was connected to. Test fixtures (`archloom-13a02-cache-test`, `archloom-13a02-cache-smoke`: own name and label, 16380, tmpfs, default bridge network, generated password held only in process and container environment) were removed. The demo stack on 4310/3911/3913 was not touched.

## Architecture, security and deviations

- Reused patterns, not imports, from the Project Service Redis client; `withDeadline` reused from `service.ts`.
- Added beyond the letter of the spec: non-zero `maxmemory` check; refusal under production `NODE_ENV` or a non-local database profile; do not start the cache if HTTP failed to listen.
- Pre-existing and unchanged: the listen callback logs "listening" even when the port is taken.
- Corrections during development (not review rounds): test fixture replied out of order for a withheld reply; `close()` now waits one tick so rejected commands release their slots before it reports `closed`.

## Remaining issues and limitations

- D14: no recovery bound while a server trickles partial replies; needs a developer decision (accept for this disabled client, or approve an alternative).
- D18: latent deadline defect in unchanged `access-client.ts`; needs a developer decision and its own unit if fixed.
- D20: hosted CI and independent review results are on the PR; developer acceptance pending.
- 13A.03 prerequisite: no transport-level bound on reply size.
- Silent-stall recovery up to about 33 s in the worst measured schedule (34 s derived upper bound).
- A 1 MiB entry can approach the 100 ms deadline; measure in 13A.03/13A.06.
- Namespace-per-database-incarnation provisioning is 13A.03.
- CI excludes `*.integration.spec.*`, so the real Redis tests are local evidence only.
- Existing launcher-test timing instability unchanged; launcher tests not run or modified.

## Documentation and handoff

- Tracker rows updated: current unit, row 13A, section 3Q.
- Next proposed unit: none until 13A.02 is reviewed, accepted and merged.
- Ready for technical review: YES
- Developer acceptance / merge authorization: PENDING
- Correction rounds used: 0 of 3 (new unit)
