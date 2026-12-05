#!/bin/sh
# Feature 13A.01 regression checks: run id validation and cache credential validation.
#   sh docs/context/feature-specs/13a-redis-caching/evidence/01-validation-test.sh   (from the repository root; needs Docker)
# Uses only its own disposable Compose project: no published port, no volume, generated test credentials.
# It never reads a real .env file and never addresses the nx-learning containers.
set -eu
DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../../../.." && pwd)
SCRIPT="$DIR/01-exercises.sh"
PROJECT="archloom-13a01-check-$$"
SERVER="$PROJECT-server"
fail() { echo "FAIL: $*" >&2; exit 1; }
cleanup() {
  docker rm -f "$SERVER" >/dev/null 2>&1 || true
  docker network rm "${PROJECT}_default" >/dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 1' INT TERM

# POSTGRES_* only satisfy interpolation of the other services, which are never started here.
dc() {
  password=$1; shift
  DIAGRAM_CACHE_REDIS_PASSWORD="$password" POSTGRES_USER=unused POSTGRES_PASSWORD=unused \
    docker compose -f "$ROOT/compose.yaml" --project-directory "$ROOT" --env-file /dev/null -p "$PROJECT" "$@"
}

echo "== credential validation"
valid=$(openssl rand -hex 32)
long="${valid}a"
short=${valid%?}
nonhex="${short}g"
injection=$(printf '%s"\nrequirepass "' "$short")
spaced="${short} "
newline=$(printf '%s\n%s' "${valid%??????????}" "abcdefabc")
for name in missing short long nonhex injection spaced newline; do
  case $name in missing) value='' ;; *) eval "value=\$$name" ;; esac
  # Detached and polled, so a server that wrongly starts fails the check instead of hanging it.
  docker rm -f "$SERVER" >/dev/null 2>&1 || true
  dc "$value" run -d --no-deps --name "$SERVER" redis-cache >/dev/null 2>&1 || fail "$name: container not created"
  i=0
  while [ "$(docker inspect "$SERVER" --format '{{.State.Status}}')" = running ]; do
    i=$((i + 1)); [ "$i" -lt 15 ] || fail "$name credential started"; sleep 1
  done
  [ "$(docker inspect "$SERVER" --format '{{.State.ExitCode}}')" = 1 ] || fail "$name: unexpected exit code"
  out=$(docker logs "$SERVER" 2>&1)
  case $name in
    missing) expected='DIAGRAM_CACHE_REDIS_PASSWORD is not set' ;;
    *) expected='DIAGRAM_CACHE_REDIS_PASSWORD must be 64 hexadecimal characters' ;;
  esac
  printf '%s\n' "$out" | grep -qF "$expected" || fail "$name: expected refusal not printed"
  # Every malformed value shares this prefix with the generated one.
  if printf '%s\n' "$out" | grep -qF "$(printf %.16s "$valid")"; then fail "$name: credential disclosed"; fi
  printf '%s\n' "$out" | grep -q 'Ready to accept connections' && fail "$name: server started"
  echo "ok rejected: $name"
done

upper=$(openssl rand -hex 32 | tr 'a-f' 'A-F')
for password in "$upper" "$valid"; do
  docker rm -f "$SERVER" >/dev/null 2>&1 || true
  dc "$password" run -d --no-deps --name "$SERVER" redis-cache >/dev/null 2>&1
  i=0
  until [ "$(docker inspect "$SERVER" --format '{{.State.Health.Status}}')" = healthy ]; do
    i=$((i + 1)); [ "$i" -lt 60 ] || fail 'valid credential did not become healthy'; sleep 1
  done
done
echo "ok valid credentials healthy (upper and lower case)"
[ "$(docker exec "$SERVER" redis-cli ping 2>&1)" = 'NOAUTH Authentication required.' ] || fail 'unauthenticated ping accepted'
[ "$(docker exec "$SERVER" sh -c 'REDISCLI_AUTH="$DIAGRAM_CACHE_REDIS_PASSWORD" redis-cli ping')" = PONG ] || fail 'authenticated ping'
[ "$(docker inspect "$SERVER" --format '{{.Config.User}} {{len .Mounts}} {{index .HostConfig.Tmpfs "/data"}} {{.HostConfig.Memory}} {{len .NetworkSettings.Ports}}')" = 'redis 0 size=1m 134217728 1' ] ||
  fail "container shape: $(docker inspect "$SERVER" --format '{{.Config.User}} {{len .Mounts}} {{.HostConfig.Tmpfs}} {{.HostConfig.Memory}} {{.NetworkSettings.Ports}}')"
[ -z "$(docker port "$SERVER")" ] || fail 'test container published a port'
[ "$(docker logs "$SERVER" 2>&1 | grep -cF "$valid")" = 0 ] || fail 'credential in logs'
echo "ok authentication, non-root, tmpfs only, 128 MiB, no published port, credential not logged"

echo "== run id validation"
cli() { docker exec "$SERVER" sh -c 'REDISCLI_AUTH="$DIAGRAM_CACHE_REDIS_PASSWORD" exec redis-cli "$@"' cli "$@"; }
run() { docker exec -i "$SERVER" sh -s "$@" < "$SCRIPT"; }
sentinel=archloom:learning:13a01:someone-else:sentinel
cli set "$sentinel" keep EX 600 >/dev/null
cli config resetstat >/dev/null
nl=$(printf 'a\nb'); tab=$(printf 'a\tb'); ctl=$(printf 'a\001b'); nonascii=$(printf 'a\303\251')
for id in '' '*' '?' '[a-z]' 'a*' 'a\b' ' ' 'a b' "$nl" "$tab" "$ctl" "$nonascii" 'a:b' 'a/b' '../x'; do
  for phase in ttl lfu cleanup; do
    code=0; out=$(run "$id" "$phase" 2>&1) || code=$?
    [ "$code" = 2 ] || fail "unsafe run id accepted (phase $phase, exit $code)"
    [ "$out" = 'refusing: run id must be non-empty and use only letters, digits, _ or -' ] || fail "unexpected output: $out"
  done
done
code=0; docker exec -i "$SERVER" sh -s < "$SCRIPT" >/dev/null 2>&1 || code=$?
[ "$code" = 2 ] || fail "absent run id accepted (exit $code)"
# Since the reset, the server saw none of the commands the script uses.
if cli info commandstats | grep -E '^cmdstat_(set|del|scan|config\|get|get|dbsize):'; then fail 'a rejected run id reached Redis'; fi
[ "$(cli get "$sentinel")" = keep ] || fail 'sentinel changed'
echo "ok 46 unsafe invocations refused; no Redis command issued; sentinel intact"

echo "== valid exercises"
run 'Ok_run-123' ttl >/dev/null || fail 'ttl phase'
cli set archloom:learning:13a01:Ok_run-123:leftover v EX 600 >/dev/null
run 'Ok_run-123' cleanup | grep -q '^own keys after=0 dbsize=1$' || fail 'cleanup phase'
[ "$(cli get "$sentinel")" = keep ] || fail 'cleanup removed a foreign key'
echo "ok ttl and cleanup pass; cleanup removed only its own run"

echo "== retained guards"
code=0; out=$(docker exec -i "$SERVER" env -u DIAGRAM_CACHE_REDIS_PASSWORD sh -s id cleanup < "$SCRIPT" 2>&1) || code=$?
[ "$code" = 1 ] && [ "$out" = 'not the cache container' ] || fail 'environment guard'
cli config set maxmemory-policy noeviction >/dev/null
code=0; out=$(run id cleanup 2>&1) || code=$?
[ "$code" = 1 ] && [ "$out" = 'refusing: not an allkeys-lfu cache' ] || fail 'policy guard'
echo "ok environment and allkeys-lfu guards"
echo PASS
