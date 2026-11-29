import { sendResend } from './resend-adapter';

const base={apiKey:'re_synthetic_only',idempotencyKey:'project-shared/11111111-1111-4111-8111-111111111111',body:JSON.stringify({from:'sender@example.invalid',to:['recipient@example.invalid'],subject:'Synthetic',html:'<p>Example</p>',text:'Example'})};
const reply=(status:number,body:unknown,headers?:HeadersInit)=>async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers});
it('sends the exact frozen body and stable key to the fixed endpoint',async()=>{
  const transport=jest.fn(reply(200,{id:'synthetic-acceptance'}));
  expect(await sendResend({...base,transport})).toEqual({kind:'ACCEPTED',id:'synthetic-acceptance'});
  expect(transport).toHaveBeenCalledTimes(1);
  const [url,options]=transport.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://api.resend.com/emails');expect(options.body).toBe(base.body);expect(options.redirect).toBe('error');
  expect(options.headers).toMatchObject({'Idempotency-Key':base.idempotencyKey,Authorization:`Bearer ${base.apiKey}`});
});
it.each([
  [409,{name:'concurrent_idempotent_requests'},'RETRY'],
  [409,{name:'invalid_idempotent_request'},'REJECTED'],
  [400,{name:'validation_error'},'REJECTED'],
  [401,{name:'validation_error'},'REJECTED'],
  [503,{name:'service_unavailable'},'RETRY'],
  [200,{},'UNKNOWN'],
  [200,'not json','UNKNOWN'],
  [302,'','UNKNOWN'],
] as const)('classifies HTTP %s safely',async(status,body,kind)=>{
  const outcome=await sendResend({...base,transport:reply(status,body)});expect(outcome.kind).toBe(kind);expect(JSON.stringify(outcome)).not.toContain(base.apiKey);
});
it('honors a numeric Retry-After on a 429 response',async()=>{
  expect(await sendResend({...base,transport:reply(429,{name:'rate_limit_exceeded'},{'Retry-After':'420'})})).toMatchObject({kind:'RETRY',retryAfterSeconds:420});
});
it('treats timeouts and network failures as uncertain retries',async()=>{
  const never=async()=>new Promise<Response>(()=>undefined);
  expect(await sendResend({...base,transport:never,timeoutMs:10})).toMatchObject({kind:'RETRY',uncertain:true});
  expect(await sendResend({...base,transport:async()=>{throw Error('synthetic network');}})).toMatchObject({kind:'RETRY',uncertain:true});
});
it('rejects malformed credentials or idempotency keys before transport',async()=>{
  const transport=jest.fn(reply(200,{id:'ok'}));
  expect(await sendResend({...base,apiKey:'',transport})).toMatchObject({kind:'REJECTED'});
  expect(await sendResend({...base,idempotencyKey:'bad\nkey',transport})).toMatchObject({kind:'REJECTED'});
  expect(transport).not.toHaveBeenCalled();
});
it('does not leak a rejected provider response into the result',async()=>{
  const outcome=await sendResend({...base,transport:reply(409,{name:'unknown',message:'recipient@example.invalid re_synthetic_only'})});
  expect(outcome).toEqual({kind:'UNKNOWN'});
});
it('handles a date Retry-After using the injected clock',async()=>{
  const now=Date.parse('2026-01-01T00:00:00Z');
  expect(await sendResend({...base,now:()=>now,transport:reply(429,{name:'rate_limit_exceeded'},{'Retry-After':'Thu, 01 Jan 2026 00:02:00 GMT'})})).toMatchObject({kind:'RETRY',retryAfterSeconds:120});
});
it('rejects extra recipients or unsupported fields without transport',async()=>{
  const transport=jest.fn(reply(200,{id:'ok'}));
  const body=JSON.stringify({...JSON.parse(base.body),bcc:['unexpected@example.invalid']});
  expect(await sendResend({...base,body,transport})).toMatchObject({kind:'REJECTED',code:'INVALID_PAYLOAD'});
  expect(transport).not.toHaveBeenCalled();
});
it('never returns or logs provider error text containing sensitive data',async()=>{
  const log=jest.spyOn(console,'error').mockImplementation(()=>undefined);
  try {
    const outcome=await sendResend({...base,transport:async()=>{throw Error('recipient@example.invalid re_synthetic_only');}});
    expect(JSON.stringify(outcome)).not.toContain('recipient@example.invalid');expect(JSON.stringify(outcome)).not.toContain(base.apiKey);expect(log).not.toHaveBeenCalled();
  } finally {log.mockRestore();}
});
it('treats HTTP request timeouts as uncertain and retryable',async()=>{
  expect(await sendResend({...base,transport:reply(408,{name:'request_timeout'})})).toMatchObject({kind:'RETRY',uncertain:true});
});
it('never shortens an extremely long Retry-After into an early retry',async()=>{
  const outcome=await sendResend({...base,transport:reply(429,{name:'rate_limit_exceeded'},{'Retry-After':'999999999999999999999999999'})});
  expect(outcome).toMatchObject({kind:'RETRY',retryAfterSeconds:Number.MAX_SAFE_INTEGER});
});
it('treats an unknown non-transient server response as uncertain',async()=>{
  expect(await sendResend({...base,transport:reply(501,{name:'unknown'})})).toEqual({kind:'UNKNOWN'});
});
