#!/usr/bin/env bash
# First start of a new server, once: databases, roles, tables, grants and message topics, from the settings make-env.mjs
# wrote. It stops when a database already exists, and prints no secret.
# SETUP_DB_HOST and SETUP_SKIP_KAFKA are for a rehearsal beside another local stack only.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${SETUP_DB_HOST:-127.0.0.1}
value() { node -e "const v=require('dotenv').parse(require('fs').readFileSync(process.argv[1]))[process.argv[2]];if(!v)process.exit(1);process.stdout.write(process.argv[3]==='password'?new URL(v).password:v)" "$@"; }
export POSTGRES_USER POSTGRES_PASSWORD REDIS_PASSWORD
POSTGRES_USER=$(value apps/express-api/.env.local POSTGRES_USER)
POSTGRES_PASSWORD=$(value apps/express-api/.env.local POSTGRES_PASSWORD)
REDIS_PASSWORD=$(value apps/express-api/.env.local REDIS_PASSWORD)
psql() { docker compose exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U archloom_local "$@"; }

if [ "${SETUP_SKIP_KAFKA:-}" = 1 ]; then stores=(postgres); else stores=(postgres kafka redis); fi
docker compose --profile notifications up -d --wait "${stores[@]}"
[ -z "$(psql -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'archloom_diagrams'")" ] || { echo 'Already set up: archloom_diagrams exists. Nothing changed.' >&2; exit 1; }

psql -d postgres <<SQL
CREATE DATABASE archloom_diagrams;
CREATE DATABASE archloom_notifications;
CREATE ROLE archloom_project_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$(value apps/express-api/.env.local DATABASE_URL password)';
CREATE ROLE archloom_notification_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$(value apps/notification-service/.env.local DATABASE_URL password)';
CREATE ROLE archloom_diagrams_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$(value apps/diagram-service/.env.local DIAGRAM_DATABASE_URL password)';
CREATE ROLE archloom_diagrams_cleanup_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$(value apps/diagram-service/.env.cleanup.local DIAGRAM_CLEANUP_DATABASE_URL password)';
REVOKE ALL ON DATABASE archloom, archloom_diagrams, archloom_notifications FROM PUBLIC;
GRANT CONNECT ON DATABASE archloom TO archloom_project_dev;
GRANT CONNECT ON DATABASE archloom_notifications TO archloom_notification_dev;
GRANT CONNECT ON DATABASE archloom_diagrams TO archloom_diagrams_dev, archloom_diagrams_cleanup_dev;
SQL

admin="postgresql://archloom_local:$POSTGRES_PASSWORD@$host:5432"
env -u DATABASE_URL ARCHLOOM_DATABASE_PROFILE=local PROJECT_MIGRATION_URL="$admin/archloom" npx prisma migrate deploy --config prisma.config.ts
DIAGRAM_MIGRATION_TARGET=archloom_diagrams DIAGRAM_MIGRATION_URL="$admin/archloom_diagrams" npx prisma migrate deploy --config apps/diagram-service/prisma.config.ts
NOTIFICATION_MIGRATION_TARGET=archloom_notifications NOTIFICATION_MIGRATION_URL="$admin/archloom_notifications" npx prisma migrate deploy --config apps/notification-service/prisma.config.ts

psql -d archloom <<'SQL'
GRANT USAGE ON SCHEMA public TO archloom_project_dev;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Project", "ProjectCollaborator" TO archloom_project_dev;
GRANT SELECT, INSERT, UPDATE ON "ProjectOutbox" TO archloom_project_dev;
SQL
psql -d archloom < apps/express-api/prisma/lifecycle-grants-dev.sql
psql -d archloom_notifications <<'SQL'
GRANT USAGE ON SCHEMA public TO archloom_notification_dev;
GRANT SELECT, INSERT, UPDATE ON "NotificationJob", "FailureOutbox" TO archloom_notification_dev;
GRANT SELECT, INSERT ON "EventQuarantine", "MockAcceptance", "ConsumerGroupRegistry" TO archloom_notification_dev;
SQL
psql -d archloom_diagrams -c 'GRANT USAGE ON SCHEMA public TO archloom_diagrams_dev, archloom_diagrams_cleanup_dev'
psql -d archloom_diagrams < apps/diagram-service/prisma/runtime-grants-dev.sql
[ "${SETUP_SKIP_KAFKA:-}" != 1 ] || { echo 'Databases ready (topics skipped).'; exit 0; }

topic() { docker compose exec -T kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:29092 --create --topic "$1" --partitions "$2" --replication-factor 1 --config "retention.ms=$3"; }
topic archloom-local-project-access 3 604800000
topic archloom-local-notification-dlt 3 2592000000
topic archloom-local-project-lifecycle 1 -1

# The deletion worker's place in its topic is made once, by hand: later a missing place means lost messages, and it stops.
log=$(mktemp)
DIAGRAM_CLEANUP_DATABASE_URL=$(value apps/diagram-service/.env.cleanup.local DIAGRAM_CLEANUP_DATABASE_URL) DIAGRAM_DELETION_WORKER=local-development \
  DIAGRAM_DELETION_TOPIC=archloom-local-project-lifecycle DIAGRAM_DELETION_GROUP=archloom-local-diagram-deletion KAFKA_BROKERS=127.0.0.1:9092 \
  DIAGRAM_DELETION_INITIALIZE_GROUP=earliest node dist/apps/diagram-service/src/deletion-worker.js > "$log" 2>&1 &
worker=$!
for _ in $(seq 60); do grep -q DIAGRAM_DELETION_WORKER_READY "$log" && break; kill -0 $worker 2>/dev/null || break; sleep 1; done
kill -TERM $worker 2>/dev/null || true
wait $worker || true
grep -q DIAGRAM_DELETION_WORKER_READY "$log" || { cat "$log" >&2; exit 1; }
rm -f "$log"
echo 'Set up. Start the app: sudo systemctl start archloom'
