# C2b — independent STRICT review 2

- Reviewer: independent read-only agent. No code was written, and nothing was committed.
- Base: HEAD `4a76074`.
- Reviewed diff: sha256 `ab5e85cec1b17430…` over 10 code files. `docs/` and `tsconfig.tsbuildinfo` are excluded.
- Hash method: `git diff` with a temporary index in which the 5 untracked code files are intent-to-add. The real index is not touched.
- Verdict: **ACCEPT WITH NON-BLOCKING**. There are no blocking findings, and every constraint in the checklist passes.

## Fixes from review 1 (verified on `ab5e85ce…`)

| ID | Result |
|---|---|
| N1 | CONFIRMED. The dialog's `{key,title}` is fixed when it opens. A removed story disables Export. The test fails on the old code (traced, not mutation-run). |
| N2 | CONFIRMED. A stale or cancelled run revokes its URL and never sets state. Unmounting aborts the run and revokes its URL. |
| N4 | CONFIRMED in the code: the 44 px rule is inside the ≤767 px media query. The runtime result was measured separately in the harness (44 px at 390 px). |
| N6 | CONFIRMED. Focus returns to Export only on an open → closed transition. There is no Jest test; the evidence is in the browser. |
| N7 | PARTLY CONFIRMED. The buttons are disabled, but the keyboard path stayed open. See NB1. |
| Font load (S2) | CONFIRMED. It mirrors `Whiteboard.tsx`, and the `fonts` memo prevents a redraw loop. |

## New findings and disposition

| ID | Finding | Disposition |
|---|---|---|
| NB1 | `toggle()` ignored `lost`. After access loss, Space on the stage or on the playhead still started playback. Nothing was written. | **FIXED** after the review. `toggle` now begins with `if (!film \|\| lost) return;`. The test `access loss disables Play and Export` now also presses Space on the playhead. That test **fails without the guard** (mutation run: 1 failed) and passes with it. |
| NB2 | When the dialog closes because of `lost` or because its story was removed, focus falls to `<body>`, since Export is disabled. | Non-blocking, deferred. There is no enabled control to return focus to. |
| NB3 | Spec §5 says an export already running when access is lost "finishes from the in-memory film". The implementation aborts the export and closes the dialog. | **Developer decision.** Aborting is safer, but the approved spec has not been edited silently. Either approve the abort behaviour and amend §5, or ask for finish-on-loss. |
| NB4 | The font load uses `Promise.all`, so one rejected family triggers an early redraw. | Non-blocking, deferred. The behaviour matches the accepted `Whiteboard.tsx` pattern. |

## Items deferred from review 1 (status on the final diff)

| ID | Status |
|---|---|
| N3 | Partly addressed: the dialog's `filmOf` is now memoised, but `selectionOf` still runs on every playback frame. The seek budget is met (S11). Deferred. |
| N5 | Unchanged. Deferred. |
| N8 | Unchanged: after an export finishes, Format and Aspect stay enabled and Download still offers the previous file. Deferred. |
| N9 | Unchanged: the storyboard comes before the preview in the DOM. Deferred. |
| N10 | Unchanged: the Viewer inspector shows only the notice. Deferred. |

## Final diff

- Final diff: sha256 `78a0ce9dc8f554f2…`, 10 files.
- It equals the reviewed diff plus the NB1 delta. Removing that delta reproduces `ab5e85cec1b17430` exactly.
- The NB1 delta is 1 changed line in `creator-studio.tsx` and 2 added lines in `creator-studio.spec.tsx`.

| Check on the final diff | Result |
|---|---|
| `creator-studio` + `canvas-workspace` specs | 49/49 |
| next-app `tsc --noEmit` | exit 0 |
| eslint on the 2 changed files | 0 errors |
| `next-app:build --skip-nx-cache` | PASS |
| Gitleaks snapshot scan | no leaks |

The reviewer's own runs, on `ab5e85ce…`: 74/74 across 3 next-app suites, `check-scenes` 7/7, `tsc` 0, eslint 0.

## Superseded (NB3 developer decision, 2026-12-13)

- **NB3 was decided by the developer:** a downgrade to Viewer keeps an authorized export, and confirmed complete revocation aborts it. See spec §5, §9 and `strict-review-3.md`.
- **NB1 and N7 are superseded:** the Studio no longer stops playback or export on an unconfirmed 403/404, and the NB1 guard was removed.
- **The final diff is not `78a0ce9d…`.** It is `3da6c01a…`, reviewed in `strict-review-3.md`.

