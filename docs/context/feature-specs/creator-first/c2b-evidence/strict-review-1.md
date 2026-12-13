# C2b strict review 1 (independent, 2026-12-13)

Pin: HEAD `4a760746585d180464bb55b8d9b25f688f6f0c83` + working-tree diff (sha256 prefix `38756e84e19fd956`, 10 files;
`next-env.d.ts`, `tsconfig.tsbuildinfo` and `docs/` excluded). Reviewer: a fresh read-only agent; it ran
`creator-studio` + `canvas-workspace` 46/46, `editor-v2` 25/25, `check-scenes` 7/7, next-app `tsc` 0 errors.

**Verdict: ACCEPT WITH NON-BLOCKING.** No blocking finding; every hard constraint PASS (no derived data persisted, no
format 2 / scene IDs / 3D, no dependency or migration, preview/seek/switch/selection/export never write, Viewer has no
write path, export snapshot immutable, no network or paid TTS, no C3 annotation or AI-edit control, C1 revision/undo/
Escape preserved, reduced motion, visible focus). Process point: the spec and UI-15 headers at HEAD still read DRAFT.

## Findings and resolution

| ID | Finding | Resolution |
|---|---|---|
| N1 | Export dialog followed the live story (a new story landing or removal changed what Export would export) | FIXED: the story is fixed when the dialog opens; Export disabled once that story is removed. Test added |
| N2 | Cancel → Export before the first run rejected: second run shown as cancelled, its URL could leak | FIXED: only the current run (`abort.current === controller`) reports or keeps a file; a replaced file is revoked. Test added |
| N3 | Per-frame re-render work while playing (`selectionOf`, board, dialog `filmOf`) | PARTLY: dialog `filmOf` memoised. Rest DEFERRED; measured seek p95 ≤ 34.5 ms is within budget |
| N4 | Export dialog segments, selects and `.v2-studio-open` under 44 px on phones | FIXED: phone rule; measured 44 px for all 8 dialog controls at 390 px (`harness/13-…`) |
| N5 | Enter goes to the board's window handler when one shape is selected in Canvas view | DEFERRED (pre-existing board behaviour) |
| N6 | Focus fell to `<body>` after closing export | FIXED: focus returns to the header Export button after the modal closes (browser: Escape → `Export` focused) |
| N7 | On access loss Play and header Export stayed enabled | FIXED: both disabled when `lost`. Test added |
| N8 | After `done`, changing Format/Aspect still offers the old file; Aspect has no effect for PNG/PDF | DEFERRED (exporter behaviour; dialog says "Each scene as a finished page") |
| N9 | 600–879 px: storyboard shown below the timeline but first in focus order | DEFERRED (DOM order matches the UI-15 order) |
| N10 | Viewer inspector shows the notice only (spec §4.4 "values shown, controls disabled") | DEFERRED (UI-15 accepts the notice) |

Future: browser `speak` narration and "Fit to video" in the preview (optional in this spec); undo of a restyle made from
Preview view only works in Canvas view.

After fixes: `creator-studio` + `canvas-workspace` + `editor-v2` 74/74, next-app `tsc` 0 errors, `creator-studio.tsx`
lint clean.
