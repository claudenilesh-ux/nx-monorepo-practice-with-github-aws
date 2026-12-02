# Feature 12B.02A — Automated Browser Authentication

**Status:** Implemented and locally accepted 2026-12-02 (evidence: progress-tracker section 3E).
**Depends on:** Existing Clerk authentication, Chrome DevTools MCP and local Archloom runtime. May close the outstanding 12B.02 authenticated-read check after verification.

## 1. Objective

Enable coding agents to independently sign in, verify identity, switch test accounts and collect authenticated browser evidence without routine developer intervention or personal Chrome profile access.

## 2. Architecture

```text
Coding agent -> Chrome DevTools MCP (isolated browser)
             -> Existing Clerk sign-in UI (development test mode)
             -> Real Clerk session -> Archloom API authorization
             -> Synthetic fixtures -> Sanitized DoD evidence
```

## 3. Requirements

- Inspect repository instructions, current Clerk flow, instance type, test mode, sign-in factors, MCP version/configuration and available test fixtures. Verify branch, HEAD and working tree; preserve changes.
- Use only a verified development Clerk instance and isolated local test data. Never enable test mode on production or target cloud databases. Confirm frontend/backend instance alignment and actual database identity before writes. If isolation cannot be established, block dependent tests.
- Use Chrome MCP's supported `--isolated` option (preferred) or a dedicated test-only user-data directory; never both. Preserve existing MCP configuration and avoid personal profiles, deleting lock files, or killing unrelated browser processes. If client configuration requires restart, report the exact developer action.
- Reuse or provision these dedicated test identities through supported Clerk flows, only in the verified development instance:

| Scenario | Test email |
|---|---|
| Owner | archloom-owner+clerk_test@example.com |
| Editor | archloom-editor+clerk_test@example.com |
| Viewer | archloom-viewer+clerk_test@example.com |
| Outsider | archloom-outsider+clerk_test@example.com |

- Use the existing sign-in UI and supported email-code flow with Clerk test code `424242`. Test accounts must have no access to real or sensitive projects. If sign-up requires additional fields, use synthetic values and protected generated credentials if necessary. Do not change instance-wide authentication policies without approval. No public Mailinator inboxes or real verification emails.
- Reusable agent procedure: verify expected identity; sign out/switch if necessary; complete supported sign-in; confirm identity and authenticated API response; run scoped checks. Use bounded attempts and report genuine blockers instead of bypassing challenges.
- Owner/Editor/Viewer are project-specific roles, not global Clerk roles. Create a uniquely named synthetic project via existing authorized application flows, grant Editor/Viewer access and leave Outsider ungranted. Use mock notification mode; verify it before writes. Preserve existing data and clean up only fixtures created by this run through supported APIs/UI. Retain dedicated test identities for future reuse.
- Verify session identity and permissions using actual UI and sanitized network evidence. Never export tokens, cookies, OTP-bearing URLs, session storage or private browser state into reports or Git. No diagnostic auth bypass, public test endpoint or production code changes for test convenience.
- Prefer documented MCP procedure and existing test helpers; introduce executable helpers only if needed and supported by actual tooling. No Playwright or other new dependency in this unit without approval.
- Add one canonical automated-auth procedure to existing workflow documentation; reference it from AGENTS.md and CLAUDE.md rather than duplicating it. Require future authenticated MCP tests to use this procedure and report actual identity, role and runtime outcome.

## 4. Files

- Existing MCP configuration (inspect actual ownership/location; make only authorized project-scoped changes, never overwrite global settings).
- `docs/context/ai-workflow-rules.md` — canonical automated authentication procedure.
- `AGENTS.md`, `CLAUDE.md` — reference the procedure.
- `README.md` or existing test documentation — setup, account switching and troubleshooting.
- `docs/context/progress-tracker.md` — update 12B.02A and any verified 12B.02 evidence.
- Existing test helpers only where necessary; no speculative directories.

## 5. Out of scope

Production Clerk changes, authentication/authorization redesign, public inbox OTPs, real SMTP delivery, new dependencies, broad regression of Feature 12, Redis algorithm implementation, unrelated launcher changes and cloud provisioning. No database resets, volume removal, unauthorized commits or pushes.

## 6. Definition of Done

- [ ] D1 — Verify development Clerk instance, supported test-code flow, local isolated data target and mock email mode without exposing secrets.
- [ ] D2 — Launch a fresh isolated MCP browser without personal profile access or profile-lock conflicts; verify actual editor origin.
- [ ] D3 — Automatically sign in as Owner using the supported test flow; verify identity and authenticated project API response.
- [ ] D4 — Switch through Editor, Viewer and Outsider identities without manual OTP entry; verify actual identity each time and sign-out/session separation.
- [ ] D5 — Verify project-specific access with one synthetic project: Owner access, Editor/Viewer authorized read, Outsider denied through existing server contract; do not claim diagram persistence or untested mutation enforcement.
- [ ] D6 — Repeat Owner sign-in from a fresh isolated browser to demonstrate reproducibility without cached personal session.
- [ ] D7 — Remove only created synthetic project fixtures; preserve reusable test identities and unrelated data; verify no real emails sent.
- [ ] D8 — Document reusable procedure, reference it from agent instructions, update tracker and run `git diff --check`; focused tests for any changed code.

Optional linked check: with an approved local mock runtime and isolated authenticated Owner fixture, complete 12B.02 D5 (fresh authenticated project reads before/during/after Redis outage, same Express PID, reconnect). Restore Redis even on failure. Coordinate any launcher stop/start with existing approval; actual launcher verification remains separate if not run. Do not mark either gate PASS without evidence.

Report PASS/FAIL/BLOCKED/NOT RUN per criterion, exact changed files, sanitized browser/network evidence, limitations and any developer-only setup action. Stop after this unit; do not start 12B.03.

## References

- https://clerk.com/docs/guides/development/testing/test-emails-and-phones
- https://clerk.com/docs/guides/development/testing/test-against-production
- https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md
