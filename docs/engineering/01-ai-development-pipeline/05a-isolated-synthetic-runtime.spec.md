# Unit 05A — Isolated synthetic runtime verification

Dependency: PR #33 accepted; integration baseline 1ca8f92f32f7bb0dfd04d9e28b87b08013d6decf. Scope: prepare fixed Docker synthetic workload plan and strict inspection validator, no automatic container launch or image pull, no AI/provider/API/credential/deployment/publication/merge. No new dependency or existing CI modification.

D1 Reviewed immutable local image ID, unique synthetic container name, fixed probe or timeout workload only. Docker plan: network none, read-only root, nonroot 65534, all capabilities dropped, no-new-privileges, bounded memory/CPU/PIDs, isolated tmpfs, no host volumes/devices/ports, no shell, no image pull. Image provenance and Docker daemon trust are separate prerequisites.
D2 Probe checks actual UID/GID, allowed environment names, capability masks, NoNewPrivs, loopback-only network interfaces, read-only root mount, absence of standard Docker sockets, and temporary write/read/delete. No secret values or network calls. Timeout uses fixed harmless Node interval. Inspection validator checks identity, configuration, exact workload, resource settings and stopped exit. Fixture evidence is not live proof.
D3 Eight policy tests plus existing 104, expected 112 combined. Actual Docker runtime smoke not yet run. Operator must independently review image, daemon context and fixed plan, execute only synthetic workloads with bounded external timeout and confirmed cleanup, capture sanitized inspection, require probe marker and successful exit; timeout requires confirmed termination. Never accept stale or fabricated inspection. No Docker socket or host path mounted; no provider credentials. If Docker unavailable, report BLOCKED, do not weaken controls.
D4 This does not establish production OS sandbox or arbitrary agent containment. No live launch API; executeLiveRuntime always throws. Real operator enrollment, production state migration, multi-round signed execution, orphan reconciliation, provider entitlement/billing and explicit activation remain blocked. Unit 05B will implement or verify actual isolated smoke under separate reviewed boundary.

## 05B synthetic smoke harness
Create then independently inspect before start; fixed absolute Node entrypoint, disable inherited healthchecks and restarts, private IPC, explicit workdir, reject inherited image volumes and unexpected environment. Verify exact container ID, clean probe marker, intentional timeout kill distinct from OOM, stopped inspection, remove only exact owned full ID and confirm absence. Local Unix daemon and reviewed preloaded image required; no arbitrary commands or pulls. Bounded CLI calls and polling; ambiguous daemon failures report cleanup uncertainty, not success. Fixture tests only in hosted CI. Eight additional tests, 120 combined expected. Actual Docker smoke on operator machine remains required. No production sandbox or host crash cleanup guarantee.

## 05C runtime hardening (F1–F9)
Authorized correction of nine review findings plus one reviewed official image pull. No AI invocation, paid API, deployment, publication or merge.

- F1 Ambiguous create is always a failed run. A late container is reconciled and removed; if none appears within the reconcile window, cleanup is unconfirmed.
- F2 Cleanup identifies by full ID and name, removes only a full ID carrying the expected image and ownership label, and confirms absence by both. Rename or external removal fails the run.
- F3 Monotonic run deadline 45 s, command bound 10 s, separate cleanup window 20 s, reconcile window 3 s. Callers may only tighten. Workload time starts before the start command.
- F4 Transport allowlists exact synthetic argument shapes and authorizes identities as defined in section 05E.
- F5/F6 Inspection requires no supplemental groups, private cgroup namespace, runc, default masked/read-only paths and ownership label. The probe verifies seccomp filter mode and a denied unshare, cgroup v2 limits and tmpfs options from inside.
- F7 Fixed diagnostic codes, container identity and timings; no daemon output.
- F8 In-container lifetime exits 124 (probe 8 s, timeout 8 s, expiry mode 3 s).
- F9 Only reviewed linux/amd64 node:22.23.2-alpine digest and local IDs, Node 22.23.2.

## 05D D3 network isolation contract (fail closed)
Replaces the earlier loopback-only wording of D2 for network evidence. Docker network mode must be `none`. The in-container probe fails unless all of the following hold. Every file and command must be readable; netlink commands (`/sbin/ip` from the reviewed image) must exit 0 with empty stderr within 2 s; non-empty text must be newline terminated; every line must match the expected grammar.

Interfaces (`NETWORK_INTERFACES`)
- `/sys/class/net` contains `lo`, optionally any of erspan0, gre0, gretap0, ip6_vti0, ip6gre0, ip6tnl0, ip_vti0, sit0, tunl0, and the regular file bonding_masters. No other entry.
- Each interface `flags` file matches `0x` plus 1–8 lowercase hex digits and a newline. `lo` has IFF_UP and IFF_LOOPBACK. Every other interface has neither.

Addresses (`NETWORK_ADDRESSES`)
- `ip -o addr show` lists only `inet 127.0.0.1/8` and `inet6 ::1/128`, scope host, on `lo`, without duplicates. `127.0.0.1/8` must be present.
- `/proc/net/if_inet6` holds exactly the ::1/128 entry on `lo` if netlink reports ::1, and is empty otherwise.

Routes (`NETWORK_ROUTES`)
- `/proc/net/route` is the expected header with no entries.
- `ip -4 route show table all` lists only local or broadcast entries within 127.0.0.0/8, table local, device `lo`, source 127.0.0.1, including `local 127.0.0.1`.
- `/proc/net/ipv6_route` lists only ::1/128 on `lo` (flags 80200001, no next hop) and the kernel's ::/0 entry on `lo` (metric ffffffff, flags 00200200 = RTF_REJECT and RTF_NONEXTHOP, no next hop).
- `ip -6 route show table all` lists only local ::1 on `lo`.
- The ::1 entry is required in both IPv6 route views if netlink reports ::1, and forbidden otherwise.

Valid empty tables: the IPv4 main route table (header only); and all IPv6 tables only when netlink reports no IPv6 address (the ::/0 reject entry may remain). A missing or unreadable file or a failed command is never an empty table.

Sole non-loopback exception (requires reviewer acceptance): the ::/0 reject entry above. It makes destinations unreachable and the reviewed kernel always creates it.

Capability, NoNewPrivs, seccomp and all other isolation requirements are unchanged.

## 05E F4 transport authorization contract
`guardDockerTransport`, used by `localDockerTransport`.

Execution binding
- One guard instance serves one harness execution. It accepts one `create`, with exactly the arguments of a synthetic plan for a reviewed local image ID, and only when the latest name listing before it was an empty listing of that plan's name.
- The guard binds to that plan before the command runs. A failed or ambiguous create cannot be repeated. After binding, name listings are accepted only for the bound name.
- No authority is shared between instances. A second execution on a used instance fails before any create or container command.

Boundaries
| Level | Reached by | Permits |
|---|---|---|
| none | caller-provided ID or name | reviewed image inspection; name listing, which grants nothing before create |
| candidate (discovered) | full ID returned by the bound create, or by listing the bound name after it | `container inspect`, listing by that ID |
| owned | latest inspection shows exactly one row with that full ID, the created image and label `io.archloom.synthetic` equal to the bound name | `logs`, `kill --signal=KILL`, `rm --force`; a changed container name is allowed |
| startable | owned, and the same inspection passes the complete prestart security inspection (`verifySyntheticInspection`, phase `created`) | one `start` |

Revocation and consumption
- Every inspection withdraws owned and startable before it runs. Only its own response can restore them, so a failed, malformed or mismatched inspection leaves none.
- `start` consumes startable. `rm` consumes owned and startable. A new proof needs a new inspection.
- No mutation is accepted from an ID or name supplied by the caller alone, and removal is only by full ID.

Harness evidence: after an ambiguous create, a discovered ID is reported as `containerId` only after its image and ownership label are verified.

Trust boundary: the guard limits mistakes by this code. The local daemon, Docker binary and kernel are trusted. It gives no protection against a malicious daemon, or against code with the same user's access, which can call Docker directly. Transports injected into the harness are a test seam and are not guarded unless wrapped.
