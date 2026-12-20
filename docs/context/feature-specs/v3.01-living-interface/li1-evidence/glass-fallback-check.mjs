// LI-1 evidence: real served CSS, real cascade, computed .glass styles in both looks and themes under default,
// prefers-reduced-transparency (CDP Emulation.setEmulatedMedia) and the no-backdrop-filter @supports branch.
// Usage (local stack on :3000): node glass-fallback-check.mjs <each stylesheet URL of /ui-v2/editor/<id>>

import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
const css = process.argv.slice(2);
const base = 'http://localhost:3000';
const texts = await Promise.all(css.map(h => fetch(h).then(r => r.text())));
const all = texts.join('\n');
const nosup = all.replace(/@supports not \(\(-webkit-backdrop-filter: blur\(1px\)\) or \(backdrop-filter: blur\(1px\)\)\)/g, '@supports (display: block)');
const page = (c) => `<!doctype html><style>${c}</style>` + ['clear-glass','classic'].flatMap(l => ['light','dark'].map(t => `<div data-ui="v2" data-look="${l}" data-theme="${t}" id="${l}-${t}"><div class="glass">x</div><div class="glass-small">x</div></div>`)).join('');
const dir = mkdtempSync(process.env.TMPDIR + 'glass');
writeFileSync(dir + '/a.html', page(all)); writeFileSync(dir + '/b.html', page(nosup));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${dir}/ud`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
for (let i=0;i<60;i++){ try { await fetch('http://127.0.0.1:9333/json/version'); break; } catch { await new Promise(r=>setTimeout(r,500)); } }
const t = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const read = async () => (await send('Runtime.evaluate', { returnByValue: true, expression: `Object.fromEntries([...document.querySelectorAll('[data-ui]')].map(r=>{const g=getComputedStyle(r.querySelector('.glass'));const s=getComputedStyle(r.querySelector('.glass-small'));return [r.id,{glass:g.backgroundColor+' | img '+g.backgroundImage.slice(0,22)+' | blur '+g.backdropFilter, small:s.backgroundColor, ringW:getComputedStyle(r).getPropertyValue('--focus-ring-width')||'(unset)'}]}))` })).result.value;
for (const [name, file, feat] of [['default', 'a', []], ['reduced-transparency', 'a', [{ name: 'prefers-reduced-transparency', value: 'reduce' }]], ['no-backdrop-filter (@supports branch forced)', 'b', []]]) {
  await send('Emulation.setEmulatedMedia', { features: feat });
  await send('Page.navigate', { url: `file://${dir}/${file}.html` }); await new Promise(r => setTimeout(r, 800));
  console.log('== ' + name); console.log(JSON.stringify(await read(), null, 1));
}
ws.close(); chrome.kill();
