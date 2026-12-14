# C2b — independent STRICT review 3 (NB3 decision, final diff)

- **Reviewer:** an independent read-only agent. It wrote no code and made no commit.
- **Base:** HEAD `4a76074`.
- **Final reviewed diff:** sha256 `3da6c01a106aeaae375cc022b7fe73456ec526156b9b340da11247bb25a238a7` (10 code files; `docs/` and `tsconfig.tsbuildinfo` excluded; temporary-index method as in `strict-review-2.md`). The reviewer pinned the hash before and after running its checks, and the agent recomputed it independently with the same result. **This is the final code revision**: no code changed after this review.
- **Scope:** the authorization-sensitive change made for the NB3 developer decision. The export dialog moved from `CreatorStudio` to `CanvasWorkspace` (above `CanvasLoader`). The `lost` prop was removed from the Studio and from `ExportDialog`. `ExportDialog` now subscribes to its session. This supersedes N7 and NB1 (spec §9).
- **Verdict:** **ACCEPT WITH NON-BLOCKING.** There are no blocking findings.

## Decision conformance

| NB3 decision | Result | Evidence |
|---|---|---|
| Confirmed complete revocation: abort the export, cancel playback and pending work, release resources, close the workspace | PASS | `editor.tsx:618`: the access card replaces the tree. The `ExportDialog` unmount aborts the run and revokes its URLs, and a late result revokes its own URL. The board unmount stops the session and disposes the store. Harness: `__close()` mid-run leaves no dialog, no blob link and the access card shown; the earlier file's URL is revoked |
| A downgrade to Viewer does not cancel an authorized local export | PASS | The dialog sits above the loader, and the workspace key is `identity:projectId`. Unit test (Host mirror). **Real wiring checked at runtime:** the harness renders the real `CanvasWorkspace`; a downgrade during the MP4 run remounts the Studio, and the export runs on to Download (`harness/15`) |
| Disable customization and reject unauthorized writes after a downgrade | PASS (client) / server 403 in the integrated run | `stopWrites` and `session.stop()` run on the role change; `route(VIEWER)` returns `writable:false`; the Whiteboard is `readOnly`. Harness: no `PUT` during the downgrade, only the 2 reload `GET`s |
| A temporary network failure is not confirmed revocation | PARTIAL: documented gap NB3-G1 | Canvas load and save network errors never set access as lost. The editor's own access re-check fails closed ("Unable to verify project access.") and so ends a running export. Developer decision, spec §5 |
| Completed downloads cannot be revoked | PASS | Only the in-page object URL is revoked; a file already saved to disk is unaffected |

## Findings and disposition

| ID | Finding | Disposition |
|---|---|---|
| R3-1 | The unit test mirrors the workspace layout in its own `Host` and never renders the real `CanvasWorkspace`. A future move of the dialog below the loader's early returns would not fail a Jest test. | Non-blocking. Runtime evidence on the real `CanvasWorkspace` (`harness/15` and the probe results in `acceptance.md`) covers the current revision. A `CanvasWorkspace`-level Jest test needs story-capable canvas-web mocks in `canvas-workspace.spec`; deferred. |
| R3-2 | After a reload the dialog keeps the old session's document. It can export the user's own unsaved edits, or a story another member has since removed. | Accepted as intended: the snapshot is the content the user was authorized to read when the dialog opened. Now stated in spec §5 ("Export snapshot"). |
| R3-3 | If the dialog closes while no Studio is mounted (the loading or error phase after a reload), focus falls to `body`. | Non-blocking, deferred. Same family as NB2. |
| R3-4 | The NB3-G1 wording was imprecise. The `error` state covers network failures, 5xx and 429, and the re-check also runs after `onAccessLost` and after a rename. | **FIXED** in spec §5. |
| R3-5 | `use-project-access.ts:13` (unchanged file): `refresh()` drops a 403-triggered re-check while a focus check is in flight. Revocation is then confirmed at the next focus. | Future item, outside C2b scope. Meanwhile writes are already stopped, and only already-loaded content keeps playing or exporting. |

## Checks

- **Reviewer:** next-app `creator-studio`, `canvas-workspace` and `editor-v2`: 74/74. `tsc`: exit 0. eslint on the 3 changed files: 0 errors.
- **Agent, on the same hash:**
  - next-app full suite: 503/503 (26 suites).
  - `tsc`: 0.
  - `next-app:build --skip-nx-cache`: PASS.
  - Gitleaks final snapshot: no leaks (exit 0).
  - Harness NB3 probes: PASS.
