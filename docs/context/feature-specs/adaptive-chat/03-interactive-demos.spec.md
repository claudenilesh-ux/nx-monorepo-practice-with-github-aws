# Feature AC.03: Interactive demos for any question

- Status: **Stage 1 approved** by the developer ("Yes", project thread, 2026-12-22 13:46 UTC) and implemented; awaiting visual sign-off and merge. Stage 2 and its AI calls are not approved.
- Request (developer, project thread, 2026-12-22): a learner can ask any question; the app understands it, answers very well, draws the diagrams it needs and builds an interactive practice panel when practice helps.
- Builds on: AC.01, AC.02 (PR 92). Visual contract: [UI-26 V01](../../ui-design/contracts/UI-26.md).

## Today

The chat has a top-to-bottom `flow` diagram (6 rows, no branches back up, no groups) and a `sim` that replays up to 5 fixed runs over 4 boxes. A learner cannot change a value, cause a failure or recover from it.

## Requirements

| ID | Requirement |
|---|---|
| R1 | **Right format.** The answer uses a demo when the learner asks to try, simulate, practise or break something, or when the subject is a process or a cause and effect that changing values makes clearer. A fact, a definition or "only code" gets none. Explicit instructions always win. |
| R2 | **Any diagram.** Groups around boxes, yes/no branches, loops and labelled lines. |
| R3 | **Any subject.** One demo engine: values, sliders, choices, buttons, rules, counters, a meter, a verdict and a log. Nothing in the engine is specific to Kafka or software. |
| R4 | **Failure and recovery.** When the subject can fail, the learner can cause the failure, see its effect and recover. |
| R5 | **Data, not code.** The AI writes a description that the app interprets. Nothing it writes is run as code. Sizes, text lengths and steps are limited. |
| R6 | **Checked first.** Before it is shown, the app checks that every rule and box is valid, plays 600 repeatable random actions without a broken value, and runs the demo's own test cases. |
| R7 | **Safe failure.** A failed demo gets one repair attempt, then falls back to its diagram, or to text if the diagram is also broken. |
| R8 | **Fast text.** The explanation appears first; the demo follows with a "building" state. |
| R9 | **Honest.** Simplified numbers and left-out cases are stated on the card. |
| R10 | **Web and mobile** behave the same. Keyboard, screen reader and reduced motion work. |
| R11 | **Independent pieces** (developer, 2026-12-22 13:48 UTC). A question may need only a diagram, only a practice panel, both or neither. The app chooses for each question and does not repeat one layout for every answer. |

The check proves that a demo is consistent, **not that it is true**. An AI can write a wrong rule and a matching wrong test. R9 and the quality gate below reduce this risk but do not remove it.

## Approach

1. **Engine** in `libs/canvas-core`: a small expression reader (no `eval`), the rules and the check. The mock contains a working first version.
2. **Card** in `Parts.tsx` (web) and `parts.tsx` (mobile), with a new `demo` part in `answer.ts`. Old answers keep `flow` and `sim`.
3. **Writing the demo:** the answer says where a demo belongs and what it should teach. A second AI call then writes only the demo. This keeps the text fast and gives the demo a focused prompt. It adds 1 call, or 2 with a repair, to answers that have a demo.
4. **ARCHLOOM's own services:** the chat does not know them. The Kafka demo in the mock is written by hand from the repository and is used only when someone asks about ARCHLOOM's notifications.

## Delivery

| Stage | Contents | AI calls |
|---|---|---|
| 1 | Engine, card on web and mobile, the demos from the mock and one panel without a diagram as examples (`/ui-v2/gallery/demos`) | None |
| 2 | The AI writes demos for any question, with check, repair and fallback | Up to 60, approved separately |
| 3 | Rated flashcards and a requirements form (both in the developer's screenshots) | Own spec |

**Quality gate for stage 2:** 20 questions over at least 6 subjects, none used while tuning. At least 16 demos pass the check, and the developer or reviewer finds no wrong rule in at least 16. The review also checks the **choice** (R11): the 20 questions include some that need only a diagram, only a panel, both and neither, and at least 16 must get the right one. If the current model misses this, the result and the cost of a stronger model for demos only come back as a decision.

## Out of scope

3D, video, free drawing, demos that call real systems, saving a learner's progress in a demo, and changing the chat's model.

## Definition of Done (stage 1)

| ID | Requirement | Verification |
|---|---|---|
| D1 | The four demos behave as in the mock, including every failure and recovery | Automated tests on the engine, browser, iOS Simulator |
| D2 | Broken, oversized and hostile demo data never runs code, freezes the page or shows a broken card | Automated negative tests |
| D3 | A failed check shows the diagram | Browser, iOS Simulator |
| D4 | Matches UI-26 at 1440, 768 and 390 px, light and dark | Screenshots, developer sign-off |
| D5 | Keyboard and screen reader labels work | Browser |
| D6 | Old answers look the same | Existing chat tests |
| D7 | Tests, typecheck, lint and builds pass | Commands, CI |

## Stage 1 evidence (2026-12-22)

Engine: `libs/canvas-core/src/lib/demo.ts`. Cards: `libs/canvas-web/src/lib/Demo.tsx`, `apps/mobile/src/demo.tsx`. Screenshots: `ac03-evidence/`.

| ID | Evidence | Status |
|---|---|---|
| D1 | `check-demo.spec.ts`, `demo-card.spec.tsx`. Browser: Kafka stop and recovery, provider down (3 attempts, 360 s) and recovery (60 s), rejected address, traffic, outbreak, savings. iOS: provider down and recovery, slider drag, repair | PASS |
| D2 | Negative tests: 14 kinds of broken panel, hostile values, prototype keys, and a limit on the work a check may do (the examples take up to 170 ms on the simulator) | PASS |
| D3 | The deliberately broken example shows only its diagram, on web and iOS | PASS |
| D4 | No sideways scrolling at 390 and 768 px; screenshots at 1440 light, 768 dark, 390 dark, iOS light and dark | Developer sign-off open |
| D5 | Arrow keys move sliders and choices, focus stays in the card, targets are at least 44 px. Labels read from the web markup and the iOS accessibility tree | PASS; VoiceOver NOT RUN |
| D6 | Existing chat tests | PASS |
| D7 | Tests, typecheck, lint, build | See the pull request |
| R11 | An example with only a diagram and one with only a panel; a broken diagram does not remove a good panel | PASS (choice by the AI is stage 2) |

Browser identity: Owner test account (`/ui-v2/gallery/demos`, no project data). The iOS check used a temporary entry screen with the real card, not the full chat screen. No AI call was made, and no answer produces a demo until stage 2.

## Stage 2 evidence (2026-12-22)

The answer ends with a request line (`{"demo":{"kind","teach"}}`). `apps/tutor-service/src/ai/demo.ts` then writes the demo in a second call. A draft that fails the check gets one repair, and an overloaded provider gets one more try. After that the learner sees the diagram, or a note. The chat shows "Building the demo" meanwhile. The answer's deadline went from 30 to 90 seconds.

**20-question test, Gemini 3.5 Flash-Lite, 45 calls (3 of them "overloaded" replies):**

| Measure | Needed | Result |
|---|---|---|
| Passes the app's check, or correctly has no demo | 16 | 17 |
| Right choice of diagram, panel, both or neither | 16 | 17 |
| No wrong rule and nothing missing (read by Claude) | 16 | about 12: **FAIL** |

- Wrong rules: circuit breaker (the protected service freezes), predators and prey (predators can never grow), power grid (no blackout follows), supply and demand (the price never settles), pH (an invented formula).
- No demo: insulin, thermostat. Only a diagram: ball throw. The engine had no `sin` or `log10`.
- Borderline, counted as right: database failover (its hint names a button that does not crash the server), braking distance ("exponentially" for a square).

**Changed after the test:** `abs sqrt exp log10 sin cos` in the engine, rules about true mechanisms in the prompt, test failures that show the real values, and Gemini thinking at "high" for demos.

**Retry of four failed subjects (6 more calls):** all three drafts that arrived passed the check at once. pH and ball throw now use the right formulas. Predators and prey is still wrong: at the start values the prey dies out and nothing cycles. The thermostat got two "overloaded" replies. A demo call now takes 20 to 25 seconds instead of about 8.

**The quality gate is NOT PASSED.** It needs 20 new questions, because these were used for tuning. NOT RUN: AI-written demos in the signed-in web chat and in the mobile app.

58 of the 60 approved calls were used, 7 of them in warm-up. No call was refused for quota.

## Second test, self-review and retry (2026-12-22)

**20 new questions, stopped after 15** (question 16 got an "overloaded" reply, and the target was already out of reach): 10 right, 5 failed. The target was at most 4 failures in 20.

- Wrong rule or text: mortgage (extra payments raise the interest), outbreak (immunity has no effect), cruise control (the message names 10 mph, the rule uses 5).
- No demo: vending machine, discount and tax.
- The pendulum showed a diagram and a panel where a panel was expected. Its rules are right.

**Self-review added:** the app plays the finished panel and gives the AI the demo with what really happened. A mistake gets one repair. A panel known to be wrong is not shown; its diagram is, if it has one. A demo now costs up to 5 calls, and the answer's deadline is 120 seconds.

**Self-review tried on its own, on saved demos:** it answered for five known wrong demos and named the real mistake in all five (mortgage, outbreak, cruise control, circuit breaker, power grid). It passed the one right demo it answered for (dam). Predators and prey and the pendulum got only "overloaded" replies.

**Live retry with the self-review in the app, 3 questions, 11 calls: INCONCLUSIVE.** Six calls got "overloaded" replies (503), so the review never ran on a new demo. Mortgage and cruise control showed no demo. Outbreak showed a panel with the right spread rule, but its vaccination slider only works after Reset.

Of the second 60 approved calls, 59 were used: 33 in the test, 15 on the self-review alone, 11 in the retry. None was refused for quota.

**The quality gate is still NOT PASSED.**

## Third test (2026-12-23)

20 new questions (`demosThird`), Gemini 3.5 Flash-Lite, free tier (the developer's AI Studio screenshot). 59 of the 100 approved calls used, one of them a diagnosis of the overload replies. None was refused for quota. Every question got an answer.

| Measure | Needed | Result |
|---|---|---|
| Passes the app's check, or correctly has no demo | 16 | 20 |
| Right choice of diagram, panel, both or neither | 16 | 16 |
| No wrong rule and nothing missing (read and played by Claude) | 16 | 13: **FAIL** |

Wrong:

- Bakery: the message after a day shows the next day's profit.
- Drop height: a landing at 14 m/s (50 km/h) is called gentle.
- Book publishing: the rejections asked for are not drawn.
- Retry with backoff: the request rate has no effect with backoff on, and the load falls to 0.
- Canal lock: the water bar shows 10% when the lock is full. The self-review caused this by "correcting" a right bar.
- Elevator: idle at floor 3 and called to floor 2, it goes up to 4 first. The self-review passed it.
- Smoke alarm: with a dead battery it still says the home is safe and the alarm is monitoring. The self-review passed it.

The self-review answered for 10 panels: it found one real mistake, caused one, passed two wrong demos and passed six right ones. It never answered for the bakery and the drop height (overloaded).

**Changed before the test:** a correct demo with long formulas is no longer refused as too heavy. Before questions 3 to 20, the wait after an overloaded reply went from 2 seconds to 5, then 15.

**Changed after the test, NOT RUN live:** the writer is told that a message reads values after the change, and the reviewer is told that a bar runs from 0 to 100.

**The quality gate is NOT PASSED after three tests** (about 12 of 20, 10 of 15, 13 of 20). Wrong rules come from the model's reasoning, so more prompt changes alone are unlikely to be enough.

## Gemini Helium for the demos (2026-12-23, about 10:50 India time): NO RESULT

Approved by the developer (05:14 UTC), within the 41 free calls left. Google's price list shows `gemini-helium` as free of charge on the Free tier. It was asked to write only the demos, for the same questions as the third test, inside the app's own time limit.

11 calls, 0 demos: 9 were refused with 503 ("This model is currently experiencing high demand") and 2 had no answer after 100 seconds. None was refused for quota. Its accuracy is still unknown, and it was not dependable enough for the app at this time of day. 30 approved calls were not used.

## Shipped form: diagrams only (2026-12-23)

Approved by the developer in the project thread ("Yes", 10:10 UTC, to "ship diagrams only, with the practice panels switched off"; "merge it", 10:59 UTC).

- **Off by default:** AI-written practice panels. The service turns every demo request into a diagram, whatever the model asks for. `CHAT_DEMO_PANELS=on` turns panels on for the next accuracy test.
- **Kept:** "let me try it" gets the small simulator the chat already had.
- **Fixed on the way:** a reply cut off in its only line is now asked for again. Before, the learner got an error instead of an answer.
- **Fixed on the way:** the diagram writer is told to give every case a way out.

**Live check, Flash-Lite, 11 free calls:** an online-order diagram was right. A doctor-visit flowchart first missed coughs over 8 weeks and was complete after the fix. A parking-garage simulator first arrived cut off and worked on the second run, which was not cut off, so the retry itself is proven only by the automated test. "What is inflation?" got an overloaded reply (503).

A wrong or incomplete diagram is still possible: diagrams have no accuracy review, and too few were tested to state a rate. NOT RUN: the diagrams in the signed-in web chat and in the full mobile chat.

## Next approval

Panels: a dependable model and a new 20-question test.
