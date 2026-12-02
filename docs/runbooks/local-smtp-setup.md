# Local SMTP email setup

Real invitation email uses Nodemailer with any SMTP provider; the provider is chosen only by configuration in the ignored `apps/notification-service/.env.local`. Never put these values in Git, frontend variables, terminal commands or logs. Authoritative rules: [12A.7 SMTP delivery](../context/feature-specs/12a-email-notifications/07-smtp-email-delivery.spec.md).

## Gmail (local development)

1. Turn on **2-Step Verification** at <https://myaccount.google.com/security>.
2. Open <https://myaccount.google.com/apppasswords>, name it `Archloom local`, choose **Create**. If the page is unavailable, 2-Step Verification is off or the account is managed or uses Advanced Protection.
3. Copy the 16-character password once and remove its spaces.
4. Set and save:

   ```
   NOTIFICATION_SMTP_HOST=smtp.gmail.com
   NOTIFICATION_SMTP_PORT=465
   NOTIFICATION_SMTP_SECURE=true
   NOTIFICATION_SMTP_USER=<full Gmail address>
   NOTIFICATION_SMTP_PASSWORD=<16 characters, no spaces>
   NOTIFICATION_SMTP_SENDER="Archloom <same Gmail address>"
   NOTIFICATION_APP_ORIGIN=https://localhost:3443
   ```

Gmail rewrites a different sender to the login address. An app password gives mail access to the whole account: prefer a dedicated account and revoke it on the same page when finished. Personal Gmail has a daily sending limit. Changing the Google password revokes app passwords. `SMTP_LOGIN_FAILED` at startup usually means the password was mistyped or revoked.

## Another provider (including Amazon SES)

Change only the same variables. Amazon SES: host `email-smtp.<region>.amazonaws.com`, port `587` with `NOTIFICATION_SMTP_SECURE=false` (STARTTLS is still required), the SES SMTP credentials, and a sender verified in SES. SES sandbox accounts reach only verified recipients. See section 8 of the spec for what production still needs.

## Delivery behaviour

| Situation | Result |
|---|---|
| Login or connection failure, or 4xx, before sending | Retried after 60 s, then 300 s; at most 3 attempts within one hour |
| Explicit 4xx refusal while sending | Retried the same way |
| Rejected login or explicit 5xx refusal | `FAILED` (`AUTH_OR_CONFIG` / `PERMANENT`), failure outbox record |
| Dropped connection, timeout or crash after sending began | `FAILED / DELIVERY_UNKNOWN`, **never sent again** (SMTP has no idempotency key) |
| Expired job | `CANCELLED` |

- Time limits: 5 s DNS, connect and greeting; 10 s socket inactivity; 30 s per attempt.
- `SENT / PROVIDER_ACCEPTED` means the SMTP server accepted the message, not that it reached an inbox. Bounces go to the sender mailbox.
- An SMTP outage never stops the consumer, publishers or health server; only logs `SMTP_LOGIN_OK` or `SMTP_LOGIN_FAILED` once at startup.
- A collaborator's later role change sends no second email.

## Mock mode stays isolated

`npm run dev:archloom -- --local --notifications --mock-email` blanks every provider variable and uses the original mock topic and group. A grant's delivery mode is fixed when it is created, so mock jobs are never sent for real and SMTP jobs never use the mock ledger. Historical mock jobs and the retained isolated Resend jobs are never claimed by the SMTP worker.

## Local HTTPS and Kafka

The launcher serves Next.js on the loopback `NOTIFICATION_APP_ORIGIN` and sets the matching API CORS origin, using the trusted mkcert pair `~/.archloom/https/localhost-cert.pem` and `localhost-key.pem`. Localhost invitation links work only on this machine: open them in the same computer, signed in as the collaborator in another browser profile. Live mode uses topic `archloom-local-project-access-live` and group `archloom-local-notifications-live`.
