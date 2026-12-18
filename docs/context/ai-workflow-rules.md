# AI Workflow Rules

## Approach

Spec-driven incremental development. Read all seven context documents before work. Treat proposed requirements as requiring developer approval; do not invent behavior or silently change architecture. If documents conflict, identify the conflict and request a decision before implementing the affected scope.

## Scoping

1. Inspect current working directory, Git branch/status, actual Nx projects and relevant existing files.
2. State exact objective, scope, target paths, exclusions, test targets and expected results before editing. Work one verifiable unit at a time.
3. Reuse existing files and components. Do not duplicate implementations, use workarounds, introduce dependencies or change unrelated files without approval.
4. Record missing decisions in progress-tracker.md; do not implement ambiguous behavior. Do not overwrite developer changes or commit, push, deploy, delete resources or run paid services without explicit permission.
5. Adaptive pipeline (Unit 08): before the first edit, show the TASK ANALYSIS from the "Task analysis" section of `.claude/skills/ai-review-loop/SKILL.md` (complexity and engineering risk judged separately; deterministic floor from `tools/ai-controller/task-policy.mjs`; FAST_TRACK, STANDARD or STRICT). Re-check the actual diff before each push; escalate verification automatically, but never widen scope or publication without approval.

## Mandatory visual design alignment

For every user-facing UI development task, follow `docs/context/ui-design/visual-workflow-rules.md` and check `docs/context/ui-design/ui-index.md`:

1. Before implementation, the feature spec must identify an individually approved UI mock ID and revision, its exact PNG and screen contract, responsive states and viewports, reuse plan, and separate Functional and Visual DoD. Use the master PDF for human review and the selected PNG and contract for implementation. A draft is not approval; do not invent an alternative UI.
2. Inspect existing design tokens and UIC/SIC owners first. Reuse them and record conflicts or unresolved contracts. Obtain approval for new shared variants or changes affecting consumers. Preserve app boundaries, accessibility, authorization and the approved feature scope; a mock does not authorize functionality.
3. Verify the actual application using Chrome DevTools MCP. Capture before and after at 1440x900, 768x1024 and 390x844 unless the contract specifies otherwise. Use stable sample data, inspect computed styles, and compare with the exact approved PNG. Record viewports, differences, overflow, focus and console/network issues; fix confirmed defects within scope.
4. Report Functional DoD and Visual DoD separately as PASS, FAIL, BLOCKED or NOT RUN. UI closure requires user visual approval; interaction tests alone do not prove visual alignment. Never mark missing runtime evidence as PASS.
5. Use local tests first; avoid cloud writes, repeated unrelated tests and scanning all mocks. Capture new baselines only after explicit approval and never auto-update screenshot expectations. Record actual status in the tracker; update a visual contract or index only for an approved revision.

The visual workflow file contains the feature-spec template. Existing functional specifications remain authoritative for behavior and security.

## When to split work

Separate workspace generation, design tokens, individual UICs, SIC composition, each frontend integration, API contract/storage, frontend API integration and deployment. If a unit cannot be verified quickly, split it. Integrate product features in Next.js only; preserve existing Angular component contracts.

## Protected boundaries

Do not edit node_modules, generated output, lockfiles manually, unrelated application code, or approved architecture and public contracts without approval. Generator-driven lockfile updates are expected when approved packages are installed. Do not run destructive Git commands.

## Before moving to next unit

- Relevant acceptance criteria verified; no architecture invariant violated.
- Run focused local tests and applicable Nx builds. Discover actual target names first. For full baseline verification run `npx nx run-many -t build` after apps exist; use affected tasks with explicit correct Git base/head when appropriate.
- Browser-accessible changes: use Chrome DevTools MCP to test Next.js `http://localhost:3000/editor` when available; inspect console, errors, network, DOM, and capture meaningful screenshots. API target: `http://localhost:3001/api/health` and relevant project endpoints. Check desktop and 390px viewport for UI. Run relevant shared-library tests when shared components change. If MCP or another target is unavailable, report NOT RUN/BLOCKED; do not claim a pass. Before editor routes exist, use actual generated root routes.
- Update tracker with real evidence, exact commands, PASS/FAIL/NOT RUN, and next unit. Keep specs synchronized only with approved decisions.

## Automated Browser Authentication (canonical procedure)

Use whenever browser verification needs a signed-in user (Feature 12B.02A; evidence in the tracker). No manual sign-in, no personal Chrome profile, no new dependency, no auth bypass.

**Browser.** Use a Chrome DevTools MCP server started with `--isolated` (fresh temporary profile, no lock conflicts). Project config `.mcp.json` defines `archloom-browser` for this (needs one Claude Code restart and project-server approval); **Approved fallback (developer decision 2026-12-02):** when `archloom-browser` tools are not exposed to the session (ToolSearch finds nothing), use `chrome-devtools-viva`, the previously verified `--isolated` server (fresh temporary profile), for the same procedure; record in the evidence which server was used and why. The fallback never extends to the plain `chrome-devtools` server or `plugin_chrome-devtools-mcp` (shared persistent personal profile): never use those. Confirm isolation first (`list_pages` shows only your own pages; no signed-in personal session). For a clean session mid-test, `new_page` with a new `isolatedContext` name; never delete lock files or kill browsers.

**Pre-flight (before any write).** Express and Next `CLERK_*` keys are `pk_test_`/`sk_test_` for the same instance (decode the publishable key; print prefixes only), `DATABASE_URL` host is 127.0.0.1, and the delivery process runs `NOTIFICATION_DELIVERY_MODE=mock` (launcher `mode` in `tmp/archloom/launcher.json` reads "mock email"; start with `npm run dev:archloom -- --local`). If any check fails, stop dependent tests.

**Identities** (Clerk development instance, retained between runs; project-specific roles, not Clerk roles):

| Scenario | Email | Notes |
|---|---|---|
| Owner | `archloom-owner+clerk_test@example.com` | has an unrecorded random password; sign in with the email code |
| Editor / Viewer / Outsider | `archloom-editor+clerk_test@example.com`, `…viewer…`, `…outsider…` | passwordless; email code only |

**Sign in / switch.** (1) Check identity: `window.Clerk.user?.primaryEmailAddress?.emailAddress`. (2) If different, `await window.Clerk.signOut()` then navigate to `http://localhost:3000/sign-in`. (3) Run the script below via `evaluate_script` with the wanted email; it ends with the focused code field. (4) `type_text` `424242` (Clerk's documented test code; works only for `+clerk_test` emails in development). (5) Wait for "My Projects" on `/editor`, re-check identity, then run scoped checks. Retry at most twice; then report the blocker.

```js
async () => { const email = 'archloom-editor+clerk_test@example.com';
  const w = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, n = 80) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await w(250); } return null; };
  const btn = t => [...document.querySelectorAll('button,a')].find(b => t.test(b.textContent.trim()));
  const head = () => document.querySelector('h1')?.textContent.trim();
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const inp = await until(() => document.querySelector('input[name=identifier],input[type=email],input[type=text]'));
  inp.focus(); set.call(inp, email); inp.dispatchEvent(new Event('input', { bubbles: true }));
  await w(200); btn(/^Continue$/).click();
  await until(() => /Enter your password|Check your email/.test(head() || ''));
  if (/Enter your password/.test(head())) { btn(/^Use another method$/).click(); (await until(() => btn(/^Email code to/))).click(); await until(() => /Check your email/.test(head() || '')); }
  const code = await until(() => document.querySelector('input[autocomplete=one-time-code],input[aria-label*="verification code"]')); code?.focus();
  return { step: head(), codeField: !!code }; }
```

**Authenticated evidence without exposing tokens.** Call the API from inside the page and return only status, role and counts: `const t = await window.Clerk.session.getToken({skipCache:true}); fetch('http://localhost:3001/api/projects/<id>', {headers:{Authorization:'Bearer '+t}})`. Never print or save tokens, cookies, `__clerk_db_jwt` URLs, storage or OTP-bearing URLs (`list_network_requests` shows `__clerk_db_jwt`; do not paste it).

**Fixtures.** Owner creates one uniquely named synthetic project through the UI (`12B02A synthetic … <suffix>`), grants Editor and Viewer in the Share dialog (mock mode), leaves Outsider ungranted. Expected existing contract: project read Owner/Editor/Viewer 200 (`accessRole` OWNER/EDITOR/VIEWER), Outsider 404 `PROJECT_NOT_FOUND` (UI: "You don't have access"); collaborators list Owner 200, Editor/Viewer 403 `FORBIDDEN`, Outsider 404. Do not claim mutation or diagram-persistence enforcement from these reads. Clean up by deleting only your fixture project in the UI; keep the test identities.

**Blockers.** A Cloudflare Turnstile "protect-check" can appear on repeated UI sign-ups. Do not click or evade it. A missing identity is provisioned in the verified development instance only, through the Clerk Backend API with the local `CLERK_SECRET_KEY` read in-process (never printed): `POST https://api.clerk.com/v1/users` with `{"email_address":["<email>"],"skip_password_requirement":true}`. Ask the developer only for real external blockers (Clerk dashboard policy, instance mismatch, MCP restart).

**Report** actual identity, project role and runtime outcome for every identity-sensitive check; never PASS without them.

## Final report

Objective and result; files changed with paths; summary of diffs; exact tests/build commands and outcomes; browser/API evidence; manual reproduction steps; unrelated failures and known limitations; next action. No fabricated evidence or completion claims.

## Cost control

Local development only initially. No AWS, MongoDB Atlas, external AI/media generation, repeated full E2E runs, or paid infrastructure. Prefer focused tests and minimal local smoke checks.

## Feature Dependency Verification

Before implementing a new feature:

- Inspect the existing components and capabilities required by the feature.
- Verify that prerequisite component contracts are complete.
- Verify actual runtime behavior, not only unit test results.
- Identify missing capabilities and defects before implementation.
- Document prerequisite conflicts in the progress tracker.
- Do not modify protected component contracts without explicit approval.
- Once approved, update the relevant specifications before implementing corrections.
- Continue the assigned feature only after prerequisite verification passes.
- Do not mark a feature complete while required browser verification remains pending.

## Controlled Implementation Autonomy

The agent is authorized to resolve minor technical issues independently when they are necessary to complete the approved feature.

Permitted corrections:

- TypeScript and lint errors.
- Incorrect imports and exports.
- Scoped build and test configuration compatibility issues.
- Existing component defects that violate documented behavior.
- Regression tests for discovered defects.

Conditions:

- Preserve existing architecture and public contracts.
- Keep changes minimal and directly related to the assigned feature.
- Fix root causes rather than introduce workarounds.
- Do not weaken security, typing, testing or validation rules.
- Document all additional corrections in the final report.

Explicit developer approval remains mandatory for:

- Architectural changes.
- Public contract changes.
- New product functionality.
- Framework or tooling replacement.
- Storage and database changes.
- Unrelated refactoring.
- Commit, push and merge operations.

Do not stop for minor authorized technical corrections. Continue implementation and verification unless a genuine architectural, product or environment blocker prevents further progress.

This authorization applies to future feature specifications unless a feature explicitly defines stricter boundaries.

## Blocker Classification and Handling

Before declaring a feature blocked, classify the cause:

- IMPLEMENTATION_DEFECT
- MISSING_REQUIREMENT
- ARCHITECTURE_CONFLICT
- ENVIRONMENT_RESTRICTION
- UNRELATED_FAILURE

For environment restrictions:

- Do not assume an application defect.
- Do not weaken security, TypeScript, lint or architecture rules.
- Provide the exact command for developer-side verification.
- Continue independent work where the approved specification permits it.
- Keep affected verification checks pending until evidence is available.

For prerequisite failures:

- Fix only defects explicitly authorized by the feature specification or developer.
- Preserve existing component contracts.
- Do not introduce speculative fixes.
- Reuse previous successful verification evidence when it remains applicable.

Never mark an unverified requirement as PASS.

## Progress Tracker Rules

- Keep `docs/context/progress-tracker.md` concise and up to date; target approximately 100 lines, expanding only when necessary.
- Maintain one short entry per completed feature. Update existing feature rows instead of appending session reports.
- Use DONE, OPEN, NEXT or PLANNED. Maintain one current task and one next task; update Current Phase, Current Goal, In Progress and Next Up after every feature.
- Record only meaningful actual progress, verification results, unresolved blockers and outstanding acceptance checks. Remove obsolete blockers once resolved.
- Keep detailed logs, screenshots, debugging reports and file-level changes in implementation reports or PRs.
- Never mark unverified functionality as PASS or acceptance complete without required verification.
- Do not duplicate requirements already documented in feature specifications.

## Final Implementation Report

After completing any feature, bug fix or refactoring task, provide a concise report using the following format:

### Status

COMPLETE / PARTIAL / BLOCKED / FAILED

### Files Created/Modified

- `relative/file/path.ts` — One short sentence explaining the actual change.

### Verification

- TypeScript — PASS / FAIL / NOT RUN
- ESLint — PASS / FAIL / NOT RUN
- Unit tests — PASS / FAIL / NOT RUN (include test count)
- Production build — PASS / FAIL / NOT RUN
- Chrome DevTools MCP — PASS / FAIL / NOT RUN (include tested URL and observed functionality)
- Git diff check — PASS / FAIL / NOT RUN

### Notable Discoveries

Mention important technical findings, architectural decisions or deviations from the specification, if any.

### Remaining Issues

List unresolved blockers, unrelated failures or incomplete requirements. If none, state "None."

### Documentation

Confirm that the progress tracker has been updated.

Rules:

- Keep the report concise and factual.
- Provide clickable repository-relative file references where supported.
- Include every created, modified or deleted file.
- Describe actual changes, not intended changes.
- Never claim PASS without verification.
- Do not repeat the feature specification.
- Do not include full source code, verbose command logs or unrelated information.
- Include browser screenshots or evidence when relevant.
- Report any unapproved scope changes explicitly.
- Do not commit, push or merge without approval.

### Configuration File Protection

- Private environment files and credentials are protected.
- Git-tracked `.env.example` templates may be updated when explicitly required by an approved feature specification.
- Never add actual secrets to configuration templates.
- Missing developer-managed configuration must block only dependent implementation or verification, not independent work.
- Report all outstanding configuration requirements together.

## Configuration File Safety

- Real credentials and private configuration remain protected.
- Safe `.env.example` templates may be updated when required by an approved specification.
- Synthetic temporary configuration fixtures are permitted for automated testing.
- Explicit user authorization permits narrowly scoped access to protected local configuration.
- Never expose or commit real credentials.
- Do not request repeated approval for actions already explicitly authorized within the same task.

## GitHub specification and reporting workflow

This is the shared collaboration procedure for Archloom and the reusable baseline for future FDE projects. Adapt project-specific paths, integration branches and engineering rules explicitly. GitHub is the authoritative shared record of approved specifications, implementation, reports and review; chat and Drive copies are drafts or references. Local work remains local until authorized publication.

### Roles and handoff

- ChatGPT Browser: inspect the repository and relevant context, propose architecture and requirements, prepare implementation-ready specs, publish approved specs and review actual diffs and evidence.
- Claude Code: inspect the local working tree, read the exact approved spec, implement only its scope, verify locally, prepare reports and update the tracker. Publish only with explicit authorization.
- Developer: approves requirements, specification revision, commit/push scope, acceptance and merge. AI review is advisory and cannot substitute for developer approval.
- Neither agent automatically starts the other; the developer initiates each handoff using the branch, spec path or PR URL.

### Names and artifacts

Keep existing approved files and links intact. For new work use mandatory execution-sequence prefixes and descriptive lowercase kebab-case names: `NN-descriptive-name.spec.md` and matching `NN-descriptive-name.report.md`. Preserve existing feature/unit numbers; lowercase suffixes (e.g. `02a`) identify inserted units. Feature families use numbered descriptive directories, e.g. `13-diagram-persistence`. Example: `docs/context/feature-specs/13-diagram-persistence/04-diagram-autosave.spec.md` and sibling `04-diagram-autosave.report.md`. Read the family overview first, then numbered units; approved dependencies and acceptance gates govern execution. A superseded spec is historical, not an extra required unit. Maintain `docs/context/feature-specs/README.md` as the navigation index. Use `overview.md` for a family overview where useful. Keep feature IDs in the document and tracker. Do not create empty future files. Use `docs/context/template.md` and `docs/context/implementation-report-template.md`.

### One implementation unit, one branch and PR

1. Inspect the integration branch (Archloom: `dev`), exact HEAD, relevant specs, prerequisites and local/remote divergence. Preserve local changes. If the remote baseline is stale, reconcile it with developer approval before dependent work; never reset, force-push or silently overwrite. Remote-only reviewers must disclose that local unpushed work is invisible.
2. ChatGPT drafts the spec with confirmed requirements, proposed decisions, exclusions, affected paths, test targets and measurable DoD. Resolve conflicting requirements before implementation. UI approval and all existing visual requirements still apply.
3. Developer approves the exact spec and authorizes publication. Create a descriptive branch such as `feature/diagram-autosave` from the verified integration baseline; publish the approved spec there and record its commit SHA and approval reference in the handoff/PR. Use `docs/...` for documentation-only work. No direct agent commits or pushes to the integration branch for feature development; all feature changes enter through reviewed PRs after separate developer merge approval. No direct integration-branch writes or merges as part of publication.
4. Claude fetches the named branch, verifies the approved spec revision and checks local changes before checkout. Implement and verify only the approved scope. If the spec changes materially, stop affected work until the new revision is approved; record its SHA. Keep unrelated local changes out of the PR.
5. Prepare the report and update existing tracker rows with actual evidence, remaining gates and next unit. Use the report template. After explicit commit/push authorization, publish scoped changes and report, and open or update one PR targeting the integration branch. Record the tested implementation commit SHA (or precise tested tree/diff if not yet committed); if a report-only commit follows testing, identify it separately. Do not claim tests ran against a revision they did not cover.
6. ChatGPT reviews the approved spec, PR base/head, changed files, security and architectural boundaries, DoD mapping and available test/CI/browser evidence. Distinguish independently inspected evidence, agent-reported tests and user-confirmed results. Publish review findings only when authorized; classify required fixes and optional suggestions separately. Never approve on the developer's behalf.
7. Claude addresses confirmed in-scope findings, reruns affected checks and updates the same report/PR after authorized publication. Re-review changed HEAD and invalidate affected stale evidence. Preserve previous valid evidence.
8. Developer approves acceptance and separately authorizes merge. Do not mark a unit accepted if required evidence is missing. Merge only the reviewed revision after required checks and conflict resolution; update tracker status with acceptance evidence, then start the next approved unit.

### Publication safety

Check the exact staged diff or proposed remote file changes for unrelated work, credentials, private configuration and sensitive evidence. Stage files with `git --literal-pathspecs add -- <paths>` and compare `git diff --cached --name-only` with the approved list. Use sanitized synthetic examples and redact identities, tokens and private payloads; public repositories require particular care. Keep raw sensitive logs/screenshots outside Git and reference only approved accessible sanitized evidence. Never publish private data or change repository visibility, permissions, CI/deployment configuration or secrets without separate approval. GitHub access is not authorization to act. Do not repeat approval requests for operations already explicitly authorized within the task.

**Conflict-marker check (every publication, including docs-only PRs and after any merge or rebase).** Before pushing and again before presenting a PR for merge, both must print nothing:

```bash
git diff --check origin/dev...HEAD
git grep -nE '^(<<<<<<<|>>>>>>>)( |$)' HEAD -- . ':!*.png'
```

The first catches markers (and whitespace errors) the branch adds; the second catches markers already in the tree, which the first cannot see (PR #76 merged README markers that a diff-only check missed; removed in PR #77). A bare `=======` line is not searched because Markdown uses it as a heading underline; it is found by the first command when it comes with a branch change. Record the result in the report's verification section.

### Status and review

Implementation status (COMPLETE/PARTIAL/BLOCKED/FAILED) is distinct from acceptance and merge status. Use PASS/FAIL/BLOCKED/NOT RUN for individual requirements; keep functional and visual DoD separate when applicable. PR comments are review findings, not changes to approved requirements. The tracker is concise; the report/PR holds detailed evidence. No duplicate Drive synchronization, extra tracking framework or automated agent execution is required.
