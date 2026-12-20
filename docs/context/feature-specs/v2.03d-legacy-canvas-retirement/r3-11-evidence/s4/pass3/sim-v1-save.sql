-- R3.11 pass 3 E9: simulated V1 save by another client on the disposable legacy copy (project d61f3521 stays LEGACY)
UPDATE "Diagram" SET snapshot = jsonb_set(snapshot, '{nodes}', (snapshot->'nodes') || '[{"id":"a3110000-0000-4000-8000-0000000005a1","position":{"x":0,"y":320},"componentId":"aws-s3"}]'::jsonb),
  revision = revision + 1, "updatedAt" = now(), "updatedBy" = 'user_r311fixture' WHERE "projectId"='d61f3521-0c85-4cdc-84b9-ee890c2b2844';
