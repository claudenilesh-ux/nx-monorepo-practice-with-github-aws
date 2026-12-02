const { readFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');

// Run only against the explicitly selected isolated database; all changes roll back.
const migration = ['20261201090000_outbox_delivery_mode', '20261202090000_outbox_smtp_mode']
  .map(name => readFileSync(`apps/express-api/prisma/migrations/${name}/migration.sql`, 'utf8')).join('\n')
  .replaceAll('"project_outbox_delivery_mode_immutable"()', 'pg_temp."project_outbox_delivery_mode_immutable"()')
  .replaceAll('"project_outbox_v2_binding_required"()', 'pg_temp."project_outbox_v2_binding_required"()');
const sql = `
DO $$ BEGIN IF current_database() <> 'archloom_test' OR current_user <> 'archloom_local' THEN RAISE EXCEPTION 'Wrong database identity'; END IF; END $$;
CREATE TEMP TABLE "ProjectOutbox" ("eventId" uuid PRIMARY KEY, "grantId" uuid, "payload" jsonb NOT NULL, "occurredAt" timestamp NOT NULL, "updatedAt" timestamp NOT NULL, "environment" text);
SET LOCAL search_path = pg_temp, public;
INSERT INTO "ProjectOutbox" VALUES ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000005','{"schemaVersion":2,"deliveryMode":"mock"}',now(),now(),'local-development');
${migration}
DO $$
DECLARE rejected boolean;
BEGIN
  UPDATE "ProjectOutbox" SET "updatedAt"=now() WHERE "eventId"='00000000-0000-4000-8000-000000000005';
  INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment") VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','{"schemaVersion":1}',now(),now(),'local-development');
  rejected := false;
  BEGIN
    INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment") VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','{"schemaVersion":2,"deliveryMode":"smtp"}',now(),now(),'local-development');
  EXCEPTION WHEN check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'null v2 binding accepted'; END IF;
  rejected := false;
  BEGIN
    INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment") VALUES ('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000006','{"schemaVersion":2,"deliveryMode":"smtp"}',now(),now(),NULL);
  EXCEPTION WHEN check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'null environment bypass accepted'; END IF;
  rejected := false;
  BEGIN
    INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment","deliveryMode") VALUES ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003','{"schemaVersion":2,"deliveryMode":"resend"}',now(),now(),'local-development','resend');
  EXCEPTION WHEN check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'invalid mode accepted'; END IF;
  INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment","deliveryMode") VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000004','{"schemaVersion":2,"deliveryMode":"mock"}',now(),now(),'local-development','mock');
  INSERT INTO "ProjectOutbox" ("eventId","grantId","payload","occurredAt","updatedAt","environment","deliveryMode") VALUES ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000007','{"schemaVersion":2,"deliveryMode":"smtp"}',now(),now(),'local-development','smtp');
  rejected := false;
  BEGIN UPDATE "ProjectOutbox" SET "deliveryMode"='smtp', "payload"='{"schemaVersion":2,"deliveryMode":"smtp"}' WHERE "eventId"='00000000-0000-4000-8000-000000000004'; EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'mock promotion accepted'; END IF;
  rejected := false;
  BEGIN UPDATE "ProjectOutbox" SET "deliveryMode"='smtp', "payload"='{"schemaVersion":2,"deliveryMode":"smtp"}' WHERE "eventId"='00000000-0000-4000-8000-000000000001'; EXCEPTION WHEN raise_exception OR check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'historical promotion accepted'; END IF;
END $$;
DO $$ BEGIN RAISE EXCEPTION 'EXPECTED_ROLLBACK_SENTINEL'; END $$;
`;
const result = spawnSync('docker', ['exec', '-i', 'nx-learning-postgres-1', 'psql', '-X', '--single-transaction', '-v', 'ON_ERROR_STOP=1', '-U', 'archloom_local', '-d', 'archloom_test'], { input: sql, encoding: 'utf8' });
if (result.status !== 3 || !result.stderr.includes('ERROR:  EXPECTED_ROLLBACK_SENTINEL')) { process.stderr.write(result.stderr || 'Migration regression failed\n'); process.exit(1); }
console.log('Outbox migration regression passed; transaction rolled back.');
