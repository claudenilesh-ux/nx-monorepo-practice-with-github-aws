import { validateConsumerConfig, validateDatabaseIdentity, validateDeliveredOffset, validateFreshLiveTopic, validateOffsets } from './consumer-safety';

describe('consumer isolation and offsets', () => {
  const env = { RUN_DATABASE_TESTS:'1', KAFKA_BROKERS:'127.0.0.1:9092', KAFKA_TOPIC:'archloom-test-topic', KAFKA_GROUP_ID:'archloom-notification-test-group' };
  it('accepts only explicit disposable local targets', () => {
    expect(validateConsumerConfig(env).brokers).toEqual(['127.0.0.1:9092']);
    for (const bad of [{KAFKA_BROKERS:'cloud.example:9092'}, {KAFKA_TOPIC:'archloom.project-access-granted.v1'}, {KAFKA_TOPIC:'unrelated-topic'}, {KAFKA_TOPIC:'archloom-notification-test-topic'}, {KAFKA_GROUP_ID:'archloom-notifications-v1'}, {RUN_DATABASE_TESTS:'0'}]) expect(() => validateConsumerConfig({...env,...bad})).toThrow();
  });
  it('accepts only dedicated local-development consumer targets', () => {
    const local = { ARCHLOOM_NOTIFICATION_MODE:'local-development', KAFKA_BROKERS:'127.0.0.1:9092', KAFKA_TOPIC:'archloom-local-project-access', KAFKA_GROUP_ID:'archloom-local-notifications' };
    expect(validateConsumerConfig(local).topic).toBe(local.KAFKA_TOPIC);
    for (const bad of [{ RUN_DATABASE_TESTS:'1' }, { KAFKA_TOPIC:'archloom-test-topic' }, { KAFKA_GROUP_ID:'archloom-notification-test-group' }, { KAFKA_BROKERS:'remote:9092' }]) expect(() => validateConsumerConfig({...local,...bad})).toThrow();
  });
  it('separates live and mock topic and group bindings', () => {
    const live = {ARCHLOOM_NOTIFICATION_MODE:'local-development', NOTIFICATION_DELIVERY_MODE:'smtp', KAFKA_BROKERS:'127.0.0.1:9092', KAFKA_TOPIC:'archloom-local-project-access-live', KAFKA_GROUP_ID:'archloom-local-notifications-live'};
    expect(validateConsumerConfig(live).topic).toBe(live.KAFKA_TOPIC);
    expect(() => validateConsumerConfig({...live,KAFKA_TOPIC:'archloom-local-project-access'})).toThrow();
    expect(() => validateConsumerConfig({...live,KAFKA_GROUP_ID:'archloom-local-notifications'})).toThrow();
    expect(() => validateConsumerConfig({...live,NOTIFICATION_DELIVERY_MODE:'mock'})).toThrow();
  });
  it('does not initialize a new live group against a historical topic', () => {
    expect(() => validateFreshLiveTopic([{partition:0,low:'0',high:'0'}])).not.toThrow();
    expect(() => validateFreshLiveTopic([{partition:0,low:'0',high:'1'}])).toThrow('LIVE_TOPIC_NOT_FRESH');
    expect(() => validateFreshLiveTopic([{partition:0,low:'2',high:'2'}])).toThrow('LIVE_TOPIC_NOT_FRESH');
    expect(() => validateFreshLiveTopic([])).toThrow('LIVE_TOPIC_NOT_FRESH');
  });
  it('requires the connected database and role to match the selected environment', () => {
    expect(() => validateDatabaseIdentity('local-development', 'archloom_notifications', 'archloom_notification_dev')).not.toThrow();
    expect(() => validateDatabaseIdentity('isolated-test', 'archloom_notifications_test', 'archloom_notification_test')).not.toThrow();
    expect(() => validateDatabaseIdentity('local-development', 'archloom_notifications_test', 'archloom_notification_test')).toThrow();
    expect(() => validateDatabaseIdentity('isolated-test', 'archloom_notifications', 'archloom_notification_dev')).toThrow();
  });
  it('fails closed for missing, expired or ahead offsets without losing precision', () => {
    const bounds = [{partition:0, offset:'0', low:'9007199254740993', high:'9007199254741000'}];
    expect(() => validateOffsets([{partition:0,offset:'9007199254740994'}], bounds)).not.toThrow();
    for (const offsets of [[],[{partition:0,offset:'-1'}],[{partition:0,offset:'9007199254740992'}],[{partition:0,offset:'9007199254741001'}]]) expect(() => validateOffsets(offsets,bounds)).toThrow();
  });
  it('accepts broker-delivered offsets at or after committed progress, including gaps', () => {
    expect(() => validateDeliveredOffset('9007199254740993', '9007199254740993')).not.toThrow();
    expect(() => validateDeliveredOffset('9007199254740993', '9007199254741000')).not.toThrow();
    expect(() => validateDeliveredOffset('9007199254740994', '9007199254740993')).toThrow();
    expect(() => validateDeliveredOffset(undefined, '3')).toThrow();
    expect(() => validateDeliveredOffset('3', '-1')).toThrow();
  });
});
