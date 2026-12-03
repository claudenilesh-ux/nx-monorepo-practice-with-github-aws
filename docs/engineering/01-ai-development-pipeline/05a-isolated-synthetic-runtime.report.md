# Unit 05A — Runtime verification report

PARTIAL: pure fixed Docker plan and inspection validator plus eight fixture tests authored (112 combined expected). Dependency PR #33 accepted; baseline 1ca8f92f32f7bb0dfd04d9e28b87b08013d6decf. No actual Docker workload run, image pull, live AI, paid API, credentials, product modifications or merge. Real image provenance, daemon verification, resource/timeout/cleanup evidence and actual isolated runtime smoke remain pending. No production sandbox claim.

Initial revision 535fed2: 112/112 hosted policy tests PASS, secret scan PASS; full CI in progress at first inspection. Hardened pre-start validation, image configuration, restart/healthcheck, OOM distinction and exact-ID cleanup. Added bounded synthetic Docker harness and eight new tests (120 expected). Actual Docker smoke NOT RUN; local daemon and image review required. No AI execution, paid API, pull or merge.

## 05C hardening and actual runtime verification — 2026-12-03

Note: the D3 implementation, test totals, file hashes and runtime identifiers in this section are superseded by section 05D below, and the F4 authorization behaviour by section 05E.

Status: LOCAL VERIFICATION COMPLETE, awaiting independent review. Not committed, pushed or merged; hosted CI NOT RUN on these changes. This section supersedes the "actual smoke NOT RUN" statements above.

### Tested identity
- Base HEAD 16e507bad0910c1357d7d805d0bea60ad5fd3a3e (PR #34) plus uncommitted working tree.
- `git diff -- tools | shasum -a 256`: 79e1e7664202128b03709136838e6042c92d1da30edd9d58809c90123cee5f1c
- File SHA-256:
  - isolated-runtime-policy.mjs 5e101ea73e14d2768edb28f189d1cb4cfb98a88c51379a5144d26cb77952948a
  - isolated-runtime-policy.test.mjs 3ea796f9c75c7c936870816ac952407833c13e5d419c53ad0fa4e9d5361b842f
  - synthetic-docker-harness.mjs 79588e6110711a454c1d3dd04aac860268fd2f710d6c11da7b9bb26f9111750d
  - synthetic-docker-harness.test.mjs a2308fddf4a579c1b8e65beb3a0d35f5d331e23efd5fb8d1e702677205e9eb5f
- Also changed: this report and the 05a specification (05C section).
- Node 22.23.2 (host). Docker client/server 29.9.3, server linux/amd64, LinuxKit 7.0.14, cgroup v2, runc, builtin seccomp, containerd image store, Intel Mac.

### Tests
`node --test tools/ai-controller/*.test.mjs`: 140 pass, 0 fail, 0 skipped (120 baseline plus 20 new). Existing fixtures were updated for the new required inspection and image fields. `git diff --check` clean.

| Finding | Correction | Regression tests | Real daemon evidence |
|---|---|---|---|
| F1 ambiguous create | Always fails; reconcile or CLEANUP_UNCONFIRMED | 2 | ambiguous-created, ambiguous-lost |
| F2 cleanup identity | Full ID and name; ownership label; both-absence | 3 | renamed, external-removal |
| F3 deadlines | 45 s run, 10 s command, 20 s cleanup, 3 s reconcile | 5 | total-deadline |
| F4 command allowlist | Exact shapes; observed owned IDs only | 1 | all harness runs pass through the guard |
| F5 isolation validation | Groups, cgroupns, runtime, kernel paths, seccomp | 2 plus 1 network | probe |
| F6 in-container limits | cgroup v2 files, mountinfo, statfs, noexec | 1 | probe |
| F7 diagnostics | Fixed codes, identity, timings | 2 | every scenario |
| F8 internal lifetime | Exit 124 without harness action | 2 | expiry, two orphan runs |
| F9 image | linux/amd64, Node 22.23.2, reviewed digest | 1 | image inspect and probe |

### Image provenance
| Item | Value |
|---|---|
| Tag reviewed | docker.io/library/node:22.23.2-alpine |
| Index digest | sha256:b6f26b36c8ff49624cfdac716b8ea1138d606df02586a77d364bb5536a634f85 |
| linux/amd64 manifest digest (pulled) | sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50 |
| Config digest | sha256:d8123cc242555fddfbc6735537cc6c78c3e33807fcf82b585c840e8cd36353d9 |
| Local image ID | sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50 (equals manifest digest under the containerd store) |
| Source | nodejs/docker-node bc0a422bce0f729dd85790639d9f1918143f1235, 22/alpine3.24, base alpine 3.24 |

Index, manifest, config and attestation bytes were hashed locally and matched their digests. The SLSA v0.2 attestation names the same manifest and source revision. docker-library/official-images library/node at a5431737223d lists the 22.23.2-alpine tag with that revision. One pull, by manifest digest, anonymous empty Docker config, 12:37:56Z–12:38:19Z. No other image pulled or built.

### D1–D15 (final run 12:45:32Z–12:46:05Z)
Probe container eced3cd1bd178533b21d401db005419fc9b494ceec2ff8a094e43735a473542f, name archloom-synthetic-76ead1ac38d4c8e1cb3eac5a239f7104.

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| D1 | Reviewed image ID | inspect Image equals local ID | PASS |
| D2 | UID/GID 65534 | in-container IDENTITY, GROUPS | PASS |
| D3 | Network none, loopback only | inspect none; in-container NETWORK under the amendment below | PASS with deviation, reviewer decision |
| D4 | Read-only root | inspect; denied write and ro mount | PASS |
| D5 | Capabilities dropped | inspect ALL; five capability masks zero | PASS |
| D6 | NoNewPrivs | in-container status | PASS |
| D7 | No host mounts, devices, ports, socket | inspect binds null, mounts 0, devices 0, ports 0; socket absent | PASS |
| D8 | 0.5 CPU, 128 MiB memory and swap total, 32 PIDs | inspect; cpu.max, memory.max, memory.swap.max 0, pids.max | PASS |
| D9 | tmpfs 16 MiB noexec nosuid nodev | mountinfo, statfs, denied execution | PASS |
| D10 | tmpfs write, read, delete | TMPFS_WRITE | PASS |
| D11 | Permitted environment names only | HOME, PATH, NODE_VERSION, YARN_VERSION; in-container allowlist | PASS |
| D12 | Healthcheck and restart disabled | NONE, no | PASS |
| D13 | Exact marker, exit 0 | observed | PASS |
| D14 | verified and cleanupConfirmed | both true | PASS |
| D15 | Independent absence | separate docker ps by full ID and by name, both empty | PASS |

D3 deviation: the first real probe failed with PROBE_CHECK_NETWORK. A same-hardening diagnostic container showed bonding_masters plus erspan0, gre0, gretap0, ip6_vti0, ip6gre0, ip6tnl0, ip_vti0, sit0 and tunl0, all without IFF_UP, with no IPv4 route and IPv6 routes and address only on lo. The original `['lo']` assertion cannot pass on this kernel. The replacement allows only those names while down and additionally checks routes and addresses.

### T1–T10 (same final run)
Container 9dfdec695518b43cdbaac49a55fc7d266db392844667e82d96aae990b67565fd, name archloom-synthetic-37763920f0a6f48587dbdb4314e24cff.

| ID | Requirement | Evidence | Status |
|---|---|---|---|
| T1 | Unique container | generated name and full ID | PASS |
| T2 | Safe configuration before start | inspect at 220 ms, start at 275 ms | PASS |
| T3 | Reaches running | observed running | PASS |
| T4 | Workload timeout detected | 1 s host deadline, workload 1302 ms | PASS |
| T5 | SIGKILL on exact ID | kill at 1320 ms on that ID | PASS |
| T6 | Exit observed | inspect status exited | PASS |
| T7 | Exit 137 | observed | PASS |
| T8 | OOMKilled false | observed | PASS |
| T9 | Times recorded separately | workload 1302 ms, container 1038 ms, total harness 1900 ms | PASS |
| T10 | Removed, ID and name absent | harness and independent check | PASS |

The 1 s value is a polling deadline measured from the start request, not a strict kill-at-1-second guarantee.

### Deadline, expiry, ambiguity and cleanup
Probe timings (ms): image inspect 70, create 123, start 234, workload 404, container 271, cleanup 289, total 1059.

| Scenario | Result | Total ms / cleanup ms | Cleanup |
|---|---|---|---|
| expiry | OK, exit 124, no kill, container 3218 ms | 3981 / 320 | confirmed |
| total-deadline (tightened to 1500) | TOTAL_DEADLINE | 1907 / 405 | confirmed |
| ambiguous-created (response discarded after real create) | CREATE_AMBIGUOUS | 605 / 373 | reconciled, removed |
| ambiguous-lost (request never sent) | CREATE_AMBIGUOUS, CLEANUP_UNCONFIRMED | 3198 / 3079 | unconfirmed by design; name independently absent |
| renamed (externally, after logs) | IDENTITY_CHANGED | 1067 / 277 | removed by exact ID |
| external-removal | EXTERNAL_REMOVAL | 984 / 160 | absent; not removed by harness |
| orphan expiry mode (no harness wait or kill) | exit 124 at 3232 ms | n/a | removed by verification script |
| orphan timeout mode | exit 124 at 8157 ms | n/a | removed by verification script |

Fault scenarios use the real daemon with faults injected around the real transport.

An earlier run of total-deadline enforced the bound but labelled it OBSERVE_FAILED/COMMAND_TIMEOUT; classification was fixed and covered by a test before the final run. A mislabeled running-phase inspection code (now RUNNING_REJECTED) was also corrected.

### Preservation
29 synthetic containers were created over all runs in this session, including earlier iterations and one network diagnostic; zero remain. Container IDs, status, start times and restart counts for PostgreSQL, Kafka and Redis, plus volumes, networks and images, were identical before and after (baseline taken after the pull). Feature 13 HEAD 7e5ae31a413263dd355fcc17b7eaaac01780c8ee and its status, diff, staged, untracked and env-file hashes match the pre-change values. No AI invocation by the pipeline, paid API, deployment or merge.

### Remaining limitations
- Node 22.23.2 is superseded; official-images currently lists 22.23.5. Moving requires a new review.
- The attestation is not a verified signature. The x64 musl Node binary comes from unofficial-builds.nodejs.org with a checksum pinned in the Dockerfile.
- Internal lifetime is a JavaScript timer, not a kernel limit; it relies on the fixed workload and bounded probe child processes. An orphaned container exits but is not auto-removed.
- Deadlines are enforced through per-command timeouts of the synchronous Docker CLI; an injected transport that ignores its timeout cannot be preempted. Cleanup time is additional to the run deadline.
- A create materializing after the 3 s reconcile window stays CLEANUP_UNCONFIRMED and needs manual inspection by the reported name.
- Seccomp enforcement is shown by filter mode and one denied syscall (unshare of a user namespace), not the whole profile.
- Masked and read-only paths are checked as a required subset.
- The local daemon, binary and kernel remain trusted. This is not a production sandbox; executeLiveRuntime still throws.

## 05D D3 fail-closed network verification — 2026-12-03

Note: the test totals, tools diff identity, harness file hashes and runtime identifiers in this section are superseded by section 05E. The D3 implementation is unchanged.

Status: LOCAL VERIFICATION COMPLETE, awaiting independent review. Not committed, pushed or merged; hosted CI NOT RUN.

### Why
Source review of the 05C network check found that it accepted empty or malformed tunnel flags, empty route and address files, a non-::1 IPv6 address or foreign destination on lo, and never read IPv4 addresses. 05C had no test for unreadable evidence.

### Change
One probe check NETWORK is replaced by NETWORK_INTERFACES, NETWORK_ADDRESSES and NETWORK_ROUTES implementing the 05D contract in the specification. No harness change; Docker arguments, capabilities, seccomp and other checks are unchanged.

### Tested identity
- Base 16e507bad0910c1357d7d805d0bea60ad5fd3a3e plus uncommitted working tree.
- `git diff -- tools | shasum -a 256`: b3789395f302be8ca1bb331907cc270fc01c4c68a6f3513004fbfd4cb9683c30
- File SHA-256:
  - isolated-runtime-policy.mjs fa2b7712fd4ecb1f612b2327849487e05efb228e9e87e8711bded92889e58dd2
  - isolated-runtime-policy.test.mjs 771230d19896ad75a37f4acc91f8ea6df09e14c152dd39b4e8bc67de7b3fe6b4
  - synthetic-docker-harness.mjs 79588e6110711a454c1d3dd04aac860268fd2f710d6c11da7b9bb26f9111750d
  - synthetic-docker-harness.test.mjs a2308fddf4a579c1b8e65beb3a0d35f5d331e23efd5fb8d1e702677205e9eb5f
  - 05a specification 5051e79432721c272fdaa1da136fd69550f91ffcedb9e69b3af09510398612e9

### Tests
Node 22.23.2, `node --test tools/ai-controller/*.test.mjs`: 148 pass, 0 fail, 0 skipped (140 previous, minus 1 replaced network test, plus 9 D3 tests). The tests execute the real probe source in a Node vm against views captured from the reviewed daemon.

| D3 test | Rejected cases covered |
|---|---|
| captured view accepted | positive control |
| strict flags | missing tunnel and lo flags; empty, blank, text, `0x`, decimal, no newline, trailing text, uppercase prefix, signed, over 32 bits |
| allowed interfaces | each of 9 tunnels active; unexpected name idle and active; tunnel with loopback flag; lo missing, down, without loopback flag; empty and unreadable directory; bonding_masters not a file |
| netlink addresses | non-zero exit, spawn error, stderr, malformed, blank line, truncated, empty, IPv4 loopback absent, duplicate, 10.0.0.1 and 127.0.0.2 on lo, /0, global scope, 2001:db8::1 on lo, addresses on tunnel |
| procfs IPv6 addresses | missing, empty while ::1 reported, entry while none reported, malformed, truncated, duplicate, foreign address on lo, address on tunnel |
| IPv4 main table | missing, empty, wrong header, truncated, interface route, default on lo |
| IPv4 all tables | command failures as above, empty, default on lo, 10/8, /7, invalid octet, tunnel device, foreign source, gateway, other table |
| IPv6 routes | missing, empty, ::1 absent, malformed, truncated, foreign destination on lo, wrong prefix, usable default on lo, default with gateway, tunnel device, command failures, netlink default, prefix or tunnel route |
| valid empty IPv6 | accepted with and without the reject entry; missing file, failed command, orphan ::1 route rejected |

### Actual runtime evidence (12:56:24Z–12:56:58Z)
Probe container 0f10b19dc72e26df40ad3e338e04e9b1f71f3d3781bf8e71c85e7b41fe042757: all checks including the three network checks PASS, exact marker, exit 0, workload 481 ms, total 1340 ms, cleanup 333 ms confirmed.

Network tables from a separate same-hardening diagnostic container (7e8d226a972dc90619006bea8d157f8f8748b453ccb9d28e6ab9b705bfe8cfe7, removed):

```
interfaces  lo 0x9; erspan0 0x1002; gretap0 0x1002; gre0 ip6_vti0 ip6gre0 ip6tnl0 ip_vti0 sit0 tunl0 0x80; bonding_masters (file)
addr        lo inet 127.0.0.1/8 scope host ; lo inet6 ::1/128 scope host
if_inet6    ::1 ifindex 01 /80h scope 10 flags 80 lo
route (v4 main)  header only
route4 all  local 127.0.0.0/8, local 127.0.0.1, broadcast 127.255.255.255; all dev lo table local src 127.0.0.1
ipv6_route  ::/0 lo metric ffffffff flags 00200200 (twice); ::1/128 lo flags 80200001
route6 all  local ::1 dev lo table local metric 0
```

| ID | Status in this run |
|---|---|
| D1, D2, D4–D12 | PASS: probe and pre-start inspection, same fields as the 05C table |
| D3 | PASS under the 05D contract; ::/0 reject entry exception needs reviewer acceptance |
| D13, D14 | PASS: exact marker, exit 0, verified and cleanupConfirmed |
| D15 | PASS: independent docker ps by ID and name |
| T1–T10 | PASS: container aa23fe04a671dad243aae002eaa9c2d74a2e2ce53bedf45692c371cbbc6e8e63, inspect 271 ms before start 351 ms, running observed, kill on exact ID at 1386 ms, exit 137, OOMKilled false, workload 1193 ms, container 1019 ms, total 1833 ms, ID and name absent |

| Scenario | Result | Total / cleanup ms |
|---|---|---|
| expiry | exit 124, container 3182 ms, confirmed | 3938 / 304 |
| total-deadline (1500) | TOTAL_DEADLINE, confirmed | 1913 / 402 |
| ambiguous-created | CREATE_AMBIGUOUS, reconciled and removed | 648 / 409 |
| ambiguous-lost | CLEANUP_UNCONFIRMED by design; name independently absent | 3188 / 3074 |
| renamed | IDENTITY_CHANGED, removed by ID | 1360 / 343 |
| external-removal | EXTERNAL_REMOVAL, absent | 1020 / 140 |
| orphan expiry / timeout | exit 124 at 3152 / 8177 ms, then removed | n/a |

### Preservation
11 synthetic containers in this task (two diagnostics, nine verification), 40 across all 05C and 05D runs; zero remain. PostgreSQL, Kafka and Redis IDs, states, start times and restart counts, plus volumes, networks and images, identical before and after. Feature 13 HEAD and status, diff, staged, untracked and env-file hashes identical. No image pull, AI invocation, paid API, deployment or merge.

### Remaining limitations
- The ::/0 reject entry is a non-loopback destination that must be tolerated.
- IPv4 addresses come from one source, netlink through the image's BusyBox `ip`. IPv6 addresses and routes have two.
- The grammar is bound to this kernel and BusyBox output. Other formats fail closed and need review.
- Policy routing rules, neighbor tables, netfilter state and tunnel link types are not inspected.
- The network view is a point-in-time check in probe mode only; timeout and expiry workloads do not repeat it.
- Rejection cases and the empty IPv6 case are simulated. They were not provoked on a real kernel, which would need a weakened container.
- The other 05C limitations still apply.

## 05E F4 transport authorization correction — 2026-12-03

Status: LOCAL VERIFICATION COMPLETE, awaiting independent review. Not committed, pushed or merged. Hosted CI NOT RUN until the reviewed implementation is published.

### Defect and correction
The previous guard added any full ID seen from create or a synthetic-name listing to one owned set, which permitted start, kill and removal without proof. Discovery, ownership and startup permission are now separate; the exact contract is specification section 05E. One harness correction: after an ambiguous create, an unproven discovered ID is no longer reported as `containerId`. D3 and the policy files are unchanged since 05D.

### Tested identity
- Base 16e507bad0910c1357d7d805d0bea60ad5fd3a3e plus uncommitted working tree.
- `git diff -- tools | shasum -a 256`: c952fabb70594b7c6f7898765ea1e4a7a67e9c31591981de012f10e6014b2239
- File SHA-256:
  - isolated-runtime-policy.mjs fa2b7712fd4ecb1f612b2327849487e05efb228e9e87e8711bded92889e58dd2
  - isolated-runtime-policy.test.mjs 771230d19896ad75a37f4acc91f8ea6df09e14c152dd39b4e8bc67de7b3fe6b4
  - synthetic-docker-harness.mjs 1eae3b98be969fa55adc81e7edcd73d77aa25c1ac44ec696270f05099fe91adb
  - synthetic-docker-harness.test.mjs ebc9a31c86f300720decf893725a17f99b890a2e09dec5fac3ea9846331099cf
  - 05a specification 0f71b661ba0917b3806e3891cd7c1f8767730b49dfff05599cc297652b4fb4c6

### Tests
Node 22.23.2, `node --test tools/ai-controller/*.test.mjs`: 160 pass, 0 fail, 0 skipped (148 at 05D plus 12 F4 tests). The earlier F4 shape test was extended for the vacancy requirement.

| Required case | Covering test (`F4 ...`) |
|---|---|
| Discovered ID without proof cannot be started, killed, removed | discovered and created IDs may be inspected but not mutated; listing before this execution creates confers no authority |
| Mismatched label; unexpected image | mutation authority needs exact full ID, reviewed image and execution label |
| Ownership alone cannot start | verified ownership alone cannot start without the complete prestart inspection (15 violations and ownership-only fields) |
| Only approved commands | owned synthetic container permits only the approved command shapes; guard passes every harness command |
| Renamed owned container removable | a renamed container with this execution label stays removable by exact ID |
| Ambiguous create cannot authorize unrelated | ambiguous create cannot authorize an unrelated container; harness reconciliation through the guard |
| No carry between executions | authorization cannot carry into another execution; guard is bound to one execution |
| Failed or mismatched inspection revokes | a later failed or mismatching inspection revokes authority; start and removal authority are single use |

### Actual Docker verification (13:20:14Z–13:20:22Z)
Reviewed image sha256:b64da1de5a51067ab8e75f0bc8dbd0905d8894baa22261f439a4572f41291e50. Fresh guarded transport for every scenario. Ownership label equalled the generated name and the prestart inspection preceded start unless stated.

| Scenario | Container ID | Observed | Cleanup by ID and name |
|---|---|---|---|
| 1 probe | 69a09591636964c29f05f311479e057a4ddc11ace636466cf5fcd2f98b65af7a | label match, prestart PASS, exit 0, marker | removed, both absent |
| 2 timeout | c9d64eef46cdc09fe6aad53841302b90e35d324e7534b3d7f1f79ed86581b442 | label match, prestart PASS, kill on exact ID, exit 137, OOM false, workload 1287 ms, total 1922 ms | removed, both absent |
| 3 ambiguous create (response discarded beneath the guard) | df1d3ea98457640b2f12172b6be520c85642496db2e518da69e6ebc685a5af98 | CREATE_AMBIGUOUS; discovered by name, ownership proven, never started | removed, both absent |
| 4 renamed after start | 6cc1509e9dc44fd7699668fca3460c48be894eaad552c7f47179824781117cdd | new name observed; IDENTITY_CHANGED | removed by ID; ID, old and new name absent |
| 5a unrelated synthetic container, before create | 573b68368869095c466941a7f8898273a26e9094f485f3b967f5b1afe4ea285c | inspect, start, kill, logs, rm rejected, also after a pre-create listing returned its ID; create over its name rejected | untouched (status created), then removed by the observer |
| 5b own container before inspection | 3cb60758b9eee00f6febf8885be569e7093278ccc6bdb1535e66f9e2613e3c90 | start, kill, logs, rm rejected; mutations of the unrelated container, other-name listing and second create rejected | see 5c |
| 5c own container, owned but renamed | 3cb60758b9eee00f6febf8885be569e7093278ccc6bdb1535e66f9e2613e3c90 | label and image match; another guard rejected for inspect and all mutations; start rejected, state stayed created; rm allowed once, second rm rejected | ID and names absent |
| 5d real name conflict, occupant labeled `unrelated` | occupant db6aa1b447f01f2dcc0ea8f9546bc196c5935e996dbe3a080843835c824c1235 | CREATE_AMBIGUOUS, CLEANUP_UNCONFIRMED, `containerId` null, no rm sent | occupant survived, then removed by the observer |
| 5e reuse of one transport | first 2e2743261309852e08165e2e95c6c9d74fa6c6d87931c5ab7529cbf82c99f978 | first run OK; second NAME_COLLISION after image inspection only, no create | first removed |

Remaining scenarios were repeated on the same diff (13:20:45Z–13:21:15Z):

| Scenario | Result | Total / cleanup ms |
|---|---|---|
| expiry | OK | 3913 / 291 |
| total-deadline | TOTAL_DEADLINE | 1942 / 408 |
| ambiguous-created | CREATE_AMBIGUOUS | 766 / 505 |
| ambiguous-lost | CREATE_AMBIGUOUS | 3142 / 3008 |
| renamed | IDENTITY_CHANGED | 1318 / 339 |
| external-removal | EXTERNAL_REMOVAL | 1092 / 134 |

Orphan runs: expiry exit 124 at 3155 ms, timeout exit 124 at 8164 ms; both then removed by the verification script. ambiguous-lost stays unconfirmed by design and its name was independently absent.

D1–D15 and T1–T10: probe and timeout above repeat on this diff with the same harness assertions; the field-by-field matrices in 05D otherwise stand, with unchanged policy files.

An earlier pass of these scenarios on this correction exposed the `containerId` evidence defect in 5d and a rename-leftover query in the verification script that checked an unrelated name. Both were fixed and all scenarios rerun; only the rerun is reported.

### Cleanup and preservation
23 synthetic containers in this task across both passes, 63 across 05C–05E; zero remain. PostgreSQL, Kafka and Redis IDs, states, start times and restart counts, plus volumes, networks and images, identical before and after. Feature 13 HEAD and status, diff, staged, untracked and env-file hashes identical. No image pull, dependency change, AI invocation by the pipeline, paid API, deployment or merge.

### Remaining limitations
- Daemon trusted; no protection against a malicious daemon or arbitrary code running as the same user.
- State can change between an inspection and the following command; authority reflects the latest response only.
- The guard requires ownership, not a running-state inspection, before kill and logs; the harness performs the running-phase check.
- The guard does not itself require image provenance inspection before create; the harness does.
- A failed removal needs a new inspection; the harness does not retry and reports CLEANUP_UNCONFIRMED.
- Reusing a spent transport is reported as NAME_COLLISION, which does not name the cause.
- Unexpected-image rejection is shown by unit tests only; one reviewed image exists.
- In CLEANUP_UNCONFIRMED evidence, the absence flags stay false when absence was never measured.
- Limitations of 05C and 05D still apply.
