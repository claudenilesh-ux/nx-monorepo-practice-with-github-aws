# C1 — Creator-first surface: AI Chat and Studio entry (C1a + C1b, one unit)

- Status: **DRAFT, for developer approval.** Implementation is not authorised until this spec and its visual delta are approved.
- Parent: `c0-alignment-assessment.md` (accepted 2026-12-09; D-1, D-5, D-6, D-7, D-8, D-9).
- Base: `feature/magic-canvas-integration` @ `d938b3a`. Paths are repository-relative.
- Size: M. Roughly 400–600 changed lines plus tests. No new dependency, no schema change, no migration, no provider call (acceptance uses Rehearse mode).
- Workflow: STANDARD for C1a (UI copy and visibility); STRICT for C1b (privacy boundary S2/S3, AI request contract).

## 1. Objective
- **Chat:** answers only. A question never draws on, or writes to, the shared canvas.
- **Story:** created only by an explicit **Create visual story** action. The action sends exactly the content the user selected and nothing private besides.
- **Studio:** the workspace opens as the creator Studio. It has creator wording and no general architecture or free-form drawing tools. Selection and styling of generated 2D objects stays.

## 2. Verified facts this spec relies on

| Fact | Where |
|---|---|
| Every text question fires `/lesson` and `/answer` in parallel. The lesson stages on the board and lands in the shared `CanvasDocument` | `libs/canvas-core/src/lib/session.ts:360,365,372-378`; `canvas-session.ts:190-221` |
| The lesson request carries `history` (the last 3 private user messages), `prefs`, `notes` and `design` (tutor memory, browser-local) and `board` (current items) | `session.ts:353,360`; `memory.ts:7-8,50` |
| Held lessons and the `DRAW_IT` regex reveal a lesson from chat | `session.ts:59,80,238-247,344-347` |
| The answer request carries `question`, `history`, `prefs`, optional `source`; output is typed `Part`s (`flow`, `sim`, `bars`, `table`, `quiz`, …) rendered by fixed components | `session.ts:365`; `answer.ts:6-17,35`; `libs/canvas-web/src/lib/Parts.tsx` |
| Creative mode = a 4–10 scene storyboard; the Creative switch lives in the chat composer | `apps/tutor-service/src/ai/lesson.ts:76`; `libs/canvas-web/src/lib/Chat.tsx` |
| AI routes need WRITE (Owner/Editor); access is checked live per call; chat storage `/board/chat` is private per member and needs READ | `apps/tutor-service/src/routes.ts:33-46`; `libs/service-auth/src/guards.ts:44`; `apps/diagram-service/src/board-routes.ts:22,44` |
| Provider calls have no deadline; nothing records usage; providers come from `llm(need)` | `apps/tutor-service/src/ai/key.ts:7-23`; `ai/lesson.ts:208-221`; `ai/studio.ts:59,72` |
| Rehearse mode plays canned replies without a provider | `apps/tutor-service/src/ai/rehearsal.ts:14,51`; `canvas-workspace.tsx` (~:286) |
| `/` redirects signed-in users to V1 `/editor` | `apps/next-app/src/app/page.tsx:6` |
| V2 is gated by `ARCHLOOM_UI_V2_PREVIEW=enabled`, the canvas by `ARCHLOOM_CANVAS_DOCUMENT=1` | `apps/next-app/src/app/ui-v2/preview-gate.ts` |
| Authoring tools: Components button and Connect panel; `UNIFIED = {components, unified:true}`; `TOOLS`/`DESIGN_TOOLS`/`UNIFIED_TOOLS`; `Properties` panel; `restyle` | `ui-v2/canvas-tools.tsx`; `canvas-workspace.tsx:251`; `libs/canvas-web/src/lib/Tools.tsx`; `Whiteboard.tsx:322` |

## 3. C1a — Studio entry, wording, tool visibility

### 3.1 Entry route (D-9, subject to route verification)
- With `ARCHLOOM_UI_V2_PREVIEW=enabled`, `/` sends a signed-in user to `/ui-v2/editor`. Flag off: unchanged (`/editor`).
- `/editor` stays reachable (read only for CANVAS projects, as today) for recovery.
- Must re-verify:
  - R17 (valid landing without a project ID);
  - R18 (flag off restores today's behaviour with no data change);
  - Clerk protection on every path (`apps/next-app/src/proxy.ts`).

### 3.2 Creator wording (copy only; internal names, packages and CSS classes unchanged)

| Where | Today | C1 |
|---|---|---|
| `apps/next-app/src/app/editor/editor.tsx:688` panel title | AI tutor / "Ask, and it draws on the board" | AI Chat / "Ask anything. Create a visual story when you are ready." |
| `ui-v2/canvas-workspace.tsx:44` | "The tutor cannot draw on a view-only canvas." | "View only: you can watch and play stories." |
| `ui-v2/tutor-workspace.tsx:35-41,176` (legacy LEGACY/FROZEN view) | tutor/lesson wording | the same sentences with Chat/story |
| `ui-v2/canvas-history.tsx:24` | "Lessons, drawings and notes…" | "Stories, scenes and notes…" |
| `libs/canvas-web/src/lib/Whiteboard.tsx:382` | "Tutor is drawing…" | "Creating your story…" |
| `libs/canvas-web/src/lib/Chat.tsx:50,80,93,143` | "Play lesson", "Explain photosynthesis for kids", "…your own lesson" | "Play story", a neutral example ("How does a CDN cache work?"), "…your own story" |
| `libs/canvas-web/src/lib/exporter.ts:11` | default file name "lesson" | the story title, else "archloom-story" |
| `editor.tsx` (~800-812) empty state | "Your architecture workspace" | "Your stories" / "Create project" |

The exact final strings are reviewed with the visual delta (§6).

### 3.3 Tool visibility (D-8 with clarification)
- **Hidden in the primary Studio:**
  - architecture authoring: the Components button, the "Connect nodes" panel and the component library;
  - node/connect tools;
  - free-form creation tools: pen, shapes, arrow/line, text-create, eraser, table, note.
- **Kept:**
  - select, pan/zoom, undo/redo;
  - the `Properties` panel on a selection: font family and size, text colour, stroke colour/width/style, fill, opacity, layer order;
  - editing the text of a generated text element;
  - move/resize/delete of a selected object. These exist today and are undoable. Q4 asks whether to hide them.
- **Flag:** one server-only flag, `ARCHLOOM_AUTHORING_TOOLS=enabled` (exact value, read beside the others in `preview-gate.ts`), restores today's tool set for internal use. Absent → creator set.
- Nodes, arrows and component icons in generated stories still render and stay selectable and stylable (D3: internal semantic objects).
- No change to the document, validator, `graphErrors` or the server.

## 4. C1b — Chat and story split, privacy boundary, provider deadlines

### 4.1 Chat (D-6, S3)
- `Session.ask` sends **only** `/answer` for text questions. It no longer calls `/lesson`, stages a draft, holds a lesson or lands anything in the document.
- Removed from the chat path:
  - `DRAW_IT` reveal;
  - the `held` flow;
  - the per-message "Play lesson" / "Draw it on the board" buttons;
  - the composer's Creative switch (style moves to the create dialog).
- Picture-only and document-only questions: until the answer route supports images, the composer explains "Pictures can start a visual story" and offers the create dialog with the picture attached (Q2).
- Export phrases in chat (`parseExport`) keep working as today: export reads the document and writes nothing. The Studio export button arrives in C2b.
- Chat persistence is unchanged: `/board/chat`, private, per member (D-5).

### 4.2 Create visual story (S2)

**Where it starts:**
- **Create visual story** on any answer message;
- **New story** in the Studio header (no chat source).

Both open one dialog.

**What the dialog shows and lets the user change:**
- **Brief:** editable, prefilled with that message's question.
- **Source:**
  - read-only preview of *exactly* the text that will be sent: the answer's own parts flattened to plain text, ≤ 4000 chars;
  - a checkbox per selected message; default = that one answer only.
- **Style:**
  - Paper = whiteboard;
  - Motion graphics = creative;
  - the other existing styles under "More".
- **Aspect:** 9:16, 16:9 or 1:1, mapped to `PageShape`.
- **Length:** short (4 scenes) or standard (6). This is passed as a hint in the brief, not enforced (enforcement waits for C2a durations).
- **Optional picture.**

**The lesson request built from the dialog contains only:**
- `question` (the brief);
- `source` (the previewed text);
- `creative`, `boardStyle`, `shape`;
- the optional `image`;
- `rehearse` when ticked.

**It never contains:**
- `history`;
- `prefs`, `notes` or `design` (tutor memory);
- other chat messages;
- the current board (`board`, `keep`): a new story never edits another.

**How it lands:**
- The result lands through the existing `CanvasSession.land` as one history entry and one autosave `PUT` (revision + 1, idempotency key, `expectedRevision`), as today.
- The epoch/stamp guard, stop/cancel and the role-downgrade stop apply unchanged. A cancelled or failed generation leaves the document unchanged.

**Editing an existing story** through chat (`keep`) is removed; story edits return in C3 as typed operations (Q3).

**Defence in depth, server side:**
- The tutor-service lesson handler accepts a `purpose: "story"` request.
- For that purpose it **refuses** (400 `PRIVATE_FIELD`) a body that contains `history`, `prefs`, `notes` or `design`.
- The client always sends `purpose: "story"`; without it the request is refused once C1b ships.

### 4.3 Provider deadlines and usage (B8; covers generation and media)
Implemented in tutor-service with the **existing** `llm(need)` provider resolution (`key.ts`). No provider switch, no new provider, no paid fallback.

**Deadlines:**
- Each provider call (`lesson`, `answer`, `icons`, `reference`, `speech`, `transcribe`) runs under one per-route deadline (config, server-side) and the existing client abort.
- On expiry the call is aborted and the client gets `PROVIDER_TIMEOUT`.
- Nothing is landed. The existing retry/backoff stays within the deadline.

**Usage record:**
- One structured log line per provider call: route, model ID, provider, attempt, input/output tokens when the provider reports them, latency, outcome (ok / timeout / refused / quota / error), project ID and actor ID **hashed**.
- No prompt or answer text, no keys.
- Local log only (stdout JSON). No new table or service.
- The existing studio 429 wait (`studio.ts:59,72`) is capped by the deadline.

Initial deadline values are proposed in Q5. C3 adds `/edit` under the same rules; C4 covers export TTS through `speech`.

### 4.4 Unchanged invariants
- **Authorization:** WRITE for all AI routes (D-7); Viewer controls hidden; forced calls 403.
- **Persistence:** optimistic concurrency, idempotency receipts, fail-closed document recovery (`FORMAT_TOO_NEW`, invalid stored → read only, R16), authority triggers.
- **No document or format change.**

## 5. Out of scope
- Studio scene strip, seekable preview and export button (C2b).
- Typed edits and the AI edit panel (C3).
- Format 2 (C2a).
- Registered new chat panels (C5).
- Standalone chat outside projects.
- Viewer chat.
- Any rename of packages or CSS classes.

## 6. Visual contract
- **UI ID / revision:** UI-04 V02 (workspace) and UI-12 V02 (AI panel), `docs/context/ui-design-v2/ui-index-v02.md`. C1 changes copy and tool visibility only, so it is proposed as delta **UI-04 V02-C1 / UI-12 V02-C1**.
- **Mocks:** before/after PNGs of the changed states, rendered from the running app at 1440×900, 768×1024 and 390×844, light and dark, are captured for approval *before* implementation closes. No new layout.
- **Create-story dialog:** reuses the existing V2 dialog pattern (UI-14 project dialogs) and `uic-*` components. Its PNG is part of the delta approval.
- **Approval:** DRAFT. Rule 1 of `visual-workflow-rules.md` requires approval of the delta before UI closure.
- **Reuse:** existing UIC/SIC, design tokens, `WorkspaceShell`. No new shared variant.
- **Creator Studio layout** (PDF p. 7, Figure 1): **not** part of C1. It needs a new approved mock (proposed UI-15 V01) before C2b.

## 7. Definition of Done

Functional DoD:

| ID | Requirement | Method | Evidence |
|---|---|---|---|
| F1 | A chat question sends only `POST …/tutor/answer`; no `/lesson`, no `PUT /canvas` | Jest on `Session.ask` + browser network log | request list |
| F2 | Answer parts render (flow, sim, bars, table) | Jest `tutor-parts` + browser | screenshot |
| F3 | Create visual story sends only the allowed fields; the body has no `history`/`prefs`/`notes`/`design`/`board`; the source equals the previewed text | Jest on the built body + browser request body (Rehearse) | captured request |
| F4 | Server refuses `purpose:"story"` with a private field (400 `PRIVATE_FIELD`) and a missing purpose | tutor-service route tests | test output |
| F5 | The story lands as one undo entry and one PUT (revision + 1); reload shows it with no tutor call | Jest + browser network | revision, requests |
| F6 | Cancel or failure during generation leaves the document and revision unchanged | Jest + browser | before/after revision |
| F7 | Viewer: no chat-ask or create controls; forced POST 403; role downgrade mid-generation stops it with no PUT | Jest + browser (Clerk test accounts Owner/Viewer per the automated browser authentication procedure) | identity, role, result |
| F8 | `/` → `/ui-v2/editor` with the flag on; `/editor` without the flag; R17 and R18 re-verified | browser | URLs, screenshots |
| F9 | Authoring and creation tools are absent; selection and Properties edit font, text colour, stroke, fill, width and opacity of a generated object; undo restores it; autosave PUT | browser + Jest | screenshots, PUT |
| F10 | `ARCHLOOM_AUTHORING_TOOLS=enabled` restores today's tools | browser | screenshot |
| F11 | No "tutor"/"lesson" wording in the primary UI states of §3.2 | grep of the changed strings + browser | list |
| F12 | Provider deadline: a stalled fake provider yields `PROVIDER_TIMEOUT` within the bound; nothing lands; one usage line per attempt, with no text or keys | tutor-service tests with a stalled `fetch` | test output, log sample |
| F13 | Existing gates: next-app, canvas-web, canvas-core, tutor-service typecheck/lint/test/build; gitleaks | CI-equivalent local run | counts |

Visual DoD: delta PNG comparison at 1440/768/390, light and dark; computed layout of the panel and dialog; keyboard focus order in the dialog; no overflow; developer sign-off.

## 8. Questions for approval

| # | Question | Recommendation |
|---|---|---|
| Q1 | Approve C1a + C1b as one unit (STRICT for the C1b parts) | Approve |
| Q2 | Pictures and documents in chat route to the create dialog until `/answer` supports images | Approve |
| Q3 | Remove story editing through chat (`keep`) until C3 typed edits | Approve. It regenerates whole lessons and conflicts with D7 |
| Q4 | Keep move/resize/delete of selected generated objects in C1 (existing, undoable) | Keep; revisit with C3 composition rules |
| Q5 | Initial provider deadlines: answer 30 s, lesson 90 s, icons 60 s, reference 20 s, speech 15 s per clip, transcribe 30 s | Approve as starting values; measure p95 in C3 |
| Q6 | Server-side `purpose:"story"` refusal of private fields (defence in depth) | Approve |
| Q7 | Visual delta PNGs captured from the running app as the approval artefact (no hand-made mock) | Approve |
