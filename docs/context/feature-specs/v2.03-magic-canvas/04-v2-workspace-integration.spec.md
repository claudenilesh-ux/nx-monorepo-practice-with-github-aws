# V2.03 Unit 04 — V2 workspace integration (web)

- Parent: `overview.md` (APPROVED 2026-12-07), unit 04 row; DD1 (V1 keeps React Flow, V2 is the Magic Canvas), DD3 (temporary board until unit 05), G1, G2, G3 (open, decided here as W1), G4 (open, decided here as W5), G5 (thin React panel, Lit parts).
- Depends on: unit 01 (`canvas-*`), unit 02 (tokens), unit 03 (`tutor-service`, `tutor-api`).
- Status: **APPROVED** (developer, 2026-12-07): W1–W6 as recommended.

## Objective

Make `/ui-v2/editor/[projectId]` a working Magic Canvas inside the existing V2 shell:

- the board (whiteboard, lessons, playback) replaces the React Flow canvas in the V2 route only;
- the tutor chat replaces the "AI Copilot · Coming soon" placeholder in the V2 panel;
- projects, sharing, roles, theme and account stay exactly as they are (Archloom owns them);
- `/editor` (V1) and Features 08–13 are untouched.

## Current state (read 2026-12-07)

- `app/ui-v2/editor/layout.tsx` renders `EditorRoute ui="v2"`, the **same** `editor/editor.tsx` component as V1, wrapped in `WorkspaceShell` (rail, title, actions, account). The preview gate (`ARCHLOOM_UI_V2_PREVIEW=enabled`, Clerk `auth.protect()`) is unchanged.
- In the V2 route the stage shows `ProjectCanvas` (React Flow) and, when `NEXT_PUBLIC_DIAGRAM_PERSISTENCE` is on, Save, History and version preview.
- The V2 panel is the placeholder `aside#ai-copilot` ("AI Copilot · Coming soon"). Mobile switches Canvas/Panel through `WorkspaceShell`'s view buttons.
- `canvas-web`'s `Tutor` renders board **and** chat side by side in one container with its own `<style>`. It cannot be split across the shell's stage and panel today.

## What changes

### `libs/canvas-web` (small, no new dependency)

| Change | Why |
|---|---|
| `useTutor(options)` hook: builds one `Session` (store, `fetch`, speech, exporter) and the font map; `Tutor` becomes `useTutor` + `<Whiteboard>` + `<Chat>` (behaviour unchanged) | The host puts the board in the stage and the chat in the panel, sharing one session |
| `TutorStyles` component: the existing stylesheet, mounted once by the host | Today it lives inside `Tutor` |
| `Whiteboard` `readOnly` prop: no tools, no drawing, no text edit; pan, zoom and lesson playback stay | Viewer (W4) |
| `Chat` `exports={false}` prop: the "export as MP4/PNG/PDF" commands answer "Export is not available yet" and offer no download | G4 (W5) |
| `Chat` `disabled` prop with a message: composer hidden, history shown | Tutor not running, or no write access |

### `apps/next-app`

- **New `app/ui-v2/tutor-workspace.tsx`** (client): takes `projectId`, `userId`, `accessRole`, `getToken`. It builds `tutorClient({ baseUrl: NEXT_PUBLIC_TUTOR_API_URL, projectId, getToken })` from `libs/tutor-api`, calls `useTutor` with `storeKey = archloom.v2.board:<userId>:<projectId>` (W3), and returns `{ board, chat }`.
- **`editor/editor.tsx`, V2 branch only:**
  - When `ui === 'v2'` and a project is open with `access` loaded or loading, render `board` where `ProjectCanvas` is today and `chat` inside `aside#ai-copilot` in place of the placeholder (same id, focus, Escape and mobile Canvas/Panel behaviour).
  - Save, History, version preview and the discard dialog are not shown in the V2 route (W2). V1 keeps all of them.
  - Share, project dialogs, sidebar, access states, sign-out and theme are unchanged.
- **Notices:**
  - Owner/Editor: "This board is kept in this browser only — not saved to your account or shared." (Feature 08 notice pattern).
  - Viewer: "View only. Boards are not shared yet."
- **Tutor not running** (`NEXT_PUBLIC_TUTOR_API_URL` empty, launcher without `--tutor`): the chat shows "The AI tutor is not running. Start the stack with --tutor." The board still works.
- **Tutor-service errors** map to chat messages: 401 means the session expired (existing `rejectSession` flow); 403/404 means access was lost (existing `access.revalidate()`); 429 shows the wait time; 413 says "too large"; 503 means try again.
- **Fonts:** `Instrument Serif` (unit 02) is loaded in the V2 layout with the existing font setup, so lesson serif styles render.
- **Lit parts (G5):** panel header, close and buttons reuse `uic-icon-button` / `uic-button`. The board and chat stay React (`canvas-web`).

### Not changed

- Project Service, Diagram Service and tutor-service contracts.
- `ProjectsApi`, `ShareDialog`, `useProjectAccess`, `use-diagram`.
- `/editor` V1 and its specs.
- Unit 03 routes.

No new npm dependency.

## Roles (G1 enforced by tutor-service; the UI only mirrors it)

| Role | Board | Tutor chat | Share |
|---|---|---|---|
| Owner | draw, lessons, playback | yes | yes (existing) |
| Editor | draw, lessons, playback | yes | no |
| Viewer | read-only (pan, zoom, replay its own earlier local lessons) | disabled: "Viewers can't ask the tutor." | no |
| Outsider | existing "You don't have access" card | — | — |

Role changes while open (existing focus/visibility revalidation) update the board's `readOnly` and the chat state without reload. A Viewer's request never reaches the AI: the UI blocks it, and tutor-service answers 403 anyway.

## Decisions (please approve or change)

| ID | Question | Recommendation |
|---|---|---|
| W1 (G3) | Which mocks govern the screens? The UI-06/07/12/18 contracts are DRAFT (Visual DoD), with their 2026-12-04 readiness corrections approved. | Shell: approved Spec 01 (UI-04/05/13/14/15), unchanged. Layout targets: **UI-12** welcome / streaming / completed / follow-up / cancelled (panel), **UI-18** playback / paused / reduced-motion (board playback), **UI-06** write-toolbar (+ dark) for the drawing tools. Pixel sign-off happens in unit 06, not here. UI-07 (registry gallery) and the banana sequence are out of this unit. |
| W2 | Save/History in the V2 route | **Hide in V2** until unit 05 (board persistence). They save React Flow diagrams, which V2 no longer shows. V1 keeps them. |
| W3 | Where the temporary board lives (DD3) | **localStorage, keyed by Clerk user + project**, so a refresh keeps it; the notice says "this browser only". Cleared for that user on sign-out from the workspace. (Alternative: memory only, lost on refresh, like Feature 08.) |
| W4 | Viewer | Read-only board, tutor disabled, notice as above. |
| W5 (G4) | Export | **Off.** Engine stays in `canvas-web`; commands answer "not available yet" until UI-17 is approved. |
| W6 | Tutor settings (voice read-aloud, Creative lessons, "what it learned") had lived in the dropped magic-canvas sidebar | **Defaults only** in this unit: voice off, Creative off, memory kept per board. A settings surface needs a mock; propose with UI-15 in a later unit. |

## Out of scope

- Board persistence and sharing a board's content (unit 05).
- Mobile (milestone B).
- Export UI (UI-17).
- Settings UI (W6).
- Changes to V1 `/editor`.
- Deployment and paid AI.

## Acceptance

Recorded 2026-12-07 on `feature/magic-canvas-integration` (uncommitted).

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U04-D1 | V2 project route renders the board and the tutor panel; React Flow absent there; V1 unchanged | `next-app` Jest | `editor-v2.spec.tsx` (rewritten for the approved behaviour, 14 tests): board shown, React Flow never mounted, no diagram requests in V2, V1 still shows React Flow and requests its diagram; `editor.spec.tsx` (V1) unchanged and passing | PASS |
| U04-D2 | Tutor requests go to `${NEXT_PUBLIC_TUTOR_API_URL}/api/v1/projects/<id>/tutor/<op>` with the Clerk token | Jest | URL, `Authorization: Bearer <token>` and body asserted; `tutor-api` spec: no request when signed out | PASS (Jest); browser network log BLOCKED |
| U04-D3 | Roles | Jest | Owner/Editor: writable board, chat enabled; Viewer: read-only board, "Viewers can't ask the tutor."; Share for Owner only; access dropping to Viewer on focus re-check turns the board read-only and stops playback without reload; Outsider card unchanged | PASS (Jest); browser identities BLOCKED |
| U04-D4 | Temporary board per user + project; notice | Jest | store key `archloom.v2.board:<user>:<project>`; other users' boards (and `.memory`) removed on mount, own kept; all boards removed on sign-out, unrelated keys kept; writer/viewer notices shown | PASS |
| U04-D5 | Tutor off and service errors | Jest | Empty `NEXT_PUBLIC_TUTOR_API_URL` → "The AI tutor is not running…", board still writable. `tutor-api` rewords auth-chain refusals (401/403/404/413/429 with `Retry-After`/503) into the canvas's `{ error }` shape; AI errors pass through; 403 re-checks project access, 401 runs the existing sign-out flow | PASS |
| U04-D6 | Save/History absent in V2, present in V1 with persistence on | Jest | Asserted in both routes | PASS |
| U04-D7 | Export answers "not available yet" | `canvas-core` check-export (updated: no exporter → no AI call, that reply); `tutor-parts.spec.tsx` (real Chat): reply shown, no export hint | PASS |
| U04-D8 | Browser lesson as Editor, light/dark, 1440×900 and 390×844, keyboard | Built-in browser | 2026-12-08 on the live stack (CDP-driven Chrome, real Clerk sessions): 1440×900, 1000×800 and 390×844 (mobile emulation) for Owner, Editor and Viewer; no horizontal overflow; dark theme renders board panel, tools and chat on dark surfaces. Found and fixed 2 defects: the tool strip sat under the title card (5 tools unclickable at 1440, all at 390) and the board notice lost a specificity fight and overlapped it (`workspace.css`); Viewers were offered Edit/Retry, which sent doomed tutor requests (403) (`Chat.tsx`, regression assertion in `tutor-parts.spec.tsx`). Re-verified by hit-testing every tool button at three widths. Keyboard-only pass 2026-12-08 (Owner, 1440×900, CDP key events): Tab reaches every control with a visible focus ring (only Next.js's dev-only tools button has none); accessibility tree: 12 buttons, 0 unnamed; Enter on AI opens the panel, message box 2 Tabs away, Escape closes it and returns focus to AI; `2` selects Rectangle, `1` Select. Lesson played in the browser: real Gemini lesson as Editor (see U03-D7) | PASS |
| U04-D9 | `useTutor` split keeps behaviour; `readOnly` blocks edits | `tutor-parts.spec.tsx` (real Whiteboard, real Session, jsdom) | Writable: tools, Undo, double-click creates text (1 edit). Read-only: no tools, no Undo, 0 edits, zoom remains. `Tutor` now composed from `useTutor`; canvas-core 7/7, canvas-web 1/1 | PASS |
| U04-D10 | Lint, typecheck, test, build | `nx run-many -t lint,typecheck,test` on next-app, canvas-core, canvas-react, canvas-web, tutor-api, design-tokens; `nx build next-app` | 0 lint errors (warnings only); typecheck pass; next-app 18 suites 342 tests; tutor-api 5; design-tokens 8. Build compiles and lists `/ui-v2/editor/[projectId]` (run with a placeholder Clerk **test** key, so the prerender step could run; build-written `next-env.d.ts` and `tsconfig.tsbuildinfo` restored) | PASS |

### Also changed for this unit

- `libs/canvas-core`: an export request without an exporter is answered "Export is not available yet." with no AI call (W5). Two lines rewritten to the same behaviour so they type-check under `next-app`'s settings (`compose.ts` spread, `elements.ts` regex `s` flag → `[\s\S]`).
- `libs/design-tokens/src/v2.scss`: `@font-face` for Instrument Serif (unit 02 fonts), lesson content only; parity 8/8.
- `apps/next-app/.env.example`: `NEXT_PUBLIC_TUTOR_API_URL`.

### To unblock D8

Unit 03's steps (tutor `.env.local`, public key in express-api), plus `apps/next-app/.env.local` with the Clerk dev keys and `ARCHLOOM_UI_V2_PREVIEW=enabled`, Docker running, then `npm run dev:archloom -- --local --tutor` and sign in as an Owner, Editor and Viewer of one project.
