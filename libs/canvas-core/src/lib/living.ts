// V3.01 LI-2: the AI state, shared by web and mobile. Platform-free.
// The state is a pure function of session state that already exists (spec 01 §4.2): no timer changes it. The only
// clock input is how long the current busy period (or rest) has lasted, which decides the 650 ms receiving settle and
// the short success knot before idle; neither claims progress.
import { STORY_LABEL, type Msg } from "./session";

export type AiState = "idle" | "receiving" | "waiting" | "streaming" | "generating" | "success" | "interrupted" | "failed";
/** What the adapter reads: the session's own fields (Session and CanvasSession have both). */
export type AiSnapshot = { busy: boolean; messages: readonly Msg[] };

/** receiving settles into waiting after this long with no response line (a visual settle, not a progress claim) */
export const RECEIVING_MS = 650;
/** success knots once, then returns to idle */
export const SUCCESS_MS = 700;
const STOPPED = "Stopped.";

/** The request now in flight or last finished: its user message, the tutor reply and any note after it. */
function lastTurn(messages: readonly Msg[]) {
  const at = messages.findLastIndex((m) => m.role === "tutor");
  if (at < 0) return undefined;
  const user = messages.slice(0, at).findLast((m) => m.role === "user");
  const notes = messages.slice(at + 1).filter((m) => m.role === "note");
  return { user, reply: messages[at], note: notes.find((m) => m.error) };
}
const isStory = (user?: Msg) => !!user?.text.startsWith(STORY_LABEL);

/**
 * The AI state of a session (spec 01 §4.2). elapsedMs: time since the busy flag last changed (since the request
 * started while busy; since it ended while not busy). Omitted: the state as if long settled.
 */
export function aiState(s: AiSnapshot, elapsedMs = Infinity): AiState {
  const turn = lastTurn(s.messages);
  if (s.busy) {
    if (!turn) return elapsedMs < RECEIVING_MS ? "receiving" : "waiting";
    const { user, reply } = turn;
    if (isStory(user)) { if (reply.lesson || reply.text) return "generating"; }
    else if (reply.parts?.length) return "streaming";
    return elapsedMs < RECEIVING_MS ? "receiving" : "waiting";
  }
  if (!turn) return "idle";
  const { reply, note } = turn;
  if (reply.file) return elapsedMs < SUCCESS_MS ? "success" : "idle"; // an export finished (exports are not answers)
  const stopped = (reply.error && reply.text === STOPPED) || note?.text === STOPPED;
  if (stopped) return "interrupted";
  if (reply.error || note) return "failed";
  const done = reply.ready || !!reply.parts?.length || !!reply.text;
  if (!done) return "idle";
  return elapsedMs < SUCCESS_MS ? "success" : "idle";
}

/** Scenes a story being generated has shown so far: its first page plus one per page heading (spec 01 §4.2 generating). */
export function scenesReady(s: AiSnapshot): number {
  const turn = lastTurn(s.messages);
  if (!turn || !isStory(turn.user) || !(turn.reply.lesson || turn.reply.text)) return 0;
  return 1 + (turn.reply.text.match(/^## /gm)?.length ?? 0);
}

/** The one short, true status text for a state (spec 01 §4.3): announced once per change, never per part. */
export function aiStatus(state: AiState, s?: AiSnapshot): string {
  switch (state) {
    case "receiving": case "waiting": return "Thinking";
    case "streaming": return "Answering";
    case "generating": { const n = s ? scenesReady(s) : 0; return n ? `${n} scene${n === 1 ? "" : "s"} ready` : "Weaving"; }
    case "success": return "Done";
    case "interrupted": return "Stopped";
    case "failed": return "Not finished";
    default: return "";
  }
}
