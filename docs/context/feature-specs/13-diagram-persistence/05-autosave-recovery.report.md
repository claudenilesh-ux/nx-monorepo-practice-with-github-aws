# Implementation report — Autosave and recovery

- Feature ID / execution unit: 13.05
- Filename: `05-autosave-recovery.report.md`
- Spec path: `docs/context/feature-specs/13-diagram-persistence/05-autosave-recovery.spec.md`
- Approved spec commit SHA / approval reference: `7d47ca79c595890400b67a012521f3b3319a671a` (developer approval of R1–R12, D1–D15, V1–V6 in ChatGPT, 2026-12-03)
- Integration branch and base SHA: `dev`, `25f1fad7277b4a25eac8411d59e92730715d3fb6`
- Feature branch / PR: `feature/diagram-autosave-recovery`; PR targeting `dev`
- Tested implementation SHA: `6e5cd1015f84143863a4649ad6e7876df6af3b1f` (script run on the identical source tree before commit)
- Correction round 1 of 3: `3215bffe62f4fe2e564956cf0e46ef1a29bdf452`, on reviewed head `9dffe2e68afb67d6922165b99cbab09464ef85f1`
- Correction round 2 of 3: `154489ac6cca9831c550261fe73f365c4a73c9be`, on head `970c387bc3647243e6c62287152320b47a68bdb9`
- Correction round 3 of 3 (final): the commit that adds the round-3 section below, on head `94a141f21559dd95321630c2ad646ed5cb5edc40` after merging `dev` `c3337ab6c83c8a4eb3f57a9a50cc631e163357ae` (merge `9b5c31a`, AI pipeline files only, no conflicts)
- Report-only commits: the commits that record these SHAs
- Implementation status: **COMPLETE** (local, isolated environment)
- Acceptance: **ACCEPTED (scoped local functional and visual)**. Developer accepted scoped local functional and visual acceptance (D1–D15, V1–V6), all three correction rounds and documented limitations on 2026-12-04. Final independent source review and native Codex review at `837b4c3bba34de1b4bdeb662999ade370952b3e1`; Codex completed with zero findings or unresolved findings. Hosted Archloom CI run [47292018356](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/actions/runs/47292018356) independently verified successful (secret scan, quality checks, gate); 254/254 frontend tests reported, affected next-app only, other projects skipped. PR #36 merged into `dev` at `24d90e4d11d3d5ea682d743df47d9aabeca648c3`; merged tree matches reviewed head. Ordinary persistence remains disabled; 13.06 deletion lifecycle acceptance and resolution or explicit acceptance of Browser Back/Forward draft loss required before activation. 13.06 and 13.07 not started.

Local results below are agent-reported. Hosted CI results for the published head are recorded in the PR.

## Correction round 3 (late load failure during a navigation)

One finding, P2: [Bind pending-navigation load failures to committed access callbacks](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/pull/36#discussion_r4790485036). Pipeline: classified STANDARD (complexity and risk MEDIUM), escalated to STRICT by the diff check because the changed lines touch access-failure handling (`FORBIDDEN`, `onUnauthorized`). Accepted, not suppressed.

**Cause.** Round 2 lets a first load of the departing workspace finish while a navigation is pending, matched by generation only. `useDiagram` wrote `current.current = options` during render, so its access callbacks were the next page's, rendered but not committed. A late `FORBIDDEN` or `ACCESS_UNAVAILABLE` for project A called B's `revalidateAccess`; that replaced the access state with B's key, B's answer was then ignored because the committed key was still A, and A stayed on "Checking project access…" until another focus or visibility event, also after returning to A. `PROJECT_NOT_FOUND` and `UNAUTHORIZED` took the same path.

| Item | Change |
|---|---|
| Fix | `use-diagram.ts`: `onUnauthorized` and `revalidateAccess` are read from a ref written in a layout effect, so only committed callbacks run, the pattern round 2 applied to `useProjectAccess`. Generation, scope and identity checks and the latest-render access checks are unchanged. No server change |
| Hook regression | `use-diagram.spec.tsx`: first load pending, `abandon`, navigation to B rendered but not committed, load answers `FORBIDDEN`, `ACCESS_UNAVAILABLE`, `PROJECT_NOT_FOUND` or `UNAUTHORIZED`: B's callbacks are never called and A's are called once |
| Editor regression | `editor-persistence.spec.tsx`: suspended navigation, first diagram GET answers 403 `FORBIDDEN` or 503 `ACCESS_UNAVAILABLE`: no detail request for B, one more for A, no "Checking project access…", then return reloads the stored diagram and autosaves |
| Before / after | All 6 new tests failed on `9b5c31a` (B's callback called; B detail requested) and pass with the fix. Frontend 254/254 |

Runtime check at 1440×900: isolated stack (Project Service 3911 on `archloom_test`, Diagram Service 3923 on `archloom_diagrams_test`, fault proxy 3913; database identities checked), production Next build with the isolated flags, genuine Clerk Owner, two new synthetic projects, browser `chrome-devtools-viva` (approved fallback; `archloom-browser` not exposed). The proxy held A's first GET 8 s and then answered with the access error without forwarding it (test harness only; the real services do not return `FORBIDDEN` on a GET for an Owner). The page request for B was held in the page.

| Check | Build | Result |
|---|---|---|
| Late 503 `ACCESS_UNAVAILABLE` during held navigation to B, return to A, release | before fix (`9b5c31a` source) | FAIL, reproduced: detail request for **B** at once, A shows "Checking project access…", still after the return and after release |
| Same | fixed | PASS: detail request for **A** only (200), "Unable to load diagram", never "Checking project access…"; return loads A (GET 200), editable |
| Late 403 `FORBIDDEN`, same steps | fixed | PASS: as above; return restored the stored node, draggable |
| After recovery: add one EC2 node | fixed | PASS: one PUT 200, "Saved automatically", database revision 1 with 1 node; B has no diagram row |
| Console | both | Only the injected 403 or 503 resource error and Clerk's development-key warning |

Not exercised: `PROJECT_NOT_FOUND` and `UNAUTHORIZED` in the browser (tests only). Fixtures: both synthetic projects and the one receipt deleted; one `Diagram` row remains (no delete privilege). Screenshots are local only (`tmp/13-05/r3-*.png`, not committed).

## Correction round 2 (navigation away from a workspace, R9 and D12)

Round 1 disclosed that edits made while a navigation with nothing unsaved was still loading were lost, with Save enabled but sending nothing. The developer put it in scope.

**Cause.** While Next.js loads the next page it renders the editor for the next project without committing it. Hooks that write refs during render then answer for the next project while the screen still shows the current one. Replayed on the `970c387` build with page requests held: the canvas took the edit, Save looked enabled, no PUT was sent.

| Item | Change |
|---|---|
| Departure | Every application navigation away, clean or confirmed, gives the workspace up as it starts: read-only canvas, canvas callbacks ignored, no autosave; Save, Retry save, Retry load and Reload latest disabled |
| Superseding navigation | A given-up workspace has nothing left to lose, so choosing another destination asks nothing again, and the unload warning is off |
| Return | Selecting the departing project again loads the stored diagram in a new lifecycle, for both kinds of departure. Discarded changes are never revived |
| Access change while pending | The departure survives a role or access change, and the new role's diagram still loads. Before this, an upgrade re-enabled the canvas, and the page could stay on "Loading diagram…" (found while verifying this round) |
| Access check while pending | `useProjectAccess` now writes its refs on commit, so a focus or visibility check verifies the project on screen, not the destination |
| Tests | Editor tests with a suspended navigation: clean, confirmed, superseded, focus check, role change; plus Retry save and Retry load after departure. The round-1 test that kept a clean departure editable, and the earlier return test, were replaced. The hook test now asserts that edits are refused. New regressions failed before their fixes |

**Reload timing disclosed in round 1.** The statement that in one run the reload was sent only after the held requests were released was not established. The recorded script sampled once, 1.5 s after the return click ("Loading diagram…", no GET yet), and next only after releasing the requests and waiting 2.5 s. It never timed the GET. The GET waits for a fresh Clerk token; on the same stack in this round it was sent about 0.65–1.9 s after the click. A token fetch longer than 1.5 s is the likely explanation, but it cannot be proven for that run. The investigation did reproduce a separate defect on the `970c387` build: a focus during a pending navigation checked the destination, and the workspace stayed on "Checking project access…", also after returning and after release, until another focus. That is the access-check row above.

Runtime checks at 1440×900, isolated stack, genuine Clerk Owner and Editor, synthetic projects, page requests held. "Final" rows ran on the round-2 commit above; "first" rows ran on its first version, before the Retry load, role-change and pending-load changes.

| Check | Build | Result |
|---|---|---|
| Clean navigation held: keyboard move, Save click, 5 s | first | PASS: node did not move, not draggable, editing tools hidden, Save disabled, 0 PUT |
| Return from it, then edit | first | PASS: stored graph, editable, one autosave |
| Dirty, choose another project, Stay here | final | PASS: draft kept, autosaved after a new interval |
| Confirm discard, held: move, wait; return; edit | final and first | PASS: nothing sent while departing, stored position restored (not the discarded one), then one autosave |
| Confirm discard, then choose a third project while still pending | first | PASS: no second question; third project opens; 0 PUT |
| Focus during a held navigation, then return | first | PASS: access of the project on screen checked; diagram reloaded |
| Unknown save outcome (injected 503), confirm leaving, click Retry save | first | PASS: Retry save disabled, no second PUT |
| Completed navigations, clean and confirmed | first | PASS: target opens, no PUT |
| Editor downgraded to Viewer while held | final | PASS: Viewer canvas loads, no Save, 0 PUT |
| Upgraded again while still held; return; edit | final | PASS: stays read-only until return, then one autosave |
| Access revoked while held; release | final | PASS: denial screen at once, 0 PUT; destination then opens |
| Ordinary build: hold, focus, return, complete a navigation | final | PASS: temporary editor stays usable, no diagram requests, access of the project on screen checked, nothing stuck |

Keyboard moves, focus events and sidebar clicks were dispatched by script. Role changes were applied to the isolated collaborator table. Not repeated: tablet and mobile captures, outsider and conflict runs. Not exercised: a page request that fails outright during navigation.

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
| Select the departing project again | PASS: stored graph shown, GET about 0.5 s after the click in two of three runs. The first run's timing was not captured; see correction round 2 |
| Edit after returning | PASS: one autosave, revision 1 to 2 |
| Departure that completes | PASS: target project opens, no PUT for either project |

Not repeated in round 1: tablet and mobile captures, Viewer, outsider, conflict and revocation runs. No style or markup changed in round 1.

## Objective and actual result

In the verified isolated persistence environment, the editor now saves automatically 1,500 ms after the last logical edit. Manual Save, the API contract, optimistic concurrency, access enforcement and the activation gates are unchanged. Ordinary development keeps the temporary diagram and sends no diagram requests.

## How it works

- One synchronous admission function (`admit` in `use-diagram.ts`) starts every new operation, for the Save button and the timer. It checks the originating lifecycle, current access and role, graph validity, dirty state, dragging and unresolved operations. At most one PUT is in flight.
- The timer is armed only while the draft is eligible. Any change of draft or eligibility drops it; becoming eligible again starts a full new interval. A superseded timer that still fires does nothing.
- Edits during a save stay dirty. After confirmation the latest draft is saved after a new interval, from the confirmed revision.
- Retry stays manual and sends the identical operation. It keeps its automatic or manual origin for the feedback.
- Content the service refused (validation, size, or a first-attempt `FORBIDDEN`) is never resent automatically. A further edit re-enables autosave; the Save button still works.
- Autosave pauses while a discard confirmation or a deletion confirmation for the open project is shown. Starting a navigation away gives the workspace up: it is read-only and nothing more is sent from it until the next page replaces it or the project is opened again. Discard confirmations are bound to the diagram lifecycle.

## Files created, modified or deleted

| Path | Change |
|---|---|
| `apps/next-app/src/app/editor/use-diagram.ts` | Debounce scheduler, shared admission, save origin, refused drafts, departure handling, lifecycle-bound handlers and feedback timer |
| `apps/next-app/src/app/editor/use-project-access.ts` | Round 2: refs written on commit |
| `apps/next-app/src/app/editor/editor.tsx` | Pause during confirmations, give the workspace up on navigation and open-project deletion, lifecycle-bound discard dialog, "Saved automatically" |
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
| D10 | PASS with limitation | Runtime: project switch with a pending edit, A→B→A with no stale PUT, sign-out during the debounce with no PUT and unchanged revision. Switching to another account in the same tab and stale feedback timers: tests only. Access changes during a held navigation: correction round 2 |
| D11 | PASS | Viewer: no Save, node did not move, no PUT. Outsider: project 404, denial screen, no diagram request. Downgrade: PUT 403, nothing written. Revocation: PUT 404, denial screen. Focus revalidation during a pending debounce restarted the interval. Round 2 repeated downgrade and revocation during a held navigation |
| D12 | PASS with limitation | `beforeunload` blocked only with unsaved work. Switch and delete confirmations sent nothing while open; Stay or Cancel resumed after a new interval; Leave sent nothing. A departing workspace takes no edits, clean or confirmed (correction round 2). Browser Back/Forward draft loss remains |
| D13 | PASS | Frontend suite includes the 13.04 and canvas tests; manual Save, load, conflict reload, Share dialog and project switching exercised in the browser; ordinary build rechecked in round 2. Project create, rename and delete: tests only |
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
| V6 | ACCEPTED (scoped local) | Explicit developer acceptance 2026-12-04, including documented visual deviations and limitations |

Evidence sheets: [desktop save states](05-evidence/01-save-states-desktop.png), [tablet and mobile save states](05-evidence/02-save-states-tablet-mobile.png), [recovery cards](05-evidence/03-recovery.png), [Viewer, denial, discard and focus](05-evidence/04-viewer-denied-discard-focus.png).

Deviations and observations:

- The workspace title now reserves more room (14 instead of 12 control heights), so long titles truncate earlier than in the V03 mocks. Without this, "Saved automatically" covered a long title at 768 wide.
- The 390-wide clean capture is a separate new, empty synthetic project.
- At 390 wide the canvas opens at its default viewport, so nodes placed on a wide screen can start off screen. The canvas file is unchanged. Some captures were panned to show the graph; the invalid-state mobile capture was not.
- The existing mobile drawer overlap (Components over the drawer close button) is unchanged.

## Verification

| Check | Command | Result |
|---|---|---|
| Repository quality script | `bash tools/ci/verify.sh` on the implementation tree before commit, repeated on each corrected tree | PASS: Prisma generate (no migration), typecheck, lint, unit tests and builds as listed by the script |
| Frontend tests | part of the script (`next-app`) | PASS: 12 suites, 239/239 at the reviewed head, 243/243 after correction round 1, 248/248 after correction round 2, 254/254 after correction round 3; baseline before the change 187/187 |
| Other unit tests | part of the script | PASS: Express 150, Notification 105, Diagram 280, Angular 4, shared-ui 9, shared-sections 15, launcher 13 |
| Integration and E2E tests | — | NOT RUN: no backend file changed |
| Diff check | `git diff --check` | PASS |
| Secret scan | gitleaks v8.30.0, as in CI | Recorded in the PR for the published head |
| Browser, API, database | Chrome DevTools MCP against the isolated stack | As in the matrices |

Generated `next-env.d.ts` changes were reverted.

## Architecture, security and deviations

Authorization stays with the Project Service; the client checks only reduce what is attempted. No new endpoint, privilege, storage or dependency. No automatic retry, offline queue or persistent draft. No paid API, deployment, normal-development database write or ordinary activation. The pre-implementation check of AI subscription allowance and billing settings named in the specification was not performed by the agent; it is on the developer's accounts.

Test data: all synthetic projects (five through round 1, five in round 2), their collaborator rows and 56 save receipts were deleted. Five synthetic `Diagram` rows remain in `archloom_diagrams_test` because the test role has no delete privilege on that table.

## Remaining issues

- Independent review and V6 accepted on 2026-12-04. All three correction rounds consumed; no further automatic correction authorized.
- Ordinary activation stays blocked: 13.06 deletion lifecycle, and Browser Back/Forward draft loss must be resolved or explicitly accepted.
- A save already submitted may still commit after the user leaves.
- While a navigation loads, the departing workspace is read-only: Save is disabled and the editing tools are hidden, briefly even on a fast navigation. If the navigation never arrives, selecting the project again restores it. No message explains the state. Accepted within isolated scope; future UX improvement.
- Not exercised in the browser: physical touch and mouse drag, screen reader, same-tab account switch, 24-hour receipt expiry.

## Documentation and handoff

- Tracker rows updated: feature 13 row, current-unit line, new section 3M
- Next proposed unit: 13.06, not started
- Ready for technical review: YES
- Developer acceptance / merge authorization: Developer accepted scoped local functional and visual acceptance (D1–D15, V1–V6), all three correction rounds and documented limitations on 2026-12-04. Final independent source review and native Codex review at `837b4c3bba34de1b4bdeb662999ade370952b3e1`; Codex completed with zero findings or unresolved findings. Hosted Archloom CI run [47292018356](https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws/actions/runs/47292018356) independently verified successful (secret scan, quality checks, gate); 254/254 frontend tests reported, affected next-app only, other projects skipped. PR #36 merged into `dev` at `24d90e4d11d3d5ea682d743df47d9aabeca648c3`; merged tree matches reviewed head. Ordinary persistence remains disabled; 13.06 deletion lifecycle acceptance and resolution or explicit acceptance of Browser Back/Forward draft loss required before activation. 13.06 and 13.07 not started.

## Final acceptance evidence and retained limitations (2026-12-04)

- Published screenshot sheets independently inspected; they predate the final correction. Round-3 captures remain local. Earlier title truncation, mobile off-screen nodes and drawer overlap retained; no new visual redesign accepted.
- Browser and before/after execution evidence agent-reported; selected final-revision browser scenarios, integration/E2E, physical touch/mouse drag, screen reader, and same-tab account-switch runtime checks not run. No dedicated Codex security review. Native final review manually requested; this migrated PR is not proof of a fully automatic loop. STANDARD demonstration remains pending because the task escalated to STRICT.
- Round 3 reported one additional retained synthetic diagram row; previous retained rows not independently recounted. No administrator cleanup authorized. A previously submitted save may still commit after departure.
- Subscription/billing verification and notification receipt not independently established. No additional paid API execution reported.
