type Outcome =
  | {kind:'ACCEPTED';id:string}
  | {kind:'RETRY';uncertain:boolean;retryAfterSeconds:number}
  | {kind:'REJECTED';code:'INVALID_CONFIGURATION'|'INVALID_PAYLOAD'|'AUTH_OR_CONFIG'|'IDEMPOTENCY_CONFLICT'|'PERMANENT'}
  | {kind:'UNKNOWN'};
type Transport = (url:string,options:RequestInit)=>Promise<Response>;
type Options = {apiKey:string;idempotencyKey:string;body:string;transport:Transport;timeoutMs?:number;now?:()=>number};

function retryAfter(header:string|null,now:number):number {
  if(!header) return 0;
  if(/^\d+$/.test(header)) {const seconds=Number(header);return Number.isSafeInteger(seconds)?seconds:Number.MAX_SAFE_INTEGER;}
  const date=Date.parse(header);return Number.isFinite(date)?Math.max(0,Math.ceil((date-now)/1000)):0;
}

async function readJson(response:Response):Promise<unknown> {
  if(!response.body) throw new Error('EMPTY_RESPONSE');
  const reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>8192){await reader.cancel();throw new Error('RESPONSE_TOO_LARGE');}chunks.push(part.value);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function sendResend(options:Options):Promise<Outcome> {
  if(!/^[\x21-\x7e]{1,512}$/.test(options.apiKey) || !/^[\x21-\x7e]{1,256}$/.test(options.idempotencyKey) || typeof options.transport!=='function') return {kind:'REJECTED',code:'INVALID_CONFIGURATION'};
  try {
    if(Buffer.byteLength(options.body)>1024*1024) throw new Error();
    const value:unknown=JSON.parse(options.body);
    if(!value || typeof value!=='object' || Array.isArray(value)) throw new Error();
    const payload=value as Record<string,unknown>;
    if(Object.keys(payload).sort().join(',') !== 'from,html,subject,text,to') throw new Error();
    if(typeof payload.from!=='string' || !payload.from || !Array.isArray(payload.to) || payload.to.length!==1 || typeof payload.to[0]!=='string' || !payload.to[0] || typeof payload.subject!=='string' || !payload.subject || typeof payload.html!=='string' || !payload.html || typeof payload.text!=='string' || !payload.text) throw new Error();
  } catch {return {kind:'REJECTED',code:'INVALID_PAYLOAD'};}
  const timeout=options.timeoutMs ?? 10000;
  if(!Number.isFinite(timeout) || timeout<=0 || timeout>10000) return {kind:'REJECTED',code:'INVALID_CONFIGURATION'};
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async ():Promise<Outcome>=>{
        const response=await options.transport('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${options.apiKey}`,'Content-Type':'application/json','Idempotency-Key':options.idempotencyKey},body:options.body,redirect:'error',signal:controller.signal});
        if(response.status===408) return {kind:'RETRY',uncertain:true,retryAfterSeconds:retryAfter(response.headers.get('retry-after'),(options.now ?? Date.now)())};
        if(response.status===429) return {kind:'RETRY',uncertain:false,retryAfterSeconds:retryAfter(response.headers.get('retry-after'),(options.now ?? Date.now)())};
        if([500,502,503,504].includes(response.status)) return {kind:'RETRY',uncertain:true,retryAfterSeconds:retryAfter(response.headers.get('retry-after'),(options.now ?? Date.now)())};
        if(response.status===409){
          let name:unknown;try {const body=await readJson(response);name=body && typeof body==='object' && 'name' in body ? body.name : undefined;}catch{return {kind:'UNKNOWN'};}
          if(name==='concurrent_idempotent_requests')return {kind:'RETRY',uncertain:true,retryAfterSeconds:retryAfter(response.headers.get('retry-after'),(options.now ?? Date.now)())};
          if(name==='invalid_idempotent_request')return {kind:'REJECTED',code:'IDEMPOTENCY_CONFLICT'};
          return {kind:'UNKNOWN'};
        }
        if(response.status>=400 && response.status<=499) return {kind:'REJECTED',code:response.status===401 || response.status===403?'AUTH_OR_CONFIG':response.status===400?'INVALID_PAYLOAD':'PERMANENT'};
        if(response.status<200 || response.status>=300) return {kind:'UNKNOWN'};
        try {const body=await readJson(response);const id=body && typeof body==='object' && 'id' in body ? body.id : undefined;return typeof id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)?{kind:'ACCEPTED',id}:{kind:'UNKNOWN'};}catch{return {kind:'UNKNOWN'};}
      })(),
      new Promise<Outcome>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve({kind:'RETRY',uncertain:true,retryAfterSeconds:0});},timeout);}),
    ]);
  } catch {return {kind:'RETRY',uncertain:true,retryAfterSeconds:0};}
  finally {if(timer)clearTimeout(timer);}
}
