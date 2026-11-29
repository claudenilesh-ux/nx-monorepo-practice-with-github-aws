import { MockProvider } from './mock-provider';

test('stable key replays an acceptance and rejects a different fingerprint', async () => {
  const entries = new Map<string, {fingerprint:string; acceptanceId:string}>();
  const ledger = {
    createMany: async ({data}: {data: {providerKey:string; fingerprint:string; acceptanceId:string}[]; skipDuplicates:boolean}) => {
      const row = data[0]; if (!entries.has(row.providerKey)) entries.set(row.providerKey, row); return {count:1};
    },
    findUniqueOrThrow: async ({where}: {where:{providerKey:string}}) => entries.get(where.providerKey) ?? (() => { throw new Error('missing'); })(),
  };
  const provider = new MockProvider(ledger);
  const first = await provider.send('project-shared/event', 'fingerprint');
  expect(await provider.send('project-shared/event', 'fingerprint')).toEqual(first);
  await expect(provider.send('project-shared/event', 'different')).rejects.toThrow('PAYLOAD_CONFLICT');
  expect(entries.size).toBe(1);
});
