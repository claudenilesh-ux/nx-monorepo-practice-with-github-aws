#!/bin/sh
# Feature 13A.01 Redis exercises. Runs INSIDE the disposable redis-cache container only:
#   docker exec -i nx-learning-redis-cache-1 sh -s <runId> <ttl|lfu|cleanup> < 01-exercises.sh
# Synthetic keys only. No FLUSHALL / FLUSHDB. The password stays in the container environment.
set -eu
[ -n "${DIAGRAM_CACHE_REDIS_PASSWORD:-}" ] || { echo 'not the cache container' >&2; exit 1; }
# The run id goes into key names and a SCAN pattern, so it is checked before anything talks to Redis.
LC_ALL=C; export LC_ALL
case "${1:-}" in
  '' | *[!A-Za-z0-9_-]*) echo 'refusing: run id must be non-empty and use only letters, digits, _ or -' >&2; exit 2 ;;
esac
export REDISCLI_AUTH="$DIAGRAM_CACHE_REDIS_PASSWORD"
# Second guard, asked of the server itself: only an allkeys-lfu instance. The rate limiter runs noeviction.
[ "$(redis-cli config get maxmemory-policy | tail -1)" = allkeys-lfu ] || { echo 'refusing: not an allkeys-lfu cache' >&2; exit 1; }
P="archloom:learning:13a01:$1:"
r() { redis-cli --no-raw "$@"; }
show() { printf '> %s\n' "$*"; r "$@"; }
stat() { redis-cli info stats | tr -d '\r' | grep -E "^($1):" | tr '\n' ' '; echo; }
mem() { redis-cli info memory | tr -d '\r' | grep -E '^(used_memory|used_memory_human|used_memory_rss_human|maxmemory_human|maxmemory_policy|mem_fragmentation_ratio):' | tr '\n' ' '; echo; }
own_keys() { redis-cli --scan --pattern "$P*"; }

case "$2" in
ttl)
  echo "== basics"
  stat 'keyspace_hits|keyspace_misses|expired_keys|evicted_keys'
  show PING
  show SET "${P}basic" synthetic-value EX 120
  show GET "${P}basic"
  show EXISTS "${P}basic"
  show DEL "${P}basic"
  show EXISTS "${P}basic"
  show GET "${P}basic"
  echo "== TTL states"
  show SET "${P}expiring" v1 EX 60
  show TTL "${P}expiring"
  show PTTL "${P}expiring"
  show SET "${P}persistent-learning-only" v
  show TTL "${P}persistent-learning-only"
  show PTTL "${P}persistent-learning-only"
  show DEL "${P}persistent-learning-only"
  show TTL "${P}never-set"
  show PTTL "${P}never-set"
  echo "== overwrite with explicit TTL"
  show SET "${P}expiring" v2 EX 30
  show GET "${P}expiring"
  show TTL "${P}expiring"
  show DEL "${P}expiring"
  echo "== automatic expiration"
  stat 'expired_keys|keyspace_misses'
  show SET "${P}short" short-lived PX 3000
  show GET "${P}short"
  show PTTL "${P}short"
  sleep 1
  show PTTL "${P}short"
  sleep 3
  show GET "${P}short"
  show EXISTS "${P}short"
  show TTL "${P}short"
  stat 'expired_keys|keyspace_misses'
  echo "== info"
  mem
  stat 'keyspace_hits|keyspace_misses|expired_keys|evicted_keys'
  echo "dbsize=$(redis-cli dbsize)"
  ;;
lfu)
  total=$(redis-cli dbsize); mine=$(own_keys | wc -l)
  [ "$total" -eq "$mine" ] || { echo "refusing: cache holds keys outside $P" >&2; exit 1; }
  echo "== before"; mem; stat 'evicted_keys|expired_keys'
  V=$(head -c 65536 /dev/zero | tr '\0' x)
  for i in $(seq 1 10); do
    redis-cli set "${P}hot:$i" "$V" EX 900 >/dev/null
    redis-cli set "${P}cold:$i" "$V" EX 900 >/dev/null
  done
  # Raise the access frequency of the hot keys only.
  for i in $(seq 1 10); do redis-cli -r 300 exists "${P}hot:$i" >/dev/null; redis-cli -r 300 strlen "${P}hot:$i" >/dev/null; done
  echo "freq hot:1=$(redis-cli object freq "${P}hot:1") cold:1=$(redis-cli object freq "${P}cold:1")"
  # Bounded: at most 2000 x 64 KiB writes; stop once 300 keys have been evicted.
  n=0; ev=0
  while [ "$n" -lt 2000 ] && [ "$ev" -lt 300 ]; do
    for _ in $(seq 1 50); do n=$((n+1)); redis-cli set "${P}fill:$n" "$V" EX 900 >/dev/null; done
    ev=$(redis-cli info stats | tr -d '\r' | sed -n 's/^evicted_keys://p')
    if [ "$ev" -gt 0 ] && [ -z "${first:-}" ]; then first=$n; echo "first eviction observed by write $n"; fi
  done
  echo "== after $n fill writes"; mem; stat 'evicted_keys|expired_keys'
  echo "dbsize=$(redis-cli dbsize) PING=$(redis-cli ping) policy=$(redis-cli config get maxmemory-policy | tail -1)"
  count() { c=0; for i in $(seq 1 "$2"); do [ "$(redis-cli exists "${P}$1:$i")" = 1 ] && c=$((c+1)); done; echo "$c"; }
  echo "survivors hot=$(count hot 10)/10 cold=$(count cold 10)/10 fill=$(count fill "$n")/$n"
  for i in $(seq 1 "$n"); do
    if [ "$(redis-cli exists "${P}fill:$i")" = 0 ]; then echo "evicted fill:$i"; show GET "${P}fill:$i"; stat 'keyspace_misses'; break; fi
  done
  ;;
cleanup)
  echo "own keys before=$(own_keys | wc -l)"
  own_keys | while read -r k; do redis-cli del "$k" >/dev/null; done
  echo "own keys after=$(own_keys | wc -l) dbsize=$(redis-cli dbsize)"
  ;;
*) echo 'unknown phase' >&2; exit 2 ;;
esac
