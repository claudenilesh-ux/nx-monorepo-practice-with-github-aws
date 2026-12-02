import net from 'node:net';
import { createRedisService, RedisCommandError, reconnectDelayMs } from './redis-client';

const PASSWORD = 'test-password-xyz';

// Minimal RESP endpoint: answers every command with +OK (PING with +PONG) except the commands in `mute`,
// which are read and never answered. `rejectAuth` answers the authentication handshake with -WRONGPASS.
async function fakeRedis(options: { mute?: string[]; rejectAuth?: boolean; dropConnections?: boolean } = {}) {
  const sockets = new Set<net.Socket>();
  let connections = 0;
  const server = net.createServer((socket) => {
    connections++;
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    if (options.dropConnections) return socket.destroy();
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const text = buffer.toString('latin1');
        const header = /^\*(\d+)\r\n/.exec(text);
        if (!header) return;
        let offset = header[0].length;
        const parts: string[] = [];
        for (let i = 0; i < Number(header[1]); i++) {
          const length = /^\$(\d+)\r\n/.exec(text.slice(offset));
          if (!length) return;
          const start = offset + length[0].length;
          if (text.length < start + Number(length[1]) + 2) return;
          parts.push(text.slice(start, start + Number(length[1])));
          offset = start + Number(length[1]) + 2;
        }
        buffer = buffer.subarray(offset);
        const name = parts[0].toUpperCase();
        if (options.mute?.includes(name)) continue;
        // node-redis 6 authenticates inside HELLO 3 AUTH <user> <password>
        if ((name === 'AUTH' || (name === 'HELLO' && parts.includes('AUTH'))) && options.rejectAuth) socket.write('-WRONGPASS invalid username-password pair or user is disabled.\r\n');
        else socket.write(name === 'PING' ? '+PONG\r\n' : '+OK\r\n');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as net.AddressInfo).port,
    connections: () => connections,
    stop: async () => { for (const socket of sockets) socket.destroy(); await new Promise((resolve) => server.close(resolve)); },
  };
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!predicate() && Date.now() < end) await sleep(20);
  expect(predicate()).toBe(true);
}
const services: Array<{ close(): Promise<void> }> = [];
const make = (port: number, commandTimeoutMs = 150) => {
  const logs: string[] = [];
  const service = createRedisService({ host: '127.0.0.1', port, password: PASSWORD, commandTimeoutMs }, (message) => logs.push(message));
  services.push(service);
  return { service, logs };
};
afterEach(async () => { await Promise.all(services.splice(0).map((service) => service.close())); });

describe('Redis client lifecycle', () => {
  it('connects and runs typed commands against the endpoint', async () => {
    const fake = await fakeRedis();
    const { service } = make(fake.port);
    service.start(); service.start();
    await until(() => service.status().ready);
    await expect(service.ping()).resolves.toBe('PONG');
    expect(fake.connections()).toBe(1);
    await service.close();
    await fake.stop();
  });

  it('rejects at once, without queuing, while Redis is unavailable, and keeps retrying in the background', async () => {
    const fake = await fakeRedis({ dropConnections: true });
    const { service, logs } = make(fake.port);
    service.start();
    const started = Date.now();
    await expect(service.ping()).rejects.toMatchObject({ reason: 'unavailable' });
    expect(Date.now() - started).toBeLessThan(100);
    await until(() => fake.connections() >= 2);
    expect(service.status().ready).toBe(false);
    expect(logs.join('\n')).not.toContain(PASSWORD);
    await service.close();
    await fake.stop();
  });

  it('stops reconnecting after close, even while Redis is unavailable', async () => {
    const fake = await fakeRedis({ dropConnections: true });
    const { service } = make(fake.port);
    service.start();
    await until(() => fake.connections() >= 1);
    const began = Date.now();
    await service.close();
    expect(Date.now() - began).toBeLessThan(1000);
    expect(service.status().state).toBe('closed');
    const attempts = fake.connections();
    await sleep(700);
    expect(fake.connections()).toBe(attempts);
    await fake.stop();
  });

  it('stops after a rejected password and never exposes it', async () => {
    const fake = await fakeRedis({ rejectAuth: true });
    const { service, logs } = make(fake.port);
    service.start();
    await until(() => service.status().state === 'failed');
    expect(service.status().lastFailure).toBe('auth');
    await sleep(500);
    expect(fake.connections()).toBe(1);
    const error = await service.ping().catch((e) => e);
    expect(error).toBeInstanceOf(RedisCommandError);
    expect(`${error.message} ${logs.join(' ')}`).not.toContain(PASSWORD);
    await fake.stop();
  });

  it('times out an unanswered command with the configured deadline and a safe error', async () => {
    const fake = await fakeRedis({ mute: ['PING'] });
    const { service } = make(fake.port, 150);
    service.start();
    await until(() => service.status().ready);
    const began = Date.now();
    const error = await service.ping().catch((e) => e);
    const elapsed = Date.now() - began;
    expect(error).toMatchObject({ reason: 'timeout', message: 'Redis timeout' });
    expect(elapsed).toBeGreaterThanOrEqual(140);
    expect(elapsed).toBeLessThan(600);
    // A command timeout does not drop the connection.
    expect(service.status().ready).toBe(true);
    await service.close();
    await fake.stop();
  });

  it('bounds outstanding commands against an unresponsive endpoint', async () => {
    const fake = await fakeRedis({ mute: ['PING'] });
    const { service } = make(fake.port, 100);
    service.start();
    await until(() => service.status().ready);
    const results = await Promise.all(Array.from({ length: 200 }, () => service.ping().then(() => 'ok', (e: RedisCommandError) => e.reason)));
    expect(results.every((r) => r === 'timeout' || r === 'busy')).toBe(true);
    expect(results).toContain('busy');
    // Abandoned replies still occupy the queue, so a flood cannot grow memory without limit.
    await service.close();
    await fake.stop();
  });

  it('backs off between 100 ms and 2 s', () => {
    for (let retries = 0; retries < 12; retries++) {
      const delay = reconnectDelayMs(retries);
      expect(delay).toBeGreaterThanOrEqual(100);
      expect(delay).toBeLessThanOrEqual(2000);
    }
  });
});
