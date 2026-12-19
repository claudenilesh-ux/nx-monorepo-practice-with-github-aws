// Spec 05 §2 slow-frame gate and §2 memory journeys, on the §1 web reference configurations, against whatever build serves :3000.
// Headed Chrome (no --headless flag: a real window on the Mac display, real presentation), fresh profile, Owner development test account (email code 424242), real CDP input.
// Per phase (story playback, canvas pan, canvas zoom) a Chrome trace is recorded and split into three views:
//   timer view:        requestAnimationFrame intervals (what pass 3/4 measured; includes timer jitter around one vsync)
//   presentation view: cc PipelineReporter frames: presented vs dropped (missed display refresh) and presentation-to-presentation intervals
//   rendering view:    main-thread task time per presented frame
// Memory: ten AI Chat open/close cycles and ten Canvas (board) open/close cycles, heap and DOM counters before, after, and after a 5 s settle.
// The configuration (incl. the 4x CPU throttle for mobile4x) is held for every phase, memory journeys included. Growth uses unrounded bytes.
// Quiet-host guard: the run refuses to start when the 1-min load average exceeds MAX_LOAD (default 12 = one per core) and records load before and after.
// usage: node perf-frames.mjs <label> <desktop|mobile4x> <tracePath|-> [port]   -> one JSON line
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib';
const [label, config = 'desktop', tracePath = '-', portArg = '9700'] = process.argv.slice(2);
const ORIGIN = 'http://localhost:3000', PROJECT = '54e4af60-52bb-4c5e-8d50-640dbaa0accd', EMAIL = 'archloom-owner+clerk_test@example.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = v => Math.round(v * 10) / 10;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const frames = d => ({ frames: d.length, fps: round(d.length / (d.reduce((a, b) => a + b, 0) / 1000 || 1)), p95ms: round(pct(d, 0.95)), maxms: round(Math.max(0, ...d)), over25: d.filter(x => x > 25).length, over50: d.filter(x => x > 50).length,
  // spec 05 §2 slow-frame gate: share of frame intervals over 16.7 ms (raw), and over 20 ms (vsync jitter excluded)
  pctOver16_7: round(100 * d.filter(x => x > 16.7).length / (d.length || 1)), pctOver20: round(100 * d.filter(x => x > 20).length / (d.length || 1)) });

const MAX_LOAD = Number(process.env.MAX_LOAD || 12);
async function run(port) {
  const os = await import('node:os'); const load0 = os.loadavg().map(round);
  if (load0[0] > MAX_LOAD) throw new Error(`host not quiet: load ${load0.join('/')} > ${MAX_LOAD}`);
  const dir = mkdtempSync(process.env.HOME + '/.archloom/li1-work/cdp-');
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(250); } }
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = new Map(); let requests = 0; let traceChunks = []; let traceDone = null;
    ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m.result ?? m.error); pend.delete(m.id); } if (m.method === 'Network.requestWillBeSent') requests++; if (m.method === 'Tracing.dataCollected') traceChunks.push(...m.params.value); if (m.method === 'Tracing.tracingComplete' && traceDone) traceDone(); };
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
    if (config === 'mobile4x') { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
    else await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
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
    await until(`location.pathname.startsWith('/editor') || location.pathname==='/'`, 40000);
    await send('Network.setCacheDisabled', { cacheDisabled: false });
    await send('Page.navigate', { url: `${ORIGIN}/ui-v2/editor/${PROJECT}` });
    await until(`!!document.querySelector('[aria-label="Story frame"]')`, 60000); await sleep(3000);
    if (config === 'mobile4x') await send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const CATS = 'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,benchmark,cc,viz,rail,toplevel';
    const traced = async (name, fn) => {
      traceChunks = []; await send('Tracing.start', { categories: CATS, transferMode: 'ReportEvents' });
      await ev(`window.__stop=__rec()`); await fn(); const raf = await ev(`__stop()`);
      const done = new Promise(r => traceDone = r); await send('Tracing.end'); await done; traceDone = null;
      const evs = traceChunks; if (tracePath !== '-') writeFileSync(`${tracePath}-${name}.json.gz`, gzipSync(JSON.stringify({ traceEvents: evs })));
      // presentation view
      // one display frame can have several reporters (main and forked); group by frame source + sequence and keep the worst state
      const RANK = { STATE_NO_UPDATE_DESIRED: 0, STATE_PRESENTED_ALL: 1, STATE_PRESENTED_PARTIAL: 2, STATE_DROPPED: 3 };
      const open = new Map(); const byFrame = new Map();
      for (const e of evs) if (e.name === 'PipelineReporter') {
        const key = (e.id2?.local ?? e.id2?.global ?? e.id) + ':' + e.pid; const fr = e.args?.frame_reporter;
        if (e.ph === 'b') open.set(key, { fr, ts: e.ts });
        if (e.ph === 'e' && open.has(key)) { const b = open.get(key); open.delete(key); const r = fr || b.fr; if (!r?.state) continue;
          const fk = r.frame_source + ':' + r.frame_sequence; const cur = byFrame.get(fk);
          if (!cur || RANK[r.state] > RANK[cur.state]) byFrame.set(fk, { state: r.state, end: e.ts / 1000 }); } }
      const states = {}; const pres = [];
      for (const f of byFrame.values()) { states[f.state] = (states[f.state] || 0) + 1; if (/PRESENTED/.test(f.state)) pres.push(f.end); }
      // two frames can be presented on the same display refresh (pipelining); a refresh is one presentation instant (frames within 2 ms merge)
      pres.sort((a, b) => a - b); const inst = pres.filter((t, i) => i === 0 || t - pres[i - 1] > 2);
      // all intervals kept (long stalls are genuine); intervals >= 250 ms are also listed separately as stalls
      const iv = inst.slice(1).map((t, i) => t - inst[i]); const stalls = iv.filter(x => x >= 250).map(round);
      const vs = evs.filter(e => /OnDisplayLinkCallback|OnBeginFrame$/.test(e.name) && e.name.includes('DisplayLink')).map(e => e.ts / 1000).sort((a, b) => a - b);
      // display-link intervals under 2 ms are duplicate callbacks for one refresh (invalid samples, counted, not used)
      const vraw = vs.slice(1).map((t, i) => t - vs[i]); const viv = vraw.filter(x => x > 2);
      const presented = (states.STATE_PRESENTED_ALL || 0) + (states.STATE_PRESENTED_PARTIAL || 0), dropped = states.STATE_DROPPED || 0;
      // rendering view: renderer main thread = the thread with most ThreadControllerImpl::RunTask in the page's renderer
      const tn = new Map(); for (const e of evs) if (e.name === 'thread_name' && e.args?.name === 'CrRendererMain') tn.set(e.pid + ':' + e.tid, 1);
      const busy = new Map(); for (const e of evs) if (e.ph === 'X' && (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask') && tn.has(e.pid + ':' + e.tid)) busy.set(e.pid, (busy.get(e.pid) || 0) + e.dur / 1000);
      const mainMs = Math.max(0, ...busy.values()); const tasks = [];
      return { timer: { ...frames(raf) }, presentation: { states, presented, dropped, droppedPct: round(100 * dropped / ((presented + dropped) || 1)),
          intervals: iv.length, meanMs: round(iv.reduce((a, b) => a + b, 0) / (iv.length || 1)), pctOver16_7: round(100 * iv.filter(x => x > 16.7).length / (iv.length || 1)),
          pctOver17_5: round(100 * iv.filter(x => x > 17.5).length / (iv.length || 1)), pctOver25: round(100 * iv.filter(x => x > 25).length / (iv.length || 1)), maxMs: round(Math.max(0, ...iv)), stallsOver250ms: stalls, presentedSameRefresh: pres.length - inst.length,
          missedRefreshPct: round(100 * iv.reduce((n, x) => n + Math.max(0, Math.round(x / 16.667) - 1), 0) / (iv.reduce((n, x) => n + Math.max(1, Math.round(x / 16.667)), 0) || 1)),
          vsync: { n: viv.length, invalidUnder2ms: vraw.length - viv.length, meanMs: round(viv.reduce((a, b) => a + b, 0) / (viv.length || 1)), pctOver16_7: round(100 * viv.filter(x => x > 16.7).length / (viv.length || 1)) } },
        rendering: { mainThreadMs: round(mainMs), msPerPresentedFrame: round(mainMs / (presented || 1)) } };
    };
    const play = await traced('play', async () => { await click('Play'); await sleep(5000); }); await click('Pause').catch(() => {}); await sleep(800);
    await click('Canvas'); await until(`!!document.querySelector('[aria-label^="Whiteboard"]')`); await sleep(1500);
    const wb = await find('Whiteboard');
    const pan = await traced('pan', async () => { for (let i = 0; i < 60; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wb.x, y: wb.y, deltaX: i % 2 ? 12 : -6, deltaY: 18 * (i < 30 ? 1 : -1) }); await sleep(16); } });
    await sleep(500);
    const zoom = await traced('zoom', async () => { for (let i = 0; i < 40; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wb.x, y: wb.y, deltaX: 0, deltaY: i < 20 ? -20 : 20, modifiers: 2 }); await sleep(16); } });
    await click('Preview'); await sleep(1000);
    // memory journeys (05 §2): ten AI Chat open/close cycles, ten board (Canvas view) open/close cycles
    await send('HeapProfiler.enable'); const heap = async () => { await send('HeapProfiler.collectGarbage'); await sleep(300); await send('HeapProfiler.collectGarbage');
      const h = await send('Runtime.getHeapUsage'); const c = await send('Memory.getDOMCounters'); return { bytes: h.usedSize, mb: round(h.usedSize / 1048576), nodes: c.nodes, listeners: c.jsEventListeners }; };
    const chatBtn = async () => { const p = await ev(`(() => { const r = document.querySelector('button.copilot-toggle')?.getBoundingClientRect(); return r && r.width ? {x:r.x+r.width/2,y:r.y+r.height/2} : null; })()`);
      if (!p) throw new Error('not found: AI Chat toggle'); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); };
    const journey = async (open, close) => { const before = await heap(); for (let i = 0; i < 10; i++) { await open(); await sleep(900); await close(); await sleep(600); }
      const after = await heap(); await sleep(5000); const settled = await heap(); return { before, after, settled, growthPct: Math.round(1000 * (settled.bytes - before.bytes) / before.bytes) / 10, afterPct: Math.round(1000 * (after.bytes - before.bytes) / before.bytes) / 10, cpuRate: config === 'mobile4x' ? 4 : 1 }; };
    const chat = await journey(chatBtn, chatBtn);
    const board = await journey(() => click('Canvas'), () => click('Preview'));
    console.log(JSON.stringify({ build: label, config, load: load0, loadEnd: os.loadavg().map(round), play, pan, zoom, memory: { chat, board } }));
    ws.close();
  } finally { chrome.kill(); await sleep(500); rmSync(dir, { recursive: true, force: true }); }
}
try { await run(Number(portArg)); } catch (e) { console.log(JSON.stringify({ build: label, config, error: String(e.message || e) })); }
