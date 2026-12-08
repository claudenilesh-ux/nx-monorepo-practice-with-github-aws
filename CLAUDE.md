# Nx Learning — Claude Code Instructions

@AGENTS.md

The local configuration policy in AGENTS.md is the authoritative standing authorization and security policy. Follow all of its access, secrecy, safety and approval restrictions without adding conflicting configuration restrictions.

Read all seven context files listed in AGENTS.md before performing implementation. Use the same project rules and progress tracker; do not duplicate or reinterpret the specs. If an imported instruction is not loaded, read the file explicitly.

For UI development, follow `docs/context/ai-workflow-rules.md` and `docs/context/ui-design/visual-workflow-rules.md`: use an approved mock ID and contract, and report Functional DoD and Visual DoD separately.

## Automated Browser Authentication

For authenticated Chrome DevTools MCP verification, follow the canonical procedure in `docs/context/ai-workflow-rules.md` ("Automated Browser Authentication") automatically, without asking the developer: isolated browser, Clerk development test accounts (Owner, Editor, Viewer, Outsider) with the `424242` test code, mock email mode, synthetic fixtures, and cleanup of only your own fixtures. Never bypass Clerk middleware, forge or expose tokens, cookies or session state, or disable authorization. Report the actual identity, project role and runtime outcome; never mark an authenticated test PASS without them. Ask the developer only for a real external blocker.

Public Mailinator inboxes must not be used for OTPs, authentication links or sensitive messages. Use an approved private test inbox for actual email-delivery verification.

For GitHub handoffs, follow the shared rules in `docs/context/ai-workflow-rules.md`: fetch the named approved specification revision, implement and verify locally, prepare the descriptive companion report and tracker update, then publish only with explicit authorization. Read PR review findings before corrections; never silently change approved requirements or merge without developer approval.
