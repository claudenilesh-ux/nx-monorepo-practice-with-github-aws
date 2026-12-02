# Feature 13.02 — Authentication and Authorization

## Metadata

- Feature ID: 13.02
- Status: APPROVED — developer approval in ChatGPT, 2026-12-02
- Integration branch: dev
- Inspected baseline: 25f2d648f9dfab5976972facd7f0b91a06da1970
- Feature branch: feature/diagram-auth-authorization
- Specification: 02-authentication-authorization.spec.md
- Companion report: 02-authentication-authorization.report.md

## Objective

Establish secure user authentication and project-level authorization for the Diagram Service before implementing diagram persistence.

## Dependencies

- Feature 13.01 accepted and merged.
- Existing Clerk session authentication.
- Existing Project Service permission resolution.
- Existing Project and ProjectCollaborator models.
- Existing isolated Clerk test identities and automated browser authentication procedure.

Verify dependent authentication and sharing contracts at runtime before implementing affected functionality. Existing unresolved Feature 12 acceptance gates must not be silently closed.

## Requirements

### R1 — User authentication

Reuse the installed Clerk SDK and existing authenticated API conventions.

Accept verified Bearer session tokens only. Enforce the intended Clerk instance and authorized-party restrictions.

Reject missing, expired, invalid and unsupported tokens.

Derive user identity exclusively from the verified session.

Use exact configured CORS origins and no-store response headers. Cookie-only authentication is not permitted.

Keep the existing health endpoint accessible without user authentication.

### R2 — Independent service authentication

Use signed RS256 JWTs for Diagram Service to Project Service communication, following the existing Notification Service security pattern.

Use a dedicated Diagram Service RSA key pair, minimum 2048 bits.

Proposed claims:

- iss: archloom-diagram-service
- sub: diagram-service
- aud: archloom-project-service
- scope: diagram:resolve
- jti: unique request identifier
- iat: issued-at timestamp
- exp: expiry, maximum 60 seconds after issuance

Require the expected algorithm, signature, issuer, subject, audience, scope, key identifier and valid lifetime.

Bind the token to the intended access request, including user ID, project ID and action.

Do not accept Clerk session tokens or Notification Service tokens as Diagram Service credentials.

Do not change the existing Notification Service token contract.

### R3 — Key and configuration safety

Private signing key belongs only to Diagram Service.

Project Service receives only the trusted Diagram Service public verification key.

Use independent configuration names and ignored local configuration files.

Validate configuration before enabling protected authorization functionality. Missing configuration must never bypass authentication or authorization.

Provide safe example placeholders.

Do not expose tokens or private keys through logs, error responses, repository files or reports.

Obtain any required developer authorization before provisioning persistent credentials.

### R4 — Internal authorization endpoint

Add POST /internal/v1/diagram-access/resolve to Project Service.

Require authenticated Diagram Service identity before executing permission lookup.

Validate exact request fields, project UUID, bounded Clerk user ID and READ or WRITE action.

Enforce a small bounded request size.

Reuse existing project access resolution logic.

Project Service remains the authoritative source of roles.

Do not query the Project database from Diagram Service.

Return only minimal request-bound authorization information.

Use generic not-found responses for missing or inaccessible projects.

### R5 — Diagram authorization policy

OWNER and EDITOR may READ and WRITE.

VIEWER may READ only.

Outsiders, unknown roles and inaccessible projects are denied.

Never trust frontend roles or caller-supplied user identities.

No role caching.

Resolve current permissions on every protected operation.

### R6 — Authorization client

Diagram Service calls the configured internal REST endpoint using its dedicated signed JWT.

Use loopback-only HTTP for local development. Reject unsafe endpoint configurations and redirects.

Apply a proposed two-second total request deadline, including response parsing.

Bound response sizes and validate exact response fields, identity, action and allowed role.

Network failures, malformed responses, unexpected statuses, timeouts and service credential failures must fail closed.

Expose sanitized public errors.

Do not automatically retry authorization requests in this unit.

### R7 — Reusable authorization guard

Implement an authenticated-user guard and action-specific project authorization guard for future diagram routes.

READ and WRITE policies must be assigned by the server route, not the caller.

Verify both guards through isolated test applications and real local service integration.

Do not publish temporary public debug, impersonation or authorization-probe endpoints.

No public diagram load or save endpoint is implemented in this unit.

### R8 — Revocation behavior

A fresh authorization request after a committed membership change must observe the current permission.

Revoked users lose access. Downgraded Editors cannot obtain WRITE permission.

There must be no cached successful access decision.

Requests authorized before a concurrent revocation require an explicit in-flight write policy in Feature 13.03, before enabling real writes.

Do not claim atomic revocation across services in this unit.

## Implementation scope

- apps/diagram-service/
- Relevant Project Service internal routing and authorization files.
- Minimal reusable security modules, following existing workspace boundaries.
- Safe environment examples and startup documentation.
- Feature specification index, tracker and implementation report.

## Out of scope

Diagram database tables and migrations, persistence APIs, frontend changes, new login screens, Kafka, Redis role caching, real-time collaboration, new user-management features, cloud deployment, unrelated refactoring and unified launcher redesign.

## Definition of Done

D1 — Existing dependent Clerk and Project Service contracts inspected and runtime prerequisites verified.

D2 — Missing, invalid, expired and unsupported user tokens rejected.

D3 — Dedicated service JWT signing and verification pass; wrong key, issuer, audience, subject, scope, lifetime and algorithm rejected.

D4 — Cross-service token substitution and mismatched request identity rejected.

D5 — Internal endpoint returns correct minimal authorization result and rejects malformed requests.

D6 — Owner, Editor, Viewer and Outsider READ/WRITE matrix verified.

D7 — Membership downgrade and revocation observed on the next authorization check.

D8 — Project Service timeout, outage, malformed response and invalid service credentials fail closed.

D9 — No cross-service database access, credentials in tracked files, or sensitive error disclosures.

D10 — Focused Project Service, Notification Service and Diagram Service regressions, applicable lint, typecheck and builds pass.

D11 — Real local service integration and genuine Clerk development-session evidence recorded using the approved isolated authentication procedure; no mocked identity presented as genuine runtime evidence.

D12 — Progress tracker, specification index and companion report updated with exact commands, test counts, evidence and remaining gates.

No frontend visual changes are introduced. Existing signed-in browser evidence may be reused only where still applicable. Fresh authentication and role-sensitive evidence must establish the new guards.

Do not commit, push or merge implementation changes without explicit authorization. Do not begin Feature 13.03 until 13.02 is accepted.

## Approved accompanying API contract

The internal request has exactly the fields userId (verified Clerk identity), projectId (UUID), action (READ or WRITE). A successful authorized response has userId, projectId, action, role and allowed: true. The client validates the echoed identity and action and role/action consistency before permitting the operation.

Public guard outcomes: 400 VALIDATION_ERROR (malformed input); 401 UNAUTHORIZED (missing or invalid user session); 403 FORBIDDEN (known user lacks action permission); 404 PROJECT_NOT_FOUND (missing or inaccessible project, identical generic response); 503 ACCESS_UNAVAILABLE (authorization dependency failure). Internal service credential failures must never be confused with a public user-authentication failure. No project names, emails or unrelated project metadata returned.

Version-history permissions are deferred to 13.06.
