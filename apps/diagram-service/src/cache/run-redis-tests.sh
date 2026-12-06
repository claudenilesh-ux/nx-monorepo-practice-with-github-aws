#!/usr/bin/env bash
# Feature 13A.02 isolated Redis fixture and integration tests. Creates one disposable container that it owns, on
# 127.0.0.1:16380 only, with a generated password that is never written to disk or printed, and removes exactly it.
# Run from the repository root: bash apps/diagram-service/src/cache/run-redis-tests.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
name=archloom-13a02-cache-test
port=16380

if docker container inspect "$name" >/dev/null 2>&1; then
  echo "A container named $name already exists; not touching it." >&2
  exit 1
fi
if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $port is in use; not stopping its owner and not choosing another port." >&2
  exit 1
fi

FIXTURE_PASSWORD="$(openssl rand -hex 32)"
export FIXTURE_PASSWORD
# The password reaches the container through its environment and Redis through stdin: never a process argument.
id="$(docker run -d --pull never --name "$name" --label archloom.owner=13a02-test --user redis --memory 128m \
  --tmpfs /data -p "127.0.0.1:$port:6379" -e FIXTURE_PASSWORD redis:8.2.11 sh -c 'exec redis-server - <<EOF
requirepass "$FIXTURE_PASSWORD"
maxmemory 64mb
maxmemory-policy allkeys-lfu
appendonly no
save ""
dir /data
EOF')"
trap 'docker rm -f "$id" >/dev/null && echo "Removed fixture $name"' EXIT

for _ in $(seq 1 50); do
  if docker exec "$id" sh -c 'REDISCLI_AUTH="$FIXTURE_PASSWORD" redis-cli ping' 2>/dev/null | grep -q PONG; then break; fi
  sleep 0.2
done
docker exec "$id" redis-server --version

# Isolated test profile: no .env.local is read and no database or ordinary cache value is passed in.
RUN_CACHE_REDIS_TESTS=1 CACHE_TEST_REDIS_PASSWORD="$FIXTURE_PASSWORD" \
  npx --no-install jest --config apps/diagram-service/jest.config.cts --runInBand --testPathPatterns='cache/redis\.integration'
