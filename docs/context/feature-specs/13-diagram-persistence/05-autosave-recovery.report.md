# Implementation report — Autosave and recovery

- Feature ID / execution unit: 13.05
- Filename: `05-autosave-recovery.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/05-autosave-recovery.spec.md`
- Approved spec commit SHA / approval reference: `7d47ca79c595890400b67a012521f3b3319a671a` (developer approval of R1–R12, D1–D15, V1–V6 in ChatGPT, 2026-12-03)
- Integration branch and base SHA: `dev`, `25f1fad7277b4a25eac8411d59e92730715d3fb6`
- Feature branch / PR: `feature/diagram-autosave-recovery`; PR targeting `dev`
- Tested implementation SHA: `6e5cd1015f84143863a4649ad6e7876df6af3b1f` (script run on the identical source tree before commit)
- Correction round 1 of 3: `3215bffe62f4fe2e564956cf0e46ef1a29bdf452`, on reviewed head `9dffe2e68afb67d6922165b99cbab09464ef85f1`
- Report-only commits: the commits that record these SHAs
- Implementation status: **COMPLETE** (local, isolated environment)
- Acceptance: **PENDING**. Independent review is pending and V6 (developer visual acceptance) is not done.

Local results below are agent-reported. Hosted CI results for the published head are recorded in the PR.

## Correction round 1 (native Codex review of `9dffe2e68afb67d6922165b99cbab09464ef85f1`)

One finding, P2: [Keep confirmed departures invalidated until scope replacement](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/pull/36#discussion_r4788013663).

**Confirmed against R9** ("Confirming departure invalidates scheduled saves for the departing scope"). `edit` reset `abandoned`, so an edit made while the confirmed navigation was still loading re-armed autosave for the departing project, including the discarded changes. The hook test `stays off for an abandoned draft until the user edits again` expected exactly that.

| Item | Change |
|---|---|
| Departure | Neither an edit nor a reload clears `abandoned`; only a new scope lifecycle does. It blocks autosave, Save and Retry save, and disables the Save button |
| Returning early | Selecting the departing project again before the navigation completes starts a new lifecycle and loads the stored diagram. Without this the workspace would have stayed unable to save |
| Unconfirmed navigation | No longer marks the workspace as given up, because nothing was discarded |
| Tests | Incorrect hook test replaced; hook test for Retry; editor tests for edits and Save during a delayed confirmed navigation, for returning early, and for unconfirmed navigation |

The new regressions failed on the reviewed source (4 of 115 in the two files). A first version of the early return passed the tests but stayed on "Loading diagram…" in the browser: while a navigation is pending, React renders the next workspace without committing it, and the hook's refs then describe that workspace. The load now starts from the committed effect. The test uses a suspended transition and fails with the first version.

Runtime check at 1440×900, isolated stack, genuine Clerk Owner, two synthetic projects, page requests held to simulate a slow navigation:

| Check | Result |
|---|---|
| Edit, confirm departure, edit again, wait 5 s, click Save | PASS: 0 PUT, stored revision unchanged |
| Select the departing project again | PASS: stored graph shown, GET about 0.5 s after the click in two of three runs. In the first run it was sent only after the held requests were released; the cause was not established |
| Edit after returning | PASS: one autosave, revision 1 to 2 |
| Departure that completes | PASS: target project opens, no PUT for either project |

Not repeated: tablet and mobile captures, Viewer, outsider, conflict and revocation runs. No style or markup changed; those results are from the reviewed build.

## Objective and actual result

In the verified isolated persistence environment, the editor now saves automatically 1,500 ms after the last logical edit. Manual Save, the API contract, optimistic concurrency, access enforcement and the activation gates are unchanged. Ordinary development keeps the temporary diagram and sends no diagram requests.

## How it works

- One synchronous admission function (`admit` in `use-diagram.ts`) starts every new operation, for the Save button and the timer. It checks the originating lifecycle, current access and role, graph validity, dirty state, dragging and unresolved operations. At most one PUT is in flight.
- The timer is armed only while the draft is eligible. Any change of draft or eligibility drops it; becoming eligible again starts a full new interval. A superseded timer that still fires does nothing.
- Edits during a save stay dirty. After confirmation the latest draft is saved after a new interval, from the confirmed revision.
- Retry stays manual and sends the identical operation. It keeps its automatic or manual origin for the feedback.
- Content the service refused (validation, size, or a first-attempt `FORBIDDEN`) is never resent automatically. A further edit re-enables autosave; the Save button still works.
- Autosave pauses while a discard confirmation or a deletion confirmation for the open project is shown. Confirming departure gives the workspace up: nothing more is sent from it (autosave, Save or Retry) until its scope is replaced. Discard confirmations are bound to the diagram lifecycle.

## Files created, modified or deleted

| Path | Change |
|---|---|
| `apps/next-app/src/app/editor/use-diagram.ts` | Debounce scheduler, shared admission, save origin, refused and abandoned drafts, lifecycle-bound handlers and feedback timer |
| `apps/next-app/src/app/editor/editor.tsx` | Pause during confirmations, abandon on confirmed departure and open-project deletion, lifecycle-bound discard dialog, "Saved automatically" |
| `apps/next-app/src/app/editor/diagram-persistence.css` | Workspace title truncates earlier so the wider feedback never covers it |
| `apps/next-app/specs/use-diagram.spec.tsx`, `apps/next-app/specs/editor-persistence.spec.tsx` | Deterministic fake-timer scheduler, race and lifecycle tests |
| `docs/context/feature-specs/13-diagram-persistence/05-evidence/*.png` | Sanitized screenshot sheets (synthetic data only) |
| this report, `docs/context/feature-specs/README.md`, `docs/context/progress-tracker.md` | Report, index, tracker |

No backend, API contract, database, dependency, CI or infrastructure file changed. The approved specification is unchanged.

## Verification environment

Production build of the frontend with the isolated persistence flags, Project and Diagram Services on isolated loopback ports, a local fault proxy in front of the Diagram Service, restricted test roles on `archloom_test` and `archloom_diagrams_test` (database and role checked before every direct query), genuine Clerk development identities for Owner, Editor, Viewer and Outsider, and synthetic projects. Browser automation was Chrome DevTools MCP. Keyboard moves and drags were dispatched by script, not by physical input. Role downgrade and revocation were applied directly to the isolated collaborator table. Some captures held the 1,500 ms and 3,000 ms timers with a test-only `setTimeout` wrapper.

## Functional Definition of Done

| ID | Status | Evidence |
|---|---|---|
| D1 | PASS | Isolated build autosaves. Rebuilt with the flag off, same project: no Save, temporary-diagram notice, stored graph not loaded, a component added, 0 diagram requests, stored revision unchanged. Gate code unchanged |
| D2 | PASS | Several edits gave one PUT after the quiet interval. Selection, zoom, sidebar and reload hydration wrote nothing. Tests cover the exact 1,500 ms and continuous editing |
| D3 | PASS | No PUT during a 4 s drag hold; save started 1,507 ms after release. A local graph over the node limit showed "Diagram cannot be saved" and Save disabled. Return to baseline: tests |
| D4 | PASS | Manual Save during the debounce sent one request and showed "Saved". Timer and click in the same frame: tests |
| D5 | PASS | Owner and Editor autosaved. After an Editor autosave and refresh, node positions were identical and the revision did not move |
| D6 | PASS | PUT delayed 6 s with three further edits: one request in flight, then one follow-up 1,510 ms after completion from the confirmed revision |
| D7 | PASS | Answer delayed past the 15 s deadline: "Save outcome unknown", Retry sent the same operation ID and expected revision, no second increment. Injected 503, then Retry: same operation, 200. Dropped answer after commit: the browser itself re-sent the identical request (one `fetch` in the page, two at the proxy), one increment |
| D8 | PASS | No new request while unknown or conflicted. Server rejection of content, `FORBIDDEN` and 24-hour expiry: tests |
| D9 | PASS | Owner autosave after an Editor save: 409, draft kept. Reload with injected 503 kept the draft; Cancel sent nothing; Discard and reload loaded the latest and autosave resumed from its revision |
| D10 | PASS with limitation | Runtime: project switch with a pending edit, A→B→A with no stale PUT, sign-out during the debounce with no PUT and unchanged revision. Switching to another account in the same tab and stale feedback timers: tests only |
| D11 | PASS | Viewer: no Save, node did not move, no PUT. Outsider: project 404, denial screen, no diagram request. Downgrade: PUT 403, nothing written. Revocation: PUT 404, denial screen. Focus revalidation during a pending debounce restarted the interval |
| D12 | PASS with limitation | `beforeunload` blocked only with unsaved work. Switch and delete confirmations sent nothing while open; Stay or Cancel resumed after a new interval; Leave sent nothing, also for edits made while the navigation was held (correction round 1). Browser Back/Forward draft loss and edits during an unconfirmed slow navigation remain |
| D13 | PASS | Frontend suite includes the 13.04 and canvas tests; manual Save, load, conflict reload, Share dialog and project switching exercised in the browser. Project create, rename and delete: tests only |
| D14 | PASS locally | See Verification. Hosted CI: recorded in the PR |
| D15 | PASS | This report, tracker, index and evidence sheets |

## Visual Definition of Done

Approved references: UI-04 V03 and UI-07 V03, with the UI-07 V02 autosaved wording; UI-09 denial. No V04 and no new mock.

| ID | Status | Evidence |
|---|---|---|
| V1 | PASS (agent comparison) | Neutral outlined Save, existing cards, dialogs and denial reused; "Saved automatically" uses the existing feedback style and position |
| V2 | PASS | 1440×900, 768×1024, 390×844 |
| V3 | PASS | Clean, pending, saving, saved, autosaved, unknown, conflict, invalid at all three sizes; Viewer at all three; denial at desktop |
| V4 | PASS with limitation | Dismissal measured at about 3,000 ms. At 768 wide Save and AI did not move across states. No horizontal overflow. Feedback is a `status` live region. Keyboard reached Save with a visible 2 px outline and Enter saved (checked again at 390). Escape closed the discard dialog. Screen reader output not checked |
| V5 | PASS with deviations | See below |
| V6 | **NOT RUN** | Developer visual acceptance pending |

Evidence sheets: [desktop save states](05-evidence/01-save-states-desktop.png), [tablet and mobile save states](05-evidence/02-save-states-tablet-mobile.png), [recovery cards](05-evidence/03-recovery.png), [Viewer, denial, discard and focus](05-evidence/04-viewer-denied-discard-focus.png).

Deviations and observations:

- The workspace title now reserves more room (14 instead of 12 control heights), so long titles truncate earlier than in the V03 mocks. Without this, "Saved automatically" covered a long title at 768 wide.
- The 390-wide clean capture is a separate new, empty synthetic project.
- At 390 wide the canvas opens at its default viewport, so nodes placed on a wide screen can start off screen. The canvas file is unchanged. Some captures were panned to show the graph; the invalid-state mobile capture was not.
- The existing mobile drawer overlap (Components over the drawer close button) is unchanged.

## Verification

| Check | Command | Result |
|---|---|---|
| Repository quality script | `bash tools/ci/verify.sh` on the implementation tree before commit, repeated on the corrected tree | PASS: Prisma generate (no migration), typecheck, lint, unit tests and builds as listed by the script |
| Frontend tests | part of the script (`next-app`) | PASS: 12 suites, 239/239 at the reviewed head, 243/243 after correction round 1; baseline before the change 187/187 |
| Other unit tests | part of the script | PASS: Express 150, Notification 105, Diagram 280, Angular 4, shared-ui 9, shared-sections 15, launcher 13 |
| Integration and E2E tests | — | NOT RUN: no backend file changed |
| Diff check | `git diff --check` | PASS |
| Secret scan | gitleaks v8.30.0, as in CI | Recorded in the PR for the published head |
| Browser, API, database | Chrome DevTools MCP against the isolated stack | As in the matrices |

Generated `next-env.d.ts` changes were reverted.

## Architecture, security and deviations

Authorization stays with the Project Service; the client checks only reduce what is attempted. No new endpoint, privilege, storage or dependency. No automatic retry, offline queue or persistent draft. No paid API, deployment, normal-development database write or ordinary activation. The pre-implementation check of AI subscription allowance and billing settings named in the specification was not performed by the agent; it is on the developer's accounts.

Test data: all five synthetic projects, their collaborator rows and 47 save receipts were deleted. Three synthetic `Diagram` rows remain in `archloom_diagrams_test` because the test role has no delete privilege on that table.

## Remaining issues

- Independent review and V6 developer visual acceptance are pending.
- Ordinary activation stays blocked: 13.06 deletion lifecycle, and Browser Back/Forward draft loss must be resolved or explicitly accepted.
- A save already submitted may still commit after the user leaves.
- Edits made while an unconfirmed navigation (nothing unsaved when it started) is still loading are lost without a question, and Save looks enabled but sends nothing. Observed in the browser with page requests held; found during correction round 1, outside its finding, not changed. Nothing is written to the wrong project.
- Not exercised in the browser: physical touch and mouse drag, screen reader, same-tab account switch, 24-hour receipt expiry.

## Documentation and handoff

- Tracker rows updated: feature 13 row, current-unit line, new section 3M
- Next proposed unit: 13.06, not started
- Ready for technical review: YES
- Developer acceptance / merge authorization: PENDING
