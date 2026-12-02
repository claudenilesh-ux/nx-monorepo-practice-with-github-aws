export function validateConsumerConfig(env: NodeJS.ProcessEnv) {
  const topic = env.KAFKA_TOPIC || '';
  const groupId = env.KAFKA_GROUP_ID || '';
  const brokers = (env.KAFKA_BROKERS || '').split(',');
  const local = env.ARCHLOOM_NOTIFICATION_MODE === 'local-development';
  const mode = env.NOTIFICATION_DELIVERY_MODE || 'mock';
  const localTarget = local && env.RUN_DATABASE_TESTS === undefined && ((mode === 'mock' && topic === 'archloom-local-project-access' && groupId === 'archloom-local-notifications') || (mode === 'smtp' && topic === 'archloom-local-project-access-live' && groupId === 'archloom-local-notifications-live')) && env.KAFKA_BROKERS === '127.0.0.1:9092';
  const testTarget = !local && env.ARCHLOOM_NOTIFICATION_MODE === undefined && env.RUN_DATABASE_TESTS === '1' && /^archloom-test-[a-z0-9-]{1,180}$/.test(topic) && /^archloom-notification-test-[a-z0-9-]+$/.test(groupId) && brokers.every(b => /^(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$/.test(b) && Number(b.split(':')[1]) <= 65535);
  if (!localTarget && !testTarget) throw new Error('INVALID_CONSUMER_TARGET');
  return {topic, groupId, brokers};
}

export function validateDatabaseIdentity(environment: 'isolated-test' | 'local-development', database: string, role: string): void {
  const expected = environment === 'local-development' ? ['archloom_notifications', 'archloom_notification_dev'] : ['archloom_notifications_test', 'archloom_notification_test'];
  if (database !== expected[0] || role !== expected[1]) throw new Error('INVALID_DATABASE_IDENTITY');
}

type Offset = {partition:number; offset:string};
type Bound = {partition:number; low:string; high:string};
export function validateFreshLiveTopic(bounds: Bound[]):void {
  if (!bounds.length || bounds.some(bound=>bound.low!=='0' || bound.high!=='0')) throw new Error('LIVE_TOPIC_NOT_FRESH');
}
export function validateDeliveredOffset(committed: string | undefined, delivered: string): void {
  if (!committed || !/^\d+$/.test(committed) || !/^\d+$/.test(delivered) || BigInt(delivered) < BigInt(committed)) throw new Error('INVALID_DELIVERED_OFFSET');
}
export function validateOffsets(offsets: Offset[], bounds: Bound[]): void {
  if (offsets.length !== bounds.length || !bounds.length) throw new Error('MISSING_GROUP_OFFSETS');
  for (const b of bounds) {
    const matches = offsets.filter(o => o.partition === b.partition);
    if (matches.length !== 1 || !/^\d+$/.test(matches[0].offset) || !/^\d+$/.test(b.low) || !/^\d+$/.test(b.high)) throw new Error('MISSING_GROUP_OFFSETS');
    const offset = BigInt(matches[0].offset);
    if (offset < BigInt(b.low) || offset > BigInt(b.high)) throw new Error('GROUP_OFFSET_OUT_OF_RANGE');
  }
}
