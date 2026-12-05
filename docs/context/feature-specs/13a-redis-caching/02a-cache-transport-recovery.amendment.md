# Feature 13A.02 — Transport Recovery Amendment A1

Status: APPROVED — developer approval in ChatGPT of A1–A8, including the 2,000 ms oldest-retained-command watchdog and amended acceptance criteria; specification-only publication authorized. Corrective implementation and merge are not authorized yet.

Parent specification: 02-cache-client.spec.md

Approved parent specification blob:
`dcf785802afc10c57a44a89fe555e7a8d34915d6`

Affected implementation PR: #52

Affected revision:
`1d3625f8a160c64103cecfd5b4e68e138df68bde`

## Decision record

The original socket inactivity strategy does not provide bounded stalled-command recovery when a Redis connection receives partial responses indefinitely.

This was demonstrated using a controlled RESP fixture and independently identified by native Codex review.

D14 remains PARTIAL until corrected.

The developer may approve an independent maximum retained-command-age watchdog.

## A1 — Amendment to R4: Managed connection lifecycle

The cache transport may replace a destroyed driver client when necessary to recover an unhealthy connection.

There must be at most one managed active connection or connection-attempt lifecycle per Diagram Service process.

Connection replacement must not introduce parallel reconnect loops.

Use connection-generation ownership to prevent stale events, replies or timers from affecting newer connections.

The old transport must be destroyed before a replacement becomes active.

Authentication rejection and verified target mismatch remain terminal failures.

Shutdown must prevent all subsequent reconnect or replacement attempts.

## A2 — Amendment to R5: Maximum retained-command age

Introduce an independent maximum retained-command age of 2,000 ms.

Measure elapsed time using a monotonic clock.

The deadline starts when transport work is admitted, including time spent waiting for transmission.

The oldest unfinished command determines the watchdog deadline.

Partial response bytes, new writes, keepalive activity and caller-facing promise timeouts must not postpone that deadline.

A command is removed from retained-work accounting only when the underlying transport releases it or the corresponding connection is definitively destroyed.

If the deadline expires while work remains unfinished:

1. Stop admitting new operations to the affected connection.
2. Invalidate its verified readiness.
3. Destroy that connection.
4. Release retained work through the driver's actual settlement or verified destruction behavior.
5. Start bounded recovery using the approved reconnect policy.
6. Re-establish authentication and target verification before accepting application operations.

No timed-out or uncertain application command may be automatically replayed.

The existing caller deadline remains 100 ms by default.

The existing socket inactivity timeout may remain as supplementary protection, provided it does not conflict with the independent watchdog.

## A3 — Amendment to R6: Internal work and resource accounting

The maximum outstanding command count remains 16.

Account for application commands and internal verification and keepalive work where they share the transport.

Do not allow internal commands to accumulate in an unbounded queue.

Ensure a caller-facing timeout does not release retained capacity prematurely.

The recovery mechanism must cover incomplete authentication, target verification, keepalive and application responses.

Use bounded timers and command tracking.

A healthy idle connection must not be repeatedly destroyed merely because no application commands are issued.

## A4 — Amendment to R12: Observability

Add fixed-cardinality diagnostic outcomes for:

- Stalled connection detected.
- Watchdog-triggered destruction.
- Connection recovery.

Do not expose command payloads, keys, credentials or private identifiers.

Throttle repeated diagnostic logging.

## A5 — Amendment to R13: Shutdown

Cancel watchdog and keepalive scheduling as appropriate during shutdown.

Prevent connection replacement after shutdown begins.

Preserve the existing 1,500 ms cache closure budget and authoritative database disconnection behavior.

Late events from destroyed connections must not change the closed state.

## A6 — Replacement acceptance criteria

### D12 — Command deadlines and execution uncertainty

Verify queued and sent command deadlines, late replies, uncertain writes and absence of replay across connection destruction and replacement.

### D13 — Bounded retained work

Verify the 16-command transport bound across application operations, internal commands, timeout and recovery.

Demonstrate that connection replacement does not create overlapping retained-work queues without a defensible bound.

### D14 — Stalled connection recovery

Use actual controlled RESP transport tests for:

- Silent server.
- Continuous incoming application traffic.
- Partial-response trickle.
- Slow consumption of outbound writes.
- Incomplete authentication response.
- Incomplete target verification response.
- Incomplete keepalive response.
- Full queue with caller-facing deadlines already expired.

The oldest retained work must trigger connection abandonment at the configured 2,000 ms age, within explicitly measured and documented event-loop scheduling tolerances.

Verify that partial bytes cannot indefinitely extend the deadline.

Verify all old retained slots are released.

Verify a new connection becomes ready only after successful authentication and target verification.

Measure abandonment and subsequent recovery separately.

Do not claim bounded time to successful reconnection when Redis remains unavailable.

### D16 — Shutdown

Verify shutdown during watchdog recovery, reconnect backoff and pending commands.

Verify timer cleanup, no duplicate active connections, no unhandled rejections and no post-shutdown reconnect.

### D17 — Sanitized observability

Verify watchdog and recovery outcomes use fixed, bounded-cardinality diagnostics.

## A7 — Unchanged requirements

All other approved requirements and acceptance criteria remain in force.

The 1 MiB envelope size limit remains an application-level validation limit.

Actual cache integration, transport reply-size policy, database incarnation provisioning and private-payload consistency remain outside this amendment.

Ordinary application caching remains disabled.

No application routes, permissions, database persistence or infrastructure configuration may be changed.

## A8 — Workflow

Publish this amendment through a separately approved documentation-only PR.

Merge only after applicable independent review and developer approval.

Continue implementation against the merged parent specification and amendment.

Preserve the original terminal BLOCKED review record.

Do not reset or restart that terminal task.

Use a separately authorized corrective continuation consistent with repository policy.

Count the correction against the existing Feature 13A.02 cumulative budget of three rounds.

Require fresh hosted CI and independent review on the corrected exact implementation revision.

Do not accept Feature 13A.02 while D14 remains unresolved.
