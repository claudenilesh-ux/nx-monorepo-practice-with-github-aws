// Voice, like the Claude and ChatGPT apps: hold the mic to talk (a live waveform; slide left to cancel, it turns red;
// let go to send), and voice mode: the chat stays in view above a soft rising light and a living orb, soft colour blobs
// that drift and turn, breathe while idle and swell with your voice. Tap the orb to talk, tap again to send.
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { BlurMask, Canvas, Circle, LinearGradient, Rect, vec } from "@shopify/react-native-skia";
import { C, themed } from "./theme.ts";
import { Glass, Icon, Tap } from "./ui.tsx";

export const BARS = 38;
// a recorder's metering (dB, about -60 quiet to 0 loud) as a level 0..1
export const level = (db?: number) => Math.max(0, Math.min(1, ((db ?? -60) + 52) / 46));
export const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// the live waveform, ChatGPT-like: a dotted line when quiet, rounded bars that rise with the voice, newest on the right
export function Waveform({ levels, color }: { levels: number[]; color: string }) {
  const bars = [...Array(Math.max(0, BARS - levels.length)).fill(0), ...levels.slice(-BARS)];
  return (
    <View style={s.wave} accessibilityLabel="Recording">
      {bars.map((l, i) => <View key={i} style={[s.bar, { height: 3 + l * 26, backgroundColor: color }]} />)}
    </View>
  );
}

// ready: waiting for a tap; listen: recording; words: the clip turns into words; think: the tutor is answering
export type VoicePhase = "ready" | "listen" | "words" | "think";

const ORB = 220;
// three soft colour blobs; two of these, turning opposite ways at different speeds, look alive without a shader
function Blobs({ colors }: { colors: string[] }) {
  const r = ORB / 2;
  return (
    <Canvas style={{ width: ORB, height: ORB }} pointerEvents="none">
      {[[0.78, 0.82], [1.22, 0.9], [1, 1.22]].map(([x, y], i) => (
        <Circle key={i} cx={r * x} cy={r * y} r={r * 0.4} color={colors[i]} opacity={0.85}><BlurMask blur={ORB * 0.08} style="normal" /></Circle>
      ))}
    </Canvas>
  );
}

const loop = (v: Animated.Value, ms: number, easing = Easing.linear) => Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing, useNativeDriver: true }));

// voice mode over the chat. level: the live voice level (0..1) the orb swells with; said: the last words heard
export function VoiceMode({ phase, said, level: lvl, mode, onOrb, onMode, onClose, bottom }: { phase: VoicePhase; said: string; level: Animated.Value; mode: string; onOrb: () => void; onMode: () => void; onClose: () => void; bottom: number }) {
  const { width, height } = useWindowDimensions(), tall = height * 0.58;
  const rise = useRef(new Animated.Value(0)).current, spin = useRef(new Animated.Value(0)).current, spin2 = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current, busy = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const all = [loop(spin, 9000), loop(spin2, 14000), loop(breathe, 2800, Easing.inOut(Easing.sin))];
    all.forEach((a) => a.start()); return () => all.forEach((a) => a.stop());
  }, [rise, spin, spin2, breathe]);
  const working = phase === "words" || phase === "think";
  useEffect(() => { // working: a quicker pulse, like the orb is thinking
    if (!working) { busy.setValue(0); return; }
    const a = loop(busy, 900, Easing.inOut(Easing.sin)); a.start(); return () => a.stop();
  }, [working, busy]);
  const wave = (v: Animated.Value, lo: number, hi: number) => v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [lo, hi, lo] });
  const scale = Animated.add(Animated.add(wave(breathe, 0.92, 1), wave(busy, 0, 0.08)), Animated.multiply(lvl, 0.45));
  const turn = (v: Animated.Value, way: 1 | -1) => v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${360 * way}deg`] });
  const line = phase === "listen" ? "Listening…" : phase === "words" ? "Getting your words…" : phase === "think" ? "Thinking…" : said || "Tap the orb and ask anything";
  const quiet = phase !== "ready" || !said;
  return (
    <Animated.View style={[s.voice, { height: tall + bottom, opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) }] }]} pointerEvents="box-none">
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Rect x={0} y={0} width={width} height={tall + bottom}>
          <LinearGradient start={vec(0, 0)} end={vec(0, tall + bottom)} colors={[`${C.base.slice(0, 7)}00`, `${C.base.slice(0, 7)}e6`, `${C.learning}33`]} positions={[0, 0.3, 1]} />
        </Rect>
      </Canvas>
      <Text maxFontSizeMultiplier={1.2} style={[s.said, quiet && { color: C.muted }]} numberOfLines={3} accessibilityLiveRegion="polite">{line}</Text>
      <View style={s.orbWrap}>
        <Animated.View pointerEvents="none" style={[s.blobs, { transform: [{ scale }, { rotate: turn(spin, 1) }] }]}><Blobs colors={[C.learning, C.accent, C.mint]} /></Animated.View>
        <Animated.View pointerEvents="none" style={[s.blobs, { opacity: 0.7, transform: [{ scale }, { rotate: turn(spin2, -1) }] }]}><Blobs colors={[C.accent, C.mint, C.learning]} /></Animated.View>
        <Glass strong style={s.orb} radius={48}>
          <Tap label={phase === "listen" ? "Send what I said" : "Talk"} style={s.orbTap} onPress={onOrb} disabled={working}>
            {working
              ? <Animated.View style={{ opacity: wave(busy, 0.4, 1) }}><Icon name="more" size={34} color={C.text} width={3} /></Animated.View>
              : <Icon name={phase === "listen" ? "send" : "mic"} size={32} color={C.text} width={1.7} />}
          </Tap>
        </Glass>
      </View>
      <View style={[s.row, { paddingBottom: bottom + 10 }]}>
        <Glass style={s.chip} radius={26}><Tap label={`Mode: ${mode}. Change`} style={s.chipTap} onPress={onMode}><Text maxFontSizeMultiplier={1.1} style={s.chipText}>{mode}</Text><Icon name="chevronDown" size={14} color={C.muted} /></Tap></Glass>
        <View style={{ flex: 1 }} />
        <Tap label="Close voice mode" style={s.close} onPress={onClose}><Icon name="close" size={22} color={C.onInverse} width={2} /></Tap>
      </View>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  wave: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6 },
  bar: { width: 3, borderRadius: 2 },
  voice: { position: "absolute", left: 0, right: 0, bottom: 0, justifyContent: "flex-end" },
  said: { marginHorizontal: 32, marginBottom: 8, fontSize: 21, lineHeight: 28, fontStyle: "italic", fontWeight: "500", color: C.text, textAlign: "center" },
  orbWrap: { alignItems: "center", justifyContent: "center", height: ORB + 20 },
  blobs: { position: "absolute", width: ORB, height: ORB },
  orb: { width: 96, height: 96 },
  orbTap: { width: 96, height: 96, borderRadius: 48 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  chip: { height: 52 },
  chipTap: { flexDirection: "row", gap: 6, height: 52, paddingHorizontal: 20, borderRadius: 26 },
  chipText: { color: C.text, fontSize: 16, fontWeight: "600" },
  close: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.inverse },
}));
