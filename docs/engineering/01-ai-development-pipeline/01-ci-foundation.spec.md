# AI Development Pipeline — 01 Independent CI Foundation

- Status: implementation scope authorized in developer chat (2026-12-03); final acceptance pending.
- Baseline: `7b5d6312cc41f5cccdf6971bee01d4fd26012bbb`
- Branch: `infra/ai-pipeline-ci-foundation`
- Companion report: `01-ci-foundation.report.md`

## Objective
Provide independent reproducible verification on GitHub-hosted standard Linux runners without changing product code or deploying.

## Requirements
- Pull requests targeting dev/main and manual dispatch (dispatch availability requires workflow on default branch); read-only contents permission, no persisted checkout credentials, no secrets, no pull_request_target, no external AI.
- Pin checkout and setup-node to reviewed immutable SHAs; honor .nvmrc and packageManager, npm ci, no remote Nx cache, bounded timeouts and cancel superseded runs.
- Discover actual Nx targets, safely generate three Prisma clients without migration, run service typechecks, lint, explicit non-integration Jest suites, launcher tests and applicable builds. Report failures honestly and continue independent checks. Use only synthetic public Clerk build configuration; never weaken existing validation.
- Independent Gitleaks CLI v8.30.0 (MIT, CI-only tool, proposed for developer review; no application dependency or paid license). Use upstream pinned configuration and empty ignore list, ignore inline allow directives, redact output, check a harmless fixture and synthetic detection fixture, scan tracked checkout and PR commit range, fail closed. No real secret fixture, no raw scan report publication.
- Overall gate must fail if either scanner or quality job fails, is skipped, or is cancelled. Required status checks and protected workflow paths need separate ruleset approval before enabling AI writers.
- Deferred integration/E2E/browser/visual and production acceptance remain NOT RUN; no local or cloud credentials and no migrations. No product changes, no modifications to approved specs or CI policy by future implementation agents.

## Definition of Done
D1 valid workflow; D2 actual PR event run; D3 reproducible toolchain/install; D4 Prisma generation; D5 typechecks; D6 lint; D7 unit test counts; D8 builds; D9 redacted scan controls and repository scan; D10 failure gate negative proof; D11 explicit deferred checks; D12 no credentials/production access/deployments/unauthorized writes; D13 exact tested revision; D14 report and progress record. Only actual evidence earns PASS. Local/hosted unavailable checks stay BLOCKED or NOT RUN.

## Files
`.github/workflows/ci.yml`, `tools/ci/verify.sh`, this overview/spec/report. No product, database, dependency or existing feature changes. The existing tracker must not claim CI acceptance before live evidence; the companion report records this separate initiative's actual progress.
