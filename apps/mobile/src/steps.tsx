// AC.04 a coding problem one step at a time in a chat answer (UI-29). The tutor service ran the code and recorded every
// step; this file only shows them. The React Native twin of libs/canvas-web/src/lib/StepCard.tsx.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { Canvas, Circle, Path, RoundedRect } from "@shopify/react-native-skia";
import { DRAW_W, EXAMPLE_MAX, STACK_SLOTS, drawing, keeps, litIn, marksAt, stepText, turnsOf, viewText, wraps, type Example, type StepCard as Card, type StepLook, type StepView } from "@nx-learning/canvas-core";
import { C, themed } from "./theme.ts";
import { Tap } from "./ui.tsx";

/** Runs the code again with another example: the new card, or what to change in the example. */
export type Rerun = (code: string, example: Example) => Promise<Card | string>;

const GAP = 6, MAX = 56; // between boxes; the widest box
type Row = Extract<StepView, { kind: "row" }>;

function Boxes({ v, keep, still, width, count }: { v: Row; count: boolean; keep: { marks: boolean; window: boolean }; still: boolean; width: number }) {
  const n = Math.max(v.items.length, v.stack ? STACK_SLOTS : 1), box = Math.min(MAX, (width - GAP * (n - 1)) / n), gap = GAP;
  const [a, b] = v.on ?? [0, -1], to = { x: a * (box + gap), w: Math.max((b - a + 1) * (box + gap) - gap, 0) };
  const x = useRef(new Animated.Value(to.x)).current, w = useRef(new Animated.Value(to.w)).current, was = useRef(!!v.on);
  useEffect(() => { // the window slides as one shape; it only appears in place the first time
    if (!v.on) { was.current = false; return; }
    if (still || !was.current) { x.setValue(to.x); w.setValue(to.w); } else Animated.parallel([Animated.timing(x, { toValue: to.x, duration: 320, useNativeDriver: false }), Animated.timing(w, { toValue: to.w, duration: 320, useNativeDriver: false })]).start();
    was.current = true;
  }, [to.x, to.w, !!v.on, still]);
  const size = Math.min(19, box * 0.42);
  return (
    <View style={{ gap: 2 }}>
      {count && <View style={{ flexDirection: "row", gap }}>{v.items.map((_, i) => <Text key={i} style={[s.count0, { width: box }]}>{i}</Text>)}</View>}
      <View style={{ flexDirection: "row", gap }}>
        {!!v.on && <Animated.View style={[s.window, { left: x, width: w }]} />}
        {Array.from({ length: n }, (_, i) => { const empty = i >= v.items.length, lit = !empty && litIn(v, i); return (
          <View key={i} style={[s.box, { width: box }, empty && s.empty, lit && (v.on ? s.clear : s.at)]}><Text numberOfLines={1} adjustsFontSizeToFit style={[s.boxT, { fontSize: size }, keep.window && !lit && s.dim, lit && s.atT]}>{v.items[i] ?? ""}</Text></View>); })}
      </View>
      {keep.marks && <View style={{ flexDirection: "row", gap }}>{Array.from({ length: n }, (_, i) => <Text key={i} numberOfLines={1} adjustsFontSizeToFit style={[s.mark, { width: box }]}>{marksAt(v, i)}</Text>)}</View>}
    </View>
  );
}
const Chip = ({ t, on, sub }: { t: string; on?: boolean; sub?: string }) => <View style={[s.chip, on && s.at]}><Text style={[s.chipT, on && s.atT]}>{t}</Text>{!!sub && <Text style={[s.mark, on && s.atT]}>{sub}</Text>}</View>;

const fill = (is?: StepLook) => (is === "at" ? C.accent : is === "done" ? C.inverse : is === "wait" ? C.surface : C.hover), ink = (is?: StepLook) => (is === "at" ? C.onAccent : is === "done" ? C.onInverse : C.text);
/** A linked list, tree or graph: canvas-core places every line, box and name. */
function Drawing({ v, width }: { v: Extract<StepView, { kind: "list" | "tree" | "graph" }>; width: number }) {
  const { h, shapes } = drawing(v), k = Math.min(width, 440) / DRAW_W;
  return (
    <View style={{ width: DRAW_W * k, height: h * k }}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">{shapes.flatMap((x, i) => {
        if (x.s === "path") return [<Path key={i} path={x.d} transform={[{ scale: k }]} style="stroke" strokeWidth={x.on ? 2.6 : 1.6} strokeCap="round" strokeJoin="round" color={x.on ? C.text : C.control} />];
        if (x.s === "box") return [<RoundedRect key={i} x={x.x * k} y={x.y * k} width={x.w * k} height={x.h * k} r={12 * k} color={fill(x.is)} />];
        return x.s === "dot" ? [<Circle key={i} cx={x.x * k} cy={x.y * k} r={x.r * k} color={fill(x.is)} />, ...(x.is === "wait" ? [<Circle key={`${i}o`} cx={x.x * k} cy={x.y * k} r={x.r * k} style="stroke" strokeWidth={2} color={C.text} />] : [])] : [];
      })}</Canvas>
      {shapes.map((x, i) => x.s === "text" && <Text key={i} allowFontScaling={false} numberOfLines={1} style={{ position: "absolute", left: (x.x - 45) * k, width: 90 * k, top: (x.y - x.size * 0.65) * k, fontSize: x.size * k, lineHeight: x.size * 1.3 * k, textAlign: "center", fontWeight: x.small ? "600" : "700", color: x.small ? C.text : ink(x.is) }}>{x.t}</Text>)}
    </View>
  );
}
function Picture({ v, keep, still, count }: { v: StepView; count: boolean; keep: { marks: boolean; window: boolean }; still: boolean }) {
  const [width, setWidth] = useState(0);
  return (
    <View accessible accessibilityLabel={viewText(v)} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: 6 }}>
      {!!v.label && <Text style={s.label}>{v.label}</Text>}
      {v.kind === "map" ? <View style={s.chips}>{v.pairs.length ? v.pairs.map(([k, x]) => <Chip key={k} t={x ? `${k} → ${x}` : k} on={v.at === k} />) : <View style={[s.chip, s.empty]}><Text style={s.dim}>empty</Text></View>}</View>
        : v.kind === "list" || v.kind === "tree" || v.kind === "graph" ? width > 0 && <Drawing v={v} width={width} />
        : v.kind === "calls" ? <View style={s.chips}>{v.items.length ? v.items.map((x, i) => <Chip key={i} t={x} on={i === v.items.length - 1} />) : <View style={[s.chip, s.empty]}><Text style={s.dim}>none</Text></View>}</View>
        : v.kind === "row" ? (wraps(v.items) ? <View style={s.chips}>{v.items.map((x, i) => <Chip key={i} t={x} on={litIn(v, i)} sub={marksAt(v, i)} />)}</View> : width > 0 && <Boxes v={v} keep={keep} still={still} width={width} count={count} />)
          : width > 0 && v.rows.map((r, i) => <View key={i} style={{ flexDirection: "row", gap: GAP }}>{r.map((x, j) => {
            const at = v.at?.[0] === i && v.at[1] === j, from = v.from.some(([p, q]) => p === i && q === j);
            return <View key={j} style={[s.box, { width: Math.min(MAX, (width - GAP * (r.length - 1)) / r.length) }, !x && s.empty, from && s.from, at && s.at]}><Text numberOfLines={1} adjustsFontSizeToFit style={[s.boxT, at && s.atT]}>{x}</Text></View>;
          })}</View>)}
    </View>
  );
}

const LINE = 22, PACE = 1600; // a code line's height; ms a step stays while it plays

/** The code with the running line lit. It scrolls inside its own box, so the chat stays still. */
function Code({ code, line, still }: { code: string[]; line: number; still: boolean }) {
  const box = useRef<ScrollViewInstance>(null);
  useEffect(() => { if (line) box.current?.scrollTo({ y: Math.max(0, 8 + (line - 0.5) * LINE - 132), animated: !still }); }, [line, still]);
  return (
    <ScrollView ref={box} style={s.code} contentContainerStyle={{ paddingVertical: 8 }} nestedScrollEnabled>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ minWidth: "100%" }}>
        <View style={{ minWidth: "100%" }}>{code.map((l, i) => { const on = i + 1 === line; return <View key={i} style={[s.codeRow, on && s.at]}><Text style={[s.codeN, on && s.atT]}>{i + 1}</Text><Text style={[s.codeT, on && s.atT]}>{l}</Text></View>; })}</View>
      </ScrollView>
    </ScrollView>
  );
}
const Pill = ({ t, on, onPress }: { t: string; on: boolean; onPress: () => void }) => <Tap label={on ? `${t}, shown` : t} style={[s.pill, on && s.next]} onPress={onPress}><Text style={[s.pillT, on && { color: C.onInverse }]}>{t}</Text></Tap>;

/** AC.05 R3: the example in boxes, and Run. A mistake is told under it and the old steps stay. */
function Try({ code, example, run, done }: { code: string[]; example: Example; run: Rerun; done: (c: Card) => void }) {
  const [args, setArgs] = useState(example.args), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true); setWrong("");
    const got = await run(code.join("\n"), { of: example.of, args });
    setBusy(false); if (typeof got !== "string") { done(got); return; }
    setWrong(got); AccessibilityInfo.announceForAccessibility(got);
  };
  return (
    <View style={s.tryBox}>
      {args.map((a, i) => <View key={i} style={{ gap: 4 }}><Text style={s.label}>{a.name}</Text>
        <TextInput accessibilityLabel={`Example, ${a.name}`} style={s.input} value={a.text} maxLength={EXAMPLE_MAX} autoCapitalize="none" autoCorrect={false} spellCheck={false} smartInsertDelete={false} returnKeyType="go" onSubmitEditing={() => void go()} onChangeText={(text) => setArgs(args.map((x, k) => (k === i ? { ...x, text } : x)))} /></View>)}
      {!!wrong && <Text style={s.wrong}>{wrong}</Text>}
      <Tap label="Run with this example" style={[s.button, { flex: undefined }]} onPress={() => void go()}><Text style={s.buttonT}>{busy ? "Running" : "Run"}</Text></Tap>
    </View>
  );
}

export default function StepCard({ card, run }: { card: Card; run?: Rerun }) {
  const [again, setAgain] = useState<Card>(), c = again ?? card;
  return c.stuck ? <Stopped c={c} k={c.stuck} /> : <Steps key={again ? JSON.stringify(again.lines?.example) : ""} c={c} run={run} done={(got) => setAgain({ ...got, title: card.title })} />;
}
/** AC.05 R8: code that cannot run: the line, the reason and what to do. */
const Stopped = ({ c, k }: { c: Card; k: NonNullable<Card["stuck"]> }) => (
  <View style={s.card}>
    <Text style={s.title} accessibilityRole="header">{c.title}</Text><Text style={s.stuck}>{k.why}</Text>
    {k.code.length > 0 && <Code code={k.code} line={k.line} still />}
    {!!k.todo && <Text style={s.stuck}><Text style={{ fontWeight: "700" }}>What you can do: </Text>{k.todo}</Text>}
  </View>
);

function Steps({ c, run, done }: { c: Card; run?: Rerun; done: (c: Card) => void }) {
  const [every, setEvery] = useState(!!c.lines && (c.first === "lines" || !c.frames.length)), [n, setN] = useState(0), [playing, setPlaying] = useState(false), [still, setStill] = useState(false);
  const lines = every ? c.lines : undefined, track = lines ?? c, f = track.frames[n], end = track.frames.length - 1, step = lines?.frames[n];
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setStill); const l = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill); return () => l.remove(); }, []);
  const go = (to: number) => { setPlaying(false); setN(to); AccessibilityInfo.announceForAccessibility(stepText(track, to)); };
  useEffect(() => { // the last step stops it
    if (!playing) return;
    const t = setTimeout(() => { if (n < end) setN(n + 1); if (n + 1 >= end) setPlaying(false); }, PACE);
    return () => clearTimeout(t);
  }, [playing, n, end]);
  return (
    <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">{c.title}</Text>
      {lines?.example && lines.example.args.length > 0 && run && <Try code={lines.code} example={lines.example} run={run} done={done} />}
      {!!c.lines && c.frames.length > 0 && <View style={s.pick}>{[false, true].map((x) => <Pill key={String(x)} t={x ? "Every line" : "Short"} on={every === x} onPress={() => { setPlaying(false); setN(0); setEvery(x); }} />)}</View>}
      {lines && turnsOf(lines).length > 1 && <View style={s.pick}>{turnsOf(lines).map((t) => <Pill key={t.turn} t={`Loop ${t.turn}`} on={step?.turn === t.turn} onPress={() => go(t.at)} />)}</View>}
      {f.views.map((v, i) => <Picture key={`${every}${i}`} v={v} keep={keeps(track, i)} still={still} count={every} />)}
      {track.tiles.length > 0 && <View style={s.tiles}>{track.tiles.map((t, i) => <View key={i} accessible style={s.tile}><Text style={s.tileV} numberOfLines={1} adjustsFontSizeToFit>{f.tiles[i]}</Text><Text style={s.small}>{t}</Text></View>)}</View>}
      <Text style={s.say}>{f.say}</Text>
      <View style={s.nav}>
        <Tap label="Back" disabled={n === 0} style={[s.button, n === 0 && { opacity: 0.38 }]} onPress={() => go(n - 1)}><Text style={s.buttonT}>Back</Text></Tap>
        <Text style={s.count}>Step {n + 1} of {track.frames.length}</Text>
        <Tap label={n === end ? "Restart" : "Next"} style={[s.button, s.next]} onPress={() => go(n === end ? 0 : n + 1)}><Text style={[s.buttonT, { color: C.onInverse }]}>{n === end ? "Restart" : "Next"}</Text></Tap>
      </View>
      {lines && <Tap label={playing ? "Pause" : "Play"} style={[s.button, { flex: undefined }]} onPress={() => { if (!playing && n === end) setN(0); setPlaying(!playing); }}><Text style={s.buttonT}>{playing ? "Pause" : "Play"}</Text></Tap>}
      {lines && step && <Code code={lines.code} line={step.line} still={still} />}
      {lines?.example?.picked && <Text style={s.small}>Your code had no example, so ARCHLOOM picked one{run && lines.example.args.length > 0 ? ". Change it above" : ""}.</Text>}
      {!!c.note && <Text style={s.small}>{c.note}</Text>}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { gap: 14, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  title: { fontWeight: "700", fontSize: 17, lineHeight: 22, color: C.text },
  tryBox: { gap: 10 },
  input: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: C.control, color: C.text, fontSize: 16 },
  wrong: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  stuck: { color: C.text, fontSize: 16, lineHeight: 24 },
  label: { color: C.muted, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  small: { color: C.muted, fontSize: 13, lineHeight: 18 },
  count0: { color: C.muted, fontSize: 12, lineHeight: 16, textAlign: "center", fontVariant: ["tabular-nums"] },
  pick: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: C.control },
  pillT: { color: C.text, fontSize: 14, fontWeight: "600" },
  code: { maxHeight: 264, borderRadius: 12, backgroundColor: C.hover },
  codeRow: { flexDirection: "row", height: LINE, alignItems: "center", paddingRight: 12, minWidth: "100%" },
  codeN: { width: 32, marginRight: 10, color: C.muted, fontFamily: "Menlo", fontSize: 12, textAlign: "right" },
  codeT: { color: C.text, fontFamily: "Menlo", fontSize: 12.5 },
  box: { height: 52, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: C.hover },
  boxT: { color: C.text, fontSize: 19, fontWeight: "700", fontVariant: ["tabular-nums"], paddingHorizontal: 2 },
  dim: { color: C.muted, fontWeight: "600" },
  clear: { backgroundColor: "transparent" },
  window: { position: "absolute", top: -4, height: 60, borderRadius: 16, backgroundColor: C.accent },
  at: { backgroundColor: C.accent }, atT: { color: C.onAccent },
  from: { borderWidth: 2, borderColor: C.text },
  empty: { backgroundColor: "transparent", borderWidth: 1.5, borderStyle: "dashed", borderColor: C.border },
  mark: { minHeight: 18, color: C.text, fontSize: 13, lineHeight: 18, fontWeight: "600", textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.hover },
  chipT: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: "700", fontVariant: ["tabular-nums"] },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, flexBasis: 84, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.hover },
  tileV: { color: C.text, fontSize: 24, lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] },
  say: { minHeight: 48, color: C.text, fontSize: 16, lineHeight: 24 },
  nav: { flexDirection: "row", alignItems: "center", gap: 12 },
  count: { color: C.muted, fontSize: 14, fontVariant: ["tabular-nums"] },
  button: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24, borderWidth: 1, borderColor: C.control },
  next: { backgroundColor: C.inverse, borderColor: C.inverse },
  buttonT: { color: C.text, fontSize: 16, fontWeight: "600" },
}));
