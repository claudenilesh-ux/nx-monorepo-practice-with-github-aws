import { readSmtpConfiguration, sendSmtp } from './smtp-adapter';

const config={host:'smtp.example.invalid',port:587,secure:false,user:'synthetic',password:'synthetic',from:'Archloom <sender@example.invalid>',origin:'https://app.example.invalid'};
const body=JSON.stringify({from:config.from,to:['person@example.invalid'],subject:'s',html:'h',text:'t'});
const accepted={accepted:['person@example.invalid'],rejected:[],response:'250 2.0.0 OK 1733 abc-123 - gsmtp'};
const fail=(fields:object)=>Object.assign(new Error('synthetic'),fields);
const never=()=>new Promise<never>(()=>undefined);
function run(verify:()=>Promise<unknown>,sendMail:()=>Promise<typeof accepted>,deadlineMs?:number) {
  const send=jest.fn(sendMail);const transport=jest.fn(()=>({verify,sendMail:send,close:()=>undefined}));
  return {send,transport,outcome:sendSmtp({...config,messageId:'<id@archloom.local>',body,transport,deadlineMs})};
}

it('accepts only a positive server reply and keeps a sanitized reference',async()=>{
  const r=run(async()=>true,async()=>accepted);
  expect(await r.outcome).toEqual({kind:'ACCEPTED',id:'250_2.0.0_OK_1733_abc-123_-_gsmtp'});
  expect(r.transport).toHaveBeenCalledWith(expect.objectContaining({host:config.host,port:587,secure:false,requireTLS:true}));
  expect(r.send).toHaveBeenCalledWith(expect.objectContaining({messageId:'<id@archloom.local>',envelope:{from:'sender@example.invalid',to:['person@example.invalid']}}));
  expect(await run(async()=>true,async()=>({...accepted,response:''})).outcome).toEqual({kind:'UNKNOWN'});
});
it('never sends when login fails and retries only temporary login failures',async()=>{
  for(const [error,expected] of [[fail({responseCode:535,command:'AUTH PLAIN'}),{kind:'REJECTED',code:'AUTH_OR_CONFIG'}],[fail({responseCode:454,command:'AUTH PLAIN'}),{kind:'RETRY'}],[fail({code:'ESOCKET',command:'CONN'}),{kind:'RETRY'}]] as const) {
    const r=run(async()=>{throw error;},async()=>accepted);
    expect(await r.outcome).toMatchObject(expected);expect(r.send).not.toHaveBeenCalled();
  }
});
it.each([
  ['a 4xx refusal',fail({responseCode:451,command:'DATA'}),{kind:'RETRY',uncertain:false}],
  ['a 5xx refusal',fail({responseCode:550,command:'RCPT TO'}),{kind:'REJECTED',code:'PERMANENT'}],
  ['a dropped connection',fail({code:'ECONNECTION',command:'CONN'}),{kind:'UNKNOWN'}],
  ['a 421 seen only as the connection closed',fail({responseCode:421,command:'CONN'}),{kind:'UNKNOWN'}],
  ['a socket timeout',fail({code:'ETIMEDOUT',command:'CONN'}),{kind:'UNKNOWN'}],
])('classifies %s during sending',async(_label,error,expected)=>{
  expect(await run(async()=>true,async()=>{throw error;}).outcome).toMatchObject(expected);
});
it('treats the deadline as unknown once sending has started, and never sends after it',async()=>{
  expect(await run(async()=>true,never,20).outcome).toEqual({kind:'UNKNOWN'});
  const late=run(()=>new Promise(resolve=>setTimeout(resolve,40)),async()=>accepted,10);
  expect(await late.outcome).toMatchObject({kind:'RETRY'});
  await new Promise(resolve=>setTimeout(resolve,60));
  expect(late.send).not.toHaveBeenCalled();
});
it('reads any provider from configuration and fails closed when incomplete',()=>{
  const env={NOTIFICATION_SMTP_HOST:'email-smtp.eu-west-1.amazonaws.com',NOTIFICATION_SMTP_PORT:'587',NOTIFICATION_SMTP_USER:'AKIASYNTHETIC',NOTIFICATION_SMTP_PASSWORD:'abc/+=',NOTIFICATION_SMTP_SENDER:'Archloom <a@example.com>',NOTIFICATION_APP_ORIGIN:'https://localhost:3443'};
  expect(readSmtpConfiguration(env)).toMatchObject({host:env.NOTIFICATION_SMTP_HOST,port:587,secure:false});
  expect(readSmtpConfiguration({...env,NOTIFICATION_SMTP_PORT:'465'}).secure).toBe(true);
  for(const bad of [{NOTIFICATION_SMTP_HOST:''},{NOTIFICATION_SMTP_PORT:''},{NOTIFICATION_SMTP_USER:''},{NOTIFICATION_SMTP_PASSWORD:''},{NOTIFICATION_SMTP_SECURE:'maybe'},{NOTIFICATION_SMTP_SENDER:'a@example.com, b@example.com'},{NOTIFICATION_APP_ORIGIN:'http://localhost:3000'},{NODE_TLS_REJECT_UNAUTHORIZED:'0'}]) expect(()=>readSmtpConfiguration({...env,...bad})).toThrow('INVALID_SMTP_CONFIGURATION');
});
