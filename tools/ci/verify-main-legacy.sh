#!/usr/bin/env bash
# No production configuration, service startup, migrations or external AI access.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export CI=true NX_DAEMON=false NX_NO_CLOUD=true NX_SKIP_NX_CACHE=true NX_SKIP_REMOTE_CACHE=true
export NEXT_TELEMETRY_DISABLED=1
# No inherited service credentials or integration activation flags in this job.
unset DATABASE_URL DIRECT_URL PROJECT_MIGRATION_URL NOTIFICATION_MIGRATION_URL DIAGRAM_MIGRATION_URL
unset RUN_DATABASE_TESTS RUN_REDIS_TESTS RUN_KAFKA_TESTS CLERK_SECRET_KEY NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
export ARCHLOOM_DATABASE_PROFILE=local NOTIFICATION_DELIVERY_MODE=mock
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
printf '## Quality checks\n\nTested checkout: `%s`\n\n' "$(git rev-parse HEAD)" >> "$summary"
failed=0
run() {
  local label="$1"; shift
  printf '\n=== %s ===\n' "$label"
  if "$@"; then
    printf -- '- %s: PASS\n' "$label" >> "$summary"
  else
    local code=$?
    printf -- '- %s: FAIL (exit %s)\n' "$label" "$code" >> "$summary"
    failed=1
  fi
}
nx() { npx --no-install nx "$@"; }
jest() { npx --no-install jest "$@"; }
check_target() {
  local project="$1" target="$2"
  nx show project "$project" --json | node -e '
    const fs = require("node:fs");
    const project = JSON.parse(fs.readFileSync(0, "utf8"));
    if (!project.targets?.[process.argv[1]]) process.exit(1);
  ' "$target"
}
# Deliberately limited to older main baseline; never for dev.
[[ "${GITHUB_BASE_REF:-}" == main || ( -z "${GITHUB_BASE_REF:-}" && "${GITHUB_REF:-}" == refs/heads/main ) ]]
[[ ! -e apps/diagram-service && ! -e libs/diagram-access ]]
printf 'Profile: legacy main; Diagram Service absent (NOT APPLICABLE).\n' >> "$summary"
run 'Nx project discovery' nx show projects
for project in express-api notification-service; do
  run "$project prisma target discovery" check_target "$project" prisma-generate
  run "$project Prisma generate (no migration)" nx run "$project:prisma-generate" --skip-nx-cache
  run "$project typecheck target discovery" check_target "$project" typecheck
  run "$project typecheck" nx run "$project:typecheck" --skip-nx-cache
done
for project in angular-app next-app express-api notification-service shared-ui shared-sections; do
  run "$project lint target discovery" check_target "$project" lint
  run "$project lint" nx run "$project:lint" --skip-nx-cache
done
# Explicit infrastructure-independent suite boundary. Integration/E2E files are deferred, not PASS.
ignore='/node_modules/|\.integration\.spec\.'
for project in angular-app express-api notification-service; do
  run "$project unit tests" jest --config "apps/$project/jest.config.cts" --ci --runInBand --passWithNoTests=false --testPathIgnorePatterns="$ignore"
done
run 'next-app unit tests' bash -c 'cd apps/next-app && npx --no-install jest --config jest.config.cts --ci --runInBand --passWithNoTests=false --testPathIgnorePatterns="$1"' _ "$ignore"
for project in shared-ui shared-sections; do
  run "$project unit tests" bash -c 'cd "libs/$1" && NODE_OPTIONS=--experimental-vm-modules npx --no-install jest --config jest.config.cts --ci --runInBand --passWithNoTests=false --testPathIgnorePatterns="$2"' _ "$project" "$ignore"
done
run 'Launcher unit tests' env -u NOTIFICATION_DELIVERY_MODE node --test tools/dev-archloom.test.cjs
for project in angular-app express-api notification-service; do
  run "$project build target discovery" check_target "$project" build
  run "$project build" nx run "$project:build" --skip-nx-cache
done
# Synthetic, nonfunctional build-only Clerk values; no real instance or credential.
# If the application cannot build without real configuration, CI fails; do not bypass validation.
export NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_$(printf '%s' 'ci.example.invalid$' | base64 -w0)"
export CLERK_SECRET_KEY=sk_test_example
export NEXT_PUBLIC_API_URL=http://127.0.0.1:3001
run 'next-app build target discovery' check_target next-app build
run 'next-app build' nx run next-app:build --skip-nx-cache
printf '\nDeferred (NOT RUN): infrastructure-dependent *.integration.spec.*; express-api-e2e; authenticated browser, visual acceptance and production checks.\n' >> "$summary"
printf 'Deferred: infrastructure integration, E2E, authenticated browser and visual acceptance are NOT RUN.\n'
exit "$failed"
