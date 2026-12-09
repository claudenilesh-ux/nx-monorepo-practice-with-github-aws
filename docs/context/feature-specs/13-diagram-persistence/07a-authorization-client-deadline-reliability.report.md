# Implementation report — Authorization client deadline reliability

- Feature ID / execution unit: 13.07a
- Filename: `07a-authorization-client-deadline-reliability.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/07a-authorization-client-deadline-reliability.spec.md`
- Approved spec commit SHA / approval reference: `fcb8f293fecea8c7461788ebe17cc4cdd058b792` (blob `da2338d07704b6b05421ec8e9ed2d2d42ad640ca`), PR #54 merged `a7e59d6f938f447b9ac59b95e888b1553dca8f00`
- Integration branch and base SHA: originally `dev` at `e15fb63c2fc41e5ab5c9883bbfae44af02b2dd4e` (PR #53 merged); ported 2026-12-09 to `dev` at `2a07844e1c825bb49a1fcd283da28d873f64ef61` (PR #56 merged, which moved the client to `libs/service-auth` in `900caea`)
- Feature branch / PR: `fix/service-auth-access-deadline` (fresh from `origin/dev` `2a07844`), implementation `6a70547`; pushed with developer approval 2026-12-09, PR #57 against `dev`. The original uncommitted tree on `fix/diagram-access-deadline` (worktree `nx-learning-1307a`, base `e15fb63`) is superseded and left untouched
- Tested implementation SHA (or exact tested tree/diff before commit): base `2a07844` plus the ported tree, committed unchanged; `libs/service-auth/src/access-client.ts` blob `31337dcbb98def46367e55140028c7932ee18642`, `apps/diagram-service/src/access-client.spec.ts` blob `2b5a1bd6b6365781ad46605b103a07c2b7db6706` (identical to the original); verified 2026-12-09 with worktree-local dependencies (`npm ci`, lockfile unchanged). Original verification: base `e15fb63`, `access-client.ts` blob `02c17aac7149b0d456043f69fd9aa959ec674c49`, 2026-12-07
- Report-only commit, if applicable: none
- Implementation status: COMPLETE locally (D15 isolated-database suites PASS on a disposable PostgreSQL instance, 2026-12-09); hosted CI PASS on PR #57 (run 48268964395: Quality checks, Secret scan, Archloom CI gate; CodeRabbit skipped, non-default base); independent STRICT review pending
- Acceptance: PENDING

## Port to `libs/service-auth` (2026-12-09)

`900caea` (V2.03 unit 03, T1) extracted the client into `libs/service-auth/src/access-client.ts` as `resolveServiceAccess(request, { url, sign, timeoutMs })`; the Diagram Service keeps `resolveDiagramAccess` as a one-line wrapper and tutor-service uses the same function. The developer approved the port into the shared library as decision D5 (2026-12-09); it therefore changes tutor-service's access check too (same function, same outcomes). The fix was applied to the library unchanged in substance: `url()` and `sign()` replace the former inline `assertAccessUrl` and `signDiagramToken` calls inside the owned deadline. The 68-test `access-client.spec.ts` was copied byte for byte (same blob) and exercises the library through the wrapper.

| Check (2026-12-09, Node v22.23.2) | Result |
|---|---|
| New tests against the unchanged library (`origin/dev` blob restored temporarily, ported blob re-verified afterwards) | 18 failed, 50 passed of 68 |
| Same tests against the ported library | 68 passed |
| `nx run-many -t typecheck lint build test -p diagram-service tutor-service service-auth next-app --skip-nx-cache` | all PASS (lint 0 errors, warnings only); diagram-service 426 passed / 63 skipped (no DB), tutor-service 33 passed, next-app 366 passed. next-app build first failed on the missing `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in the fresh worktree; rerun with the CI's synthetic build-only values (`tools/ci/verify.sh`) PASS |
| D15 database profile: `RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand` against a disposable instance | 21 of 21 suites, 489 of 489 tests, 0 skipped (includes `diagram-store`, `version-history`, `board-store` and `database-isolation` integration suites) |
| Probe matrix on an esbuild bundle of the ported client (`access-client-measurements.txt`, final block) | stalled/drip/no-headers, with and without GC: UNAVAILABLE 1999-2005 ms; oversize 4-34 ms; late reply UNAVAILABLE; 20 concurrent 1999-2004 ms; server closures equal requests in every case; 0 unhandled rejections; healthy follow-ups ALLOWED |
| `git diff --check` | clean |
| gitleaks v8.30.0 (built offline from the local Go module cache with the CI version string; CI config and flags) | negative control exit 0, positive control exit 17; snapshot of every tracked and new file on the branch: no leaks found |

Disposable D15 instance: container `archloom-1307a-d15` (`postgres:17`, data on tmpfs, `127.0.0.1:55433` only), administrator `archloom_local`, roles `archloom_diagrams_test` and `archloom_diagrams_cleanup_test` with fresh generated passwords kept outside the repository, provisioned with the README SQL plus `REVOKE CONNECT, TEMPORARY` on `postgres` and `template1`, then this source's three migrations (`prisma migrate deploy`) and `runtime-grants-test.sql`. The shared `archloom_diagrams_test`, the dev databases and the running dev stack were not used or touched. The container is kept only for the 13.07b database run and then removed (that container alone).


A stalled response body kept `resolveDiagramAccess` pending past its 2 s deadline and left the request open. The fix is in `access-client.ts`: an owned timer and `AbortController` replace `AbortSignal.timeout()`, the caller is released at the deadline, and the body reader is cancelled (not awaited) before the controller aborts. Authorization contracts, outcome types, the 1,024-byte limit and the single-attempt, no-cache behavior are unchanged.

Not done here: no change to `reconciliation.ts` or `app-origin.ts` (see audit). Reconciliation's existence check has the same defect and is corrected separately as 13.07b. Isolated-database suites: PASS on a disposable instance (D15, port section above).

## Files created, modified or deleted

- `libs/service-auth/src/access-client.ts` (before the port the same change was in `apps/diagram-service/src/access-client.ts`, which this PR does not change; it is now a one-line wrapper) — owned deadline timer and controllers, observed late settlement, body cancelled first, reader lock released on every exit, an aborted body rejected even if its bytes parse, `readJson(response, signal?)` (optional signal; existing callers unaffected), non-awaited body discard for unexpected statuses.
- `apps/diagram-service/src/access-client.spec.ts` — added 24 tests (44 existing untouched, 68 total): stalled and dripping bodies under forced GC with server-side closure; no-headers, unexpected-status and mid-body-reset closure; 20 concurrent stalled calls plus a healthy follow-up; late complete reply; never-ending oversize body; deadline timer cleared on four exit paths; `readJson` abort, pending and rejecting source cancellation, reader-lock release on seven exits, rejection of an aborted body whose bytes parse, and UTF-8 byte accounting.
- `docs/context/architecture.md`, `docs/context/progress-tracker.md` (section 3Q), `docs/context/feature-specs/README.md` — status and findings.
- `docs/context/feature-specs/13-diagram-persistence/07a-evidence/` — sanitized probes (`probe.cjs`, `recprobe.cjs`, `originprobe.cjs`, `sameorigin.cjs`, `timing.cjs`, `entry.ts`), `access-client-measurements.txt`, `adjacent-audit.txt`.
- Excluded: specification files, PR #52, package manifests, lockfile, CI, `reconciliation.ts`, `app-origin.ts`.

## Observed versus inferred

Observed (Node v22.23.2, bundled undici 6.28.0, loopback server, synthetic key; `access-client-measurements.txt`):

| Unchanged client | Result |
|---|---|
| stalled body, no GC, 10 sequential | 1 of 10 still pending at 5 s |
| stalled body, forced GC, 10 sequential | 10 of 10 pending at 5 s; server saw 0 of 10 closures; 20 sockets retained |
| no response headers, GC, control | 3 of 3 UNAVAILABLE at ~2.0 s |

This matches the published PR #52 evidence (1/10, 10/10, 301.56 s observation). Not reproduced here: the 301 s tail (harness observation capped at 5 s).

Observed during the fix: after the caller was released by an owned timer, `controller.abort()` alone still left the stalled request open under GC (0/10 closed). Cancelling the reader directly closed it (10/10), but one of 20 concurrent requests stayed open until the body was cancelled before the controller aborted. Retaining the Response strongly made no difference.

Inferred, not proven: the transport's abort handling does not reliably tear down a stalled, already-started body when the Response is collected, and it can error the stream in a way that makes a later cancel a no-op. The exact undici mechanism was not traced, and no bypass of authorization was shown.

## Design

- Deadline: one `setTimeout(timeoutMs)` started at entry (default 2000 ms) covers validation, signing, connect, headers, body, parsing. `Promise.race([ask(), deadline])`; `ask()` has `.catch` so late settlement is observed. The existing `assertInTime` checks stay (no request is sent if signing exhausted the budget; no answer is accepted after the deadline).
- Cancellation ownership: the function owns the timer, a body controller and a transport controller; `finally` clears the timer and aborts both, which also covers every non-deadline exit.
- Body reader: reads under a 1,024-byte (UTF-8) cap; on error, oversize or abort it calls `reader.cancel()` without awaiting it, then releases the lock; after an abort it throws instead of parsing what had arrived. Nothing on the request path awaits cleanup.
- No retries, no cache, no new dependency, no global agent or fetch change.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | Spec blob `da2338d`; original base `e15fb63` (0 ahead/behind), port base `origin/dev` `2a07844` (2026-12-09), PRs #53 and #54 merged, PR #52 head still `1d3625f`; task policy: path floor FAST_TRACK, risk HIGH → STRICT (`task-policy.mjs`) |
| D2 | PASS | Reproduced on unchanged code: 1/10 and 10/10 pending, 0/10 server closures; on 2026-12-06, 4 of the then-new Jest tests also failed on the unchanged client (tests added 2026-12-07 were not run against it). 301 s tail not reproduced (limit documented) |
| D3 | PASS | Existing signing test (400 ms signing in a 600 ms budget → UNAVAILABLE in 580–900 ms) and 2 s default tests pass; timer starts at entry |
| D4 | PASS | Existing test "sends nothing when the deadline passed" (0 requests) |
| D5 | PASS | No-headers: 2001–2003 ms (10/10 under GC); existing test in 1.9–3 s |
| D6 | PASS | Stalled and dripping bodies, with and without GC: UNAVAILABLE 2000–2003 ms (probe), same within 1.9–3 s in Jest |
| D7 | PASS | Oversize never-ending body: UNAVAILABLE in 2-66 ms (final matrix; up to 314 ms under load), closed; existing oversized/truncated/malformed cases pass; aborted unterminated body rejected (failed before the fix); `readJson` byte test |
| D8 | PASS | Complete valid reply at 2.6 s against a 2 s deadline: UNAVAILABLE 3/3 (probe, 0 unhandled rejections); Jest late-reply test passes (Jest fails a test on an unhandled rejection) |
| D9 | PASS | All 44 pre-existing access-client tests pass unchanged (credential, binding, redirect, role cases) |
| D10 | PASS | Existing "never caches" test; exactly one request per call in every scenario |
| D11 | PASS (finite) | 10 sequential and 20 concurrent stalled calls: no unhandled rejections; after the settle window the only active resources were the probe's own listener and timers. Not an unlimited-load claim |
| D12 | PASS (finite) | Server saw closures equal to requests in the final matrix; sequential timing: close within 0-9 ms of caller completion, 0 open after the 30 s window; 10/10 healthy same-origin follow-ups and 30/30 healthy calls alongside cancelled ones ALLOWED. One earlier >5 s closure remains unexplained (below) |
| D13 | PASS (unit level) | Full diagram-service Jest run includes the route authorization tests: after the port 426 passed, 63 skipped without the DB profile, 489/489 with it (before the port, 2026-12-07: 392 passed, 55 skipped); route and response contracts unchanged. No browser run (backend-only change) |
| D14 | PASS (audit) | See below. One additional defect confirmed (reconciliation); separate approval required |
| D15 | PASS | 2026-12-09 on the port: typecheck, lint, build and unit tests PASS for diagram-service, tutor-service, service-auth and next-app; database profile 21/21 suites, 489/489 tests on a disposable PostgreSQL instance matching this source's migrations (see Port section). History: 2026-12-07 database suites not run. 2026-12-08: Docker 29.9.3 healthy; API-role identity and privileges verified read-only; `archloom_diagrams_test` also holds the approved Magic Canvas V2.03 migration `20261207120000_board_persistence` (checksum confirmed), so it does not match this source's schema and its privilege inventory test would fail. A disposable instance matching this revision is proposed and awaits approval |
| D16 | PASS | No ordinary infrastructure, credential, grant, migration or email action; loopback fixtures only |
| D17 | PASS | Hosted CI PASS on PR #57 (run 48268964395: Quality checks, Secret scan, CI gate). Independent STRICT review of exact revision `62ed1b1` against `origin/dev` `2a07844` (2026-12-09): **PASS WITH NITS**, no blocking defect; reviewer reran the suite (68/68; 18 fail on the base library) and three mutations (see review history). Local: scoped diff, `git diff --check`, gitleaks v8.30.0 on every changed and new file (2026-12-07) and on the full branch snapshot (2026-12-09), policy tests |
| D18 | PASS (pending review) | This report, architecture, tracker, index |

## Verification

Original run, 2026-12-07, before the port (base `e15fb63`); the post-port results are in the port section above.


| Check | Command | Result |
|---|---|---|
| TypeScript, ESLint, build | `nx run-many -t typecheck lint build -p diagram-service --skip-nx-cache` | 4 of 4 tasks succeeded |
| Access-client suite | `npx jest --config apps/diagram-service/jest.config.cts --runInBand apps/diagram-service/src/access-client.spec.ts` | 68 passed, 10 consecutive runs (1-min load about 5-26) |
| Diagram Service unit suite | `npx jest --config apps/diagram-service/jest.config.cts --runInBand` | 392 passed, 55 skipped, 447 total; 15 suites passed, 2 skipped entirely. Database profile: none (`RUN_DATABASE_TESTS` unset) |
| Reconciliation regressions | `npx jest --config apps/diagram-service/jest.config.cts --runInBand src/reconciliation` | 9 passed |
| Notification origin | `npx jest --config apps/notification-service/jest.config.cts --runInBand app-origin` | 3 passed |
| Policy and CI selector | `node --test tools/ci/select-projects.test.mjs tools/ai-controller/task-policy.test.mjs` | 28 passed |
| Dependents | `nx show projects --affected --uncommitted` → diagram-service, next-app; `nx run-many -t typecheck lint -p next-app` | 1 task succeeded |
| Diff / secrets | `git diff --check`; `gitleaks dir` v8.30.0 with CI flags, synthetic positive control, over copies of all changed and new files | see security assessment |
| Chrome DevTools MCP | n/a | backend-only change |


Corrected-client probe matrix (`access-client-measurements.txt`, final run): healthy ALLOWED 5-73 ms; no-headers 2001-2002 ms; stalled and drip 2000-2003 ms; oversize 2-66 ms; late reply 2001-2005 ms; 20 concurrent 2001-2012 ms. Server-observed closures equal requests in every case; 0 unhandled rejections; healthy follow-ups ALLOWED. Event-loop tolerance: an earlier run at load 56-85 completed callers as late as 2206 ms against the 2000 ms deadline (an earlier version of this report said ~60 ms, which was wrong). No hard real-time guarantee is claimed.

## Cancellation evidence (verified 2026-12-07)

| Scenario | Mechanism | Evidence |
|---|---|---|
| Before response headers | transport controller aborts `fetch` | Jest closure test (1.9-3.0 s, request closed); probe 10/10 closed |
| During a locked body read | body controller cancels the reader, then transport aborts | incomplete, dripping and 20-concurrent tests; probe closures equal requests |
| Late response after the deadline | race already settled; `ask()` observed by `.catch` | late-reply test; probe 3/3 UNAVAILABLE |
| Unexpected status, body never ends | `discard` cancels without awaiting | closure test, UNAVAILABLE well under the deadline |
| Connection reset mid-body | read rejects, outcome UNAVAILABLE | closure test |
| Cancellation rejects | `.catch` on every `cancel()` | `readJson` test with a rejecting source |
| Cancellation never settles | never awaited | `readJson` test with a never-settling source |
| Timer cleanup | `finally { clearTimeout }` | spy test: allowed, unexpected status, malformed body, expired deadline |

Reader lock ownership: `readJson` takes the only reader of the response and releases the lock on every exit. No read is pending at that point, and a cancellation already requested continues without the lock. Tests check `response.body.locked === false` for complete, oversized, never-settling cancel, aborted stall, malformed, rejected cancel and mid-body stream failure; all seven fail with the release removed (mutation run, source restored and blob re-checked). Late reply and deadline before headers never acquire a reader.

Aborted body (found and fixed 2026-12-07): cancelling the reader resolves the pending read as `done`, so the loop ended like a complete body and parsed the bytes received so far. A test with an unterminated `{"exists":false}` resolved with that value before the fix and rejects after it. `resolveDiagramAccess` returned UNAVAILABLE regardless, because its deadline settles the race first; the helper itself did not meet R4. Reconciliation passes no signal and is unaffected, but 13.07b would depend on this.

Correction to the 2026-12-06 version of this report: its late-reply test registered a `process.on('unhandledRejection')` listener inside Jest and asserted it saw nothing. A canary showed that listener never fires under Jest, so the assertion proved nothing. It was removed; the unhandled-rejection evidence is Jest's own test failure on unhandled rejections (confirmed by the same canary) and the plain-Node probe counters.

## Dependency isolation (2026-12-07)

- The `node_modules` symlink to the 13A.02 worktree used on 2026-12-06 was removed (the link only) and replaced by `npm ci` with the unchanged lockfile: 2279 packages, existing `postinstall` patch applied.
- `package.json` and `package-lock.json` unchanged. Installed: jest 30.3.0, ts-jest 29.4.15, typescript 6.0.3, nx 24.0.6, prisma 7.10.0, express 5.3.0. `npm ls --depth=0` reports one extraneous optional package (`@img/sharp-wasm32`), which the 13A.02 install also reports.
- 13A.02 worktree: no file in its `node_modules` newer than the check marker, install manifest hash unchanged, no tracked change; its one untracked file dates from 2026-12-05, before this unit.
- The probe matrix was repeated after the reader-lock change (the HTTP transport is bundled with Node, not installed from `node_modules`).

## Load sensitivity observed (2026-12-07)

The machine ran at load average 60-160 on 12 cores for part of the session (mostly macOS `mediaanalysisd`; later also deliberate parallel test runs).

- Two of nine early full-file runs failed two tests each. One recorded failure was a stalled request not yet seen closed within the 5 s window; with a 30 s observation window it did not recur in 10 sequential runs or in the parallel runs that reached that line (0 open, closure under 0.5 s). Its cause was not established.
- Under deliberate parallel stress the 20-concurrent test's healthy follow-up returned UNAVAILABLE after 2.5-2.8 s, before the server had seen the request: the 2 s deadline expired under load (correct fail-closed behavior). Its straggling request then upset the next test's request count. That follow-up checks the connection pool, not timing, so it now uses a 10 s deadline; same-origin reuse was verified separately.
- The late-reply test counted requests with the file's shared counter; it now counts only its own.
- Above load 130 other timing assertions fail too. The suite is not claimed stable on a saturated machine.

Further records from that session (diagnostic notes, not part of the published evidence):

- In a six-run loop, one run at 1-min load about 100 failed: the 20-concurrent test saw 1 request still open, and the late-reply test then counted 6 requests instead of 1.
- A temporary instrumented comparison reported cleanup settling in 200-272 ms in four of six runs with `releaseLock()` against 24-27 ms without it, at differing load (31-46). The sequential comparison below did not reproduce a difference.
- Those notes described the failures as load-induced or as a Jest artifact. Neither is established.

### Sequential cleanup timing (2026-12-07 evening, `timing.cjs`)

Times from call start, 2,000 ms default deadline, 1-min load about 5-13 on 12 cores (load average only; no process data collected).

| Scenario | Calls | Caller done | Cancel started | Server saw close | Close after caller | Open after 30 s |
|---|---|---|---|---|---|---|
| stalled, GC | 30 | 2000-2049 | 1999-2049 | 2001-2050 | 0-5 | 0 |
| stalled, no GC | 30 | 2000-2007 | 2000-2001 | 2000-2015 | 0-9 | 0 |
| drip, GC / no GC | 10 + 10 | 2001-2004 | 2000-2002 | 2001-2005 | 0-2 | 0 |
| no headers, GC / no GC | 10 + 10 | 2000-2003 | 2000-2002 | 2000-2005 | 0-2 | 0 |
| 20 at once x 10 rounds, GC | 200 | 2001-2064 | 2000-2001 (first) | 2001-2065 | at most 1 after the last caller | 0 |

Every request reached the server; 0 unhandled rejections; fixture teardown 0-1 ms. After the run the server held 1 TCP connection per concurrent slot (1, or 20) with no open response: idle connections, not active requests. Removing `releaseLock()` gave the same ranges (30 sequential, 200 concurrent). Maximum cleanup delay observed in this session: 9 ms after caller completion. Across all sessions, the maximum is the one request not closed within 5 s, whose true delay was never measured.

The 5 s failure was NOT reproduced (also not in 10 consecutive runs of the Jest file). These runs were at far lower load than the failing ones, and parallel stress was deliberately not repeated, so this does not show the cause is gone. UNRESOLVED LIMITATION.

## Security assessment (sanitized)

- Incident: limited fragments of a local-development signing key appeared in local tool output during an earlier session. The fragments are not reproduced here and the output was not re-read.
- Scope: a local-development credential. No production or cloud credential is reported involved, and no complete private-key disclosure is known.
- Action: none on credentials; rotation is not authorized and remains the developer's decision.
- Repository evidence: gitleaks v8.30.0 over all changed and new files, plus a check of added lines for private-key headers and long base64 runs. Result: positive control detected; 14 files scanned, no leaks found; 0 private-key headers; 0 long mixed-case base64 runs.
- Limitations: the exact extent of the exposure rests on the earlier report. Local session transcripts and local agent memory stores may retain the output and were not inspected. A scanner cannot recognise short key fragments.

## Adjacent audit (R8, D14; details in `adjacent-audit.txt`)

- `reconciliation.ts` (AbortSignal.timeout + shared `readJson`): defect REPRODUCED. Stalled body under GC: 8 of 8 still pending at 5 s, 0 of 8 server closures, identical before and after the 13.07a change because it passes no signal. No timeout, incomplete or malformed reply was returned as MISSING (stalled calls never returned; no-headers returned UNCERTAIN at 2.0 s; a valid exists:false returned MISSING). Separate correction recommended; not made. Shared-helper compatibility: reconciliation behavior unchanged and its regression suite passes. No reconciliation workflow was run.
- `app-origin.ts`: NOT reproduced over real TLS with a locally trusted certificate (verification on). Stalled body returned OK in under 70 ms because only status and location are read and the body is cancelled; no-headers returned APP_ORIGIN_UNAVAILABLE at 5.0 s with closure 3/3. Limit: a body it never reads was not stress-tested beyond that. No correction recommended.

## Architecture, security and deviations

- Request binding, signed tokens, redirect refusal, status mapping, role validation and fail-closed behavior are unchanged; no caching or retry; diagnostics use fixed outcomes and synthetic identities only (the user and project identifiers in the probes are the existing test fixtures).
- The 1,024-byte limit is an application limit, not a bound on transport buffers.
- `readJson` gained an optional second parameter; this is the only exported signature change.
- The Prisma client in `src/generated` (gitignored) was regenerated by the existing `prisma-generate` target. Scratch bundles and the stub Prisma client lived outside the repository.

## Review-history records

- PR #54 (this specification): merged 2026-12-06 09:20:40 UTC, hosted CI passed, no native independent review before merge; the developer accepted this publication exception without reverting. The original review is not marked PASS. The 13.07a STRICT implementation review must cover both the specification and the implementation.
- PR #53 (13A.02 transport amendment A1): merged 2026-12-06 09:42:31 UTC as `e15fb63`; CI run `47634543033` completed successfully, gate passed 09:46:29 UTC after the merge; no native independent review; developer accepted the exception. The 13A.02 STRICT corrective review must cover both amendment and implementation.
- 13.07a STRICT implementation review (2026-12-09): independent reviewer, exact revision `62ed1b1`, own detached worktree (removed afterwards). Verdict PASS WITH NITS. Mutation checks: removing the post-loop `signal?.aborted` check fails 1 test; `readJson` without a signal fails the 3 GC stall tests; swapping the abort order still passes (finding 1). Read checks: timer set before `ask()`; nothing awaits after the second `assertInTime`, so no late ALLOWED/FORBIDDEN/NOT_FOUND; every error path swallowed (never throws, no unhandled rejection); `url()`/`sign()` throws give UNAVAILABLE; lock released after reads settle; byte count unchanged; fail-closed behaviour unchanged; callers' signatures unchanged. No secrets or private data in diff or evidence. This review also covers the specification (PR #54 exception above).
- Neither exception changes repository review policy. PR #52 (`1d3625f`, BLOCKED / ARCHITECTURE_DECISION_REQUIRED) was not touched; its correction budget remains 0 of 3 and its D18 is not marked passed.

## Remaining issues

- RESOLVED 2026-12-09: isolated-database suites PASS on a disposable instance. Earlier (2026-12-08): The shared `archloom_diagrams_test` carries the Magic Canvas Board schema and is preserved unchanged. Needs approval for a disposable PostgreSQL instance with this source's two migrations and test grants. The copied cleanup-role test credential is stale (`28P01`). No database tests run; no database writes.
- RESOLVED 2026-12-09: the client moved to `libs/service-auth` (`900caea`, in `dev`); the fix is ported there on `fix/service-auth-access-deadline`.
- `reconciliation.ts` has the same stalled-body defect; proposed as 13.07b, needs specification approval.
- D17: hosted CI PASS (PR #57); STRICT independent review PASS WITH NITS (2026-12-09). Tracked, non-blocking: (1) the body-before-controller abort order (L60-63) is not guarded by a test: the swapped order still passes 68/68, so the 1-in-20 concurrent improvement recorded on 2026-12-07 rests on the probe only; (2) no tutor-service test calls `resolveServiceAccess` itself (only the type is imported); (3) the timing assertions are load sensitive by design and may flake on a busy CI runner (one re-run allowed); (4) five tests also pass on the base code (late reply, no headers, unexpected status with endless body, mid-body reset, oversize endless body): regression guards, not proof of the fix; (5) an invalid `timeoutMs` (NaN, negative, above 2^31-1) now gives a ~1 ms timer (UNAVAILABLE) instead of a TypeError; still fail closed, no caller passes one.
- Timing assertions are load sensitive, and one earlier delayed closure is unexplained (see load sensitivity).
- Root cause inferred only; GC-dependent transport behavior is specific to Node 22.23.2 / undici 6.28.0 as tested.

## Documentation and handoff

- Tracker rows updated: section 3Q
- Integration rehearsal (2026-12-09): `6a70547` and the stacked 13.07b `7563e79` merge cleanly into the U5 checkpoint `034bf62`; on that merged tree the full diagram-service suite with the database profile on a disposable instance passed 562 of 563 (the one failure is the new, previously unrun U6.B1 large-board timing test, unrelated to this change).
- Next proposed unit: STRICT review and merge of PR #57; 13.07b (approved specification) is implemented locally on a branch stacked on this one; then the 13A.02 corrective continuation
- Ready for technical review: YES (after publication authorization)
- Developer acceptance / merge authorization: PENDING
