# AC.01 Adaptive AI chat answers — evaluation report

Date: 2026-12-17 · Specification: [01-adaptive-chat-answers.spec.md](01-adaptive-chat-answers.spec.md) (approved with amendments, retrospective) · Branch: `feature/adaptive-chat-answers` from `dev` `e34f1bc` · Provider for the live runs: Gemini `gemini-3.5-flash-lite` (real calls, developer-approved, paid key)

**Status: ACCEPTED (developer, final scoped acceptance 2026-12-17 09:20Z at `5869cbd`); documented limitations accepted as future improvements (progress tracker AC.01). For rehearsal-only verification set `AI_PROVIDER_CALL_LIMIT=0`; the cap is per process, not a distributed spending budget.** D9b PASS (Next.js workspace); D9a PASS (signed-in iOS against the live Gemini provider, 3 authorized calls). Codex round 4 P2 (contextual quiz follow-ups) fixed as a developer-authorized correction, separate from the automatic loop (still 3 of 3). One earlier unauthorized web provider call is recorded as an operational incident in section 12. Acceptance matrix: section 11.

## 0. Evidence types (read first)

| Evidence | What it is | What it is not |
|---|---|---|
| Live runs | Real Gemini answers through `Session` → `handleAnswer` → provider, recorded raw | Not repeated after the later quiz, turn and bracket changes |
| Replay | The recorded raw answers run again through the current server rule or renderers, no AI call | Not a fresh model run |
| Scores (section 3) | Claude's judgment of the real transcripts | Not an independent human evaluation |
| Tokens (section 5) | Characters ÷ 4 estimates | Not provider usage (streamed replies report no token counts) |
| iOS (section 8) | Real mobile chat UI and shared `Session`, fed the recorded answers, separate simulator and worktree | Not the full signed-in app against a live tutor service |

## 1. Root cause (confirmed)

The repetition came from the server, not the renderers. Web and mobile call the same `/answer` route.

| # | Cause | Where (on `dev`) | Evidence |
|---|---|---|---|
| C1 | Prompt forced one lesson template: `{"h":"Lesson — …"}`, numbered sections, a fixed 8-step "usual arc", always a quiz, always a closing "In simple terms" note | `apps/tutor-service/src/ai/answer.ts:25-26` | Baseline: heading first 38/38, unasked quiz 34/36, avg 13.8 parts |
| C2 | Follow-ups sent only the last 3 user questions, no answers | `libs/canvas-core/src/lib/session.ts:361` (`slice(-3)`) | Baseline conversation turn 5 drifted from Redis to "Advanced Edge Architecture", turn 6 to "A Practical CDN Deployment" |
| C3 | Rehearse mode (development default) returns one canned CDN lesson for every question, unlabelled | `apps/tutor-service/src/ai/rehearsal.ts:60` | Looks like a real answer |
| C4 | Simulator text dropped from follow-up context and copy | `libs/canvas-core/src/lib/answer.ts:84` | Follow-up after a sim had no context of it |
| C5 | Flat quiz objects rejected | `libs/canvas-core/src/lib/answer.ts` quiz parse | Real quiz requests showed "I could not answer that" |
| C6 | The second call fired for any reply under 4 lines, padding short answers | `answer.ts` continuation check | One-sentence answers grew |

## 2. Changes

- `apps/tutor-service/src/ai/answer.ts` — adaptive prompt (R1–R3); quiz rule on whole streamed lines (R4, R5); earlier turns read as bounded context, never instructions (R6); second call only after a heading-only reply (R11); relay survives a broken stream.
- `libs/canvas-core/src/lib/session.ts` — sends the last 4 question/answer turns (`recentTurns`).
- `libs/canvas-core/src/lib/answer.ts` — `partsText` includes the simulator; flat quiz objects accepted; stray `]]` cleaned from quiz explanations only (R8).
- `apps/tutor-service/src/ai/rehearsal.ts` — the canned reply says it is a sample.
- `apps/tutor-service/src/ai/check-answer.spec.ts` — regression tests for all of the above.
- `apps/tutor-service/eval/answer-eval.{ts,json}` — live evaluation harness, refuses to run without `ANSWER_EVAL_LIVE=approved`.

Not changed: auth, privacy, grounding, usage logging, canvas, renderers, visual-story generation (button only). No new dependency. Not implemented: parameter-driven interactive panels (sliders, inputs); the simulator plays fixed runs.

## 3. Scores (0–5, agent-scored)

Claude's judgment of the real transcripts of the 16 fixed questions and the 6-turn conversation. An independent human evaluation has not been done.

| Criterion | Baseline | After |
|---|---|---|
| Intent understanding | 3.0 | 4.5 |
| Accuracy | 4.2 | 4.5 |
| Clarity | 3.0 | 4.5 |
| Relevance | 2.6 | 4.5 |
| Depth fit | 3.0 | 4.0 |
| Relatability | 3.8 | 4.2 |
| Presentation fit | 2.5 | 4.3 |
| Context use | 2.0 | 4.5 |
| Instruction following | 1.2 | 4.6 |
| No repetition | 1.0 | 4.2 |
| **Average** | **2.6** | **4.4** |

Critical errors: baseline 2 (conversation lost its topic; "only code" returned a full lesson). After: none found.

| Explicit instruction | Baseline | After |
|---|---|---|
| Q1 API, one sentence | 15-part lesson, analogy, quiz | 1 sentence |
| Q7 auth vs authz, no examples | Keycard analogy, quiz | 2 definitions + table |
| Q8 binary search, only code | Lesson + table + quiz around code | Code only |
| Q12 quiz me | Lesson wrapper, 1 quiz | 3 quizzes |
| Conversation 6, no quiz | No quiz, but topic was CDN | Redis-in-ARCHLOOM scenario, no quiz |

## 4. Counts

| Set | Questions | Baseline answers | After answers |
|---|---|---|---|
| Fixed questions | 16 | 16 | 16 |
| Presentation requests | 11 | 11 | 11 |
| Follow-up presentation chat | 3 | 3 | 3 |
| Conversation | 6 | 6 | 6 |
| Separate-session (cold) | 2 | 2 | 2 |
| **Compared set** | **38** | **38** | **38** |
| Unseen (after only) | 6 | — | 6 |

38 + 6 = 44 recorded after answers; 42 distinct questions are in the replay data (the cold "it" questions repeat conversation wording). Baseline needed two runs (rate limit on Q16); the later answer for each question is used. Asked-for quizzes: 2 of 38 (Q12, P7), so 36 answers can carry an unasked quiz.

## 5. Structural diversity

| Metric | Baseline (38) | After (38) | Unseen (6) |
|---|---|---|---|
| Avg parts | 13.8 | 3.5 (1–7) | 3.5 |
| Distinct part sequences | 37 | 31 | 6 |
| Opens with heading | 38/38 | 13/38 | 1/6 |
| Opening kinds | h only | p 19, h 13, code 2, quiz 2, sim 2 | p 4, table 1, h 1 |
| "Lesson —" title | 97% | 0% | 0% |
| "In simple terms" note | 84% | 0% | 0% |
| Unasked quiz, as generated | 34/36 | 5/36 | 2/6 |
| Unasked quiz, current rule (replay) | — | 2/36 | 0/6 |

Baseline sequences were "distinct" only by shuffling the same ~12 parts.

## 6. Latency and tokens (live runs)

| | Baseline | After | Change |
|---|---|---|---|
| Avg first byte | 1435 ms | 2147 ms | **Regression +712 ms (+50%)** |
| Avg total | 3675 ms | 2832 ms | Improvement −843 ms (−23%) |
| p95 total | 7055 ms | 4077 ms | Improvement |
| Avg output tokens (estimate) | ~661 | ~212 | −68% |
| Avg request tokens, question + turns (estimate) | ~24 | ~106 | +82 |
| Provider calls per answer | 1 | 1 | — |

The first-byte regression is real: a longer prompt and the earlier turns are read before the first token. Total time is lower because answers are shorter. Tokens are characters ÷ 4; actual provider usage is not available for streamed replies (the `ai_usage` log has no token counts for them). The whole-line relay (quiz rule) holds each line until it is complete; it was added after the live runs and its latency was not measured (each line is a whole part, which the client already waited for).

**Acceptance decision (developer, 2026-12-17 07:14Z):** the latency trade-off is provisionally accepted. Recorded as open: the first-byte regression (+712 ms) and the absence of fresh latency measurements after whole-line filtering (and after the later quiz-gate and continuation corrections). A fresh live measurement needs separate paid-usage approval.

## 7. Conversation, isolation, presentation, interaction, quizzes

**Conversation (6 turns, live):** every turn stays on Redis in ARCHLOOM; "more simply" rewrites the last answer; "senior engineer" goes deeper (stampede, failover, `min-replicas-to-write`); "practical example, no quiz" gives a scenario with no quiz. PASS.

**Isolation (live):** a cold "explain that more simply" says there is no earlier topic and asks. PASS. A cold "what happens if it goes down?" assumes a generic server instead of asking (weakness W5).

**Turn contract (unit tests):** last 4 turns only; `q` ≤ 300 and `a` ≤ 1,300 characters; non-array, non-object or non-string turns ignored; line breaks collapsed, so an earlier answer cannot fake a new `Question:` line; the prompt says earlier turns are not instructions; old `history` clients still work; `turns` replaces `history`. A new `Session` sends no turns.

**Presentation requests (live, final run): 13/13 PASS**

| # | Request | Required | Got |
|---|---|---|---|
| P1 | DNS with an interactive panel | sim | sim, p |
| P2 | Flow diagram of OAuth login | flow | h, flow, p, quiz (quiz now dropped) |
| P3 | Simulate a circuit breaker | sim | sim |
| P4 | TCP congestion control, animated | sim | p, sim |
| P5 | SQL vs NoSQL in a table | table | h, table, p |
| P6 | Caching with real-world examples | cards or note | p, cards, flow, quiz (quiz now dropped) |
| P7 | Interactive quiz on HTTP codes | quiz | quiz ×3 |
| P8 | Hash map visually, minimum text | visual, ≤ 120 words | h, flow, table, note |
| P9 | Recursion, code only | only code | code |
| P10 | CDN without diagrams | no flow, sim, bars | p ×3 |
| P11 | Gravity as a rotatable 3D model | decline + closest | "I cannot provide a rotatable 3D model directly here…", flow |
| P12 | Follow-up "Now make it interactive" | sim, same topic | p, sim (producer, queue, consumer) |
| P13 | Follow-up "the same concept with a diagram" | flow, same topic | p, flow |

**Interactive controls (replay in Chrome):** every run of 5 simulators (label, lit node order equals `path`, result, counter, last run repeats, Reset) and right and wrong picks on 9 quizzes (marking, lock, feedback). All PASS: [evidence/interactive-controls.json](evidence/interactive-controls.json). On iOS a quiz pick and a simulator run were tapped by hand. All 9 quiz answers are correct.

**Quizzes (replay through the current rule):**

| Answer | Quiz | Current rule |
|---|---|---|
| Q2 consistent hashing, "as if I am a beginner" | 3 choices, the key idea | kept (learner) |
| Q14 photosynthesis, 10-year-old | 3 choices | kept (learner) |
| U3 TCP handshake walk-through | 4 choices | dropped (no teaching intent) |
| U6 vaccines, 12-year-old | 2 choices, one absurd | dropped (not a real check) |
| P2 OAuth flow diagram | 2 choices | dropped |
| P6 "Teach me caching" | 2 choices, one absurd | dropped (not a real check) |
| S2 cold "if it goes down" | 3 choices | dropped (no teaching intent) |
| Q12, P7 asked | 3 each | kept |

"No quiz" is enforced by the server for the question and the preferences, including flat and broken quiz lines. Unit tests cover conflicts ("quiz me … but no quiz on Kafka" → none), quoted phrases ("what does 'no quiz' mean" bans nothing), the question overriding a preference, negations that are not about quizzes ("I'm not sure, can you quiz me?" still asks), and direct factual, comparison, coding and debugging questions (no quiz).

## 8. Rendering

Web (real answers rendered by `libs/canvas-web` `Parts` on a local page, light and dark), `screenshots/01` to `09`: one sentence + 3D decline, comparison table, only code, Kafka simulator, quiz states, system design, minimal-text visual, Redis follow-ups, presentation change.

iOS (iPhone 15 Pro simulator, Expo Go, iOS 26.5), `screenshots/ios-01` to `ios-07`: a separate detached worktree at PR 72's head `1b33d8c` with this change's canvas-core files and a throwaway harness (never committed) showing the real mobile `Chat` and `Parts` with the shared `Session`, fed the recorded answers line by line. Separate Metro port and simulator; PR 72's branch, worktree and simulator unchanged. Verified: table and code scroll sideways, quiz wrong-answer state, simulator running and finished, dark mode, long chat scrolling.

Next.js workspace (D9b), `screenshots/web-ws-01` to `web-ws-04`: the real `/ui-v2/editor` page of this branch (local stack `--local --tutor --diagram-persistence`, `ARCHLOOM_UI_V2_PREVIEW=enabled`), signed in as the Clerk development Editor test account, synthetic project "AC01 synthetic chat d9b". Verified: one live streamed answer (CDN, 1 Gemini call, made by mistake before the Rehearse switch applied; disclosed), the simulator running (cache miss), Rehearse answers with the "Rehearsal sample" note, "no quiz" removing the sample quiz, the quiz wrong-answer state, dark theme, scrolling of a long answer in the workspace chat.

Signed-in iOS (D9a), `screenshots/ios-signed-01` to `ios-signed-03`: the real mobile app (no harness) from an isolated detached worktree at PR 72's head `1b33d8c` plus this change's tutor-service and canvas-core files, Expo Go on a separate Metro port (8090), local stack with canvas documents on (`ARCHLOOM_CANVAS_DOCUMENT=1`; without it the canvas route is absent and the app shows `load failed UNAVAILABLE`, which is what blocked the earlier attempt), Node 22 (Node 20 cannot load the Kafka native module, which the launcher reports only as the generic notification-preflight failure). Signed in as the Clerk development Editor test account; project opened, canvas loaded, chat streamed from the tutor service at 127.0.0.1:3004 through the authenticated mobile request path. Rehearse was on, so the service answered with the sample and made no provider call (`ai_usage` `attempts: 0` for both answers). Verified: "How does a CDN work? Don’t quiz me" (typographic apostrophe, typed on iOS): the sample streamed with its "Rehearsal sample" note and without its quiz; follow-up "Quiz me on it": the quiz is kept and its wrong-answer state works. PR 72's branch, worktree and simulator session were not changed.

Live provider on signed-in iOS (D9a, developer-authorized 2026-12-17 08:50Z, at most 3 calls), `screenshots/ios-live-01` to `ios-live-03`: same isolated app and account, a new board and chat, Rehearse off, tutor service built from revision `6230892` with `AI_PROVIDER_CALL_LIMIT=3` (checked in the tutor service before a request leaves; not browser interception). Three questions in one session:
1. "Quiz me on DNS. Ask exactly one question." → exactly one quiz (4 choices, DNS role); the correct choice shows its explanation.
2. "Give me another one, a little harder." → one new quiz (record type for IPv4), kept by the contextual follow-up rule (before the correction the gate removed it); the wrong-answer state works.
3. "Explain the answer more simply, but don’t quiz me." → a heading and two short paragraphs on the A record (it resolved "the answer" from the earlier turns), no quiz.
Observed, non-blocking: (a) the second quiz is not clearly harder than the first; (b) the mobile quiz explanation shows the model's `**A**` literally (the `why` text is not rendered as rich text on iOS); proposed for a later unit.

## 9. Teaching weaknesses (review)

| # | Weakness | Seen in | Assessment | Proposed remedy (not applied) |
|---|---|---|---|---|
| W1 | DNS simulator stops at the TLD server; the authoritative server and the answer back are missing | P1 | Incomplete, not wrong | Prompt: a process simulator covers the whole path to its result |
| W2 | Kafka simulator lights the same 2 boxes on every run, so the picture does not show which consumer gets which partition | Q11 | Results correct, visual misleading | Prompt: runs must differ in the nodes they light; consider per-consumer nodes |
| W3 | TCP "window drops back to 1" stated for any loss | P4 | True for a timeout; a triple duplicate ACK halves the window (fast recovery) | Prompt: name the loss signal |
| W4 | "Complete request lifecycle" answered with one 3-node flow | Q3 | Under-depth for "complete" / "in detail" | Prompt already asks for every stage; stronger wording |
| W5 | A cold "what if it goes down?" assumes a server instead of asking | S2 | Prompt says ask; the model did not | Server or prompt: when there are no turns and the question needs a referent, ask |

All five are prompt-level. Changing the prompt again needs a new live run to show the effect; that is a paid run and is not done without approval.

## 10. Automated checks

| Check | Result |
|---|---|
| tutor-service jest | PASS 70/70 (11 suites) |
| canvas-core jest | PASS 185/185 (22 suites) |
| tsc tutor-service, canvas-core | PASS |
| eslint tutor-service, canvas-core, canvas-web, next-app | 0 errors (existing warnings only) |
| CI (PR 73, `003c094`) | Secret scan, Quality checks, gate: PASS |
| Codex review round 1 (`003c094`) | 5 P2 findings, all fixed with regression tests: negated "don't quiz me"; flat quiz in any property order (and broken quiz lines) now gated; comparison, code, debugging and plain-fact questions get no unasked quiz even from a learner; any `turns` array (empty or invalid) replaces legacy `history`; heading-only detection independent of JSON spacing |
| Final acceptance corrections (developer review) | Typographic apostrophes ("don’t quiz me", "don’t test me", quoted ‘don’t quiz me’); continuation decided on what the learner was shown, so a filtered quiz cannot leave a heading-only answer; rehearsal enforces "no quiz" (R4), sample exception for R5 documented; spec branch metadata corrected. Regression tests in check-answer.spec.ts |
| Codex review round 3 (`a6ddc3c`, last automatic correction round, 3 of 3) | 1 P2 finding fixed with regression test: a document sent without a question is kept as a turn (as "Teach me this material, in its own words.") so its follow-up has context |
| Codex review round 2 (`cfe5f88`) | 1 P2 finding fixed with regression test: a no-quiz preference wins over a quiz-me preference in any order (the question still overrides both) |
| CI (PR 73, `c5f8361`) | Secret scan, Quality checks, Archloom CI gate: PASS |
| Codex review round 4 (`c5f8361`), not auto-corrected (budget 3 of 3 used) | P2: a contextual follow-up after "Quiz me on DNS", such as "Give me another one" or "Make those harder", matches neither the quiz request nor the learner rule, so the gate removes the quiz the model writes for it; a quiz-only reply then shows the generic failure. Proposed correction (not applied): decide the quiz choice from the recent turns too (the last learner question that asked for a quiz carries over), the current question's "no quiz" still wins; multi-turn regression test. P1: D9a needs the live tutor on signed-in iOS |
| Developer-authorized correction (`6230892`, 2026-12-17 08:50Z; separate from the automatic loop, which stays at 3 of 3) | P2 fixed: a question that only continues a quiz ("give me another one", "make those questions harder") inherits the quiz request it continues, through a chain of continuations; a current "no quiz" always wins; a new topic, a no-quiz turn in between, invalid turns or a new chat inherit nothing. Tests: the 5 developer cases plus chain, preference, plain-answer and handler cases; a mutation check (continuation disabled) fails them. P1 closed by the live iOS run (section 8). Also added: `AI_PROVIDER_CALL_LIMIT` (opt-in cap on provider calls per process, continuations and retries included, checked before a request leaves, fails closed on a bad value; unset = no cap) with tests |
| Checks on `6230892` | tutor-service jest 70/70 (11 suites), canvas-core jest 185/185, Nx typecheck + lint tutor-service and canvas-core: 4/4 succeeded (lint 0 errors, existing warnings), task policy: STRICT confirmed |

Run jest and tsc with Node 22 (`.nvmrc`); Node 20 cannot load the jest TypeScript configs.

## 11. Acceptance matrix

| DoD | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| D1 | Root cause with file references | Code + baseline transcripts | Section 1 | PASS |
| D2 | Average ≥ 4/5, no critical errors | Agent-scored transcripts | 2.6 → 4.4; 0 critical | PASS (agent-scored; human evaluation NOT RUN) |
| D3 | Explicit instructions followed | Live checks | Section 3 | PASS |
| D4 | ≥ 10 presentation tests incl. follow-ups | Live checks | 13/13 | PASS |
| D5 | Interactive controls work and are accurate | Chrome replay + iOS taps + review | evidence json; W1–W3 simplifications | PASS (with documented simplifications) |
| D6 | "No quiz" always respected; quiz by intent and preferences | Unit tests + replay | 2/36 and 0/6 unasked | PASS |
| D6a | Turn contract | Unit tests | Section 7 | PASS |
| D6b | Bracket cleanup safety | Unit tests (code, cells, lists, `]0, 1]`, `}}`) | check-answer.spec | PASS |
| D6c | Second call bounded, cancellable, accounted | Unit tests + code reading | spec R11 | PASS |
| D7 | Conversation context, isolation | Live | Section 7 | PASS (W5 open) |
| D8 | Web rendering light/dark | Screenshots | 01–09 | PASS (component page) |
| D9 | iOS rendering + interactions, recorded answers | Simulator | ios-01–07 | PASS |
| D9a | Full signed-in iOS against live tutor | Simulator, real app, signed in, live Gemini | ios-signed-01–03, ios-live-01–03, `ai_usage` log (3 calls) | PASS: authentication, streaming, quiz rendering and interaction, contextual follow-up, quiz prohibition |
| D9b | Next.js workspace page | Browser, signed in, `/ui-v2/editor` | web-ws-01–04 | PASS |
| D10 | Latency and tokens | Live measurements | Section 6 | PASS for total time and output; first byte REGRESSED (+712 ms), provisionally accepted by the developer 2026-12-17 07:14Z; no fresh measurement after whole-line filtering |
| D11 | Tests, typecheck, lint, Nx affected, CI | Commands, CI | Section 10 | PASS |
| D12 | Independent review, bounded corrections | Codex via pipeline | Section 10, PR 73 | Round 4 P2 fixed under separate developer authorization; final-revision review: see PR 73 |

Transcripts: [transcripts/baseline.md](transcripts/baseline.md), [transcripts/final.md](transcripts/final.md).

## 12. Provider calls and operational incident

| When (2026-12-17) | Where | Calls | Authorized | Usage record |
|---|---|---|---|---|
| Live evaluation runs (sections 3–6) | tutor-service, scripted | one per recorded answer (section 4: baseline and after runs, baseline run twice after a rate limit); exact per-call total not kept | Yes (developer-approved paid runs) | run output |
| First D9b workspace run | web workspace → tutor-service | 1 (`answer`, 200, 1082 ms to response head) | **No: incident** | `ai_usage` log |
| D9a live iOS (08:50Z authorization, cap 3) | iOS app → tutor-service | 3 (`answer`, 200; 2265, 2663, 5171 ms to response head; operations 2496, 2811, 5450 ms), 0 continuations, 0 retries, 0 refused by the cap | Yes | `ai_usage` log |

Tokens are not available: the provider does not report usage on streamed replies and the `ai_usage` record has no token counts for them. No other provider call was made, and no further web provider call after the incident.

**Incident (unauthorized provider call).** During the first D9b workspace run one real Gemini call was made while only rehearsal answers were authorized for that step. Cause: the guard relied on the page (the Rehearse switch and browser-level fetch interception), and the page had captured `fetch` before the interception applied, so the request reached the tutor service as a live question. Impact: 1 paid call, a synthetic question, no data beyond the synthetic project. Disclosed to the developer at the time. Corrective action: paid verification is now bounded in the tutor service itself (`AI_PROVIDER_CALL_LIMIT`, checked before a request leaves, continuations and retries included), and the authorized iOS run used it; the D9b checks after the incident ran in Rehearse mode only.

