# Development workflow and agent instructions
Use approved requirements → minimal diff → focused verification. Prefer direct, simple implementations over workarounds. Keep business boundaries separate and code maintainable. Reuse UIC/SIC, shared tokens and existing app/library conventions; do not change shared internals without approved seam. Validate untrusted inputs, enforce authorization server-side, use explicit TypeScript types, keep secrets outside Git. Use actual repository standards as authority; generic templates are examples, not mandatory exact rules.

## Agent prompt checklist
Objective and expected end state; approved scope/out-of-scope; exact known repo-relative paths and owner components; branch/HEAD/status inspection; exact runtime URL, fixture and auth role when known; concrete focused test commands confirmed against repo; acceptance checklist; final evidence (files changed, diff summary, tests/builds, browser console/network/screenshots, known limitations and unrelated failures). Chrome DevTools MCP required where available for browser surfaces. Never invent output or claim a test passed without evidence. Report inability to access source. Preserve user manual evidence separately. Do not repeat completed tests unless affected.

Use npx jest focused suites, relevant nx lint/build/typecheck or tsc --noEmit as supported. Verify Node version, env and actual database identity before writes. Prefer isolated test DBs and disposable topics. No broad scans, resets, repeated provider requests or paid cloud tests. Read approved ignored configs privately; no secret output. Explicit approval for live sends, destructive changes, new scope, permissions, commits/pushes. Continue independent work when blocked. Keep one tracker, not a session diary.

## Design and UI
Dark near-black workspace, cyan primary actions, muted text, restrained borders, clear roles, accessible loading/error states. Reuse actual shared CSS tokens and Lit components. Desktop/tablet/mobile, keyboard focus and touch checks as relevant. Do not mistake synthetic display rows for authenticated real-user acceptance. Temporary diagram notice must stay until persistence/collaboration actually ships.

## Learning efficiency
Understand → design → build → verify → demonstrate → move forward. Separate POC, essential security/reliability and later production hardening. Learn the technology by explaining it independently, not only asking an agent to implement it. Minimize approval churn and repetitive acceptance cycles while preserving security/data-integrity requirements.
