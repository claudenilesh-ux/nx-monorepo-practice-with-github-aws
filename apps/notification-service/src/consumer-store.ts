import { createHash } from 'node:crypto';
import { PrismaClient } from './generated/client';
import { classifyRecord } from './consumer-record';

export type SourceRecord = { topic: string; partition: number; offset: string; key: Buffer | null; value: Buffer | null };

function stableId(prefix: string, source: SourceRecord): string {
  const hex = createHash('sha256').update(JSON.stringify([prefix, source.topic, source.partition, source.offset])).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

async function quarantine(prisma: PrismaClient, source: SourceRecord, payloadHash: string, reason: string): Promise<void> {
  const id = stableId('quarantine', source);
  await prisma.$transaction(async tx => {
    await tx.eventQuarantine.createMany({ data: [{ id, topic:source.topic, partition:source.partition, offset:source.offset, payloadHash, reason }], skipDuplicates:true });
    const stored = await tx.eventQuarantine.findUnique({where:{topic_partition_offset:{topic:source.topic, partition:source.partition, offset:source.offset}}});
    if (!stored || stored.id !== id || stored.payloadHash !== payloadHash || stored.reason !== reason) throw new Error('SOURCE_COORDINATE_CONFLICT');
    await tx.failureOutbox.createMany({data:[{id:stableId('failure', source), quarantineId:id, reason}],skipDuplicates:true});
  });
}

export async function ingest(prisma: PrismaClient, source: SourceRecord, now = Date.now()): Promise<'created' | 'duplicate' | 'quarantined'> {
  const classified = classifyRecord(source.value, source.key, now);
  const payloadHash = createHash('sha256').update(source.value ?? Buffer.alloc(0)).digest('hex');
  if (classified.kind === 'invalid') {
    await quarantine(prisma, source, classified.payloadHash, classified.reason);
    return 'quarantined';
  }
  const e = classified.event;
  const result = await prisma.notificationJob.createMany({ data:[{
    ...e, occurredAt:new Date(e.occurredAt), expiresAt:classified.expiresAt,
    fingerprint:classified.fingerprint, status:classified.status, reason:classified.reason,
    environment:'isolated-test', mode:'mock',
  }], skipDuplicates:true });
  if (result.count === 1) return 'created';
  const existing = await prisma.notificationJob.findMany({ where:{OR:[{eventId:e.eventId},{grantId:e.grantId}]} });
  if (existing.length === 1 && existing[0].eventId === e.eventId && existing[0].grantId === e.grantId && existing[0].fingerprint === classified.fingerprint) return 'duplicate';
  await quarantine(prisma, source, payloadHash, 'IDENTITY_CONFLICT');
  return 'quarantined';
}
