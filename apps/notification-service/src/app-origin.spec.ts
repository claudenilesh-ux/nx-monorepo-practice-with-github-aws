import { verifyHttpsOrigin } from './app-origin';

it('accepts a reachable HTTPS origin and same-origin redirect',async()=>{
  await expect(verifyHttpsOrigin('https://localhost:3443',async()=>new Response(null,{status:302,headers:{location:'/sign-in'}}))).resolves.toBeUndefined();
});
it('rejects insecure, unavailable and off-origin targets',async()=>{
  await expect(verifyHttpsOrigin('http://localhost:3443',async()=>new Response())).rejects.toThrow('INVALID_APP_ORIGIN');
  await expect(verifyHttpsOrigin('https://localhost:3443',async()=>new Response(null,{status:302,headers:{location:'https://elsewhere.invalid/'}}))).rejects.toThrow('APP_ORIGIN_UNAVAILABLE');
  await expect(verifyHttpsOrigin('https://localhost:3443',async()=>new Response(null,{status:503}))).rejects.toThrow('APP_ORIGIN_UNAVAILABLE');
});
it('rejects an environment that disables TLS verification',async()=>{
  const before=process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  process.env.NODE_TLS_REJECT_UNAUTHORIZED='0';
  try { await expect(verifyHttpsOrigin('https://localhost:3443',async()=>new Response())).rejects.toThrow('INVALID_APP_ORIGIN'); }
  finally { if(before===undefined)delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;else process.env.NODE_TLS_REJECT_UNAUTHORIZED=before; }
});
