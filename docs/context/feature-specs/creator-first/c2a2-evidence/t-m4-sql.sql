-- C2a.2 T-M4-SQL (contract §12): run as the migration owner on the isolated test database only, inside one transaction
-- that always ends in ROLLBACK. Expected: summary 27 of 27. Recorded results: 27/27 on the rehearsal copy and on archloom_diagrams_test.
BEGIN;
CREATE TEMP TABLE r (tbl text, name text, want text, got text, cons text);
CREATE FUNCTION pg_temp.doc(n text, want text, d jsonb, sv int, rev int DEFAULT 1, ub text DEFAULT 'user_t', idn jsonb DEFAULT '{"v":1,"lessons":[]}') RETURNS void LANGUAGE plpgsql AS $f$
DECLARE st text; cn text;
BEGIN
  BEGIN
    INSERT INTO "CanvasDocument" ("projectId","document","schemaVersion","revision","identity","createdAt","updatedAt","updatedBy")
    VALUES (gen_random_uuid(), d, sv, rev, idn, now(), now(), ub);
    INSERT INTO r VALUES ('CanvasDocument', n, want, 'accepted', NULL);
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, cn = CONSTRAINT_NAME;
    INSERT INTO r VALUES ('CanvasDocument', n, want, 'rejected '||st, cn);
  END;
END $f$;
CREATE FUNCTION pg_temp.ver(n text, want text, d jsonb, sv int, nm text DEFAULT 'v', kind text DEFAULT 'CANVAS', h text DEFAULT repeat('a',64)) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE st text; cn text;
BEGIN
  BEGIN
    INSERT INTO "CanvasVersion" ("id","projectId","versionNumber","sourceRevision","name","document","schemaVersion","kind","createdBy","createdAt","operationId","requestHash")
    VALUES (gen_random_uuid(), '44444444-4444-4444-8444-444444444444', (SELECT coalesce(max("versionNumber"),0)+1 FROM "CanvasVersion"), 1, nm, d, sv, kind, 'user_t', now(), gen_random_uuid(), h);
    INSERT INTO r VALUES ('CanvasVersion', n, want, 'accepted', NULL);
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, cn = CONSTRAINT_NAME;
    INSERT INTO r VALUES ('CanvasVersion', n, want, 'rejected '||st, cn);
  END;
END $f$;
-- parent row for versions
INSERT INTO "CanvasDocument" ("projectId","document","schemaVersion","revision","identity","createdAt","updatedAt","updatedBy")
VALUES ('44444444-4444-4444-8444-444444444444','{"format":1,"elements":[],"frames":[],"lessons":[]}',1,1,'{"v":1,"lessons":[]}',now(),now(),'user_t');
SELECT pg_temp.doc('format missing','reject','{"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format null','reject','{"format":null,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format "1"','reject','{"format":"1","elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format 3 / schema 3','reject','{"format":3,"elements":[],"frames":[],"lessons":[]}',3);
SELECT pg_temp.doc('format 3 / schema 1','reject','{"format":3,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format 1.5','reject','{"format":1.5,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format 2 / schema 1','reject','{"format":2,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format 1 / schema 2','reject','{"format":1,"elements":[],"frames":[],"lessons":[]}',2);
SELECT pg_temp.doc('format 1 / schema 1','accept','{"format":1,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('format 2 / schema 2','accept','{"format":2,"elements":[],"frames":[],"lessons":[]}',2);
SELECT pg_temp.doc('format 1.0 / schema 1','accept','{"format":1.0,"elements":[],"frames":[],"lessons":[]}',1);
SELECT pg_temp.doc('other: revision 0','reject','{"format":1,"elements":[],"frames":[],"lessons":[]}',1, 0);
SELECT pg_temp.doc('other: updatedBy bad','reject','{"format":1,"elements":[],"frames":[],"lessons":[]}',1, 1, 'bad');
SELECT pg_temp.doc('other: identity v2','reject','{"format":1,"elements":[],"frames":[],"lessons":[]}',1, 1, 'user_t', '{"v":2,"lessons":[]}');
SELECT pg_temp.doc('other: lessons missing','reject','{"format":2,"elements":[],"frames":[]}',2);
SELECT pg_temp.doc('other: not an object','reject','[1]',1);
SELECT pg_temp.ver('format missing','reject','{"elements":[]}',1);
SELECT pg_temp.ver('format null','reject','{"format":null,"elements":[]}',1);
SELECT pg_temp.ver('format "1"','reject','{"format":"1","elements":[]}',1);
SELECT pg_temp.ver('format 3 / schema 3','reject','{"format":3,"elements":[]}',3);
SELECT pg_temp.ver('format 2 / schema 1','reject','{"format":2,"elements":[]}',1);
SELECT pg_temp.ver('format 1 / schema 1','accept','{"format":1,"elements":[]}',1);
SELECT pg_temp.ver('format 2 / schema 2','accept','{"format":2,"elements":[]}',2);
SELECT pg_temp.ver('other: elements missing','reject','{"format":1}',1);
SELECT pg_temp.ver('other: name blank','reject','{"format":1,"elements":[]}',1,' ');
SELECT pg_temp.ver('other: requestHash bad','reject','{"format":1,"elements":[]}',1,'v','CANVAS','zz');
SELECT pg_temp.ver('other: kind unknown','reject','{"format":1,"elements":[]}',1,'v','OTHER');
SELECT tbl, name, want, got, coalesce(cons,'-'), CASE WHEN (want='accept') = (got='accepted') THEN 'PASS' ELSE 'FAIL' END FROM r;
SELECT 'summary', count(*) FILTER (WHERE (want='accept') = (got='accepted')), count(*) FROM r;
ROLLBACK;
