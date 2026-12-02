# Feature 13 — Diagram Persistence

**Product:** Archloom
**Status:** APPROVED — developer approval in ChatGPT, 2 December 2026 (overview and seven-unit roadmap)
**Integration branch:** dev

## Objective

Transform the existing temporary React Flow canvas into a securely persisted architecture diagram system.

## Approved architecture

- Independent Express and TypeScript Diagram Service.
- Separate PostgreSQL database ownership.
- JSONB snapshots for nodes and edges.
- REST API communication.
- Optimistic concurrency control.
- Debounced autosave.

## Proposed implementation decisions

- One diagram per project.
- Reuse existing PostgreSQL infrastructure.
- Preserve stable node and edge identifiers.
- Project Service remains authoritative for project permissions.
- Implement manual saving before autosave.
- Use complete diagram snapshots initially.
- Support safe save retries and conflict detection.
- Introduce manual version checkpoints.
- Implement reliable project deletion cleanup.
- Preserve existing React Flow, Lit and design-system contracts.

## Execution sequence

| Unit | Feature |
|---|---|
| 13.01 | Diagram Service Foundation |
| 13.02 | Authentication and Authorization |
| 13.03 | Diagram Persistence API |
| 13.04 | Frontend Integration and Manual Save |
| 13.05 | Autosave and Recovery |
| 13.06 | Version History and Deletion |
| 13.07 | Integrated Acceptance |

Each implementation unit requires an individually approved specification, verification evidence, companion implementation report and developer acceptance.

## Out of scope

Liveblocks, WebSockets, Redis diagram caching, persistent offline storage, multiple diagrams per project, AI generation, Angular changes, new API gateway infrastructure and AWS deployment.

## Acceptance requirements

Authorized users can load saved diagrams. Owners and Editors can modify them. Viewers cannot mutate them through either the UI or direct API requests.

Diagrams survive browser refreshes, project switching and service restarts. Concurrent saves cannot silently overwrite newer revisions.

Failures are communicated accurately, unauthorized access is rejected, and deleted projects cannot resurrect persisted diagram content.

Existing unresolved security and canvas prerequisites must be verified before enabling the dependent persistence functionality.
