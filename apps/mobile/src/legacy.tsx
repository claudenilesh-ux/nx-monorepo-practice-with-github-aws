// V2.03D R3.11 (spec 03-r3-11-legacy-read-only.spec.md §5, UI-24 V01 iOS): a project still on its legacy rows, read
// only for every role. The rows are read with GETs and converted in memory by the shared loader (loadLegacyView, as the
// web); the board is a store-less session, so this screen has no CanvasStore, no autosave, no tutor session and no
// local storage (G8): nothing here can write anything anywhere. History lists the legacy versions with a Preview.
// ponytail: the sidebar shows as an overlay over the board, not the pager of the writable project screen (no chat to
// page to); switch to the pager if the legacy chat ever gets content.
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Modal, Pressable, StatusBar, StyleSheet, Text, View, useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AnyCanvasDocument, CanvasSession } from "@nx-learning/canvas-core";
import { BoardApi, CanvasApi, LEGACY_TEXT, LegacyApi, legacyHistory, loadLegacyView, readOnlySession, recheckLegacyView, type AccessResult, type LegacyApis, type LegacyView, type ReadOnlyHistoryApi } from "@nx-learning/canvas-sync";
import Board from "./board.tsx";
import History from "./history.tsx";
import Settings from "./settings.tsx";
import Sidebar from "./sidebar.tsx";
import type { Item } from "./projects.tsx";
import { DIAGRAM_ORIGIN } from "./platform.ts";
import { Glass, Icon, Tap } from "./ui.tsx";
import { C, themed, type Appearance } from "./theme.ts";

const TEXT = {
  loading: "Loading canvas…",
  loadError: "Unable to load the canvas. Check your connection and try again.",
  accessLost: "You do not have access to this project.",
  cx: "This diagram can't be shown here.",
};
type Shown = Extract<LegacyView, { kind: "content" | "empty" }>;
type Phase = { kind: "loading" } | { kind: "error"; text: string } | { kind: "view"; view: Shown; n: number };
type Account = { look: Appearance; onLook: (v: Appearance) => void; email?: string; onSignOut: () => void };
type Props = { project: Item; token: () => Promise<string | null>; access: (projectId: string, signal?: AbortSignal) => Promise<AccessResult>;
  account: Account; onCanvas: () => void; onProjects: () => void; onUnauthorized: () => void };

const NO_VERSIONS: ReadOnlyHistoryApi = { versions: async () => { throw new Error("versions"); }, version: async () => { throw new Error("versions"); } };

export default function LegacyProject({ project, token, access, account, onCanvas, onProjects, onUnauthorized }: Props) {
  const insets = useSafeAreaInsets(), system = useColorScheme(), dark = account.look === "dark" || (account.look === "system" && system === "dark");
  const apis = useMemo<LegacyApis>(() => ({ canvas: new CanvasApi(DIAGRAM_ORIGIN, token), legacy: new LegacyApi(DIAGRAM_ORIGIN, token), boards: new BoardApi(DIAGRAM_ORIGIN, token), access }), [token, access]);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [preview, setPreview] = useState<{ id: string; session: CanvasSession } | null>(null);
  const [screen, setScreen] = useState<"board" | "chat">("board"), [side, setSide] = useState(false), [history, setHistory] = useState(false), [settings, setSettings] = useState(false);
  // presentation only: frame the lesson picked in the sidebar (Codex P2); nothing is drawn or stored
  const [focus, setFocus] = useState<{ key: string; n: number }>();
  useEffect(() => setFocus(undefined), [preview?.id]);
  const cb = useRef({ onCanvas, onUnauthorized }); cb.current = { onCanvas, onUnauthorized };
  const loads = useRef(0), live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);

  // §5.2: one load counts; a reload drops any preview and closes History
  const load = async () => {
    const mine = ++loads.current;
    setPhase({ kind: "loading" }); setPreview(null); setHistory(false);
    const t0 = Date.now(); // dev log only: load + convert time on Hermes (E10)
    const view = await loadLegacyView(project.id, apis);
    if (mine !== loads.current || !live.current) return;
    if (__DEV__) console.log(`[legacy] ${view.kind}${view.kind === "content" ? ` ${view.document.elements.length} elements, ${view.versions.length} versions` : ""} on ${typeof (globalThis as { HermesInternal?: unknown }).HermesInternal === "object" ? "Hermes" : "another engine"} in ${Date.now() - t0} ms`);
    if (view.kind === "content" || view.kind === "empty") return setPhase({ kind: "view", view, n: mine });
    if (view.kind === "canvas") return cb.current.onCanvas(); // migrated meanwhile: the normal canvas route
    if (view.kind === "unauthorized") return cb.current.onUnauthorized();
    setPhase({ kind: "error", text: view.kind === "accessLost" ? TEXT.accessLost : view.kind === "refused" ? TEXT.cx : TEXT.loadError });
  };
  useEffect(() => { void load(); }, [project.id]);

  // §5.5: back in the app and on History open, the rows and access again; a newer recheck wins, a reload beats all
  const rechecks = useRef(0);
  const recheck = async () => {
    if (phase.kind !== "view") return;
    const mine = ++rechecks.current, generation = loads.current;
    const now = await recheckLegacyView(project.id, apis, phase.view.fingerprint);
    if (mine !== rechecks.current || generation !== loads.current || !live.current) return;
    if (now.kind === "reload") void load();
    else if (now.kind === "unauthorized") { ++loads.current; cb.current.onUnauthorized(); }
    else if (now.kind === "accessLost") { ++loads.current; setPreview(null); setHistory(false); setPhase({ kind: "error", text: TEXT.accessLost }); }
    else if (now.kind === "unavailable" && now.access) { ++loads.current; setPreview(null); setHistory(false); setPhase({ kind: "error", text: TEXT.loadError }); } // never answered from the last success
  };
  const latest = useRef(recheck); latest.current = recheck;
  useEffect(() => { const sub = AppState.addEventListener("change", (s) => { if (s === "active") void latest.current(); }); return () => sub.remove(); }, []);

  const content = phase.kind === "view" && phase.view.kind === "content" ? phase.view : null;
  // F5: a session only from a document recover() accepted; a refused one is the CX message, never an empty board
  const current = useMemo(() => (phase.kind === "view" ? readOnlySession(content?.document ?? EMPTY) : null), [phase]);
  useEffect(() => { if (phase.kind === "view" && !current) setPhase({ kind: "error", text: TEXT.cx }); }, [current, phase]);
  const shown = phase.kind === "view" ? phase.view : undefined;
  const versions = useMemo(() => (shown && !shown.versionsError ? legacyHistory(content?.versions ?? []) : NO_VERSIONS), [shown, content]);

  if (phase.kind !== "view" || !current) {
    const error = phase.kind === "error" ? phase.text : undefined;
    return (
      <View style={[s.app, s.center]}>
        {error ? <>
          <Text style={[s.message, { color: C.error }]} accessibilityRole="alert">{error}</Text>
          <View style={s.row}>
            <Tap label="All projects" style={s.btn} onPress={onProjects}><Text style={s.btnText}>All projects</Text></Tap>
            {error === TEXT.loadError && <Tap label="Retry load" style={[s.btn, s.primary]} onPress={() => void load()}><Text style={[s.btnText, { color: C.onAction }]}>Retry</Text></Tap>}
          </View>
        </> : <Text style={s.message} accessibilityRole="progressbar">{TEXT.loading}</Text>}
      </View>
    );
  }
  const { view } = phase;
  // §5.6 2/2a: a version is shown from its own store-less session; another version replaces it, nothing carried over
  const showVersion = async (id: string | null) => {
    setHistory(false);
    if (!id) return setPreview(null);
    try {
      const version = await versions.version(project.id, id);
      const session = readOnlySession(version.document);
      if (live.current) setPreview(session ? { id, session } : null);
    } catch { if (live.current) setPreview(null); }
  };
  const openHistory = () => { setSide(false); setHistory(true); void recheck(); };
  return (
    <View style={s.app}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      {screen === "board"
        ? <Board key={preview?.id ?? `current:${phase.n}`} session={preview?.session ?? current} readOnly fitAll focus={focus} active={!side && !history} top={insets.top} bottom={insets.bottom} onMenu={() => setSide(true)} />
        : <View style={[s.center, { flex: 1, paddingTop: insets.top }]}><Text style={s.message} accessibilityRole="text">{view.notice}</Text></View>}
      {!side && (
        <Glass style={[s.flip, { top: insets.top + 4 }]} radius={27}>
          <Tap label={screen === "board" ? "Show the chat" : "Show the board"} style={s.flipTap} onPress={() => setScreen(screen === "board" ? "chat" : "board")}>
            <Icon name={screen === "board" ? "chat" : "canvas"} size={24} />
          </Tap>
        </Glass>
      )}
      {screen === "board" && (preview
        ? <View style={[s.noteBox, { bottom: insets.bottom + 96 }]}>
            <Text style={s.noteText} accessibilityRole="text">{LEGACY_TEXT.preview}</Text>
            <View style={s.row}>
              <Tap label="History" style={s.btn} onPress={openHistory}><Text style={s.btnText}>History</Text></Tap>
              <Tap label="Back to current" style={[s.btn, s.primary]} onPress={() => setPreview(null)}><Text style={[s.btnText, { color: C.onAction }]}>Back to current</Text></Tap>
            </View>
          </View>
        : <View style={[s.noteBox, { bottom: insets.bottom + 96 }]}><Text style={s.noteText} accessibilityRole="text">{view.notice}</Text></View>)}
      {side && <>
        <Pressable style={[StyleSheet.absoluteFill, s.scrim]} accessibilityLabel="Close the sidebar" onPress={() => setSide(false)} />
        <View style={s.side}>
          <Sidebar session={preview?.session ?? current} project={project.name} onProjects={onProjects} screen={screen} top={insets.top} bottom={insets.bottom} readOnly
            onGo={(to) => { setScreen(to); setSide(false); }} onLesson={(key) => { setFocus((f) => ({ key, n: (f?.n ?? 0) + 1 })); setScreen("board"); setSide(false); }} onPlay={(key) => { setScreen("board"); setSide(false); void (preview?.session ?? current).replay([key]); }}
            onSettings={() => setSettings(true)} onHistory={openHistory} onClose={() => setSide(false)} />
        </View>
      </>}
      <Modal visible={history} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setHistory(false)}>
        <History key={phase.n} api={versions} projectId={project.id} writer={false} onClose={() => setHistory(false)} onUnauthorized={onUnauthorized}
          onAccessLost={() => { ++loads.current; setPreview(null); setHistory(false); setPhase({ kind: "error", text: TEXT.accessLost }); }}
          legacy={{ previewing: preview?.id ?? null, onPreview: (id) => void showVersion(id), onRetry: () => void load() }} />
      </Modal>
      <Modal visible={settings} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setSettings(false)}>
        <Settings look={account.look} onLook={account.onLook} email={account.email} onSignOut={account.onSignOut} onClose={() => setSettings(false)} />
      </Modal>
    </View>
  );
}

const EMPTY: AnyCanvasDocument = { format: 1, elements: [], frames: [], lessons: [] };

const s = themed(() => StyleSheet.create({
  app: { flex: 1, backgroundColor: C.base },
  center: { alignItems: "center", justifyContent: "center", padding: 32, gap: 16 },
  message: { textAlign: "center", color: C.muted, fontSize: 16 },
  row: { flexDirection: "row", gap: 10 },
  btn: { paddingHorizontal: 16, minHeight: 44, minWidth: 44, justifyContent: "center", borderRadius: 12, backgroundColor: C.hover },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
  flip: { position: "absolute", right: 14, width: 54, height: 54 },
  flipTap: { width: 54, height: 54, borderRadius: 27 },
  noteBox: { position: "absolute", left: 24, right: 24, alignItems: "center", gap: 10, backgroundColor: C.surface, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  noteText: { textAlign: "center", color: C.muted },
  scrim: { backgroundColor: "rgba(0,0,0,0.18)" },
  side: { position: "absolute", left: 0, top: 0, bottom: 0, width: 300, backgroundColor: C.base },
}));
