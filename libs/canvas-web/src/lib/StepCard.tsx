"use client";
// AC.04 a coding problem one step at a time in a chat answer (UI-29). The tutor service ran the code and recorded every
// step; this file only shows them. apps/mobile/src/steps.tsx is the React Native twin.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { STACK_SLOTS, keeps, litIn, marksAt, viewText, turnsOf, wraps, type StepCard as Card, type StepView } from "@nx-learning/canvas-core";

function Row({ v, keep, count }: { v: Extract<StepView, { kind: "row" }>; count?: boolean; keep: { marks: boolean; window: boolean } }) {
  if (wraps(v.items)) return <div className="ts-chips">{v.items.map((x, i) => <span key={i} className={`ts-chip${litIn(v, i) ? " at" : ""}`}>{count && <small>{i}</small>}{x}{marksAt(v, i) && <small>{marksAt(v, i)}</small>}</span>)}</div>;
  const n = Math.max(v.items.length, v.stack ? STACK_SLOTS : 1), [a, b] = v.on ?? [0, -1];
  return (
    <div className={`ts-row${n > 8 ? " many" : ""}${keep.window ? " win" : ""}`} style={{ "--n": n, "--from": a, "--count": Math.max(b - a + 1, 0) } as CSSProperties}>
      {count && Array.from({ length: n }, (_, i) => <small key={i} className="ts-count">{i < v.items.length && i}</small>)}
      {keep.window && <i className={`ts-window${v.on ? "" : " off"}`} />}
      {Array.from({ length: n }, (_, i) => <b key={i} className={i >= v.items.length ? "empty" : litIn(v, i) ? (v.on ? "on" : "at") : undefined}>{v.items[i]}</b>)}
      {keep.marks && Array.from({ length: n }, (_, i) => <small key={i}>{marksAt(v, i)}</small>)}
    </div>
  );
}
function Picture({ v, keep, count }: { v: StepView; count?: boolean; keep: { marks: boolean; window: boolean } }) {
  return (
    <div role="img" aria-label={viewText(v)}>
      {v.label && <p className="ts-label">{v.label}</p>}
      {v.kind === "row" ? <Row v={v} keep={keep} count={count} />
        : v.kind === "map" ? <div className="ts-chips">{v.pairs.length ? v.pairs.map(([k, x]) => <span key={k} className={`ts-chip${v.at === k ? " at" : ""}`}>{k}{x && <> <em>→</em> {x}</>}</span>) : <span className="ts-chip empty">empty</span>}</div>
          : <div className="ts-grid">{v.rows.map((r, i) => <div key={i} className="ts-row" style={{ "--n": r.length } as CSSProperties}>
            {r.map((x, j) => <b key={j} className={v.at?.[0] === i && v.at[1] === j ? "at" : v.from.some(([p, q]) => p === i && q === j) ? "from" : x ? undefined : "empty"}>{x}</b>)}</div>)}</div>}
    </div>
  );
}

/** The code with the running line lit. It scrolls inside its own box, so the page stays still. */
function Code({ code, line }: { code: string[]; line: number }) {
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => { const el = box.current, at = el?.children[line - 1] as HTMLElement | undefined; if (el && at) el.scrollTop = at.offsetTop - el.clientHeight / 2 + at.offsetHeight / 2; }, [line]);
  return <pre className="ts-code" ref={box} tabIndex={0} aria-label="The code">{code.map((l, i) => <code key={i} className={i + 1 === line ? "on" : undefined} aria-current={i + 1 === line ? "step" : undefined}><i>{i + 1}</i>{l || " "}</code>)}</pre>;
}
const PACE = 1600; // ms a step stays while it plays

export default function StepCard({ card: c }: { card: Card }) {
  const [every, setEvery] = useState(!!c.lines && (c.first === "lines" || !c.frames.length)), [n, setN] = useState(0), [playing, setPlaying] = useState(false);
  const lines = every ? c.lines : undefined, track = lines ?? c, f = track.frames[n], end = track.frames.length - 1, step = lines?.frames[n];
  const go = (to: number) => { setPlaying(false); setN(Math.min(end, Math.max(0, to))); };
  useEffect(() => { // the last step stops it
    if (!playing) return;
    const t = setTimeout(() => { if (n < end) setN(n + 1); if (n + 1 >= end) setPlaying(false); }, PACE);
    return () => clearTimeout(t);
  }, [playing, n, end]);
  return (
    <section className={`tp-card tp-steps${lines ? " every" : ""}`} aria-label={`${c.title}, step by step`} onKeyDown={(e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault(); go(n + (e.key === "ArrowRight" ? 1 : -1));
    }}>
      <div className="tp-title">{c.title}</div>
      {c.lines && c.frames.length > 0 && <div className="ts-pick" role="group" aria-label="How much to show">{[false, true].map((x) => <button key={String(x)} type="button" aria-pressed={every === x} onClick={() => { setPlaying(false); setN(0); setEvery(x); }}>{x ? "Every line" : "Short"}</button>)}</div>}
      {lines && turnsOf(lines).length > 1 && <div className="ts-pick loops" role="group" aria-label="Go to a loop">{turnsOf(lines).map((t) => <button key={t.turn} type="button" aria-pressed={step?.turn === t.turn} onClick={() => go(t.at)}>Loop {t.turn}</button>)}</div>}
      {f.views.map((v, i) => <Picture key={`${every}${i}`} v={v} keep={keeps(track, i)} count={every} />)}
      {track.tiles.length > 0 && <dl className="td-stats">{track.tiles.map((t, i) => <div key={i}><dt>{t}</dt><dd>{f.tiles[i]}</dd></div>)}</dl>}
      <p className="ts-say" role="status">{f.say}</p>
      <div className="ts-nav">
        {/* never `disabled`: the keyboard would lose its place on the first step */}
        <button type="button" aria-disabled={n === 0} onClick={() => go(n - 1)}>Back</button>
        <span>Step {n + 1} of {track.frames.length}</span>
        <button type="button" className="ts-next" onClick={() => go(n === end ? 0 : n + 1)}>{n === end ? "Restart" : "Next"}</button>
      </div>
      {lines && <button type="button" className="ts-play" onClick={() => { if (!playing && n === end) setN(0); setPlaying(!playing); }}>{playing ? "Pause" : "Play"}</button>}
      {lines && step && <Code code={lines.code} line={step.line} />}
      {c.note && <p className="tp-muted small">{c.note}</p>}
    </section>
  );
}
