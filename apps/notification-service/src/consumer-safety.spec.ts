import { validateConsumerConfig, validateOffsets } from './consumer-safety';

describe('consumer isolation and offsets', () => {
  const env = { RUN_DATABASE_TESTS:'1', KAFKA_BROKERS:'127.0.0.1:9092', KAFKA_TOPIC:'archloom-notification-test-topic', KAFKA_GROUP_ID:'archloom-notification-test-group' };
  it('accepts only explicit disposable local targets', () => {
    expect(validateConsumerConfig(env).brokers).toEqual(['127.0.0.1:9092']);
    for (const bad of [{KAFKA_BROKERS:'cloud.example:9092'}, {KAFKA_TOPIC:'archloom.project-access-granted.v1'}, {KAFKA_GROUP_ID:'archloom-notifications-v1'}, {RUN_DATABASE_TESTS:'0'}]) expect(() => validateConsumerConfig({...env,...bad})).toThrow();
  });
  it('fails closed for missing, expired or ahead offsets without losing precision', () => {
    const bounds = [{partition:0, offset:'0', low:'9007199254740993', high:'9007199254741000'}];
    expect(() => validateOffsets([{partition:0,offset:'9007199254740994'}], bounds)).not.toThrow();
    for (const offsets of [[],[{partition:0,offset:'-1'}],[{partition:0,offset:'9007199254740992'}],[{partition:0,offset:'9007199254741001'}]]) expect(() => validateOffsets(offsets,bounds)).toThrow();
  });
});
