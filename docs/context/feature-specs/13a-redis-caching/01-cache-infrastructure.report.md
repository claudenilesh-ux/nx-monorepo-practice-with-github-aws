# Implementation report — Caching fundamentals and infrastructure

- Feature ID / execution unit: 13A.01
- Filename: `01-cache-infrastructure.report.md`
- Spec path: `docs/context/feature-specs/13a-redis-caching/01-cache-infrastructure.spec.md` (blob `77e722129a8a1516f03b82feef1304a8ffcc86eb`); overview blob `61af89b338c47a1ac9f26fee9e4a2f9075312e14`
- Approved spec commit SHA / approval reference: `93bfef0639c09a6dd40b1d2856199eaa1171dc03`; developer approval recorded in the specs and in the 13A.01 handoff
- Integration branch and base SHA: `dev` at `02bca5070c7689dacc7d19f51cb6e230e3b04df3` (remote `dev` equal to the baseline on 2026-12-05)
- Feature branch / PR: `feature/redis-cache-infrastructure`, PR #47, merged into `dev` as `cc439bfc05a163f3627903ca47b81efba279912a` (developer account, 2026-12-05T09:05:57Z) without an independent review. Corrections G1 and G2: local branch `fix/redis-cache-input-validation` from that merge
- Tested implementation: working tree on `93bfef0`, published as the first implementation commit on the branch. After the runtime runs only a Compose comment (service config hash unchanged), one exercise-script guard and documentation changed
- Forward fix: `fix/redis-cache-input-validation`, PR #48, correction revision `6f9b98767ba7b753bfa9f78907a6b40d71cdef75`, merged into `dev` as `ba33d97fbe524355133be573c39f282310609f94` (2026-12-05T10:45:50Z)
- Implementation status: COMPLETE
- Acceptance: ACCEPTED by the developer for scoped local operational acceptance (2026-12-05), including D1–D14, the G1/G2 corrections and the documented limitations. D13 PASS under the combined-review recovery the developer explicitly accepted; see Operational closure. Sections written before that closure are kept as history

## Objective and actual result

An independent, disposable `redis-cache` instance runs locally on `127.0.0.1:6380` under the optional `caching` Compose profile. No application code, client, launcher, API or database change. No Archloom data is cached; application caching does not exist yet.

Task policy (`tools/ai-controller/task-policy.mjs`): complexity LOW, risk MEDIUM, **selected pipeline STRICT** (rule floor: `compose.yaml` infrastructure, `.env.example` secret handling, distributed-state paths). The proposed STANDARD was raised by the repository rules. Review: one Codex request per revision. 13A.01 has its own review budget; no counter was inherited.

## Files created or modified

| Path | Change |
|---|---|
| `compose.yaml` | Added only the `redis-cache` service (33 lines). |
| `apps/diagram-service/.env.example` | Added the empty `DIAGRAM_CACHE_REDIS_PASSWORD` placeholder with instructions. |
| `docs/context/architecture.md` | Cache infrastructure section. |
| `docs/context/progress-tracker.md` | 13A row, current unit line, section 3P. Feature 13 records unchanged. |
| `docs/context/feature-specs/README.md` | Feature 13A index. |
| `docs/context/feature-specs/13a-redis-caching/01-cache-infrastructure.report.md` | This report. |
| `docs/context/feature-specs/13a-redis-caching/evidence/01-exercises.sh` | Repeatable TTL, LFU and cleanup exercises (synthetic keys only). |
| `docs/context/feature-specs/13a-redis-caching/evidence/01-run-output.txt` | Sanitized output of the runs. |
| `docs/context/feature-specs/13a-redis-caching/evidence/01-validation-test.sh` | Regression check for G1 and G2. |

Private and untracked: new `apps/diagram-service/.env.local` in the feature worktree (mode 600, ignored by `.gitignore` `.env.*`) holding only the generated cache password. Existing private configuration was read for interpolation and not modified.

## Definition of Done

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Baseline, worktrees, ports, services verified | PASS | Commit and blobs matched; `dev` unchanged; 11 existing worktrees untouched; 6380 free; Docker VM 7.75 GiB, about 1.5 GiB used |
| D2 | Separate optional profile | PASS | `config --services`: default `postgres redis`; `notifications` adds `kafka`; only `caching` adds `redis-cache` |
| D3 | Port 6380, loopback only | PASS | Port binding `127.0.0.1:6380->6379`; host listener `127.0.0.1:6380`; DNS `redis-cache` resolves on `nx-learning_default` |
| D4 | Separate authentication; missing and invalid rejected | PASS | Empty password: exit 1, `DIAGRAM_CACHE_REDIS_PASSWORD is not set`. No auth: `NOAUTH`. Wrong password and the rate-limiter password: `WRONGPASS`. Correct: `PONG` |
| D5 | Version, image, platform | PASS | Redis 8.2.11; `redis@sha256:bb302517211721bf85ae3152b663c848a7cb36e79b02d69239ce20b5ddce95be`; `linux/amd64` on an x86_64 host |
| D6 | 64 MiB, allkeys-lfu, headroom | PASS | `maxmemory` 67108864, `allkeys-lfu`, container limit 134217728; at full cache 67.02 MiB of 128 MiB, RSS 72.10 MB, no OOM |
| D7 | AOF and RDB off; restart discards data | PASS | `appendonly no`, `save ""`; entry with TTL 599 s was `(nil)` after restart, `dbsize` 0, new `run_id`; `/data` empty tmpfs, no volume |
| D8 | Operations, TTL, expiration, misses | PASS | Table below |
| D9 | Measurable eviction while responsive | PASS | `evicted_keys` 0 to 316; first seen by fill write 800; `PING` PONG; evicted `fill:1` returned `(nil)` |
| D10 | Rate limiter unaffected | PASS | Same container ID, start time, `run_id`, config hash, volume and settings; sentinel unchanged, TTL tracked elapsed time; limiter `evicted_keys` 0 |
| D11 | Cache restart and stop do not interrupt persistence | PASS | Synthetic project: saved revision 3, reloaded and saved revision 5 with the cache stopped, reloaded revision 5, then deleted with tombstone and lag 0 (D11 section) |
| D12 | Synthetic keys removed, nothing else | PASS | 0 `archloom:learning:13a01:*` keys on both instances; limiter `dbsize` back to its baseline of 1; volume list identical to baseline |
| D13 | Diff, policy, secret scan, whitespace, CI and review | PASS (accepted recovery) | Original: `7abfaec` hosted CI PASS (run 47500447567), loop `BLOCKED / OUT_OF_SCOPE_DIFF`, no Codex review, merged as PR #47. Recovery: PR #48 `6f9b987`, hosted CI PASS (run 47506856669), exact-revision Codex review with no findings; developer accepted this combined-review recovery (see Operational closure) |
| D14 | Report, architecture, index, tracker | PASS | PR #47 and #48 change sets; closure records in the documentation-only change set |

Visual DoD: not applicable (no UI change).

## D11 — persisted diagram with the cache stopped (2026-12-05)

Ordinary local environment from `dev` code (`f329802`): `npm run dev:archloom -- --local --mock-email --diagram-persistence` with `COMPOSE_PROJECT_NAME=nx-learning`. The applications were found stopped (infrastructure running); they were started for this test and stopped again afterwards. Compose config hashes of `postgres`, `kafka` and `redis` matched the running containers beforehand, so nothing was recreated. Browser: `chrome-devtools-viva` isolated context (`archloom-browser` not exposed), Clerk development Owner test account, mock email.

| Step | Actual result |
|---|---|
| Baseline | 6 projects, 1 collaborator (row digests recorded), 0 diagrams, 3 tombstones, all outbox rows `PUBLISHED`, deletion group lag 0 |
| Create synthetic project, add EC2 and PostgreSQL, connect, autosave | Diagram GET 200: revision 3, 2 nodes, 1 edge |
| `docker stop nx-learning-redis-cache-1` only (08:35:33Z) | exit 0; port 6380 refused; limiter, PostgreSQL, Kafka start times unchanged; apps listening |
| Hard reload | revision 3 restored: EC2, PostgreSQL, 1 edge |
| Add S3, connect to EC2 | PUT 200 twice; revision 5, 3 nodes, 2 edges; database row `updatedAt` 08:36:22Z, during the outage |
| Hard reload | revision 5 restored: 3 nodes, 2 edges |
| `docker start nx-learning-redis-cache-1` only | healthy, `PONG`, `dbsize` 0 |
| Delete the project in the UI | Project and diagram GET 404 `PROJECT_NOT_FOUND`; `Diagram`, `DiagramVersion`, `DiagramSaveOperation` rows for it 0; lifecycle event `PUBLISHED`; one `KAFKA` tombstone (partition 0, offset 3), processed 3 s after deletion; consumer lag 0 |
| Existing data | 6 projects and 1 collaborator with identical digests; mail outbox unchanged (13 `PUBLISHED`) |

`docker stop` / `start` were used instead of the Compose commands so that only the named container was addressed.

## Infrastructure review before publication (2026-12-05)

| Item | Verified implementation |
|---|---|
| Dedicated credential | `DIAGRAM_CACHE_REDIS_PASSWORD`, 64 hex characters, differs from the limiter password (compared by digest); ignored mode-600 file |
| Image entrypoint | **Not replaced.** `docker-entrypoint.sh` still runs, with `sh` as its first argument: it applies `umask 0077` (observed on PID 1) and execs the shell. Its `redis-server`-only branch is not applied: (a) root-to-`redis` privilege drop and data/config permission fixes, replaced by `user: redis` and an unwritten tmpfs; (b) loading the optional bundled modules, which no requirement needs |
| Non-root | PID 1 `redis-server`, UID/GID 999, `CapEff` 0 |
| Password on stdin | PID 1 command line `redis-server *:6379`; stdin is a pipe; 0 processes carry the password in arguments |
| Ephemeral storage | tmpfs `/data` 1 MiB, empty; no mounts or volume; AOF `no`, `save ""` |
| Optional profile | default `postgres,redis`; `notifications` adds `kafka`; only `caching` adds `redis-cache` |
| Health check | `REDISCLI_AUTH=... redis-cli ping`; without authentication the server answers `NOAUTH` |
| Memory | `maxmemory` 64 MiB, `allkeys-lfu`, container limit 128 MiB |
| Disclosure | 0 occurrences in container logs and diff; visible to `docker inspect` (limitation below) |
| Existing services | `compose.yaml` only adds lines; config hashes of `postgres`, `kafka`, `redis` match the running containers |
| Exercise safety | Script refuses without the cache variable (run in the limiter container: `not the cache container`, exit 1) and, added in this review, unless the server reports `allkeys-lfu` (limiter with its credential deliberately injected: `refusing: not an allkeys-lfu cache`, exit 1, `dbsize` 1 to 1, `evicted_keys` 0). `ttl` and `cleanup` re-run on the cache: pass. The earlier `lfu` run predates the guard; its phase is unchanged |

## Independent review findings G1 and G2 on `7abfaec` — corrections

Recorded before publication; publication, CI, review, merge and recreation followed (see Operational closure).

Findings supplied by the developer. Authorized scope: G1 and G2 only.

| ID | Finding | Correction |
|---|---|---|
| G1 | The exercise run id reached key names and the cleanup `SCAN` pattern unchecked | `01-exercises.sh` refuses (exit 2) an empty or absent id, or any character outside `A-Z a-z 0-9 _ -`, under `LC_ALL=C`, before the first Redis command. Environment and `allkeys-lfu` guards retained |
| G2 | The cache credential was written into a configuration line without a format check | `redis-cache` starts only for exactly 64 hexadecimal characters (either case); the refusal is fixed text. `.env.example` states the rule |

Regression check: `evidence/01-validation-test.sh` (disposable Compose project, generated credentials, no published port or volume; removes its own container and network).

| Check | Result |
|---|---|
| Missing, 63, 65, non-hex, quote and newline injection, trailing space, embedded newline | Each exits 1 with the fixed refusal; server never starts; value not printed |
| Valid credentials, upper and lower case | Healthy; unauthenticated `NOAUTH`, authenticated `PONG`; user `redis`, no mounts, 1 MiB tmpfs, 128 MiB, credential not in logs |
| 15 unsafe run ids in 3 phases, plus no id | 46 refusals; no `SET`, `DEL`, `SCAN`, `CONFIG GET`, `GET` or `DBSIZE` reached the server; a foreign sentinel key unchanged |
| Valid `ttl` and `cleanup` | Pass; cleanup removed only its own run |
| Retained guards | `not the cache container`; `refusing: not an allkeys-lfu cache` |
| Fails without the fix | Old `compose.yaml`: `short credential started`. Old script: `unsafe run id accepted` |
| Existing instances | Container ids, start times, limiter `run_id`, `dbsize`, settings, volumes and networks identical before and after the test. Running cache: healthy, authenticated, ephemeral; `ttl` and `cleanup` with a valid id pass, `*` refused; real credential already has the required format |
| Compose | Valid; profiles unchanged; config hashes of `postgres`, `kafka`, `redis` match the running containers |

The running `redis-cache` container was **not** recreated: it still has the earlier startup command, so its config hash now differs and G2 takes effect there only after a developer-approved recreate (it holds nothing durable). D11 and the other earlier runtime evidence concern behaviour these corrections do not touch.

Oversight records: the review loop for PR #47 stays `BLOCKED` at correction round 0 of 3; its state was not reset or edited, and a terminal loop cannot record or publish a round. These corrections are therefore a developer-authorized manual change outside the loop. A manually posted review request was denied by the permission classifier on 2026-12-05 and was not retried.

## Redis exercises (run ID `20261205104930`)

| Exercise | Actual result |
|---|---|
| PING, SET, GET, EXISTS, DEL | `PONG`, `OK`, value, `1`, `1`; afterwards `EXISTS 0`, `GET (nil)` |
| Expiring key | `TTL 60`, `PTTL 59988` |
| Non-expiring learning key (deleted at once) | `TTL -1`, `PTTL -1` |
| Missing key | `TTL -2`, `PTTL -2` |
| Overwrite with `EX 30` | `GET "v2"`, `TTL 30` |
| Expiry with `PX 3000` | value, `PTTL` 2984 then 1975, then `(nil)`, `TTL -2`; `expired_keys` 0 to 1 |
| INFO | empty cache `used_memory` 969.59K; `keyspace_hits` 11, `keyspace_misses` 7 after the TTL phase |
| LFU eviction | bounded loop (maximum 2000 x 64 KiB, stops at 300 evictions): 1100 writes, `used_memory` 63.92M, `evicted_keys` 316, `dbsize` 804 |
| LFU illustration | `OBJECT FREQ` hot 12, cold 5; survivors hot 10/10, cold 6/10, fill 788/1100. LFU is approximate; another run can differ |

What the outcomes mean:

| Outcome | What the client sees | Server counter |
|---|---|---|
| Hit | the value | `keyspace_hits` |
| Miss | `(nil)` | `keyspace_misses` |
| Expired | `(nil)`, same as a miss | `expired_keys` |
| Evicted | `(nil)`, same as a miss | `evicted_keys` |
| Connection failure | an error, no reply at all (`Could not connect to Redis ...`, port refused) | none |

A future client (13A.02) must treat the last row as a cache bypass, not as a miss it may cache an answer for without limits.

## Rate-limiter isolation, restart and outage

- Instances: limiter `run_id a319cebf…` (container `1e4f38cef90d`), cache `run_id d353a7f7…`, `61214b56…` after restart (container `c668d344446f`).
- Limiter before, after eviction, after cache restart and with the cache stopped: 128 MiB, `noeviction`, `appendonly yes`, `everysec`, volume `archloom-redis-data`, restarts 0, healthy.
- Sentinel `archloom:learning:13a01:<runId>:sentinel` (TTL 3600 s, outside the limiter namespace): TTL 3461, 3445, 3431, 3305 s at matching wall-clock offsets; then deleted. No limiter or quarantine key was written.
- Compose config hashes of `postgres`, `kafka` and `redis` computed from the new file equal those from `dev` and those on the running containers.
- Cache stopped: exit 0. Next.js `/` 307, Project Service unauthenticated `GET /api/projects` 401 (it has no health route), Diagram `/health` 200, PostgreSQL accepting, Kafka broker answering.
- Authenticated read-only smoke with the cache stopped (`chrome-devtools-viva` isolated context, because `archloom-browser` is not exposed; Clerk development Owner test account; mock email): project list 200 (0 projects), shared list 200 (0), diagram of an unknown project 404 `PROJECT_NOT_FOUND`, no token 401. Console: Clerk development warnings, `ERR_NAME_NOT_RESOLVED` resource errors during sign-in, and the two expected 404/401. Signed out and page closed.
- Read-only row counts: `Diagram` 0, `DiagramVersion` 0, `DiagramSaveOperation` 0, tombstones 3.

## Verification

| Check | Command | Result |
|---|---|---|
| Compose validation | `docker compose -p nx-learning … --profile caching --profile notifications config -q` | PASS |
| Install (no dependency change) | `npm ci`; `git diff --exit-code -- package.json package-lock.json` | PASS |
| CI selector / pipeline policy / launcher tests | `node --test tools/ci/select-projects.test.mjs`, `tools/ai-controller/task-policy.test.mjs`, `tools/dev-archloom.test.cjs` | PASS 6/6, 12/12, 14/14 |
| TypeScript / ESLint / build | `nx run diagram-service:{prisma-generate,typecheck,lint,build}` | PASS |
| Unit tests | Diagram Service Jest, integration specs excluded | PASS 361/361, 14 suites |
| Integration tests | — | NOT RUN (no application change) |
| Task-policy diff check | `task-policy.mjs check tmp/ai-loop/task.json 93bfef0` | PASS: `DIFF CONFIRMED: STRICT`, exit 0 (new files included by intent-to-add) |
| Secret scan | gitleaks v8.30.0 (the CI pin), changed files | PASS: no leaks in the 8 changed files; synthetic positive control detected (exit 17). Full snapshot and commit range: CI |
| Cache password absent from diff and container logs | fixed-string search | PASS: 0 matches in diff, container logs and run files |
| Git diff check | `git diff --check` | PASS |
| Hosted CI, Codex review | — | NOT RUN |

## Operating the cache

Run from a checkout that contains the new service. Always name `redis-cache`; never run an untargeted `up`, `restart` or `down` against project `nx-learning`.

```sh
# once: generate the dedicated credential into the ignored app-local file
(umask 077; printf 'DIAGRAM_CACHE_REDIS_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> apps/diagram-service/.env.local)

# zsh/bash array; APP is the checkout whose ignored Project Service configuration satisfies Compose interpolation
E=(-p nx-learning --env-file "$APP/apps/express-api/.env.local" --env-file apps/diagram-service/.env.local --profile caching)
docker compose "${E[@]}" config -q                                              # validate; never print `config`
docker compose "${E[@]}" up -d --no-deps --wait --wait-timeout 60 redis-cache   # start
docker compose "${E[@]}" restart redis-cache                                    # discards all entries
docker compose "${E[@]}" stop redis-cache                                       # stop

# authenticated CLI without putting the password on a command line
docker exec -it nx-learning-redis-cache-1 sh -c 'REDISCLI_AUTH="$DIAGRAM_CACHE_REDIS_PASSWORD" redis-cli'

# exercises
docker exec -i nx-learning-redis-cache-1 sh -s <runId> ttl     < docs/context/feature-specs/13a-redis-caching/evidence/01-exercises.sh
docker exec -i nx-learning-redis-cache-1 sh -s <runId> cleanup < …/01-exercises.sh   # between phases
docker exec -i nx-learning-redis-cache-1 sh -s <runId> lfu     < …/01-exercises.sh
```

The password must be exactly 64 hexadecimal characters; the service refuses to start otherwise. A run id may use only letters, digits, `_` and `-`. The Project Service launcher does not start this service: it names `postgres`, `kafka` and `redis` explicitly and enables no `caching` profile.

## Architecture, security and deviations

- Isolation: separate container, port, credential and memory settings; no volume.
- Beyond the spec, to meet R3 and R4: the server runs as the non-root `redis` user; configuration (including the password) is passed on stdin, so it is not in process arguments; a 1 MiB tmpfs covers the image's `VOLUME /data`.
- The image entrypoint runs, but not its `redis-server` branch (see the infrastructure review): optional bundled modules are not loaded (only the built-in `vectorset` is listed).
- Optional LRU versus LFU comparison: NOT RUN.
- No dependency, source, migration, grant, Kafka or CI change.

## Operational closure (2026-12-05)

Developer authorization: PR #48 manually merged; combined-review recovery for D13 accepted; documented launcher-test instability and remaining local infrastructure limitations accepted for this unit; cache-only recreation and final verification authorized. Application caching stays disabled.

### Review history

| Item | Fact |
|---|---|
| PR #47 | Merged (`cc439bf`) before any native independent review; it never received a Codex review |
| Original loop | `BLOCKED / OUT_OF_SCOPE_DIFF`, round 0 of 3. Not reset, edited or re-run; it did not succeed |
| PR #48 | Forward fix for G1 and G2, revision `6f9b987`, merge `ba33d97` |
| Hosted CI | Run 47506856669 on `6f9b987`: PASS |
| Codex | Requested for exactly `6f9b987`: completed, no findings, 0 reviews and 0 inline comments. CodeRabbit skipped the draft |
| Limit of that evidence | The request asked for the whole 13A.01 change on `dev` to be reviewed with the correction, but the receipt names only the revision and does not independently establish that all original PR #47 content was reviewed |
| D13 | PASS under the combined-review recovery the developer explicitly accepted |
| Correction accounting | One manual batch (G1 and G2), zero automated correction rounds on either PR; cumulative 1 of 3 |

### Preflight, recreation and verification

Evidence: `evidence/01-recreate-output.txt`. Remote `dev` was `ba33d97`; `compose.yaml` there equals the accepted revision (blob `b13461545c40fa00a1559f593fd6d38147b7d145`); approved overview and specification blobs unchanged. Before recreation the cache held no keys, and the config hashes of `postgres`, `kafka` and `redis` computed from the merged file matched the running containers. The credential in the ignored mode-600 file has the required 64-hex format and the same digest as the running one; nothing was generated or rotated.

| Check | Result |
|---|---|
| `up -d --no-deps --force-recreate --wait --wait-timeout 60 redis-cache` | exit 0, healthy; no other service addressed |
| Cache identity | `c668d344446f` to `28105222f8e5`; new `run_id`; config hash now equals the merged file; startup command contains the 64-hex check |
| Runtime | Redis 8.2.11, same image digest; user `redis` (UID 999), `CapEff` 0; `127.0.0.1:6380` only; `maxmemory` 64 MiB, `allkeys-lfu`; container limit 128 MiB; tmpfs `/data`, no mounts or volume; AOF `no`, `save ""`; `dbsize` 0 |
| Authentication | Unauthenticated `NOAUTH`; authenticated `PONG`; credential absent from container logs |
| Valid `ttl` (run id `closure-20261205111337`) | exit 0; short-lived entry gone, `expired_keys` 0 to 1 |
| Unsafe run ids containing `*` (4 invocations) | each exit 2; `SET`, `DEL`, `SCAN`, `GET`, `DBSIZE` and `CONFIG GET` call counts unchanged; synthetic probe key intact |
| Valid `cleanup` | exit 0; removed the one probe key; final `dbsize` 0 |
| Guards | `not the cache container` re-checked (exit 1, before any Redis command); the `allkeys-lfu` check passed on the cache. Its refusal on another policy was not re-run (earlier evidence retained; script unchanged from the accepted revision) |
| Rate limiter | Same container, start time, `run_id`, config hash, volume; `noeviction`, 128 MiB, `appendonly yes`, `everysec`; `dbsize` 1 before and after; no learning keys |
| PostgreSQL and Kafka | Same containers, start times, volumes; healthy |
| Applications, other stacks | Ordinary applications (3000-3003) stopped before and after, not started; demo listeners 4310, 3911, 3913 unchanged; `nx-learning-1307` created containers unchanged |

Not repeated: memory-pressure exercise (eviction settings equal the accepted configuration), malformed-credential cases, the 46 unsafe-invocation regression and D11 (earlier evidence retained). Application tests and builds: NOT RUN (no source change).

### Launcher-test instability (accepted, cause unproven)

`tools/dev-archloom.test.cjs`, ten local runs on `tools/` identical to `dev` after PR #48 publication: six 14/14; runs 4, 6, 8 (11/14) and 10 (13/14) failed in tests 2, 4, 5, 6 and 8, all in waits of about 10 s. The 1-minute load average was about 190 to 410 and some runs passed at similar load: load is a plausible contributor, not a proven cause. The tests passed in hosted CI. No test or tool was changed. Recorded as technical debt.

### Running state after closure

`redis-cache` running and healthy, recreated from merged `dev`, empty. `redis`, `postgres`, `kafka` running and healthy, untouched. Ordinary applications stopped. Separate UI demo stack left running.

## Remaining issues and limitations

- Local single-node infrastructure only; no cloud or production deployment. Application caching is not implemented or enabled.
- Launcher-test timing instability: accepted technical debt, cause unproven.
- Future hardening (non-blocking): the entrypoint's own privilege drop would also set `no-new-privileges` and empty the capability bounding set; here `NoNewPrivs` is 0 and only `CapEff` is empty. `security_opt: no-new-privileges` would close that.
- Observed, pre-existing, out of scope: the rate-limiter `redis` runs as root for the same entrypoint reason (UID 0 on PID 1). It was not changed.
- The cache password lives only in the feature worktree's ignored file and in the container environment. As with the rate limiter, anyone with Docker access can read it with `docker inspect`. Removing the worktree loses the file; regenerate and recreate the container (nothing durable is lost). 13A.02 needs the value in the Diagram Service configuration of the checkout it runs from.
- No restart policy (same as the other services): after a Docker restart, start the cache explicitly.
- The running container was created from the feature worktree. A checkout without this service reports it as an orphan; `--remove-orphans` would remove it (disposable).
- Observed, pre-existing and untouched: the running infrastructure's Compose working directory is `nx-learning`, while the application runs from `nx-learning-1307`; a second project `nx-learning-1307` holds two never-started containers and a volume `nx-learning-1307_postgres-data`.

## Running state before the forward fix (2026-12-05, history)

`redis-cache` running and healthy, empty. `redis`, `postgres`, `kafka` healthy with unchanged IDs and start times. Ordinary applications (3000–3003) stopped, as found before the D11 run. A separate UI demo stack on 4310/3911/3913 belonging to other work was left running.

## Documentation and handoff

- Tracker rows updated: 13A, section 3P.
- Next proposed unit: 13A.02 (cache client; specification not yet written or approved; not started).
- Merges: PR #47 and PR #48 by the developer.
- Developer acceptance: scoped local operational acceptance of 13A.01 (2026-12-05).
- Closure documentation: developer authorized one commit on `docs/redis-cache-infrastructure-acceptance`, its push and a documentation-only PR to `dev`; CI and review results for it are recorded on that PR. Merge is manual.
