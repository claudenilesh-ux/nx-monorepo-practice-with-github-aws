"use client";
// AC.03 an interactive demo in a chat answer (UI-26): a diagram, a practice panel, or both. All behaviour is in
// canvas-core demo.ts; this file only draws the view it returns. apps/mobile/src/demo.tsx is the React Native twin.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { demoFoot, demoLines, demoLinks, demoPress, demoSet, demoView, type Demo, type DemoStep, type DrawnLine, type DemoView, type Values } from "@nx-learning/canvas-core";

const tone = (t?: string) => (t ? ` tone-${t}` : "");

function Diagram({ d, view, lit }: { d: Demo; view: DemoView; lit?: string }) {
  const stage = useRef<HTMLDivElement>(null), [lines, setLines] = useState<DrawnLine[]>([]);
  const measure = () => {
    const area = (id: string) => { const e = stage.current?.querySelector<HTMLElement>(`[data-box="${id}"]`); return e ? { x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight } : undefined; }; // ids are letters and digits (cleanDemo)
    const next = demoLines(d.lines, area);
    setLines((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  useLayoutEffect(measure); // a status can change a box's height without changing the diagram's
  useEffect(() => { if (!stage.current || typeof ResizeObserver === "undefined") return; const o = new ResizeObserver(measure); o.observe(stage.current); return () => o.disconnect(); }, [d]);
  const place = ([c, r, c2 = c, r2 = r]: number[]) => ({ gridColumn: `${c} / ${c2 + 1}`, gridRow: `${r} / ${r2 + 1}` });
  return (
    <div className="td-stage" ref={stage} role="group" aria-label="Diagram" style={{ gridTemplateColumns: `repeat(${d.cols}, minmax(0, 1fr))`, paddingBottom: demoFoot(d) }}>
      {view.groups.map((g, i) => <div key={i} className={`td-group${tone(g.now)}`} style={place(g.at)}>{g.t}</div>)}
      <svg aria-hidden>{lines.map((l, i) => <g key={i}><path className="td-line" d={l.d} /><path className="td-head" d={l.head} /></g>)}
        {lines.map((l, i) => l.label && <text key={i} x={l.label.x} y={l.label.y} dy=".35em" textAnchor="middle">{l.label.text}</text>)}</svg>
      {view.boxes.map((b) => (
        <div key={b.id} data-box={b.id} className={`td-box${tone(b.now)}${b.q ? " q" : ""}${lit === b.id ? " lit" : ""}`} style={place(b.at)}>
          <strong>{b.t}</strong>{b.s && <small>{b.s}</small>}{b.text && <em>{b.text}</em>}
        </div>))}
      <p className="td-sr">{demoLinks(d).join(". ")}</p>
    </div>
  );
}

export default function DemoCard({ demo: d }: { demo: Demo }) {
  const start = d.vars ?? {}, id = useId(), reset = useRef<HTMLButtonElement>(null);
  const [vars, setVars] = useState<Values>(start), [log, setLog] = useState<DemoStep[]>([]), [play, setPlay] = useState<{ path: string[]; n: number }>();
  useEffect(() => { // the ring walks along the path, then goes
    if (!play) return;
    const t = setTimeout(() => setPlay(play.n + 1 < play.path.length ? { ...play, n: play.n + 1 } : undefined), 450);
    return () => clearTimeout(t);
  }, [play]);
  const pressed = useRef(false);
  useEffect(() => { if (pressed.current) { pressed.current = false; if (document.activeElement === document.body || (document.activeElement as HTMLButtonElement | null)?.disabled) reset.current?.focus({ preventScroll: true }); } }); // the last step's button is gone: keep the keyboard in the card
  const press = (action: string) => {
    const r = demoPress(d, vars, action);
    pressed.current = true; setVars(r.vars); setPlay(r.path?.length ? { path: r.path, n: 0 } : undefined);
    if (r.log) setLog((l) => [r, ...l].slice(0, 30));
  };
  const view = demoView(d, vars);
  let main = 0;
  return (
    <section className="tp-card tp-demo" aria-label={d.title}>
      <div><div className="tp-title">{d.title}</div>{d.hint && <p className="tp-muted">{d.hint}</p>}</div>
      {d.boxes.length > 0 && <Diagram d={d} view={view} lit={play?.path[play.n]} />}
      {view.stats.length > 0 && <dl className="td-stats">{view.stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>}
      {view.meter && <div className="td-control"><div><span>{view.meter.label}</span><output>{view.meter.percent}%</output></div>
        <div className="td-meter" role="meter" aria-label={view.meter.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.meter.percent}><i style={{ width: `${view.meter.percent}%` }} /></div></div>}
      {view.controls.map(({ control: c, value, text }, i) => c.kind === "slider"
        ? <label key={i} className="td-control"><div><span>{c.label}</span><output>{text}</output></div>
          <input type="range" min={c.min} max={c.max} step={c.step} value={Number(value)} aria-label={c.label} aria-valuetext={text} onChange={(e) => setVars(demoSet(d, vars, c.var, Number(e.target.value)).vars)} /></label>
        : c.kind === "choice"
          ? <fieldset key={i} className="td-control"><legend>{c.label}</legend><div className="td-choices">{c.options.map(([t, v]) => <label key={t}><input type="radio" name={`${id}${c.var}`} checked={v === value} onChange={() => setVars(demoSet(d, vars, c.var, v).vars)} /><span>{t}</span></label>)}</div></fieldset>
          : null)}
      {view.controls.length > 0 && <div className="td-actions">
        {view.controls.map(({ control: c, hidden, disabled }, i) => c.kind === "button" && !hidden && <button key={c.main ? `main${main++}` : i} type="button" className={c.main ? "tp-go" : undefined} disabled={disabled} onClick={() => press(c.do)}>{c.label}</button>)}
        <button ref={reset} type="button" onClick={() => { setVars(start); setLog([]); setPlay(undefined); }}>Reset</button>
      </div>}
      {view.verdict && <p className={`td-verdict${tone(view.verdict.tone)}`} role="status">{view.verdict.text}</p>}
      {log.length > 0 && <ol className="td-log" aria-label="What happened, newest first" tabIndex={0}>{log.map((x, i) => <li key={log.length - i} className={tone(x.tone).trim()}>{x.log}</li>)}</ol>}
      {d.diagramOnly && <p className="tp-muted small">This is a diagram because the interactive version did not pass its checks.</p>}
      {d.note && <p className="tp-muted small">{d.note}</p>}
    </section>
  );
}
