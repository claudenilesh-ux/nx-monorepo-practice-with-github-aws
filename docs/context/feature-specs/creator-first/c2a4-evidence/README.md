# C2a.4 mixed-version acceptance harness

Evidence for the C2a.4 compatibility matrix (contract §10, §12). `acceptance-run.log` is the run recorded for the report.

- `acceptance-server.ts`: one diagram-service process with the real canvas routes, the real canvas store and the
  service's own strict `canvasWriteFormat(env)` on the isolated test database `archloom_diagrams_test` (test role only).
  **Harness-only:** project access comes from a role file, and Clerk JWTs are minted locally against a test RSA key, so the
  run proves the route-to-guard mapping, not the real access service or the Clerk test-account flow (those are covered by
  the authenticated browser acceptance in the C2a.4 report).
- `acceptance-client.ts`: drives the new client (`CanvasApi`, `CanvasStore`) and the **old client**, which is
  `apps/next-app/src/app/ui-v2/canvas-api.ts` at commit `cc9b988`. Recreate it next to the client before running:
  `git show cc9b988:apps/next-app/src/app/ui-v2/canvas-api.ts > old-canvas-api.ts`.
- Imports are relative to this folder; run from a scratch copy with the repository's `node_modules` resolvable, servers
  started once with `DIAGRAM_CANVAS_WRITE_FORMAT=1` and once with `=2` (isolated processes only).
- M15 ("stale upgraded draft") builds `CanvasStore` from an already-format-2 document: it proves the server conflict and
  Keep mine, not `draftFor` or the v2/v3 key handling (covered by `canvas-workspace.spec.tsx`).
