// AC.03 an interactive demo in a chat answer (UI-26): a diagram, a practice panel, or both. All behaviour is in
// canvas-core demo.ts; this file only draws the view it returns. The React Native twin of libs/canvas-web/src/lib/Demo.tsx.
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, PanResponder, ScrollView, StyleSheet, Text, View } from "react-native";
import { Canvas, Path } from "@shopify/react-native-skia";
import { demoFoot, demoLines, demoLinks, demoPress, demoSet, demoView, type Area, type Demo, type DemoStep, type DemoView, type Tone, type Values } from "@nx-learning/canvas-core";
import { C, themed } from "./theme.ts";
import { Tap } from "./ui.tsx";

const tint = (t?: Tone) => (t === "green" ? C.mint : t === "amber" ? C.warning : t === "red" ? C.error : t === "violet" ? C.violet : t === "blue" ? C.learning : C.control);
const GAP = 8, ROW = 34; // between columns, between rows (the lines and their labels run there)

function Diagram({ d, view, lit }: { d: Demo; view: DemoView; lit?: string }) {
  const [width, setWidth] = useState(0), [rows, setRows] = useState<Record<number, Area>>({}), [cells, setCells] = useState<Record<string, Area>>({});
  const used = [...new Set(d.boxes.map((b) => b.at[1]))].sort((a, b) => a - b), col = (width - GAP * (d.cols - 1)) / d.cols;
  const left = (c: number) => (c - 1) * (col + GAP), wide = (c: number, c2 = c) => (c2 - c + 1) * (col + GAP) - GAP;
  const area = (id: string) => { const b = d.boxes.find((x) => x.id === id), c = cells[id], r = b && rows[b.at[1]]; return c && r ? { ...c, y: r.y + c.y } : undefined; };
  const lines = demoLines(d.lines, area);
  const spoken = [...view.boxes.map((b) => [b.t, b.s, b.text].filter(Boolean).join(", ")), ...demoLinks(d)].join(". ");
  return (
    <View accessible accessibilityLabel={`Diagram. ${spoken}`} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: ROW, paddingBottom: demoFoot(d) }}>
      {width > 0 && view.groups.map((g, i) => {
        const inside = used.filter((r) => r >= g.at[1] && r <= g.at[3]).map((r) => rows[r]).filter(Boolean); if (!inside.length) return null;
        const y = inside[0].y - 26, end = inside[inside.length - 1];
        return <View key={i} style={[s.group, { left: left(g.at[0]) - 6, width: wide(g.at[0], g.at[2]) + 12, top: y, height: end.y + end.h + 12 - y, borderColor: tint(g.now) }]}><Text style={s.small}>{g.t}</Text></View>;
      })}
      {width > 0 && <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">{lines.flatMap((l, i) => [<Path key={i} path={l.d} style="stroke" strokeWidth={1.5} color={C.control} />, <Path key={`h${i}`} path={l.head} color={C.control} />])}</Canvas>}
      {width > 0 && used.map((r) => (
        <View key={r} style={s.line} onLayout={(e) => { const { x, y, width: w, height: h } = e.nativeEvent.layout; setRows((o) => ({ ...o, [r]: { x, y, w, h } })); }}>
          {view.boxes.filter((b) => b.at[1] === r).sort((a, b) => a.at[0] - b.at[0]).map((b, i, all) => {
            const before = i ? left(all[i - 1].at[2] ?? all[i - 1].at[0]) + col : 0;
            return (
              <View key={b.id} onLayout={(e) => { const { x, y, width: w, height: h } = e.nativeEvent.layout; setCells((o) => ({ ...o, [b.id]: { x, y, w, h } })); }}
                style={[s.box, { width: wide(b.at[0], b.at[2]), marginLeft: left(b.at[0]) - before, borderColor: tint(b.now) }, b.q && s.question, lit === b.id && s.lit]}>
                <Text style={s.boxT}>{b.t}</Text>{!!b.s && <Text style={s.boxS}>{b.s}</Text>}{!!b.text && <Text style={[s.boxS, { fontWeight: "700", color: b.now ? tint(b.now) : C.text }]}>{b.text}</Text>}
              </View>);
          })}
        </View>))}
      {lines.map((l, i) => l.label && <View key={i} pointerEvents="none" style={[s.tag, { left: l.label.x - 60, top: l.label.y - 8 }]}><Text style={s.tagT}>{l.label.text}</Text></View>)}
    </View>
  );
}

const THUMB = 26;
function Slider({ label, text, value, min, max, step, onChange }: { label: string; text?: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const [width, setWidth] = useState(0), live = useRef({ width, value, onChange, from: 0 });
  Object.assign(live.current, { width, value, onChange });
  const snap = (v: number) => Math.min(max, Math.max(min, Number((min + Math.round((v - min) / step) * step).toFixed(6))));
  const to = (x: number) => { const l = live.current, v = snap(min + ((x - THUMB / 2) / Math.max(1, l.width - THUMB)) * (max - min)); if (v !== l.value) l.onChange(v); };
  // it keeps the touch, so neither the chat nor the pager scrolls under a drag
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { live.current.from = e.nativeEvent.locationX; to(live.current.from); }, onPanResponderMove: (_, g) => to(live.current.from + g.dx),
  }), [min, max, step]);
  const at = ((value - min) / (max - min)) * Math.max(0, width - THUMB);
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: text ?? String(value) }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onChange(snap(value + (e.nativeEvent.actionName === "increment" ? step : -step)))} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={s.slider} {...pan.panHandlers}>
      <View pointerEvents="none" style={s.track}><View style={[s.fill, { width: at + THUMB / 2 }]} /></View>
      <View pointerEvents="none" style={[s.thumb, { left: at }]} />
    </View>
  );
}

export default function DemoCard({ demo: d }: { demo: Demo }) {
  const start = d.vars ?? {}, [vars, setVars] = useState<Values>(start), [log, setLog] = useState<DemoStep[]>([]), [play, setPlay] = useState<{ path: string[]; n: number }>();
  useEffect(() => { // the ring walks along the path, then goes
    if (!play) return;
    const t = setTimeout(() => setPlay(play.n + 1 < play.path.length ? { ...play, n: play.n + 1 } : undefined), 450);
    return () => clearTimeout(t);
  }, [play]);
  const press = (action: string) => {
    const r = demoPress(d, vars, action);
    setVars(r.vars); setPlay(r.path?.length ? { path: r.path, n: 0 } : undefined);
    if (r.log) { setLog((l) => [r, ...l].slice(0, 30)); AccessibilityInfo.announceForAccessibility(r.log); }
  };
  const set = (name: string, value: number | string) => setVars((v) => demoSet(d, v, name, value).vars);
  const view = demoView(d, vars);
  return (
    <View style={s.card}>
      <View style={{ gap: 2 }}><Text style={s.title} accessibilityRole="header">{d.title}</Text>{!!d.hint && <Text style={s.muted}>{d.hint}</Text>}</View>
      {d.boxes.length > 0 && <Diagram d={d} view={view} lit={play?.path[play.n]} />}
      {view.stats.length > 0 && <View style={s.stats}>{view.stats.map((x) => <View key={x.label} accessible style={s.stat}><Text style={s.statV}>{x.value}</Text><Text style={s.small}>{x.label}</Text></View>)}</View>}
      {view.meter && <View accessible accessibilityLabel={`${view.meter.label}: ${view.meter.percent}%`} style={{ gap: 6 }}><View style={s.row}><Text style={s.label}>{view.meter.label}</Text><Text style={s.value}>{view.meter.percent}%</Text></View>
        <View style={s.meter}><View style={[s.meterOn, { width: `${view.meter.percent}%` }]} /></View></View>}
      {view.controls.map(({ control: c, value, text }, i) => c.kind === "button" ? null : (
        <View key={i} style={{ gap: 4 }}>
          <View style={s.row}><Text style={s.label}>{c.label}</Text>{!!text && <Text style={s.value}>{text}</Text>}</View>
          {c.kind === "slider" ? <Slider label={c.label} text={text} value={Number(value)} min={c.min} max={c.max} step={c.step} onChange={(v) => set(c.var, v)} />
            : <View style={s.choices}>{c.options.map(([t, v]) => <Tap key={t} label={`${c.label}: ${t}`} selected={v === value} style={[s.choice, v === value && s.chosen]} onPress={() => set(c.var, v)}><Text style={[s.choiceT, v === value && { fontWeight: "700" }]}>{t}</Text></Tap>)}</View>}
        </View>))}
      {view.controls.length > 0 && <View style={s.actions}>
        {view.controls.map(({ control: c, hidden, disabled }, i) => c.kind === "button" && !hidden && <Tap key={i} label={c.label} disabled={disabled} style={[s.button, c.main && s.main, disabled && { opacity: 0.45 }]} onPress={() => press(c.do)}><Text style={[s.buttonT, c.main && { color: C.onInverse }]}>{c.label}</Text></Tap>)}
        <Tap label="Reset" style={s.button} onPress={() => { setVars(start); setLog([]); setPlay(undefined); }}><Text style={s.buttonT}>Reset</Text></Tap>
      </View>}
      {view.verdict && <View style={[s.verdict, { borderLeftColor: view.verdict.tone ? tint(view.verdict.tone) : C.learning }]}><Text style={s.label} accessibilityLiveRegion="polite">{view.verdict.text}</Text></View>}
      {log.length > 0 && <ScrollView nestedScrollEnabled style={s.log} accessibilityLabel="What happened, newest first">{log.map((x, i) => <View key={log.length - i} style={[s.logRow, { borderLeftColor: x.tone ? tint(x.tone) : "transparent" }, i > 0 && { opacity: 0.75 }]}><Text style={s.logT}>{x.log}</Text></View>)}</ScrollView>}
      {d.diagramOnly && <Text style={s.small}>This is a diagram because the interactive version did not pass its checks.</Text>}
      {!!d.note && <Text style={s.small}>{d.note}</Text>}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { gap: 14, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  title: { fontWeight: "700", fontSize: 16, color: C.text },
  muted: { color: C.muted, fontSize: 13, lineHeight: 19 },
  small: { color: C.muted, fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  label: { flexShrink: 1, color: C.text, fontSize: 15, lineHeight: 21 },
  value: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: "700", fontVariant: ["tabular-nums"] },
  line: { flexDirection: "row", alignItems: "center" },
  group: { position: "absolute", alignItems: "center", justifyContent: "flex-end", paddingBottom: 1, borderWidth: 1.5, borderRadius: 16 },
  box: { minHeight: 62, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 5, borderWidth: 1.5, borderRadius: 12, backgroundColor: C.glassSolid },
  question: { borderStyle: "dashed", borderRadius: 26 },
  lit: { borderColor: C.learning, borderWidth: 3, paddingVertical: 6.5, paddingHorizontal: 3.5, backgroundColor: C.learningSoft },
  boxT: { color: C.text, fontSize: 13, lineHeight: 17, fontWeight: "700", textAlign: "center" },
  boxS: { color: C.muted, fontSize: 12, lineHeight: 16, textAlign: "center" },
  tag: { position: "absolute", width: 120, alignItems: "center" },
  tagT: { paddingHorizontal: 4, color: C.muted, fontSize: 12, lineHeight: 16, fontWeight: "600", backgroundColor: C.glassSolid, borderRadius: 4, overflow: "hidden" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { flexGrow: 1, flexBasis: "40%", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.hover },
  statV: { color: C.text, fontSize: 20, lineHeight: 26, fontWeight: "700", fontVariant: ["tabular-nums"] },
  meter: { height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: C.error },
  meterOn: { height: 12, backgroundColor: C.mint },
  slider: { height: 44, justifyContent: "center" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: C.line },
  fill: { height: 6, backgroundColor: C.learning },
  thumb: { position: "absolute", width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 2, borderColor: C.learning, backgroundColor: C.glassSolid },
  choices: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, backgroundColor: C.hover },
  choice: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: 10, borderWidth: 1.5, borderColor: "transparent" },
  chosen: { borderColor: C.control, backgroundColor: C.glassSolid },
  choiceT: { color: C.text, fontSize: 13, lineHeight: 17, textAlign: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { flexGrow: 1, flexBasis: "40%", minHeight: 46, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 23, borderWidth: 1, borderColor: C.control },
  main: { backgroundColor: C.inverse, borderColor: C.inverse },
  buttonT: { color: C.text, fontSize: 15, fontWeight: "600", textAlign: "center" },
  verdict: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderLeftWidth: 4, backgroundColor: C.hover },
  log: { maxHeight: 168, flexGrow: 0, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.hover },
  logRow: { marginVertical: 5, paddingLeft: 8, borderLeftWidth: 3 },
  logT: { color: C.text, fontSize: 13, lineHeight: 19 },
}));
