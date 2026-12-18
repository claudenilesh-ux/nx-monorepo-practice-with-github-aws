import { createHash } from 'node:crypto';

export const SCHEMA_VERSION = 1;
export const MAX_NODES = 500;
export const MAX_EDGES = 2000;
export const MAX_COORDINATE = 1_000_000;
/** The column is a 32-bit integer and the save itself adds one. */
const MAX_EXPECTED_REVISION = 2_147_483_646;

/** The authority on valid component IDs; the client catalog (libs/canvas-core/src/lib/catalog.ts COMPONENTS) must match (snapshot.spec.ts). */
export const COMPONENT_IDS: ReadonlySet<string> = new Set([
  'aws-ec2', 'aws-lambda', 'aws-ecs', 'postgresql', 'mongodb', 'aws-dynamodb',
  'aws-api-gateway', 'load-balancer', 'aws-cloudfront', 'aws-s3', 'frontend', 'backend',
]);

export interface SnapshotNode { id: string; componentId: string; position: { x: number; y: number } }
export interface SnapshotEdge { id: string; source: string; target: string; sourceHandle: 'out'; targetHandle: 'in' }
export interface Snapshot { nodes: SnapshotNode[]; edges: SnapshotEdge[] }
export interface SaveRequest { operationId: string; expectedRevision: number; schemaVersion: number; snapshot: Snapshot }

function must(ok: boolean): asserts ok { if (!ok) throw new Error('Invalid save request'); }

/** A plain object with exactly these fields. JSON `__proto__` is an own key, so it counts as unknown too. */
function exact(value: unknown, keys: string[]): Record<string, unknown> {
  must(!!value && typeof value === 'object' && !Array.isArray(value));
  const object = value as Record<string, unknown>;
  must(Object.keys(object).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(object, key)));
  return object;
}

/** Canonical lowercase only (what crypto.randomUUID produces), so one UUID has one spelling in every comparison and in the fingerprint. */
function uuid(value: unknown): string {
  must(typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value));
  return value;
}

function coordinate(value: unknown): number {
  must(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE);
  return value + 0; // -0 becomes 0, as JSON and JSONB store it
}

function list(value: unknown, max: number): unknown[] {
  must(Array.isArray(value) && value.length <= max);
  return value;
}

function addUnique(set: Set<string>, value: string) { must(!set.has(value)); set.add(value); }

/** Rebuilds a graph holding only the approved fields, in a fixed order; array order is kept. Throws on anything else. */
export function validateSnapshot(value: unknown): Snapshot {
  const graph = exact(value, ['nodes', 'edges']);

  const nodeIds = new Set<string>();
  const nodes = list(graph.nodes, MAX_NODES).map((item): SnapshotNode => {
    const node = exact(item, ['id', 'componentId', 'position']);
    const position = exact(node.position, ['x', 'y']);
    const id = uuid(node.id);
    addUnique(nodeIds, id);
    must(typeof node.componentId === 'string' && COMPONENT_IDS.has(node.componentId));
    return { id, componentId: node.componentId, position: { x: coordinate(position.x), y: coordinate(position.y) } };
  });

  const edgeIds = new Set<string>();
  const connections = new Set<string>();
  const edges = list(graph.edges, MAX_EDGES).map((item): SnapshotEdge => {
    const edge = exact(item, ['id', 'source', 'target', 'sourceHandle', 'targetHandle']);
    const id = uuid(edge.id);
    const source = uuid(edge.source);
    const target = uuid(edge.target);
    addUnique(edgeIds, id);
    must(edge.sourceHandle === 'out' && edge.targetHandle === 'in');
    must(source !== target && nodeIds.has(source) && nodeIds.has(target));
    addUnique(connections, `${source}>${target}`); // directed, so the reverse edge and cycles are allowed
    return { id, source, target, sourceHandle: 'out', targetHandle: 'in' };
  });
  return { nodes, edges };
}

function revision(value: unknown, min: number): number {
  must(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= MAX_EXPECTED_REVISION);
  return value + 0;
}

/** Returns a rebuilt request holding only the approved fields, in a fixed order; array order is kept. Throws on anything else. */
export function validateSaveRequest(body: unknown): SaveRequest {
  const request = exact(body, ['operationId', 'expectedRevision', 'schemaVersion', 'snapshot']);
  const operationId = uuid(request.operationId);
  const expectedRevision = revision(request.expectedRevision, 0);
  must(request.schemaVersion === SCHEMA_VERSION);
  return { operationId, expectedRevision, schemaVersion: SCHEMA_VERSION, snapshot: validateSnapshot(request.snapshot) };
}

export const MAX_VERSION_NAME = 100;
export interface CreateVersionRequest { operationId: string; expectedRevision: number; name: string }
export interface RestoreRequest { operationId: string; expectedRevision: number }

/** A2: required, trimmed, 1-100 characters, no control characters. The trimmed name is what is stored and fingerprinted. */
export function validateCreateVersionRequest(body: unknown): CreateVersionRequest {
  const request = exact(body, ['operationId', 'expectedRevision', 'name']);
  must(typeof request.name === 'string' && request.name.length <= 1000);
  const name = request.name.trim();
  // eslint-disable-next-line no-control-regex
  must([...name].length >= 1 && [...name].length <= MAX_VERSION_NAME && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name));
  return { operationId: uuid(request.operationId), expectedRevision: revision(request.expectedRevision, 1), name };
}

export function validateRestoreRequest(body: unknown): RestoreRequest {
  const request = exact(body, ['operationId', 'expectedRevision']);
  return { operationId: uuid(request.operationId), expectedRevision: revision(request.expectedRevision, 1) };
}

/** Canonical lowercase UUID path parameter, or throws. */
export const canonicalId = (value: unknown): string => uuid(typeof value === 'string' ? value.toLowerCase() : value);

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Checkpoint creation has its own operation namespace (the version table); the kind keeps it apart from saves anyway. */
export function createVersionFingerprint(actorId: string, projectId: string, request: CreateVersionRequest): string {
  return sha256(['CREATE_VERSION', actorId, projectId, request.operationId, request.expectedRevision, request.name]);
}

/** Restore shares the save receipt namespace, so its fingerprint carries the kind and version: never equal to a save's. */
export function restoreFingerprint(actorId: string, projectId: string, versionId: string, request: RestoreRequest): string {
  return sha256(['RESTORE_VERSION', actorId, projectId, request.operationId, request.expectedRevision, versionId]);
}

/** SHA-256 over a validated request. validateSaveRequest fixes the key order, so equal requests serialize identically. */
export function fingerprint(actorId: string, projectId: string, request: SaveRequest): string {
  const { operationId, expectedRevision, schemaVersion, snapshot } = request;
  return createHash('sha256').update(JSON.stringify([actorId, projectId, operationId, expectedRevision, schemaVersion, snapshot])).digest('hex');
}
