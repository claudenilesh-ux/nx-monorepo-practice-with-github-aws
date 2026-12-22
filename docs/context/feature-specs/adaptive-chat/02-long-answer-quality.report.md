# AC.02 Better long answers: report

- Spec: [02-long-answer-quality.spec.md](02-long-answer-quality.spec.md), approved 2026-12-22, published at `a0b52ae`
- Branch: `feature/ac02-long-answer-quality` from `dev` `a75ada9`
- Implementation: **COMPLETE**. Acceptance and merge: the developer's.

## What changed

| File | Change |
|---|---|
| `apps/tutor-service/src/ai/answer.ts` | The prompt says what a full answer is and puts the verdict first. A question that asks for depth, and sets no limit of its own, carries a short reminder (`wantsDepth`). |
| `libs/canvas-web/src/lib/Chat.tsx`, `apps/mobile/src/chat.tsx` | The chat follows a new answer until its question reaches the top, and stops once the reader scrolls. |
| `apps/tutor-service/eval/*`, `check-answer.spec.ts`, `tutor-parts.spec.tsx` | The six test questions, and tests for the reminder and the scroll rule. |

## Results

| Question | Before (words) | After (words) |
|---|---|---|
| Online payment, in detail | about 100 | 452, to the payout, with failures |
| Microservices, everything I need to know | about 150 | 451, verdict first |
| Open a website, walk me through | 174 (round 1) | 557 |

"After" counts words in paragraphs, lists and notes only. "Before" for the first two is an estimate from the 2026-12-22 screenshots.

| ID | Status | Evidence |
|---|---|---|
| D1 Depth | PASS, developer review open | [Live answers](transcripts/ac02-live.md), questions 1 to 3 |
| D2 Verdict first | PASS | Microservices and, since the comparison run below, Python or JavaScript: both open with one recommendation in bold ([answers](transcripts/ac02-model-comparison.md), questions 2 and 4). |
| D3 Short questions keep their form | PASS | Questions 5 and 6 in both rounds |
| D4 Web view | PASS | Chrome at 1440x900 and 390x844: the long answer's question rests 8 px from the top; short answers end fully in view |
| D5 Mobile view | PASS | iPhone 17 Simulator, [long](evidence/ac02/ios-long-answer-starts-at-top.png) and [short](evidence/ac02/ios-short-answer-fully-visible.png) |
| D6 Reader in control | PASS | Web: 0 px movement after a scroll during the answer, and the next question is followed again. iOS: [unmoved after a drag](evidence/ac02/ios-stays-after-drag.png) |
| D7 Time | REPORTED | Payment 8.2 s and microservices 12.4 s to complete. The earlier 5.9 s and 10.2 s measured only the wait for the provider's response to begin, so they are not directly comparable. |
| D8 Checks | PASS locally, CI on the PR | Tutor answer tests, web chat and workspace tests (4 and 89), web, canvas-web and mobile typecheck, eslint 0 errors |

## Live calls: 16 of 16 used

12 answers (6 in round 1, 6 in round 2) and 4 provider 503 errors. Nothing was retried in the service.

## Limits of this evidence

- The web and iOS view checks used the real chat components and shared `Session` with recorded real answers, in a local page and Expo Go. The signed-in web workspace and the full mobile app were not run on this branch.
- The scroll during an answer was a script on web and a real drag on iOS. Android was not run.
- The prompt's own illustration ("a $50 order, one page address") is close to test questions 1 and 3, so those two results may flatter it. No unseen question was tried.
- The round 1 and 2 detailed answers contain no diagram; the comparison run below has one in each.

## Comparison with a stronger model (2026-12-22, 16 more approved calls)

The prompt first gained: a two-sentence opening, a flow diagram when three or more parties are involved, what an expert would not leave out, and hedged typical numbers. Then Gemini 3.5 Flash-Lite and Gemini Helium got the same questions: [side by side](transcripts/ac02-model-comparison.md).

- **Fixed by the prompt on Flash-Lite:** opening summary, diagram, and no repeated verdict in the three detailed answers.
- **Not fixed by the prompt:** Flash-Lite still leaves out refunds, chargebacks, the amount the shop keeps, and the modular monolith. Helium covers all four.
- **New flaw:** Flash-Lite sometimes puts "roughly" on exact facts (an IP address).
- **Calls:** Flash-Lite 6 answers and 1 provider 503; Helium 4 answers and 4 provider 503; Gemini Carbon, the first choice, refused with 429. Helium has no answer for questions 5 and 6.
- One answer per question and model, judged by reading, not by a blind test. No Claude or OpenAI model was run.

## Benchmark against Claude's own answers (2026-12-22, no live calls)

Claude wrote its own answers to the three detailed questions and compared them with Flash-Lite's: [answers and gaps](transcripts/ac02-claude-benchmark.md). It had already read the other answers, so this is not a blind test.

The prompt now asks for the four things that were missing: the reason for each step, what comes after the happy ending, the example's numbers worked through, and for a decision the middle option with a check the learner can run. It also bans praise words and "roughly" on exact facts. Tutor answer tests, typecheck and eslint pass. **The effect on live answers: PASS with two weak points** (2026-12-22, 8 approved calls on Flash-Lite, no refusals).

- All 8 answers followed the automatic checks. Four questions were new: insurance claim, buy or rent, parcel abroad, vaccine.
- Refunds, chargebacks, what the shop keeps and the modular monolith now appear.
- Weak: most detailed answers stay at the low end of the 500 to 900 words asked for, or below it (the shortest had about 330).
- One factual slip: the insurance answer gives ankle codes (CPT 73610, ICD-10 S93.401A) for a wrist injury.
