import type { Request, Response } from 'express';
import { rateLimit } from './rate-limit';

it('limits a person for a minute, then forgets them', () => {
  let t = 1_000_000;
  const seen = new Map<string, number[]>(), refuse = jest.fn(), next = jest.fn();
  const limit = rateLimit(2, 'heavy', refuse, () => t, seen);
  const ask = (userId: string) => limit({} as Request, { locals: { userId } } as unknown as Response, next);
  ask('a'); t += 10_000; ask('a'); ask('a');
  expect(next).toHaveBeenCalledTimes(2);
  expect(refuse).toHaveBeenCalledWith(expect.anything(), 50);
  t += 50_000; ask('b'); // a's first request is a minute old, the second is not: still counted
  expect([...seen.keys()]).toEqual(['a:heavy', 'b:heavy']);
  ask('a'); ask('a');
  expect(refuse).toHaveBeenCalledTimes(2);
  t += 60_000; ask('c');
  expect([...seen.keys()]).toEqual(['c:heavy']); // expired people are gone, not only their old requests
});
