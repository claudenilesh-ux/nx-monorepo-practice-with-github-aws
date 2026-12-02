# Nx Learning — Agent Instructions

Before planning or editing, read these authoritative project context files in order:

1. `docs/context/project-overview.md`
2. `docs/context/architecture.md`
3. `docs/context/ui-context.md`
4. `docs/context/code-standards.md`
5. `docs/context/ai-workflow-rules.md`
6. `docs/context/progress-tracker.md`

Follow approved scope; flag missing or conflicting requirements. Inspect actual Nx setup and Git status, implement one unit at a time, verify with local tests/builds and Chrome DevTools MCP where applicable, and update the tracker with evidence. Do not commit, deploy, introduce unapproved dependencies or use paid services. Proposed decisions must be approved before implementation.

## Local configuration policy

- Agents have standing authorization to securely read, load and use relevant local-development and isolated-test configuration for local startup, implementation, debugging, database identity verification, Kafka integration, automated testing, runtime verification and approved service integration. Repeated approval is not required.
- Access only configuration relevant to the task. Never access unrelated credentials or accounts, or use cloud or production credentials without separate approval.
- Never expose credentials in reports, terminal output, screenshots or logs; never copy secrets into source or documentation; never stage or commit private configuration.
- Never bypass database, Kafka or delivery safety guards. Verify isolated database identities before test writes.
- Database resets, password changes, privilege changes, normal-development or cloud migrations, and real email delivery require explicit approval.
- Continue independent work when one verification requirement is blocked.

For UI development, follow the mandatory visual workflow in `docs/context/ai-workflow-rules.md` and `docs/context/ui-design/visual-workflow-rules.md`. Each task requires an approved mock ID and contract; report Functional DoD and Visual DoD separately.

## Automated Browser Authentication

Whenever Chrome DevTools MCP verification needs a signed-in user, follow the canonical procedure in `docs/context/ai-workflow-rules.md` ("Automated Browser Authentication") automatically, without asking the developer: isolated browser, Clerk development test accounts (Owner, Editor, Viewer, Outsider) with the `424242` test code, mock email mode, synthetic fixtures, and cleanup of only your own fixtures. Never bypass Clerk middleware, forge or expose tokens, cookies or session state, or disable authorization. Report the actual identity, project role and runtime outcome; never mark an authenticated test PASS without them. Ask the developer only for a real external blocker.

Public Mailinator inboxes must not be used for OTPs, authentication links or sensitive messages. Use an approved private test inbox for actual email-delivery verification.

## GitHub collaboration

Follow the GitHub specification and reporting workflow in `docs/context/ai-workflow-rules.md`. Use `dev` as the integration baseline, approved descriptive feature branches and exact approved specification revisions. Do not commit or push without explicit authorization; never merge without separate developer approval. Preserve local changes and disclose remote/local divergence.
