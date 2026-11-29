# Mandatory visual design alignment

Proposed permanent workflow rule for `docs/context/ai-workflow-rules.md`; reference this rule from `AGENTS.md` and `CLAUDE.md` instead of duplicating the full text.

1. Before user-facing implementation, the feature spec must reference the approved UI ID, revision, individual PNG and screen contract. Use the master PDF for human review and the selected PNG/contract for agent work.
2. Check approval status in ui-index.md. Do not treat draft designs as approved or invent an alternate UI. Record conflicts and unresolved component contracts.
3. Inspect existing UIC/SIC and token owners first. Reuse them; obtain approval for new shared variants or changes that affect consumers. No alternate UI framework.
4. Implement the approved functional and visual scope only. A visual mock is not permission to add functionality. Preserve authorization, accessibility and existing app boundaries.
5. Use Chrome DevTools MCP against the actual application. Capture before/after at desktop 1440x900, tablet 768x1024 and mobile 390x844 unless the contract says otherwise. Use stable sample data, inspect computed styles and compare visually with the exact mock. Record viewport, differences, overflow, focus and console/network issues. Fix confirmed defects in scope.
6. Report Functional DoD and Visual DoD separately as PASS / FAIL / BLOCKED / NOT RUN. User visual approval is required for UI closure; interaction tests alone never prove visual alignment. Do not mark missing runtime evidence as PASS.
7. Use local tests first, avoid cloud writes, repeated unrelated tests or scanning all mocks. Capture new baselines only after explicit approval; do not auto-update screenshot expectations.
8. Record actual status in progress-tracker.md and update the specific visual contract/index only for approved revisions.

## Feature spec template
```markdown
### Visual contract
- UI ID / revision: UI-XX / V01
- PNG: docs/context/ui-design/mocks/...
- Contract: docs/context/ui-design/contracts/UI-XX.md
- Approval: APPROVED / DRAFT
- Responsive states and viewports: ...
- Reuse: existing UIC/SIC and design tokens
- Functional DoD: ...
- Visual DoD: screenshot comparison, computed layout, accessibility, user sign-off
```
