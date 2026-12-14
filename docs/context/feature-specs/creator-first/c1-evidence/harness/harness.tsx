// C1 harness: the real CanvasWorkspace, CanvasApi, BoardApi and tutor client against the local mock (server.mjs).
import { createRoot } from "react-dom/client";
import { useState } from "react";
import CanvasWorkspace from "../../../../../../apps/next-app/src/app/ui-v2/canvas-workspace";
import { CanvasApi } from "../../../../../../apps/next-app/src/app/ui-v2/canvas-api";
import { BoardApi } from "../../../../../../apps/next-app/src/app/ui-v2/board-api";

const q = new URLSearchParams(location.search), role = (q.get("role") ?? "OWNER") as "OWNER" | "VIEWER", authoring = q.get("authoring") === "1";
const token = async () => "harness-token"; // the mock ignores it; no Clerk
const origin = location.origin, canvasApi = new CanvasApi(origin, token), boards = new BoardApi(origin, token);
function App() {
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  return <div className="h-shell">
    <main className="h-main"><CanvasWorkspace enabled authoring={authoring} userId="user_harness" projectId="eb64dc0b-8f59-40f5-af89-fd356768420d" role={role} getToken={token}
      panel={panel} canvasApi={canvasApi as never} boards={boards as never} onUnauthorized={() => undefined} onAccessLost={() => undefined}
      legacy={() => <p>legacy</p>} /></main>
    <aside className="h-panel copilot-panel v2-tutor-panel" aria-label="AI Chat"><header><strong>AI Chat</strong><span>Ask anything. Create a visual story when you are ready.</span></header><div className="v2-tutor-slot" ref={setPanel} /></aside>
  </div>;
}
fetch("/__fixture?f=" + (q.get("fixture") ?? "empty")).then(() => createRoot(document.getElementById("root")!).render(<App />));
