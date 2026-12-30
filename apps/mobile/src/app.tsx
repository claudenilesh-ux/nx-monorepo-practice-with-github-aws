// The tutor on a phone, laid out like the Claude app: the chat and the board are two pages side by side (swipe left
// on the chat for the board; swipe right from the board's left edge for the chat), and a sidebar under them that the
// pushed screen slides off of, with rounded corners (swipe right on the chat, or the ☰ button). Settings is an iOS sheet.
// On a wide screen the board and the chat sit side by side.
// Same Session as the web app (libs/core via @tutor/react's useSession), with the native store, fetch and speech.
// Archloom (V2.03B M2/M3): a Clerk sign-in and the member's projects come first; the session is a CanvasSession on the
// project's format-2 document from diagram-service, read only until autosave and drafts are ported (M4), and the chat
// talks to tutor-service through tutor-api with the Clerk token.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Animated, Appearance as DeviceLook, AppState, Image, Keyboard, LayoutAnimation, Modal, PanResponder, Platform, Pressable, StatusBar, StyleSheet, Text, View, useColorScheme, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Skia } from "@shopify/react-native-skia";
import { CanvasSession, PAGE_SHAPES, dropsResume, scenesOf, type PageShape } from "@nx-learning/canvas-core";
import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { BoardApi, BoardApiError, CanvasApi, CanvasStore, ProjectsApi, accessCheck, draftFor, draftKey, dropLegacy, route, writeDraft, type BoardState, type AccessResult, type DeviceCache, type Loaded, type LoadedCanvas, type Offer, type Role } from "@nx-learning/canvas-sync";
import { editStory, tutorClient } from "@nx-learning/tutor-api";
import { useSession } from "@nx-learning/canvas-react";
import { nativeExport } from "./export.ts";
import { FilmMaker } from "./film.tsx";
import Board from "./board.tsx";
import Characters from "./characters.tsx";
import Chat from "./chat.tsx";
import { API_ORIGIN, CLERK_KEY, DIAGRAM_ORIGIN, TUTOR_ORIGIN, canvasStoreKey, deviceCache, pauseSpeech, setTranscribeRoute, speak, streamingFetch } from "./platform.ts";
import SignIn from "./auth.tsx";
import { runChecks } from "./hermes-check.ts";
import Projects, { type Item, type Opening } from "./projects.tsx";
import { Ground, loadPrefs, resumes, usePrefs } from "./living.tsx";
import History from "./history.tsx";
import Settings from "./settings.tsx";
import Sidebar from "./sidebar.tsx";
import Splash from "./splash.tsx";
import Studio from "./studio.tsx";
import LegacyProject from "./legacy.tsx";
import { Breathe, Glass, Icon, Tap } from "./ui.tsx";
import { setHandFace } from "./skia-surface.ts";
import { applyTheme, C, themed, type Appearance, type Paper } from "./theme.ts";

const HAND = require("../assets/fonts/Excalifont-Latin.woff2");
const EDGE = 28; // the board's left strip a swipe back to the chat starts on (the rest of the board draws)

type Screen = "chat" | "board";
const asked = new WeakSet<Opening>(); // Home questions already sent

export default function App() {
  if (!CLERK_KEY.startsWith("pk_")) return <Text style={{ margin: 40, marginTop: 120 }}>Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in apps/mobile/.env.local (the web app's pk_test_ key), then restart Metro.</Text>;
  return <ClerkProvider publishableKey={CLERK_KEY} tokenCache={tokenCache}><SafeAreaProvider><Gate /><Launch /></SafeAreaProvider></ClerkProvider>;
}
// the splash plays once, when the app starts (not each time a project opens)
function Launch() { const [on, setOn] = useState(true); return on ? <Splash onDone={() => setOn(false)} /> : null; }

// the web's canvas texts (canvas-workspace CANVAS_TEXT), word for word
const TEXT = {
  loadError: "Unable to load the canvas. Check your connection and try again.",
  unsupported: "This canvas was saved by a newer version of Archloom. Update the app to open it.",
  conflict: "This canvas was changed elsewhere.",
  keepMineConfirm: "Replace the latest saved canvas with yours?",
  keepMineDetail: "Changes saved elsewhere since you opened this canvas will be replaced.",
  tooLarge: "This canvas is too large to save.",
  invalid: "This canvas cannot be saved",
  draftOffer: "You have unsaved changes to this canvas.",
  draftNewer: "The canvas has been saved elsewhere since then. Continuing replaces the latest saved canvas.",
  draftConflict: "The canvas has been saved elsewhere since then. Continuing lets you load the latest canvas or keep yours.",
  draftKept: "Unsaved changes from another canvas format are kept on this phone. They cannot be opened here yet.",
  draftDiscard: "Discard your unsaved changes? This cannot be undone.",
  frozen: "This project is being moved to the new canvas. It is view only for now.",
  maintenance: "This canvas is under maintenance. It is view only for now.",
  accessLost: "Your access to this project changed. Nothing more is saved.",
  storage: "This phone could not keep your unsaved changes. Keep the app open until they are saved.",
};

// signed out: the sign-in; signed in: the projects, then the opened project in the app's own pager
function Gate() {
  // appearance: the member's choice (kept on the device), "system" follows the phone; one for every screen
  const [look, setLook] = useState<Appearance>("system"), system = useColorScheme();
  useEffect(() => { void AsyncStorage.getItem("tutor.appearance").then((v) => v === "light" || v === "dark" ? setLook(v) : undefined); }, []);
  const choose = useCallback((v: Appearance) => { setLook(v); void AsyncStorage.setItem("tutor.appearance", v); }, []);
  const dark = look === "dark" || (look === "system" && system === "dark");
  applyTheme(dark);
  useEffect(() => DeviceLook.setColorScheme(look === "system" ? "auto" : look), [look]); // glass blur, keyboard and alerts follow the choice too, not only the phone
  // the bar of every screen without its own; the splash's comes later, so it wins while it plays
  return <><StatusBar barStyle={dark ? "light-content" : "dark-content"} /><Screens look={look} choose={choose} /></>;
}
function Screens({ look, choose }: { look: Appearance; choose: (v: Appearance) => void }) {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth();
  const { signOut } = useClerk();
  const { user } = useUser();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Item>(), [prefs, setPrefs] = useState(false), [opening, setOpening] = useState<Opening>();
  useEffect(() => { void loadPrefs(isSignedIn ? userId : null); }, [isSignedIn, userId]); // V3.01: Motion, Haptics, greeting, Continue (spec 04 §6)
  const email = user?.primaryEmailAddress?.emailAddress;
  const latest = useRef(getToken); latest.current = getToken; // Clerk may hand a new getToken on any render: the token reader stays one function
  const token = useCallback(() => latest.current(), []);
  const projects = useMemo(() => new ProjectsApi(API_ORIGIN, token, __DEV__), [token]);
  // sign-out clears this member's "last opened" record on the phone (spec 04 §1)
  const out = useCallback(() => { setOpen(undefined); setPrefs(false); void (userId ? resumes.clear(userId) : Promise.resolve()).finally(() => signOut()); }, [signOut, userId]);
  const openProject = useCallback((p: Item, how?: Opening) => { setOpening(how); setOpen(p); }, []);
  useEffect(() => { setOpen(undefined); }, [isSignedIn, userId]); // account switch: nothing of the last member stays open
  useEffect(() => { // A1: drafts and memory hydrate once; pending writes reach the disk when the app leaves the screen
    const cache = deviceCache((e) => console.warn("[device-cache] write failed", e));
    const sub = AppState.addEventListener("change", (s) => { if (s !== "active") void cache.then((c) => c.flush()); });
    return () => sub.remove();
  }, []);
  useEffect(() => { // A3/A4: the runtime checks on this engine, development builds only (Metro log + console)
    if (!__DEV__) return;
    void runChecks(isSignedIn ? () => streamCheck(token) : undefined).then((r) => { for (const c of r) console.log(`[hermes] ${c.ok ? "PASS" : "FAIL"} ${c.name}: ${c.detail}`); });
  }, [isSignedIn, token]);
  // stable across Gate's renders (Clerk refreshes, a sheet opening): a new function here reloaded the opened project
  const roleNow = useCallback(async () => { if (!open) return null; try { return (await projects.detail(open.id)).accessRole; } catch { return null; } }, [projects, open?.id]);
  // R3.11 §5.2.1: the legacy path's only access check, typed; never a cached role
  const access = useCallback((id: string, signal?: AbortSignal) => accessCheck(projects, id, signal), [projects]);
  if (!isLoaded) return <View style={{ flex: 1, backgroundColor: C.base }} />;
  if (!isSignedIn) return <SignIn />;
  if (!open) return <>
    <Projects api={projects} top={insets.top} bottom={insets.bottom} userId={userId!} firstName={user?.firstName} onOpen={openProject} onSettings={() => setPrefs(true)} onUnauthorized={out} />
    <Modal visible={prefs} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setPrefs(false)}>
      <Settings look={look} onLook={choose} email={email} onSignOut={out} onClose={() => setPrefs(false)} />
    </Modal>
  </>;
  return <Project key={`${userId}:${open.id}`} project={open} opening={opening} userId={userId!} token={token} roleNow={roleNow} access={access} onProjects={() => setOpen(undefined)} onUnauthorized={out}
    account={{ look, onLook: choose, email, onSignOut: out }} />;
}

// A4: an authenticated response read as a stream (expo/fetch body reader), then a second request cancelled mid-flight
async function streamCheck(token: () => Promise<string | null>): Promise<string | true> {
  const t = await token();
  if (!t) return "no session token";
  const res = await streamingFetch(`${API_ORIGIN}/api/projects`, { headers: { Authorization: `Bearer ${t}` } });
  if (res.status !== 200 || !res.body) return `status ${res.status}`;
  const reader = res.body.getReader();
  let bytes = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) bytes += r.value?.length ?? 0;
  if (!bytes) return "empty stream";
  const c = new AbortController();
  const p = streamingFetch(`${API_ORIGIN}/api/projects`, { headers: { Authorization: `Bearer ${t}` }, signal: c.signal });
  c.abort();
  try { await p; return "cancelled request completed"; } catch { return c.signal.aborted ? true : "rejected without abort"; } // Expo fetch rejects with a plain Error, not AbortError: callers test signal.aborted
}

// the keyboard's height (0: closed); the chat lays out round it itself (no KeyboardAvoidingView), with the
// keyboard's own animation curve on iOS
function useKeyboard() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios", ease = (d?: number) => ios && LayoutAnimation.configureNext({ duration: d || 250, update: { type: "keyboard" } });
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => { ease(e.duration); setH(e.endCoordinates.height); });
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (e) => { ease(e.duration); setH(0); });
    return () => { show.remove(); hide.remove(); };
  }, []);
  return h;
}

// One opened project, as the web's CanvasLoader (canvas-workspace.tsx): the canvas, then (not legacy) the member's chat load first (a
// failed load is an error with Retry, never an empty writable canvas); an unsaved draft of this member and project is
// offered before anything is shown; then one CanvasStore autosaves the canvas (PUT /canvas) and the chat (PUT /board/chat).
// what Settings shows of the member, from the Gate: appearance, email, sign out
type Account = { look: Appearance; onLook: (v: Appearance) => void; email?: string; onSignOut: () => void };
type ProjectProps = { project: Item; opening?: Opening; userId: string; token: () => Promise<string | null>; roleNow: () => Promise<Role | null>; access: (projectId: string, signal?: AbortSignal) => Promise<AccessResult>; onProjects: () => void; onUnauthorized: () => void; account: Account };
type Ready = { canvas: LoadedCanvas; chat: Loaded; writable: boolean; state: LoadedCanvas["authority"]["state"]; resume?: Offer; kept: boolean; n: number };
function Project({ project, opening, userId, token, roleNow, access: accessNow, onProjects, onUnauthorized, account }: ProjectProps) {
  const canvasApi = useMemo(() => new CanvasApi(DIAGRAM_ORIGIN, token), [token]);
  const boards = useMemo(() => new BoardApi(DIAGRAM_ORIGIN, token), [token]);
  const [local, setLocal] = useState<DeviceCache>(), [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => { void deviceCache(() => setStorageFailed(true)).then(setLocal); }, []);
  const [phase, setPhase] = useState<{ kind: "loading" } | { kind: "error"; text: string } | { kind: "legacy"; n: number } | ({ kind: "ready" } & Ready)>({ kind: "loading" });
  const [lost, setLost] = useState(false);
  const loads = useRef(0), n = useRef(0), cb = useRef({ onUnauthorized }); cb.current = { onUnauthorized };
  const session = useRef<CanvasSession | null>(null);

  const load = useCallback(async () => {
    if (!local) return;
    const mine = ++loads.current;
    setPhase({ kind: "loading" });
    try {
      const canvas = await canvasApi.load(project.id);
      if (mine !== loads.current) return;
      setLost(false);
      // R3.11 (M1, M5, §5.1): a legacy project opens the read-only legacy screen, decided by the authority alone (before any
      // role, so the cached-role fallback below never applies to it, and before chat, so a chat outage cannot block it):
      // no CanvasStore, no tutor, no chat read or writer
      if (route(true, canvas, "VIEWER").kind === "legacy") return setPhase({ kind: "legacy", n: ++n.current });
      const [chat, now] = await Promise.all([boards.load(project.id, "chat"), roleNow()]); // together: one wait less on open
      const role = now ?? project.accessRole; // G5: the role as the server says now
      if (mine !== loads.current) return;
      const r = route(true, canvas, role);
      const ready = (resume?: Offer, kept = false) => setPhase({ kind: "ready", canvas, chat, writable: r.kind === "canvas" && r.writable, state: r.kind === "canvas" ? r.state : canvas.authority.state, resume, kept, n: ++n.current });
      if (r.kind !== "canvas" || !r.writable) return ready();
      const { offer, kept } = draftFor(canvas, userId, project.id, local);
      if (!offer) return ready(undefined, kept);
      const discard = () => { if (offer.key !== offer.legacy) writeDraft(offer.key, null, local); if (offer.legacy) dropLegacy(offer.legacy, offer, local); ready(undefined, kept); };
      const ask = () => Alert.alert(TEXT.draftOffer, offer.base !== canvas.revision ? (offer.upgraded ? TEXT.draftConflict : TEXT.draftNewer) : undefined, [
        { text: "Discard", style: "destructive", onPress: () => Alert.alert(TEXT.draftDiscard, undefined, [{ text: "Keep them", style: "cancel", onPress: ask }, { text: "Discard", style: "destructive", onPress: discard }]) },
        { text: "Continue with my changes", style: "default", onPress: () => ready(offer, kept) },
      ], { cancelable: false });
      ask();
    } catch (e) {
      if (mine !== loads.current) return;
      const code = e instanceof BoardApiError ? e.code : "UNAVAILABLE";
      if (__DEV__) console.warn("[canvas] load failed", code, e instanceof Error ? e.message : String(e));
      if (code === "UNAUTHORIZED") return cb.current.onUnauthorized();
      // gone or no longer accessible: its Continue record goes too (spec 04 §2.2)
      if (dropsResume(code === "FORBIDDEN" ? 403 : code === "PROJECT_NOT_FOUND" ? 404 : 0)) void resumes.read(userId).then((r) => { if (r?.projectId === project.id) void resumes.clear(userId); });
      setPhase({ kind: "error", text: code === "FORBIDDEN" || code === "PROJECT_NOT_FOUND" ? "You do not have access to this project." : code === "UNSUPPORTED_FORMAT" ? TEXT.unsupported : TEXT.loadError });
    }
  }, [local, canvasApi, boards, project.id, project.accessRole, userId, roleNow]);
  useEffect(() => { void load(); }, [load]);

  // made in an effect, not during render: a discarded render must never leave a second saver behind
  const [store, setStore] = useState<{ store: CanvasStore; n: number }>(), [state, setState] = useState<BoardState>({ status: "idle", unsafe: false });
  useEffect(() => {
    if (phase.kind !== "ready" || !local) { setStore(undefined); return; }
    const { resume } = phase;
    const stale = !!resume?.upgraded && resume.base !== phase.canvas.revision; // §9.5: saved against its own base, so a conflict decides
    const made = new CanvasStore({
      canvasApi, boards, projectId: project.id, storeKey: canvasStoreKey(userId, project.id), draft: draftKey(userId, project.id, phase.canvas.schemaVersion),
      upgradedFrom: resume?.legacy && resume.from !== undefined ? { key: resume.legacy, from: resume.from, fromBase: resume.fromBase } : undefined,
      canvas: stale && resume ? { ...phase.canvas, revision: resume.base } : phase.canvas, chat: phase.chat,
      writable: phase.writable, resume: resume?.text, local,
      busy: () => !!session.current?.busy,
      onChange: setState,
      onUnauthorized: () => cb.current.onUnauthorized(),
      onAccessLost: () => { setLost(true); session.current?.stop(); },
      onReadOnly: () => { session.current?.stop(); void load(); }, // G2: the database closed the canvas: stop, keep the draft, reopen it
    });
    setStore({ store: made, n: phase.n }); setState(made.state);
    return () => made.dispose();
  }, [phase]);

  // freshness: back in the app with nothing unsaved, a newer canvas (another member, the web) is loaded
  useEffect(() => {
    if (!store) return;
    const sub = AppState.addEventListener("change", async (s) => {
      const st = store.store, ses = session.current;
      if (s !== "active" || phase.kind !== "ready") return;
      // G5 (as the web's focus check): the role as the server says now; a member who lost write access stops writing
      const role = await roleNow(), writer = role === "OWNER" || role === "EDITOR";
      if (role && phase.writable && !writer) { setLost(true); ses?.stop(); ses?.cancelStaged(); return; }
      if (st.state.unsafe || ses?.busy || ses?.editLocked) return;
      if (role && !phase.writable && !lost && writer) { const r = route(true, phase.canvas, role); if (r.kind === "canvas" && r.writable) { void load(); return; } } // promoted to Editor: reopen writable
      try {
        const latest = await canvasApi.load(project.id);
        if ((latest.revision > st.canvas.revision || latest.authority.state !== phase.canvas.authority.state || latest.schemaVersion !== phase.canvas.schemaVersion) && !st.state.unsafe && !session.current?.busy && !session.current?.editLocked) void load();
      } catch { /* the next return tries again */ }
    });
    return () => sub.remove();
  }, [store, phase, canvasApi, project.id, load, roleNow, lost]);

  // C3 §4.7 V-b: AI edits re-check access at the server (current role Owner/Editor, canvas writable), fail closed
  const access = useCallback(async () => {
    if (lost) return false;
    try {
      const now = await roleNow();
      if (now !== "OWNER" && now !== "EDITOR") return false;
      const r = route(true, await canvasApi.load(project.id), now);
      return r.kind === "canvas" && r.writable;
    } catch { return false; }
  }, [lost, roleNow, canvasApi, project.id]);

  if (phase.kind === "legacy") return <LegacyProject key={phase.n} project={project} token={token} access={accessNow} account={account} onCanvas={() => void load()} onProjects={onProjects} onUnauthorized={onUnauthorized} />;
  if (phase.kind !== "ready" || store?.n !== phase.n) {
    const error = phase.kind === "error" ? phase.text : undefined;
    return (
      <View style={[s.app, s.center]}>
        {error ? <>
          <Text style={[s.message, { color: C.error }]} accessibilityRole="alert">{error}</Text>
          <View style={s.row}>
            <Tap label="Home" style={s.btn} onPress={onProjects}><Text style={s.btnText}>Home</Text></Tap>
            <Tap label="Retry load" style={[s.btn, s.primary]} onPress={() => void load()}><Text style={[s.btnText, { color: C.onAction }]}>Retry</Text></Tap>
          </View>
        </> : <View style={StyleSheet.absoluteFill} accessible accessibilityRole="progressbar" accessibilityLabel="Opening project"><Ground /><Breathe><View style={s.bones}>
          {/* the chat's shape while it loads: a question, then an answer */}
          <View style={[s.bone, { width: "48%", height: 44, borderRadius: 22, alignSelf: "flex-end", marginBottom: 14 }]} />
          {(["62%", "96%", "88%", "92%", "54%"] as const).map((w, i) => <View key={i} style={[s.bone, { width: w, height: i ? 14 : 22 }]} />)}
        </View></Breathe></View>}
      </View>
    );
  }
  const writable = phase.writable && !lost;
  const st = store.store;
  const notice: Notice | undefined = state.status === "conflict" ? { text: TEXT.conflict, actions: [
      { label: "Load latest", run: () => void load() },
      { label: "Keep mine", run: () => Alert.alert(TEXT.keepMineConfirm, TEXT.keepMineDetail, [{ text: "Cancel", style: "cancel" }, { text: "Replace", style: "destructive", onPress: () => { st.canvas.keepMine(); st.chat.keepMine(); } }]) },
    ] }
    : state.status === "rejected" ? { text: state.reason === "TOO_LARGE" ? TEXT.tooLarge : `${TEXT.invalid}${state.reason ? ` (${state.reason})` : ""}.`, error: true }
    : lost ? { text: TEXT.accessLost, error: true }
    : storageFailed && state.unsafe ? { text: TEXT.storage, error: true }
    : phase.state === "FROZEN" ? { text: TEXT.frozen } : phase.state === "MAINTENANCE" ? { text: TEXT.maintenance }
    : phase.kept ? { text: TEXT.draftKept } : undefined;
  return <Main key={phase.n} project={project} opening={opening} userId={userId} token={token} store={st} writable={writable} saving={state} notice={notice} access={access}
    onSession={(x) => { session.current = x; }} account={account} canvasApi={canvasApi} onReload={() => void load()} onProjects={onProjects} onUnauthorized={onUnauthorized} onAccessLost={() => { setLost(true); session.current?.stop(); }} />;
}
type Notice = { text: string; error?: boolean; actions?: { label: string; run: () => void }[] };

type MainProps = { project: Item; opening?: Opening; userId: string; token: () => Promise<string | null>; store: CanvasStore; writable: boolean; saving: BoardState; notice?: Notice; access: () => Promise<boolean>;
  account: Account; canvasApi: CanvasApi; onReload: () => void; onSession: (session: CanvasSession) => void; onProjects: () => void; onUnauthorized: () => void; onAccessLost: () => void };
function Main({ project, opening, userId, token, store, writable, saving, notice, access, account, canvasApi, onReload, onSession, onProjects, onUnauthorized, onAccessLost }: MainProps) {
  const insets = useSafeAreaInsets(), kb = useKeyboard();
  const [paper, setPaper] = useState<Paper>("dots"); // the board's background, kept on the device
  useEffect(() => { void AsyncStorage.getItem("tutor.paper").then((v) => v === "grid" || v === "lines" || v === "plain" ? setPaper(v) : undefined); }, []);
  const choosePaper = (v: Paper) => { setPaper(v); void AsyncStorage.setItem("tutor.paper", v); };
  const system = useColorScheme(), dark = account.look === "dark" || (account.look === "system" && system === "dark"); // applied by the Gate
  // a question from Home is asked once: a reload of this project (a new Main) does not ask it again
  const fromHome = !!(opening?.ask || opening?.pic || opening?.doc || opening?.clip);
  const [ask] = useState(() => { if (!fromHome || asked.has(opening!)) return undefined; asked.add(opening!); return opening; });
  const [screen, setScreen] = useState<Screen>(fromHome || (writable && !opening?.story) ? "chat" : "board"); // a project opens on its chat; Continue (a story) and a member who cannot ask, on the canvas
  const [side, setSide] = useState(false), [settings, setSettings] = useState(false), [history, setHistory] = useState(false), [studio, setStudio] = useState(false), [characters, setCharacters] = useState(false), [paging, setPaging] = useState(false);
  const [holding, setHolding] = useState(false); // a finger on the mic: no page swipe
  const [focus, setFocus] = useState<{ key: string; n: number } | undefined>(opening?.story ? { key: opening.story, n: 1 } : undefined); // Continue: the stored story
  const { width } = useWindowDimensions(), wide = width >= 900, sideW = Math.min(width - 72, 330);
  // the voice always reads a lesson as it plays (pause and stop are on the board)
  // the web's session: the CanvasStore autosaves the canvas and the chat; the tutor through tutor-api with the Clerk token
  const cbs = useRef({ onUnauthorized, onAccessLost }); cbs.current = { onUnauthorized, onAccessLost };
  const tutor = useMemo(() => ({ baseUrl: TUTOR_ORIGIN, projectId: project.id, getToken: token, fetch: streamingFetch,
    onError: (status: number) => { if (status === 401) cbs.current.onUnauthorized(); else if (status === 403 || status === 404) cbs.current.onAccessLost(); } }), [project.id, token]);
  const send = useMemo(() => tutorClient(tutor), [tutor]);
  const session = useSession(() => ({
    endpoint: "/api/lesson", answer: "/api/answer", speak, pauseSpeech, storeKey: canvasStoreKey(userId, project.id), store,
    exporter: (lesson, ask, progress, signal) => nativeExport(lesson, ask, progress, signal), // PNG, JPG, PDF and MP4, to the share sheet
    fetch: send,
  }), CanvasSession as never) as CanvasSession;
  // C3.5: the Studio's planner (POST /api/edit with exactly base, scope, summary and instruction)
  const planEdit = useCallback((request: Parameters<typeof editStory>[1], signal: AbortSignal) => editStory(tutor, request, signal), [tutor]);
  useEffect(() => { onSession(session); }, [session]);
  // V3.01 LI-5: the "last opened" record, overwritten on open and when a story arrives (spec 04 §1). The board opens on
  // the last story's last scene, so that is the scene recorded.
  // ponytail: a scene the person steps to on the board is not recorded; needs a public focused-scene getter on CanvasSession
  const { resume: keepResume } = usePrefs(), lastStory = session.lessons.at(-1);
  useEffect(() => {
    if (!keepResume) return;
    const n = lastStory ? scenesOf(session.doc, lastStory.key).length : 0;
    void resumes.write(userId, { projectId: project.id, title: lastStory?.title ?? project.name, story: lastStory?.key, scene: n, scenes: n, at: new Date().toISOString() });
  }, [keepResume, lastStory?.key, lastStory?.title, project.id, project.name, userId]);
  // G5: not writable (Viewer, closed authority, lost access): nothing more is drawn, and a staged AI edit is dropped
  useEffect(() => { if (!writable) { session.stop(); session.cancelStaged(); } }, [writable, session]);
  // C3.4: AI edits plan and apply only on a settled document of this sync (§4.6)
  const canWrite = useRef(writable); canWrite.current = writable;
  useEffect(() => {
    session.attachEdits({ sync: store.canvas, identity: () => ({ projectId: project.id, user: userId }), writable: () => canWrite.current, draftPending: () => false, access });
    return () => { session.cancelStaged(); session.attachEdits(undefined); };
  }, [session, store, project.id, userId, access]);
  useEffect(() => { setTranscribeRoute(project.id, token); return () => setTranscribeRoute(null, token); }, [project.id, token]);
  // Rehearse (no AI call): EXPO_PUBLIC_REHEARSE=on makes it the default after every reload; the Settings switch is kept
  useEffect(() => { void AsyncStorage.getItem("tutor.rehearse").then((v) => session.setRehearse(v ? v === "on" : process.env.EXPO_PUBLIC_REHEARSE === "on")); }, [session]);
  useEffect(() => { void AsyncStorage.getItem("tutor.shape").then((v) => PAGE_SHAPES.includes(v as PageShape) && session.setShape(v as PageShape)); }, [session]); // the page shape (Settings)
  useEffect(() => { // Excalifont for the hand-drawn text; until it loads (or if this Skia cannot read woff2) a system hand face stands in
    Skia.Data.fromURI(Image.resolveAssetSource(HAND)!.uri).then((d) => setHandFace(Skia.Typeface.MakeFreeTypeFaceFromData(d))).catch(() => undefined);
  }, []);

  // one native horizontal scroll view holds the sidebar, the chat and the board side by side, snapping to each. Native
  // so it plays well with the chat's own vertical scrolling (iOS locks a drag to one direction; a JS pan here lost every
  // drag that moved a little up or down to the chat's scroll view). x drives the looks: the sidebar stays put under
  // the sliding screen and fades, the screen dims while the sidebar shows. The board draws with one finger, so on the
  // board the pager is locked and a strip on its left edge drags back to the chat
  const pager = useRef<ScrollViewInstance>(null), x = useRef(new Animated.Value(sideW)).current;
  const at = { side: 0, chat: sideW, board: sideW + width } as const;
  const settle = (to: number) => { if (__DEV__) console.log(`[pager] settled at ${Math.round(to)}`); const t = to < sideW / 2 ? "side" : to < sideW + width / 2 ? "chat" : "board"; setSide(t === "side"); if (t !== "side") setScreen(t); setPaging(false); };
  const move = (t: "side" | Screen, animated = true) => { if (__DEV__) console.log(`[pager] to ${t} (x ${at[t]}, ref ${!!pager.current})`); Keyboard.dismiss(); pager.current?.scrollTo({ x: at[t], animated }); if (!animated) settle(at[t]); else { setSide(t === "side"); if (t !== "side") setScreen(t); } };
  const go = (t: Screen) => move(t), showSide = (on: boolean) => move(on ? "side" : screen);
  // the chat answers first and the lesson waits; when a waiting lesson is drawn (Draw, Play, "draw it"), show the board.
  // Only that change counts: loading the saved board or a hot reload never jumps
  const waiting = session.lessons.filter((l) => session.held(l.key)).map((l) => l.key), heldBefore = useRef<string[]>([]);
  useEffect(() => {
    if (!wide && heldBefore.current.some((k) => session.lessons.some((l) => l.key === k) && !session.held(k))) go("board");
    heldBefore.current = waiting;
  }, [waiting.join(), wide]);
  const live = useRef({ sideW, width }); live.current = { sideW, width };
  const edge = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => setPaging(true),
    onPanResponderMove: (_, g) => pager.current?.scrollTo({ x: live.current.sideW + live.current.width - Math.max(0, g.dx), animated: false }),
    onPanResponderRelease: (_, g) => { const back = g.vx > 0.4 || g.dx > live.current.width / 2; pager.current?.scrollTo({ x: live.current.sideW + (back ? 0 : live.current.width), animated: true }); setScreen(back ? "chat" : "board"); setPaging(false); },
  }), []);

  // the web's CANVAS_TEXT.chatReadOnly / editLocked: why the member cannot ask now
  const chatOff = !writable ? "View only: you can watch and play stories." : session.editLocked ? "An AI edit preview is open: apply or cancel it first." : undefined;
  const chat = <Chat session={session} disabled={chatOff} ask={ask?.ask} incoming={ask} top={wide ? 0 : insets.top} bottom={wide ? 0 : kb || insets.bottom} onMenu={() => showSide(true)} onBoard={() => go("board")} onHold={setHolding} />;
  const fade = x.interpolate({ inputRange: [0, sideW], outputRange: [1, 0], extrapolate: "clamp" });
  return (
    <View style={s.app} onStartShouldSetResponderCapture={(e) => { if (__DEV__) console.log(`[touch] at ${Math.round(e.nativeEvent.pageX)},${Math.round(e.nativeEvent.pageY)} screen=${screen} side=${side} w=${width}`); return false; }}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <Animated.ScrollView ref={pager} horizontal showsHorizontalScrollIndicator={false} bounces={false} directionalLockEnabled
        scrollEnabled={!holding && (side || screen === "chat")} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        snapToOffsets={wide ? [0, sideW] : [0, sideW, sideW + width]} decelerationRate="fast" disableIntervalMomentum
        contentOffset={{ x: sideW, y: 0 }} scrollEventThrottle={16}
        onLayout={() => pager.current?.scrollTo({ x: at[side ? "side" : screen], animated: false })}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        onScrollBeginDrag={() => setPaging(true)}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}>
        {/* the sidebar: moved along with the scroll so it stays at the screen's left edge, under the screen */}
        <Animated.View style={{ width: sideW, opacity: fade, transform: [{ translateX: x.interpolate({ inputRange: [0, sideW], outputRange: [0, sideW], extrapolate: "clamp" }) }] }}>
          <Sidebar session={session} project={project.name} onProjects={onProjects} screen={screen} top={insets.top} bottom={insets.bottom}
            onLesson={(key) => { session.draw(key); setFocus({ key, n: (focus?.n ?? 0) + 1 }); go("board"); }} onPlay={(key) => { go("board"); void session.replay([key]); }} onSettings={() => { showSide(false); setSettings(true); }} onHistory={() => { showSide(false); setHistory(true); }} onStudio={() => { showSide(false); setStudio(true); }}
            onCharacters={writable || session.characters.length ? () => { showSide(false); setCharacters(true); } : undefined} onClose={() => showSide(false)} />
        </Animated.View>
        {/* the screens: rounded like the phone's own corners, so they look the same in place and read as cards when moved */}
        {wide ? (
          <View style={[s.page, s.wide, { width, paddingTop: insets.top, paddingBottom: kb || insets.bottom }]}>
            <Ground />
            <View style={s.panel}><Board session={session} readOnly={!writable} paper={paper} onMenu={() => showSide(true)} focus={focus} /></View>
            <View style={{ width: 400 }}>{chat}</View>
            <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: fade }]} pointerEvents={side ? "auto" : "none"}><Pressable style={{ flex: 1 }} accessibilityLabel="Close the sidebar" onPress={() => showSide(false)} /></Animated.View>
          </View>
        ) : <>
          <View style={[s.page, { width }]}>
            <Ground />
            {chat}
            <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: fade }]} pointerEvents={side ? "auto" : "none"}><Pressable style={{ flex: 1 }} accessibilityLabel="Close the sidebar" onPress={() => showSide(false)} /></Animated.View>
          </View>
          <View style={[s.page, { width }]}>
            <Board session={session} readOnly={!writable} paper={paper} active={(screen === "board" || paging) && !studio && !characters} top={insets.top} bottom={kb || insets.bottom} onMenu={() => showSide(true)} focus={focus} />
            <View style={[s.edge, { top: insets.top + 64, bottom: insets.bottom + 90 }]} {...edge.panHandlers} />
          </View>
        </>}
      </Animated.ScrollView>
      {/* Chat | Canvas: one switch above the pager, not inside it (a button inside the paged scroll view lost its touches),
          in the same place on both screens. Its thumb follows the page as the finger moves it */}
      {!wide && !side && (
        <Glass small style={[s.switch, { top: insets.top + 6 }]} radius={25}>
          <Animated.View pointerEvents="none" style={[s.thumb, { transform: [{ translateX: x.interpolate({ inputRange: [sideW, sideW + width], outputRange: [0, SEG], extrapolate: "clamp" }) }] }]} />
          {(["chat", "board"] as const).map((t) => (
            <Tap key={t} label={t === "chat" ? "Chat" : "Canvas"} selected={screen === t} style={s.seg} onPress={() => { if (screen !== t) go(t); }}>
              <Icon name={t === "chat" ? "chat" : "canvas"} size={22} color={screen === t ? C.onInverse : C.text} />
            </Tap>
          ))}
        </Glass>
      )}
      <FilmMaker />
      <Modal visible={settings} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setSettings(false)}>
        <Settings session={session} look={account.look} onLook={account.onLook} paper={paper} onPaper={choosePaper} email={account.email} onSignOut={account.onSignOut} onClose={() => setSettings(false)} />
      </Modal>
      <Modal visible={history} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setHistory(false)}>
        <History api={canvasApi} projectId={project.id} writer={writable} onClose={() => setHistory(false)} onUnauthorized={onUnauthorized} onAccessLost={onAccessLost}
          edit={{ api: canvasApi, sync: store.canvas, state: saving, onRestored: () => { setHistory(false); onReload(); } }} />
      </Modal>
      <Modal visible={studio} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setStudio(false)}>
        <Studio session={session} writable={writable} saving={saving} notice={notice} planEdit={planEdit} onClose={() => setStudio(false)} />
      </Modal>
      <Modal visible={characters} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setCharacters(false)}>
        <Characters session={session} writable={writable} saving={saving} notice={notice} tutor={send} onClose={() => setCharacters(false)} />
      </Modal>
      {notice && (
        <View style={[s.noteBox, { bottom: insets.bottom + 96 }]} accessibilityRole={notice.error || notice.actions ? "alert" : undefined}>
          <Text style={[s.noteText, notice.error && { color: C.error }]}>{notice.text}</Text>
          {notice.actions && <View style={s.row}>{notice.actions.map((a) => <Tap key={a.label} label={a.label} style={s.btn} onPress={a.run}><Text style={s.btnText}>{a.label}</Text></Tap>)}</View>}
        </View>
      )}
    </View>
  );
}

const SEG = 56; // one half of the Chat | Canvas switch
const s = themed(() => StyleSheet.create({
  app: { flex: 1, backgroundColor: C.base },
  page: { height: "100%", backgroundColor: C.base, borderRadius: 48, overflow: "hidden", borderCurve: "continuous" },
  scrim: { backgroundColor: "rgba(0,0,0,0.08)" },
  edge: { position: "absolute", left: 0, width: EDGE },
  switch: { position: "absolute", alignSelf: "center", width: 2 * SEG + 6, height: 50, padding: 3, flexDirection: "row" },
  bones: { paddingTop: 150, paddingHorizontal: 16, gap: 14 },
  bone: { borderRadius: 7, backgroundColor: C.border },
  thumb: { position: "absolute", left: 3, top: 3, width: SEG, height: 44, borderRadius: 22, backgroundColor: C.inverse },
  seg: { width: SEG, height: 44, borderRadius: 22 },
  wide: { flex: 1, flexDirection: "row", gap: 10, paddingHorizontal: 10 },
  noteBox: { position: "absolute", left: 24, right: 24, alignItems: "center", gap: 10, backgroundColor: C.surface, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  noteText: { textAlign: "center", color: C.muted },
  center: { alignItems: "center", justifyContent: "center", padding: 32, gap: 16 },
  message: { textAlign: "center", color: C.muted, fontSize: 16 },
  row: { flexDirection: "row", gap: 10 },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: C.hover },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
  panel: { flex: 1, borderRadius: 26, borderWidth: 1, borderColor: C.border, overflow: "hidden", backgroundColor: C.surface },
}));
