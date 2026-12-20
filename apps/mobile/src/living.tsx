// V3.01 Living Interface on iOS: the Flow backdrop (UI-23 §4, LI-2), the AI state hook, the personal preferences and
// "last opened" record (LI-5, LI-9, spec 04) and the subject covers (spec 04 §4). Everything that decides something
// lives in @nx-learning/canvas-core (FlowModel, aiState, prefsStore, resumeStore, subjectOf, coverSeed); this file only
// connects it to React Native, AsyncStorage and Skia.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, StyleSheet, View, useWindowDimensions, type ViewInstance, type ViewProps } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurMask, Canvas, Circle, Fill, Group, LinearGradient, Rect, RoundedRect, Shader, Skia, vec } from "@shopify/react-native-skia";
import {
  DEFAULT_PREFS, FLOW_PARK, FLOW_SHADER, FLOW_ZONES, FlowModel, RECEIVING_MS, STORY_LABEL, SUCCESS_MS, aiState, aiStatus, backdropMode, coverSeed, flowColors, mergeZones, prefsStore, resumeStore, seeded, subjectOf,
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
  const read = user ? await prefsKv.read(user) : await prefsKv.device(); // signed out: this phone's last background choice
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

// Text keep-outs (UI-23 §4.4): views that hold text, a field or a black pill register their frame in window points.
// scope: the screen they belong to, so a sheet's backdrop never parts around the text of the screen under it.
export type Scope = "signin" | "home";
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

// ---------------------------------------------------------------- the Flow backdrop: a Skia RuntimeEffect (SkSL)

const EFFECT = Skia.RuntimeEffect.Make(`${FLOW_SHADER}\nhalf4 main(vec2 p) { return half4(flow(p)); }`); // null: the shader is not available, the ground stays
const MARGIN = 56; // pt: the text keep-out (UI-23 §4.4)
const CALM = 0.35; // Calm: the drift runs at this share of its speed
const NO_ZONE = [0, 0, 0, 0];

/** The static Clear Glass ground (every screen; the backdrop draws on it on sign-in and Home). */
export function Ground() {
  const { width, height } = useWindowDimensions(), g = isDark() ? GROUND.dark : GROUND.light;
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Rect x={0} y={0} width={width} height={height}><LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[...g.colors]} positions={[0, g.mid, 1]} /></Rect></Canvas>;
}

/**
 * The decorative backdrop on sign-in and Home only (developer decision 2026-12-20; hidden from VoiceOver): the ground
 * and the shared smoke shader, a slow continuous drift at display rate on a requestAnimationFrame clock. Stopped in the
 * background and while inactive (another page or a sheet in front). One still frame under Reduce Motion, Minimal or
 * "Animated background" off; Calm drifts slower. The smoke parts around the screen's registered text keep-outs.
 */
export function Flow({ screen, scope, active = true }: { screen: FlowScreen; scope: Scope; active?: boolean }) {
  const { width, height } = useWindowDimensions();
  const { reduceMotion } = useMotion();
  const p = usePrefs(), { still, calm } = backdropMode(p, reduceMotion), dark = isDark();
  const [uniforms, setUniforms] = useState<Record<string, number | number[] | number[][]>>();
  const origin = useRef<[number, number]>([0, 0]), box = useRef<ViewInstance>(null);
  const model = useRef<FlowModel | null>(null);
  model.current ??= new FlowModel();
  const live = useRef({ width, height, still, calm, dark, active, scope });
  live.current = { width, height, still, calm, dark, active, scope };
  const kick = useRef(() => {});

  useEffect(() => {
    const f = model.current!;
    let raf = 0, last = 0, t = 0, dirty = true, fg = AppState.currentState === "active", zoneList: number[][] = [], zoneN = 0, zonesDirty = true;
    const frame = (nowMs: number) => {
      raf = 0;
      const L = live.current;
      if (!fg || !L.active || !EFFECT) return; // woken again by AppState or by becoming active
      const now = nowMs / 1000, dt = Math.min(0.1, last ? now - last : 0); last = now;
      f.mood(mood);
      const moved = f.step(dt, { still: L.still, calm: false }); // eases the mood's energy and the park; the drift is t
      if (!L.still) t += dt * ((0.25 + 0.9 * f.e) / 3) * (L.calm ? CALM : 1);
      if (L.still && !dirty && !moved) return; // a still frame sleeps until woken
      if (zonesDirty) {
        const [ox, oy] = origin.current, mine: Zone[] = [];
        for (const { scope: sc, z } of zones.values()) if (sc === L.scope) mine.push([z[0] - ox, z[1] - oy, z[2], z[3]]);
        const merged = mergeZones(mine, MARGIN);
        zoneList = Array.from({ length: FLOW_ZONES }, (_, i) => merged[i] ?? NO_ZONE); zoneN = Math.min(merged.length, FLOW_ZONES); zonesDirty = false;
      }
      const c = flowColors(L.dark ? tokens.flow.dark : tokens.flow.light);
      setUniforms({ uRes: [L.width, L.height], uTime: t, uEnergy: f.e, uPark: [f.ax ?? FLOW_PARK.other[0], f.ay ?? FLOW_PARK.other[1]], uGrey: f.grey, ...c, uZoneN: zoneN, uMargin: MARGIN, uZones: zoneList });
      dirty = false;
      if (!L.still || moved) raf = requestAnimationFrame(frame); // continuous drift, no idle rest; a still frame finishes easing, then sleeps
    };
    const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    const redraw = () => { dirty = true; zonesDirty = true; start(); };
    const onMood = (s: AiState) => { f.mood(s); redraw(); };
    kick.current = redraw;
    moodSubs.add(onMood); zoneSubs.add(redraw);
    const app = AppState.addEventListener("change", (s) => { fg = s === "active"; if (fg) redraw(); });
    start();
    return () => { cancelAnimationFrame(raf); moodSubs.delete(onMood); zoneSubs.delete(redraw); app.remove(); kick.current = () => {}; };
  }, []);
  useEffect(() => { model.current!.screen(screen); kick.current(); }, [screen]);
  useEffect(() => { kick.current(); }, [width, height, still, calm, dark, active]);

  return (
    <View ref={box} pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      onLayout={() => box.current?.measureInWindow((x, y) => { origin.current = [x, y]; kick.current(); })}>
      <Ground />
      {EFFECT && uniforms && <Canvas style={StyleSheet.absoluteFill}><Fill><Shader source={EFFECT} uniforms={uniforms} /></Fill></Canvas>}
    </View>
  );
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
