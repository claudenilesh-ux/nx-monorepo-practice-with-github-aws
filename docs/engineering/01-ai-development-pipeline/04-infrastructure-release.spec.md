# Infrastructure-only release to main (not Unit 04 correction controller)

Developer authorized release preparation, not merge or activation. Main baseline `a0c9e8f70073c3b15cb0f169755dbe6267ab4c2c`, source dev `f3eb8b8fa280863d29ec1b4864ad90d6dc6a1256`. Transfer only automation infrastructure and previously accepted PR #24 CI compatibility corrections. No Feature 13 changes, migrations, dependencies, deployment, repository setting changes, agent credentials or live invocation.

Main has two backend services, not Diagram Service. Retain the exact strict dev runner tools/ci/verify.sh; use separate explicit legacy-main runner only for main-targeting PRs or main manual dispatch when both diagram paths are absent. All existing main project lint, unit tests, Prisma generation/typechecks and builds must pass; missing diagram is NOT APPLICABLE only for this baseline. Never fall back to legacy for dev. Secret scanner unchanged. Main workflow differs from dev solely for baseline selection; reviewer continues to pin accepted dev CI blob IDs. Future integration of dev into main must reconcile workflow and hard-disabled reviewer changes explicitly; do not silently replace pins or weaken dev checks.

Compatibility corrections: Angular scaffold assertion, launcher test isolation, Express validation-before-Prisma and regression assertion from PR #24. The Express change is a narrow existing defect fix, not a Feature 13 transfer; no other product source changes.

Both agents disabled: Codex live job has hard false condition on main release, Claude has no invocation and hard stop. Separate approved activation, protected environment, budget and live tests required. Release PR must pass full applicable CI, both credential-free policy suites, secret scanner and exact allowed-path diff review; no merge without developer approval.

Hosted compatibility correction authorized: legacy Next editor test empty async callback now explicitly returns undefined; no assertion or behavior change. This is a fifth narrow compatibility file, not a Feature 13 transfer.
