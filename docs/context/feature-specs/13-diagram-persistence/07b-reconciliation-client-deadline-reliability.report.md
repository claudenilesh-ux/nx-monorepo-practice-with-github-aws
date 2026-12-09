# Implementation report — Reconciliation client deadline reliability

- Feature ID / execution unit: 13.07b
- Filename: `07b-reconciliation-client-deadline-reliability.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/07b-reconciliation-client-deadline-reliability.spec.md` (approved, PR #55)
- Integration branch and base SHA: implemented on `dev` `2a07844` stacked on the 13.07a commit `6a70547`; after 13.07a merged (PR #57, `2c4cd1a`, 2026-12-09) rebased onto `dev` `2c4cd1a79b728ba2a8f24cdd1e130f6f691f46b8`. The rebase changed documentation only: every non-doc file of the branch is byte-equal to the verified `7563e79`, and `dev`'s `libs/service-auth` and `apps/diagram-service/src` equal `6a70547`'s, so the code tested here is the code on the new base
- Feature branch / PR: `fix/reconciliation-client-deadline` (the spec's proposed name), PR #58 to `dev`
- Tested implementation: the committed tree of this branch. The probe matrix in `07b-evidence/existence-measurements.txt` ran on `libs/service-auth/src/access-client.ts` blob `02946ff`; the corrective commit `12606f0` changed it to `d00c4ed` (fallback on a synchronous throw), which is covered by the Jest suites and the STRICT re-review mutations only, not by a probe rerun; verified 2026-12-09 with worktree-local dependencies (`npm ci`, lockfile unchanged), Node v22.23.2
- Implementation status: COMPLETE; prerequisite 13.07a merged (`2c4cd1a`); hosted CI passed on `12606f0`; independent STRICT re-review of `12606f0`: PASS WITH NITS (these two report lines), fixed here
- Acceptance: PENDING

## Objective and actual result

`projectExistence` (reconciliation existence check) used `AbortSignal.timeout()` and `readJson` without a signal, so a stalled response body under garbage collection kept the caller pending past 5 s and left the request open (13.07a adjacent audit, reproduced again here). It now runs inside the 13.07a deadline, extracted as a small shared helper: an owned timer and two controllers, the body cancelled before the transport aborts, the clock checked before sending and after parsing. Every stalled case returns UNCERTAIN at the 2 s deadline with the request closed; late answers, negative or positive, are UNCERTAIN. Outcomes, request binding, endpoint restrictions, redirect refusal, the 1,024-byte limit, the dry run and the cleanup transaction are unchanged.

Prerequisite deviation (D1): the spec requires 13.07a to be independently reviewed, accepted and merged before this begins. Under decision D5 this was implemented now on a branch stacked on the local 13.07a commit; it must not be published or merged before 13.07a is. 13.07a passed its STRICT review without code change and merged as `2c4cd1a`; this branch was rebased onto it (documentation conflict only).

## Files created, modified or deleted

- `libs/service-auth/src/access-client.ts` — the 13.07a deadline body of `resolveServiceAccess` extracted unchanged into exported `withDeadline(timeoutMs, fallback, work)` (gives `work` the transport and body signals and `assertInTime`); `discard` exported. `resolveServiceAccess` now calls it; its behavior is unchanged (all 68 13.07a tests and the probe matrix rerun).
- `apps/diagram-service/src/reconciliation.ts` — `projectExistence` only, plus its import: `withDeadline(…, 'UNCERTAIN', …)`, `readJson(response, body)`, `assertInTime()` before sending and after parsing, non-awaited `discard` for non-200 statuses. `reconciliationDryRun` and `reconcileMissingProject` untouched.
- `apps/diagram-service/src/reconciliation.spec.ts` — 25 tests added (9 existing untouched, 34 total): stalled, dripping and header-less responses under forced GC with server-side closure; non-200 never-ending body, oversize never-ending body, mid-body reset; late `exists:false` and `exists:true`; 20 concurrent stalled calls then healthy EXISTS and MISSING; healthy and stalled calls concurrently; signing time counted and no request after an exhausted deadline; one request per call; deadline timer cleared on four exits; an answer whose parsing overran the deadline (event loop blocked, timer not yet fired) is UNCERTAIN; a synchronous throw from the deadline work is the fallback (review fixes, 2026-12-09); `reconcileMissingProject` refuses without touching the database for timeout, incomplete, malformed, wrong identity, late valid negative and valid EXISTS.
- `docs/context/feature-specs/13-diagram-persistence/07b-evidence/` — `existence-probe.cjs` (sanitized loopback probe), `existence-measurements.txt`.
- `docs/context/architecture.md`, `docs/context/progress-tracker.md` (section 3R), `docs/context/feature-specs/README.md`.
- Excluded: package manifests, lockfile, CI, migrations, grants, `app-origin.ts`, every other reconciliation function.

## Observed versus inferred

Observed (`existence-measurements.txt`): unchanged client — stalled body 9 of 10 UNCERTAIN and 1 still pending at 5 s without GC; with GC 10 of 10 stalled and 5 of 5 dripping calls still pending at 5 s with 0 server closures; 20 concurrent stalled calls all pending, 0 closed; in a mixed batch the 10 healthy calls answered EXISTS and the 10 stalled ones stayed pending. Late replies (2.6 s) were already UNCERTAIN because `AbortSignal.timeout()` fired before their headers. No MISSING from any failure case, before or after.

Inferred, not proven (same as 13.07a): the transport does not reliably tear down a stalled, already-started body once the Response is collected. The spec's planning-baseline blob `00dc828` differs from `dev` (`b7e3ed5`) only in the unit 05 Board additions to the dry run and cleanup; `projectExistence` was identical.

## Design

- Reuse, not duplication (R4): the deadline is the 13.07a code moved into `withDeadline` in `libs/service-auth`, the module that already owns `readJson`. No general HTTP framework, no new transport policy or dependency.
- Deadline from entry covers endpoint validation, signing, connect, headers, body, parsing and shape validation; `assertInTime` before sending (nothing sent once the budget is spent) and after parsing (no answer validated late).
- Fail closed: anything but an exact in-time `{ projectId, exists: boolean }` for this project is UNCERTAIN; no cache, no retry; the helper never throws.

## Definition of Done

| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | Spec approved (PR #55), task policy: path floor STRICT (authorization helper), risk HIGH → STRICT (`task-policy.mjs`, 28 policy tests pass). Prerequisite met 2026-12-09: 13.07a STRICT review PASS WITH NITS, merged (PR #57, `2c4cd1a`); branch rebased onto it |
| D2 | PASS | Reproduced on the post-13.07a baseline: 10/10 stalled and 5/5 dripping calls pending at 5 s under GC, 0 server closures; 20/20 concurrent pending. New tests against the unchanged client: 9 of 32 failed in one run, 8 in a second (stalled/drip closure, concurrency, mixed, timer cleanup) |
| D3 | PASS | 2,000 ms default unchanged; signing test (400 ms signing in a 600 ms budget) completes in 580–900 ms; timer starts at entry |
| D4 | PASS | "sends nothing when the deadline passed before the request": `fetch` never called and 0 requests (since the review the test checks `fetch` itself; without the pre-send check it fails) |
| D5 | PASS | No headers, stalled and dripping bodies, with and without GC: UNCERTAIN at 2000–2009 ms (probe); 1.9–3 s in Jest |
| D6 | PASS (finite) | Server closures equal requests in every corrected scenario (10 sequential, 20 concurrent, 20 mixed); 0 unhandled rejections; healthy EXISTS and MISSING after every scenario; Jest closure assertions on the server's own open-response set. Not an unlimited-load claim |
| D7 | PASS | Oversize never-ending body UNCERTAIN in 4–41 ms and closed; malformed and incomplete bodies UNCERTAIN; existing "no JSON" case passes; 1,024-byte limit is the unchanged `readJson` |
| D8 | PASS | Late complete `exists:false` and `exists:true`: UNCERTAIN (Jest at 300 ms deadline, probe at 2.6 s against 2 s), no unhandled rejection |
| D9 | PASS | Existing test: exact in-time `exists:true` → EXISTS, `exists:false` → MISSING; probe healthy and missing scenarios and every follow-up |
| D10 | PASS | Existing binding test (exists path, token bound to the project) and endpoint test (unreachable and non-loopback → UNCERTAIN) unchanged and passing; `redirect: 'error'` kept |
| D11 | PASS | "asks once per call": 3 calls, 3 requests; no cache or retry in code |
| D12 | PASS | `reconcileMissingProject` with the real client against timeout, incomplete, malformed, wrong identity and late valid negative → REFUSED/UNCERTAIN, valid EXISTS → REFUSED/EXISTS, with a client that fails on any database access |
| D13 | PASS | Database profile includes `version-history` (dry run classifies EXISTS, MISSING and UNCERTAIN without changes; synthetic MISSING cleanup) and `board-store` reconciliation tests: pass. No ordinary historical cleanup or reconciliation run |
| D14 | PASS | Shared-helper change: access-client 68/68; 13.07a probe matrix rerun on the new helper: stalled/drip/no-headers UNAVAILABLE 2000–2007 ms, oversize 4–34 ms, late UNAVAILABLE, 20 concurrent 2000–2004 ms, closures equal requests, 0 unhandled, follow-ups ALLOWED |
| D15 | PASS | `nx run-many -t typecheck lint build test -p diagram-service tutor-service service-auth next-app --skip-nx-cache` all pass (lint 0 errors; warning counts unchanged at 2/62/3; next-app build with the CI's synthetic Clerk values); diagram-service unit profile 449 passed / 63 skipped; database profile on a disposable PostgreSQL instance 21/21 suites, 512/512 tests, 0 skipped |
| D16 | PASS | No ordinary infrastructure, credential, grant, migration or data change. The disposable container (`archloom-1307a-d15`, tmpfs, loopback port 55433, generated passwords outside the repository) was removed after the run, with its credentials file; the shared `archloom_diagrams_test` and the dev stack were not used |
| D17 | PARTIAL | Independent STRICT review of `a7c6ba4` (2026-12-09): **PASS WITH NITS**, no blocking defect (see review below); findings 1-3, 5, 7, 8 fixed, 4 and 6 recorded. Local: scoped diff, `git diff --check`, gitleaks v8.30.0 with CI flags and controls: no leaks. Hosted CI NOT RUN (publication awaits approval) |
| D18 | PASS | This report, architecture, tracker, index |

## Verification

| Check | Command | Result |
|---|---|---|
| Focused suites | `npx jest --config apps/diagram-service/jest.config.cts --runInBand apps/diagram-service/src/reconciliation.spec.ts apps/diagram-service/src/access-client.spec.ts` | 100 passed before the review fixes; 102 passed after (11 of 13 runs; the 2 failing runs were at load averages 70-90 during Spotlight indexing and failed timing tests in both suites, including merged 13.07a's) |
| Regression proof | same reconciliation suite with `HEAD`'s `reconciliation.ts` restored temporarily (fixed blob re-verified afterwards) | 9 failed / 23 passed; second run 8 failed |
| Affected projects | `nx run-many -t typecheck lint build test -p diagram-service tutor-service service-auth next-app --skip-nx-cache` | all succeeded; after the review fixes `typecheck lint test -p diagram-service service-auth tutor-service`: all succeeded, diagram-service 451 passed / 63 skipped, tutor-service 33, lint warnings unchanged (2/62/0) |
| Database profile (D15) | `RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand` with the disposable instance's test and cleanup URLs | 21/21 suites, 512/512 tests (on `7563e79`; the rebase and the review fixes do not touch the database path: the integration suites pass explicit existence checks and never call `projectExistence`/`withDeadline`) |
| Probes | `node --expose-gc 07b-evidence/existence-probe.cjs …`, `node --expose-gc 07a-evidence/probe.cjs …` | `existence-measurements.txt` |
| Policy | `node --test tools/ci/select-projects.test.mjs tools/ai-controller/task-policy.test.mjs` | 28 passed |
| Diff / secrets | `git diff --check`; gitleaks v8.30.0 (built offline from the local Go module cache, CI config and flags), negative control 0, positive control 17, branch snapshot | clean; no leaks found |
| Browser | n/a | backend-only change |

## Independent STRICT review (2026-12-09)

Exact revision `a7c6ba4` against `dev` `2c4cd1a`, independent reviewer, own detached worktree (removed). Verdict **PASS WITH NITS**. Held: deadline from entry; both controllers aborted body-first in `finally` on every exit; `clearTimeout` on every exit; late settlement swallowed; URL/signing errors UNCERTAIN; fail-closed validation and `redirect: 'error'` unchanged; `reconcileMissingProject` and the dry run unchanged; extraction line-for-line (renames only); report claims and blob ids match; no secrets. Reviewer runs: both suites 100/100; old `reconciliation.ts` 8 failed / 24 passed (twice); mutations caught: no body signal (4), no aborts (9), no `clearTimeout` (8), extra fields (1); survived: no post-parse check (M1), no pre-send check (M3), timer without abort (M5, harmless), abort order swapped (M6), non-200 not discarded (M8). Fixed after the review: M1 and M3 now each fail a new or tightened test (verified by removing each check: 1 failure each); a synchronous throw from `work` is now the fallback (`Promise.resolve().then(work)`, test fails without it); load-tolerant upper bounds (lower bounds unchanged) and a 4 s deadline for the mixed healthy/stalled test; `import type` for `PrismaClient`; `ResolveOptions`' comment no longer separates `resolveServiceAccess` from its own; report and tracker stale lines.

## Remaining issues

- Prerequisite met: 13.07a merged (`2c4cd1a`); branch rebased.
- D17: hosted CI pending publication approval (E2).
- Review findings kept open (non-blocking): the body-before-transport abort order in `withDeadline` is not guarded by a test (also 13.07a review finding 1); the timer-side abort is redundant with `finally` (harmless); a non-200 body discard is not separately observable (the `finally` abort closes the request anyway); `withDeadline`, `discard` and `Deadline` widen the `service-auth` public surface and `withDeadline` shares its name with `apps/diagram-service/src/service.ts`'s unrelated helper.
- Timing assertions are load sensitive (same limitation as 13.07a); root cause in the transport inferred only, specific to Node 22.23.2 as tested.

## Documentation and handoff

- Tracker rows updated: section 3R
- Next proposed unit: publish this branch (E2) after developer approval; 13.07a is merged
- Developer acceptance / merge authorization: PENDING
