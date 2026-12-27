// Shared React binding for the tutor Session: no DOM, no React Native imports, so the web UI and a future
// React Native UI both use it. The Session is made once, loads saved state on mount and stops on unmount;
// the component re-renders whenever the Session changes.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Session, type Options } from "@nx-learning/canvas-core";

// Kind: the session class (CanvasSession keeps the canvas as one document, V2.03C-U2); default: today's Session
export function useSession(options: () => Options, Kind: new (opts: Options) => Session = Session): Session {
  const [session] = useState(() => new Kind(options()));
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { session.loading = session.load(); return () => session.stop(); }, [session]);
  return session;
}
