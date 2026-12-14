# C1 STRICT independent review 2 — revision `269bbd9` — verdict PASS WITH NON-BLOCKING

Reviewer: independent read-only agent, 2026-12-09, `git diff 0ef5b02~1 269bbd9 -- apps libs` against `c1-chat-studio.spec.md`,
the tracker C1 decisions and `strict-review-1.md`. No blocking finding; every review-1 fix verified real. Closes the
review-1 FAIL for the reviewed revision.

Reviewer-run tests at `269bbd9`: tutor-service 44/44, canvas-core 70/70, canvas-web 3/3, tutor-api 6/6, diagram-service 484
passed + 83 DB-gated skipped, next-app 481/481 (`--runInBand`; under host load ~113 one `editor-v2.spec.tsx` test timed out
at the 1 s `waitFor` default in the parallel run, 23/23 alone).

| ID | Finding | Resolution (follow-up commit) |
|---|---|---|
| NB1 | `styleOf` read `MERGED[v]` without an own-property check: the server accepted `style: "constructor"` and put it in the prompt | `Object.hasOwn(MERGED, v)`; `STORY_FIELDS` check also `Object.hasOwn`; refusal tests for `constructor`, `toString`, `__proto__` and a `toString` field |
| NB2 | Escape in Create visual story reached the document listener and closed the whole AI Chat panel | the dialog stops Escape propagation (**ineffective in the App Router: see `strict-review-3.md`, fixed in the editor's listener**) |
| NB3 | a header New story pending while the chat was not mounted could open later, unasked | `closeCopilot` drops a pending New story |
| NB4 | no test for the usage line when the handler rejects | `fetch-bridge.spec.ts`: 500 and exactly one `error` outcome |
| Flake | `editor-v2.spec.tsx` `open()` 1 s `waitFor` under heavy load | timeout 5 s for the first render |
| Future | — | none beyond review 1 F1–F4 |

After the follow-up: typecheck + lint 0 errors (6 projects); tutor-service 45/45, canvas-core 70/70, canvas-web 3/3,
tutor-api 6/6, diagram-service 567/567 with the disposable database (0 skipped), next-app 481/481; production build PASS.
The follow-up changes are small and were not re-reviewed independently.
