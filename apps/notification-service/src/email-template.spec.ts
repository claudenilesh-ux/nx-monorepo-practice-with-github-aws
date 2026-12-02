import { renderProjectAccessEmail } from './email-template';

const base={projectId:'11111111-1111-4111-8111-111111111111',projectName:'Northstar <script>alert("x")</script> & "partners"',origin:'https://app.example.invalid'};
it.each(['EDITOR','VIEWER'] as const)('renders %s safely for the canonical project route',role=>{
  const result=renderProjectAccessEmail({...base,role});
  expect(result.html).toContain('Northstar &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;partners&quot;');
  expect(result.html).not.toContain('<script>');
  expect(result.html).toContain(role==='EDITOR'?'Editor access':'Viewer access');
  expect(result.html).toContain('https://app.example.invalid/editor/11111111-1111-4111-8111-111111111111');
  expect(result.text).toContain(base.projectName);
  expect(result.text).toContain('Diagram changes are not synchronized between accounts.');
});
it.each(['http://example.invalid','https://user@example.invalid','https://example.invalid/path','https://example.invalid/?token=example','https://example.invalid/#fragment'])('rejects an untrusted origin %s',origin=>{
  expect(()=>renderProjectAccessEmail({...base,origin,role:'VIEWER'})).toThrow('INVALID_APP_ORIGIN');
});
it('rejects an invalid project identity',()=>{
  expect(()=>renderProjectAccessEmail({...base,projectId:'../elsewhere',role:'VIEWER'})).toThrow('INVALID_PROJECT_ID');
});
it('sets the Arial font stack inline on every text element',()=>{
  const {html}=renderProjectAccessEmail({...base,role:'EDITOR'});
  const tags=[...html.matchAll(/<(body|td|p|h1|strong|span|a|div)\b[^>]*>/g)].map(match=>match[0]);
  expect(tags).toHaveLength(14);
  for(const tag of tags) expect(tag).toContain('font-family:Arial,Helvetica,sans-serif');
});
