# Feature AC — Adaptive AI chat answers

## Specification metadata

- Feature ID / execution unit: AC.01 (single unit)
- Directory: `docs/context/feature-specs/adaptive-chat/`
- Descriptive filename: `01-adaptive-chat-answers.spec.md`; companion report `evaluation-report.md` (existing name kept)
- Integration branch / base SHA: `dev` / `e34f1bc`
- Feature branch: `feature/adaptive-chat-answers` (draft PR 73 to `dev`)
- Status: **APPROVED with amendments** (developer, project thread, 2026-12-17 06:24Z). Final scoped acceptance: **ACCEPTED** at `5869cbd` (developer, 2026-12-17 09:20Z); limitations recorded as future improvements in the progress tracker. Retrospective: written after implementation and accepted as a documented one-time deviation; future features get spec approval before implementation.
- Approval reference: AC.01 Specification Approval, amendments 1–8 (incorporated below)

## Objective

Chat answers fit the question instead of one fixed lesson template, on web and mobile, without new LLM calls, new dependencies or changes to auth, privacy, grounding, usage controls, canvas or visual-story generation.

## Dependencies

Tutor service `/answer` route, canvas-core `Session` and answer parts, canvas-web `Parts` (web) and `apps/mobile/src/parts.tsx` (mobile, PR 72, read only).

## Requirements

| ID | Requirement |
|---|---|
| R1 | The model chooses the shape of each answer (paragraphs, headings, list, table, flow, bars, cards, sim, code, note, quiz). No mandatory "Lesson" title, section arc, analogy, diagram, closing summary or follow-up. |
| R2 | Explicit instructions win: length ("one sentence", "briefly", "in detail"), "only code", "no examples", "no quiz", audience. |
| R3 | Presentation requests are honoured, also as follow-ups: interactive/simulate → sim; diagram → flow; table → table; quiz → several quizzes; visual minimum text; code only; without diagrams; unsupported forms (3D, video) declined in one sentence with the closest part. |
| R4 | "No quiz" (in the question or the learner's preferences) is always respected, by a deterministic server rule, not prompt text alone. Straight and typographic apostrophes read the same ("don't", "don’t"). Applies to the rehearsal sample too. Sample-mode exception: the rehearsal answer is a fixed demo of every part kind, so R5's unasked-quiz rule does not remove its quiz; an explicit "no quiz" still does. |
| R5 | Quiz use follows teaching intent and the learner's preferences. Asked ("quiz me", "test me", "give me a quiz", practice questions, a quiz preference): every quiz kept. Not asked: a quiz is kept only when the learner is learning the topic (beginner, child, "teach me", studying, in the question or preferences) and it is a real check (3 or more choices is a minimum, not proof of quality). Direct factual, coding, comparison and debugging questions get no unsolicited quiz. Quoted text ("what does 'no quiz' mean") is a topic, not an instruction. The current question overrides standing preferences; within one text, "no quiz" wins. Contextual follow-up (developer-authorized correction of Codex round 4, 2026-12-17): a question that only continues a quiz ("give me another one", "make those questions harder") inherits the quiz request of the earlier question it continues, through a chain of such continuations; a "no quiz" in the current question always wins, and a new topic, a no-quiz turn in between or a new chat inherits nothing. A continued request is current intent, so it also overrides standing preferences. |
| R6 | Follow-ups carry the last 4 question/answer turns so "more simply", "senior perspective", "it" continue the conversation. A new chat carries none. Contract: `turns` must be an array; only the last 4 entries are read; an entry counts only with a string `q` and `a`; whitespace collapsed (no injected line breaks); `q` clipped to 300 and `a` to 1,300 characters (at most about 6.5k characters of context); anything else is ignored. Earlier answers come from the client and are treated as context, never as instructions (stated in the prompt; the current question is always last). Older clients sending `history` (questions only) keep working; `turns` replaces `history` when both are sent. |
| R7 | Rehearsal (development canned reply, no AI call) says it is a sample. |
| R8 | Simulator content is part of the reply text used for follow-ups and copy. Flat quiz objects are accepted. Stray JSON brackets are removed only from a quiz explanation, and only a run of 2 or more `]`/`}` followed by a space and a capital letter; code lines, table cells, list items and all other text are never changed (so `}}`, `]0, 1]`, `]);` stay intact). |
| R9 | Shared by web and mobile through the one `/answer` route and canvas-core; streaming, cancel, retries and usage logging unchanged. One provider call per answer; a bounded second call (R11) only when a reply stops after a heading. |
| R11 | Second call for an incomplete answer: made at most once, only when the learner was shown no line other than headings (a complete one-sentence or code-only answer never triggers it). Lines removed by the quiz gate do not count as shown, so a heading left alone after its quiz was filtered, or a reply that was only a removed quiz, gets the same single continuation; no empty assistant turn is sent. It uses the same request's abort signal, so a client that leaves cancels it, and a call is never started after abort. It goes through the same `provider()` wrapper, so it is logged as its own `ai_usage` record (attempt 2, outcome, latency; streamed replies report no tokens). If it fails or is refused, the stream ends with what already arrived and nothing is retried. Pre-existing behaviour, narrowed by this change (before: triggered by any reply under 4 lines, which padded short answers). |
| R10 | Visual-story generation stays user-triggered (button), never automatic. |

## API and data contracts

Request: unchanged fields plus `turns: {q, a}[]` (up to 4, clipped server side). Older clients sending `history` (questions only) still work. Response: JSON Lines of parts, now emitted as whole lines (needed for R4/R5). Part schema unchanged.

## Implementation scope

`apps/tutor-service/src/ai/answer.ts`, `apps/tutor-service/src/ai/rehearsal.ts`, `apps/tutor-service/src/ai/check-answer.spec.ts`, `libs/canvas-core/src/lib/session.ts`, `libs/canvas-core/src/lib/answer.ts`, eval harness `apps/tutor-service/eval/`, docs in this directory.

## Out of scope

Renderer redesign, new part kinds, 3D/video, advanced parameter-driven interactive panels (sliders, inputs, live parameters: not implemented; the simulator plays fixed runs; a separate potential feature), provider or model change, mobile code changes, PR 72, production deployment, LLM-as-judge automation.

## Test targets

Unit: `check-answer.spec.ts` (prompt/parser agreement, turns contract, continuation, quiz rule incl. conflicts, quotes and preferences, bracket cleanup safety). Live (approved, paid): 16 fixed + 6 unseen + 11 presentation + 3 follow-up presentation + 6-turn conversation + 2 isolation questions, baseline and after. Browser: rendered real answers, interactive controls. iOS: same answers in the mobile chat.

## Definition of Done

| ID | Requirement | Verification method |
|---|---|---|
| D1 | Root cause identified with file references | Code + baseline transcripts |
| D2 | Average score ≥ 4/5, no critical errors | Before/after scored transcripts |
| D3 | Explicit instructions followed (R2) | Live checks |
| D4 | ≥ 10 presentation-instruction tests pass, incl. follow-up changes (R3) | Live checks |
| D5 | Interactive sims and quizzes work and are technically accurate | Browser interaction + review |
| D6 | "No quiz" always respected; quiz use by intent and preferences (R4, R5) | Unit tests + replay of recorded answers |
| D6a | Turn contract bounded, validated, backward compatible, untrusted (R6) | Unit tests |
| D6b | Bracket cleanup never alters code, math or structured text (R8) | Unit tests |
| D6c | Second call bounded, cancellable, accounted (R11) | Unit tests + code reading |
| D7 | Conversation context and session isolation (R6) | Live 6-turn + cold questions |
| D8 | Web rendering light/dark | Screenshots |
| D9 | iOS rendering light/dark, interactions with recorded answers | Simulator, isolated from PR 72 |
| D9a | Full signed-in iOS app against a live tutor service | Demonstrated (report section 8; 3 authorized live calls) |
| D9b | Next.js workspace page (streaming, scroll) | Demonstrated (report section 8) |
| D10 | Latency and token cost not worse in total | Measured |
| D11 | Tests, typecheck, lint, Nx affected, CI | Commands, CI |
| D12 | Independent review, bounded corrections | Review record |

## Deviations from the original request

1. Spec written after implementation (approval skipped); this document is for review.
2. Scores are Claude's judgment of real transcripts, not a human rating.
3. The quiz rule (R4, R5), the turn-contract hardening (R6) and the bracket cleanup (R8) were added after the live runs; verified by unit tests and by replaying the recorded real answers, not by a new paid run (a fresh live run needs separate approval).
4. iOS verified with the real mobile chat UI and shared Session fed the recorded real answers, in a separate worktree and simulator; not the full signed-in app against a live tutor service.
5. Token counts are character estimates (÷4), not provider usage metadata.
