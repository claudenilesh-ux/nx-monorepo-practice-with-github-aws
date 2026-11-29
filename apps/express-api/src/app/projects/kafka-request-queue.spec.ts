const RequestQueue = require('kafkajs/src/network/requestQueue');

describe('KafkaJS request queue repair', () => {
  it('does not schedule idle checks, but schedules throttled pending work', () => {
    const queue = new RequestQueue({ logger: { debug: jest.fn(), warn: jest.fn() }, clientId: 'test', broker: 'loopback' });
    queue.scheduleCheckPendingRequests();
    expect(queue.throttleCheckTimeoutId).toBeNull();
    queue.pending.push({});
    queue.throttledUntil = Date.now() + 1000;
    queue.scheduleCheckPendingRequests();
    expect(queue.throttleCheckTimeoutId).not.toBeNull();
    queue.destroy();
  });
});
