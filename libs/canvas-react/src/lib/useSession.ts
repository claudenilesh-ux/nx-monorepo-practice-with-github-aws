// Shared React binding for the tutor Session: no DOM, no React Native imports, so the web UI and a future
// React Native UI both use it. The Session is made once, loads saved state on mount and stops on unmount;
// the component re-renders whenever the Session changes.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Session, type Options } from "@nx-learning/canvas-core";

export function useSession(options: () => Options): Session {
  const [session] = useState(() => new Session(options()));
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => { void session.load(); return () => session.stop(); }, [session]);
  return session;
}
