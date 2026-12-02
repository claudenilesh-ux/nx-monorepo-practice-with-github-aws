# NxLearning

<a alt="Nx logo" href="https://nx.dev" target="_blank" rel="noreferrer"><img src="https://raw.githubusercontent.com/nrwl/nx/master/images/nx-logo.png" width="45"></a>

✨ Your new, shiny [Nx workspace](https://nx.dev) is ready ✨.

[Learn more about this workspace setup and its capabilities](https://nx.dev/getting-started/intro#learn-nx?utm_source=nx_project&utm_medium=readme&utm_campaign=nx_projects) or run `npx nx graph` to visually explore what was created. Now, let's get you up to speed!

## Run Archloom locally

Configure the existing app-local settings, then run from the workspace root:

```sh
npm run dev:archloom
```

The command uses Prisma Postgres, then starts the Next.js editor at http://localhost:3000/editor and Express at http://localhost:3001. Press Ctrl+C to stop both application processes. For local PostgreSQL, start Docker Desktop and run `npm run dev:archloom -- --local`; it waits for database health and preserves the volume on shutdown.

To skip Compose for an already running local PostgreSQL instance, set `ARCHLOOM_SKIP_LOCAL_DATABASE=1` when running the command. For Prisma Postgres, use the cloud mode below.

### Prisma Postgres cloud preparation

Use the existing Prisma Postgres Free-plan development database. In the ignored Express cloud profile, the developer privately sets `DATABASE_URL` to the pooled TCP URL and `DIRECT_URL` to the matching direct TCP URL from Prisma Console, both with `sslmode=require`. Do not share or commit those values. Process variables take precedence; the loader then reads the cloud profile before the existing local profile. Check for stale inherited database variables before selecting cloud. Keep database values out of frontend configuration.

Select cloud with `npm run dev:archloom -- --cloud`; it skips Compose. Use `npm run dev:archloom -- --local` for local PostgreSQL. Prisma CLI commands select cloud using `ARCHLOOM_DATABASE_PROFILE=cloud`; runtime uses the pooled endpoint and CLI/Studio the direct endpoint. See [Prisma connection guidance](https://www.prisma.io/docs/postgres/database/connecting-to-your-database).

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

## Project outbox publisher (isolated acceptance)

`npx nx run express-api:outbox-build` builds the separate publisher in `dist/apps/express-api-outbox`; `npx nx run express-api:outbox` runs it. Its native Confluent Kafka module must match the active Node version. The publisher accepts the guarded isolated-test profile or the explicit local-development profile, each with separate targets and environment-bound records. Both publisher migrations passed isolated Step A verification; integrated local-development acceptance remains open.

## Local notification pipeline

`npm run dev:archloom -- --local --notifications` selects real SMTP delivery; add `--mock-email` for mock delivery. Live mode fails closed when the reviewed migrations, dedicated live topic, SMTP configuration or HTTPS certificate are missing. See [local SMTP setup](docs/context/local-smtp-setup.md) for Gmail app-password steps, retry and uncertain-delivery rules, mock isolation and Amazon SES. SMTP has no idempotency, so an email whose delivery is uncertain is never resent. An SMTP outage does not stop the services. The app opens at `https://localhost:3443/editor`. Ctrl+C stops application processes. Existing `--local` and cloud startup modes remain separate.

Mock mode uses `archloom-local-project-access` and group `archloom-local-notifications`; live mode requires the separate `archloom-local-project-access-live` topic and `archloom-local-notifications-live` group. Both use `archloom-local-notification-dlt`. The live topic exists and the SMTP mode migrations are applied to the local and isolated databases. Run `nvm use` to select Node 22.23.2. Old unclassified outbox records remain untouched, and historical mock jobs never become live jobs.

The seven processes and notification health endpoint were verified locally. After sign-in, Chrome opened the editor and project API requests returned 200. Clerk-related requests still reported DNS failures; controlled project-sharing acceptance remains open. Open `http://localhost:3000/editor` for the separately controlled manual sharing test.

Step C remains open. Both isolated publishers and the consumer accept the common `archloom-test-` topic prefix. A signed-in isolated UI grant reached Kafka and one mock acceptance; duplicate, role-change, copy-link and revocation checks passed. The two-account role lifecycle and integrated broker outage remain unverified. See the progress tracker for retained evidence and remaining gates.

On 30 November 2026 the user reported 13 Owner, Editor, Viewer and revoked-access manual checks passed. These are user-verified acceptance evidence; their overlap with prior checks is unknown. Feature 12 specifies that only Owners may rename or delete projects. Chrome DevTools confirmed the Owner's empty Share dialog fits desktop, tablet and mobile viewports, and Escape restores focus. Full D1–D6 acceptance remains open.

The isolated database connections were verified by query as `archloom_test` / `archloom_project_test` and `archloom_notifications_test` / `archloom_notification_test`. The existing port 3001 API queried as `archloom` / `archloom_project_dev`, so test writes used an isolated API on port 3101. Focused backend and frontend Jest suites, lint, typecheck and both production builds passed. During a Kafka outage, an isolated UI grant committed; after broker recovery its event reached one mock SENT job and acceptance. A later isolated test verified automatic consumer session recovery and deduplicated replay after an injected uncommitted offset failure. Production process supervision remains open. Five synthetic collaborator rows were inspected at desktop, tablet and mobile; final visual approval remains open.

With the local Kafka broker running, `node tools/test-kafka-ack-loss.cjs` creates a disposable topic and uses a loopback proxy to drop one Produce acknowledgement. It verifies that the internal retry leaves one broker record and removes the topic. The proxy uses port 19093.
