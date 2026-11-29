export function validateConsumerConfig(env: NodeJS.ProcessEnv) {
  const topic = env.KAFKA_TOPIC || '';
  const groupId = env.KAFKA_GROUP_ID || '';
  const brokers = (env.KAFKA_BROKERS || '').split(',');
  if (env.RUN_DATABASE_TESTS !== '1' || !/^archloom-notification-test-[a-z0-9-]+$/.test(topic) || !/^archloom-notification-test-[a-z0-9-]+$/.test(groupId) || !brokers.every(b => /^(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$/.test(b) && Number(b.split(':')[1]) <= 65535)) throw new Error('INVALID_CONSUMER_TARGET');
  return {topic, groupId, brokers};
}

type Offset = {partition:number; offset:string};
type Bound = {partition:number; low:string; high:string};
export function validateOffsets(offsets: Offset[], bounds: Bound[]): void {
  if (offsets.length !== bounds.length || !bounds.length) throw new Error('MISSING_GROUP_OFFSETS');
  for (const b of bounds) {
    const matches = offsets.filter(o => o.partition === b.partition);
    if (matches.length !== 1 || !/^\d+$/.test(matches[0].offset) || !/^\d+$/.test(b.low) || !/^\d+$/.test(b.high)) throw new Error('MISSING_GROUP_OFFSETS');
    const offset = BigInt(matches[0].offset);
    if (offset < BigInt(b.low) || offset > BigInt(b.high)) throw new Error('GROUP_OFFSET_OUT_OF_RANGE');
  }
}
