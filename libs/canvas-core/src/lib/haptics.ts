// V3.01 LI-3 (spec 03): the closed haptic event map and the service gate, platform-free so it is unit-tested here.
// The mobile app wires a driver (apps/mobile/src/haptics.ts). Until expo-haptics is approved the driver is a no-op:
// the map, the gate and every call site are real, nothing is felt yet.

export type Haptic = "selection" | "light" | "medium" | "success" | "warning" | "error";
export type HapticEvent =
  | "signin.continue" | "signin.codeDigit" | "signin.sessionCreated" | "signin.codeRejected"
  | "chat.send" | "chat.typing" | "chat.stop" | "chat.answerComplete" | "chat.failed" | "chat.streamedPart"
  | "quiz.correct" | "quiz.wrong"
  | "story.create" | "story.sceneArrived" | "story.ready"
  | "board.sceneStep"
  | "studio.preview" | "studio.previewLosses" | "studio.applySaved" | "studio.applyFailed"
  | "background.autosave"
  | "settings.change"
  | "projects.refreshThreshold";

/** Spec 03 §3, a closed list: a missing or extra entry fails the unit test. null = never felt. */
export const HAPTIC_MAP: Record<HapticEvent, Haptic | null> = {
  "signin.continue": "light",
  "signin.codeDigit": null,
  "signin.sessionCreated": "success",
  "signin.codeRejected": "error",
  "chat.send": "light",
  "chat.typing": null,
  "chat.stop": "light",
  "chat.answerComplete": "success",
  "chat.failed": "error",
  "chat.streamedPart": null,
  "quiz.correct": "success",
  "quiz.wrong": "warning",
  "story.create": "medium",
  "story.sceneArrived": null,
  "story.ready": "success",
  "board.sceneStep": "selection",
  "studio.preview": "light",
  "studio.previewLosses": "warning",
  "studio.applySaved": "success",
  "studio.applyFailed": "error",
  "background.autosave": null,
  "settings.change": "selection",
  "projects.refreshThreshold": "light",
};

/** Nothing within this long of the last haptic (spec 03 §1). */
export const HAPTIC_GAP_MS = 150;

export type HapticGate = { enabled: () => boolean; foreground: () => boolean; supported: boolean; now?: () => number };
export type HapticDriver = (kind: Haptic) => void | Promise<void>;

/** The one function UI code calls: fire-and-forget, never throws, never awaited (spec 03 §4). */
export function createHaptics(gate: HapticGate, driver: HapticDriver, onError?: (e: unknown) => void) {
  let last = -Infinity, warned = false;
  const now = gate.now ?? (() => Date.now());
  return (event: HapticEvent): Haptic | null => {
    const kind = HAPTIC_MAP[event];
    if (!kind || !gate.supported || !gate.enabled() || !gate.foreground()) return null;
    const t = now();
    if (t - last < HAPTIC_GAP_MS) return null;
    last = t;
    try { void Promise.resolve(driver(kind)).catch((e) => { if (!warned) { warned = true; onError?.(e); } }); }
    catch (e) { if (!warned) { warned = true; onError?.(e); } }
    return kind;
  };
}
