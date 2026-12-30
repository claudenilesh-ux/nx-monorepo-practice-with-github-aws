"use client";
// A chat answer as rich parts (core/answer.ts): headings, lists, tables, a flow diagram, number bars, cards, a simulator
// and a quiz. The parts arrive one by one while the answer streams; the simulator and quiz are played right in the chat.
import { memo, useEffect, useRef, useState } from "react";
import { emphasisWord, inline, type Node, type AnswerPart as Part, type QuizPart } from "@nx-learning/canvas-core";
import DemoCard from "./Demo";
import StepCard, { type Rerun } from "./StepCard";

const Text = ({ text }: { text: string }) => <>{inline(text).map((r, i) => r.b ? <strong key={i}>{r.t}</strong> : r.c ? <code key={i}>{r.t}</code> : r.t)}</>;
const Box = ({ n, lit }: { n: Node; lit?: boolean }) => (
  <div className={`tp-node${n.tone ? ` tone-${n.tone}` : ""}${lit ? " lit" : ""}`}>
    {n.icon && <span className="tp-icon" aria-hidden>{n.icon}</span>}
    <strong>{n.t}</strong>{n.s && <small>{n.s}</small>}
  </div>
);

function Sim({ p }: { p: Extract<Part, { kind: "sim" }> }) {
  const [count, setCount] = useState(0), [tick, setTick] = useState(-1), [log, setLog] = useState<{ text: string; tone?: string }[]>([]);
  const run = p.runs[Math.min(count, p.runs.length - 1)], playing = tick >= 0;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (tick + 1 < run.path.length) setTick(tick + 1);
      else { setTick(-1); setLog((l) => [{ text: run.result, tone: run.tone }, ...l].slice(0, 4)); setCount((c) => c + 1); }
    }, 420);
    return () => clearTimeout(t);
  }, [tick, playing, run]);
  const tones = log.reduce<Record<string, number>>((o, x) => ({ ...o, [x.tone ?? "blue"]: (o[x.tone ?? "blue"] ?? 0) + 1 }), {});
  return (
    <div className="tp-card tp-sim">
      <div className="tp-title">{p.title}<span className="tp-pill">{count ? `${count} run${count > 1 ? "s" : ""}` : "Ready"}</span></div>
      {p.intro && <p className="tp-muted">{p.intro}</p>}
      <div className="tp-sim-row">{p.nodes.map((n, i) => <Box key={i} n={n} lit={playing && run.path[tick] === i} />)}</div>
      <p className={`tp-result${log[0]?.tone ? ` tone-${log[0].tone}` : ""}`} aria-live="polite">{playing ? "Working…" : log[0]?.text ?? "Nothing sent yet"}</p>
      <button className="tp-go" disabled={playing} onClick={() => setTick(0)}>▶ {run.label}</button>
      {count > 0 && <div className="tp-stats">{Object.entries(tones).map(([t, n]) => <span key={t} className={`tone-${t}`}><b>{n}</b> {p.runs.find((r) => (r.tone ?? "blue") === t)?.result.split(/[:,.]/)[0]}</span>)}</div>}
      <button className="tp-reset" onClick={() => { setCount(0); setTick(-1); setLog([]); }} disabled={!count || playing}>Reset</button>
    </div>
  );
}

/** A Quick check question (AC.01 behaviour: one answer, then right or not quite with the reason). V3.01 LI-6 look:
 * lettered options, the right one ticked, no shake; the explanation is revealed under the options (UI-23 20d). */
export function QuizCard({ p, eyebrow = "Quick check", big = false, onAnswer }: { p: QuizPart; eyebrow?: string; big?: boolean; onAnswer?: (right: boolean) => void }) {
  const [picked, setPicked] = useState(-1);
  const strong = big ? emphasisWord(p) : undefined;
  const q = strong ? p.q.split(new RegExp(`(\\b${strong}\\b)`)) : [p.q];
  return (
    <div className={`tp-card tp-quiz${big ? " big" : ""}`}>
      <div className="tp-title">{eyebrow}</div>
      <p className="tp-quiz-q">{strong ? q.map((t, k) => t === strong ? <b key={k}>{t}</b> : <Text key={k} text={t} />) : <Text text={p.q} />}</p>
      <div className="tp-quiz-options" role="group" aria-label="Answers">
        {p.options.map((o, i) => {
          const state = picked < 0 ? "" : i === p.answer ? "right" : i === picked ? "wrong" : "";
          return <button key={i} disabled={picked >= 0} aria-pressed={picked === i} onClick={() => { setPicked(i); onAnswer?.(i === p.answer); }} className={state}>
            <span className="tp-letter" aria-hidden>{state === "right" ? "✓" : String.fromCharCode(65 + i)}</span>{o}</button>;
        })}
      </div>
      {picked >= 0 && <p className={`tp-quiz-why ${picked === p.answer ? "tone-green" : "tone-red"}`} role="status"><b>{picked === p.answer ? "Right." : "Not quite."}</b> {p.why}</p>}
    </div>
  );
}
const Quiz = ({ p }: { p: QuizPart }) => <QuizCard p={p} />;

/** LI-6: the answer's own quiz questions one at a time, in a focused view over the chat (UI-23 20d). */
export function QuickCheck({ quizzes, onClose }: { quizzes: QuizPart[]; onClose: () => void }) {
  const [n, setN] = useState(0), [answered, setAnswered] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus(); }, []);
  const q = quizzes[n];
  if (!q) return null;
  return (
    <section className="tutor-check" aria-label="Quick check" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <header>
        <button ref={back} type="button" className="tutor-check-back" aria-label="Back to the answer" onClick={onClose}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5m6-6-6 6 6 6" /></svg></button>
        <ol className="tutor-check-dots" aria-label={`Question ${n + 1} of ${quizzes.length}`}>{quizzes.map((_, i) => <li key={i} className={i <= n ? "on" : ""} />)}</ol>
      </header>
      <QuizCard key={n} p={q} big eyebrow={`Quick check · ${n + 1} of ${quizzes.length}`} onAnswer={() => setAnswered(true)} />
      {answered && <button type="button" className="tutor-check-next" onClick={() => { if (n + 1 < quizzes.length) { setN(n + 1); setAnswered(false); } else onClose(); }}>{n + 1 < quizzes.length ? "Next question" : "Done"}</button>}
    </section>
  );
}

// memo: a part never changes once it has arrived, so a streaming answer renders only its new part
const PartView = memo(function PartView({ p, i, run }: { p: Part; i: number; run?: Rerun }) {
    switch (p.kind) {
      case "h": return i === 0 ? <h3 key={i}><Text text={p.text} /></h3> : <h4 key={i}><Text text={p.text} /></h4>;
      case "p": return <p key={i}><Text text={p.text} /></p>;
      case "list": { const L = p.ordered ? "ol" : "ul"; return <L key={i}>{p.items.map((x, k) => <li key={k}><Text text={x} /></li>)}</L>; }
      case "table": return <div key={i} className="tp-table"><table><thead><tr>{p.head.map((h, k) => <th key={k}>{h}</th>)}</tr></thead><tbody>{p.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}><Text text={c} /></td>)}</tr>)}</tbody></table></div>;
      case "flow": return (
        <div key={i} className="tp-card tp-flow">
          {p.title && <div className="tp-title">{p.title}</div>}
          {p.rows.map((r, k) => <div key={k}>
            <div className="tp-flow-row">{r.nodes.map((n, j) => <Box key={j} n={n} />)}</div>
            {k < p.rows.length - 1 && <div className="tp-arrow"><span aria-hidden>↓</span>{r.via && <em>{r.via}</em>}</div>}
          </div>)}
        </div>);
      case "bars": { const max = Math.max(...p.rows.map((r) => r.value)); return (
        <div key={i} className="tp-card">
          {p.title && <div className="tp-title">{p.title}</div>}{p.sub && <p className="tp-muted">{p.sub}</p>}
          {p.rows.map((r, k) => <div key={k} className="tp-bar"><span>{r.label}</span><b>{r.value} {p.unit}</b><i className={`tone-${r.tone ?? "blue"}`} style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></div>)}
          {p.stats.length > 0 && <div className="tp-stats big">{p.stats.map((s, k) => <span key={k}><small>{s.label}</small><b className={k ? "" : "tone-green"}>{s.value}</b></span>)}</div>}
          {p.note && <p className="tp-muted small">{p.note}</p>}
        </div>); }
      case "cards": return <div key={i} className="tp-cards">{p.items.map((n, k) => <Box key={k} n={n} />)}</div>;
      case "sim": return <Sim key={i} p={p} />;
      case "demo": return <DemoCard key={i} demo={p.demo} />;
      case "steps": return <StepCard key={i} card={p.card} run={run} />;
      case "quiz": return <Quiz key={i} p={p} />;
      case "code": return <pre key={i} className="tp-code" data-lang={p.lang}>{p.lines.join("\n")}</pre>;
      case "note": return <div key={i} className={`tp-note ${p.tone}`}>{p.title && <strong>{p.title}</strong>}<p><Text text={p.text} /></p></div>;
    }
});

export default function Parts({ parts, run }: { parts: Part[]; run?: Rerun }) {
  return <div className="tp">{parts.map((p, i) => <PartView key={i} p={p} i={i} run={run} />)}</div>;
}
