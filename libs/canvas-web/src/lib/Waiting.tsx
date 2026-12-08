"use client";
// The wait before the first drawing, in the chat only (the canvas stays untouched). Steps tick off one by one, a bar glides.
// switched off for people who ask for less motion. The steps are a story, not a progress readout: the model's real
// time varies, so the last step stays lit ("Almost there") until the lesson arrives.
import { useEffect, useState } from "react";

const STEPS = ["Reading your question", "Choosing the best way to show it", "Sketching the first scene", "Writing the voice-over", "Adding the final touches"];
const STEP_MS = 2600;

export function Steps({ creative = false }: { creative?: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => { const id = setInterval(() => setN((x) => Math.min(x + 1, STEPS.length - 1)), STEP_MS); return () => clearInterval(id); }, []);
  const steps = creative ? ["Reading your question", "Planning the scenes", "Picking colours and motion", "Writing the voice-over", "Adding the final touches"] : STEPS;
  return (
    <ol className="tutor-steps" aria-label="Preparing your lesson" role="status">
      {steps.map((s, i) => (
        <li key={s} className={i < n ? "done" : i === n ? "now" : ""}>
          <i aria-hidden>{i < n && <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.4 5 8.9 9.6 3.4" /></svg>}</i>{i === n && i === steps.length - 1 ? "Almost there" : s}
          {i === n && <b aria-hidden className="tutor-dots"><span /><span /><span /></b>}
        </li>
      ))}
    </ol>
  );
}
