# Implementation report — Diagram Service Authentication and Authorization

- Feature ID / execution unit: 13.02
- Filename: `02-authentication-authorization.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/02-authentication-authorization.spec.md`
- Approved spec commit SHA / approval reference: `21a067893da77921e4cc5e4baf0ad9b728e64354`; developer approval in ChatGPT, 2 December 2026
- Integration branch and base SHA: `dev` at `25f2d648f9dfab5976972facd7f0b91a06da1970`
- Feature branch / PR: `feature/diagram-auth-authorization`; PR to `dev` recorded in the PR itself
- Tested implementation SHA: working tree on top of `21a067893da77921e4cc5e4baf0ad9b728e64354`; that tree is the content of the implementation commit recorded in the PR. After the runtime evidence only one spec file (lint correction below) and documentation changed. Published as `7c2911670a29e4642a276f608faec0a15336e646`; the G1–G3 corrections below were tested on the working tree on top of it, which is the content of the correction commit recorded in PR #18
- Report-only commit: none
- Implementation status: COMPLETE
- Acceptance: ACCEPTED — scoped local acceptance explicitly approved by developer in ChatGPT, 2026-12-02; reviewed correction head `a8914bce9466586b3a677e83451d19169facfb76`

## Objective and actual result

The Diagram Service now has a verified-Clerk-session guard and a route-assigned READ/WRITE project guard. Each protected check calls the new Project Service endpoint `POST /internal/v1/diagram-access/resolve` with a dedicated, request-bound RS256 token. R1–R8 are implemented. The running Diagram Service still exposes only `GET /health`: no diagram route, table, migration, frontend, Kafka, Redis cache or launcher change.

## Files created, modified or deleted

Nothing was deleted. No dependency or lockfile change.

| Path | Change |
|---|---|
| `libs/diagram-access/project.json`, `src/index.ts` | New server-only contract: request validation, role policy, key checks, token sign/verify |
| `apps/diagram-service/src/access-config.ts` | New fail-closed authorization configuration and loopback endpoint check |
| `apps/diagram-service/src/access-client.ts` | New authorization client (2 s deadline, 1 KiB response cap, no redirect, cache or retry) |
| `apps/diagram-service/src/guards.ts` | New `userGuard` and `projectAccess(action)` |
| `apps/diagram-service/src/{service-token,access-config,access-client,guards}.spec.ts` | New tests |
| `apps/diagram-service/.env.example`, `README.md` | Placeholders, usage and key setup |
| `apps/express-api/src/app/projects/diagram-access.ts` | New internal router; reuses `getAccessibleProject`; rejects a Diagram key equal to a Notification key |
| `apps/express-api/src/app/projects/diagram-access.spec.ts`, `diagram-access.integration.spec.ts` | New tests |
| `apps/express-api/src/app/projects/notification-access-runtime.ts` | Public-key parsing extracted to `parseServicePublicKeys` for reuse; Notification token contract unchanged |
| `apps/express-api/src/main.ts` | Mounts the internal router |
| `apps/express-api/.env.example` | `DIAGRAM_SERVICE_PUBLIC_KEYS` placeholder |
| `docs/context/architecture.md`, `progress-tracker.md`, `feature-specs/README.md`, this report | Documentation |

Excluded, pre-existing developer changes preserved untouched: uncommitted edits to `docs/context/ai-workflow-rules.md` and untracked `artifacts/`.

## Contract

- Token: header `alg=RS256, typ=JWT, kid`; claims `iss=archloom-diagram-service`, `sub=diagram-service`, `aud=archloom-project-service`, `scope=diagram:resolve`, `jti` (UUIDv4), `iat`, `exp` (at most `iat`+60), `userId`, `projectId`, `action`. 10 s clock tolerance, as in the Notification pattern.
- Internal endpoint: loopback or TLS only; token verified before the body is read; 1 KiB body limit; exactly `userId` (`user_` + 1–64 alphanumerics), `projectId` (UUID), `action`.

| Result | Internal response | Public guard outcome |
|---|---|---|
| Allowed | 200 `{userId, projectId, action, role, allowed:true}` | request continues |
| Known member lacks action | 403 `{userId, projectId, action, allowed:false}` | 403 `FORBIDDEN` |
| Missing or inaccessible project | 404 `PROJECT_NOT_FOUND` | 404 `PROJECT_NOT_FOUND` |
| Bad or mismatched credential / bad request / dependency error | 401 / 400, 413 / 503 | 503 `ACCESS_UNAVAILABLE` |
| Anything not exact (shape, echo, role/action, size, redirect, timeout) | — | 503 `ACCESS_UNAVAILABLE` |

Public guard also returns 401 `UNAUTHORIZED` (session) and 400 `VALIDATION_ERROR` (project ID).

## Local configuration (provisioned with developer approval, 2 December 2026)

- New 3072-bit Diagram-only RSA pair with its own key ID. Private key, key ID and the existing Clerk development keys (`pk_test_`/`sk_test_`, same instance as Next.js) appended to the ignored `apps/diagram-service/.env.local`; only the public key appended to the ignored `apps/express-api/.env.local`.
- Verified: both files git-ignored, mode 600; every pre-existing variable unchanged; stored public key matches the private key; no private key in the Express file; no running application process carried `DIAGRAM_SIGNING_KEY` or `DIAGRAM_CLERK_SECRET_KEY` in its environment.
- From reading the launcher, not measured: it loads the Express `.env.local` into its child environment and strips only listed names for the frontend, so after its next start the frontend server process will also see `DIAGRAM_SERVICE_PUBLIC_KEYS` (public key only). The Diagram private key and Clerk secret are in a file the launcher does not read. The launcher was not changed.
- A malformed or Notification-shared `DIAGRAM_SERVICE_PUBLIC_KEYS` stops Project Service startup (fail closed), like the existing Notification variable.

## Definition of Done

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Dependent contracts inspected, prerequisites verified | PASS | Reused `getAccessibleProject`, Clerk Bearer pattern and Notification signed-call pattern. Postgres, Kafka, Redis healthy; launcher in `local, mock email`; Clerk test keys, one instance; Project DB host loopback. Open Feature 12 gates are not closed by this unit |
| D2 | Missing, invalid, expired, unsupported user tokens rejected | PASS | Genuine runtime: no token 401, expired session (187 s old) 401, tampered signature 401, other authorized party 401. Synthetic, through Clerk's real verifier with a test key: cookie only, other scheme, garbage, expired, not yet valid, other instance, wrong or missing `azp`, unsigned, JWT-template, API-key, machine, OAuth, non-user subject |
| D3 | Service JWT sign/verify and negatives | PASS | 21 tests: wrong key, issuer, audience, subject, scope, lifetime, expiry, future `iat`, kid, algorithm (`none`, HS256, RS512), type, tamper, 1024-bit key |
| D4 | Cross-service substitution and identity mismatch rejected | PASS | Runtime: genuine Clerk token → internal endpoint 401; token signed with the real Notification key → 401; Diagram token → Notification endpoint 401; Diagram token with other action or user → 401; the valid token → 200 |
| D5 | Internal endpoint minimal result, malformed rejected | PASS | `diagram-access.spec.ts` (17 tests) including 400, 413, 401-before-parse; runtime 200/401 |
| D6 | Owner/Editor/Viewer/Outsider READ/WRITE | PASS | Genuine sessions (table below) and isolated-database integration |
| D7 | Downgrade and revocation on next check | PASS | Genuine session: Editor after downgrade 200/403, after revocation 404/404, same signed-in browser context. Database integration also covers project deletion |
| D8 | Timeout, outage, malformed, bad credentials fail closed | PASS | Runtime: suspended Project Service → 503 after 2007 ms, 200 after resume; stopped → 503; wrong signing key → 503; malformed dependency reply → 503. Client tests (44 after G1–G3) add stalled body, redirect, oversize, wrong echo, extra field, malformed 404 |
| D9 | No cross-service DB access, no tracked credentials, no sensitive errors | PASS | Diagram source imports no Project code or database configuration; private config ignored; scan of changed paths found no key or token; scanned harness, test-instance and launcher logs held none; fixed error bodies |
| D10 | Regressions, lint, typecheck, builds | PASS | Table below. Notification delivery stayed healthy with the extracted key parser: mock ledger `SENT` 8 → 11, backlog 0, uncertain 0 |
| D11 | Real integration and genuine Clerk development sessions | PASS | Isolated browser, real Clerk, real Project Service and database; guards and client run from the compiled build inside a temporary test application (below) |
| D12 | Tracker, index, report | PASS | This report, tracker row 13 and section 3J, spec index |

No UI change; Visual DoD not applicable.

### Genuine-session role evidence

Browser server: `chrome-devtools-viva` (approved fallback: `archloom-browser` tools were not exposed to this session). Isolated contexts, Clerk development `+clerk_test` identities, test code procedure. Synthetic project shared to Editor and Viewer.

| Identity (project role) | READ | WRITE |
|---|---|---|
| `archloom-owner+clerk_test@example.com` (Owner) | 200 OWNER | 200 OWNER |
| `archloom-editor+clerk_test@example.com` (Editor) | 200 EDITOR | 200 EDITOR |
| `archloom-viewer+clerk_test@example.com` (Viewer, body claiming Owner/READ) | 200 VIEWER | 403 FORBIDDEN |
| `archloom-outsider+clerk_test@example.com` (Outsider) | 404 | 404 (same body as a nonexistent project) |
| Editor after downgrade to Viewer | 200 VIEWER | 403 |
| Editor after revocation | 404 | 404 |

Two passes: (1) ephemeral in-memory key pair against a second Project Service instance on `[::1]:3911` (full matrix and failures); (2) after provisioning, the persisted `.env.local` configuration against the launcher's Project Service on `:3001`: Owner 200/200, Viewer 200/403, wrong key 503, all substitution checks identical to pass 1.

### Test application

Temporary, loopback `[::1]:3913`, outside the repository (session scratchpad `harness.cjs`); not shipped. It mounts the compiled guards:

```js
const router = express.Router();
router.use(userGuard(config.clerk));
router.get('/:projectId', projectAccess('READ', (r) => resolveDiagramAccess(r, config.project)), ok);
router.put('/:projectId', projectAccess('WRITE', (r) => resolveDiagramAccess(r, config.project)), ok);
```

plus variants with a wrong signing key and a fake malformed dependency, and a replay route that resent the caller's token server-side without logging it. The Notification substitution check signed one token in memory with the Notification key solely to prove rejection; that key was not copied or reused as a Diagram identity.

## Verification

| Check | Exact command | Result |
|---|---|---|
| TypeScript, ESLint, unit tests, builds | `npx nx run-many -t typecheck lint test build -p diagram-service express-api notification-service --parallel=1 --skip-nx-cache --output-style=static` | PASS |
| Diagram tests | in the command above | 155 pass, 4 database-gated skipped; 193 pass, 4 skipped after G1–G3 |
| Project Service tests | in the command above | 120 pass, 36 gated skipped |
| Notification tests | in the command above | 105 pass, 31 gated skipped |
| Lint warnings | `npx eslint apps/diagram-service/src --ignore-pattern 'src/generated/**'` | Diagram: 0 errors, 0 warnings after the correction below. Project Service: 0 errors, 1 pre-existing warning (`projects.routes.ts:169` unused `_next`, present at the baseline, file not touched) |
| Shared library | `npx eslint libs/diagram-access/src`; `npx tsc --noEmit --strict --target es2022 --module commonjs --moduleResolution node --ignoreDeprecations 6.0 --types node --skipLibCheck libs/diagram-access/src/index.ts` | PASS |
| Diagram database integration | `set -a; . apps/diagram-service/.env.test.local; set +a; RUN_DATABASE_TESTS=1 npx jest --config apps/diagram-service/jest.config.cts --runInBand` | 159/159; 197/197 after G1–G3 |
| Project database integration (`archloom_test`, role `archloom_project_test`, loopback) | `set -a; . apps/express-api/.env.test.local; set +a; RUN_DATABASE_TESTS=1 ARCHLOOM_DATABASE_PROFILE=test npx jest --config apps/express-api/jest.config.cts --runInBand 'diagram-access\|projects.integration\|notification-resolution\|prisma.integration\|outbox.integration'` | 6 suites, 27/27 |
| Diagram runtime | `node dist/apps/diagram-service/src/main.js` | `/health` 200; diagram, internal and project paths 404 |
| New tests | per spec file | token 30, config 16, client 44, guards 36, Project router 17, Project integration 1 (after G1–G3; previously 21, 16, 27, 24, 17, 1) |
| Redis, Kafka and SMTP gated suites | — | NOT RUN (code unaffected) |
| Git diff check | `git diff --check` | PASS |

Browser console showed only the expected 401/403/404/503 responses, one blocked cross-origin `/health` read from the test page (health sends no CORS headers), and `ERR_NAME_NOT_RESOLVED` entries on isolated sign-in pages (not investigated).

## Architecture, security and deviations

- The Project Service stays the only role authority; the Diagram Service has no Project database access and caches no decision.
- The guards use an own Clerk client, so inherited `CLERK_JWT_KEY` / `CLERK_API_URL` cannot change the trusted instance. The `jwtKey` option is used only by tests.
- Choices not dictated by the spec: no request-rate limit on the Diagram internal endpoint (the Notification one allows 60/min); no `jti` replay store (see replay limitation below); `main.ts` does not load authorization configuration because no protected route exists — `loadAccessConfig` throws when 13.03 mounts one; the publishable-key shape check is local because the Clerk subpath has no types under this app's module resolution; CORS methods are `GET, PUT, OPTIONS` until later routes need more.
- Development environment incident (observed facts; root cause not established): during implementation the launcher's Project Service watch run reported `express-api:prisma-generate` and then `express-api:build:development` failed, logged "Build failed, waiting for changes to restart" and left `:3001` not listening. Source edits and separate Nx runs were happening at the time. A later watch build succeeded but did not restart the process; a temporary trailing newline in `apps/express-api/src/main.ts` did. The same trigger was used once to load the new public key. Both were reverted.
- Fixtures: two synthetic projects, three grants and three mock emails; both projects deleted. Mock ledger records remain. No cloud write, real email, migration or database reset.

### Service token replay limitation

The token is bound to one user, project and action and carries a unique `jti`, but neither makes it single-use. The Project Service keeps no record of used `jti` values, so a captured token can be presented again, with the same body, until it expires. The signed lifetime is at most 60 s; with the 10 s clock tolerance it is accepted until 10 s after `exp`.

- A replay cannot change the user, project or action (mismatch is 401), cannot be used as a Clerk or Notification credential, and calls only a permission lookup that changes no data. Current permissions are re-evaluated each time, so a replay after revocation is denied.
- A holder could still learn that user's current role on that project during the window.
- Existing mitigations: loopback-or-TLS transport, short lifetime, tokens never logged. The existing Notification tokens also have no replay store.
- Single-use enforcement would need a shared `jti` store and a separate approval. It is not claimed and should be reconsidered before any non-loopback deployment.

## Pre-publication review (2 December 2026)

| Check | Result |
|---|---|
| Diff against the approved specification commit | Only the paths listed above. `02-authentication-authorization.spec.md` and `overview.md` unchanged |
| Notification parser extraction | `apps/notification-service`, `libs/notification-events` and `notification-access.ts` (token verification, router, failure responses) have no diff. A temporary differential script ran the baseline and extracted parsers on 19 synthetic inputs (unset, empty, valid, rotated, non-JSON, wrong JSON types, bad key IDs, private, weak, EC and corrupt keys): identical accepted keys, error class and error text (5 accepted, 14 rejected) |
| Initial Notification test failure | Observed once, in a combined `nx run-many` over `express-api` and `notification-service`: 6 suites failed and 19 passed of 25; 3 tests failed and 102 passed of 105. Five suites reported "Test suite failed to run"; the three failed tests are the SMTP startup tests in `delivery-runtime-safety.spec.ts`. No suite was reported as skipped, while a normal run skips exactly five database-gated suites, so the counts match but the five names were not captured. The Nx log was overwritten by later runs, so the error text is lost. Later uncached runs, alone, repeated in the same combination and with `--parallel=1`, all passed 105/105. **Root cause not established**; interference from concurrent local Nx tasks is possible but unverified |
| Lint | The two new warnings were non-null assertions in `access-client.spec.ts`; fixed by initialising the captured value. No rule suppressed, no type weakened |
| Re-run after the correction | Diagram: eslint clean, `tsc` for app and spec exit 0, 155 pass / 4 gated skipped. Project Service `notification\|diagram-access\|projects.routes\|project-access`: 68 pass / 2 gated skipped |
| Project Service health | `:3001` `/api` 200; unauthenticated Diagram, Notification and project routes 401; launcher `local, mock email` with all children running; PostgreSQL, Kafka and Redis healthy |
| Reverted edits and leftovers | `main.ts` differs from the baseline only by the import and the mount; no test process or port (3003, 3911, 3913, 3914) left; both private files mode 600 and ignored |

## Independent review corrections G1–G3 (2 December 2026)

Review of `7c2911670a29e4642a276f608faec0a15336e646`. No new dependency, endpoint, contract or configuration. The new tests were first run against the reviewed sources (type diagnostics off, because the `permits` signature changed): 22 of 110 failed. With the corrections all pass.

| Finding | Correction | Evidence | Status |
|---|---|---|---|
| G1 Strict 404 | `access-client.ts`: NOT_FOUND only for exactly `{error: {code: 'PROJECT_NOT_FOUND', message: <non-empty string>}}`, with no other field at either level. Anything else is UNAVAILABLE. The message text is not pinned | 15 malformed, incomplete or unexpected 404 bodies, each one request and UNAVAILABLE; the valid body still maps to NOT_FOUND. Runtime: a dependency 404 without `message` → 503; a real missing project → 404 | PASS |
| G2 Defensive policy | `libs/diagram-access`: `permits()` takes untyped input and allows only READ/WRITE, for OWNER and EDITOR too. `guards.ts`: `projectAccess` re-checks the returned role against the route action; an inconsistent, unknown or missing result is 503 `ACCESS_UNAVAILABLE` | 9 unsupported actions against 5 roles; 7 inconsistent resolver results; 5 valid role/action combinations still admitted. Runtime: resolver answering ALLOWED/VIEWER on a WRITE route → 503 | PASS |
| G3 Total deadline | One deadline measured from function entry on the monotonic clock, see below | 2 new tests, existing stall tests; runtime suspended Project Service → 503 after 2006 ms, 200 after resume | PASS |

**Deadline semantics.** 2 s by default from entry to `resolveDiagramAccess`, covering endpoint validation, token signing, connect, headers, body and JSON parsing. The abort signal is created on entry. Because synchronous work can delay a timer, the clock is also checked after signing (nothing is sent if the time has passed) and after parsing (a late answer, positive or negative, is UNAVAILABLE). Still one request, no retry, 1 KiB response limit. Limits: synchronous work cannot be interrupted, so a blocked event loop can delay the 503 itself past 2 s; aborting does not cancel a lookup already running in the Project Service; Clerk session verification happens earlier in `userGuard` and is outside this deadline. The check after parsing has no isolated test, since the abort signal normally fires first.

| Verification | Result |
|---|---|
| `npx nx run-many -t typecheck lint test build -p diagram-service express-api --parallel=1 --skip-nx-cache --output-style=static` | PASS. Diagram 193 pass / 4 gated skipped; Project Service 120 pass / 36 gated skipped; lint 0 errors, 1 pre-existing Project Service warning |
| Diagram suite with the isolated database | 197/197 |
| Project Service `diagram-access\|projects.integration` with the isolated database | 3 suites, 21/21 |
| `libs/diagram-access` eslint and strict `tsc` | PASS |
| Notification Service | NOT RE-RUN: no file it uses changed; earlier 105/105 retained |
| Genuine Clerk sessions, corrected build, temporary test application with an ephemeral key and its own Project Service instance (`chrome-devtools-viva`) | Owner READ/WRITE 200/200; Editor 200/200; same identity downgraded to Viewer 200/403; revoked 404/404; nonexistent project 404; malformed 200, malformed 404, inconsistent resolver and wrong signing key 503 |
| Retained, not re-run | Outsider session, token substitution, session negatives and persisted-configuration checks: that code did not change |

One synthetic project and one mock-mode grant were created; the project was deleted.

## Remaining issues

- No blocker for 13.02.
- Before 13.03 enables writes: define the in-flight write policy for revocation racing a request (R8). No cross-service atomic revocation is claimed.
- Service tokens are replayable within their lifetime (above).
- The one-off Notification suite failure is unexplained; it has not recurred.
- Deferred: key rotation exercise, rate limiting of the internal endpoint, TLS and secret storage for non-local runtime (Feature 16).
- Existing Feature 12 gates remain open.

## Documentation and handoff

- Tracker rows updated: header, row 13, new section 3J
- Next proposed unit: 13.03 specification, after 13.02 acceptance
- Ready for technical review: YES; commit, push and PR authorized by the developer 2 December 2026
- Developer acceptance / merge authorization: ACCEPTED and explicitly authorized in ChatGPT, 2026-12-02. PR #18 merged into dev at `5c53010672b8e05803a512d3d72e749a5b385cb6` with exact approved head `a8914bce9466586b3a677e83451d19169facfb76`. Independent source review verified G1–G3; D1–D12 accepted for local scope using agent-reported verification (197/197 Diagram Service database-enabled tests). No independent runtime rerun or CI workflow/status evidence. Retained and not-run suites, deadline limitations, replay, unexplained Notification test failure and production/prerequisite gates remain documented. Feature 13.03 must define the in-flight write policy before enabling writes; implementation is not authorized.
