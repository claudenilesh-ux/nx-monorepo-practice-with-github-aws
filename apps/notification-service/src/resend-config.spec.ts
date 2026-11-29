import { isAllowedResendTestRecipient, readResendConfiguration } from './resend-config';
const base:NodeJS.ProcessEnv={RUN_DATABASE_TESTS:'1',NOTIFICATION_DELIVERY_MODE:'resend',NOTIFICATION_RESEND_LIVE_APPROVED:'1',NOTIFICATION_TEST_EVENT_ID:'11111111-1111-4111-8111-111111111111',NOTIFICATION_RESEND_ACCOUNT:'synthetic-account',NOTIFICATION_RESEND_API_KEY:'re_synthetic_only',NOTIFICATION_RESEND_SENDER:'Archloom <sender@example.invalid>',NOTIFICATION_RESEND_VERIFIED_DOMAIN:'example.invalid',NOTIFICATION_APP_ORIGIN:'https://app.example.invalid',NOTIFICATION_RESEND_TEST_RECIPIENT:'delivered@resend.dev',NOTIFICATION_RESEND_MAX_ATTEMPTS:'2'};
it('requires explicit isolated approval, a selected event, simulated recipient and bounded cap',()=>{
  expect(readResendConfiguration(base)).toMatchObject({account:'synthetic-account',maxAttempts:2});
  for(const [key,value] of Object.entries({RUN_DATABASE_TESTS:'0',NOTIFICATION_RESEND_LIVE_APPROVED:'0',NOTIFICATION_TEST_EVENT_ID:'',NOTIFICATION_RESEND_TEST_RECIPIENT:'person@example.invalid',NOTIFICATION_RESEND_MAX_ATTEMPTS:'4'})) expect(()=>readResendConfiguration({...base,[key]:value})).toThrow('INVALID_RESEND_CONFIGURATION');
});
it.each(['http://app.example.invalid','https://user@app.example.invalid','https://app.example.invalid/path'])('rejects unsafe origin %s',origin=>{
  expect(()=>readResendConfiguration({...base,NOTIFICATION_APP_ORIGIN:origin})).toThrow('INVALID_RESEND_CONFIGURATION');
});
it('rejects an unverified sender domain or missing API key',()=>{
  expect(()=>readResendConfiguration({...base,NOTIFICATION_RESEND_VERIFIED_DOMAIN:'other.invalid'})).toThrow('INVALID_RESEND_CONFIGURATION');
  expect(()=>readResendConfiguration({...base,NOTIFICATION_RESEND_API_KEY:''})).toThrow('INVALID_RESEND_CONFIGURATION');
});
it('accepts only the simulated recipient for a live smoke',()=>{
  expect(isAllowedResendTestRecipient('delivered@resend.dev')).toBe(true);
  expect(isAllowedResendTestRecipient('person@example.invalid')).toBe(false);
});
