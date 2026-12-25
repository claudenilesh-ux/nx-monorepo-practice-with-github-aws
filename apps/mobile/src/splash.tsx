// The opening, design A "Through the arch" (UI-28). The ARCHLOOM mark stands on ink, its arch opens into a doorway onto
// story worlds (the app's own places and people, drawn live by canvas-core), and the camera goes through the doorway into
// the app underneath. The whole of it plays the first time; later openings go straight from the mark into the app; with
// Reduce Motion the mark is shown still. A new person then gets three welcome cards.
import { useEffect, useRef, useState, type RefObject } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StatusBar, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Canvas, ClipOp, PaintStyle, Picture, Skia, StrokeCap, type SkCanvas, type SkPicture } from "@shopify/react-native-skia";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CHARACTER_CAST, brush, person, place, tonesOf, type PlaceName, type Showing, type Who } from "@nx-learning/canvas-core";
import { tokens } from "@nx-learning/design-tokens";
import { CharacterView, newActor } from "./character-view.tsx";
import { Ground } from "./living.tsx";
import { skiaPen, skiaSurface } from "./skia-surface.ts";
import { C, M, themed } from "./theme.ts";
import { Icon, SHADOW, Tap, bake, useMotion } from "./ui.tsx";

const SEEN = "archloom:welcome-seen"; // a new key: whoever saw the old "Whiteboard Tutor" intro gets this one once
const mk = tokens.mark, INK = Skia.Color(mk.ink), WARP = Skia.Color(mk.warp), WEFT = Skia.Color(mk.weft);
const at = (t: number, from: number, to: number, ease: (x: number) => number) => ease(Math.min(1, Math.max(0, (t - from) / (to - from))));
const out = (x: number) => 1 - (1 - x) ** 4, inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2), into = (x: number) => x ** 3;
const draw = (d: string) => Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

// ---- the worlds behind the doorway ----
const TRAVELLER: Who = { hair: "short", wear: "jacket", build: "man", skin: "#c98a5e", hairColor: "#2c1f24", top: "#2f5d8c", legs: "#3a3f55", shoes: "#e8573f", bag: "#d98a2b", beard: true };
const WALKER: Who = { hair: "ponytail", wear: "hoodie", build: "woman", skin: "#e9b48c", hairColor: "#5a2f22", top: "#e07a5f", legs: "#3d405b", shoes: "#2f3a56" };
type World = { place: PlaceName; signs: string[]; seed: number; x: number; pace: number; who: Who; show: Omit<Showing, "tones" | "sec"> };
const WORLDS: World[] = [
  { place: "home", signs: [], seed: 3, x: 960, pace: 0, who: TRAVELLER, show: { view: "front", act: "wave", mood: "happy" } },
  { place: "street", signs: ["BOOKS", "CAFE", "FLOWERS"], seed: 12, x: 1080, pace: 240, who: WALKER, show: { view: "side", act: "walk", mood: "happy" } },
  { place: "airport", signs: ["GATES 1-9"], seed: 44, x: 1240, pace: 240, who: TRAVELLER, show: { view: "side", act: "walk", mood: "happy" } },
];
const PT = 0.3; // points per unit of a place
const rooms = new Map<PlaceName, SkPicture>(); // a place never moves: recorded once, then replayed
function world(cv: SkCanvas, w: World, x: number, floor: number, sec: number, k = PT) {
  const T = tonesOf(w.seed);
  let room = rooms.get(w.place);
  if (!room) { const rec = Skia.PictureRecorder(); place(brush(skiaSurface(rec.beginRecording()), skiaPen), w.place, T, { seed: w.seed, signs: w.signs }); rooms.set(w.place, (room = rec.finishRecordingAsPicture())); }
  cv.save(); cv.translate(x, floor); cv.scale(k, k);
  const px = w.x + w.pace * sec;
  cv.save(); cv.translate(-px, 0); cv.drawPicture(room); cv.restore();
  cv.translate(0, 90); cv.scale(1.12, 1.12);
  person(brush(skiaSurface(cv), skiaPen), w.who, { ...w.show, sec, tones: T });
  cv.restore();
}

// ---- the arch: one picture of time t (seconds), in a 402 x 874 pt box fitted to the screen ----
const END = { full: 4.1, short: 1.6 }, THROUGH = { full: 3.25, short: 0.75 }; // through: when the camera starts to move
const STILL = 1.75; // the full opening's moment that Reduce Motion shows
function arch(t: number, w: number, h: number, short: boolean): SkPicture {
  const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, w, h));
  const u = Math.min(w / 402, h / 874), mode = short ? "short" : "full", go = THROUGH[mode];
  const far = Math.max(w / u / 402, h / u / 874); // a wider or taller screen than the box: the doorway grows further to clear it
  const p = short ? 0 : at(t, 0.8, 1.7, inOut), z = mix(1, (short ? 45 : 5) * far, at(t, go, go + 0.75, into)), cx = 201, cy = mix(388, 400, p);
  const Y = (y: number) => cy + (y - cy) * z, s = 17 * z, W = mix(62, 236, p) * z, top = Y(mix(363, 150, p)), foot = Y(mix(450, 566, p)), sill = Y(mix(417, 520, p));
  const over = (wide: number, base: number, crown: number) => `M${cx - wide / 2} ${base}V${crown + wide / 2}a${wide / 2} ${wide / 2} 0 0 1 ${wide} 0V${base}`;
  const door = draw(`${over(W - s, sill, top + s / 2)}Z`);
  const line = (d: string, color: Float32Array, width: number, cap = StrokeCap.Round, alpha = 1) => {
    const q = Skia.Paint(); q.setAntiAlias(true); q.setStyle(PaintStyle.Stroke); q.setStrokeWidth(width); q.setStrokeCap(cap); q.setColor(color); q.setAlphaf(alpha); cv.drawPath(draw(d), q);
  };
  cv.translate((w - 402 * u) / 2, (h - 874 * u) / 2); cv.scale(u, u);
  cv.save(); cv.clipPath(door, ClipOp.Difference, true); cv.drawColor(INK); cv.restore(); // ink around the doorway

  const closed = 1 - at(t, go, go + 0.4, inOut); // what the doorway shows gives way to the app underneath
  if (closed > 0) {
    const veil = Skia.Paint(); veil.setAlphaf(closed);
    cv.save(); cv.clipPath(door, ClipOp.Intersect, true); cv.saveLayer(veil); cv.drawColor(INK);
    const open = at(t, 0.85, 1.3, out);
    if (!short && open > 0) {
      const lit = Skia.Paint(), i = at(t, 1.75, 2.3, inOut) + at(t, 2.55, 3.1, inOut); // each world pushes the last one out
      lit.setAlphaf(open); cv.saveLayer(lit);
      WORLDS.forEach((one, n) => {
        if (Math.abs(n - i) >= 1) return;
        const left = 76 + (n - i) * 250;
        cv.save(); cv.clipRect(Skia.XYWHRect(left, 100, 250.5, 460), ClipOp.Intersect, true); world(cv, one, left + 125, 464, t - 0.8); cv.restore();
      });
      cv.restore();
    }
    cv.restore(); cv.restore();
  }
  // the mark: the weft goes over the left leg and under the right one
  const L = cx - W / 2 - mix(23, 40, p) * z, x = mix(L, cx + W / 2 + mix(6, 40, p) * z, at(t, 0.25, 0.8, inOut)), leg = cx - W / 2, woven = t > 0.25;
  if (woven) line(`M${L} ${sill}H${x}`, WEFT, s);
  line(over(W, foot, top), WARP, s, StrokeCap.Round, at(t, 0, 0.3, out));
  if (woven && x > leg - s / 2) line(`M${leg - s * 0.52} ${sill}H${Math.min(x, leg + s * 0.52)}`, INK, s * 1.8, StrokeCap.Butt);
  if (woven) line(`M${L} ${sill}H${Math.min(x, cx + W / 2 - s)}`, WEFT, s);
  return rec.finishRecordingAsPicture();
}

type Look = { full: boolean; still: boolean };
// plays one opening on one clock. A busy moment at start-up slows the clock, so nothing is skipped
function Arch({ look, words, onEnd }: { look: Look; words: RefObject<Animated.Value>; onEnd: () => void }) {
  const { width: w, height: h } = useWindowDimensions(), [pic, setPic] = useState<SkPicture>(), [drawn, setDrawn] = useState(false), size = useRef({ w, h }), end = useRef(onEnd);
  size.current = { w, h }; end.current = onEnd;
  const { full, still } = look;
  useEffect(() => {
    if (still) { setPic(arch(full ? STILL : 0.74, w, h, !full)); words.current.setValue(full ? 1 : 0); const done = setTimeout(() => end.current(), full ? 1400 : 700); return () => clearTimeout(done); }
    let raf = 0, t = 0, last = 0, frames = 0, first = 0; const mode = full ? "full" : "short";
    const tick = (now: number) => {
      if (last) t += Math.min(0.1, (now - last) / 1000); else first = now;
      last = now; frames++; if (t > 0.4) setDrawn(true);
      if (t >= END[mode]) { if (__DEV__) console.log(`[splash] ${mode}: ${frames} frames in ${((now - first) / 1000).toFixed(1)} s`); end.current(); return; }
      setPic(arch(t, size.current.w, size.current.h, !full));
      words.current.setValue(full ? at(t, 1.3, 1.9, out) * (1 - at(t, THROUGH.full - 0.15, THROUGH.full + 0.2, out)) : 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [full, still]);
  // ink behind it until the canvas surely shows its first frame, or the app would flash through
  return <>{!drawn && <View style={[StyleSheet.absoluteFill, { backgroundColor: mk.ink }]} />}<Canvas style={StyleSheet.absoluteFill} pointerEvents="none">{pic && <Picture picture={pic} />}</Canvas></>;
}

export default function Splash({ onDone }: { onDone: () => void }) {
  const { width: w, height: h } = useWindowDimensions(), u = Math.min(w / 402, h / 874);
  const [look, setLook] = useState<Look>(), [step, setStep] = useState<"arch" | "welcome">("arch");
  const words = useRef(new Animated.Value(0)), fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let gone = false; // both answers have a fallback: a phone that cannot read them still opens
    void Promise.all([AsyncStorage.getItem(SEEN).catch(() => null), AccessibilityInfo.isReduceMotionEnabled().catch(() => false)]).then(([seen, still]) => { if (!gone) setLook({ full: !seen, still }); });
    return () => { gone = true; };
  }, []);
  const leave = (duration: number, then: () => void) => Animated.timing(fade, { toValue: 0, duration, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(then);
  const ended = () => { const next = () => (look?.full ? setStep("welcome") : onDone()); if (look?.still) leave(M.reducedDur, next); else next(); };
  return (
    <>
      {look?.full && <Welcome onDone={onDone} front={step === "welcome"} />}
      {step === "arch" && (
        <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 11, opacity: fade }, !look && { backgroundColor: mk.ink }]} accessible accessibilityLabel="ARCHLOOM" accessibilityViewIsModal>
          <StatusBar barStyle="light-content" />
          {look && <Arch look={look} words={words} onEnd={ended} />}
          <Animated.View pointerEvents="none" style={[s.words, { top: h / 2 + 213 * u, opacity: words.current, transform: [{ translateY: words.current.interpolate({ inputRange: [0, 1], outputRange: [look?.still ? 0 : M.move.md, 0] }) }] }]}>
            <Text style={s.name} maxFontSizeMultiplier={1.1}>ARCHLOOM</Text>
            <Text style={s.tag} maxFontSizeMultiplier={1.2}>Ask anything. Step inside the answer.</Text>
          </Animated.View>
        </Animated.View>
      )}
    </>
  );
}

// ---- the welcome cards: the first opening only, waiting behind the doorway ----
const CARDS = [
  { title: "Ask anything", text: "Type it, say it, or add a photo of your notes." },
  { title: "Watch it become a story", text: "Your answer turns into moving scenes with people and places." },
  { title: "Make it yours", text: "Change any scene, drawing or character, then share it." },
];
const TESS = CHARACTER_CAST.find((c) => c.name === "Tess") ?? CHARACTER_CAST[0];

function Welcome({ onDone, front }: { onDone: () => void; front: boolean }) {
  const { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), { dur, move } = useMotion();
  const [i, setI] = useState(0), [box, setBox] = useState({ w: 0, h: 0 });
  const enter = useRef(new Animated.Value(1)).current, fade = useRef(new Animated.Value(1)).current;
  const last = i === CARDS.length - 1, card = CARDS[i];
  const finish = () => { void AsyncStorage.setItem(SEEN, "1").catch(() => undefined); Animated.timing(fade, { toValue: 0, duration: dur("gentle"), easing: Easing.bezier(...M.ease.exit), useNativeDriver: true }).start(onDone); };
  const next = () => { if (last) return finish(); setI(i + 1); enter.setValue(0); Animated.timing(enter, { toValue: 1, duration: dur("gentle"), easing: Easing.bezier(...M.ease.enter), useNativeDriver: true }).start(); };
  const rise = { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [move("md"), 0] }) }] };
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 10, opacity: fade, backgroundColor: C.base }]} accessibilityViewIsModal={front}>
      <Ground />
      <View style={[s.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16, maxWidth: width > height ? 640 : 480 }]}>
        <View style={s.top}>{!last && <Tap label="Skip the welcome" onPress={finish}><Text style={s.skip}>Skip</Text></Tap>}</View>
        <Animated.View style={[s.art, { backgroundColor: i === 2 ? TESS.bg : C.surface }, rise]} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {box.h > 0 && (i === 0 ? <Question /> : i === 1 ? <Story w={box.w} h={box.h} /> : <Person w={box.w} h={box.h} />)}
        </Animated.View>
        <Animated.View style={[s.copy, rise]}>
          <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={1.4}>{card.title}</Text>
          <Text style={s.text} maxFontSizeMultiplier={1.6}>{card.text}</Text>
        </Animated.View>
        <View style={s.foot}>
          <View style={s.dots} accessible accessibilityLabel={`Card ${i + 1} of ${CARDS.length}`}>{CARDS.map((_, n) => <View key={n} style={[s.dot, n === i && s.dotOn]} />)}</View>
          <Tap label={last ? "Get started" : "Next"} style={s.next} onPress={next}><Text style={s.nextText} maxFontSizeMultiplier={1.3}>{last ? "Get started" : "Next"}</Text></Tap>
        </View>
      </View>
    </Animated.View>
  );
}

const Question = () => <View style={s.asks}><Text style={s.other} maxFontSizeMultiplier={1.2}>How does coffee reach my cup?</Text><View style={s.ask}><Text style={s.askText} numberOfLines={1} adjustsFontSizeToFit>Why does thunder come late?</Text><View style={s.send}><Icon name="send" size={22} color={C.onAccent} width={2.2} /></View></View><Text style={s.other} maxFontSizeMultiplier={1.2}>What wakes a volcano up?</Text></View>;

// three story scenes, fanned like photos: the same worlds as the doorway's, each made once into a picture
function Story({ w, h }: { w: number; h: number }) {
  const ch = Math.min(h * 0.74, w * 0.92), cw = ch * 9 / 16;
  return <>{[0, 2, 1].map((n) => {
    const side = [-1, 0, 1][n], uri = bake(`welcome:${n}:${Math.round(cw)}`, cw, ch, (cv) => { cv.clipRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, cw, ch), 20, 20), ClipOp.Intersect, true); world(cv, WORLDS[n], cw / 2, ch * 0.78, 0.8, ch / 1250); });
    return <View key={n} style={[SHADOW, { position: "absolute", left: (w - cw) / 2 + side * w * 0.24, top: (h - ch) / 2 + Math.abs(side) * 14, transform: [{ rotate: `${side * 7}deg` }] }]}><Image source={{ uri }} style={{ width: cw, height: ch, borderRadius: 20 }} fadeDuration={0} /></View>;
  })}</>;
}

function Person({ w, h }: { w: number; h: number }) {
  const [her] = useState(() => newActor(TESS.look)), wide = Math.max(w, h * 807 / 605 * 0.86); // her drawing's own shape; her hands meet the card's lower edge
  return <View style={{ position: "absolute", bottom: 0, left: (w - wide) / 2 }}><CharacterView her={her} width={wide} quiet /></View>;
}

const s = themed(() => StyleSheet.create({
  words: { position: "absolute", left: 24, right: 24, alignItems: "center", gap: 14 },
  name: { fontSize: 27, fontWeight: "600", color: "#f5f5f6", letterSpacing: 4.6, marginRight: -4.6 },
  tag: { fontSize: 17, color: "#a9acb4", textAlign: "center" },
  page: { flex: 1, width: "100%", alignSelf: "center", paddingHorizontal: 20 },
  top: { height: 44, alignItems: "flex-end" },
  skip: { color: C.muted, fontWeight: "600", fontSize: 16, paddingHorizontal: 6 },
  art: { flex: 1, borderRadius: 32, overflow: "hidden", alignItems: "center", justifyContent: "center", marginTop: 8 },
  copy: { paddingTop: 26, gap: 8, minHeight: 132 },
  title: { fontSize: 30, fontWeight: "700", letterSpacing: -0.8, color: C.text },
  text: { fontSize: 17, lineHeight: 24, color: C.muted },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.line },
  dotOn: { width: 24, backgroundColor: C.indicator },
  next: { paddingHorizontal: 30, height: 52, borderRadius: 26, backgroundColor: C.action },
  nextText: { color: C.onAction, fontSize: 17, fontWeight: "600" },
  ask: { ...SHADOW, flexDirection: "row", alignItems: "center", gap: 10, width: "100%", height: 60, borderRadius: 30, paddingLeft: 22, paddingRight: 8, backgroundColor: C.glassSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  asks: { width: "86%", maxWidth: 340, gap: 26, alignItems: "center" },
  other: { fontSize: 17, color: C.muted, opacity: 0.6 },
  askText: { flex: 1, fontSize: 17, color: C.text },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
}));
