"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { UserButton, useAuth, useClerk } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import type { DetailedHTMLProps, HTMLAttributes } from "react";
import {
  readProjects,
  validateProjectName,
  type Project,
} from "@nx-learning/project-data";
import type { SidebarTab, SicSidebar } from "@nx-learning/shared-sections";
import type { LitElement } from "lit";
import ProjectCanvas from "./project-canvas";
import { ProjectsApi, ProjectsApiError, type ApiProject, type AccessibleProject } from "./projects-api";
import { useProjectAccess } from './use-project-access';
import { DiagramApi, diagramOrigin, versionName, MAX_VERSION_NAME, type VersionMetadata } from './diagram-api';
import { SAVED_FEEDBACK_MS, useDiagram } from './use-diagram';
import VersionHistory, { outcomeText, transientOutcome } from './version-history';
import { historyIcon } from '../ui-v2/canvas-history';
import ShareDialog from './share-dialog';
import WorkspaceShell, { ACCOUNT_APPEARANCE, announcePanel, useOtherPanel } from '../ui-v2/workspace-shell';
import { pruneBoards } from '../ui-v2/tutor-workspace';
import { BoardApi, CanvasApi, LegacyApi, accessCheck, type LegacyApis } from '@nx-learning/canvas-sync';
import CanvasWorkspace from '../ui-v2/canvas-workspace';
import type { BoardState } from '../ui-v2/board-sync';
import './access-state.css';
import './diagram-persistence.css';

type ElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
const Navbar = "sic-editor-navbar" as React.ElementType<
  ElementProps & { sidebarOpen?: boolean; "onsidebar-toggle"?: () => void }
>;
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
const Input = "uic-input" as React.ElementType<
  ElementProps & { label?: string; value?: string; error?: string; disabled?: boolean; "onuic-change"?: (event: CustomEvent<{ value: string }>) => void }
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

/** A confirmation belongs to one diagram lifecycle; it disappears with it and never returns. */
type Discard = { lifecycle: number; proceed: (() => void) | null };
/** 13.06. A checkpoint confirmation, likewise bound to the lifecycle that opened it. */
type HistoryDialog = { lifecycle: number; kind: 'create'; name: string } | { lifecycle: number; kind: 'restore'; version: VersionMetadata };
const warningIcon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.01"/></svg>;
/** The control that started the action may be gone; keep keyboard users in the workspace. */
const keepFocus = () => requestAnimationFrame(() => {
  if (document.activeElement === document.body) document.querySelector<HTMLElement>(".project-canvas")?.focus();
});

export default function Editor({
  projectId = null,
  ui,
  canvas,
  authoring = false,
}: {
  projectId?: string | null;
  /** Presentation only: the V2 workspace around the same editor, under /ui-v2/editor. */
  ui?: "v2";
  /** V2.03C-U5 (`ARCHLOOM_CANVAS_DOCUMENT`): the one canvas on the project's CanvasDocument. */
  canvas?: boolean;
  /** C1 Q4 (`ARCHLOOM_AUTHORING_TOOLS`): the internal authoring tools on the V2 canvas; off: the creator Studio set. */
  authoring?: boolean;
}) {
  const base = ui ? "/ui-v2/editor" : "/editor";
  const { isLoaded, isSignedIn, userId, sessionId, getToken } = useAuth();
  const router = useRouter();
  const { signOut } = useClerk();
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
  const [storyPending, setStoryPending] = useState(false); // C1: header New story, opened in the AI Chat panel
  // V2: the open AI panel's body, where the tutor chat is placed
  const [tutorPanel, setTutorPanel] = useState<HTMLDivElement | null>(null);
  // C2b: where the Creator Studio puts its story selector (title), History (first action) and Export (before AI)
  const [studioTitle, setStudioTitle] = useState<HTMLSpanElement | null>(null);
  const [studioStart, setStudioStart] = useState<HTMLSpanElement | null>(null);
  const [studioEnd, setStudioEnd] = useState<HTMLSpanElement | null>(null);
  const [narrowWorkspace, setNarrowWorkspace] = useState(false);
  const copilotToggle = useRef<HTMLButtonElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyToggle = useRef<HTMLButtonElement>(null);
  const [historyDialog, setHistoryDialog] = useState<HistoryDialog | null>(null);
  const historyOpener = useRef<HTMLElement | null>(null);
  const openHistoryDialog = (next: HistoryDialog) => { historyOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setHistoryDialog(next); };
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
  const navbar = useRef<HTMLElement>(null);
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
      setSidebarOpen(!(ui && projectId) && window.innerWidth >= 768);
      setReady(true);
    }).catch(() => setComponentsFailed(true));
  }, []);
  useEffect(() => {
    const update = () => setNarrowWorkspace(window.innerWidth < 1200);
    update(); window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => { if (narrowWorkspace && (copilotOpen || historyOpen)) setSidebarOpen(false); }, [narrowWorkspace, copilotOpen, historyOpen]);
  // UI-20: the Studio's storyboard or inspector opened, so this side's panel closes
  useOtherPanel(['projects', 'chat', 'history'], () => { if (!ui) return; setSidebarOpen(false); setCopilotOpen(false); setHistoryOpen(false); });
  useEffect(() => { if (!copilotOpen) setStoryPending(false); }, [copilotOpen]); // however the panel closes, a New story not yet opened is dropped
  useEffect(() => {
    if (!copilotOpen) return;
    // An open dialog (Create visual story, Share) closes itself on Escape: the panel stays. React's root is `document`
    // in the App Router, so a dialog cannot stop this listener; it has to look where the key came from. composedPath, not
    // closest: Share's <dialog> sits in uic-modal's (open) shadow root, above the slotted fields.
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.composedPath().some(node => node instanceof HTMLDialogElement && node.open)) { event.stopPropagation(); closeCopilot(); } };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [copilotOpen]);
  // The V2 mobile panel view hides the actions until it has closed, so V2 focuses them on the next frame.
  // W3: signing out removes the temporary boards kept in this browser
  useEffect(() => { if (isLoaded && !isSignedIn) pruneBoards(); }, [isLoaded, isSignedIn]);
  const refocus = (toggle: React.RefObject<HTMLButtonElement | null>) => { if (ui) requestAnimationFrame(() => toggle.current?.focus()); else toggle.current?.focus(); };
  const closeCopilot = () => { setCopilotOpen(false); refocus(copilotToggle); };
  const closeHistory = () => { setHistoryOpen(false); refocus(historyToggle); };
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
  // V2.03 W2: the V2 route shows the Magic Canvas, which React Flow diagram persistence does not save (unit 05 will).
  const persistence = ui ? null : diagramOrigin();
  const canvasOn = !!ui && !!canvas && !!diagramOrigin();
  // V2.03 unit 05 (B8): the V2 board is saved to the project where diagram persistence is on, on the same service.
  const boardOrigin = ui ? diagramOrigin() : null;
  const activeIdentity = ready && rejectedIdentity !== identity ? identity : "";
  const [discard, setDiscard] = useState<Discard | null>(null);
  const diagram = useDiagram({
    base: persistence && activeIdentity && projectId ? `${activeIdentity}:${projectId}` : "",
    projectId,
    role: selected?.accessRole ?? null,
    access: access.status,
    // A token fetched for this request only, and never one of an identity that replaced this one meanwhile.
    api: () => new DiagramApi(persistence ?? "", async () => {
      const token = await getToken({ skipCache: true });
      return currentIdentity.current === identity ? token : null;
    }),
    onUnauthorized: () => rejectSession(identity),
    revalidateAccess: access.revalidate,
    paused: !!discard || !!historyDialog || (dialog?.mode === "delete" && dialog.project?.id === projectId),
  });
  const discarding = discard && discard.lifecycle === diagram.lifecycle ? discard : null;
  useEffect(() => { setDiscard(previous => previous && previous.lifecycle !== diagram.lifecycle ? null : previous); }, [diagram.lifecycle]);
  const historyConfirm = historyDialog && historyDialog.lifecycle === diagram.lifecycle ? historyDialog : null;
  useEffect(() => { setHistoryDialog(previous => previous && previous.lifecycle !== diagram.lifecycle ? null : previous); }, [diagram.lifecycle]);
  // V6: once the confirmation is gone, return focus to the control that opened it, or keep it in the workspace.
  useEffect(() => {
    const opener = historyOpener.current;
    if (historyConfirm || !opener) return;
    historyOpener.current = null;
    if (opener.isConnected) (opener.shadowRoot?.querySelector<HTMLElement>("button") ?? opener).focus();
    else keepFocus();
  }, [historyConfirm]);
  // Each scope loads its own history when the panel is open; nothing of an earlier scope is shown.
  useEffect(() => { if (historyOpen && diagram.phase === 'ready' && diagram.history.phase === 'idle') void diagram.loadHistory(); }, [historyOpen, diagram.phase, diagram.scope, diagram.history.phase]);
  // Success feedback is as brief as the save feedback; failures stay until dismissed.
  useEffect(() => {
    if (!transientOutcome(diagram.historyOutcome)) return;
    const timer = setTimeout(() => latestDiagram.current.dismissOutcome(), SAVED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [diagram.historyOutcome]);
  const latestDiagram = useRef(diagram); latestDiagram.current = diagram;
  const [boardState, setBoardState] = useState<BoardState | null>(null);
  const [legacyView, setLegacyView] = useState(false); // R3.11: the read-only legacy view is shown
  const boardUnsafe = useRef(false); boardUnsafe.current = !!boardState?.unsafe;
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
  /** Runs an application navigation now, or after confirmation when it would lose edits or an unresolved save. */
  const leave = (proceed: () => void) => {
    const { unsafe, lifecycle } = latestDiagram.current;
    if (unsafe || boardUnsafe.current) setDiscard({ lifecycle, proceed });
    else proceed();
  };
  /** Like leave, for a navigation away from this workspace, which it gives up until the workspace is opened again. */
  const depart = (navigate: (undo: () => void) => void) => leave(() => navigate(latestDiagram.current.abandon()));
  const departRef = useRef(depart); departRef.current = depart;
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
      if (!event.cancelable || !(latestDiagram.current.unsafe || boardUnsafe.current) || new URL(event.destination.url).pathname === window.location.pathname) return;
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
    // A confirmation of an earlier workspace never acts on the present one.
    if (!discarding || discarding.lifecycle !== latestDiagram.current.lifecycle) return;
    if (discarding.proceed) discarding.proceed();
    else void latestDiagram.current.load().then(keepFocus);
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
    if (!ready || !identity || activeTab !== 'shared' || rejectedIdentity === identity) return;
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
  }, [ready, identity, activeTab, rejectedIdentity, sharedRetry]);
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
        if (selectedId === dialog.project.id) {
          latestDiagram.current.abandon();
          router.replace(base);
        }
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
            router.push(`${base}/${result.id}`);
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
    const toggle = ui ? v2SidebarToggle.current : navbar.current?.shadowRoot?.querySelector("uic-icon-button");
    toggle?.shadowRoot?.querySelector("button")?.focus();
  };
  if (componentsFailed) return <main><p role="alert">Unable to load the editor. Reload the page to try again.</p><button type="button" onClick={() => window.location.reload()}>Reload</button></main>;
  if (!ready || !isLoaded || !isSignedIn || !identity) return <main><p role="status">Loading editor…</p></main>;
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
  if (projectId && (access.status === 'unavailable' || access.status === 'error' || diagram.phase === 'denied')) {
    const denied = access.status === 'unavailable' || diagram.phase === 'denied';
    return <main className="access-state"><section className="access-card" aria-labelledby="access-title">
      <span className="access-icon" aria-hidden="true">{denied ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg> : warningIcon}</span>
      <h1 id="access-title">{denied ? "You don't have access to this workspace." : 'Unable to verify project access.'}</h1>
      <p>{denied ? 'Head back to your editor home to open a project you can access.' : 'Check your connection and try again.'}</p>
      <Button onClick={denied ? () => router.replace(base) : access.revalidate}>{denied ? 'Back to Editor' : 'Retry'}</Button>
    </section></main>;
  }
  // The persistence navbar can collapse labels to icons; the ordinary navbar keeps its plain text.
  const navLabel = (text: string) => persistence || ui ? <span className="nav-label">{text}</span> : text;
  const showSave = !!persistence && (access.status === "loaded" || access.status === "loading") && (selected?.accessRole === "OWNER" || selected?.accessRole === "EDITOR");
  // 13.06: History only exists with persistence; every role that can read the project sees it.
  const showHistory = !!persistence && !!projectId && !!selected && access.status === "loaded" && diagram.phase === "ready";
  const panelOpen = copilotOpen || (historyOpen && showHistory);
  const newStory = { pending: storyPending, done: () => setStoryPending(false) }; // not a hook: this follows early returns
  const tutorOn = !!ui && !!projectId && !!selected;
  const toggleHistory = () => {
    if (historyOpen) { closeHistory(); return; }
    setCopilotOpen(false);
    if (narrowWorkspace || ui) setSidebarOpen(false);
    announcePanel('history');
    setHistoryOpen(true);
    void diagram.loadHistory();
  };
  const submitHistory = () => {
    if (!historyConfirm) return;
    const started = historyConfirm.kind === 'create' ? diagram.createVersion(versionName(historyConfirm.name) ?? '') : diagram.restoreVersion(historyConfirm.version);
    if (started) { setHistoryDialog(null); keepFocus(); }
  };
  const pendingHistory = diagram.historyOperation;
  const preview = diagram.preview;
  const notice = pendingHistory?.state === "unknown"
    ? pendingHistory.kind === "restore"
      ? { title: "Restore outcome unknown", text: `We could not confirm whether version V${pendingHistory.versionNumber} was restored. Your current diagram is unchanged here.`, action: "Retry restore", run: () => { diagram.retryHistory(); keepFocus(); }, other: "Reload latest", reconcile: () => { void diagram.reconcileRestore().then(keepFocus); } }
      : { title: "Version creation outcome unknown", text: `We could not confirm whether "${pendingHistory.name}" was created. History does not prove it was not.`, action: "Retry create version", run: () => { diagram.retryHistory(); keepFocus(); }, other: "Check history", reconcile: () => { setHistoryOpen(true); diagram.reconcileHistory(); } }
    : diagram.status === "moved"
      ? { title: "This project is edited on the canvas now", text: "Changes made here were not saved. Open the project with the canvas turned on to edit it.", action: null, run: undefined, other: null, reconcile: undefined }
    : diagram.status === "stale"
      ? { title: "Version restored", text: "The restored diagram could not be loaded. Reload to continue editing.", action: "Reload latest", run: () => void latestDiagram.current.load().then(keepFocus), other: null, reconcile: undefined }
    : diagram.status === "unknown"
    ? { title: "Save outcome unknown", text: "We could not confirm whether your last save reached the server. Your draft is kept.", action: "Retry save", run: () => { diagram.retrySave(); keepFocus(); } }
    : diagram.status === "conflict" || diagram.status === "unconfirmed"
      ? {
          title: diagram.status === "conflict" ? "Diagram changed on server" : "Save could not be confirmed",
          text: diagram.reload === "failed"
            ? "The latest version could not be loaded. Your local draft is kept."
            : diagram.status === "conflict"
              ? "A newer version exists. Your local draft is kept until you reload."
              : "Reload to see what the server has. Your local draft is kept until you reload.",
          action: "Reload latest",
          run: () => setDiscard({ lifecycle: diagram.lifecycle, proceed: null }),
        }
      : diagram.status === "rejected" || diagram.invalid
        ? { title: "Diagram cannot be saved", text: "It is too large or contains invalid items. Your draft is kept. Remove some items, then save again.", action: null, run: undefined, other: null, reconcile: undefined }
        : null;
  // UI-20: in V2 one panel at a time at every width (projects, AI Chat, History, and the Studio's storyboard and inspector)
  const exclusive = narrowWorkspace || !!ui;
  const toggleSidebar = () => { if (exclusive && copilotOpen) setCopilotOpen(false); if (exclusive) setHistoryOpen(false); if (!sidebarOpen) announcePanel('projects'); setSidebarOpen((value) => !value); };
  const openCopilot = () => { if (exclusive) setSidebarOpen(false); setHistoryOpen(false); announcePanel('chat'); setCopilotOpen(true); };
  const titled = !!selected || !projectId;
  const projectName = selected?.name ?? 'Archloom';
  // A1.7: a board that is not on the server says so until it is
  const boardStatus = boardState?.status === "saving" ? "Saving…" : boardState?.status === "saved" ? <><Icon name="check" size="sm" aria-hidden="true" />Saved automatically</>
    : boardState && ["error", "conflict", "rejected"].includes(boardState.status) ? "Not saved" : null;
  const saveStatus = !showSave ? legacyView ? <span className="save-feedback" role="status">View only</span> : boardState && <span className="save-feedback" role="status">{boardStatus}</span> : <span className="save-feedback" role="status">{diagram.status === "saving" ? "Saving…" : pendingHistory?.state === "sending" ? (pendingHistory.kind === "create" ? "Creating version…" : "Restoring version…") : transientOutcome(diagram.historyOutcome) && diagram.historyOutcome ? <><Icon name="check" size="sm" aria-hidden="true" />{outcomeText[diagram.historyOutcome]}</> : diagram.saved ? <><Icon name="check" size="sm" aria-hidden="true" />{diagram.savedAutomatically ? "Saved automatically" : "Saved"}</> : null}</span>;
  const startStory = () => { openCopilot(); setStoryPending(true); };
  const historyButton = showHistory && <button ref={historyToggle} type="button" title="History" className="history-toggle" aria-expanded={historyOpen} aria-controls="version-history" onClick={toggleHistory}>{historyIcon} {navLabel("History")}</button>;
  const shareAction = access.status === 'loaded' && selected?.accessRole === 'OWNER' && <Button ref={shareButton} title={persistence || ui ? "Share" : undefined} variant="secondary" onClick={() => setShareKey(currentShareKey)}><Icon name="share-2" /> {navLabel("Share")}</Button>;
  // R3.11 UI-24 rule 2: shown but off on the read-only legacy view
  const newStoryAction = tutorOn && access.status === 'loaded' && selected?.accessRole !== 'VIEWER' && <button type="button" title="New story" className="new-story-toggle" aria-disabled={legacyView || undefined} onClick={legacyView ? undefined : startStory}><Icon name="plus" /> {navLabel("New story")}</button>;
  const copilotButton = <button ref={copilotToggle} type="button" title={ui ? (tutorOn ? "AI Chat" : "AI") : persistence ? "AI" : undefined} className="copilot-toggle" aria-expanded={copilotOpen} aria-controls="ai-copilot" onClick={() => { if (copilotOpen) closeCopilot(); else openCopilot(); }}><Icon name="sparkles" /> {navLabel("AI")}</button>;
  const actions = <>
    <span ref={setStudioStart} className="v2-studio-slot" />
    {historyButton}
    {shareAction}
    {newStoryAction}
    <span ref={setStudioEnd} className="v2-studio-slot" />
    {copilotButton}
  </>;
  const saveButton = showSave && <Button className="save-button" title="Save" variant="secondary" disabled={!diagram.canSave} onClick={diagram.save}><Icon name="save" aria-hidden="true" /> {navLabel("Save")}</Button>;
  const workspace = (
    <main
      className={`editor-workspace${sidebarOpen ? ' has-sidebar' : ''}${panelOpen ? ' has-copilot' : ''}${historyOpen && showHistory ? ' has-history' : ''}`}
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
      {copilotOpen && <><div className="copilot-backdrop" aria-hidden="true" onClick={closeCopilot} /><aside id="ai-copilot" className={`copilot-panel${tutorOn ? ' v2-tutor-panel' : ''}`} aria-label={tutorOn ? 'AI Chat' : 'AI Copilot'} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeCopilot(); } }}>{tutorOn ? <><header><div><strong>AI Chat</strong><span>Ask anything. Create a visual story when you are ready.</span></div><Icon name="sparkles" aria-hidden="true" /><button type="button" className="copilot-close" aria-label="Close AI Chat" onClick={closeCopilot}><Icon name="x" aria-hidden="true" /></button></header><div className="v2-tutor-slot" ref={setTutorPanel} /></> : <><header><div><strong>AI Copilot</strong><span>Coming soon</span></div><Icon name="sparkles" aria-hidden="true" /><button type="button" className="copilot-close" aria-label="Close AI Copilot" onClick={closeCopilot}><Icon name="x" aria-hidden="true" /></button></header><div className="copilot-info"><span className="copilot-icon"><Icon name="sparkles" aria-hidden="true" /></span><div><strong>Architecture assistant</strong><p>Guidance and generation will be available in a future release.</p></div></div><div className="copilot-future"><strong>Future capabilities</strong><p>Prompt composer, run status and architecture guidance.</p></div></>}</aside></>}
      {historyOpen && showHistory && <VersionHistory diagram={diagram} writer={selected?.accessRole === "OWNER" || selected?.accessRole === "EDITOR"} onClose={closeHistory}
        onCreate={() => openHistoryDialog({ lifecycle: diagram.lifecycle, kind: 'create', name: '' })}
        onRestore={version => openHistoryDialog({ lifecycle: diagram.lifecycle, kind: 'restore', version })} />}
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
          const open = () => router.push(`${base}/${event.detail.id}`);
          if (event.detail.id === selectedId) { latestDiagram.current.rejoin(); open(); }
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
        {ui && <span slot="brand" className="v2-wordmark">ARCH<b>LOOM</b></span>}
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
            tutorOn && userId ? (
              // V2.03: the Magic Canvas; one tutor session per user, project and role class (writer or viewer)
              <div className="project-canvas-wrap v2-tutor-stage">
                {/* V2.03D R3.11: flag off or a legacy project: the read-only legacy view, never the legacy board writer */}
                <CanvasWorkspace key={`${identity}:${selected.id}`} enabled={canvasOn} authoring={authoring} userId={userId} projectId={selected.id} role={selected.accessRole} currentRole={() => client().detail(selected.id).then((p) => p.accessRole, () => null)} getToken={() => getToken()} panel={copilotOpen ? tutorPanel : null} newStory={newStory}
                  header={{ title: studioTitle, start: studioStart, end: studioEnd }} onNewStory={startStory}
                  canvasApi={canvasApi} boards={boards} onUnauthorized={() => rejectSession(identity)} onAccessLost={access.revalidate} onBoardState={setBoardState} onLegacy={setLegacyView}
                  legacyApis={legacyApis} />
              </div>
            ) : persistence ? (
              // A preview is separately loaded, read-only content: its canvas never reports a graph to the draft.
              <ProjectCanvas key={`${identity}:${selected.id}:${selected.accessRole}:${diagram.epoch}${preview ? `:${preview.versionId}:${preview.phase}` : ''}`} sidebarOpen={sidebarOpen} copilotOpen={panelOpen} blocked={copilotOpen && narrowWorkspace} editable={!preview && diagram.editable} appearance={ui} snapshot={preview?.version?.snapshot ?? diagram.draft} onGraph={preview ? undefined : (nodes, edges) => diagram.edit(diagram.epoch, nodes, edges)}>
                {preview && <section className="preview-banner" aria-live="polite">
                  {preview.phase === "ready" && preview.version ? <><strong>Viewing version V{preview.version.versionNumber} · Read-only</strong><span>{preview.version.name}</span></>
                    : preview.phase === "loading" ? <span role="status">Loading version…</span> : <span role="alert">Unable to load this version.</span>}
                  {preview.phase === "error" && <Button variant="secondary" onClick={() => void diagram.openPreview(preview.versionId)}>Retry</Button>}
                  <Button variant="secondary" onClick={() => { diagram.closePreview(); keepFocus(); }}>Back to current</Button>
                  {preview.version && (selected.accessRole === "OWNER" || selected.accessRole === "EDITOR") && <Button disabled={!diagram.canRestore} onClick={() => preview.version && openHistoryDialog({ lifecycle: diagram.lifecycle, kind: 'restore', version: preview.version })}>Restore version</Button>}
                </section>}
                {diagram.phase === "loading" && <div className="diagram-overlay"><p role="status">Loading diagram…</p></div>}
                {diagram.phase === "load-error" && <div className="diagram-overlay"><section className="access-card" role="alert">
                  <span className="access-icon" aria-hidden="true">{warningIcon}</span>
                  <h1>Unable to load diagram.</h1>
                  <p>Check your connection and try again.</p>
                  <Button disabled={access.status !== "loaded" || diagram.departing} onClick={() => void diagram.load().then(keepFocus)}>Retry load</Button>
                </section></div>}
                {notice && <section className="diagram-card" role="alert">
                  <strong>{notice.title}</strong>
                  <p>{notice.text}</p>
                  {notice.action && <Button variant="secondary" disabled={pendingHistory || diagram.status === "stale" ? access.status !== "loaded" || diagram.departing : !diagram.editable} onClick={notice.run}>{notice.action}</Button>}
                  {notice.other && <Button variant="secondary" disabled={access.status !== "loaded" || diagram.departing} onClick={notice.reconcile}>{notice.other}</Button>}
                </section>}
              </ProjectCanvas>
            ) : ui ? (
              // V2.03D R2.2: the V2 route never mounts React Flow; without a user ID it waits like the rest of the editor
              <p role="status">Loading editor…</p>
            ) : <ProjectCanvas key={`${identity}:${selected.id}:${selected.accessRole}`} sidebarOpen={sidebarOpen} copilotOpen={copilotOpen} blocked={copilotOpen && narrowWorkspace} appearance={ui} editable={access.status === 'loaded' && selected.accessRole !== 'VIEWER'} />
          ) : projectId && access.status === 'loading' ? (
            <p role="status">Checking project access…</p>
          ) : !projectId ? (
            <div className="project-canvas-wrap editor-home-surface">
              <div className="editor-home-copy">
                <span className="editor-home-icon" aria-hidden="true"><Icon name="network" /></span>
                <EmptyState heading={ui ? "Your stories" : "Your architecture workspace"} description="Create or select a project to get started.">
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
      {(persistence || boardOrigin) && <Modal className="discard-dialog" project-dialog="" open={!!discarding} heading={discarding?.proceed === null ? "Discard and reload?" : "Leave without saving?"} onuic-close={() => setDiscard(null)}>
        <p slot="description">{discarding?.proceed === null
          ? "Your local draft will be replaced by the latest server version. The draft is kept until that version has loaded. If a save is still pending, reloading does not guarantee it is cancelled."
          : "Your unsaved changes will be discarded. If a save is still pending, leaving does not guarantee it is cancelled."}</p>
        <Button slot="footer" variant="secondary" onClick={() => setDiscard(null)}>{discarding?.proceed === null ? "Cancel" : "Stay here"}</Button>
        <Button slot="footer" variant="destructive" disabled={discarding?.proceed === null && access.status !== "loaded"} onClick={confirmDiscard}>{discarding?.proceed === null ? "Discard and reload" : "Leave and discard"}</Button>
      </Modal>}
      {persistence && historyConfirm && <Modal className="history-dialog" project-dialog="" open
        heading={historyConfirm.kind === "restore" ? `Restore version V${historyConfirm.version.versionNumber}?` : "Create version"}
        onuic-close={() => setHistoryDialog(null)}>
        {historyConfirm?.kind === "restore"
          ? <p slot="description">The current diagram will be replaced with version V{historyConfirm.version.versionNumber} ({historyConfirm.version.name}). Existing versions are preserved, including the one you restore.</p>
          : <div slot="description">
              <p>Saves revision {diagram.revision} as a named, read-only version. {diagram.history.versions.length} of 50 versions used.</p>
              {historyConfirm && <Input label="Version name" value={historyConfirm.name} error={historyConfirm.name && !versionName(historyConfirm.name) ? `Use 1–${MAX_VERSION_NAME} characters without control characters.` : ""}
                onuic-change={(event: CustomEvent<{ value: string }>) => setHistoryDialog(previous => previous?.kind === "create" ? { ...previous, name: event.detail.value } : previous)} />}
            </div>}
        <Button slot="footer" variant="secondary" onClick={() => setHistoryDialog(null)}>Cancel</Button>
        <Button slot="footer" disabled={historyConfirm?.kind === "restore" ? !diagram.canRestore : !diagram.canMutateHistory || !versionName(historyConfirm?.kind === "create" ? historyConfirm.name : "")} onClick={submitHistory}>{historyConfirm?.kind === "restore" ? "Restore version" : "Create version"}</Button>
      </Modal>}
      {(access.status === 'loaded' || access.status === 'loading') && selected?.accessRole === 'OWNER' && shareKey === currentShareKey && !!shareKey &&
        <ShareDialog key={shareKey} projectId={selected.id} projectName={selected.name} api={client()} suspended={access.status !== 'loaded'} canvas={canvasOn} onClose={() => { setShareKey(''); queueMicrotask(() => shareButton.current?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.focus()); }} onUnauthorized={() => rejectSession(identity)} onAccessLost={() => { setShareKey(''); access.revalidate(); }} />}
    </main>
  );
  if (ui)
    return (
      <WorkspaceShell
        sidebarOpen={sidebarOpen}
        panelOpen={panelOpen}
        sidebarToggle={v2SidebarToggle}
        onToggleSidebar={toggleSidebar}
        title={<>{titled && <strong>{projectName}</strong>}<span className="v2-subtitle"><span ref={setStudioTitle} className="v2-studio-slot" /><span className="v2-workspace-label">Workspace</span>{saveStatus}</span></>}
        actions={<><span ref={setStudioStart} className="v2-studio-slot" />{historyButton}{copilotButton}</>}
        more={<>{saveButton}{shareAction}{newStoryAction}<span ref={setStudioEnd} className="v2-studio-slot" /></>}
        account={<UserButton appearance={ACCOUNT_APPEARANCE} />}
      >
        {workspace}
      </WorkspaceShell>
    );
  return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
      <Navbar
        ref={navbar}
        className={persistence && projectId ? "persistent-navbar" : undefined}
        sidebarOpen={sidebarOpen}
        onsidebar-toggle={toggleSidebar}
      >
        {titled && (
          <span
            slot="center"
            className="workspace-title"
            style={{
              display: "block",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            <strong>{projectName}</strong><small>Workspace</small>
          </span>
        )}
        <div slot="right" className="workspace-actions">
          {saveStatus}
          {saveButton}
          {actions}
          <UserButton />
        </div>
      </Navbar>
      {workspace}
    </div>
  );
}
