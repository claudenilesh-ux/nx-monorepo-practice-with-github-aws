// Authenticated web performance run against whatever build serves http://localhost:3000 (Clerk pins tokens to it).
// Headless Chrome, fresh profile, Owner development test account (email code 424242), real CDP input events.
// usage: node perf-auth.mjs <label> <runs>   -> one JSON line per run
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
const [label, runs = '1'] = process.argv.slice(2);
const ORIGIN = 'http://localhost:3000', PROJECT = '54e4af60-52bb-4c5e-8d50-640dbaa0accd', EMAIL = 'archloom-owner+clerk_test@example.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = v => Math.round(v * 10) / 10;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const frames = d => ({ frames: d.length, fps: round(d.length / (d.reduce((a, b) => a + b, 0) / 1000 || 1)), p95ms: round(pct(d, 0.95)), maxms: round(Math.max(0, ...d)), over25: d.filter(x => x > 25).length, over50: d.filter(x => x > 50).length,
  // spec 05 §2 slow-frame gate: share of frame intervals over 16.7 ms (raw), and over 20 ms (vsync jitter excluded)
  pctOver16_7: round(100 * d.filter(x => x > 16.7).length / (d.length || 1)), pctOver20: round(100 * d.filter(x => x > 20).length / (d.length || 1)) });

async function run(port) {
  const dir = mkdtempSync('/private/tmp/claude-501/s/360459719878/scratchpad/cdpa-');
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(250); } }
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = new Map(); let requests = 0;
    ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m.result ?? m.error); pend.delete(m.id); } if (m.method === 'Network.requestWillBeSent') requests++; };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
    const until = async (x, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(x)) return true; await sleep(250); } throw new Error('timeout: ' + x.slice(0,60) + ' @ ' + await ev(`location.pathname+' | '+document.body.innerText.slice(0,200).replace(/\\s+/g,' ')`)); };
    // centre of the first visible element whose accessible label or text matches
    const find = q => ev(`(() => { const q=${JSON.stringify(q)}; for (const el of document.querySelectorAll('button,a,[role=button],input,textarea,[role=img],img,canvas,svg,[aria-label]')) {
      const n=(el.getAttribute('aria-label')||el.textContent||el.getAttribute('name')||'').trim(); const r=el.getBoundingClientRect();
      if (r.width>0 && r.height>0 && (n===q || n.startsWith(q))) return {x:r.x+r.width/2,y:r.y+r.height/2}; } return null; })()`);
    const click = async q => { const p = await find(q); if (!p) throw new Error('not found: ' + q);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); };
    await send('Network.enable'); await send('Page.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__m={lcp:0,cls:0,ev:[]};
      new PerformanceObserver(l=>{for(const e of l.getEntries())__m.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__m.cls+=e.value}).observe({type:'layout-shift',buffered:true});
      new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.interactionId)__m.ev.push({n:e.name,d:e.duration,id:e.interactionId})}).observe({type:'event',buffered:true,durationThreshold:16});
      window.__rec=()=>{const d=[];let last=performance.now(),on=true;const f=t=>{if(!on)return;d.push(t-last);last=t;requestAnimationFrame(f)};requestAnimationFrame(f);return ()=>{on=false;return d.slice(1)}};` });
    // sign in: email, then the email-code method (never the password)
    await send('Page.navigate', { url: ORIGIN + '/sign-in' }); await until(`!!document.querySelector('input[name=identifier]')`);
    await ev(`document.querySelector('input[name=identifier]').focus()`); await send('Input.insertText', { text: EMAIL });
    await sleep(500); await click('Continue');
    await until(`[...document.querySelectorAll('a,button')].some(e=>e.textContent.trim()==='Use another method')`); await click('Use another method');
    await until(`[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Email code to'))`); await click('Email code to');
    await until(`document.body.innerText.includes('Resend')`); await sleep(1500);
    await until(`!!document.querySelector('input[autocomplete=one-time-code], input[name=code], input[inputmode=numeric]')`);
    await ev(`(document.querySelector('input[autocomplete=one-time-code], input[name=code], input[inputmode=numeric]')).focus()`); await send('Input.insertText', { text: '424242' });
    await until(`location.pathname.startsWith('/editor') || location.pathname==='/'`, 40000);
    // workspace load
    requests = 0; const t0 = Date.now();
    await send('Page.navigate', { url: `${ORIGIN}/ui-v2/editor/${PROJECT}` });
    await until(`!!document.querySelector('[aria-label="Story frame"]')`, 60000); const ready = Date.now() - t0; await sleep(3000);
    const load = await ev(`({lcp:__m.lcp, cls:__m.cls, fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime, dcl:performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd})`);
    const loadRequests = requests;
    // renderer work per phase (counts are host-load independent; durations are main-thread CPU seconds)
    await send('Performance.enable'); const K = ['RecalcStyleCount','LayoutCount','RecalcStyleDuration','LayoutDuration','ScriptDuration','TaskDuration'];
    const pm = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.filter(m => K.includes(m.name)).map(m => [m.name, m.value]));
    const work = {}; const phase = async (name, fn) => { const a = await pm(); const r = await fn(); const b = await pm(); work[name] = Object.fromEntries(K.map(k => [k, k.endsWith('Count') ? b[k] - a[k] : round((b[k] - a[k]) * 1000)])); return r; };
    // story preview playback, 5 s
    const play = await phase('play', async () => { await ev(`window.__stop=__rec()`); await click('Play'); await sleep(5000); return ev(`__stop()`); }); await click('Pause').catch(() => {});
    await sleep(800);
    // canvas: wheel pan, then ctrl+wheel zoom, over the whiteboard
    await click('Canvas'); await until(`!!document.querySelector('[aria-label^="Whiteboard"]')`); await sleep(1500);
    const wb = await find('Whiteboard');
    const pan = await phase('pan', async () => { await ev(`window.__stop=__rec()`);
    for (let i = 0; i < 60; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wb.x, y: wb.y, deltaX: i % 2 ? 12 : -6, deltaY: 18 * (i < 30 ? 1 : -1) }); await sleep(16); }
    return ev(`__stop()`); }); await sleep(500);
    const zoom = await phase('zoom', async () => { await ev(`window.__stop=__rec()`);
    for (let i = 0; i < 40; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wb.x, y: wb.y, deltaX: 0, deltaY: i < 20 ? -20 : 20, modifiers: 2 }); await sleep(16); }
    return ev(`__stop()`); }); await sleep(500);
    // input latency: ten toggles between Preview and Canvas (click), plus five key presses (Space on the preview)
    for (let i = 0; i < 5; i++) { await click('Preview'); await sleep(500); await click('Canvas'); await sleep(500); }
    await click('Preview'); await sleep(800);
    for (let i = 0; i < 5; i++) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await sleep(300); }
    await sleep(1000);
    const evs = await ev(`__m.ev`); const byId = new Map(); for (const e of evs) byId.set(e.id, Math.max(byId.get(e.id) || 0, e.d));
    const lat = [...byId.values()];
    // memory: ten open/close cycles of the History panel
    await send('HeapProfiler.enable'); const heap = async () => { await send('HeapProfiler.collectGarbage'); await sleep(300); await send('HeapProfiler.collectGarbage');
      const h = await send('Runtime.getHeapUsage'); const c = await send('Memory.getDOMCounters'); return { mb: round(h.usedSize / 1048576), nodes: c.nodes, listeners: c.jsEventListeners }; };
    const before = await heap(); const cycles = [];
    for (let i = 0; i < 10; i++) { await click('History'); await sleep(900); await click('History'); await sleep(600); if (i === 0 || i === 4 || i === 9) cycles.push((await heap()).mb); }
    const after = await heap();
    console.log(JSON.stringify({ build: label, load: Object.fromEntries(Object.entries(load).map(([k, v]) => [k, round(v || 0)])), readyMs: ready, loadRequests,
      play: frames(play), pan: frames(pan), zoom: frames(zoom),
      interactions: { count: 15, over16: lat.length, inp: round(Math.max(0, ...lat)), p75: round(pct(lat, 0.75)) },
      memory: { before, after, afterCycle1_5_10: cycles }, work }));
    ws.close();
  } finally { chrome.kill(); await sleep(500); rmSync(dir, { recursive: true, force: true }); }
}
for (let r = 0; r < Number(runs); r++) { try { await run(9600 + r); } catch (e) { console.log(JSON.stringify({ build: label, error: String(e.message || e) })); } }
