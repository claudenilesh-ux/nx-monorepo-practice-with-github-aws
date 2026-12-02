# 12A.7 - UI-10 Email and SMTP Delivery

**Status:** Implemented. Scoped local acceptance recorded 2026-12-02 ([08-notification-service-acceptance.spec.md](08-notification-service-acceptance.spec.md) section 7). Production use is separately gated.
**Supersedes:** [07-resend-integration.spec.md](07-resend-integration.spec.md), kept as history. Resend was replaced by Nodemailer over SMTP on 2026-12-02 by user decision (no purchased domain; provider choice must be configuration only).

## 1. Objective

Send the approved UI-10 invitation email from the existing delivery worker through any SMTP server: Gmail for local development, Amazon SES or another SMTP provider later by changing configuration only.

## 2. Architecture

```text
NotificationJob -> Delivery worker -> signed access revalidation
                -> UI-10 template -> frozen encrypted payload
                -> Mock ledger  OR  Nodemailer SMTP (one attempt per reservation)
                -> durable outcome / retry / failure outbox
```

Only the delivery worker holds SMTP credentials. The launcher blanks provider variables for every other process, and in mock mode for all processes. Owner-only file permissions do not isolate other processes of the same OS user.

## 3. Configuration (ignored `apps/notification-service/.env.local`)

| Variable | Meaning |
|---|---|
| `NOTIFICATION_SMTP_HOST`, `NOTIFICATION_SMTP_PORT` | Provider SMTP endpoint |
| `NOTIFICATION_SMTP_SECURE` | `true` = TLS from the first byte (port 465); `false` = STARTTLS upgrade before login (587). Defaults to `true` only for port 465 |
| `NOTIFICATION_SMTP_USER`, `NOTIFICATION_SMTP_PASSWORD` | Login. Gmail: an app password, never the account password |
| `NOTIFICATION_SMTP_SENDER` | `Archloom <address>`; the address must be one the provider allows (Gmail: the login address) |
| `NOTIFICATION_APP_ORIGIN` | HTTPS origin used in the Open Project link; local default `https://localhost:3443` |

Setup steps: [local-smtp-setup.md](../../../runbooks/local-smtp-setup.md). TLS is always required and certificate checks cannot be disabled (`NODE_TLS_REJECT_UNAUTHORIZED=0` is refused).

## 4. Delivery rules

- One attempt = reserve durably first (increment count, `possibleSend=true`, freeze payload), then log in, then send. At most three attempts, 60 s then 300 s apart, never past the one-hour event lifetime.
- Bounds: 5 s each for DNS, connect and greeting, 10 s socket inactivity, 30 s for the whole attempt. The 60 s claim lease must still have 35 s left when sending starts, so no other worker can claim a job mid-send.
- Access is revalidated immediately before every attempt. Changed recipient, role or name after a possible send stops retrying.

| Observed outcome | Result |
|---|---|
| Server reply 2xx with the one recipient accepted | `SENT / PROVIDER_ACCEPTED`; the sanitized server reply is the acceptance reference |
| Login or connection failure, or 4xx, before the message is sent | Safe to retry; `RETRY_PENDING` (nothing was sent) |
| Explicit 4xx refusal while sending | Retry; the server states the message was not accepted |
| Rejected login (5xx), explicit 5xx refusal | `FAILED` (`AUTH_OR_CONFIG` or `PERMANENT`) plus a failure outbox record |
| Anything else once sending started: dropped connection, timeout, malformed or missing reply, crash | `FAILED / DELIVERY_UNKNOWN`; **never sent again** |
| Retry budget used up / event expired with nothing sent | `ATTEMPTS_EXHAUSTED` / `CANCELLED EXPIRED` |

## 5. Uncertain delivery

SMTP has no idempotency key, so a repeated send can deliver a second email. The worker therefore treats any attempt that may have reached the server as final. A reserved attempt found after a crash or lease expiry is also `DELIVERY_UNKNOWN`, with no new connection. The fixed `Message-ID` (`<project-shared.<eventId>@archloom.local>`) only aids tracing in the recipient's mail headers; servers do not deduplicate on it. Cost: an uncertain job may mean the collaborator receives no email; their project access is unaffected and the owner can re-share. `SENT` means the server accepted the message, not inbox delivery; bounces return to the sender mailbox and are not processed.

An SMTP outage never stops the service. A failed login at worker startup is logged as `SMTP_LOGIN_FAILED` and jobs retry per section 4; the consumer, publishers and health server keep running.

## 6. Mock isolation and historical records

- The delivery mode is bound when the grant is created: v2 events and outbox rows carry `deliveryMode` `mock` or `smtp`, immutable by trigger, and the consumer copies it into the job. A job's `mode` and `environment` cannot change.
- Mock and SMTP use separate Kafka topics and groups: `archloom-local-project-access` / `archloom-local-notifications` and `archloom-local-project-access-live` / `archloom-local-notifications-live`. Both share `archloom-local-notification-dlt`. A new live group refuses a non-empty historical topic.
- `--mock-email` selects mock and blanks all provider variables. A mock job can never be sent by SMTP and an SMTP job never by the mock ledger.
- Migrations `20261202090000_outbox_smtp_mode` and `20261202090000_local_smtp_mode` add `smtp` for local development only. Earlier migrations and the retained isolated `resend` jobs are unchanged; no worker claims them. Isolated test mode stays mock-only.

## 7. Template

UI-10 as approved: branding, project name, role, Open Project link (`/editor/<projectId>` on the configured origin), authorized-account reminder, HTML plus plain text. Dynamic values are escaped. Every text element carries `font-family:Arial,Helvetica,sans-serif` inline because many clients ignore fonts inherited from `<body>`. Content, layout and the 480 px mobile rule are unchanged.

## 8. Amazon SES and other providers

The adapter is provider-neutral. For Amazon SES use the region's `email-smtp.<region>.amazonaws.com` endpoint (587 with `SECURE=false`, or 465 with `SECURE=true`), the SES SMTP username and password (not AWS access keys) and a sender address or domain verified in SES. A new SES account is in a sandbox and can send only to verified recipients until production access is granted. Confirm ports and limits in AWS documentation at the time of use. Not covered and needed before production: a non-local runtime profile (real delivery is currently `local-development` only), secret storage (Feature 16), SPF/DKIM/DMARC for the sender domain, and bounce/complaint handling through SES notifications.

## 9. Out of scope

Webhooks, inbox or open tracking, bounce processing, bulk mail, provider-specific HTTP APIs, production deployment.

## 10. Definition of Done (2026-12-02)

- [x] Offline: classification of 4xx/5xx/drop/timeout/login failure against Nodemailer and a scripted SMTP server; no repeat of an unknown outcome; outage, recovery and continued processing against a throwaway PostgreSQL.
- [x] Migrations applied to isolated then local databases with backups; history and historical rows unchanged.
- [x] Live: one real invitation from the Share UI accepted by Gmail SMTP and received (evidence in 08-notification-service-acceptance.spec.md).
- [x] Template: inline Arial verified in a browser at desktop and 390 px; content identical to the approved version.
- [ ] Production: SES (or other) sandbox exit, sender domain authentication, runtime profile and secret storage; other email clients beyond Mailinator.
