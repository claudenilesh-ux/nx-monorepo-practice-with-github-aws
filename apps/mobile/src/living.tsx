// V3.01 Living Interface on iOS: the Flow backdrop (UI-23 §4, LI-2), the AI state hook, the personal preferences and
// "last opened" record (LI-5, LI-9, spec 04) and the subject covers (spec 04 §4). Everything that decides something
// lives in @nx-learning/canvas-core (FlowModel, aiState, prefsStore, resumeStore, subjectOf, coverSeed); this file only
// connects it to React Native, AsyncStorage and Skia.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, StyleSheet, View, useWindowDimensions, type ViewInstance, type ViewProps } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlendMode, BlurMask, BlurStyle, Canvas, Circle, Group, LinearGradient, Picture, Rect, RoundedRect, Skia, TileMode, vec, type SkPicture } from "@shopify/react-native-skia";
import {
  DEFAULT_PREFS, FlowModel, RECEIVING_MS, ReadingPause, STORY_LABEL, SUCCESS_MS, aiState, aiStatus, coverSeed, motionMode, prefsStore, resumeStore, seeded, subjectOf,
  type AiSnapshot, type AiState, type FlowScreen, type KV, type Prefs, type Zone,
} from "@nx-learning/canvas-core";
import { tokens, rnColor } from "@nx-learning/design-tokens";
import { haptic, setHapticsOn } from "./haptics.ts";
import { GROUND, isDark } from "./theme.ts";
import { useMotion } from "./ui.tsx";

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

// ---------------------------------------------------------------- the backdrop's inputs

let mood: AiState = "idle";
const moodSubs = new Set<(s: AiState) => void>();
/** The AI state the backdrop follows (the chat publishes it; leaving the chat sets idle). */
export const setFlowMood = (s: AiState) => { if (s !== mood) { mood = s; moodSubs.forEach((f) => f(s)); } };

const pause = new ReadingPause();
const pauseSubs = new Set<() => void>();
/** The reading pause (UI-23 §4.6): call on scroll, text selection, typing and a board touch. */
export const readingPause = () => { pause.hold(Date.now()); pauseSubs.forEach((f) => f()); };

// Text keep-outs (UI-23 §4.4): views that hold text, a field or a black pill register their frame in window points.
// scope: the screen they belong to, so a sheet's backdrop never parts around the text of the screen under it.
export type Scope = "signin" | "home" | "chat" | "quiz" | "settings";
const zones = new Map<number, { scope: Scope; z: Zone }>();
let zoneId = 0;
const zoneSubs = new Set<() => void>(), remeasureSubs = new Set<() => void>();
const zonesChanged = () => zoneSubs.forEach((f) => f());
/** Measure every keep-out again (after a scroll settles or the keyboard moves). */
export const remeasureZones = () => remeasureSubs.forEach((f) => f());
/** Spread on a View: its frame is kept clear of the backdrop's shapes while it is mounted. */
export function useKeepOut(scope: Scope) {
  const ref = useRef<ViewInstance>(null), id = useRef(0);
  if (!id.current) id.current = ++zoneId;
  const measure = useCallback(() => ref.current?.measureInWindow((x, y, w, h) => {
    if (!w || !h) return;
    const prev = zones.get(id.current)?.z;
    if (prev && prev[0] === x && prev[1] === y && prev[2] === w && prev[3] === h) return;
    zones.set(id.current, { scope, z: [x, y, w, h] }); zonesChanged();
  }), [scope]);
  useEffect(() => { remeasureSubs.add(measure); return () => { remeasureSubs.delete(measure); zones.delete(id.current); zonesChanged(); }; }, [measure]);
  return { ref, onLayout: () => measure(), collapsable: false };
}

// ---------------------------------------------------------------- AI state (spec 01 §4.2): a function of session state

/**
 * The chat's AI state and its one status text. The only timers re-read the state when the 650 ms receiving settle or
 * the success knot ends: they change nothing by themselves and claim no progress (F-04 retired). It also drives the
 * backdrop's mood and the answer's haptics (spec 03 §3: success on completion, error on failure, nothing per part).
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
    setFlowMood(state);
    if (state !== was.current) { // a change seen while mounted, never the state a chat opened in
      if (state === "success") haptic(story ? "story.ready" : "chat.answerComplete");
      else if (state === "failed") haptic("chat.failed");
    }
    was.current = state;
  }, [state]);
  useEffect(() => () => setFlowMood("idle"), []);
  return { state, status: aiStatus(state, s) };
}

// ---------------------------------------------------------------- the Flow backdrop (UI-23 §4): one Skia picture

const BLUR = tokens.flow.blur; // pt: the soft edge of every shape (web: CSS blur(30px) over the canvas)
const FPS = 30; // ponytail: the drift is slow ((0.25 + 0.9 e) / 3 rad/s); 30 frames a second look the same at half the cost
const HOLD_CHECK = 500; // ms: how often a held backdrop looks whether the reading pause has ended

/**
 * The decorative backdrop behind a screen (hidden from VoiceOver): the page ground, a black body (white fog in dark)
 * parked in the screen's empty space, a lime glow in the bottom-left corner that never touches it, two grey washes and a
 * light fold, all parted around the screen's text. Still under Reduce Motion / Minimal, no drift under Calm, paused in
 * the background, while inactive (another page or a sheet is in front) and during the reading pause; asleep after 10 s idle.
 */
export function Flow({ screen, scope, active = true }: { screen: FlowScreen; scope: Scope; active?: boolean }) {
  const { width, height } = useWindowDimensions();
  const { reduceMotion } = useMotion();
  const p = usePrefs(), { reduced, calm } = motionMode(p.motion, reduceMotion), dark = isDark();
  const [pic, setPic] = useState<SkPicture | null>(null);
  const origin = useRef<[number, number]>([0, 0]), box = useRef<ViewInstance>(null);
  const model = useRef<FlowModel | null>(null);
  model.current ??= new FlowModel();
  const live = useRef({ width, height, reduced, calm, dark, active, scope });
  live.current = { width, height, reduced, calm, dark, active, scope };
  const kick = useRef(() => {});

  useEffect(() => {
    const f = model.current!;
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, last = 0, lastDraw = 0, drawn = false, fg = AppState.currentState === "active";
    const frame = (nowMs: number) => {
      raf = 0;
      const L = live.current;
      if (!fg || !L.active) return; // woken again by AppState or by becoming active
      const now = nowMs / 1000, dt = Math.min(0.1, last ? now - last : 0); last = now;
      if (drawn && !L.reduced && pause.holding(Date.now())) { timer = setTimeout(start, HOLD_CHECK); return; } // the reading pause: hold this frame
      f.mood(mood);
      const need = f.step(dt, { still: L.reduced, calm: L.calm });
      if (!drawn || (need && now - lastDraw >= 1 / FPS - 0.004)) { setPic(record(f, L.width, L.height, L.dark, L.scope, origin.current)); drawn = true; lastDraw = now; }
      // keep the loop only while something can move: a still, calm-and-settled or resting backdrop sleeps until woken
      if (need || (!L.reduced && !L.calm && !f.resting)) raf = requestAnimationFrame(frame);
    };
    const start = () => { clearTimeout(timer); if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    const redraw = () => { f.wake(); drawn = false; start(); };
    const onMood = (s: AiState) => { f.mood(s); start(); };
    kick.current = redraw;
    moodSubs.add(onMood); zoneSubs.add(redraw); pauseSubs.add(start);
    const app = AppState.addEventListener("change", (s) => { fg = s === "active"; if (fg) redraw(); });
    start();
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); moodSubs.delete(onMood); zoneSubs.delete(redraw); pauseSubs.delete(start); app.remove(); kick.current = () => {}; };
  }, []);
  useEffect(() => { model.current!.screen(screen); kick.current(); }, [screen]);
  useEffect(() => { kick.current(); }, [width, height, reduced, calm, dark, active]);

  return (
    <View ref={box} pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      onLayout={() => box.current?.measureInWindow((x, y) => { origin.current = [x, y]; kick.current(); })}>
      <Canvas style={StyleSheet.absoluteFill}>{pic && <Picture picture={pic} />}</Canvas>
    </View>
  );
}

function record(f: FlowModel, w: number, h: number, dark: boolean, scope: Scope, [ox, oy]: [number, number]): SkPicture {
  const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, w, h));
  const g = dark ? GROUND.dark : GROUND.light, ground = Skia.Paint();
  ground.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(0, h), g.colors.map((c) => Skia.Color(c)), [0, g.mid, 1], TileMode.Clamp));
  cv.drawRect(Skia.XYWHRect(0, 0, w, h), ground);
  const mine: Zone[] = [];
  for (const { scope: s, z } of zones.values()) if (s === scope) mine.push([z[0] - ox, z[1] - oy, z[2], z[3]]);
  // scale 4: the model's keep-out margin is in web quarter-canvas pixels (14 → 56 pt, UI-23 §4.4 r26)
  const ops = f.shapes(w, h, dark ? tokens.flow.dark : tokens.flow.light, mine, 4);
  const blur = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, BLUR, true);
  const path = (pts: [number, number][]) => { const b = Skia.PathBuilder.Make(); pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.close(); return b.build(); };
  cv.saveLayer();
  for (const op of ops) {
    const paint = Skia.Paint(); paint.setAntiAlias(true); paint.setMaskFilter(blur);
    if (op.kind === "blob") { paint.setColor(Skia.Color(op.color)); paint.setAlphaf(op.alpha); cv.drawPath(path(op.points), paint); continue; }
    // no blending (§4.2) and text keep-outs (§4.4): cut out of everything drawn so far, as soft as the shapes
    paint.setBlendMode(BlendMode.DstOut); paint.setColor(Skia.Color("#000"));
    if (op.kind === "erase") cv.drawPath(path(op.points), paint);
    else for (const [x, y, zw, zh] of op.zones) cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - op.margin, y - op.margin * 0.8, zw + op.margin * 2, zh + op.margin * 1.6), 12, 12), paint);
  }
  cv.restore();
  return rec.finishRecordingAsPicture();
}

// ---------------------------------------------------------------- subject covers (UI-23 §3.2, spec 04 §4)

/**
 * A procedural cover: a luminous colour field for the project's subject (neutral when none matches), placed by a seed
 * from the project id and title, so the same project always looks the same and a rename changes it. Never an image.
 */
export function Cover({ id, title, story, width, height, radius }: { id: string; title: string; story?: string; width: number; height: number; radius: number }) {
  const subject = subjectOf(title, story) ?? "neutral", c = tokens.subject[subject], rnd = seeded(coverSeed(id, title));
  const spots = [c.luminous, c.pale, c.highlight, c.luminous].map((color, i) => ({ color, x: rnd() * width, y: (0.25 + rnd() * 0.75) * height, r: (0.3 + rnd() * 0.3) * Math.max(width, height) * (i === 2 ? 0.5 : 1) }));
  const clip = Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius);
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Group clip={clip}>
        <Rect x={0} y={0} width={width} height={height}><LinearGradient start={vec(0, 0)} end={vec(width, height)} colors={[c.edge, c.deep]} /></Rect>
        {spots.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} color={s.color} opacity={i === 2 ? 0.7 : 0.85}><BlurMask blur={Math.max(3, Math.min(width, height) * 0.2)} style="normal" /></Circle>)}
      </Group>
    </Canvas>
  );
}

/** The r26 title scrim over the top 70 % of a subject card, so white text keeps its contrast where the card is pale. */
export function Scrim({ width, height, radius }: { width: number; height: number; radius: number }) {
  const [a, b] = tokens.subject.scrim.map(rnColor);
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <RoundedRect x={0} y={0} width={width} height={height * 0.7} r={radius}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height * 0.7)} colors={[a, b, "rgba(10,12,14,0)"]} positions={[0, 0.6, 1]} />
      </RoundedRect>
    </Canvas>
  );
}

/** A view whose frame the backdrop keeps clear (a message, a field, a panel of text). */
export function KeepOut({ scope, style, children }: { scope: Scope; style?: ViewProps["style"]; children: ReactNode }) {
  const keep = useKeepOut(scope);
  return <View style={style} {...keep}>{children}</View>;
}
