# 12A.7 - UI-10 and Resend Integration

> **Superseded 2026-12-02 by user decision:** Resend was replaced with provider-independent SMTP through Nodemailer. The current spec is [07-smtp-email-delivery.spec.md](07-smtp-email-delivery.spec.md); setup is in [local-smtp-setup.md](../../../runbooks/local-smtp-setup.md). This file is kept as history only.

**Status:** Proposed for approval. Offline implementation first; live provider calls require separate approval.

## 1. Objective

Add a real email adapter to the existing Notification Service delivery worker and implement the approved UI-10 invitation template. Preserve the verified mock workflow and all previous acceptance gates.

## 2. Architecture

```text
NotificationJob -> Existing delivery worker -> Secure access revalidation
                  -> Approved UI-10 payload -> Mock OR Resend adapter
                  -> Existing durable outcome / retry / failure outbox
```

## 3. Requirements

- UI-10 design approval is a prerequisite for template implementation. Prepare a local HTML preview with synthetic data for review first. Include Archloom branding, project name, current Editor/Viewer role, accurate access explanation, Open Project link and authorized-account reminder. Do not imply persisted/synchronized diagrams. Provide plain-text equivalent; escape dynamic HTML; no tracking or external assets by default. No changes to sharing UI.
- Use existing approved canonical editor route and explicit trusted application origin; validate HTTPS outside local preview, encode project ID, never use request-controlled origins, tokens or email in links. Confirm route in repo before implementation.
- Reuse existing provider abstraction; proposed native Node fetch to fixed `https://api.resend.com/emails` (no new dependency). Bearer API key, JSON body, existing stable `Idempotency-Key`; validate successful response contains provider email ID. Enforce existing 10s deadline, no redirects or hidden automatic retries. Store only safe provider ID/status; redact response bodies, credentials and PII from logs and failure events.
- Explicit real-mode opt-in, disabled by default; preserve existing test-only mock mode and immutable job mode/environment. Never convert or replay mock jobs as real. Fail closed on missing/mismatched configuration. Use sending-only API key, verified sender domain and fixed sender identity. No real secrets in examples, repo or browser. Production activation remains separate.
- Resend retains idempotency keys for 24 hours; same key and identical payload return same acceptance ID within that window. Preserve existing encrypted frozen payload including sender, recipient, subject, HTML and text; never rerender after possible send. Bind retries to same provider account/environment. Preserve one-hour original-event lifetime, three attempts, 60s/300s delays and longer Retry-After within expiry. Never retry beyond event expiry or provider deduplication window; no new key to resolve an uncertain outcome.
- Reuse current access check immediately before each attempt and existing lease/fencing. Changed eligibility or payload after possible send stops retrying; unresolved possible send remains DELIVERY_UNKNOWN. Preserve concurrent revocation race disclosure. Provider acceptance means SENT, not inbox delivery.
- Classify timeout/network, 429, transient 5xx and `409 concurrent_idempotent_requests` as retryable under existing policy. `409 invalid_idempotent_request`, invalid key/payload, authentication or sender configuration errors are terminal or fail closed; no blind retries or key replacement. Unknown response or malformed success after possible acceptance is uncertain, not proven rejection. Honor valid Retry-After; preserve safe failure outbox behavior. Check official error contract before coding.
- Offline tests use injected HTTP transport, synthetic keys, clock and data; no external requests. Live provider test is a separate approval gate: exact test sender/recipient, isolated real-mode job, test DB, explicit allowlist and request cap agreed beforehand. Prefer Resend simulated delivered address; no actual inbox send without further approval. Do not activate normal capture or business topics. Record actual provider acceptance ID and same-key replay evidence if approved; simulated delivery is not inbox proof.

## 4. Files

- `apps/notification-service/src/`: inspect existing worker/provider interfaces; add minimal Resend adapter, approved template and focused tests; reuse `delivery-policy.ts` and `access-client.ts`.
- `apps/notification-service/prisma/schema.prisma`, `prisma/migrations/`: additive changes only if needed for provider identity and safe outcome metadata; guarded test migration only.
- `apps/notification-service/.env.example`, README, existing Nx targets only if required; use existing configuration conventions. `docs/context/ui-design/ui-index.md`: record UI-10 approval and preview location.
- `docs/learning/architecture-guide/Archloom_Architecture_Guide.md`, existing `docs/context/progress-tracker.md` row.

## 5. Out of scope

Normal capture activation, production sends/deployment, business topic publication, webhooks, inbox tracking, bulk mail, automatic replay, unrelated UI changes, new dependencies without approval, main/cloud DB writes or resets. Preserve all existing gates.

## 6. Definition of Done

- [ ] UI-10 preview approved before template implementation; HTML/plain text, safe links, escaped hostile names, Editor/Viewer copy and mobile layout verified. Use Chrome DevTools MCP on local preview; email-client rendering remains separate evidence.
- [ ] Mock workflow unchanged; disabled/mismatched mode and missing configuration cannot invoke real transport; mock jobs cannot become real jobs.
- [ ] Offline HTTP tests prove exact request, timeout, no redirects, response validation, 429/Retry-After, transient errors, both 409 cases, permanent errors and ambiguous outcomes; no secret/PII leaks.
- [ ] Same key and exact payload survive lost response/restart; changed access/data stops retries; expiry and provider window enforced; stale claims cannot finalize; SENT only on authoritative acceptance; failure outbox preserved.
- [ ] Focused isolated tests, Prisma checks if schema changes, lint, typecheck, build and diff check; document exact config/commands and actual results. Clean only disposable fixtures or record retained evidence.
- [ ] Separately approved live Resend smoke and same-key replay evidence; no live calls before approval. Mark this gate OPEN if approval/config unavailable; do not claim real provider acceptance or inbox delivery from offline tests.

Preserve Feature 12 D1-D6, supported producer idempotence, consumer offset-gap handling and production security gates. No commits/pushes.

References: https://resend.com/docs/dashboard/emails/idempotency-keys ; https://resend.com/changelog/idempotency-keys ; https://resend.com/docs/api-reference/errors ; https://resend.com/changelog/sending-test-emails
