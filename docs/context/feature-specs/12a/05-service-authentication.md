# 12A.5 - Service Authentication and Access Revalidation

**Status:** Proposed for approval. Isolated development only.

## 1. Objective

Allow Notification Service to securely ask Project Service whether the exact original access grant is still valid before a future email attempt. No email delivery in this unit.

## 2. Architecture

```text
Notification Service -- signed service JWT + REST --> Project Service
                                                     |-- Project DB
                                                     |-- Clerk (current recipient eligibility)
Notification Service <-- validated access result ---- Project Service
```

## 3. Requirements

- Add `POST /internal/v1/notification-access/resolve` outside the Clerk-protected user router. Read-only, no user session tokens accepted; service tokens must not authorize existing user routes.
- Use RS256 JWT with explicit algorithm allowlist, issuer `archloom-notification-service`, audience `archloom-project-service`, subject `notification-service`, scope `notification:resolve`, key ID, unique jti, issued-at and expiry. Maximum lifetime 60s; clock tolerance at most 10s. Reject missing, invalid or unexpected claims and unknown keys. Replay within validity is possible; do not claim single-use tokens.
- Private signing key belongs only to Notification Service; Project Service gets trusted public keys only. Use explicitly configured keys, support overlapping trusted key IDs for rotation, never fetch a key from untrusted token headers. Use existing approved crypto/JWT facilities; request approval if a dependency is necessary.
- Follow existing environment convention with ignored app-local secrets and safe example placeholders. No real keys in Git, output or logs. Explicit loopback HTTP only for local testing; require HTTPS and private service networking for deployed use. Do not trust forwarded headers for identity. Bound internal request body and rate-limit authenticated service requests (proposed 60/min per service identity, process-local for isolated development; shared enforcement remains a deployment review item).
- Request: `{ eventId, projectId, grantId, recipientUserId }`. Validate against the existing event contract identity types and size limits; no caller-supplied email or role. Authenticate before DB or Clerk calls.
- Resolve the exact current collaborator UUID, project and recipient. Deleted project, removed grant or remove/regrant must be INVALID; role changes retain the grant and use its current EDITOR/VIEWER role. Read current project name and verify current registered recipient with verified primary email by canonical Clerk user ID. No email search. Mock Clerk for tests; no unnecessary live provider calls.
- Response 200 `VALID` with eventId, projectId, grantId, recipientUserId, current role, project name and verified primary email. Response 200 `INVALID` with the request identities and safe reason (`PROJECT_DELETED`, `GRANT_REVOKED`, `GRANT_REPLACED`, `RECIPIENT_INELIGIBLE`) only for conclusive invalidity. Never include email for INVALID. Use Cache-Control: no-store on every response.
- Return 400 for malformed input, 401/403 for authentication/authorization failure, 429 for rate limit and 503 for temporary DB/Clerk failure. Do not mistake outages for revoked access. No mutation, no sensitive logs or error details.
- Add Notification Service REST client with a fresh signed token per request, 5s total deadline, no redirects, bounded response size, strict response schema and identity matching. Fail closed on any error, unexpected status or mismatched identity. Return distinct valid/invalid/temporary/auth-or-config failure outcomes for the future worker. No retries or sends in this unit.
- No direct cross-service DB access. Do not store recipient email or tokens in Kafka or job records in this unit. Revalidation is required immediately before every future delivery attempt; it cannot eliminate a concurrent revocation race after the check.

## 4. Files

- `apps/express-api/src/app/projects/projects.routes.ts` and `projects.service.ts`: inspect existing ownership and reuse read logic without changing public behavior; add a separate internal router mounted at the actual app entry point.
- `apps/notification-service/src/`: service-token signing, internal access client and focused tests; no delivery worker yet.
- Reuse `libs/notification-events/src/index.ts` for identity validation; do not change the Kafka event contract without approval.
- Safe `.env.example` files, service README, architecture guide and existing progress tracker row. Follow existing naming and minimal file conventions.

## 5. Out of scope

- Email delivery, Resend, DLT publication, new DB schema, capture activation, Kafka client changes, Redis, AWS and unrelated refactoring.
- No main/cloud database writes, new Clerk accounts, real emails or production activation. Use synthetic fixtures and guarded local `archloom_test` for DB writes if required. No resets or volume deletion.

## 6. Definition of Done

- [ ] Valid signed service token resolves the exact grant; current role/name/email returned. Revoked, deleted, replaced and ineligible grants return INVALID; role changes return current role.
- [ ] Missing/expired/wrong-signature/algorithm/key/issuer/audience/subject/scope tokens denied; excessive lifetime and future-issued tokens denied; key rotation verified; Clerk and service tokens cannot cross-authorize routes.
- [ ] Invalid request, rate limit, DB/Clerk failures and client timeout/malformed/mismatched responses fail closed; no unauthorized DB/Clerk calls, no sensitive logs, no cacheable responses.
- [ ] Real loopback HTTP integration between isolated service processes with synthetic signing keys and mocked Clerk eligibility; restricted DB access preserved.
- [ ] Existing public sharing authorization and API regression tests pass; Chrome DevTools MCP verifies existing sharing UI against authorized isolated local instance, with no main/cloud writes. Report blocked evidence rather than waive it.
- [ ] Focused tests, lint, typecheck, build and diff check pass. Document exact start/configuration/test commands and update tracker.

Preserve Feature 12 D1-D6, 12A.3 producer-idempotence, 12A.4 offset-gap limitation and all activation gates. No real capture or sends.
