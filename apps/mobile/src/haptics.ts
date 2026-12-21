// V3.01 LI-3 (spec 03): the app's one haptic service. The closed event map, the 150 ms gap and the gate logic are in
// @nx-learning/canvas-core (createHaptics, HAPTIC_MAP, unit-tested there); this file is the iOS driver and the gate's
// inputs: the Settings switch, the app in the foreground, iOS only (Android BLOCKED, the web never calls it).
import { AppState, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { createHaptics, type Haptic, type HapticEvent } from "@nx-learning/canvas-core";

const DRIVE: Record<Haptic, () => Promise<void>> = {
  selection: () => Haptics.selectionAsync(),
  light: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  medium: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};

let on = true, foreground = AppState.currentState === "active";
AppState.addEventListener("change", (s) => { foreground = s === "active"; });
/** The Settings "Haptic feedback" switch (living.tsx keeps it in step with the person's preferences). */
export const setHapticsOn = (value: boolean) => { on = value; };

/** Fire and forget, never throws (spec 03 §4): one call per meaningful action, never per keystroke or streamed part. */
export const haptic: (event: HapticEvent) => Haptic | null = createHaptics(
  { enabled: () => on, foreground: () => foreground, supported: Platform.OS === "ios" },
  (kind) => DRIVE[kind](),
  (e) => { if (__DEV__) console.warn("[haptics] driver failed", e); },
);
