import { randomUUID } from 'node:crypto';
import { ingest } from './consumer-store';
import type { PrismaClient } from './generated/client';
import { classifyRecord } from './consumer-record';

it('uses the immutable v2 event binding, never the consumer startup mode', async () => {
  const projectId=randomUUID();
  const event={eventId:randomUUID(),eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:2,deliveryMode:'smtp',projectId,grantId:randomUUID(),recipientUserId:'synthetic',role:'VIEWER',occurredAt:new Date().toISOString()};
  const createMany=jest.fn().mockResolvedValue({count:1});
  const db={notificationJob:{createMany}} as unknown as PrismaClient;
  const source={topic:'archloom-local-project-access-live',partition:0,offset:'0',key:Buffer.from(projectId),value:Buffer.from(JSON.stringify(event))};
  expect(await ingest(db,source,Date.now(),'local-development')).toBe('created');
  expect(createMany.mock.calls[0][0].data[0]).toMatchObject({environment:'local-development',mode:'smtp'});
  expect(createMany.mock.calls[0][0].data[0]).not.toHaveProperty('deliveryMode');
});

it('quarantines live-bound events arriving on the mock topic', async () => {
  const projectId=randomUUID();
  const event={eventId:randomUUID(),eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:2,deliveryMode:'smtp',projectId,grantId:randomUUID(),recipientUserId:'synthetic',role:'VIEWER',occurredAt:new Date().toISOString()};
  let quarantine:Record<string,unknown>={}, failure:Record<string,unknown>={};
  const tx={eventQuarantine:{createMany:async({data}:{data:Record<string,unknown>[]})=>{quarantine=data[0];},findUnique:async()=>quarantine},failureOutbox:{createMany:async({data}:{data:Record<string,unknown>[]})=>{failure=data[0];},findUnique:async()=>failure}};
  const createMany=jest.fn();
  const db={notificationJob:{createMany},$transaction:async(fn:(value:typeof tx)=>Promise<void>)=>fn(tx)} as unknown as PrismaClient;
  const source={topic:'archloom-local-project-access',partition:0,offset:'0',key:Buffer.from(projectId),value:Buffer.from(JSON.stringify(event))};
  expect(await ingest(db,source,Date.now(),'local-development')).toBe('quarantined');
  expect(failure.reason).toBe('MODE_TOPIC_CONFLICT');
  expect(createMany).not.toHaveBeenCalled();
});

it('binds a local-development job to mock delivery at insertion', async () => {
  const projectId = randomUUID();
  const event = {eventId:randomUUID(), eventType:'PROJECT_ACCESS_GRANTED', schemaVersion:1, projectId, grantId:randomUUID(), recipientUserId:'synthetic', role:'VIEWER', occurredAt:new Date().toISOString()};
  const createMany = jest.fn().mockResolvedValue({count:1});
  const db = {notificationJob:{createMany}} as unknown as PrismaClient;
  const source = {topic:'archloom-local-project-access',partition:0,offset:'0',key:Buffer.from(projectId),value:Buffer.from(JSON.stringify(event))};
  expect(await ingest(db, source, Date.now(), 'local-development')).toBe('created');
  expect(createMany.mock.calls[0][0].data[0]).toMatchObject({environment:'local-development',mode:'mock'});
});

it('never converts an existing mock job into an smtp job', async () => {
  const projectId=randomUUID();const eventId=randomUUID();const grantId=randomUUID();
  const event={eventId,eventType:'PROJECT_ACCESS_GRANTED',schemaVersion:2,deliveryMode:'smtp',projectId,grantId,recipientUserId:'synthetic',role:'VIEWER',occurredAt:new Date().toISOString()};
  const source={topic:'archloom-local-project-access-live',partition:0,offset:'0',key:Buffer.from(projectId),value:Buffer.from(JSON.stringify(event))};
  const classified=classifyRecord(source.value,source.key,Date.now());
  if(classified.kind==='invalid')throw new Error('Invalid fixture');
  let quarantined:Record<string,unknown>={};let failure:Record<string,unknown>={};
  const tx={eventQuarantine:{createMany:async({data}:{data:Record<string,unknown>[]})=>{quarantined=data[0];},findUnique:async()=>quarantined},failureOutbox:{createMany:async({data}:{data:Record<string,unknown>[]})=>{failure=data[0];},findUnique:async()=>failure}};
  const createMany=jest.fn().mockResolvedValue({count:0});
  const db={notificationJob:{createMany,findMany:async()=>[{eventId,grantId,fingerprint:classified.fingerprint,environment:'local-development',mode:'mock'}]},$transaction:async(fn:(value:typeof tx)=>Promise<void>)=>fn(tx)} as unknown as PrismaClient;
  expect(await ingest(db,source,Date.now(),'local-development')).toBe('quarantined');
  expect(failure.reason).toBe('IDENTITY_CONFLICT');
});
