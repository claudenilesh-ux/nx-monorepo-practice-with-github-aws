import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
const [,, bundle, outDir] = process.argv;
const dir = mkdtempSync(process.env.TMPDIR + 'exp');
writeFileSync(dir + '/p.html', `<!doctype html><meta charset="utf-8"><script src="file://${bundle}"></script>`);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${dir}/ud`, '--no-first-run', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { await fetch('http://127.0.0.1:9334/json/version'); break; } catch { await new Promise(r => setTimeout(r, 500)); } }
const t = await (await fetch('http://127.0.0.1:9334/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.navigate', { url: `file://${dir}/p.html` }); await new Promise(r => setTimeout(r, 2000));
const res = await send('Runtime.evaluate', { expression: 'run()', awaitPromise: true, returnByValue: true });
if (!res.result?.result?.value) { console.error(JSON.stringify(res).slice(0, 2000)); process.exit(1); }
const v = res.result.result.value; mkdirSync(outDir, { recursive: true });
const summary = {};
for (const [k, x] of Object.entries(v)) { summary[k] = { pixels: x.pixels, png: x.png }; writeFileSync(`${outDir}/${k.replace(/\//g, '__')}.png`, Buffer.from(x.dataUrl.split(',')[1], 'base64')); }
writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 1));
console.log(Object.keys(summary).length, 'outputs');
ws.close(); chrome.kill();
