-- R3.11 pass 3 E9: simulated V1 version creation by another client on the disposable legacy copy
INSERT INTO "DiagramVersion" (id, "projectId", "versionNumber", "sourceRevision", name, snapshot, "schemaVersion", "createdBy", "createdAt", "operationId", "requestHash")
  SELECT 'a3110000-0000-4000-8000-0000000000a3', "projectId", 3, revision, 'R311 V3 after simulated save', snapshot, "schemaVersion", 'user_r311fixture', now(), 'a3110000-0000-4000-8000-0000000000a4', encode(sha256('r311-synthetic-v3'::bytea),'hex')
  FROM "Diagram" WHERE "projectId"='d61f3521-0c85-4cdc-84b9-ee890c2b2844';
