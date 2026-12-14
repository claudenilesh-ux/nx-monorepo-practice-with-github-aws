# C2a.4 authenticated browser acceptance (2026-12-14)

**Stack (isolated, no development database, no normal-dev activation):** express-api :3101 on the isolated Compose
`archloom-c1acc` Postgres (`archloom_test`, Redis disabled); diagram-service :3103 on `archloom_diagrams_test`
(127.0.0.1:5432, test role, C2a.2 migration already applied), restarted between `DIAGRAM_CANVAS_WRITE_FORMAT=1` and `=2`;
tutor :3004 (no AI key, Rehearse only, no provider call); `next dev` :3000 with `ARCHLOOM_UI_V2_PREVIEW=enabled`,
`ARCHLOOM_CANVAS_DOCUMENT=1`. Browser: `archloom-browser` MCP (`--isolated`), one isolated context per identity, Clerk
development test accounts signed in with the `424242` code. Code under test: the C2a.4 working tree including correction
round 1 (B1, B2, N1, N2).

**Fixture:** Owner created `C2a4 synthetic porvzj` (`22b06dcd…`) through `POST /api/projects` (201). Editor and Viewer were
granted by two `ProjectCollaborator` rows inserted as `archloom_project_test` (the C2b accepted limitation: the grant API
needs Redis, which the isolated profile does not wire). Cleanup: Owner `DELETE /api/projects/:id` → 204, then 404; the
project's diagram rows (9 canvas save operations, 1 canvas document, 1 write authority, 3 board operations, 2 boards)
deleted by `archloom_diagrams_cleanup_test`; 0 left. Test identities kept.

**Evidence method:** an init script wrapped `fetch` and logged only method, path, status and the canvas envelope's
`schemaVersion` / `document.format` (no tokens, cookies or bodies). DB evidence: read-only queries as the API test role.

| # | W | Identity (role) | Step | Network | DB | Result |
|---|---|---|---|---|---|---|
| B1 | 1 | Owner (OWNER) | New story (Rehearse) | `PUT /canvas` sv 1, fmt 1 → 200 | rev 1, schemaVersion 1, format 1 | PASS |
| B2 | 1 | Owner | reload | `GET /canvas` → sv 1 / fmt 1; 0 PUT | unchanged | PASS |
| B3 | 1 | Owner | seek ×6 (0:06), preview frame drawn | 0 PUT | — | PASS |
| B4 | 1 | Owner | select text (Scene 01), restyle red; Undo | 2 × `PUT` sv 1 → 200 | rev 3 md5 = rev 1 md5 | PASS |
| B5 | 2 | Owner | reload after switching to W=2 | `GET` → sv 2 / fmt 2 (upgraded on read); 0 PUT | row still rev 3, format 1 (no silent write) | PASS |
| B6 | 2 | Owner | **first format-2 save** (restyle green) | `PUT` sv 2, fmt 2 → 200 | rev 4, schemaVersion 2, format 2, 1 element with `edited` | PASS |
| B7 | 2 | Owner | Undo, Redo | 2 × `PUT` sv 2 → 200 (undo never downgrades) | rev 6 md5 = rev 4 md5 | PASS |
| B8 | 2 | Owner | New story at format 2 | `PUT` sv 2 → 200 | rev 7: new frame `mxmgvuaq:63`, furniture owner `scene:mxmgvuaq:63` | PASS |
| B9 | 2 | Owner | reload; thumbnail, Play 2.5 s (0:02), seek (0:06), story switch ×2 | 2 GET sv 2; 0 writes | — | PASS |
| B10 | 2 | Viewer (VIEWER, API 200) | Studio: "View only", no New story, no Canvas toggle; export PNG / PDF / MP4 | 0 writes, 2 GET | rev 7, 7 operations unchanged | PASS |
| B11 | 1 (rollback) | Owner (open page) | window focus after rollback | `GET` sv 2, authority MAINTENANCE → reopen; 0 PUT | rev 7 md5 `2828d897…` unchanged | PASS |
| B12 | 1 | Owner | UI: view only, no Canvas toggle, line "This canvas is under maintenance. It is view only for now." | — | — | PASS |
| B13 | 1 | Owner | forced `PUT` sv 2 / sv 1 with the format-2 body (real Clerk token) | 409 `CANVAS_READ_ONLY` / 422 `CANVAS_INVALID` | unchanged | PASS |
| B14 | 2 (re-enabled) | Owner (open page) | focus → reopen writable; restyle | `GET` sv 2; `PUT` sv 2 → 200 | rev 8 | PASS |
| B15 | 2 | Editor (EDITOR) | Studio: Canvas toggle, no Share; restyle | `PUT` sv 2 → 200 | — | PASS |
| B16 | 2 | Editor vs Owner | C1 private chat | Editor `GET /board/chat` 0 messages, no Owner brief; Owner 4 messages | — | PASS |

**Exports (Viewer, format-2 document, B10):** PNG 3800 × 2210, 1 page, 3.9 MB (`image/png`); PDF 1 page, 0.5 MB
(`application/pdf`, 1.0 s); MP4 1920 × 1080, 30 fps, 0:21, 3.0 MB (`video/mp4`, 8.8 s), "As drawn", subtitles, watermark,
no voice.

**Renderer equivalence:** `renderer-equivalence.json`: filmOf(format 1) vs filmOf(upgraded format 2) pixel-identical at 60
sampled times, captions on and off; on the format-2 snapshot the export's source frames are byte-identical to the preview
renderer drawn on an OffscreenCanvas (and in export order) at 12.5 s and 24 s, 47 bytes ±1 level at 3 s; the on-screen HTML
canvas differs from the source at 24 s by GPU dithering only (max 32 levels, 50.3 dB); MP4 42.6–44.3 dB. Same class as
C2b S2.

**Not covered in the browser (unit/harness evidence instead):** draft offer/upgrade/conflict paths (v2 → v3, stale
upgraded draft, ambiguous legacy draft), A-17.1 ambiguous rows, unsupported/malformed formats, concurrency and
idempotency (`canvas-workspace.spec.tsx`, `canvas-api.spec.ts`, mixed-version harness `acceptance-run.log`). The single
Rehearse story has one scene, so multi-scene selection in the browser was not exercised (scene keys by `Frame.id`:
`creator-studio.spec.tsx`). Screenshots were inspected during the run and not saved (no Visual DoD change: C2a.4 adds no
UI beyond the duration label and existing notices).

**Observations (pre-existing, not C2a.4):** (1) the workspace-header New story stays visible to an Owner while the
canvas is MAINTENANCE (role-gated since C1; the Studio's own New story is hidden); (2) after an export finishes,
switching format in the dialog keeps the finished file's Download until the dialog is closed and reopened (C2b dialog).
