# LI-1 export comparison (Codex P2-3)

Same deterministic stories (`KAFKA`, `MOTION` and the first two `SAMPLES` from canvas-core), same fonts, same headless Chrome, rendered by
the real `drawFilm` (video frames, 1080×1920 and 1920×1080, four times each, captions and watermark on), `drawPage` (PNG/PDF pages at
scale 2, with and without watermark) and `paint` (the live board, light world and the classic dark desk).

- Baseline: `dev` `84afd0b` (pre-LI-1, latest dev), checked out in a temporary worktree.
- Candidate: this branch.
- `harness.ts` is bundled once per revision with esbuild, the aliases pointing at that revision's `canvas-core`, `design-tokens` and `canvas-web/src/lib/frame.ts`;
  `runner.mjs` loads it in headless Chrome over CDP and hashes the raw `getImageData` pixels and the `toBlob('image/png')` bytes.

Result: **48 of 48 outputs pixel-identical and PNG-byte-identical** (`summary-dev-84afd0b.json` vs `summary-li1.json`). A second run on the
baseline gave identical hashes, so the renderer is deterministic on this machine. Three candidate frames are kept here for reference.

Not covered: the PDF container (`canvas-core` `pdf()`) and MP4 muxing wrap these same frames; their files also carry encoder and
timestamp metadata, so their bytes are not compared. The frames they wrap are the ones above.
