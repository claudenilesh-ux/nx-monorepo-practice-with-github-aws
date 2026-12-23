"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { UserButton, useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import type { DetailedHTMLProps, HTMLAttributes } from "react";
import {
  readProjects,
  validateProjectName,
  type Project,
} from "@nx-learning/project-data";
import type { SidebarTab, SicSidebar } from "@nx-learning/shared-sections";
import type { LitElement } from "lit";
import { ProjectsApi, ProjectsApiError, type ApiProject, type AccessibleProject } from "./projects-api";
import { useProjectAccess } from './use-project-access';
import { diagramOrigin } from './diagram-origin';
import ShareDialog from './share-dialog';
import WorkspaceShell, { ACCOUNT_APPEARANCE, announcePanel, useOtherPanel } from '../ui-v2/workspace-shell';
import { pruneBoards } from '../ui-v2/tutor-workspace';
import { BoardApi, CanvasApi, LegacyApi, accessCheck, type LegacyApis } from '@nx-learning/canvas-sync';
import CanvasWorkspace from '../ui-v2/canvas-workspace';
import PersonalHome, { projectNameFor } from '../ui-v2/personal-home';
import { clearResume, loadPrefs, openedProject, readResume } from '../ui-v2/personal';
import { LOOK } from '../ui-v2/theme';
import type { BoardState } from '../ui-v2/board-sync';
import { ArchloomMark } from '../ui-v2/archloom-mark';
import '../ui-v2/canvas-shell.css';
import './access-state.css';
import './diagram-persistence.css';

/** How long "Saved automatically" stays after a save before it hides itself. */
const SAVED_SHOWN_MS = 2500;

type ElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
const Sidebar = "sic-sidebar" as React.ElementType<
  ElementProps & {
    isOpen?: boolean;
    activeTab?: SidebarTab;
    projects?: Project[];
    selectedId?: string | null;
    loading?: boolean;
    loadError?: boolean;
    sharedProjects?: AccessibleProject[];
    sharedLoading?: boolean;
    sharedLoadError?: boolean;
    "onshared-retry"?: () => void;
    "onproject-create"?: () => void;
    "onproject-select"?: (event: CustomEvent<{ id: string }>) => void;
    "onproject-edit"?: (event: CustomEvent<{ id: string }>) => void;
    "onproject-delete"?: (event: CustomEvent<{ id: string }>) => void;
    "onsidebar-close"?: () => void;
    "ontab-change"?: (event: CustomEvent<{ value: SidebarTab }>) => void;
  }
>;
const Dialog = "sic-project-dialog" as React.ElementType<
  ElementProps & {
    open?: boolean;
    mode?: "create" | "rename" | "delete";
    project?: Project | null;
    projects?: Project[];
    storageError?: string;
    validationError?: string;
    pending?: boolean;
    blocked?: boolean;
    "onproject-retry"?: () => void;
    "onproject-cancel"?: () => void;
    "onproject-submit"?: (
      event: CustomEvent<{ name: string; slug: string }>,
    ) => void;
  }
>;
const EmptyState = "uic-empty-state" as React.ElementType<
  ElementProps & { heading?: string; description?: string }
>;
const Icon = "uic-icon" as React.ElementType<
  ElementProps & { name?: string; size?: string }
>;
const Button = "uic-button" as React.ElementType<
  ElementProps & { slot?: string; variant?: string; disabled?: boolean }
>;
const Modal = "uic-modal" as React.ElementType<
  ElementProps & { heading?: string; open?: boolean; busy?: boolean; "onuic-close"?: () => void; "project-dialog"?: string }
>;
type Store = {
  identity: string;
  projects: ApiProject[];
  status: "loading" | "loaded" | "error";
};
type DialogState = {
  mode: "create" | "rename" | "delete";
  project: ApiProject | null;
};

/** Leaving a board with an unsaved change asks first; this is the navigation that waits for the answer. */
type Discard = { proceed: () => void };
const warningIcon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.01"/></svg>;
export default function Editor({
  projectId = null,
  ui,
  canvas,
  authoring = false,
}: {
  projectId?: string | null;
  /**
   * The route the workspace lives under: "v2" for / and /p/<id>, absent for /editor. V2.03D R4: both show the same
   * Canvas V2 workspace (React Flow is gone); /editor only renders while the rollout switch is off (R4.4).
   */
  ui?: "v2";
  /** V2.03C-U5 (`ARCHLOOM_CANVAS_DOCUMENT`): the one canvas on the project's CanvasDocument. */
  canvas?: boolean;
  /** C1 Q4 (`ARCHLOOM_AUTHORING_TOOLS`): the internal authoring tools on the V2 canvas; off: the creator Studio set. */
  authoring?: boolean;
}) {
  const home = ui ? "/" : "/editor";
  const projectPath = (id: string) => ui ? `/p/${encodeURIComponent(id)}` : `/editor/${encodeURIComponent(id)}`;
  const { isLoaded, isSignedIn, userId, sessionId, getToken } = useAuth();
  const router = useRouter();
  const { signOut } = useClerk();
  const { user } = useUser();
  // V3.01 LI-5: the Clear Glass workspace greets the person on a personal Home at / (spec 04 §2)
  const glass = !!ui && LOOK === 'clear-glass';
  const identity =
    isLoaded && isSignedIn && userId && sessionId
      ? `${userId}:${sessionId}`
      : "";
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const requests = useRef(new Set<AbortController>());
  const loadVersion = useRef(0);
  const submitting = useRef(false);
  const rejected = useRef("");
  const [ready, setReady] = useState(false);
  const [componentsFailed, setComponentsFailed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  // A project opens on its chat, filling the stage; Open canvas (or a story to watch) shows the canvas
  const [chatPage, setChatPage] = useState(false), chatFirst = chatPage && copilotOpen;
  const [storyPending, setStoryPending] = useState(false); // C1: header New story, opened in the AI Chat panel
  const [pendingAsk, setPendingAsk] = useState<{ projectId: string; text: string; file?: File; clip?: Blob } | null>(null); // LI-5: Home's Ask bar
  const [asking, setAsking] = useState(false);
  // V2: the open AI panel's body, where the tutor chat is placed
  const [tutorPanel, setTutorPanel] = useState<HTMLDivElement | null>(null);
  // C2b: where the Creator Studio puts its story selector (title), History (first action) and Export (before AI)
  const [studioTitle, setStudioTitle] = useState<HTMLSpanElement | null>(null);
  const [studioStart, setStudioStart] = useState<HTMLSpanElement | null>(null);
  const [studioEnd, setStudioEnd] = useState<HTMLSpanElement | null>(null);
  const [studioBar, setStudioBar] = useState<HTMLDivElement | null>(null);
  const copilotToggle = useRef<HTMLButtonElement>(null);
  const [activeTab, setActiveTab] = useState<SidebarTab>("mine");
  const [shared, setShared] = useState<{ identity: string; projects: AccessibleProject[]; status: 'loading' | 'loaded' | 'error' } | null>(null);
  const [sharedRetry, setSharedRetry] = useState(0);
  const [store, setStore] = useState<Store | null>(null);
  const selectedId = projectId;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [pending, setPending] = useState(false);
  const [shareKey, setShareKey] = useState('');
  const [message, setMessage] = useState("");
  const [rejectedIdentity, setRejectedIdentity] = useState("");
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [legacy, setLegacy] = useState<{
    identity: string;
    projects: Project[] | null;
    error: boolean;
  } | null>(null);
  const shareButton = useRef<HTMLElement>(null);
  const sidebar = useRef<SicSidebar>(null);
  const v2SidebarToggle = useRef<HTMLElement>(null);
  const projectDialog = useRef<HTMLElement>(null);
  const visible = store?.identity === identity && identity ? store : null;
  const projects = visible?.projects ?? [];

  useEffect(() => {
    if (isLoaded && !isSignedIn) router.replace("/sign-in");
  }, [isLoaded, isSignedIn, router]);
  useEffect(() => {
    import("@nx-learning/shared-sections").then(() => {
      // V2: with a project open every panel starts closed so the canvas has the room (UI-13, UI-20).
      setSidebarOpen(!projectId && !glass && window.innerWidth >= 768); // Clear Glass: Home lists the projects itself
      setReady(true);
    }).catch(() => setComponentsFailed(true));
  }, []);
  // UI-20: the Studio's storyboard or inspector opened, so this side's panel closes
  useOtherPanel(['projects', 'chat', 'history'], () => { setSidebarOpen(false); setCopilotOpen(false); });
  const onCanvas = useRef(''); // Home's Resume continues a story at its scene, so that one project opens on the canvas
  useEffect(() => {
    if (onCanvas.current !== projectId) onCanvas.current = '';
    const chat = !!projectId && !onCanvas.current;
    setChatPage(chat); setCopilotOpen(chat);
  }, [projectId]);
  useEffect(() => { if (!copilotOpen) setStoryPending(false); }, [copilotOpen]); // however the panel closes, a New story not yet opened is dropped
  useEffect(() => {
    if (!copilotOpen || chatFirst) return; // the chat is the page here, not a panel to dismiss
    // An open dialog (Create visual story, Share) closes itself on Escape: the panel stays. React's root is `document`
    // in the App Router, so a dialog cannot stop this listener; it has to look where the key came from. composedPath, not
    // closest: Share's <dialog> sits in uic-modal's (open) shadow root, above the slotted fields.
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.composedPath().some(node => node instanceof HTMLDialogElement && node.open)) { event.stopPropagation(); closeCopilot(); } };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [copilotOpen, chatFirst]);
  // The V2 mobile panel view hides the actions until it has closed, so V2 focuses them on the next frame.
  // W3: signing out removes the temporary boards kept in this browser
  useEffect(() => { if (isLoaded && !isSignedIn) pruneBoards(); }, [isLoaded, isSignedIn]);
  // LI-5/LI-9: this person's preferences; sign-out clears their "last opened" record (04 §1)
  const lastUser = useRef('');
  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn && userId) { lastUser.current = userId; void loadPrefs(userId); return; }
    if (lastUser.current) void clearResume(lastUser.current);
    lastUser.current = ''; void loadPrefs('');
  }, [isLoaded, isSignedIn, userId]);
  const closeCopilot = () => { setCopilotOpen(false); requestAnimationFrame(() => copilotToggle.current?.focus()); };
  const clearProtected = () => {
    setStore(null);
    setShared(null);
    setDialog(null);
    setPending(false);
    submitting.current = false;
  };
  const endRejectedSession = async (id: string, rejectedSessionId: string) => {
    setSignOutFailed(false);
    try {
      await signOut({ sessionId: rejectedSessionId, redirectUrl: "/sign-in" });
    } catch {
      if (currentIdentity.current === id) setSignOutFailed(true);
    }
  };
  const rejectSession = (id: string) => {
    if (rejected.current === id || currentIdentity.current !== id || !sessionId)
      return;
    rejected.current = id;
    requests.current.forEach((controller) => controller.abort());
    requests.current.clear();
    ++loadVersion.current;
    clearProtected();
    setLegacy(null);
    setRejectedIdentity(id);
    void endRejectedSession(id, sessionId);
  };
  const client = () =>
    new ProjectsApi(process.env.NEXT_PUBLIC_API_URL ?? "", () => getToken());
  const access = useProjectAccess(ready && rejectedIdentity !== identity ? identity : '', projectId,
    (id, signal) => client().detail(id, signal), () => rejectSession(identity));
  const selected = access.project;
  // LI-5: the open project becomes this person's "last opened" record (when allowed); a 403/404 drops it (04 §2.2)
  useEffect(() => { if (userId) openedProject(userId, selected ? { id: selected.id, name: selected.name } : null); }, [userId, selected?.id, selected?.name]);
  useEffect(() => {
    if (!userId || !projectId || access.status !== 'unavailable') return;
    void readResume(userId).then((r) => { if (r?.projectId === projectId) void clearResume(userId); });
  }, [userId, projectId, access.status]);
  const canvasOn = !!canvas && !!diagramOrigin();
  // V2.03 unit 05 (B8): the board is saved to the project where diagram persistence is on, on the same service.
  const boardOrigin = diagramOrigin();
  const [discard, setDiscard] = useState<Discard | null>(null);
  const [boardState, setBoardState] = useState<BoardState | null>(null);
  const [legacyView, setLegacyView] = useState(false); // R3.11: the read-only legacy view is shown
  // someone who cannot ask here (a Viewer, the read-only legacy view) starts on the canvas, not on a closed chat
  const viewOnly = legacyView || selected?.accessRole === 'VIEWER';
  useLayoutEffect(() => { if (viewOnly && chatFirst) setCopilotOpen(false); }, [viewOnly, chatFirst]);
  const boardUnsafe = useRef(false); boardUnsafe.current = !!boardState?.unsafe;
  // "Saved automatically" is a confirmation, not a state to keep on screen: it shows for a moment after each save, then hides.
  // "Saving…", "Not saved" and "View only" stay, since those still need the person's attention.
  // Reset while rendering (not in an effect), so the message is there in the same frame "Saving…" turns into "Saved".
  const [savedHidden, setSavedHidden] = useState(false);
  const [seenStatus, setSeenStatus] = useState(boardState?.status);
  if (seenStatus !== boardState?.status) { setSeenStatus(boardState?.status); setSavedHidden(false); }
  useEffect(() => {
    if (boardState?.status !== "saved") return;
    const hide = window.setTimeout(() => setSavedHidden(true), SAVED_SHOWN_MS);
    return () => window.clearTimeout(hide);
  }, [boardState?.status]);
  const boards = useMemo(() => boardOrigin && identity ? new BoardApi(boardOrigin, async () => {
    const token = await getToken({ skipCache: true });
    return currentIdentity.current === identity ? token : null;
  }) : null, [boardOrigin, identity]);
  const canvasApi = useMemo(() => canvasOn && boardOrigin && identity ? new CanvasApi(boardOrigin, async () => {
    const token = await getToken({ skipCache: true });
    return currentIdentity.current === identity ? token : null;
  }) : null, [canvasOn, boardOrigin, identity]);
  // V2.03D R3.11: the read-only legacy view's GETs (also with the canvas document off, EP-3: /canvas then proves nothing)
  const legacyApis = useMemo<LegacyApis | null>(() => {
    if (!boardOrigin || !identity || !boards) return null;
    const token = async () => { const t = await getToken({ skipCache: true }); return currentIdentity.current === identity ? t : null; };
    return { canvas: new CanvasApi(boardOrigin, token), legacy: new LegacyApi(boardOrigin, token), boards, access: (id, signal) => accessCheck(client(), id, signal) };
  }, [boardOrigin, identity, boards]);
  /** Runs an application navigation now, or after confirmation when it would lose an unsaved board change. */
  const leave = (proceed: () => void) => {
    if (boardUnsafe.current) setDiscard({ proceed });
    else proceed();
  };
  /** Like leave, for a navigation away from this workspace; `undo` exists for the traversal guard and has nothing to undo. */
  const depart = (navigate: (undo: () => void) => void) => leave(() => navigate(() => undefined));
  const departRef = useRef(depart); departRef.current = depart;
  /** UI-23: the rail's mark and house and the Projects panel's wordmark lead Home, through the same unsaved-board guard. */
  const goHome = () => { if (projectId) depart(() => router.push(home)); };
  /** The one traversal the user confirmed; the guard lets exactly that one through. */
  const confirmedTraversal = useRef<string | null>(null);
  // 13.07 R2/R3: browser Back/Forward between app entries is a same-document traversal that Next.js follows on popstate.
  // The Navigation API (a web standard, no router internals) cancels it before popstate, so no history entry is written
  // and the stack is untouched. No trap: only an unsafe workspace is guarded, every cancel opens the confirmation and
  // "Leave and discard" always completes that same traversal (Chrome 158 measured: the page may cancel repeatedly, so
  // this does not rely on the browser's activation rule). A traversal the browser marks non-cancelable always passes.
  // Cross-document traversals stay with beforeunload. Without the API (older browsers) Back/Forward is as before 13.07.
  useEffect(() => {
    if (typeof window === "undefined" || !window.navigation) return;
    const nav = window.navigation;
    const guard = (event: NavigateEvent) => {
      if (event.navigationType !== "traverse") return;
      const key = event.destination.key;
      if (confirmedTraversal.current === key) { confirmedTraversal.current = null; return; }
      if (!event.cancelable || !boardUnsafe.current || new URL(event.destination.url).pathname === window.location.pathname) return;
      event.preventDefault();
      departRef.current((undo) => {
        confirmedTraversal.current = key;
        nav.traverseTo(key).committed?.catch((error: unknown) => {
          if (confirmedTraversal.current === key) confirmedTraversal.current = null;
          // A newer navigation superseded it (AbortError) and owns the workspace now. Otherwise the entry is gone:
          // stay on a usable stored workspace rather than a given-up one, never on the discarded draft.
          if (!(error instanceof DOMException && error.name === "AbortError")) undo();
        });
      });
    };
    nav.addEventListener("navigate", guard);
    return () => nav.removeEventListener("navigate", guard);
  }, []);
  const confirmDiscard = () => {
    setDiscard(null);
    discard?.proceed();
  };
  const currentShareKey = selected ? `${identity}:${selected.id}:${selected.accessRole}` : '';
  useEffect(() => {
    setShareKey(previous => (access.status !== 'loaded' && access.status !== 'loading') || selected?.accessRole !== 'OWNER' || previous !== currentShareKey ? '' : previous);
  }, [access.status, currentShareKey]);
  const load = async (id: string, retain = false): Promise<boolean> => {
    const version = ++loadVersion.current;
    const controller = new AbortController();
    requests.current.add(controller);
    setStore((previous) => ({
      identity: id,
      projects: retain && previous?.identity === id ? previous.projects : [],
      status: "loading",
    }));
    try {
      const list = await client().list(controller.signal);
      if (
        currentIdentity.current !== id ||
        version !== loadVersion.current ||
        controller.signal.aborted
      )
        return false;
      setStore({ identity: id, projects: list, status: "loaded" });
      return true;
    } catch (error) {
      if (
        currentIdentity.current !== id ||
        version !== loadVersion.current ||
        controller.signal.aborted
      )
        return false;
      if (error instanceof ProjectsApiError && error.code === "UNAUTHORIZED")
        rejectSession(id);
      else {
        setStore((previous) => ({
          identity: id,
          projects:
            retain && previous?.identity === id ? previous.projects : [],
          status: "error",
        }));
        setMessage("Unable to load projects. Retry to reconnect.");
      }
      return false;
    } finally {
      requests.current.delete(controller);
    }
  };
  useEffect(() => {
    requests.current.forEach((controller) => controller.abort());
    requests.current.clear();
    ++loadVersion.current;
    clearProtected();
    setMessage("");
    setValidationError("");
    setLegacy(null);
    if (rejected.current !== identity) {
      rejected.current = "";
      setRejectedIdentity("");
      setSignOutFailed(false);
    }
    if (!ready || !identity || !userId) return;
    try {
      setLegacy({
        identity,
        projects: readProjects(window.localStorage, userId),
        error: false,
      });
    } catch {
      setLegacy({ identity, projects: null, error: true });
    }
    void load(identity);
    return () => {
      requests.current.forEach((controller) => controller.abort());
      requests.current.clear();
      ++loadVersion.current;
    };
    // Identity determines the lifetime of all requests and protected state.
  }, [ready, identity, userId]);
  useEffect(() => {
    if (!ready || !identity || (activeTab !== 'shared' && !(glass && !projectId)) || rejectedIdentity === identity) return;
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      setShared(previous => ({ identity, projects: previous?.identity === identity ? previous.projects : [], status: 'loading' }));
      try {
        const projects = await client().listShared(controller.signal);
        if (!controller.signal.aborted && currentIdentity.current === identity) setShared({ identity, projects, status: 'loaded' });
      } catch (error) {
        if (controller.signal.aborted || currentIdentity.current !== identity) return;
        if (error instanceof ProjectsApiError && error.code === 'UNAUTHORIZED') rejectSession(identity);
        else setShared({ identity, projects: [], status: 'error' });
      } finally { pending = false; }
    };
    const visibility = () => { if (document.visibilityState === 'visible') void refresh(); };
    void refresh();
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', visibility);
    return () => { controller.abort(); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', visibility); };
  }, [ready, identity, activeTab, rejectedIdentity, sharedRetry, glass, projectId]);
  const openDialog = (
    mode: DialogState["mode"],
    project: ApiProject | null = null,
  ) => {
    if (visible?.status !== "loaded" || submitting.current) return;
    setMessage("");
    setValidationError("");
    setDialog({ mode, project });
  };
  const restoreDeleteFocus = () => {
    const nativeDialog = projectDialog.current?.shadowRoot
      ?.querySelector("uic-modal")
      ?.shadowRoot?.querySelector("dialog");
    nativeDialog?.addEventListener(
      "close",
      () => {
        void (async () => {
          const current = sidebar.current;
          if (!current) return;
          await current.updateComplete;
          const row =
            current.shadowRoot?.querySelector<LitElement>("uic-list-item");
          if (row) await row.updateComplete;
          const target =
            row?.shadowRoot?.querySelector<HTMLButtonElement>("button.label") ??
            current.shadowRoot
              ?.querySelector("footer uic-button")
              ?.shadowRoot?.querySelector<HTMLButtonElement>("button");
          target?.focus();
        })();
      },
      { once: true },
    );
  };
  // LI-5: Home's Ask bar starts a project named after the question and asks it in that project's AI Chat.
  // with: a file or a voice clip from the Ask bar, handed to the new project's chat (it reads or hears it there)
  const askFromHome = async (question: string, with_: { file?: File; clip?: Blob } = {}) => {
    if (!visible || visible.status !== "loaded" || submitting.current) return;
    const title = question || with_.file?.name.replace(/\.[^.]+$/, "") || (with_.clip ? "Voice question" : "");
    const name = projectNameFor(title, (candidate) => !!validateProjectName(candidate, projects).error);
    if (!name) { openDialog("create"); return; }
    const id = identity, controller = new AbortController();
    requests.current.add(controller);
    submitting.current = true; setAsking(true); setMessage("");
    try {
      const result = await client().create(name, controller.signal);
      if (currentIdentity.current !== id || controller.signal.aborted) return;
      setStore((previous) => previous?.identity === id ? { ...previous, projects: [result, ...previous.projects] } : previous);
      setPendingAsk({ projectId: result.id, text: question, ...with_ });
      setCopilotOpen(true);
      router.push(projectPath(result.id));
    } catch (error) {
      if (currentIdentity.current !== id || controller.signal.aborted) return;
      if (error instanceof ProjectsApiError && error.code === "UNAUTHORIZED") rejectSession(id);
      else { setMessage("Unable to start a project for that question. Try again."); await load(id, true); }
    } finally {
      requests.current.delete(controller);
      if (currentIdentity.current === id) { submitting.current = false; setAsking(false); }
    }
  };
  const submit = async (event: CustomEvent<{ name: string; slug: string }>) => {
    if (
      !dialog ||
      !visible ||
      visible.status !== "loaded" ||
      submitting.current
    )
      return;
    if (dialog.mode !== "delete") {
      const result = validateProjectName(
        event.detail.name,
        projects,
        dialog.project?.id,
      );
      if (result.error || result.slug !== event.detail.slug) return;
    }
    const id = identity;
    const controller = new AbortController();
    requests.current.add(controller);
    submitting.current = true;
    setPending(true);
    setMessage("");
    setValidationError("");
    ++loadVersion.current;
    try {
      const api = client();
      const result =
        dialog.mode === "create"
          ? await api.create(event.detail.name, controller.signal)
          : dialog.mode === "rename" && dialog.project
            ? await api.rename(
                dialog.project.id,
                event.detail.name,
                controller.signal,
              )
            : dialog.project
              ? await api.delete(dialog.project.id, controller.signal)
              : null;
      if (currentIdentity.current !== id || controller.signal.aborted) return;
      if (dialog.mode === "delete" && dialog.project) {
        restoreDeleteFocus();
        setStore((previous) =>
          previous?.identity === id
            ? {
                ...previous,
                projects: previous.projects.filter(
                  (item) => item.id !== dialog.project?.id,
                ),
              }
            : previous,
        );
        if (selectedId === dialog.project.id) router.replace(home);
      } else if (result) {
        setStore((previous) =>
          previous?.identity === id
            ? {
                ...previous,
                projects:
                  dialog.mode === "create"
                    ? [result, ...previous.projects].sort(
                        (a, b) =>
                          b.createdAt.localeCompare(a.createdAt) ||
                          b.id.localeCompare(a.id),
                      )
                    : previous.projects.map((item) =>
                        item.id === result.id ? result : item,
                      ),
              }
            : previous,
        );
        if (dialog.mode === "create") {
          depart(() => {
            router.push(projectPath(result.id));
            setActiveTab("mine");
          });
        }
        if (dialog.mode === 'rename' && dialog.project?.id === selectedId) access.revalidate();
      }
      setDialog(null);
    } catch (error) {
      if (currentIdentity.current !== id || controller.signal.aborted) return;
      const code =
        error instanceof ProjectsApiError ? error.code : "UNAVAILABLE";
      if (code === "UNAUTHORIZED") rejectSession(id);
      else if (code === "PROJECT_NOT_FOUND") {
        setMessage("This project is no longer available. Refreshing projects.");
        await load(id, true);
        setDialog(null);
      } else if (code === "SLUG_CONFLICT")
        setValidationError("A project with this slug already exists.");
      else if (code === "VALIDATION_ERROR" || code === "PAYLOAD_TOO_LARGE")
        setValidationError("Project name is invalid or too large.");
      else {
        setMessage("The result is unknown. Refresh projects before retrying.");
        await load(id, true);
      }
    } finally {
      requests.current.delete(controller);
      if (currentIdentity.current === id && !controller.signal.aborted) {
        submitting.current = false;
        setPending(false);
      }
    }
  };
  const exportLegacy = () => {
    if (!legacy?.projects || legacy.identity !== identity) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(legacy.projects, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "archloom-local-projects.json";
    link.click();
    URL.revokeObjectURL(url);
  };
  const closeSidebar = () => {
    setSidebarOpen(false);
    v2SidebarToggle.current?.shadowRoot?.querySelector("button")?.focus();
  };
  if (componentsFailed) return <main><p role="alert">Unable to load the editor. Reload the page to try again.</p><button type="button" onClick={() => window.location.reload()}>Reload</button></main>;
  if (!ready || !isLoaded || !isSignedIn || !identity) return <main className="editor-loading"><ArchloomMark size={48} /><p role="status">Loading editor…</p></main>;
  if (rejectedIdentity === identity)
    return (
      <main>
        <p role="alert">
          {signOutFailed
            ? "Unable to sign out. Please try again."
            : "Session expired. Signing out…"}
        </p>
        {signOutFailed && (
          <Button
            onClick={() => {
              if (sessionId) void endRejectedSession(identity, sessionId);
            }}
          >
            Retry sign out
          </Button>
        )}
      </main>
    );
  // The Diagram Service can learn of a removed access before the next project check does.
  if (projectId && (access.status === 'unavailable' || access.status === 'error')) {
    const denied = access.status === 'unavailable';
    return <main className="access-state"><section className="access-card" aria-labelledby="access-title">
      <span className="access-icon" aria-hidden="true">{denied ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg> : warningIcon}</span>
      <h1 id="access-title">{denied ? "You don't have access to this workspace." : 'Unable to verify project access.'}</h1>
      <p>{denied ? 'Head back to your editor home to open a project you can access.' : 'Check your connection and try again.'}</p>
      <Button onClick={denied ? () => router.replace(home) : access.revalidate}>{denied ? 'Back to Editor' : 'Retry'}</Button>
    </section></main>;
  }
  const navLabel = (text: string) => <span className="nav-label">{text}</span>;
  const tutorOn = !!projectId && !!selected;
  const panelOpen = copilotOpen && tutorOn;
  const newStory = { pending: storyPending, done: () => setStoryPending(false) }; // not a hook: this follows early returns
  // UI-20: one panel at a time at every width (projects, AI Chat, and the Studio's storyboard, inspector and History)
  const toggleSidebar = () => { setCopilotOpen(false); if (!sidebarOpen) announcePanel('projects'); setSidebarOpen((value) => !value); };
  const openCopilot = () => { if (!copilotOpen) setChatPage(false); setSidebarOpen(false); announcePanel('chat'); setCopilotOpen(true); };
  const titled = !!selected || !projectId;
  const projectName = selected?.name ?? 'Archloom';
  // A1.7: a board that is not on the server says so until it is
  const boardStatus = boardState?.status === "saving" ? "Saving…" : boardState?.status === "saved" ? !savedHidden && <><Icon name="check" size="sm" aria-hidden="true" />Saved automatically</>
    : boardState && ["error", "conflict", "rejected"].includes(boardState.status) ? "Not saved" : null;
  const saveStatus = legacyView ? <span className="save-feedback" role="status">View only</span> : boardState && <span className="save-feedback" role="status">{boardStatus}</span>;
  const startStory = () => { openCopilot(); setStoryPending(true); };
  // Both stay while access is re-checked (every window focus): a click that also focuses the window would lose its button.
  // `selected` is null once access is lost, and the Share dialog locks itself until the check passes.
  const shareAction = selected?.accessRole === 'OWNER' && <Button ref={shareButton} title="Share" variant="secondary" onClick={() => setShareKey(currentShareKey)}><Icon name="share-2" /> {navLabel("Share")}</Button>;
  // R3.11 UI-24 rule 2: shown but off on the read-only legacy view
  const newStoryAction = tutorOn && selected && selected.accessRole !== 'VIEWER' && <button type="button" title="New story" className="new-story-toggle" aria-disabled={legacyView || undefined} onClick={legacyView ? undefined : startStory}><Icon name="plus" /> {navLabel("New story")}</button>;
  // AI Chat for the open project; with no project there is no AI panel (the V2 "AI Copilot, coming soon" placeholder was removed 2026-12-20)
  const copilotButton = tutorOn && <button ref={copilotToggle} type="button" title="AI Chat" className="copilot-toggle" aria-expanded={copilotOpen} aria-controls="ai-copilot" onClick={() => { if (copilotOpen) closeCopilot(); else openCopilot(); }}><Icon name="sparkles" /> {navLabel("AI")}</button>;
  const workspace = (
    <main
      className={`editor-workspace${sidebarOpen ? ' has-sidebar' : ''}${panelOpen ? ' has-copilot' : ''}`}
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        background: "var(--bg-base)",
        display: "block",
        margin: 0,
        padding: 0,
        maxWidth: "none",
      }}
    >
      {copilotOpen && tutorOn && <><div className="copilot-backdrop" aria-hidden="true" onClick={closeCopilot} /><aside id="ai-copilot" className="copilot-panel v2-tutor-panel" aria-label="AI Chat" onKeyDown={event => { if (event.key === 'Escape' && !chatFirst) { event.stopPropagation(); closeCopilot(); } }}><header><div><strong>{chatFirst ? projectName : 'AI Chat'}</strong><span>{chatFirst ? <>AI Chat{saveStatus}</> : 'Turn any answer into a visual story.'}</span></div><Icon name="sparkles" aria-hidden="true" />{chatFirst ? <button type="button" className="copilot-close open-canvas" onClick={closeCopilot}><Icon name="network" aria-hidden="true" />Open canvas</button>
        : <button type="button" className="copilot-close" aria-label="Close AI Chat" onClick={closeCopilot}><Icon name="x" aria-hidden="true" /></button>}</header><div className="v2-tutor-slot" ref={setTutorPanel} /></aside></>}
      <Sidebar
        ref={sidebar}
        isOpen={sidebarOpen}
        activeTab={activeTab}
        projects={projects}
        selectedId={visible ? selectedId : null}
        loading={!visible || visible.status === "loading"}
        loadError={visible?.status === "error"}
        sharedProjects={shared?.identity === identity ? shared.projects : []}
        sharedLoading={activeTab === 'shared' && (shared?.identity !== identity || shared.status === 'loading')}
        sharedLoadError={shared?.identity === identity && shared.status === 'error'}
        onshared-retry={() => setSharedRetry(value => value + 1)}
        onproject-create={() => openDialog("create")}
        onproject-select={(event: CustomEvent<{ id: string }>) => {
          const open = () => router.push(projectPath(event.detail.id));
          if (event.detail.id === selectedId) open();
          else depart(open);
        }}
        onproject-edit={(event: CustomEvent<{ id: string }>) => {
          const item = projects.find(
            (project) => project.id === event.detail.id,
          );
          if (item) openDialog("rename", item);
        }}
        onproject-delete={(event: CustomEvent<{ id: string }>) => {
          const item = projects.find(
            (project) => project.id === event.detail.id,
          );
          if (item?.id === selectedId) leave(() => openDialog("delete", item));
          else if (item) openDialog("delete", item);
        }}
        onsidebar-close={closeSidebar}
        ontab-change={(event: CustomEvent<{ value: SidebarTab }>) =>
          setActiveTab(event.detail.value)
        }
      >
        <a slot="brand" className="v2-wordmark" href={home} aria-label="Home" title="Home" onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); goHome(); }}>ARCH<b>LOOM</b></a>
      </Sidebar>
      <div className="workspace-notices">
        {legacy?.identity === identity &&
          (legacy.error ? (
            <p role="alert">
              Local projects could not be read. Existing data was preserved.
            </p>
          ) : (
            !!legacy.projects?.length && (
              <p>
                Legacy projects are local-only and not synchronized.{" "}
                <Button onClick={exportLegacy}>Export JSON backup</Button>
              </p>
            )
          ))}
        {message && !dialog && <p role="alert">{message}</p>}
        {visible?.status === "error" && (
          <Button
            onClick={() => {
              setMessage("");
              void load(identity, true);
            }}
          >
            Retry loading projects
          </Button>
        )}
      </div>
      {!projectId && visible?.status === "loading" && (
        <p role="status">Loading projects…</p>
      )}
      {(projectId || visible?.status === "loaded") && (
        <div
          style={{ height: "100%", display: "grid", placeItems: "center" }}
        >
          {projectId && selected && (access.status === 'loaded' || access.status === 'loading') ? (
            userId ? (
              // V2.03: the Magic Canvas; one tutor session per user, project and role class (writer or viewer)
              <div className="project-canvas-wrap v2-tutor-stage">
                {/* V2.03D R3.11: flag off or a legacy project: the read-only legacy view, never the legacy board writer */}
                <CanvasWorkspace key={`${identity}:${selected.id}`} enabled={canvasOn} authoring={authoring} userId={userId} projectId={selected.id} role={selected.accessRole} currentRole={() => client().detail(selected.id).then((p) => p.accessRole, () => null)} getToken={() => getToken()} panel={copilotOpen ? tutorPanel : null} onShowCanvas={closeCopilot} newStory={newStory}
                  ask={pendingAsk?.projectId === selected.id ? { text: pendingAsk.text, file: pendingAsk.file, clip: pendingAsk.clip, done: () => setPendingAsk(null) } : undefined}
                  header={{ title: studioTitle, start: studioStart, end: studioEnd, bar: studioBar }} onNewStory={startStory}
                  canvasApi={canvasApi} boards={boards} onUnauthorized={() => rejectSession(identity)} onAccessLost={access.revalidate} onBoardState={setBoardState} onLegacy={setLegacyView}
                  legacyApis={legacyApis} />
              </div>
            ) : (
              // V2.03D R2.2: the workspace never mounts React Flow; without a user ID it waits like the rest of the editor
              <p role="status">Loading editor…</p>
            )
          ) : projectId && access.status === 'loading' ? (
            <p role="status">Checking project access…</p>
          ) : !projectId && glass && userId ? (
            <PersonalHome userId={userId} firstName={user?.firstName} status={visible?.status ?? "loading"} asking={asking}
              projects={[...projects.map((p) => ({ id: p.id, name: p.name, role: "OWNER" as const, updatedAt: p.updatedAt })),
                ...(shared?.identity === identity ? shared.projects.filter((p) => p.accessRole !== "OWNER").map((p) => ({ id: p.id, name: p.name, role: p.accessRole, updatedAt: p.updatedAt })) : [])]
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))}
              onOpen={(id, resume) => { onCanvas.current = resume ? id : ''; router.push(projectPath(id)); }} onAsk={(q, with_) => void askFromHome(q, with_)} onCreate={() => openDialog("create")}
              onRetry={() => { setMessage(""); void load(identity, true); }} />
          ) : !projectId ? (
            <div className="project-canvas-wrap editor-home-surface">
              <div className="editor-home-copy">
                <span className="editor-home-icon" aria-hidden="true"><Icon name="network" /></span>
                <EmptyState heading="Your stories" description="Create or select a project to get started.">
                  <Button slot="action" onClick={() => openDialog("create")}>
                    <Icon name="plus" size="sm" />
                    Create Project
                  </Button>
                </EmptyState>
              </div>
            </div>
          ) : null}
        </div>
      )}
      <Dialog
        ref={projectDialog}
        open={!!dialog && !!visible}
        mode={dialog?.mode ?? "create"}
        project={visible ? (dialog?.project ?? null) : null}
        projects={projects}
        storageError={message}
        validationError={validationError}
        pending={pending}
        blocked={visible?.status === "error"}
        onproject-retry={() => {
          setMessage("");
          void load(identity, true);
        }}
        onproject-cancel={() => {
          if (!submitting.current) {
            setDialog(null);
            setMessage("");
          }
        }}
        onproject-submit={submit}
      />
      {boardOrigin && <Modal className="discard-dialog" project-dialog="" open={!!discard} heading="Leave without saving?" onuic-close={() => setDiscard(null)}>
        <p slot="description">Your unsaved changes will be discarded. If a save is still pending, leaving does not guarantee it is cancelled.</p>
        <Button slot="footer" variant="secondary" onClick={() => setDiscard(null)}>Stay here</Button>
        <Button slot="footer" variant="destructive" onClick={confirmDiscard}>Leave and discard</Button>
      </Modal>}
      {(access.status === 'loaded' || access.status === 'loading') && selected?.accessRole === 'OWNER' && shareKey === currentShareKey && !!shareKey &&
        <ShareDialog key={shareKey} projectId={selected.id} projectName={selected.name} api={client()} suspended={access.status !== 'loaded'} canvas={canvasOn} onClose={() => { setShareKey(''); queueMicrotask(() => shareButton.current?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.focus()); }} onUnauthorized={() => rejectSession(identity)} onAccessLost={() => { setShareKey(''); access.revalidate(); }} />}
    </main>
  );
  return (
    <WorkspaceShell
      onHome={goHome}
      homeHref={home}
      atHome={!projectId}
      sidebarOpen={sidebarOpen}
      panelOpen={panelOpen}
      chatFirst={panelOpen && chatFirst}
      sidebarToggle={v2SidebarToggle}
      onToggleSidebar={toggleSidebar}
      title={<>{titled && <strong>{projectName}</strong>}<span className="v2-subtitle"><span ref={setStudioTitle} className="v2-studio-slot" />{saveStatus}</span></>}
      tools={<div ref={setStudioBar} className="v2-top-tools" />}
      actions={<><span ref={setStudioStart} className="v2-studio-slot" />{copilotButton}</>}
      more={<>{shareAction}{newStoryAction}<span ref={setStudioEnd} className="v2-studio-slot" /></>}
      account={<UserButton appearance={ACCOUNT_APPEARANCE} />}
    >
      {workspace}
    </WorkspaceShell>
  );
}
