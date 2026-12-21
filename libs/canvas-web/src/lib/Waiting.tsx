"use client";
// V3.01 LI-2 (F-04 retired): the wait before an answer or a story shows only what is true now. The text is the AI state
// of the session (canvas-core living.ts: Thinking, Answering, N scenes ready…); no timer advances it. The chat's state
// pill is the one live region, so this line is visual only.
import type { AiState } from "@nx-learning/canvas-core";

export function Steps({ state, status }: { state: AiState; status: string }) {
  return <p className="tutor-wait" data-state={state} aria-hidden="true"><span className="tutor-wait-dot" />{status || "Thinking"}</p>;
}
