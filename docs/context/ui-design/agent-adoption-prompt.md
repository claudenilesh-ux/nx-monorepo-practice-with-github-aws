# ARCHLOOM — V01 visual design baseline adoption

Objective: establish the visual source of truth without changing product behavior or starting Feature 12A.

Branch dev. Check HEAD/status; preserve all existing changes; no commit/push/merge/branch switch. Inspect the actual AGENTS.md, CLAUDE.md and docs/context files. This package is a review draft until the user explicitly approves individual mock IDs.

## Phase A — documentation only

Copy the user-approved package into docs/context/ui-design/. Retain original PNGs, sanitized references, PDF, index and contracts. Reconcile actual design-token names and existing UIC/SIC variants against UI-01; report mismatches, do not overwrite token definitions. Integrate visual-workflow-rules.md into the real ai-workflow-rules.md and add concise references in AGENTS.md and CLAUDE.md; do not replace existing rules. Update ui-context.md and progress-tracker.md with the actual approved revision and open items. Do not mark draft mock IDs approved without user confirmation.

## Phase B — only after explicit visual approval

Align one surface at a time: UI-08 share dialog first, then UI-09 access denied, then UI-04/05/06/07 workspace and sidebar, then remaining approved IDs. Reuse existing UIC/SIC and tokens. Preserve React Flow, all project authorization, Viewer read-only behavior, dialog revalidation and existing CRUD. Copy link is proposed only; no email, AI integration, persistence or Liveblocks. No Angular or backend changes for visual work.

Target the current owners: apps/next-app/src/app/editor/{editor.tsx,project-canvas.tsx,project-canvas.css,share-dialog.tsx,share-dialog.css,use-project-access.ts}; libs/shared-sections/src/sic-sidebar/sic-sidebar.ts; libs/shared-ui/src/uic-modal/uic-modal.ts. Resolve other exact paths from imports. Do not modify shared internals without approved contract.

Test target: npm run dev:archloom -- --local; http://localhost:3000/editor and an existing authorized workspace UUID; API localhost:3001. Confirm local profile before writes; preserve next-env.d.ts before builds. Chrome DevTools MCP: capture before/after 1440x900, 768x1024, 390x844, compare with approved PNG, inspect computed styles and overflow, keyboard/focus, console/network, role restrictions. Use affected Jest, TypeScript, lint, established webpack build and git diff --check; skip unaffected tests.

Return exact changed files, functional and visual DoD separately, actual screenshot evidence, remaining discrepancies and approvals needed. Maintain existing Feature 12 security gates (two-account downgrade/revoke, unrelated-user isolation, database concurrency, lookup abuse and token checks). No cloud mutations, new accounts or persistent fixtures without approval. No application implementation in Phase A.

# UI index addendum — UI-07A

Merge this row into the live `ui-index.md`; do not replace existing index or approval records.

| ID     | Screen              | Contract            | Mock                                                                  | Status                                                                          |
| ------ | ------------------- | ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| UI-07A | Connect nodes panel | contracts/UI-07A.md | mocks/UI-07A-connect-panel.png; mocks/UI-07A-mobile-connect-panel.png | Visual direction approved by user; implementation and screenshot review pending |

Reference UI-07A in the existing Feature 11 specification as a visual-only addendum. Retain existing Feature 11 requirements. Include these references in the next master PDF revision. This addendum does not replace V01 or alter any other screen's status.
