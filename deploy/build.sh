#!/usr/bin/env bash
# Builds every service for the live release. The public address is baked into the web app, so run it again when
# CORS_ORIGIN or a NEXT_PUBLIC_ value changes. Stop archloom.service first: it runs from these files.
set -euo pipefail
cd "$(dirname "$0")/.."
origin=$(node -e "process.stdout.write(require('dotenv').parse(require('fs').readFileSync('apps/express-api/.env.local')).CORS_ORIGIN || '')")
[[ $origin =~ ^https://[a-z0-9.-]+\.[a-z]+$ ]] || { echo 'CORS_ORIGIN in apps/express-api/.env.local must be the public https address' >&2; exit 1; }
rm -f dist/live-origin
export NX_DAEMON=false NEXT_PUBLIC_DIAGRAM_PERSISTENCE=live
export NEXT_PUBLIC_API_URL=$origin NEXT_PUBLIC_DIAGRAM_API_URL=$origin NEXT_PUBLIC_TUTOR_API_URL=$origin
npx nx run-many --parallel=1 -t build -p express-api,diagram-service,notification-service,tutor-service,next-app
npx nx run express-api:outbox-build
npx nx run express-api:lifecycle-build
echo "$origin" > dist/live-origin # the launcher starts only a build made for its own address
echo "Built for $origin"
