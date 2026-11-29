import { createCipheriv, randomBytes } from 'node:crypto';
import { classifyDeliveryFailure, retryAt, sealSnapshot, openSnapshot } from './delivery-policy';

describe('delivery policy', () => {
  it('schedules bounded retries and respects expiry', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const expiry = new Date('2026-01-01T01:00:00Z');
    expect(retryAt(1, now, expiry)?.getTime()).toBe(now.getTime() + 60000);
    expect(retryAt(2, now, expiry)?.getTime()).toBe(now.getTime() + 300000);
    expect(retryAt(3, now, expiry)).toBeNull();
    expect(retryAt(1, now, expiry, 3600)).toBeNull();
    expect(retryAt(1, now, expiry, 120)?.getTime()).toBe(now.getTime() + 120000);
  });
  it('treats unknown failures as permanent', () => {
    expect(classifyDeliveryFailure(429)).toBe('RETRY');
    expect(classifyDeliveryFailure(503)).toBe('RETRY');
    expect(classifyDeliveryFailure(400)).toBe('PERMANENT');
    expect(classifyDeliveryFailure(302)).toBe('PERMANENT');
  });
  it('authenticates encrypted snapshots and rejects tampering', () => {
    const key = randomBytes(32);
    const value = Buffer.from('{"email":"synthetic@example.invalid"}');
    const sealed = sealSnapshot(value, key);
    expect(sealed.includes(value)).toBe(false);
    expect(openSnapshot(sealed, key)).toEqual(value);
    sealed[sealed.length - 1] ^= 1;
    expect(() => openSnapshot(sealed, key)).toThrow();
    expect(() => createCipheriv('aes-256-gcm', Buffer.alloc(1), Buffer.alloc(12))).toThrow();
  });
});
