# Feature AC.05: Step cards for any DSA code

- Status: **Mock and stage 1 approved 2026-12-29.** Stage 1 is built, PR into `dev` open 2026-12-30: 30 of 30 new problems equal real JavaScript, checked in a browser and in the iPhone Simulator. Stages 2 and 3 are not approved.
- Request (developer, project chat, 2026-12-28): "User can enter any code of DSA archloom must create interactive interface. for user".
- Base: `dev` at `c904a87`. Builds on [AC.04](04-step-cards.spec.md). Mock: `ui-design/previews/UI-29-V02-any-code.html`.

## Goal

A learner pastes DSA code, in the languages they really use, and gets a card they can step through, play, and run again with their own example. On web and iPhone.

## What happens today

17 kinds of code were run through the current card builder on 2026-12-28, with no AI.

| Result | Count | Code |
|---|---|---|
| Useful card | 5 | Array loop, grid search, graph search (without a picture of the graph), subsets, plain script |
| Runs, but no useful picture | 4 | Factorial, linked list, tree depth, tree level order. A list shows as `{val: 1, next: {val: 2, …}}` |
| Refused with a reason | 5 | Classes (2), `this` (1), no example call (1), more than 60 steps (1) |
| No card at all | 3 | TypeScript, Python, Java |

## The rule that stays

**ARCHLOOM runs the code and shows what really happened. No AI writes a value, a picture or a step.** The AI-written version was right for at most 13 of 20 problems in AC.04, so it is not used here.

## What can run

| Code | How | Exact? | Needs | Stage |
|---|---|---|---|---|
| JavaScript, with classes, `this`, linked lists, trees, graphs, recursion | Our own closed runner, extended | Yes | Nothing new | 1 |
| TypeScript | Node removes the types, then the same runner | Yes. `enum` and constructor shortcuts are refused | Nothing new. Node marks this feature experimental | 1 |
| Code without an example | ARCHLOOM picks one from the parameter names and how they are used | The run is exact. The example may not be the most interesting one | Nothing new | 1 |
| Python | A Python reader, then our runner with Python's own rules | Yes, for the parts we support | New library `@lezer/python` (MIT) and its two shared parts, about 560 KB together | 2 |
| Java, C++ | Same method | Yes, for the parts we support | `@lezer/java`, `@lezer/cpp` (MIT), about 700 KB together | 3 |
| Any other language, or a problem with no code | The AI would write a JavaScript version first | No. The rewrite can be wrong | New AI calls | Not proposed |

"Any code" cannot be promised word for word. Code that needs the internet, files, a library, random numbers or the clock cannot run in a closed space. The card then says so (R8).

## Requirements

| ID | Requirement |
|---|---|
| R1 | Linked lists, binary trees, graphs and recursion get their own picture. They are recognised by their shape in the run (`next`, `left` and `right`, lists of neighbours, a function that calls itself), not by variable names. |
| R2 | Recursion shows which calls are waiting, and the value each call returned. |
| R3 | The example can be changed in the card and run again. This makes no AI call. A mistake in the example is explained beside the box, and the old steps stay. |
| R4 | Without an example, ARCHLOOM tries up to 3. The card says that ARCHLOOM picked it. If none works, it asks for one. |
| R5 | Up to 150 steps, up from 60. A longer run shows the first 150, then the real answer. |
| R6 | Code that crashes or never finishes shows its steps up to that point. The last step says what went wrong and on which line. |
| R7 | The learner's own lines are shown and lit, in their own language. |
| R8 | Code that cannot run gets a card with the line, the reason in plain words and what to do. The normal explanation still appears above it. It never shows a guessed picture. |
| R9 | A saved chat reopens with its card. A changed example is not saved in stage 1. |
| R10 | Everything AC.04 already promises stays: the closed runner and its limits, keyboard, screen reader, reduced motion, and the same card on web and iPhone. |

## Build (stage 1)

| Part | Where |
|---|---|
| Classes, `this`, `new`; types removed | `apps/tutor-service/src/ai/run-code.ts` |
| New pictures, waiting calls, long and broken runs | `apps/tutor-service/src/ai/lines.ts` |
| Picking an example | `apps/tutor-service/src/ai/example.ts` (new) |
| Run again with a changed example: signed-in and rate limited | One new route in the tutor service |
| New picture types | `libs/canvas-core/src/lib/steps.ts` |
| Card | `libs/canvas-web/src/lib/StepCard.tsx`, `apps/mobile/src/steps.tsx` |

No database change, no AI call and no new library in stage 1.

## Definition of done (stage 1)

| ID | Check | How |
|---|---|---|
| D1 | The mock's JavaScript examples give the same pictures and answers in the app | Tests, signed-in web, iPhone Simulator |
| D2 | **Quality gate:** 30 new JavaScript and TypeScript problems. Every answer equals real JavaScript, no wrong value on any step, and at least 27 have the right picture and clear wording | Automated comparison, then every card read |
| D3 | Hostile, endless and oversized code is refused, also through classes and through a changed example | Tests, security review |
| D4 | Crash, endless loop, no example, bad example and internet code each show the right message | Tests, browser |
| D5 | Matches the mock at 1440, 768 and 390 px, light and dark | Screenshots, developer sign-off |
| D6 | Old chats and AC.04 cards look the same. Tests, typecheck, lint and builds pass | Commands, CI |

Stages 2 and 3 each repeat D2 with 30 problems, compared with real Python, Java or C++. If a gate fails, that language stays off.

## Not included

Comparing two solutions, editing the code inside the card, video export, and AI rewriting of other languages.

## Decisions for the developer

1. Approve stage 1 and the mock.
2. Approve the `@lezer/python` library for stage 2, now or after stage 1. Recommended: decide after stage 1 passes its gate.
