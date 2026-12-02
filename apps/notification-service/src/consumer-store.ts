import { createHash } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { classifyRecord } from './consumer-record';

export type SourceRecord = { topic: string; partition: number; offset: string; key: Buffer | null; value: Buffer | null };

function stableId(prefix: string, source: SourceRecord): string {
  const hex = createHash('sha256').update(JSON.stringify([prefix, source.topic, source.partition, source.offset])).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

type Environment = 'isolated-test' | 'local-development';

async function quarantine(prisma: PrismaClient, source: SourceRecord, payloadHash: string, reason: string, environment: Environment): Promise<void> {
  const id = stableId('quarantine', source);
  await prisma.$transaction(async tx => {
    await tx.eventQuarantine.createMany({ data: [{ id, topic:source.topic, partition:source.partition, offset:source.offset, payloadHash, reason }], skipDuplicates:true });
    const stored = await tx.eventQuarantine.findUnique({where:{topic_partition_offset:{topic:source.topic, partition:source.partition, offset:source.offset}}});
    if (!stored || stored.id !== id || stored.payloadHash !== payloadHash || stored.reason !== reason) throw new Error('SOURCE_COORDINATE_CONFLICT');
    await tx.failureOutbox.createMany({data:[{id:stableId('failure', source), quarantineId:id, reason, environment}],skipDuplicates:true});
    const failure = await tx.failureOutbox.findUnique({where:{quarantineId:id}});
    if (!failure || failure.environment !== environment) throw new Error('FAILURE_ENVIRONMENT_CONFLICT');
  });
}

export async function ingest(prisma: PrismaClient, source: SourceRecord, now = Date.now(), environment: Environment = 'isolated-test'): Promise<'created' | 'duplicate' | 'quarantined'> {
  const classified = classifyRecord(source.value, source.key, now);
  const payloadHash = createHash('sha256').update(source.value ?? Buffer.alloc(0)).digest('hex');
  if (classified.kind === 'invalid') {
    await quarantine(prisma, source, classified.payloadHash, classified.reason, environment);
    return 'quarantined';
  }
  const e = classified.event;
  if (e.schemaVersion === 2 && (environment !== 'local-development' || source.topic !== (e.deliveryMode === 'mock' ? 'archloom-local-project-access' : 'archloom-local-project-access-live'))) {
    await quarantine(prisma, source, payloadHash, 'MODE_TOPIC_CONFLICT', environment);
    return 'quarantined';
  }
  const mode = e.schemaVersion === 2 ? e.deliveryMode : 'mock';
  const {deliveryMode: _deliveryMode, ...event} = e.schemaVersion === 2 ? e : {...e, deliveryMode: undefined};
  void _deliveryMode;
  const result = await prisma.notificationJob.createMany({ data:[{
    ...event, occurredAt:new Date(e.occurredAt), expiresAt:classified.expiresAt,
    fingerprint:classified.fingerprint, status:classified.status, reason:classified.reason,
    environment, mode,
  }], skipDuplicates:true });
  if (result.count === 1) return 'created';
  const existing = await prisma.notificationJob.findMany({ where:{OR:[{eventId:e.eventId},{grantId:e.grantId}]} });
  if (existing.length === 1 && existing[0].eventId === e.eventId && existing[0].grantId === e.grantId && existing[0].fingerprint === classified.fingerprint && existing[0].environment === environment && existing[0].mode === mode) return 'duplicate';
  await quarantine(prisma, source, payloadHash, 'IDENTITY_CONFLICT', environment);
  return 'quarantined';
}
