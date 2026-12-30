"use client";
// AC.04 a coding problem one step at a time in a chat answer (UI-29). The tutor service ran the code and recorded every
// step; this file only shows them. apps/mobile/src/steps.tsx is the React Native twin.
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { DRAW_W, EXAMPLE_MAX, STACK_SLOTS, drawing, keeps, litIn, marksAt, viewText, turnsOf, wraps, type Example, type StepCard as Card, type StepView } from "@nx-learning/canvas-core";

/** Runs the code again with another example: the new card, or what to change in the example. */
export type Rerun = (code: string, example: Example) => Promise<Card | string>;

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
/** A linked list, tree or graph: canvas-core places every line, box and name. */
function Drawing({ v }: { v: Extract<StepView, { kind: "list" | "tree" | "graph" }> }) {
  const { h, shapes } = drawing(v);
  return <svg className="ts-draw" viewBox={`0 0 ${DRAW_W} ${h}`} aria-hidden>{shapes.map((s, i) => s.s === "path" ? <path key={i} d={s.d} className={s.on ? "on" : undefined} />
    : s.s === "box" ? <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={12} className={s.is} /> : s.s === "dot" ? <circle key={i} cx={s.x} cy={s.y} r={s.r} className={s.is} />
      : <text key={i} x={s.x} y={s.y} fontSize={s.size} className={s.small ? "small" : s.is}>{s.t}</text>)}</svg>;
}
function Picture({ v, keep, count }: { v: StepView; count?: boolean; keep: { marks: boolean; window: boolean } }) {
  return (
    <div role="img" aria-label={viewText(v)}>
      {v.label && <p className="ts-label">{v.label}</p>}
      {v.kind === "row" ? <Row v={v} keep={keep} count={count} />
        : v.kind === "list" || v.kind === "tree" || v.kind === "graph" ? <Drawing v={v} />
        : v.kind === "calls" ? <div className="ts-chips">{v.items.length ? v.items.map((x, i) => <span key={i} className={`ts-chip${i === v.items.length - 1 ? " at" : ""}`}>{x}</span>) : <span className="ts-chip empty">none</span>}</div>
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

/** AC.05 R3: the example in boxes, and Run. A mistake is told under it and the old steps stay. */
function Try({ code, example, run, done }: { code: string[]; example: Example; run: Rerun; done: (c: Card) => void }) {
  const [args, setArgs] = useState(example.args), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), id = useId();
  return (
    <form className="ts-try" onSubmit={async (e) => {
      e.preventDefault(); if (busy) return;
      setBusy(true); setWrong("");
      const got = await run(code.join("\n"), { of: example.of, args });
      setBusy(false); if (typeof got === "string") setWrong(got); else done(got);
    }}>
      {args.map((a, i) => <label key={i} className={a.text.length < 5 && args.length > 1 ? "short" : undefined}>{a.name}
        <input value={a.text} maxLength={EXAMPLE_MAX} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-describedby={id} onChange={(e) => setArgs(args.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} /></label>)}
      <button type="submit" aria-disabled={busy}>{busy ? "Running" : "Run"}</button>
      <p id={id} role="alert">{wrong}</p>
    </form>
  );
}

export default function StepCard({ card, run }: { card: Card; run?: Rerun }) {
  const [again, setAgain] = useState<Card>(), c = again ?? card;
  return c.stuck ? <Stopped c={c} s={c.stuck} /> : <Steps key={again ? JSON.stringify(again.lines?.example) : ""} c={c} run={run} done={(got) => setAgain({ ...got, title: card.title })} />;
}
/** AC.05 R8: code that cannot run: the line, the reason and what to do. */
const Stopped = ({ c, s }: { c: Card; s: NonNullable<Card["stuck"]> }) => (
  <section className="tp-card tp-steps" aria-label={c.title}>
    <div className="tp-title">{c.title}</div><p>{s.why}</p>
    {s.code.length > 0 && <Code code={s.code} line={s.line} />}
    {s.todo && <p><strong>What you can do:</strong> {s.todo}</p>}
  </section>
);

function Steps({ c, run, done }: { c: Card; run?: Rerun; done: (c: Card) => void }) {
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
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault(); go(n + (e.key === "ArrowRight" ? 1 : -1));
    }}>
      <div className="tp-title">{c.title}</div>
      {lines?.example && lines.example.args.length > 0 && run && <Try code={lines.code} example={lines.example} run={run} done={done} />}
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
      {lines?.example?.picked && <p className="tp-muted small">Your code had no example, so ARCHLOOM picked one{run && lines.example.args.length > 0 ? ". Change it above" : ""}.</p>}
      {c.note && <p className="tp-muted small">{c.note}</p>}
    </section>
  );
}
