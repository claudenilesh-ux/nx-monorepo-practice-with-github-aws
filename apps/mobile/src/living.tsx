// V3.01 Living Interface on iOS: the still page ground (UI-23 §4), the AI state hook, the personal preferences and
// "last opened" record (LI-5, LI-9, spec 04) and the subject covers (spec 04 §4). Everything that decides something
// lives in @nx-learning/canvas-core (aiState, prefsStore, resumeStore, subjectOf, coverSeed); this file only
// connects it to React Native, AsyncStorage and Skia.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Image, StyleSheet, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurMask, BlurStyle, Canvas, Circle, ClipOp, Group, LinearGradient, Rect, RoundedRect, Skia, TileMode, vec } from "@shopify/react-native-skia";
import {
  DEFAULT_PREFS, RECEIVING_MS, STORY_LABEL, SUCCESS_MS, aiState, aiStatus, coverSeed, prefsStore, resumeStore, seeded, subjectOf,
  type AiSnapshot, type AiState, type KV, type Prefs,
} from "@nx-learning/canvas-core";
import { tokens } from "@nx-learning/design-tokens";
import { haptic, setHapticsOn } from "./haptics.ts";
import { GROUND, isDark } from "./theme.ts";
import { bake } from "./ui.tsx";

// ---------------------------------------------------------------- local stores (spec 04 §1, §6): AsyncStorage, per user

const kv: KV = { get: (k) => AsyncStorage.getItem(k), set: (k, v) => AsyncStorage.setItem(k, v), remove: (k) => AsyncStorage.removeItem(k) };
/** The "last opened" record: overwritten on open, cleared on sign-out, on the setting off and on a 403/404. */
export const resumes = resumeStore(kv);
const prefsKv = prefsStore(kv);

let prefs: Prefs = DEFAULT_PREFS, prefsUser = "";
const prefsSubs = new Set<() => void>();
const emitPrefs = () => { setHapticsOn(prefs.haptics); prefsSubs.forEach((f) => f()); };
/** Read the signed-in person's preferences (the Gate calls it on sign-in; signed out: the defaults). */
export async function loadPrefs(userId: string | null | undefined) {
  const user = userId ?? "";
  prefsUser = user;
  const read = user ? await prefsKv.read(user) : DEFAULT_PREFS;
  if (prefsUser === user) { prefs = read; emitPrefs(); }
}
export const usePrefs = () => useSyncExternalStore((f) => { prefsSubs.add(f); return () => { prefsSubs.delete(f); }; }, () => prefs);
/** Change preferences: kept per user on this phone; "Continue where I left off" off also clears the record. */
export async function setPrefs(next: Partial<Prefs>) {
  if (!prefsUser) return;
  const user = prefsUser;
  prefs = { ...prefs, ...next }; emitPrefs();
  haptic("settings.change"); // after the switch: turning haptics on is felt, turning them off is not
  await prefsKv.write(user, prefs);
  if (next.resume === false) await resumes.clear(user);
}
export const prefsNow = () => prefs;

// ---------------------------------------------------------------- AI state (spec 01 §4.2): a function of session state

/**
 * The chat's AI state and its one status text. The only timers re-read the state when the 650 ms receiving settle or
 * the success knot ends: they change nothing by themselves and claim no progress (F-04 retired). It also drives
 * the answer's haptics (spec 03 §3: success on completion, error on failure, nothing per part).
 */
export function useAiState(s: AiSnapshot): { state: AiState; status: string } {
  const since = useRef({ busy: s.busy, at: -Infinity }); // mounted on a finished chat: already settled, no success flash
  if (since.current.busy !== s.busy) since.current = { busy: s.busy, at: Date.now() };
  const [, tick] = useState(0);
  const elapsed = Date.now() - since.current.at, state = aiState(s, elapsed);
  useEffect(() => {
    const wait = state === "receiving" ? RECEIVING_MS - elapsed : state === "success" ? SUCCESS_MS - elapsed : -1;
    if (wait < 0) return;
    const id = setTimeout(() => tick((n) => n + 1), wait + 5);
    return () => clearTimeout(id);
  }, [state, elapsed]);
  const story = !!s.messages.findLast((m) => m.role === "user")?.text.startsWith(STORY_LABEL);
  const was = useRef(state);
  useEffect(() => {
    if (state !== was.current) { // a change seen while mounted, never the state a chat opened in
      if (state === "success") haptic(story ? "story.ready" : "chat.answerComplete");
      else if (state === "failed") haptic("chat.failed");
    }
    was.current = state;
  }, [state]);
  return { state, status: aiStatus(state, s) };
}

// ---------------------------------------------------------------- the page ground

/** The static Clear Glass ground (every screen): drawn once, nothing moves. */
export function Ground() {
  const { width, height } = useWindowDimensions(), g = isDark() ? GROUND.dark : GROUND.light;
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Rect x={0} y={0} width={width} height={height}><LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[...g.colors]} positions={[0, g.mid, 1]} /></Rect></Canvas>;
}

// ---------------------------------------------------------------- subject covers (UI-23 §3.2, spec 04 §4)

/**
 * A procedural cover: a luminous colour field for the project's subject (neutral when none matches), placed by a seed
 * from the project id and title, so the same project always looks the same and a rename changes it. Never an image.
 */
export function Cover({ id, title, story, width, height, radius }: { id: string; title: string; story?: string; width: number; height: number; radius: number }) {
  const subject = subjectOf(title, story) ?? "neutral", c = tokens.subject[subject], rnd = seeded(coverSeed(id, title));
  const spots = [c.luminous, c.pale, c.highlight, c.luminous].map((color, i) => ({ color, x: rnd() * width, y: (0.25 + rnd() * 0.75) * height, r: (0.3 + rnd() * 0.3) * Math.max(width, height) * (i === 2 ? 0.5 : 1) }));
  const clip = Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius), blur = Math.max(3, Math.min(width, height) * 0.2);
  // a list's thumbnails are drawn once and kept as images; the one large card stays live
  const uri = width <= 64 ? bake(`cover:${id}:${title}:${story ?? ""}:${width}x${height}:${radius}`, width, height, (canvas) => {
    const paint = Skia.Paint(); paint.setAntiAlias(true);
    canvas.clipRRect(clip, ClipOp.Intersect, true);
    paint.setShader(Skia.Shader.MakeLinearGradient(vec(0, 0), vec(width, height), [Skia.Color(c.edge), Skia.Color(c.deep)], null, TileMode.Clamp));
    canvas.drawRect(Skia.XYWHRect(0, 0, width, height), paint); paint.setShader(null);
    paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true));
    spots.forEach((s, i) => { paint.setColor(Skia.Color(s.color)); paint.setAlphaf(i === 2 ? 0.7 : 0.85); canvas.drawCircle(s.x, s.y, s.r, paint); });
  }) : undefined;
  if (uri) return <Image source={{ uri }} style={{ width, height, borderRadius: radius }} fadeDuration={0} accessible={false} />;
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Group clip={clip}>
        <Rect x={0} y={0} width={width} height={height}><LinearGradient start={vec(0, 0)} end={vec(width, height)} colors={[c.edge, c.deep]} /></Rect>
        {spots.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} color={s.color} opacity={i === 2 ? 0.7 : 0.85}><BlurMask blur={blur} style="normal" /></Circle>)}
      </Group>
    </Canvas>
  );
}

/** The title scrim over a subject card: the subject's own deep colour (the same scrim as the web), so white text keeps its contrast without a dark band. */
export function Scrim({ title, story, width, height, radius }: { title: string; story?: string; width: number; height: number; radius: number }) {
  const { deep } = tokens.subject[subjectOf(title, story) ?? "neutral"], stops = tokens.subject.scrim;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <RoundedRect x={0} y={0} width={width} height={height} r={radius}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={stops.map(([, a]) => deep + Math.round(a * 255).toString(16).padStart(2, "0"))} positions={stops.map(([at]) => at)} />
      </RoundedRect>
    </Canvas>
  );
}
