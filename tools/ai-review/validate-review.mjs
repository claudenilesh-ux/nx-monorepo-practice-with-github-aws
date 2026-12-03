import assert from 'node:assert/strict';
export function validateReview(r) {
  assert(r && typeof r === 'object' && !Array.isArray(r));
  const exact = (obj, keys) => assert.deepEqual(Object.keys(obj).sort(), [...keys].sort());
  exact(r,['verdict','summary','findings','unverified']);
  assert(['PASS','PARTIAL','FAIL','BLOCKED'].includes(r.verdict));
  const safe = (s,max=2000) => assert(typeof s==='string' && s.trim().length>0 && s.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s));
  safe(r.summary);
  assert(Array.isArray(r.findings) && r.findings.length<=40);
  assert(Array.isArray(r.unverified) && r.unverified.length<=40);
  for(const f of r.findings) {
    exact(f,['severity','path','line','description','recommendation']);
    assert(['required','optional','blocker'].includes(f.severity));
    safe(f.path,500); assert(!f.path.startsWith('/') && !f.path.split('/').includes('..'));
    assert(Number.isSafeInteger(f.line) && f.line>=0);
    safe(f.description); safe(f.recommendation);
  }
  for(const s of r.unverified) safe(s);
  if(r.verdict==='PASS') assert(!r.findings.some(f=>f.severity!=='optional') && r.unverified.length===0);
  return r;
}
