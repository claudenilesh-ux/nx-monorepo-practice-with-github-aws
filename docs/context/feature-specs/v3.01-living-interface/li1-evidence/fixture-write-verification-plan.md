# LI-1 — Plan for the UI-19 states that need fixture writes

**Status: PLAN ONLY.** No fixture write is authorized. Nothing below has been run. Each item needs the developer's approval before it starts. Items can be approved one at a time.

It covers the BLOCKED rows of `state-matrix.md`: W1–W7 need writes, and W8 needs a different stack mode with no write.

## Common rules for every item

- **Isolation.**
  - Use a new synthetic project owned by the Owner test identity, named `LI-1 W synthetic <suffix>` and created in the UI (one project write). Copy no data from real projects.
  - The existing `LI-1 synthetic 51wo4d` fixture stays the read-only baseline for the MATCHED rows.
  - Use only Clerk development test identities: Owner, plus Viewer for W7. Each identity gets its own isolated browser context. Email stays in mock mode.
  - Rehearse stays on, with `TUTOR_PROVIDER_CALLS=off` and `AI_PROVIDER_CALL_LIMIT=0`, so there are no provider calls.
  - Before any write, confirm the database identity against the local isolated database the stack uses.
- **Before and after.**
  - Each state is captured twice: classic on the `dev` `84afd0b` stack and Clear Glass on the branch stack.
  - The state is recreated on each stack, so every write below happens twice.
  - Capture at 1440×900, 768×1024 and 390×844 in the themes the matrix row names.
- **Evidence.**
  - Record each write in `fixture-writes.result.txt`: request, status and revision before and after. Never record tokens, cookies or session values.
- **Cleanup.**
  - Undo or Cancel inside the project as each item says.
  - At the end, delete only the `LI-1 W synthetic` project in the UI, then confirm it is gone with a GET that returns 404.
- **No code change.** If a state cannot be reached without changing product code or approved requirements, stop and report it.

## Items

| ID | Rows | Mutation | Isolation | Steps | Expected result | Cleanup |
|---|---|---|---|---|---|---|
| W1 | 19.1–19.6, 19.16 (losses, both themes, three viewports; phone details expanded) | One manual canvas edit by the Owner: change the heading's fill in Canvas view (one saved revision) | `LI-1 W` project, Owner context | Make and save the manual edit. Then preview "make the heading red" with Scene 01 scope. Do not Apply. On the phone, open the loss details | Banner shows "This replaces 1 of your own changes", the Yours → New row and the unticked confirmation. Apply stays disabled until ticked. Details are collapsed by default on the phone and open on tap | Cancel the preview (no write). Undo the manual edit (one write), or leave it for the final project delete |
| W2 | 19.10 (settling) | One manual canvas edit that is still unsaved when Preview edit is pressed | same | Edit a property, then press Preview edit at once, under 20× CPU throttling | "Saving your last change first…" with Preview edit disabled, then planning | Stop or Cancel. Undo the edit (one write) |
| W3 | 19.17, 19.18 (applying), 19.19, 19.20 (applied · saved, fresh capture after the amendments) | Apply one previewed edit (one write) | same | Preview "make the heading red", then Apply. Capture APPLYING under throttling, then APPLIED · SAVED. Compute the contrast of the dark AI action and tag on the saved state | APPLYING badge and "Applying and saving…", then APPLIED · SAVED, "Applied and saved as one change" and Undo. Dark AI action is `#0f0f10` on `#a88bfa`, 7.06:1 | Undo (one write). Confirm UNDONE and that the canvas revision content matches the state before Apply |
| W4 | 19.21 (stale + Revalidate) | A second Owner tab saves one canvas change while tab A holds a preview | same project, two Owner tabs in one context | Tab A previews and does not Apply. Tab B changes an unrelated property and saves. Tab A waits for sync | Tab A keeps the preview, hides Apply, shows Revalidate and "The canvas changed since this preview…" | Cancel in tab A. Undo in tab B (one write) |
| W5 | 19.22 (`VALUES_CHANGED`) | Tab B changes the value tab A's preview is based on | same | Tab A previews a size or colour edit on the heading. Tab B changes the heading's size and saves. Tab A presses Revalidate | Apply, Revalidate and Before/After are hidden. Tab A shows "The values this edit was based on changed…" with Ask again and Cancel | Cancel in tab A. Undo in tab B (one write) |
| W6 | 19.26 (save conflict) | Two competing saves: tab B saves after tab A's base revision, then tab A Applies | same | Tab A previews. Tab B saves a change. Tab A presses Apply before its revalidation, with network throttling to hold the order. If the client always revalidates first, report the state unreachable instead of forcing it | "Your AI edit was not applied and nothing was saved", header "Not saved: changed elsewhere", Preview edit disabled. The server rejects tab A's write | Reload tab A. Undo in tab B (one write) |
| W7 | 19.27 (Viewer, dark) | One VIEWER grant to the Viewer test identity in the Share dialog, revoked afterwards | `LI-1 W` project. Viewer signs in in its own isolated context | Grant, sign in as Viewer, open the project, dark theme, capture on both stacks | No Edit with AI, no scene menu, no edit-only controls. API project read returns 200 with `accessRole: VIEWER` | Revoke the grant (one write). Confirm the Viewer read returns 404 `PROJECT_NOT_FOUND` |
| W8 | 19.28 (MAINTENANCE) | No fixture write. Needs a read-only canvas authority | Restart the local stack in a mode that serves the project's format-2 canvas as read-only (for example `DIAGRAM_CANVAS_WRITE_FORMAT=1`, to be confirmed by reading `apps/diagram-service/src/canvas-store.ts` before use). This changes runtime configuration, not code. Approve it separately | Open the project on each stack in that mode | Warning notice "under maintenance … AI editing is unavailable"; no Edit with AI and no scene menu | Restart both stacks in the normal mode. Nothing to undo |

## Expected totals if every item is approved

- One project create and one project delete.
- On each of the two stacks: W1 2 writes, W2 2, W3 2, W4 2, W5 2, W6 1–2, W7 2. That is about 13–14 writes per stack, all on the `LI-1 W synthetic` project.
- No provider calls and no email delivery.

## Execution plan (authorised 18 December 2026, 13:10Z; recorded before the first write)

The developer authorised temporary writes on isolated synthetic LI-1 fixtures, through normal app flows only. Changes from the plan above:

- **Fixture.** The existing synthetic fixture `54e4af60-52bb-4c5e-8d50-640dbaa0accd` ("LI-1 synthetic 51wo4d", story "How a web page loads") replaces a new `LI-1 W` project. No project is created or deleted.
- **Verified before writes (Owner, `archloom-owner+clerk_test`, local Docker Postgres `nx-learning-postgres-1` on 127.0.0.1:5432, DB `archloom_diagrams`).** Canvas GET 200, revision 13, schemaVersion 2, authority CANVAS writable, document hash `ffd6088d92f54ca6` (first 16 hex of SHA-256 of the document JSON), 64 elements, 1 frame.
- **Restore rule.** After each scenario, Undo or Cancel in the app, then read the canvas again. The scenario passes cleanup only when the document hash is `ffd6088d92f54ca6` again. The revision number keeps rising: each write and each Undo is one saved revision, reported as residual history.
- **W7.** The Viewer grant goes through the Share dialog and is revoked there; the membership change is the only non-canvas write.
- **W8 stays BLOCKED.** MAINTENANCE needs `schemaVersion > DIAGRAM_CANVAS_WRITE_FORMAT` (`canvas-store.ts` lines 152–157), a global runtime switch. The developer ruled out global maintenance switches.
- Writes and hashes are logged in `fixture-writes.result.txt`.
