export type SmtpConfiguration={host:string;port:number;secure:boolean;user:string;password:string;from:string;origin:string};
type Mailer={verify():Promise<unknown>;sendMail(message:object):Promise<{accepted?:unknown;rejected?:unknown;response?:unknown}>;close():void};
export type SmtpTransport=(options:object)=>Mailer;
type Outcome =
  | {kind:'ACCEPTED';id:string}
  | {kind:'RETRY';uncertain:false;retryAfterSeconds:0}
  | {kind:'REJECTED';code:'INVALID_PAYLOAD'|'AUTH_OR_CONFIG'|'PERMANENT'}
  | {kind:'UNKNOWN'};

// Must stay below the 35 seconds of lease the delivery worker reserves.
const SMTP_DEADLINE_MS=30000;

export function senderAddress(from:string):string|undefined {
  const match=/^(?:[A-Za-z0-9 ._-]{1,80} <([^<>\s]+)>|([^<>\s]+))$/.exec(from);
  const address=match?.[1] ?? match?.[2] ?? '';
  return /^[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(address) ? address : undefined;
}

export function validateSmtpConfiguration(config:SmtpConfiguration):boolean {
  if(!/^(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(config.host) || !Number.isInteger(config.port) || config.port<1 || config.port>65535 || !/^[\x21-\x7e]{1,256}$/.test(config.user) || !/^[\x20-\x7e]{1,512}$/.test(config.password) || !senderAddress(config.from)) return false;
  try {const url=new URL(config.origin);return url.protocol==='https:' && !url.username && !url.password && url.pathname==='/' && !url.search && !url.hash;}catch{return false;}
}

// Provider choice is configuration only: any SMTP server with TLS and a login.
export function readSmtpConfiguration(env:NodeJS.ProcessEnv):SmtpConfiguration {
  const secure=env.NOTIFICATION_SMTP_SECURE || String(env.NOTIFICATION_SMTP_PORT==='465');
  const config={host:env.NOTIFICATION_SMTP_HOST || '',port:Number(env.NOTIFICATION_SMTP_PORT),secure:secure==='true',user:env.NOTIFICATION_SMTP_USER || '',password:env.NOTIFICATION_SMTP_PASSWORD || '',from:env.NOTIFICATION_SMTP_SENDER || '',origin:env.NOTIFICATION_APP_ORIGIN || ''};
  if(!['true','false'].includes(secure) || env.NODE_TLS_REJECT_UNAUTHORIZED==='0' || !validateSmtpConfiguration(config)) throw new Error('INVALID_SMTP_CONFIGURATION');
  return config;
}

// secure=true is TLS from the first byte; otherwise the connection must upgrade with STARTTLS before login.
function open(config:SmtpConfiguration,transport:SmtpTransport):Mailer {
  return transport({host:config.host,port:config.port,secure:config.secure,requireTLS:true,auth:{user:config.user,pass:config.password},connectionTimeout:5000,greetingTimeout:5000,dnsTimeout:5000,socketTimeout:10000,disableFileAccess:true,disableUrlAccess:true,logger:false});
}

// Logs in without sending a message.
export async function verifySmtpLogin(config:SmtpConfiguration,transport:SmtpTransport):Promise<void> {
  const mailer=open(config,transport);
  try { await mailer.verify(); } catch { throw new Error('SMTP_LOGIN_FAILED'); } finally { mailer.close(); }
}

// A complete server refusal. Nodemailer also reports dropped connections as CONN, at any stage.
function refusal(error:unknown):number|undefined {
  const value=(error && typeof error==='object' ? error : {}) as {responseCode?:unknown;command?:unknown};
  return typeof value.responseCode==='number' && value.responseCode>=400 && value.responseCode<=599 && value.command!=='CONN' ? value.responseCode : undefined;
}

// SMTP has no idempotency key: once sending starts, only an explicit refusal proves non-delivery.
export async function sendSmtp(options:SmtpConfiguration & {messageId:string;body:string;transport:SmtpTransport;deadlineMs?:number}):Promise<Outcome> {
  const retry:Outcome={kind:'RETRY',uncertain:false,retryAfterSeconds:0};
  let message:{from:string;to:string[];subject:string;html:string;text:string};
  try { message=JSON.parse(options.body); if(message.to.length!==1) throw new Error(); } catch { return {kind:'REJECTED',code:'INVALID_PAYLOAD'}; }
  const mailer=open(options,options.transport);
  let sending=false;let expired=false;let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await Promise.race([
      (async ():Promise<Outcome>=>{
        try { await mailer.verify(); }
        catch(error) { const code=refusal(error); return code!==undefined && code>=500 ? {kind:'REJECTED',code:'AUTH_OR_CONFIG'} : retry; }
        if(expired) return retry;
        sending=true;
        try {
          const info=await mailer.sendMail({...message,messageId:options.messageId,envelope:{from:senderAddress(options.from),to:message.to}});
          const accepted=Array.isArray(info.accepted) && info.accepted.length===1 && typeof info.response==='string' && /^2\d\d/.test(info.response);
          return accepted ? {kind:'ACCEPTED',id:String(info.response).replace(/[^A-Za-z0-9._-]+/g,'_').slice(0,128)} : {kind:'UNKNOWN'};
        } catch(error) { const code=refusal(error); return code===undefined ? {kind:'UNKNOWN'} : code<500 ? retry : {kind:'REJECTED',code:'PERMANENT'}; }
      })(),
      new Promise<Outcome>(resolve=>{timer=setTimeout(()=>{expired=true;resolve(sending?{kind:'UNKNOWN'}:retry);},options.deadlineMs ?? SMTP_DEADLINE_MS);}),
    ]);
  } finally { clearTimeout(timer); mailer.close(); }
}
