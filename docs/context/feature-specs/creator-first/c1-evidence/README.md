# C1 evidence (checkpoint, not final acceptance)

Synthetic data only. No credentials, tokens, real accounts or provider output are stored here.

## `mp4-smoke/` — provider-free MP4 smoke test (accepted as early technical verification; C4 is not complete)

An in-memory story (`KAFKA`, 3 narrated steps) → `film()` → `speakAll()` with a **local fake voice** (a 440 Hz WAV
generated in the page, no network) → `soundtrack()` → `exportVideo()` → the MP4 parsed back with Mediabunny. It also
aborts a second export and expects `AbortError`.

Reproduce (from the repository root; no new dependencies, esbuild and mediabunny are already installed):

```bash
mkdir -p /tmp/c1-mp4 && cp docs/context/feature-specs/creator-first/c1-evidence/mp4-smoke/index.html /tmp/c1-mp4/
npx esbuild docs/context/feature-specs/creator-first/c1-evidence/mp4-smoke/smoke.ts --bundle --format=esm --outfile=/tmp/c1-mp4/smoke.js --tsconfig=tsconfig.base.json
sed -i '' 's|<script src="smoke.js">|<script type="module" src="smoke.js">|' /tmp/c1-mp4/index.html
python3 -m http.server 8765 --bind 127.0.0.1 --directory /tmp/c1-mp4
```

Open `http://127.0.0.1:8765/` in Chrome (WebCodecs) and read `window.SMOKE`. Pass when: `container` `MP4`, `ftyp`
`ftyp`, video `avc` 640x360, audio `aac` 2 ch 48 kHz, `parsedSeconds` within 0.1 s of `duration`, `voiceCalls` 3
(all to the fake), `abort` `AbortError`, and the network log shows only the page and the bundle.

Result 2026-12-09 (`result.jpg`): 3 clips, 7.35 s film, 7.38 s parsed, avc 640x360 + aac 2 ch 48 kHz, 64 477 bytes,
encode 2.0 s, abort `AbortError`; network: `index.html`, `smoke.js` only.

Not covered (C4 full export acceptance): real narration, longer stories, 9:16 and 16:9 targets, target resolution,
memory, preview/export consistency at scale.

## `harness/` and `harness-functional/` — component-level browser harness (functional evidence only)

The real `CanvasWorkspace`, `CanvasApi`, `BoardApi`, `Whiteboard`, `Chat` and tutor client, bundled with esbuild and served
by `server.mjs` (Node stdlib), which fakes the canvas, chat and tutor routes with canned replies and logs every request to
`requests.log`. No Clerk, no database, no AI provider. The page has no app-shell CSS, so its screenshots are **not** visual
evidence. Query parameters: `fixture=empty|keep|invalid|future`, `role=OWNER|VIEWER`, `authoring=1`.

```bash
mkdir -p /tmp/c1-harness && cp docs/context/feature-specs/creator-first/c1-evidence/harness/{server.mjs,index.html} /tmp/c1-harness/
npx esbuild docs/context/feature-specs/creator-first/c1-evidence/harness/harness.tsx --bundle --format=esm --outfile=/tmp/c1-harness/harness.js --jsx=automatic --tsconfig=tsconfig.base.json --loader:.svg=dataurl --loader:.woff2=dataurl '--define:process.env.NEXT_PUBLIC_TUTOR_API_URL="http://127.0.0.1:8766"' '--define:process.env.NODE_ENV="development"'
node /tmp/c1-harness/server.mjs   # then open http://127.0.0.1:8766/?fixture=empty
```

`requests-story.log`: a chat question → only `POST …/tutor/answer`; Create visual story → `POST …/tutor/lesson` with keys
`purpose,question,source` (or `purpose,question`) and one canvas `PUT`. `requests-r16.log`: invalid (503
`CANVAS_UNAVAILABLE`) and future-format (format 2) loads → `GET` only, before and after Retry; no `PUT`.

Integrated, authenticated evidence and the real-shell visual screenshots are in `integrated/` (added by the integrated
acceptance run).

## `integrated-unauth/` — real production build, no signed-in user (2026-12-09)

Production build of `next-app`, `tutor-service`, `diagram-service`, `express-api` (6 Nx tasks, exit 0). `next start` on
3000 with the preview flags on, then off; `tutor-service` from `dist` with no provider key (no AI call possible). Isolated
Compose project `archloom-c1acc` (own containers, volumes `archloom-c1acc-*`, ports 55440/56379/59092; override in
`compose.c1acc.override.yaml`, which also renames the volumes that `compose.yaml` pins by name) started healthy; the shared
`nx-learning-*` containers and volumes were not touched.

- `unauth-flag-on.txt`, `unauth-flag-off.txt`: `/`, `/editor`, `/editor/<id>`, `/ui-v2/editor` → 307 to `/sign-in` in
  both flag states; `/sign-in` 200. Every tutor route (`lesson`, `answer`, `reference`, `speech`), with no token and with
  a forged bearer token → 401 `UNAUTHORIZED`; `ai_usage` lines 0.

Not covered here (needs a signed-in user in the isolated Chrome DevTools MCP browser, which did not connect): the
authenticated F1–F13 run, role checks, R16 in the real shell and the real-shell screenshots.
