# C1 STRICT independent review 3 (focused) — `269bbd9..9fe9fef` — verdict FAIL (one finding), corrected

Reviewer: independent read-only agent, 2026-12-10. Scope: the review-2 corrections only, plus the docs-only check.

| Item | Result |
|---|---|
| Implementation revision | `9fe9fef`; HEAD `865c245` is docs only (one file, `c2b-studio-ui.spec.md`); `apps`, `libs`, `tools`, `package.json` trees identical |
| NB1 prototype-key style/field | Verified: `board.ts` `styleOf` and `lesson.ts` `storyRefusal` use `Object.hasOwn`; every caller goes through `styleOf`; legacy names (cheatsheet, deepdive, roadmap) still map; new tests meaningful |
| **NB2 Escape** | **FAIL:** the `stopPropagation` in the story dialog is ineffective in the app. Next's App Router hydrates React on `document` (`next/dist/client/app-index.js:33`), so React's listener and the editor's `dismiss` listener share one node; Escape still closed the AI Chat panel. Reproduced in jsdom with `hydrateRoot(document)` |
| NB3 pending New story | Verified for `closeCopilot`; edge: History toggle and narrow sidebar closed the panel without clearing it |
| NB4 handler rejection test | Verified meaningful (500, exactly one `error` outcome) |
| `editor-v2` timing | Harness `waitFor` timeout only; no production timeout, no assertion changed |
| Tests run | tutor-service 45/45, canvas-core 70/70, canvas-web 3/3, next-app `editor-v2.spec.tsx` 23/23 |

## Correction (on `865c245`)
- `editor.tsx` `dismiss` ignores an Escape whose target is inside an open `<dialog>`: the dialog closes itself, the panel stays (root-cause fix; covers Share as well). The ineffective handler in `Chat.tsx` was removed.
- A pending New story is cleared by an effect whenever the panel closes, by any path (History, sidebar, Escape, toggle).
- Regression test `editor-v2.spec.tsx` "review 3 NB2": passes with the fix, fails without the guard (verified by removing it).
- Checks: typecheck + lint 0 errors (next-app, canvas-web), canvas-web 3/3, next-app 482/482, production build PASS.

## Focused independent review of the correction (2026-12-10) — FAIL on one finding, corrected
Reviewer: independent read-only agent, scope the three-file correction only; ran next-app 482/482.

| ID | Class | Finding | Resolution |
|---|---|---|---|
| R3-B1 | Blocking | `closest('dialog[open]')` misses the Share dialog: `uic-modal` renders its `<dialog>` in an open shadow root and the Share fields are slotted light-DOM children, so Escape in the email field closed Share **and** the AI Chat panel | `dismiss` checks `event.composedPath()` for an open `HTMLDialogElement`; second regression test (dialog in a shadow root, slotted input) passes with the fix and fails with the `closest` guard (24/25) |
| R3-N1 | Non-blocking | Focus on `<body>` while a modal is open (click on non-focusable dialog content): Escape closes the modal and the panel | Accepted edge case, recorded |

Verified sound by the reviewer: the pending-New-story effect (New story sets open and pending in one batched handler; inert stale render); removing `Chat.tsx` `onKeyDown` (story dialog is portaled outside the panel's React tree; `Tutor.tsx` has no Escape handler); native keydown → cancel/close ordering; a lingering unrelated open dialog cannot block Escape.

Checks after the second correction: `tsc --noEmit` next-app 0 errors, lint PASS (next-app, canvas-web), next-app 483/483, canvas-web 3/3, `editor-v2.spec.tsx` 25/25, production build PASS, gitleaks no leaks. Committed with this record.
