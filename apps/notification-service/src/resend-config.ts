export type ResendConfiguration={account:string;apiKey:string;sender:string;verifiedDomain:string;origin:string;maxAttempts:number};

export function validateResendConfiguration(config:ResendConfiguration):boolean {
  if(!/^[A-Za-z0-9._-]{1,128}$/.test(config.account) || !/^[\x21-\x7e]{1,512}$/.test(config.apiKey) || !Number.isInteger(config.maxAttempts) || config.maxAttempts<1 || config.maxAttempts>3) return false;
  const wrapped=/^(?:[A-Za-z0-9 ._-]{1,80} <([^<>]+)>|([^<>]+))$/.exec(config.sender);
  const sender=wrapped && /^[A-Za-z0-9.!#$%&'*+\x2f=?^_`{|}~-]+@([A-Za-z0-9.-]+)$/.exec(wrapped[1] || wrapped[2]);
  if(!sender || sender[1].toLowerCase()!==config.verifiedDomain.toLowerCase() || !/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(config.verifiedDomain)) return false;
  try {const url=new URL(config.origin);return url.protocol==='https:' && !!url.hostname && !url.username && !url.password && url.pathname==='/' && !url.search && !url.hash;}catch{return false;}
}

export function isAllowedResendTestRecipient(email:string):boolean { return email==='delivered@resend.dev'; }

export function readResendConfiguration(env:NodeJS.ProcessEnv):ResendConfiguration {
  if(env.RUN_DATABASE_TESTS!=='1' || env.NOTIFICATION_DELIVERY_MODE!=='resend' || env.NOTIFICATION_RESEND_LIVE_APPROVED!=='1' || !isAllowedResendTestRecipient(env.NOTIFICATION_RESEND_TEST_RECIPIENT || '') || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(env.NOTIFICATION_TEST_EVENT_ID || '') || !/^[1-3]$/.test(env.NOTIFICATION_RESEND_MAX_ATTEMPTS || '')) throw new Error('INVALID_RESEND_CONFIGURATION');
  const config={account:env.NOTIFICATION_RESEND_ACCOUNT || '',apiKey:env.NOTIFICATION_RESEND_API_KEY || '',sender:env.NOTIFICATION_RESEND_SENDER || '',verifiedDomain:env.NOTIFICATION_RESEND_VERIFIED_DOMAIN || '',origin:env.NOTIFICATION_APP_ORIGIN || '',maxAttempts:Number(env.NOTIFICATION_RESEND_MAX_ATTEMPTS)};
  if(!validateResendConfiguration(config)) throw new Error('INVALID_RESEND_CONFIGURATION');
  return config;
}
