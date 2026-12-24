# Archloom

Ask a question, get a clear lesson, and turn it into an animated visual story you can play, edit, share and export. Archloom runs on the web and on iPhone, from one Nx monorepo.

![A story about how a Transformer reads, playing in the Studio](docs/screenshots/web-story-playing.webp)

## Product tour

These are captures of the running app on a local development stack, taken on 24 December 2026 with a test account and sample projects. The AI answers and stories shown are saved sample content, so no model was called for them. Open any image to see it full size.

### Short videos

Five silent screen recordings of the app. Select a title to play it on GitHub.

| Video | What it shows |
|---|---|
| [Create a story](docs/videos/web-create-story.mp4) | A one-line idea becomes an illustrated story in the Studio |
| [Play a story](docs/videos/web-story-playing.mp4) | A longer story about how a Transformer reads, with captions |
| [Try the chat playground](docs/videos/web-chat-playground.mp4) | The same file requested twice: a cache miss, then a cache hit |
| [Design a character](docs/videos/web-character.mp4) | Change hair and clothes, try feelings, play speech, export the code |
| [Play a story on iPhone](docs/videos/ios-story-playing.mp4) | The first four scenes of the Transformer story in the native app |

### 1. Sign in without a password

An emailed six-digit code on web and iPhone, and Google on the web.

| Light | Dark |
|---|---|
| ![Sign-in page, light](docs/screenshots/web-sign-in-light.webp) | ![Sign-in page, dark](docs/screenshots/web-sign-in-dark.webp) |

### 2. Start from Home

Your projects and one Ask bar that takes text, a picture, a document or your voice.

| Light | Dark |
|---|---|
| ![Home, light](docs/screenshots/web-home-light.webp) | ![Home, dark](docs/screenshots/web-home-dark.webp) |

### 3. Learn in chat

Answers are structured lessons with diagrams, comparisons, code and callouts. Some include a playground you can run, and a quick check tests what you learned.

| Lesson with a diagram | Quick check |
|---|---|
| ![Lesson in chat with an architecture diagram](docs/screenshots/web-chat-light.webp) | ![Quick check with the right answer marked](docs/screenshots/web-quick-check-light.webp) |

| Lesson, dark | Playground after a second request |
|---|---|
| ![Lesson in chat, dark](docs/screenshots/web-chat-dark.webp) | ![CDN playground showing a cache hit](docs/screenshots/web-simulator-light.webp) |

### 4. Turn the answer into a story

The Studio plays the story scene by scene with captions, in 16:9, 9:16 or 1:1. You can describe a change and preview it before it is applied.

| Studio, light | Studio, dark |
|---|---|
| ![Studio preview, light](docs/screenshots/web-studio-light.webp) | ![Studio preview, dark](docs/screenshots/web-studio-dark.webp) |

### 5. Arrange, draw and go back

The storyboard orders scenes, the canvas edits what is on them, and History keeps named versions you can restore. Stories export as PNG and PDF, and as MP4 where the browser can encode H.264.

| Storyboard | Canvas |
|---|---|
| ![Storyboard with ten scenes](docs/screenshots/web-storyboard-light.webp) | ![Volcano story on the canvas in the dark theme](docs/screenshots/web-canvas-dark.webp) |

| Version history | Share by role |
|---|---|
| ![History with two named versions](docs/screenshots/web-history-light.webp) | ![Share dialog with the Viewer role selected](docs/screenshots/web-share-light.webp) |

### 6. Design a character for your website

Describe a character or pick one, then change any part. It follows the pointer, shows feelings, moves its mouth to a sound file, and exports as code you can paste into any page.

![A character changing expression and speaking](docs/screenshots/web-character-playing.webp)

| Pick | Edit | Export |
|---|---|---|
| ![Character picker](docs/screenshots/web-characters-pick-light.webp) | ![Changing a character's hair](docs/screenshots/web-characters-edit-light.webp) | ![Export dialog with the character's code](docs/screenshots/web-characters-export-light.webp) |

### 7. The same product on iPhone

A native Expo app, captured on the iPhone 17 Pro simulator in Expo Go.

| Home | Chat | Studio | Home, dark | Canvas, dark |
|---|---|---|---|---|
| ![iPhone Home](docs/screenshots/ios-home-light.webp) | ![iPhone chat](docs/screenshots/ios-chat-light.webp) | ![iPhone Studio](docs/screenshots/ios-studio-light.webp) | ![iPhone Home, dark](docs/screenshots/ios-home-dark.webp) | ![iPhone canvas, dark](docs/screenshots/ios-canvas-dark.webp) |

### 8. The web app on a phone screen

| Sign in | Home | Chat | Studio |
|---|---|---|---|
| ![Phone web sign-in](docs/screenshots/phone-web-sign-in-dark.webp) | ![Phone web Home](docs/screenshots/phone-web-home-light.webp) | ![Phone web chat](docs/screenshots/phone-web-chat-dark.webp) | ![Phone web Studio](docs/screenshots/phone-web-studio-light.webp) |

## How it is built

```mermaid
flowchart LR
  web[Next.js web app] --> api[Project Service<br/>Express]
  web --> diagrams[Diagram Service<br/>Express]
  web --> tutor[Tutor Service<br/>Express]
  ios[Expo iPhone app] --> api
  ios --> diagrams
  ios --> tutor
  diagrams -. signed access check .-> api
  tutor -. signed access check .-> api
  tutor --> llm[Groq or Gemini]
  api --> pg[(PostgreSQL)]
  diagrams --> pgd[(PostgreSQL)]
  api --> redis[(Redis rate limiter)]
  api -- transactional outbox --> kafka[[Kafka]]
  kafka --> notify[Notification Service]
  notify --> pgn[(PostgreSQL)]
  notify --> mail[Email]
```

| Area | What to look at |
|---|---|
| Access control | Clerk sessions checked on the server; Owner, Editor and Viewer roles decided from the database on each request ([`apps/express-api`](apps/express-api), [`libs/diagram-access`](libs/diagram-access)) |
| Service boundaries | Each service owns its own database and restricted database role ([`apps/diagram-service`](apps/diagram-service/README.md), [`apps/notification-service`](apps/notification-service/README.md)) |
| Reliable email | Transactional outbox, Kafka, deduplicated consumer, and no resend when a delivery's outcome is unknown |
| Rate limiting | Redis sliding window in one Lua script, shared by every API instance; it fails closed |
| Shared code | One canvas engine draws on the web and iPhone ([`libs/canvas-core`](libs/canvas-core)); framework-independent Lit components and design tokens ([`libs/shared-ui`](libs/shared-ui), [`libs/design-tokens`](libs/design-tokens)) |
| Checks | Pull requests run secret scanning and the CI workflow ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) |

Decisions and trade-offs are recorded in [`docs/context/architecture.md`](docs/context/architecture.md), and test evidence in [`docs/context/progress-tracker.md`](docs/context/progress-tracker.md).

**Current state:** Archloom runs locally and is not deployed. The Tutor Service refuses to start in production mode, and the Android app has not been verified.

## Run Archloom locally

Configure the existing app-local settings, then run from the workspace root:

```sh
npm run dev:archloom
```

The command uses Prisma Postgres, then starts the Next.js editor at http://localhost:3000/editor and Express at http://localhost:3001. Press Ctrl+C to stop both application processes. For the full local stack, start Docker Desktop and run `npm run dev:archloom -- --local` (see [Local launcher](#local-launcher)); it waits for infrastructure health and preserves all volumes on shutdown.

To skip Compose for an already running local PostgreSQL instance, set `ARCHLOOM_SKIP_LOCAL_DATABASE=1` when running the command. For Prisma Postgres, use the cloud mode below.

### Prisma Postgres cloud preparation

Use the existing Prisma Postgres Free-plan development database. In the ignored Express cloud profile, the developer privately sets `DATABASE_URL` to the pooled TCP URL and `DIRECT_URL` to the matching direct TCP URL from Prisma Console, both with `sslmode=require`. Do not share or commit those values. Process variables take precedence; the loader then reads the cloud profile before the existing local profile. Check for stale inherited database variables before selecting cloud. Keep database values out of frontend configuration.

Select cloud with `npm run dev:archloom -- --cloud`; it skips Compose. Use `npm run dev:archloom -- --local` for the full local stack (PostgreSQL, Kafka, Redis, apps and workers). Prisma CLI commands select cloud using `ARCHLOOM_DATABASE_PROFILE=cloud`; runtime uses the pooled endpoint and CLI/Studio the direct endpoint. See [Prisma connection guidance](https://www.prisma.io/docs/postgres/database/connecting-to-your-database).

The current cloud database contains the approved restored records and migration history. Check migrations with `ARCHLOOM_DATABASE_PROFILE=cloud npx prisma migrate status`; use `migrate deploy` only for approved pending migrations. Preserve the local volume and never reset either database. Roll back with `--local`; cloud-only writes are not synchronized back.

Integration tests require an explicitly supplied loopback `DATABASE_URL` for the separate `archloom_test` database, `ARCHLOOM_DATABASE_PROFILE=test`, and `RUN_DATABASE_TESTS=1`; unset `DIRECT_URL`. Create and migrate the isolated database separately before running Express tests. The guard rejects cloud, non-test and inherited direct URLs before database access.

## Run tasks

To run tasks with Nx use:

```sh
npx nx <target> <project-name>
```

For example:

```sh
npx nx build myproject
```

These targets are either [inferred automatically](https://nx.dev/concepts/inferred-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) or defined in the `project.json` or `package.json` files.

[More about running tasks in the docs &raquo;](https://nx.dev/features/run-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Add new projects

While you could add new projects to your workspace manually, you might want to leverage [Nx plugins](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) and their [code generation](https://nx.dev/features/generate-code?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) feature.

To install a new plugin you can use the `nx add` command. Here's an example of adding the React plugin:

```sh
npx nx add @nx/react
```

Use the plugin's generator to create new projects. For example, to create a new React app or library:

```sh
# Generate an app
npx nx g @nx/react:app demo

# Generate a library
npx nx g @nx/react:lib some-lib
```

You can use `npx nx list` to get a list of installed plugins. Then, run `npx nx list <plugin-name>` to learn about more specific capabilities of a particular plugin. Alternatively, [install Nx Console](https://nx.dev/getting-started/editor-setup?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) to browse plugins and generators in your IDE.

[Learn more about Nx plugins &raquo;](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) | [Browse the plugin registry &raquo;](https://nx.dev/plugin-registry?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Set up CI!

### Step 1

To connect to Nx Cloud, run the following command:

```sh
npx nx connect
```

Connecting to Nx Cloud ensures a [fast and scalable CI](https://nx.dev/ci/intro/why-nx-cloud?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) pipeline. It includes features such as:

- [Remote caching](https://nx.dev/ci/features/remote-cache?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Task distribution across multiple machines](https://nx.dev/ci/features/distribute-task-execution?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Automated e2e test splitting](https://nx.dev/ci/features/split-e2e-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Task flakiness detection and rerunning](https://nx.dev/ci/features/flaky-tasks?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

### Step 2

Use the following command to configure a CI workflow for your workspace:

```sh
npx nx g ci-workflow
```

[Learn more about Nx on CI](https://nx.dev/ci/intro/ci-with-nx#ready-get-started-with-your-provider?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Install Nx Console

Nx Console is an editor extension that enriches your developer experience. It lets you run tasks, generate code, and improves code autocompletion in your IDE. It is available for VSCode and IntelliJ.

[Install Nx Console &raquo;](https://nx.dev/getting-started/editor-setup?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

## Useful links

Learn more:

- [Learn more about this workspace setup](https://nx.dev/getting-started/intro#learn-nx?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Learn about Nx on CI](https://nx.dev/ci/intro/ci-with-nx?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [Releasing Packages with Nx release](https://nx.dev/features/manage-releases?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)
- [What are Nx plugins?](https://nx.dev/concepts/nx-plugins?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

And join the Nx community:

- [Discord](https://go.nx.dev/community)
- [Follow us on X](https://twitter.com/nxdevtools) or [LinkedIn](https://www.linkedin.com/company/nrwl)
- [Our Youtube channel](https://www.youtube.com/@nxdevtools)
- [Our blog](https://nx.dev/blog?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects)

//Add express app
npx nx add @nx/express
npx nx g @nx/express:application apps/express-api \
 --name=express-api \
 --linter=eslint \
 --unitTestRunner=jest \
 --js=false

//add angular app
npx nx add @nx/angular
npx nx g @nx/angular:application --help
npx nx g @nx/angular:application apps/angular-app \
 --name=angular-app \
 --standalone=true \
 --routing=true \
 --style=css \
 --ssr=false \
 --e2eTestRunner=none \
 --unitTestRunner=jest \
 --bundler=esbuild \
 --linter=eslint \
 --port=4200

//Add next app
npx nx add @nx/next
npx nx g @nx/next:application apps/next-app \
 --name=next-app \
 --appDir=true \
 --src=true \
 --style=scss \
 --linter=eslint \
 --unitTestRunner=jest \
 --e2eTestRunner=none \
 --js=false

To add libs
npx nx add @nx/js
npx nx g @nx/js:library libs/design-tokens \
 --name=design-tokens \
 --bundler=none \
 --unitTestRunner=none \
 --linter=none \
 --useProjectJson=true

To run apps
run npx nx dev next-app
npx nx serve angular-app

To build all
npx nx run-many -t build --projects=angular-app,next-app

# Build application

npx nx build angular-app

create design-tokens manually
mkdir -p libs/design-tokens/src
touch libs/design-tokens/src/{\_colors,\_typography,\_spacing,\_radius,\_breakpoints,\_mixins,\_reset,global}.scss

1. Shared UI vs Shared Sections
   Shared UI (UIC) vs Shared Sections (SIC)
   Small reusable components vs Combination of multiple UICs
   uic-button vs sic-sidebar
   uic-input vs sic-login-form
   uic-avatar vs sic-user-profile
   uic-card vs sic-product-grid
   uic-modal vs sic-project-editor
   Generic functionality vs Section-specific functionality

add inside both apps angual and nextjs @app/@project.json
"implicitDependencies": ["design-tokens"]
If Next.js does not have a project.json but has its own package.json, add this inside its nx object instead:
"nx": {
"implicitDependencies": ["design-tokens"]
}

npm run dev:archloom

Start with cloud database npm run dev:archloom
Start with local Docker database npm run dev:archloom -- --local
Explicitly start cloud mode npm run dev:archloom -- --cloud

npx prisma studio
open docker desktop app
open -a Docker

## Local launcher

One command, `tools/dev-archloom.cjs`, owns local startup and lifecycle (helpers in `tools/archloom-control.cjs`).

```sh
npm run dev:archloom -- --local                 # PostgreSQL, Kafka, Redis, Next.js, Project Service, Notification Service and workers; MOCK email
npm run dev:archloom -- --local --live-email    # same, but real SMTP delivery; keeps every existing live guard (migrations, live topic, SMTP config, HTTPS certificate)
npm run dev:archloom -- --cloud                 # unchanged: cloud database, no Compose
npm run archloom:status                         # launcher, processes, endpoints and container health, probed live
npm run archloom:start -- redis                 # postgres | kafka | redis; start only that Compose service (never recreates a healthy one)
npm run archloom:stop -- redis                  # stop only that service, volume kept; applications keep running
npm run archloom:restart -- redis               # Project Service reconnects by itself
npm run archloom:stop -- apps                   # graceful SIGTERM of the launcher and every process it started
npm run archloom:stop                           # apps, then postgres, kafka and redis (docker compose stop; never down, -v or volume commands)
```

- Redis is optional: if it cannot start, the launcher warns and everything else runs. Redis settings reach only Project Service.
- Only one launcher can run: a second start is refused with the running pid. The lock is `tmp/archloom/launcher.json` (git-ignored); a stale lock from a crash is replaced automatically.
- `status` reads that lock plus live checks (process liveness, TCP probes of Express, Next.js and Notification Service, `docker compose ps`). A launcher started before this feature has no lock and is reported as not running; stop it with Ctrl+C.
- Lifecycle commands address only the Archloom Compose services `postgres`, `kafka` and `redis`. Data volumes are never removed.

## Local Redis (Feature 12B.01)

Redis 8.2.11 runs from the same Compose project, loopback only (`127.0.0.1:6379`), password-protected, AOF `everysec`, `maxmemory 128mb` with `noeviction`, data in the named volume `archloom-redis-data`. Set `REDIS_PASSWORD` in `apps/express-api/.env.local` (see `.env.example`). `npm run dev:archloom -- --local` starts Redis after PostgreSQL and Kafka; a Redis failure only prints a warning.

```
docker compose --env-file apps/express-api/.env.local up -d --wait redis     # start only Redis
docker compose --env-file apps/express-api/.env.local stop redis             # stop; keeps the volume
docker exec -it nx-learning-redis-1 sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli'   # secure CLI
```

Never run `docker compose down -v`, `FLUSHALL` or `FLUSHDB`. Practise only on keys named `archloom:learning:*`.

After any Redis restart (or on a fresh Redis) the share-grant recipient lookup returns `503 RATE_LIMIT_UNAVAILABLE` with `Retry-After` for up to 60 seconds (restart-safety quarantine, Feature 12B.05); all other routes are unaffected. With `--cloud` Redis is never enabled, so those lookups always return the same 503.

### Express Redis client (Feature 12B.02)

Express opens one managed node-redis client (`apps/express-api/src/app/redis/`) after it starts listening. Settings: `REDIS_PASSWORD` (required to enable), optional `REDIS_URL` (credential-free loopback `redis://` only, default `redis://127.0.0.1:6379`) and `REDIS_COMMAND_TIMEOUT_MS` (50-5000, default 500). Redis stays off on the cloud profile. A log line `Redis ready` / `Redis connection problem: <reason>` shows the state; project routes never depend on it yet.

```
RUN_REDIS_TESTS=1 npx jest -c apps/express-api/jest.config.cts apps/express-api/src/app/redis   # unit + real-Redis tests (synthetic keys only)
lsof -nP -a -p <express-pid> -iTCP:6379                                                           # one connection per Express process
docker exec nx-learning-redis-1 sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli client list'    # lib-name=node-redis rows
docker compose --env-file apps/express-api/.env.local stop redis                                  # outage; Express keeps serving, reconnects on start
```

## Project outbox publisher (isolated acceptance)

`npx nx run express-api:outbox-build` builds the separate publisher in `dist/apps/express-api-outbox`; `npx nx run express-api:outbox` runs it. Its native Confluent Kafka module must match the active Node version. The publisher accepts the guarded isolated-test profile or the explicit local-development profile, each with separate targets and environment-bound records. Both publisher migrations passed isolated Step A verification; integrated local-development acceptance remains open.

## Automated browser sign-in (Feature 12B.02A)

Coding agents sign in to the local editor through Chrome DevTools MCP without manual steps, using four Clerk development test accounts (`archloom-owner|editor|viewer|outsider+clerk_test@example.com`) and Clerk's test code `424242`. The canonical procedure, sign-in script, fixture recipe and expected role results are in [`docs/context/ai-workflow-rules.md`](docs/context/ai-workflow-rules.md) ("Automated Browser Authentication").

- Setup: start the stack with `npm run dev:archloom -- --local` (mock email). `.mcp.json` adds the `archloom-browser` MCP server (`--isolated`: fresh temporary profile each launch); restart Claude Code once and approve the project server. Until then `chrome-devtools-viva` is the same isolated server.
- Switch account: `window.Clerk.signOut()`, open `/sign-in`, run the script with another email, type `424242`.
- Troubleshooting: "profile is already in use" means the non-isolated `chrome-devtools` server was used (use an `--isolated` one; do not delete lock files). A Cloudflare "Verifying your request" page on UI sign-up is a bot check; do not bypass it. Missing accounts are created through the Clerk Backend API, development keys only. Sign-in shows a password step for Owner: choose "Use another method" then "Email code".

## Local notification pipeline

`npm run dev:archloom -- --local` starts this pipeline in mock delivery by default; `--live-email` selects real SMTP delivery (`--notifications` and `--mock-email` are accepted for compatibility, and `--notifications` alone now means mock, never real email). Live mode fails closed when the reviewed migrations, dedicated live topic, SMTP configuration or HTTPS certificate are missing. See [local SMTP setup](docs/runbooks/local-smtp-setup.md) for Gmail app-password steps, retry and uncertain-delivery rules, mock isolation and Amazon SES. SMTP has no idempotency, so an email whose delivery is uncertain is never resent. An SMTP outage does not stop the services. The app opens at `https://localhost:3443/editor`. Ctrl+C stops application processes. Existing `--local` and cloud startup modes remain separate.

Mock mode uses `archloom-local-project-access` and group `archloom-local-notifications`; live mode requires the separate `archloom-local-project-access-live` topic and `archloom-local-notifications-live` group. Both use `archloom-local-notification-dlt`. The live topic exists and the SMTP mode migrations are applied to the local and isolated databases. Run `nvm use` to select Node 22.23.2. Old unclassified outbox records remain untouched, and historical mock jobs never become live jobs.

The seven processes and notification health endpoint were verified locally. After sign-in, Chrome opened the editor and project API requests returned 200. Clerk-related requests still reported DNS failures; controlled project-sharing acceptance remains open. Open `http://localhost:3000/editor` for the separately controlled manual sharing test.

Step C remains open. Both isolated publishers and the consumer accept the common `archloom-test-` topic prefix. A signed-in isolated UI grant reached Kafka and one mock acceptance; duplicate, role-change, copy-link and revocation checks passed. The two-account role lifecycle and integrated broker outage remain unverified. See the progress tracker for retained evidence and remaining gates.

On 30 November 2026 the user reported 13 Owner, Editor, Viewer and revoked-access manual checks passed. These are user-verified acceptance evidence; their overlap with prior checks is unknown. Feature 12 specifies that only Owners may rename or delete projects. Chrome DevTools confirmed the Owner's empty Share dialog fits desktop, tablet and mobile viewports, and Escape restores focus. Full D1–D6 acceptance remains open.

The isolated database connections were verified by query as `archloom_test` / `archloom_project_test` and `archloom_notifications_test` / `archloom_notification_test`. The existing port 3001 API queried as `archloom` / `archloom_project_dev`, so test writes used an isolated API on port 3101. Focused backend and frontend Jest suites, lint, typecheck and both production builds passed. During a Kafka outage, an isolated UI grant committed; after broker recovery its event reached one mock SENT job and acceptance. A later isolated test verified automatic consumer session recovery and deduplicated replay after an injected uncommitted offset failure. Production process supervision remains open. Five synthetic collaborator rows were inspected at desktop, tablet and mobile; final visual approval remains open.

With the local Kafka broker running, `node tools/test-kafka-ack-loss.cjs` creates a disposable topic and uses a loopback proxy to drop one Produce acknowledgement. It verifies that the internal retry leaves one broker record and removes the topic. The proxy uses port 19093.

Start Redis:
docker compose --env-file apps/express-api/.env.local up -d --wait redis

Stop Redis:
docker compose --env-file apps/express-api/.env.local stop redis

npm run dev:archloom -- --local

Start individual services
npm run archloom:start -- redis
npm run archloom:start -- kafka
npm run archloom:start -- postgres

Stop individual services
npm run archloom:stop -- redis
npm run archloom:stop -- kafka
npm run archloom:stop -- postgres

Restart individual services
npm run archloom:restart -- redis
npm run archloom:restart -- kafka
npm run archloom:restart -- postgres

Service status dashboard in terminal
npm run archloom:status
