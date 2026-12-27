# Feature AC.04: Step cards for coding problems

- Status: **Stage 1 approved 2026-12-27** (developer, project thread: "Yes implement") and implemented on web and iPhone, not committed. D4 failed on 2026-12-27, so the developer chose the same day: **"Every line" is on for the learner's own JavaScript, and the short view that the AI writes stays off** (see R13).
- Request (developer, project thread, 2026-12-27): "Lets add this interactive feature in archloom. to visualize any DSA problem like this easy".
- Base: `dev` at `6b9b23c`. Visual contract: [UI-29 V01](../../ui-design/contracts/UI-29.md).

## Goal

A learner pastes code, or names a problem, and presses Next to watch it run on a small example. One picture and one plain sentence per step.

## What happens today

Tested 2026-12-27 with the developer's sliding window code, through the real chat code outside the browser (Gemini 3.5 Flash-Lite, free tier).

- The explanation was right.
- The existing simulator keeps only 4 boxes, so it showed 4 of the 6 numbers and dropped the last window. Nothing slides.
- A message over 500 characters is treated as study material, and the chat shows it as "Pasted text" with a word count.

## How the steps stay correct

**ARCHLOOM runs the code and records what really happens. The AI never supplies a number.**

1. The AI picks the example, the picture, the lines to stop at and the sentences. Each value in a sentence is a blank, such as `{windowSum}`.
2. The tutor service runs the code in its own small, closed runner and fills in the blanks. The runner has no network, files or system access, and stops after 20,000 operations.
3. The app checks the result. Any failure gets one repair, then the normal answer without a card.
4. Web and iPhone receive finished steps. They run no code.

The AI choosing the steps alone was rejected: AI-written practice panels were right in only 13 of 20 cases (AC.03).

### What this does not guarantee

- **Words can still be wrong.** In the test below, one sentence said "first" at the second-best moment. The numbers beside it were right.
- **Code that the AI writes can be wrong.** This applies when the learner sends no code, or sends another language. The card says so.
- **The learner's own bug is shown as it is.** That is useful, not a fault.

### Proof so far

A throwaway prototype, not app code:

| Test | Result |
|---|---|
| 5 problems: sliding window, brackets, path counts, linked list, tree | Every answer equals real JavaScript |
| Endless loop, network, system access, changing built-ins, a crash | All 5 refused |
| Gemini plans the developer's code, first try | Failed: it miscounted the line numbers |
| Second try, quoting the line instead of its number | 6 steps, all numbers and windows right, one wrong word ("first") |

All 3 agreed AI calls are used. One problem is far too few to state a success rate.

## What it covers

| Stage | Problems | Code |
|---|---|---|
| 1 | Arrays, strings, two pointers, sliding window, binary search, sorting, stacks, queues, hash maps, grids and DP tables | JavaScript as sent. Other languages, or no code: the AI writes a JavaScript version and the card says so |
| 2 | Linked lists, trees, graphs, recursion | Same |

"Any DSA problem" is the goal, not the first release. Not covered: code that needs a library, a network or a very large example. Those get the normal answer and one line saying why.

## Requirements

| ID | Requirement |
|---|---|
| R1 | A card appears when the learner asks to see, visualize or step through code or a DSA problem. "Only code" or "no diagram" wins. |
| R2 | The learner's own example is used if it has one and it fits. Otherwise a small one is chosen. At most 12 items in a row, 6 columns in a grid and 40 steps. |
| R3 | Every value on the card comes from the run. A digit typed by the AI in a step sentence fails the check. |
| R4 | A sentence for the first time or a one-off event can appear only once. |
| R5 | The last step states the answer the code really returned. |
| R6 | The learner's code is used exactly as sent, never the AI's copy of it. |
| R7 | The explanation appears first, then the card. |
| R8 | A message with code stays a question at any length up to 12,000 characters, and shows as "Your code, 18 lines". |
| R9 | Web and iPhone show the same card. Keyboard, screen reader and reduced motion work. |
| R10 | A saved chat reopens with its card and makes no new AI call. |
| R11 | Added 2026-12-27 on the developer's request: an "Every line" view of the learner's JavaScript. Each executed line is a step, with a button per loop, a tile per variable, Play and Pause, and the running line lit. Its sentences are built from the code and the run, with no AI. |
| R12 | If the AI's plan fails but the code runs, the card shows "Every line" alone. |
| R13 | Default since 2026-12-27 (developer: "yes"): pasted JavaScript is shown with "Every line" only, with no extra AI call. Without an example call, or when the code cannot run, a note says what to do. Other languages, and a problem without code, get the usual answer and no card. `CHAT_STEP_CARDS=on` adds the short view, for tests only; `off` turns every card off. |

## Build

| Part | Where |
|---|---|
| Closed runner | `apps/tutor-service/src/ai/run-code.ts` (new) |
| Plan, recorder and checks | `apps/tutor-service/src/ai/steps.ts` (new) |
| Every line view | `apps/tutor-service/src/ai/lines.ts` (new) |
| Request for a card and the planning call | `apps/tutor-service/src/ai/answer.ts` |
| `steps` answer part and its limits | `libs/canvas-core/src/lib/steps.ts` (new), `answer.ts` |
| Code messages (R8) | `session.ts`, `Chat.tsx`, `chat.tsx` |
| Card | `libs/canvas-web/src/lib/StepCard.tsx`, `apps/mobile/src/steps.tsx` (new) |

- **AI cost:** one more call per card, two with a repair. The two planning calls took 2 and 5 seconds.
- **New dependency:** `acorn`, a small MIT-licensed reader for JavaScript. It is already installed through other tools, but the tutor service would now use it directly.
- **No database change.** A saved chat already accepts new kinds of answer parts.

## Definition of done (stage 1)

| ID | Check | How |
|---|---|---|
| D1 | The developer's code gives the 6 steps in UI-29 | Automated test, signed-in web chat, iPhone Simulator |
| D2 | Recorded answers equal real JavaScript for at least 15 known problems | Automated tests |
| D3 | Hostile, endless and oversized code cannot reach the system or slow the service | Automated tests, security review |
| D4 | **Quality gate:** 20 new problems. No wrong number in any card. At least 18 have the right picture and wording, or correctly show no card | Live test on free Gemini, up to 60 calls |
| D5 | A failed card leaves a normal answer | Automated test, browser |
| D6 | Matches UI-29 at 1440, 768 and 390 px, light and dark | Screenshots, developer sign-off |
| D7 | Old chats look the same. Tests, typecheck, lint and builds pass | Commands, CI |

If D4 fails, cards stay switched off for learners and the result comes back as a decision.

## Not included

Typing your own numbers, comparing two solutions, video export. (Automatic play and the running code line moved into stage 1 with R11.)

## Evidence (2026-12-27)

| ID | Result | Evidence |
|---|---|---|
| D1 | PASS | Recorder test; signed-in web chat and iPhone Simulator (Expo Go), both with a prepared AI reply so no quota was used; the code really ran |
| D2 | PASS | 20 known problems equal real JavaScript (`run-code.spec.ts`) |
| D3 | PARTIAL | Hostile, endless and oversized code refused in tests. A separate security review is NOT RUN |
| D4 | **FAIL** | Live run on 20 new problems (`steps-eval-2.json`), 35 free Gemini calls. See below |
| D5 | PASS | `check-step-answers.spec.ts`; browser |
| D6 | PARTIAL | Web desktop and 390 px, light and dark checked. 768 px and developer sign-off open |
| D7 | PARTIAL | Tests 913 passed (tutor 188, core 282, web 10, next-app 433), typecheck clean, lint 0 errors. tutor-service and next-app builds pass. CI NOT RUN |

### D4: live run on 20 new problems (2026-12-27)

Judged by reading every card (the agent's reading; the developer has not reviewed it).

| Outcome of the short view | Count | Problems |
|---|---|---|
| Right card, or right not to show one | 7 | remove-dup, insertion, product-except, unique-paths, dutch-flag, java-reverse, sql |
| Understandable, clumsy wording | 1 | cpp-jump |
| Wrong picture or sentence | 5 | rob (marks the wrong house), min-window-len ("a new best" when it only ties; the last picture is an older moment), rpn (stack drawn empty just after a push), ask-prefix ("flow does not start with flow"), ask-intersection ("Add 2 to [2]") |
| No short view: plan refused twice | 2 | ask-queue (line view shown), ask-pascal (no card) |
| No short view: other | 5 | anagram (line view, no AI call), rotated-search, lis, buggy-max (rate limit, line view shown), py-majority (rate limit, no card) |

At most 13 of 20 could pass even if every rate-limited problem had come out right, so the 18 of 20 bar is out of reach for this version. The wrong cards name real values, but from the wrong moment.

**"Every line" on the same problems:** 12 of 12 problems with the learner's own JavaScript had the right values, picture and sentence at every step. It needs no AI. One spelling fault was found and fixed ("Dp[1][1]").

Known limits: "Every line" needs JavaScript from the learner, and some of its sentences are stiff ("Is pairs[ch] false or missing? Yes.").

Two older faults were fixed on the way: the web Home box joined pasted lines into one, and on iPhone a question asked from Home could be lost when the saved chat loaded.
