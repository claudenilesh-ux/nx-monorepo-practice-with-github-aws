import { randomUUID } from 'node:crypto';

type Ledger = {
  createMany(args: {data: {providerKey:string; fingerprint:string; acceptanceId:string}[]; skipDuplicates:boolean}): PromiseLike<unknown>;
  findUniqueOrThrow(args: {where:{providerKey:string}}): PromiseLike<{fingerprint:string; acceptanceId:string}>;
};

export class MockProvider {
  constructor(private readonly ledger: Ledger) {}
  async send(providerKey: string, fingerprint: string): Promise<string> {
    await this.ledger.createMany({data:[{providerKey,fingerprint,acceptanceId:randomUUID()}],skipDuplicates:true});
    const entry = await this.ledger.findUniqueOrThrow({where:{providerKey}});
    if (entry.fingerprint !== fingerprint) throw new Error('PAYLOAD_CONFLICT');
    return entry.acceptanceId;
  }
}
