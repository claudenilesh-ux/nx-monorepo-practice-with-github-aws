# V2.03 Unit 03 — tutor-service

- Parent: `overview.md` (APPROVED 2026-12-07), unit 03 row; decisions G1 (verified Clerk session **plus** project WRITE through the Project Service) and G2 (Groq free tier, local development only, no paid calls; tests use a mocked provider).
- Depends on: unit 01 (`canvas-core`), unit 02 (done).
- Status: **APPROVED** (developer, 2026-12-07): T1 extract `libs/service-auth`, T2 keep rehearsal, T3 in-memory per-user limit, T4 project-scoped routes. **IMPLEMENTED** 2026-12-07; runtime identity checks (D4, D7) blocked by local environment, see Acceptance.
- Amendment **G2-A (Gemini provider): APPROVED 2026-12-08** (developer: "Approve with V1"): A1-A7 as written, voice V1.

## Objective

Move the magic-canvas AI endpoints out of the Next.js app into their own Express microservice. That service:

- accepts only a signed-in Archloom user who may **edit** the project the board belongs to;
- keeps the AI key on the server;
- reuses the Diagram Service's proven auth pattern instead of inventing a new one.

The browser (unit 04) and mobile (unit 08) call it through one typed client lib.

## What moves, from where (no duplicates)

| Magic-canvas source | Becomes | Notes |
|---|---|---|
| `libs/server/src/{lesson,answer,studio,reference,speech,transcribe,rehearsal,key}.ts` | `apps/tutor-service/src/ai/*` | Fetch-style handlers `(Request) => Promise<Response>`, kept as they are apart from the key changes below |
| `apps/web/app/api/*/route.ts` (6 Next route files, 3 lines each) | Express routes in `apps/tutor-service/src/routes.ts` | The Next app gets **no** AI routes |
| `libs/server/src/samples.ts` | Already in `canvas-core` (unit 01) | — |
| `scripts/check-{answer,creative,design,film,key,lesson,studio}.ts` | `apps/tutor-service/src/**/*.spec.ts` | Every assertion kept, same method as unit 01. Calls to the real model stay opt-in (`TUTOR_LIVE_CHECKS=1`) and are never part of `nx test` |

**Removed** (G2: one server key, no learner keys): the `x-llm-key`, `x-llm-provider` and `x-llm-model` headers, and the "own key" branches in `key.ts` (`llm()` always returns the app's provider). The `PROVIDERS` list in `canvas-core/providers.ts` loses its only web user (the dropped Sidebar). It stays only if `key.ts` still needs `Need`/`KEY`. Otherwise it is deleted in this unit, and the user-facing messages that say "add your own API key in Settings" are rewritten.

## Service shape

```
apps/tutor-service/            (Express 5, same layout and targets as diagram-service: build=tsc, serve, test, lint, typecheck)
  src/main.ts                  listen 127.0.0.1:3004, graceful shutdown
  src/config.ts                load + validate .env.local (process vars win; errors name the variable, never its value)
  src/service.ts               app: x-powered-by off, GET /health, routes
  src/routes.ts                POST /api/v1/projects/:projectId/tutor/{lesson,answer,icons,reference,speech,transcribe}
  src/fetch-bridge.ts          Express req -> Fetch Request (bounded body, abort on client close); Response -> streamed reply
  src/ai/*                     the handlers above
  .env.example                 placeholders only; .env.local never committed
```

Per request, in order:

1. CORS: exactly the frontend origin; `OPTIONS` answered with 204.
2. `Cache-Control: no-store`.
3. Bearer Clerk session (`userGuard`).
4. Project WRITE check (`projectAccess('WRITE', resolveTutorAccess)`).
5. Size check by route.
6. Per-user rate limit (T3).
7. Handler.
8. Streamed NDJSON (lesson, answer) or JSON/audio.

Error bodies use the Diagram Service shape `{ error: { code, message } }` for auth, access and size failures. Handler errors keep their existing `{ error: "<learner-readable text>" }`, which the canvas client already shows.

| Route | Body limit | Why |
|---|---|---|
| lesson | 5 MB | picture ≤ 4 000 000 chars (handler check) + board + material |
| reference | 5 MB | 3 frames × 1.5 MB (handler check) |
| transcribe | 10.5 MB, multipart | voice clip ≤ 10 MB (handler check) |
| answer | 64 KB | question 500 + material 12 000 + history |
| icons | 16 KB | ≤ 6 cards of short text |
| speech | 4 KB | ≤ 200 characters |

Anything larger gets `413 PAYLOAD_TOO_LARGE` before the handler reads it.

## Authorization (G1) — contract extension

A **separate service identity**, following the existing rule in `libs/diagram-access`: "own issuer, subject, scope and key pair".

- **`libs/diagram-access`**
  - Generalise the private `signClaims`/`verifyClaims` over an identity `{ iss, sub, scope }`.
  - Add `TUTOR_RESOLVE_PATH = '/internal/v1/tutor-access/resolve'`, `signTutorToken` and `verifyTutorToken`, with issuer `archloom-tutor-service`, subject `tutor-service`, scope `tutor:resolve`, and the same 60 s RS256 rules. The action is always `WRITE`.
  - The diagram tokens stay byte-for-byte the same, and their existing specs prove it.
- **Project Service (`apps/express-api`), additive only**
  - Mount `/internal/v1/tutor-access` using the existing router logic (loopback or TLS only, token verified before the body is read, 1 KB JSON, request echo, `permits`).
  - Verify with `verifyTutorToken`.
  - Keys come from a new `TUTOR_SERVICE_PUBLIC_KEYS`. It must not repeat a Diagram or Notification key, and reserved `isolated-test-` / `local-development-` key IDs are refused (those carry persistence meaning; tutor writes nothing).
  - The role comes from the existing `getAccessibleProject`. If `TUTOR_SERVICE_PUBLIC_KEYS` is empty, every call is rejected (the same as diagram keys today).
  - No change to existing routes, models or migrations.
- **tutor-service** signs with `TUTOR_SIGNING_KEY` / `TUTOR_SIGNING_KEY_ID`. It asks on every call: no cache, no retry, a 2 s deadline, exactly as `resolveDiagramAccess` does.
- **Outcomes**

  | Caller | Result |
  |---|---|
  | No or invalid session | 401 `UNAUTHORIZED` |
  | Viewer | 403 `FORBIDDEN` |
  | Outsider or unknown project | 404 `PROJECT_NOT_FOUND` |
  | Project Service down | 503 `ACCESS_UNAVAILABLE` |
  | Owner / Editor | handler runs |

## Configuration (`apps/tutor-service/.env.example`)

`PORT=3004`, `TUTOR_CORS_ORIGIN=http://localhost:3000`, `TUTOR_CLERK_PUBLISHABLE_KEY=`, `TUTOR_CLERK_SECRET_KEY=`, `TUTOR_ACCESS_URL=http://[::1]:3001/internal/v1/tutor-access/resolve`, `TUTOR_SIGNING_KEY_ID=`, `TUTOR_SIGNING_KEY=`, `LLM_API_KEY=` (Groq, developer's own, local only), and `LLM_BASE_URL` / `LLM_MODEL` / `LLM_VISION_MODEL` / `LLM_STT_MODEL` / `LLM_TTS_MODEL` (optional, defaults as in magic-canvas).

Config validation follows `diagram-service/access-config.ts`: loopback-only access URL, matching Clerk key pair, exact origin.

**No production mode.** At startup the service refuses `NODE_ENV=production` and any `LLM_BASE_URL` other than Groq's. This makes "Groq free tier, local only" a startup rule rather than just a convention.

## `libs/tutor-api` (new, `scope:tutor`, `type:api`, platform-free)

- Request and response types for the six routes, plus the error shapes.
- `tutorClient({ baseUrl, projectId, getToken })` returns a `fetch`-compatible function. It rewrites the canvas's endpoint paths to `${baseUrl}/api/v1/projects/${projectId}/tutor/<op>` and adds `Authorization: Bearer <Clerk token>`.
- This is what unit 04 passes as `<Tutor fetch={…}>`. It is shared with React Native: only `fetch` and URL APIs, no DOM, no Clerk SDK (the host supplies `getToken`).
- Jest spec: path mapping, header added, the host's other headers kept, no token means no request.

## Launcher

`tools/dev-archloom.cjs` gains `--tutor` (with `--local` only). It builds and serves `tutor-service` on 127.0.0.1:3004 and gives the frontend `NEXT_PUBLIC_TUTOR_API_URL=http://localhost:3004`.

The preflight checks four things: the ports, the access URL, the origin, and that the Clerk instance matches the stack. It names variables only, never values. Without the flag, the stack is unchanged.

## Decisions (approved 2026-12-07 as recommended)

| ID | Question | Recommendation |
|---|---|---|
| T1 | `userGuard`, `projectAccess`, `fail` and the resolve client live inside `apps/diagram-service`. tutor-service needs the same code. | **Extract** them into a new `libs/service-auth` (`scope:shared`, `type:server`), parameterised by the token signer and path. Switch diagram-service to import it, with its existing spec suite passing **unchanged** as proof of no behaviour change. This edits an accepted app, but only its imports. The alternative is a second copy in tutor-service, which this feature promised not to make. |
| T2 | Rehearsal (canned lesson/answer, no AI call; `rehearse: true`, blocked when `NODE_ENV=production`) | **Keep.** It lets acceptance runs and the Owner/Editor/Viewer flows in unit 06 work without spending Groq quota. Still behind the full auth chain. |
| T3 | Rate limiting | **Per user, in memory**: 10 lesson/answer requests a minute and 60 for the light routes. Over the limit returns `429 RATE_LIMITED` with `Retry-After`. Not Redis: the service runs as one local process, and Feature 12B's Redis limiter can be adopted when it is deployed (out of scope, G2). |
| T4 | Route shape | `POST /api/v1/projects/:projectId/tutor/<op>`. The project sits in the path, as in the Diagram Service, so the access check binds to it. |

### Production gate (developer, 2026-12-07)

T3's in-memory limiter is approved **for local development only**. Before tutor-service is exposed in any shared or production environment, three things are mandatory, each under its own approved spec:
- distributed rate limiting (Redis);
- concurrent-request limits per user and per service;
- usage controls (quotas and cost caps).

## Out of scope

The UI and its wiring (unit 04), board persistence (unit 05), deployment, paid providers, learner-owned keys, Redis, and any change to existing Project Service routes, Prisma models or migrations.

## Amendment G2-A — Gemini as a second provider (APPROVED 2026-12-08, voice V1)

**Why.** The developer wants to run the real-AI check (U03-D7) with a Google Gemini API key instead of a Groq key. G2 (overview, approved 2026-12-07) allows Groq only: `config.ts` refuses any `LLM_BASE_URL` but Groq's, and `key.ts` defaults to Groq models. A Gemini key in `LLM_API_KEY` today would be sent **to Groq** on the first tutor request. This amendment changes G2; until it is approved, D7 runs only with a Groq key.

**Source.** Google's OpenAI-compatibility page (`aistudio.google.com/docs/openai`, read 2026-12-08, no update date shown). It documents chat completions with streaming, image input as base64 `data:` URLs (`image_url`), audio input in chat (`input_audio`, wav), `reasoning_effort` (`minimal`/`low`/`medium`/`high`; reasoning cannot be turned off for Gemini 3 and 4 models), `Authorization: Bearer <key>`, and base URL `https://generativelanguage.googleapis.com/v1beta/openai/`. It does **not** document `/audio/transcriptions`, `/audio/speech`, `max_completion_tokens`, which status a bad key returns, or free-tier limits for Flash models (those are per project, in AI Studio).

### Proposed change

| ID | Change | Recommendation |
|---|---|---|
| A1 | **Provider choice.** New `LLM_PROVIDER=groq\|gemini` (default `groq`). The base URL comes from the provider; `LLM_BASE_URL` stays accepted only if it equals that provider's URL. | One enum, two fixed URLs, no free-form endpoint. G2's intent (no arbitrary endpoints, local only) is kept. |
| A2 | **Key/provider guard.** At startup, refuse `LLM_PROVIDER=groq` with a key that does not start with `gsk_`, and refuse `LLM_PROVIDER=gemini` with a key that does. The error names the variables, never the value. | Catches exactly today's mistake: a key is never sent to the other company. |
| A3 | **Models.** Gemini has no built-in default: `LLM_MODEL` is required when `LLM_PROVIDER=gemini`; `LLM_VISION_MODEL` defaults to `LLM_MODEL`. The developer picks the ID from AI Studio (the docs page names model families, not stable IDs). | No guessed model ID in code. |
| A4 | **Request shape.** For Gemini: `max_tokens` (the `Llm.tokens` field already supports it) instead of `max_completion_tokens`; no Groq `extras` (`gpt-oss` / `qwen` fields); `reasoning_effort: "low"` to keep latency and quota down. Streaming (`answer`), lesson JSON and vision (`lesson`, `reference`, `studio`) keep the OpenAI chat format unchanged. | Smallest change: `llm()` and `extras()` in `key.ts`; route code unchanged. |
| A5 | **Voice routes** (`speech` = TTS at `/audio/speech`, `transcribe` = STT at `/audio/transcriptions`). Neither is documented for Gemini's compatible endpoint. | **V1 (recommended):** with `gemini`, both answer `503 { error: "Voice isn't available with the Gemini provider." }` and make no provider call; typing still works. V2: keep Groq for voice with a second key (`LLM_VOICE_API_KEY`); more config. V3: STT through chat `input_audio` and TTS through Gemini's native API; new provider code, separate spec. |
| A6 | **Errors.** `refusal()` today treats only 401 as "not connected". Google's bad-key status is not documented: add 400/403 whose message mentions an API key to the same "not connected" answer, and keep 429 handling. `studio.ts`'s smaller-model retry on 429 stays Groq-only. | The real status codes are recorded during the D7 run and the mapping is corrected if they differ. |
| A7 | **Data and cost.** Requests carry the learner's question, board content and any attached picture. Google's terms for **unpaid** Gemini API use may allow Google to use prompts to improve its products (developer to confirm current terms). Use test accounts and synthetic boards only; no paid tier, no billing on the key's project. | Same as G2: local development only, free tier, no production. |

Unchanged: G1 auth chain (Clerk session + project WRITE), T2 rehearsal, T3 per-user limits (10 heavy / 60 light per minute), T4 routes, the production gate, `NODE_ENV=production` refusal, and "learners never send keys". `libs/tutor-api`, the frontend and the launcher need no change (the launcher preflight may print `LLM_PROVIDER`, never the key).

### Files

`apps/tutor-service/src/config.ts` (A1-A3), `apps/tutor-service/src/ai/key.ts` (A4, A6), `speech.ts` and `transcribe.ts` (A5 guard at the top), `.env.example` (new variable, placeholders only), `config.spec.ts` and a new `key.spec.ts` (mocked `fetch`, no network). Overview G2 row gets a pointer to this amendment.

### Acceptance (added rows)

| ID | Requirement | Method |
|---|---|---|
| U03-D11 | `gemini` without `LLM_MODEL` refused; `groq` + non-`gsk_` key refused; `gemini` + `gsk_` key refused; foreign `LLM_BASE_URL` refused; errors name variables only | `config.spec.ts` |
| U03-D12 | With `gemini`: requests go to the Gemini base URL with `Bearer` auth, `max_tokens`, `reasoning_effort: "low"`, no Groq extras; with `groq`: requests unchanged (existing checks pass) | `key.spec.ts` + existing suites, mocked `fetch` |
| U03-D13 | With `gemini`: `speech` and `transcribe` answer 503 with no provider call | `routes.spec.ts` |
| U03-D7 (re-scoped) | One real lesson and one streamed answer as an Editor on the live stack, with the provider the developer configured; board saves; observed error status for a refused call recorded | Browser (CDP) + network log, disposable project deleted after |

**Results (2026-12-08):** implemented in `config.ts`, `ai/key.ts`, `ai/speech.ts`, `ai/transcribe.ts`, `.env.example`. U03-D11 PASS (`config.spec.ts`: 7 refusals incl. a Gemini key on Groq and `LLM_PROVIDER=toString`, no key text in errors). U03-D12 PASS (`routes.spec.ts`: Gemini URL, Bearer, `max_tokens`, `reasoning_effort: "low"`, no Groq fields; Groq unchanged). U03-D13 PASS (`speech`, `transcribe` 503 with no provider call). tutor-service 29/29, lint 0 errors, typecheck and build pass. Also: `jest.config.cts` now drops every `LLM_*` variable, because Nx loads `.env.local` into test tasks (the real key and provider leaked into specs). Google's bad-key status still unobserved (the key was valid); a wrong model returns 404 with Google's message. A6 observed 2026-12-08 with a deliberately invalid key: HTTP 400 `INVALID_ARGUMENT` "Please pass a valid API key"; `refusal()` already maps it to "not connected", mapping unchanged; pinned by `ai/key.spec.ts` (4 cases); tutor-service 33/33.

### Open questions for the developer

- Q1: A5 — **V1** (developer, 2026-12-08).
- Q2: A7 — accepted with the amendment: test accounts and synthetic boards only.
- Q3: model ID — open; chosen from the key's own `GET /models` list or by the developer.

## Acceptance

Recorded 2026-12-07 on `feature/magic-canvas-integration` (uncommitted). Provider calls are mocked; no Groq call was made.

| ID | Requirement | Method | Evidence | Status |
|---|---|---|---|---|
| U03-D1 | Moved checks pass with a mocked provider | `nx test tutor-service` | 8 suites, 24 tests: 6 moved checks (answer, creative, design, film, lesson, studio) + `routes.spec.ts` (8) + `config.spec.ts` (10). `check-key` replaced by the routes spec: `x-llm-key`/`-provider`/`-model` are ignored and the provider sees only `Bearer <server key>` at Groq | PASS |
| U03-D2 | Diagram tokens unchanged; tutor tokens a separate identity | `nx test diagram-service` | 16 suites, 372 passed, 55 skipped (DB integration); `service-token.spec.ts` unchanged; `tutor-token.spec.ts` 4/4 (WRITE only, cross-path refusal both ways) | PASS |
| U03-D3 | Project Service tutor route | `nx test express-api` | `tutor-access.spec.ts` 12/12; existing diagram-access specs pass; 214 passed, 21 skipped. 5 integration suites (outbox-publisher, lookup-limit, 3 Redis) fail to load without `apps/express-api/.env.local`, Postgres and Redis: environment, files not touched by this unit | PASS (unit); integration BLOCKED (env) |
| U03-D4 | Running service vs real Project Service + Clerk dev: 401 / 404 / 403 / rehearsed lesson | `curl` per identity | 2026-12-08 on the live stack with real Clerk sessions on a disposable project: no token 401 `UNAUTHORIZED`; Owner rehearsed `answer` 200 (25 lines) and `lesson` 200 (5 lines); Viewer `answer` 403 `FORBIDDEN` (also from the UI Retry before the fix). Non-member (Outsider, authorised 2026-12-08): `answer`, `lesson`, project detail, board, chat and diagram all 404 `PROJECT_NOT_FOUND`, the same response as a nonexistent project; Owner control 200; V1 and V2 routes show "You don't have access to this workspace" | PASS |
| U03-D5 | Body limit 413 before handler; 429 with `Retry-After` | Spec + `curl` | `routes.spec.ts`: 5 KB to `speech` gives 413 with no provider call; 11th heavy call gives 429 `RATE_LIMITED` with `Retry-After`, other user and light bucket unaffected. `curl` part waits on D4 | PASS (spec) |
| U03-D6 | Refuses production, non-Groq base URL, missing/invalid variable (named, no value) | Spec | `config.spec.ts` 10/10 | PASS |
| U03-D7 | One real Groq lesson as an Editor | Manual | 2026-12-08 under G2-A with `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-3.5-flash-lite` (first choice `gemini-2.5-flash` refused by Google: 404 "no longer available to new users", shown to the learner as the provider's message). Editor in a CDP-driven Chrome, real Clerk session, disposable project: `answer` 200 in 6.4 s (rich parts: steps, cards, quick check), `lesson` 200 in 12.2 s, "How DNS Works" drawn on the board (6 cards, 9 steps), board saved (revision 4, read back by the Owner), private chat saved (Owner's chat stays empty). Found and fixed during the run: card icons clipped mid-emoji (lone surrogate) made the chat save fail 503 forever (see Unit 05 note). Project deleted from the UI afterwards: 204, boards/receipts 0, tombstone, recreate 404 | PASS |
| U03-D8 | `tutor-api` maps paths and adds the bearer token | `nx test tutor-api` | 4/4: six paths mapped, host headers and body kept, token only to `baseUrl`, no request when signed out or for a non-tutor path | PASS |
| U03-D9 | diagram-service full suite after T1 extraction | `nx test diagram-service` | As D2 (baseline 368 + 4 new) | PASS |
| U03-D10 | Lint, typecheck, build; launcher unchanged without `--tutor` | `nx run-many -t lint,typecheck,test` (9 projects); `nx run tutor-service:build`; launcher | Lint 0 errors (warnings only, ported code); typecheck pass; build pass. Launcher: `node --check` OK, `--tutor` without `--local` and with `--live-email` refused, `archloom:status` runs; the preflight's TS config load verified. Full `--local --tutor` start waits on D4 | PASS (static); start BLOCKED |

### To unblock D4, D5 (curl), D7 and the `--local --tutor` start

1. Copy `apps/tutor-service/.env.example` to `.env.local`; fill the Clerk dev keys (same instance as express-api), a new RSA pair (`TUTOR_SIGNING_KEY_ID` e.g. `tutor-dev-1`) and, for D7, `LLM_API_KEY` (Groq).
2. Add the public half to `apps/express-api/.env.local` as `TUTOR_SERVICE_PUBLIC_KEYS={"tutor-dev-1":"-----BEGIN PUBLIC KEY-----..."}`.
3. Start Docker, then `npm run dev:archloom -- --local --tutor`.
