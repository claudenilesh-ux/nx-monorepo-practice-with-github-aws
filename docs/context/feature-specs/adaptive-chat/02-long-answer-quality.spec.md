# Feature AC.02: Better long answers

- Status: **APPROVED** (developer, project chat, 2026-12-22 12:23Z), including the publication, the 16 live calls and the no-mock exception below.
- Quality bar added with the approval: answers should read like those of the larger Claude and OpenAI models. This is read as the target for depth, structure and clarity, not as approval to change the model (see Out of scope).
- Builds on: AC.01 (accepted). Integration branch / base: `dev` / `a75ada9`
- Branch: `feature/ac02-long-answer-quality`
- Origin: live test of two big questions, 2026-12-22 (`gemini-3.5-flash-lite`)

## Problem

| Seen in the live test | Cause |
|---|---|
| "Explain in detail how an online payment works ... until the shop gets the money" got about 100 words. The approval's way back and the shop's bank are missing, and the payout is one sentence. | The prompt in `answer.ts` asks for "a thorough answer that covers every stage" but never says what that means, so the model stops early. |
| "Should I move my shop to microservices?" gave its advice in the last sentence of a warning box. | No rule says where the verdict goes. |
| The reader lands at the end of a long answer and must scroll back up. | Web (`Chat.tsx`) scrolls to the end whenever a part arrives. Mobile (`chat.tsx`) does the same while the reader is near the end. |

## Requirements

| ID | Requirement |
|---|---|
| R1 | **Depth when asked.** For "in detail", "complete", "explain everything", "walk me through" and similar wording, the answer covers every stage from the start to the end point the question names. Each stage says what happens, who does it and why it matters. It also covers what can go wrong. A diagram adds to the explanation and never replaces it. |
| R2 | **Minimum size for R1.** At least 250 words of explanation, not counting diagram labels. Coverage matters more than length, so padding or repetition is a failure. |
| R3 | **Verdict first.** When the learner asks for a decision ("should I", "which one", "is it worth"), the first line is one paragraph giving the recommendation and the condition that would change it. The reasons follow. If key facts are missing, it states its assumption instead of only saying "it depends". |
| R4 | **Existing rules still win.** "One sentence", "briefly", "only code", a requested format, "no quiz" and audience rules override R1 to R3. Short questions keep short answers. |
| R5 | **Reading starts at the top.** After a question is sent, the chat follows the answer only until that question reaches the top of the chat, then stays still while the rest arrives. An answer that fits on screen is fully visible. |
| R6 | **The reader is in control.** Once the reader scrolls during an answer, the chat does not move until the next question. |
| R7 | **Same behaviour on web and mobile** for R5 and R6. |

## Approach

1. `apps/tutor-service/src/ai/answer.ts`: tighten rule 3 of the prompt for R1 to R3. The number of provider calls per answer does not change.
2. `libs/canvas-web/src/lib/Chat.tsx` and `apps/mobile/src/chat.tsx`: scroll to the end or to the latest question, whichever comes first (R5), and stop after a manual scroll (R6).
3. `apps/tutor-service/eval/answer-eval.json`: add the test questions below.

There is no visual change, so this spec needs **no new UI mock** (approved exception).

## Out of scope

- A different or stronger model. If R1 still fails after one prompt revision, I report the results and the cost of a stronger model for a separate decision.
- Compact diagrams, a wider reading view, new answer parts, and the simulator's repeated "State" label.
- Visual-story generation, auth, database and deployment changes.

## Verification

**Real AI calls (paid): up to 16 approved.** Six questions are run once, then once more if one prompt revision is needed. The other 4 calls cover provider errors and one live check on web. Approval covers this feature only.

| # | Question | Checks |
|---|---|---|
| 1 | The online payment question above | R1, R2: authorization, approval back, capture, clearing, payout to the shop's bank, failures |
| 2 | The microservices question above | R1, R2, R3 |
| 3 | "Walk me through what happens when I open a website." | R1, R2 |
| 4 | "Which should I learn first, Python or JavaScript?" | R3, without a long answer |
| 5 | "What is an API? One sentence." | R4 |
| 6 | "Compare SQL and NoSQL in a table." | R4 |

## Definition of Done

| ID | Requirement | Verification |
|---|---|---|
| D1 | Questions 1 to 3 cover every stage and reach 250 words without padding | Live transcripts, reviewed by the developer |
| D2 | Questions 2 and 4 open with the verdict and its condition | Live transcripts |
| D3 | Questions 5 and 6 keep their requested form | Live transcripts |
| D4 | A long answer stays at its start on web; a short one is fully visible | Browser at desktop and phone width, recorded answers |
| D5 | Same on mobile | iOS Simulator, recorded answers |
| D6 | A manual scroll during an answer is respected on both | Browser and simulator |
| D7 | Answer time and size are reported against the 2026-12-22 run (5.9 s and 10.2 s) | Usage log |
| D8 | Tests, typecheck, lint and affected builds pass | Commands, CI |

## Risks

- Longer answers take longer to finish and use more output tokens. The first words should still arrive as quickly, because answers stream.
- A small model may still skip stages. That is the trigger for the separate model decision.
