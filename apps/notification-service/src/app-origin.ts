type Transport = (url:string, options:RequestInit) => Promise<Response>;

export async function verifyHttpsOrigin(origin:string, transport:Transport = fetch):Promise<void> {
  let url:URL;
  try { url=new URL(origin); } catch { throw new Error('INVALID_APP_ORIGIN'); }
  if (url.protocol!=='https:' || !url.hostname || url.username || url.password || url.pathname!=='/' || url.search || url.hash || process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0') throw new Error('INVALID_APP_ORIGIN');
  try {
    const response=await transport(url.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(5000)});
    if (response.status<200 || response.status>=400) throw new Error();
    const location=response.headers.get('location');
    if (location && new URL(location,url).origin!==url.origin) throw new Error();
    await response.body?.cancel();
  } catch { throw new Error('APP_ORIGIN_UNAVAILABLE'); }
}
