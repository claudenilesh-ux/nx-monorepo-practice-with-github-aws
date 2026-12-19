// A chat answer as rich parts (core/answer.ts), the React Native twin of libs/ui-web/src/Parts.tsx: headings, lists,
// tables, a flow diagram, number bars, cards, a simulator and a quiz, played right in the chat.
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { inline, type AnswerPart as Part, type Node, type Tone } from "@nx-learning/canvas-core";
import { C, themed } from "./theme.ts";
import { Tap } from "./ui.tsx";

const tint = (t?: Tone) => (t === "green" ? C.mint : t === "amber" ? C.sun : t === "red" ? C.error : t === "violet" ? "#7c4ddb" : C.learning);
const Rich = ({ text, style }: { text: string; style?: object }) => (
  <Text style={[s.text, style]}>{inline(text).map((r, i) => <Text key={i} style={r.b ? s.bold : r.c ? s.code : undefined}>{r.t}</Text>)}</Text>
);
const Box = ({ n, lit, left }: { n: Node; lit?: boolean; left?: boolean }) => (
  <View style={[s.node, n.tone && { borderColor: tint(n.tone) }, lit && s.lit, left && s.nodeLeft]}>
    {!!n.icon && <Text style={s.icon}>{n.icon}</Text>}
    <Text style={[s.nodeT, left && { textAlign: "left" }]}>{n.t}</Text>
    {!!n.s && <Text style={[s.nodeS, left && { textAlign: "left" }]}>{n.s}</Text>}
  </View>
);

function Sim({ p }: { p: Extract<Part, { kind: "sim" }> }) {
  const [count, setCount] = useState(0), [tick, setTick] = useState(-1), [last, setLast] = useState<{ text: string; tone?: Tone }>();
  const run = p.runs[Math.min(count, p.runs.length - 1)], playing = tick >= 0;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (tick + 1 < run.path.length) setTick(tick + 1);
      else { setTick(-1); setLast({ text: run.result, tone: run.tone }); setCount((c) => c + 1); }
    }, 420);
    return () => clearTimeout(t);
  }, [tick, playing, run]);
  return (
    <View style={s.card}>
      <View style={s.row}><Text style={s.cardTitle}>{p.title}</Text><Text style={s.pill}>{count ? `${count} run${count > 1 ? "s" : ""}` : "Ready"}</Text></View>
      {!!p.intro && <Text style={s.muted}>{p.intro}</Text>}
      <View style={s.nodes}>{p.nodes.map((n, i) => <Box key={i} n={n} lit={playing && run.path[tick] === i} />)}</View>
      <Text style={[s.result, last?.tone && { color: tint(last.tone) }]}>{playing ? "Working…" : last?.text ?? "Nothing sent yet"}</Text>
      <Tap label={run.label} style={[s.go, playing && { opacity: 0.5 }]} onPress={() => setTick(0)} disabled={playing}><Text style={s.goText}>▶  {run.label}</Text></Tap>
      {count > 0 && !playing && <Tap label="Reset" style={s.reset} onPress={() => { setCount(0); setLast(undefined); }}><Text style={s.muted}>Reset</Text></Tap>}
    </View>
  );
}

function Quiz({ p }: { p: Extract<Part, { kind: "quiz" }> }) {
  const [picked, setPicked] = useState(-1);
  return (
    <View style={s.card}>
      <Text style={s.cardTitle}>Quick check</Text>
      <Rich text={p.q} />
      {p.options.map((o, i) => (
        <Tap key={i} label={o} disabled={picked >= 0} onPress={() => setPicked(i)}
          style={[s.option, picked >= 0 && i === p.answer && { borderColor: C.mint, backgroundColor: C.tint }, picked === i && i !== p.answer && { borderColor: C.error }]}>
          <Text style={s.text}>{o}</Text>
        </Tap>
      ))}
      {picked >= 0 && <Text style={[s.text, { color: picked === p.answer ? C.mint : C.error }]}>{picked === p.answer ? "Correct! " : "Not quite. "}{p.why}</Text>}
    </View>
  );
}

export default function Parts({ parts }: { parts: Part[] }) {
  return <View style={{ gap: 12 }}>{parts.map((p, i) => {
    switch (p.kind) {
      case "h": return <Text key={i} style={i === 0 ? s.h1 : s.h2}>{p.text}</Text>;
      case "p": return <Rich key={i} text={p.text} />;
      case "list": return <View key={i} style={{ gap: 6 }}>{p.items.map((x, k) => <View key={k} style={s.li}><Text style={[s.text, s.mark]}>{p.ordered ? `${k + 1}.` : "•"}</Text><Rich text={x} style={{ flex: 1 }} /></View>)}</View>;
      case "table": return (
        <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false}>
          <View style={[s.table, { minWidth: p.head.length * 150 }]}>
            {[p.head, ...p.rows].map((r, k) => <View key={k} style={[s.tr, k === 0 && s.th]}>{r.map((c, j) => <View key={j} style={s.td}>{k ? <Rich text={c} style={s.cell} /> : <Text style={[s.cell, s.bold]}>{c}</Text>}</View>)}</View>)}
          </View>
        </ScrollView>);
      case "flow": return (
        <View key={i} style={s.card}>
          {!!p.title && <Text style={s.cardTitle}>{p.title}</Text>}
          {p.rows.map((r, k) => <View key={k}>
            <View style={s.nodes}>{r.nodes.map((n, j) => <Box key={j} n={n} />)}</View>
            {k < p.rows.length - 1 && <View style={s.arrow}><Text style={s.arrowMark}>↓</Text>{!!r.via && <Text style={s.via}>{r.via}</Text>}</View>}
          </View>)}
        </View>);
      case "bars": { const max = Math.max(...p.rows.map((r) => r.value)); return (
        <View key={i} style={s.card}>
          {!!p.title && <Text style={s.cardTitle}>{p.title}</Text>}{!!p.sub && <Text style={s.muted}>{p.sub}</Text>}
          {p.rows.map((r, k) => <View key={k} style={{ gap: 5 }}>
            <View style={s.row}><Text style={s.cell}>{r.label}</Text><Text style={[s.cell, s.bold]}>{r.value} {p.unit}</Text></View>
            <View style={[s.bar, { width: `${Math.max(3, (r.value / max) * 100)}%`, backgroundColor: tint(r.tone) }]} />
          </View>)}
          {p.stats.length > 0 && <View style={s.stats}>{p.stats.map((x, k) => <View key={k} style={{ flex: 1 }}><Text style={s.muted}>{x.label}</Text><Text style={[s.stat, !k && { color: C.mint }]}>{x.value}</Text></View>)}</View>}
          {!!p.note && <Text style={s.muted}>{p.note}</Text>}
        </View>); }
      case "cards": return <View key={i} style={s.cards}>{p.items.map((n, k) => <View key={k} style={s.cardCell}><Box n={n} left /></View>)}</View>;
      case "sim": return <Sim key={i} p={p} />;
      case "quiz": return <Quiz key={i} p={p} />;
      case "code": return <ScrollView key={i} horizontal style={s.codeBox}><Text style={s.codeText}>{p.lines.join("\n")}</Text></ScrollView>;
      case "note": return (
        <View key={i} style={[s.note, { borderLeftColor: p.tone === "example" ? "#7c4ddb" : p.tone === "warn" ? C.sun : p.tone === "key" ? C.mint : C.learning }]}>
          {!!p.title && <Text style={s.bold}>{p.title}</Text>}<Rich text={p.text} />
        </View>);
    }
  })}</View>;
}

const s = themed(() => StyleSheet.create({
  text: { color: C.text, fontSize: 16, lineHeight: 24 },
  bold: { fontWeight: "700", color: C.text },
  code: { fontFamily: "Menlo", fontSize: 14, backgroundColor: C.hover },
  muted: { color: C.muted, fontSize: 13, lineHeight: 19 },
  h1: { fontWeight: "800", fontSize: 21, lineHeight: 28, color: C.text },
  h2: { fontWeight: "700", fontSize: 18, lineHeight: 25, color: C.text, marginTop: 8 },
  li: { flexDirection: "row", gap: 8 },
  mark: { minWidth: 16, color: C.muted },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  card: { gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  cardTitle: { fontWeight: "700", fontSize: 16, color: C.text, flexShrink: 1 },
  pill: { fontSize: 12, fontWeight: "600", color: C.muted, backgroundColor: C.hover, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, overflow: "hidden" },
  nodes: { flexDirection: "row", gap: 8, justifyContent: "center" },
  node: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14, borderWidth: 1.5, borderColor: C.control, backgroundColor: C.base },
  nodeLeft: { alignItems: "flex-start", paddingHorizontal: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  lit: { borderColor: C.learning, backgroundColor: C.learningSoft, transform: [{ scale: 1.05 }] },
  icon: { fontSize: 22, lineHeight: 28 },
  nodeT: { fontWeight: "700", fontSize: 14, color: C.text, textAlign: "center" },
  nodeS: { fontSize: 12, color: C.muted, textAlign: "center" },
  arrow: { alignItems: "center", paddingVertical: 4 },
  arrowMark: { fontSize: 18, color: C.muted, lineHeight: 20 },
  via: { fontSize: 12, fontWeight: "600", color: C.sun },
  table: { borderTopWidth: 1, borderColor: C.border },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: C.border },
  th: { borderBottomColor: C.control },
  td: { flex: 1, paddingVertical: 8, paddingHorizontal: 6 },
  cell: { fontSize: 14, lineHeight: 20, color: C.text },
  bar: { height: 14, borderRadius: 7 },
  stats: { flexDirection: "row", gap: 12, borderTopWidth: 1, borderColor: C.border, paddingTop: 10 },
  stat: { fontSize: 24, fontWeight: "700", color: C.text },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cardCell: { width: "48.5%" },
  result: { textAlign: "center", fontWeight: "600", fontSize: 15, color: C.text },
  go: { minHeight: 46, borderRadius: 23, backgroundColor: C.inverse, alignItems: "center", justifyContent: "center" },
  goText: { color: C.onInverse, fontWeight: "700", fontSize: 15 },
  reset: { alignSelf: "flex-end", paddingHorizontal: 8, minHeight: 32, justifyContent: "center" },
  option: { minHeight: 46, justifyContent: "center", paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.base },
  codeBox: { borderRadius: 12, backgroundColor: "#172454", padding: 12 },
  codeText: { fontFamily: "Menlo", fontSize: 13, lineHeight: 19, color: "#e8ecf8" },
  note: { gap: 4, padding: 12, borderRadius: 14, borderLeftWidth: 4, backgroundColor: C.tint },
}));
