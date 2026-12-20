// The opening. A soft colour field (three blurred blobs drifting on paper), the app mark, then a tiny whiteboard
// draws itself: three cards pop in, a pen nib traces the arrows between them and underlines the idea. The name and
// line rise in and the app fades through. On the first launch three short glass cards introduce what the app does.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurMask, Canvas, Circle, Group, LinearGradient, Path, Rect, RoundedRect, Skia, vec } from "@shopify/react-native-skia";
import { C, isDark, themed } from "./theme.ts";
import { Glass, Icon, Tap, type IconName } from "./ui.tsx";

const SEEN = "tutor:intro-seen";
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const back = (t: number) => { const x = Math.min(1, Math.max(0, t)), c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }; // a little overshoot

const ARROWS = ["M92 68 L113 68 M106 61 L113 68 L106 75", "M187 68 L208 68 M201 61 L208 68 L201 75"];
const LINE = "M40 132 C 90 120, 150 142, 200 126 S 250 124, 262 130";
const contour = Skia.ContourMeasureIter(Skia.Path.MakeFromSVGString(LINE)!, false, 1).next()!; // to place the nib along the curve

// the whole opening as one picture of time t (seconds)
function Scene({ t, w, h }: { t: number; w: number; h: number }) {
  const k = Math.min(w - 40, 340) / 300, ox = (w - 300 * k) / 2, oy = h * 0.38;
  const cards: [number, string][] = [[20, C.accent], [115, C.learning], [210, C.mint]];
  const p = (t - 0.5) / 1.6; // the sketch's own clock, 0-1
  const u = ease((p - 0.68) / 0.3), [nib] = contour.getPosTan(u * contour.length()); // the nib rides the underline
  const drift = (i: number) => ({ x: Math.sin(t * 0.6 + i * 2) * 18, y: Math.cos(t * 0.5 + i) * 14 });
  const mark = back((t - 0.05) / 0.5);
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={w} height={h}><LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={isDark() ? ["#161c2e", "#0f1320"] : ["#fffdf8", "#f3f5ff"]} /></Rect>
      {[[0.15, 0.18, 150, isDark() ? "#3a1f2b" : "#ffd6d6"], [0.9, 0.3, 170, isDark() ? "#1d2a4d" : "#dbe6ff"], [0.6, 0.85, 190, isDark() ? "#173326" : "#d8f3df"]].map(([x, y, r, c], i) => (
        <Circle key={i} cx={(x as number) * w + drift(i).x} cy={(y as number) * h + drift(i).y} r={r as number} color={c as string} opacity={0.9}><BlurMask blur={60} style="normal" /></Circle>
      ))}
      <Group transform={[{ translateX: w / 2 }, { translateY: oy - 110 }, { scale: Math.max(0.01, mark) }]}>
        <RoundedRect x={-32} y={-32} width={64} height={64} r={18} color={C.inverse} />
        <Path path="M-14 12 L-4 9 L13 -8 L7 -14 L-10 3 Z M4 -11 L10 -5" style="stroke" strokeWidth={3} strokeJoin="round" strokeCap="round" color={C.onInverse} />
        <Path path="M-16 18 C -6 14, 6 20, 16 16" style="stroke" strokeWidth={3} strokeCap="round" color={C.accent} end={ease((t - 0.35) / 0.35)} />
      </Group>
      <Group transform={[{ translateX: ox }, { translateY: oy }, { scale: k }]}>
        {cards.map(([x, c], i) => {
          const a = back((p - i * 0.14) / 0.28);
          return (
            <Group key={i} opacity={Math.min(1, Math.max(0, a))} transform={[{ translateX: x + 35 }, { translateY: 68 }, { scale: Math.max(0.01, a) }, { translateX: -35 }, { translateY: -28 }]}>
              <RoundedRect x={0} y={4} width={70} height={56} r={14} color="rgba(23,36,84,0.08)"><BlurMask blur={6} style="normal" /></RoundedRect>
              <RoundedRect x={0} y={0} width={70} height={56} r={14} color={C.surface} />
              <RoundedRect x={0} y={0} width={70} height={56} r={14} color={c} style="stroke" strokeWidth={2.5} />
              <RoundedRect x={14} y={16} width={42} height={6} r={3} color={c} />
              <RoundedRect x={14} y={30} width={28} height={6} r={3} color={c} opacity={0.4} />
            </Group>
          );
        })}
        {ARROWS.map((d, i) => <Path key={d} path={d} style="stroke" strokeWidth={2.5} strokeCap="round" strokeJoin="round" color={C.text} end={ease((p - 0.42 - i * 0.1) / 0.14)} />)}
        <Path path={LINE} style="stroke" strokeWidth={5} strokeCap="round" color={C.accent} end={u} />
        {u > 0 && u < 1 && <Circle cx={nib.x} cy={nib.y} r={5} color={C.text} />}
      </Group>
    </Canvas>
  );
}

const SLIDES: [IconName, string, string, string][] = [
  ["chat", "Ask anything", "Type a question, say it, or snap a photo of your notes.", C.learning],
  ["draw", "Watch it drawn", "Your lesson appears on a whiteboard step by step, and the camera follows along.", C.accent],
  ["select", "Make it yours", "Move, restyle and add to every shape. The tutor learns how you like to learn.", C.mint],
];

export default function Splash({ onDone }: { onDone: () => void }) {
  const { width: w, height: h } = useWindowDimensions();
  const [t, setT] = useState(0);
  const [intro, setIntro] = useState<number | null>(null);
  const rise = useRef(new Animated.Value(0)).current, fade = useRef(new Animated.Value(1)).current, card = useRef(new Animated.Value(0)).current;

  useEffect(() => { // the drawing runs on the JS thread for 2.4 s; the words and fades on the native driver
    const t0 = Date.now(); let raf = 0;
    const tick = () => { const s = (Date.now() - t0) / 1000; setT(s); if (s < 6) raf = requestAnimationFrame(tick); }; // the blobs keep drifting under the intro cards
    raf = requestAnimationFrame(tick);
    Animated.timing(rise, { toValue: 1, duration: 800, delay: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const done = setTimeout(async () => { if (await AsyncStorage.getItem(SEEN)) leave(); else { setIntro(0); show(); } }, 2700);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, []);
  const show = () => { card.setValue(0); Animated.spring(card, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 160 }).start(); };
  const leave = () => Animated.timing(fade, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => onDone());
  const finish = () => { void AsyncStorage.setItem(SEEN, "1"); leave(); };
  const next = () => { if (intro === null) return; if (intro < SLIDES.length - 1) { setIntro(intro + 1); show(); } else finish(); };

  const up = (a: Animated.Value, d = 18) => ({ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [d, 0] }) }] });
  const slide = intro !== null ? SLIDES[intro] : undefined;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 10, opacity: fade, transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }] }]}>
      <Scene t={t} w={w} h={h} />
      <Animated.View style={[s.words, { top: h * 0.38 + Math.min(w - 40, 340) * 0.5 + 10 }, up(rise)]}>
        <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>Whiteboard Tutor</Text>
        <Text style={s.tag} maxFontSizeMultiplier={1.15}>Ask anything. Watch it drawn.</Text>
      </Animated.View>
      {slide && (
        <Animated.View style={[s.cardWrap, up(card, 50)]}>
          <Glass strong radius={30} style={s.card}>
            <View style={s.cardTop}>
              <View style={[s.cardIcon, { backgroundColor: slide[3] }]}><Icon name={slide[0]} size={26} color={slide[3] === C.accent ? C.onAccent : "#fff"} width={2} /></View>
              {intro! < SLIDES.length - 1 && <Tap label="Skip the intro" onPress={finish}><Text style={s.skip}>Skip</Text></Tap>}
            </View>
            <Text style={s.cardTitle} maxFontSizeMultiplier={1.2}>{slide[1]}</Text>
            <Text style={s.cardText} maxFontSizeMultiplier={1.25}>{slide[2]}</Text>
            <View style={s.cardFoot}>
              <View style={s.dots}>{SLIDES.map((_, i) => <View key={i} style={[s.dot, i === intro && { width: 24, backgroundColor: C.inverse }]} />)}</View>
              <Tap label={intro === SLIDES.length - 1 ? "Get started" : "Next"} style={s.next} onPress={next}>
                <Text style={s.nextText} maxFontSizeMultiplier={1.15}>{intro === SLIDES.length - 1 ? "Get started" : "Next"}</Text>
              </Tap>
            </View>
          </Glass>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  words: { position: "absolute", left: 24, right: 24, alignItems: "center", gap: 6 },
  name: { fontSize: 36, fontWeight: "800", color: C.text, letterSpacing: -0.8, textAlign: "center", alignSelf: "stretch" },
  tag: { fontSize: 16, color: C.muted, textAlign: "center" },
  cardWrap: { position: "absolute", left: 14, right: 14, bottom: 30 },
  card: { padding: 22, gap: 8 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  cardIcon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 24, fontWeight: "800", color: C.text, letterSpacing: -0.4 },
  cardText: { fontSize: 16, lineHeight: 23, color: C.muted },
  cardFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(23,36,84,0.18)" },
  next: { paddingHorizontal: 26, height: 50, borderRadius: 25, backgroundColor: C.action },
  nextText: { color: C.onAction, fontSize: 16, fontWeight: "700" },
  skip: { color: C.muted, fontWeight: "700", fontSize: 15, paddingHorizontal: 6 },
}));
