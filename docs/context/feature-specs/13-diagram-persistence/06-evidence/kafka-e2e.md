# 13.06 real Kafka and database evidence (isolated, 2026-12-04)

Agent-run, sanitized: synthetic project IDs and reason codes only; no URLs, credentials or payloads.
Broker: existing local `nx-learning-kafka-1` (`127.0.0.1:9092`, `auto.create.topics.enable=false`). Disposable topic `archloom-test-1306-e2e-ee2f48`
(3 partitions, RF 1, `retention.ms=2592000000`) created explicitly with `kafka-topics.sh --create`; isolated groups
`archloom-diagram-deletion-test-1306-*`. Databases: `archloom_test` / `archloom_project_test`;
`archloom_diagrams_test` / `archloom_diagrams_test` (API) and `archloom_diagrams_cleanup_test` (worker).
Processes: built `dist/apps/express-api-lifecycle/main.js` (publisher) and `dist/apps/diagram-service/src/deletion-worker.js` (worker).
Fixtures: owner `user_e2e1306owner`, project + saved diagram + one checkpoint each, deleted through `deleteProject` with capture on.

| # | Scenario | Observed | Result |
|---|---|---|---|
| 0 | Existing group without offsets, no explicit earliest | `DIAGRAM_DELETION_WORKER_FAILED MISSING_GROUP_OFFSETS`, exit | PASS (fail closed) |
| A | Happy path (`05127022…`) | outbox `PUBLISHED` attempt 1; worker p1/o0 `DELETED` diagrams 1, versions 1, receipts 1; marker 1 | PASS |
| B | Kafka container stopped 47 s during deletion (`c7061f65…`) | deletion committed; outbox retried (`PUBLISH_FAILED`, attempts 2..4), content untouched, worker `PROCESSING_FAILED` retries; after broker restart attempt 5 `PUBLISHED`, worker p2/o0 `DELETED`, marker 1 | PASS |
| C | Cleanup DB failure (diagram row held `FOR UPDATE` 25 s, `8347d963…`) | 8 failed attempts; committed offset p0 stayed 0 (log end 1); after release `DELETED`, offset 1 | PASS |
| D | Crash after DB commit, before offset commit (group rewound to 0 on all partitions) | 3 × `DUPLICATE`, no mutation; offsets back to end | PASS |
| E | Two consumers, one `SIGKILL`ed (exit 137), 4 deletions during rebalance | survivor took the partition; 4 × `DELETED` once; all markers 1 | PASS |
| F | Retention gap (`kafka-delete-records` raised low watermarks above committed offsets, `fda0cbf9…` unconsumed) | `RETENTION_GAP`, exit 1, nothing processed | PASS (fail closed) |
| G | Controlled replay: new group with explicit earliest + `PROJECT_LIFECYCLE_REPLAY_SINCE` | `PROJECT_LIFECYCLE_REPLAYED count 1`; `fda0cbf9…` `DELETED`, marker 1 | PASS |
| H | Wrong key, unknown field (`email`), non-JSON via console producer | 3 × `QUARANTINED INVALID_EVENT` with coordinates only; project content unchanged | PASS |
| I | Graceful SIGTERM of worker and publisher | `DIAGRAM_DELETION_WORKER_STOPPED`, exit 0 | PASS |

## UI-driven deletion (2026-12-04, browser run)

Owner deleted synthetic project `a31e4e92…` (saved diagram, 3 checkpoints, 3 receipts, one Viewer grant) from the editor's existing delete dialog, with the publisher and a fresh isolated group `archloom-diagram-deletion-test-1306-ui` (explicit earliest) running. Outbox row `PUBLISHED`, attempt 1; worker `DELETED` diagrams 1, versions 3, receipts 3; Diagram DB rows for the project 0/0/0, marker 1. Replaying the earlier records on the new group produced only `DUPLICATE` and the same `INVALID_EVENT` quarantines (no mutation). The Viewer's open tab then got `404 PROJECT_NOT_FOUND` from the version list and, on reload, the UI-09 access-denied screen. Both processes stopped with SIGTERM (`DIAGRAM_DELETION_WORKER_STOPPED`).

## D19 historical dry-run (existing isolated records, no deletion)

`nx run diagram-service:reconciliation-dry-run` path (built entry, API role, isolated persistence configuration, live Project Service in its isolated test profile):

| Run | checked | exists | missing | uncertain |
|---|---|---|---|---|
| Project Service up | 426 | 0 | 426 | 0 |
| Project Service stopped | 426 | 0 | 0 | 426 (fail closed) |

The 426 are retained synthetic diagrams from earlier isolated test runs whose projects were never Project Service rows. No existing record was changed; cleanup of them needs separate developer authorization. Synthetic reconciliation (new fixtures only) is covered by `version-history.integration.spec.ts` D19.
