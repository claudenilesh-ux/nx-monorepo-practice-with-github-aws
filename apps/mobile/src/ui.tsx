// Shared look for the app: line icons (24x24 SVG paths, the same set as the web UI, drawn with Skia so no extra
// dependency) and a button that visibly reacts to a press, so a tap is never in doubt.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Image, PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { Canvas, Group, LinearGradient, PaintStyle, Path, Rect, RoundedRect, Skia, StrokeCap, StrokeJoin, vec, type SkCanvas } from "@shopify/react-native-skia";
import { tokens } from "@nx-learning/design-tokens";
import { BlurView } from "expo-blur";
import { C, G, M, isDark, themed } from "./theme.ts";

export const ICONS = {
  hand: "M8 13V5.5a1.5 1.5 0 0 1 3 0V11 M11 11V4a1.5 1.5 0 0 1 3 0v7 M14 11V5.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.8L3.2 13a1.5 1.5 0 0 1 2.6-1.5L8 14",
  select: "M6 3l12 9-5.5 1.2L9.5 19z",
  rect: "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  diamond: "M12 3l9 9-9 9-9-9z",
  ellipse: "M12 3.5a8.5 8.5 0 1 0 0.01 0z",
  arrow: "M4 12h15 M14 7l5 5-5 5",
  line: "M4 12h16",
  draw: "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3",
  text: "M5 6V5h14v1 M12 5v14 M9 19h6",
  table: "M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14 M15 5v14",
  note: "M5 4h10l4 4v12H5z M15 4v4h4 M8 12h8 M8 16h5",
  eraser: "M4 15l8.5-8.5 6 6L12 19H8z M10 19h10",
  undo: "M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3",
  copy: "M8 8h12v12H8z M16 8V4H4v12h4",
  trash: "M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3",
  minus: "M5 12h14",
  plus: "M12 5v14 M5 12h14",
  fit: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
  follow: "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12 2v4 M12 18v4 M2 12h4 M18 12h4",
  canvas: "M5 4h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 16H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 4z M9 20.5l1.5-4.5 M15 20.5l-1.5-4.5 M7.5 12.5c1.3-2.6 2.7-2.6 4 -.6s2.7 2 4.5-1.4", // a whiteboard on its stand, a line sketched on it
  chat: "M4 5h16v11H9l-5 4z M8 9h8 M8 12h5",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  clip: "M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9",
  mic: "M12 2.5a3.5 3.5 0 0 1 3.5 3.5v5.5a3.5 3.5 0 0 1-7 0V6A3.5 3.5 0 0 1 12 2.5z M18.5 11a6.5 6.5 0 0 1-13 0 M12 17.5v4",
  voice: "M5 10v4 M9.5 6v12 M14.5 8.5v7 M19 10.5v3",
  speaker: "M4 9.5v5h3.5l5 4v-13l-5 4z M16 9a4.2 4.2 0 0 1 0 6 M18.8 6.3a8 8 0 0 1 0 11.4",
  send: "M12 19V5 M6 11l6-6 6 6",
  stop: "M7 7h10v10H7z",
  close: "M6 6l12 12 M18 6L6 18",
  play: "M7 4.5v15L19 12z",
  pause: "M8 5v14 M16 5v14",
  volume: "M4 10v4h4l5 4V6L8 10z M16 9a4 4 0 0 1 0 6 M18.5 6.5a7.5 7.5 0 0 1 0 11",
  mute: "M4 10v4h4l5 4V6L8 10z M16 9.5l5 5 M21 9.5l-5 5",
  alert: "M12 8v5 M12 16.5h.01 M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z",
  check: "M5 12.5l4.5 4.5L19 7",
  newBoard: "M12 5v14 M5 12h14",
  replay: "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4h4",
  history: "M3 12a9 9 0 1 0 2.6-6.4 M3 4v4h4 M12 7v5l3 2",
  share: "M12 15V3 M7 8l5-5 5 5 M5 13v6h14v-6",
  signout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  dots: "M6 6h.01 M12 6h.01 M18 6h.01 M6 12h.01 M12 12h.01 M18 12h.01 M6 18h.01 M12 18h.01 M18 18h.01",
  grid: "M4 4h16v16H4z M4 10h16 M4 15h16 M10 4v16 M15 4v16",
  lines: "M4 6h16 M4 12h16 M4 18h16",
  plain: "M5 5h14v14H5z",
  square: "M5.5 5.5h13v13h-13z",
  portrait: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z",
  landscape: "M4 7h16a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z",
  palette: "M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.5 0-1-.8-1.4-.8-2.3 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 7 17 3 12 3z M7.5 11.5h.01 M10 7.5h.01 M14.5 7.5h.01",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  chevronLeft: "M15 6l-6 6 6 6",
  house: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  menu: "M4 9h16 M4 15h10",
  compose: "M11 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V13 M17.6 3.6a2 2 0 0 1 2.8 2.8L12 14.8l-3.6.8.8-3.6z",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2",
  gallery: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
  tools: "M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M16 4v4 M10 10v4 M18 16v4",
  solid: "M4 12h16",
  dashed: "M4 12h4 M10 12h4 M16 12h4",
  dotted: "M4 12h.5 M8 12h.5 M12 12h.5 M16 12h.5 M20 12h.5",
  architect: "M4 15c4-5 6 2 9-2s5-2 7-3",
  artist: "M4 15c3-6 6 3 9-2s4-3 7-3 M5 16c3-5 6 2 9-2",
  cartoonist: "M4 14c3-6 6 3 9-2s4-3 7-3 M4 17c3-6 6 3 9-2s4-3 7-3 M6 15c2-4 5 1 8-1",
  sharp: "M6 18V6h12",
  round: "M6 18v-8a4 4 0 0 1 4-4h8",
  thin: "M4 12h16",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7z M7 12h7a3.5 3.5 0 0 1 0 7H7z",
  toBack: "M12 4v10 M8 10l4 4 4-4 M6 19h12",
  backward: "M12 5v14 M7 14l5 5 5-5",
  forward: "M12 19V5 M7 10l5-5 5 5",
  toFront: "M12 20V10 M8 14l4-4 4 4 M6 5h12",
  key: "M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0 1 15 7z M16 9h.01",
  brain: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V4.5A2.5 2.5 0 0 0 9 4z M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1",
  server: "M4 5h16v6H4z M4 13h16v6H4z M8 8h.01 M8 16h.01",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z",
} as const;
export type IconName = keyof typeof ICONS;

// A small drawing made once with Skia and then shown as a plain image. A live Canvas is a GPU surface of its own, and a
// screen has dozens of icons and covers, so each kept its surface and redrew on every render.
const baked = new Map<string, string>();
export function bake(key: string, w: number, h: number, draw: (canvas: SkCanvas) => void): string | undefined {
  const had = baked.get(key); if (had) return had;
  const px = PixelRatio.get(), surface = Skia.Surface.Make(Math.ceil(w * px), Math.ceil(h * px));
  if (!surface) return undefined;
  const canvas = surface.getCanvas(); canvas.scale(px, px); draw(canvas); surface.flush();
  const uri = `data:image/png;base64,${surface.makeImageSnapshot().encodeToBase64()}`;
  if (baked.size > 400) baked.clear(); // ponytail: drop all when full; an LRU if a list ever holds that many covers
  baked.set(key, uri);
  return uri;
}

export function Icon({ name, size = 22, color = C.text, width = 1.7, fill }: { name: IconName; size?: number; color?: string; width?: number; fill?: string }) {
  return (
    <Image style={{ width: size, height: size, pointerEvents: "none" }} fadeDuration={0} accessible={false} source={{ uri: bake(`icon:${name}:${size}:${width}:${color}:${fill ?? ""}`, size, size, (canvas) => {
      const path = Skia.Path.MakeFromSVGString(ICONS[name]), paint = Skia.Paint();
      if (!path) return;
      canvas.scale(size / 24, size / 24); paint.setAntiAlias(true);
      if (fill) { paint.setColor(Skia.Color(fill)); canvas.drawPath(path, paint); }
      paint.setStyle(PaintStyle.Stroke); paint.setStrokeWidth(width); paint.setStrokeCap(StrokeCap.Round); paint.setStrokeJoin(StrokeJoin.Round); paint.setColor(Skia.Color(color));
      canvas.drawPath(path, paint);
    }) }} />
  );
}

// a button that dims while held; 44pt minimum touch target, hitSlop for small icons. A scroll view (the chat list, the
// pager) cancels a press as soon as the finger drifts a few points, so a sloppy thumb tap was often lost ("in", never
// "ok" in the log): a touch that ended or was cancelled without a press, short and under 16pt of movement, still counts
// as a tap (checked a moment after it ends, so a real press is never fired twice). onPressOut always follows the "in",
// so even a press the native pager or sheet took over ends here; a miss logs why (time held, distance moved)
export function Tap({ onPress, onLongPress, label, disabled, selected, style, pressedStyle, children }: { onPress: () => void; onLongPress?: () => void; label: string; disabled?: boolean; selected?: boolean; style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle>; children: ReactNode }) {
  const touch = useRef({ x: 0, y: 0, at: 0, far: 0, fired: false, long: false });
  const fire = () => { if (touch.current.fired) return; touch.current.fired = true; if (__DEV__) console.log(`[tap] ok  ${label}`); onPress(); };
  // the press ended or was taken (by the pager, a scroll, the settings sheet): short and still, it was a tap
  const ended = () => {
    const t = touch.current, ms = Date.now() - t.at;
    setTimeout(() => {
      if (disabled || t.fired || t.long || !t.at) return;
      if (ms < (onLongPress ? 480 : 1200) && t.far < 18) fire();
      else if (__DEV__) console.log(`[tap] miss ${label} (${ms} ms, ${Math.round(t.far)} pt)`);
    }, 60);
  };
  const start = (x: number, y: number) => { touch.current = { x, y, at: Date.now(), far: 0, fired: false, long: false }; };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} hitSlop={10}
      onLongPress={onLongPress && (() => { touch.current.long = true; onLongPress(); })}
      onTouchStart={(e) => start(e.nativeEvent.pageX, e.nativeEvent.pageY)}
      onTouchMove={(e) => { const t = touch.current; t.far = Math.max(t.far, Math.hypot(e.nativeEvent.pageX - t.x, e.nativeEvent.pageY - t.y)); }}
      onTouchEnd={ended} onTouchCancel={ended} onPressOut={ended}
      onPressIn={() => __DEV__ && console.log(`[tap] in  ${label}`)} onPress={fire}
      style={({ pressed }) => [s.tap, style, pressed && [s.pressed, pressedStyle], disabled && s.disabled]}>
      {typeof children === "string" ? <Text style={s.label}>{children}</Text> : children}
    </Pressable>
  );
}

// an on/off pill drawn here, not the native Switch: iOS 26 draws its switch wider than the frame React Native lays out,
// so it sat off-centre and past the row's edge. Visual only: the row (or a Tap) around it does the toggling
export function Toggle({ on, color = C.mint }: { on?: boolean; color?: string }) {
  const at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.timing(at, { toValue: on ? 1 : 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [on, at]);
  return (
    <Animated.View pointerEvents="none" style={[s.track, { backgroundColor: at.interpolate({ inputRange: [0, 1], outputRange: [C.line, color] }) }]}>
      <Animated.View style={[s.knob, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }]} />
    </Animated.View>
  );
}

export const SHADOW = { shadowColor: "#172454", shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 } as const;

const s = themed(() => StyleSheet.create({
  tap: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  track: { width: 51, height: 31, borderRadius: 16, padding: 2 },
  knob: { width: 27, height: 27, borderRadius: 14, backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  pressed: { opacity: 0.55 }, // no scale: a shrinking button can push the finger outside it and cancel the press
  disabled: { opacity: 0.35 },
  label: { color: C.text, fontSize: 15, fontWeight: "600" },
}));

// The system's Reduce Motion and Reduce Transparency (iOS), read once and followed live through their change events
// (V3.01 LI-1, F-06). One shared store, so every component sees the same values without its own listeners.
type A11y = { reduceMotion: boolean; reduceTransparency: boolean };
let a11y: A11y = { reduceMotion: false, reduceTransparency: false };
const a11yListeners = new Set<() => void>();
const setA11y = (next: Partial<A11y>) => { a11y = { ...a11y, ...next }; a11yListeners.forEach((f) => f()); };
void AccessibilityInfo.isReduceMotionEnabled().then((v) => setA11y({ reduceMotion: v }), () => undefined);
void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => setA11y({ reduceTransparency: v }), () => undefined);
AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => setA11y({ reduceMotion: v }));
AccessibilityInfo.addEventListener("reduceTransparencyChanged", (v) => setA11y({ reduceTransparency: v }));
const useA11y = () => useSyncExternalStore((f) => { a11yListeners.add(f); return () => { a11yListeners.delete(f); }; }, () => a11y);

// motion for a component: durations in ms and a distance in pt from the shared tokens (theme.ts M), already reduced
// when Reduce Motion is on (crossfades of at most M.reducedDur ms, no travel; spec 02 §5)
export function useMotion() {
  const { reduceMotion, reduceTransparency } = useA11y();
  const dur = (name: keyof typeof M.dur) => (reduceMotion ? Math.min(M.dur[name], M.reducedDur) : M.dur[name]);
  const move = (name: keyof typeof M.move) => (reduceMotion ? 0 : M.move[name]);
  return { reduceMotion, reduceTransparency, dur, move };
}

// Content arriving: it fades and rises a few points, once, on the native thread; the first items of a list follow one
// another (spec 02 stagger). still: already there when the screen opened, so it does not move
export function Enter({ index = 0, still, style, onLayout, children }: { index?: number; still?: boolean; style?: StyleProp<ViewStyle>; onLayout?: (e: LayoutChangeEvent) => void; children: ReactNode }) {
  const { reduceMotion, dur, move } = useMotion(), at = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) return;
    const a = Animated.timing(at, { toValue: 1, duration: dur("gentle"), delay: reduceMotion || index >= M.staggerMax ? 0 : index * M.stagger, easing: Easing.bezier(...M.ease.enter), useNativeDriver: true });
    a.start(); return () => { a.stop(); at.setValue(1); };
  }, [at]);
  return <Animated.View onLayout={onLayout} style={[style, { opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [move("sm"), 0] }) }] }]}>{children}</Animated.View>;
}

// a slow breath over placeholder rows while something loads; still under Reduce Motion
export function Breathe({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { reduceMotion } = useMotion(), at = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduceMotion) { at.setValue(1); return; }
    const half = (toValue: number) => Animated.timing(at, { toValue, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const a = Animated.loop(Animated.sequence([half(0.5), half(1)])); a.start(); return () => a.stop();
  }, [at, reduceMotion]);
  return <Animated.View style={[style, { opacity: at }]}>{children}</Animated.View>;
}

// frosted glass: a native blur of whatever is behind (the board, the chat), a thin white rim like iOS materials,
// and a soft shadow on an outer view (a view that clips its corners cannot cast a shadow itself).
// Clear Glass (UI-23 §3.1): large panels blur; small (icon buttons, chips) never blur and use a denser fill; with
// Reduce Transparency every glass is solid. The classic look keeps the pre-V3 blur and fills.
export function Glass({ style, radius = 22, children, strong, small }: { style?: StyleProp<ViewStyle>; radius?: number; children: ReactNode; strong?: boolean; small?: boolean }) {
  const { reduceTransparency } = useA11y();
  const solid = reduceTransparency, blur = !solid && !(G.live && small);
  const fill = solid ? C.glassSolid : G.live ? (small ? C.glassSmall : strong ? C.glassStrong : C.glass) : strong ? C.glassStrong : C.glass;
  return (
    <View style={[SHADOW, { borderRadius: radius }, style]}>
      {blur && <BlurView tint={isDark() ? "dark" : "default"} intensity={G.live ? G.blurIntensity : strong ? 55 : 40} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]} />}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: C.rim, backgroundColor: fill }]} />
      {children}
    </View>
  );
}

// a feathered edge: the page colour, solid at the screen's edge, easing to clear (no blur, so no hard line where it
// ends). at: "top" under the status bar, "bottom" under the composer. solid: points at the edge that hide what scrolls
// there (the status bar: nothing runs into the clock and battery)
export function Fade({ at, height, solid = 0 }: { at: "top" | "bottom"; height: number; solid?: number }) {
  const { width } = useWindowDimensions(), c = C.base.slice(0, 7);
  const h = solid / height, ease = (p: number) => h + (1 - h) * p;
  const colors = solid ? [`${c}ff`, `${c}f5`, `${c}b3`, `${c}00`] : [`${c}d9`, `${c}80`, `${c}26`, `${c}00`]; // light at the edge: a feather, not fog
  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, height, [at]: 0 }}>
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient start={vec(0, at === "top" ? 0 : height)} end={vec(0, at === "top" ? height : 0)} colors={colors} positions={solid ? [0, h, ease(0.6), 1] : [0, 0.35, 0.7, 1]} />
      </Rect>
    </Canvas>
  );
}

// The ARCHLOOM mark (option A "Arch Weft", UI-23 V02, developer decision 2026-12-20), drawn from design-tokens' mark.
export function Mark({ size = 28 }: { size?: number }) {
  const m = tokens.mark, k = size / m.box, rim = m.rimWidth / k; // rim: 1.5 pt at any size
  return (
    <Canvas style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Group transform={[{ scale: k }]}>
        <RoundedRect x={0} y={0} width={m.box} height={m.box} r={m.tileRadius} color={m.ink} />
        {isDark() && <RoundedRect x={rim / 2} y={rim / 2} width={m.box - rim} height={m.box - rim} r={m.tileRadius - rim / 2} style="stroke" strokeWidth={rim} color={m.rim} />}
        <Path path={m.arch} style="stroke" strokeWidth={m.width} strokeCap="round" strokeJoin="round" color={m.warp} />
        <Path path={m.gap} style="stroke" strokeWidth={m.gapWidth} color={m.ink} />
        {m.weftPaths.map((d) => <Path key={d} path={d} style="stroke" strokeWidth={m.width} strokeCap="round" color={m.weft} />)}
      </Group>
    </Canvas>
  );
}
