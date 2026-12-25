#!/usr/bin/env bash
# Dumps the three databases into <directory>/<time>/ and deletes dumps older than 14 days. A dump that cannot be read back
# fails the run and removes nothing. Restore: deploy/README.md.
# ponytail: same disk as the server; the provider's snapshots are the off-machine copy until a bucket is chosen.
set -euo pipefail
umask 077
root=${1:?Usage: backup.sh <directory>}
to="$root/$(date -u +%Y%m%dT%H%M%SZ)"
pg() { docker exec -i "${COMPOSE_PROJECT_NAME:-archloom}-postgres-1" "$@"; }
mkdir -p "$to"
for database in archloom archloom_diagrams archloom_notifications; do
  pg pg_dump -U archloom_local -Fc "$database" > "$to/$database.dump"
  pg pg_restore --list < "$to/$database.dump" > /dev/null
done
find "$root" -mindepth 1 -maxdepth 1 -type d -name '20*T*Z' -mtime +14 -exec rm -rf {} +
echo "Backup written: $to"
