"use client";
// The one canvas. While the tutor draws it is view-only: new shapes animate in (arrows grow, cards settle, data dots
// flow) and the camera follows the page being drawn; the drawing tools stay hidden so nothing interrupts the lesson.
// When the tutor is done, the toolbar and properties panel appear and every shape can be selected, moved, resized,
// restyled (colours, font, size), written on or erased, and new shapes drawn. Changes go to session.edit().
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DEFAULT, ENTER, after, fontWeight, fitPoints, isLine, move, newId, pick, resize, shiftEnds, tieAt, type El, type Font, type Kind, type Pen, type Pt } from "@nx-learning/canvas-core";
import { canConnect, connection, drawPorts, isNode, placeNode, removeNodes, type Component } from "@nx-learning/canvas-core";
import { CanvasSession, type Rect, type Session } from "@nx-learning/canvas-core";
import { APPEAR, STAGGER } from "@nx-learning/canvas-core";
import { boardLook, fit, paint, seen, viewOf, type Cam, type World } from "./frame";
import { motionAllowed } from "./Living";
import { stopSpeaking } from "./platform";
import { snap, type Guide } from "./snap";
import { CREATOR_TOOLS, DESIGN_TOOLS, Properties, SHAPES, TextBox, TOOLS, Toolbar, UNIFIED_TOOLS, type Look, type Tool } from "./Tools";

type Drag =
  | { kind: "pan" }
  | { kind: "move"; start: Pt; orig: El[]; tied: El[] }
  | { kind: "resize"; corner: number; orig: El }
  | { kind: "create"; id: string; start: Pt }
  | { kind: "erase" }
  | { kind: "marquee"; start: Pt; now: Pt };
type Editing = { id: string; cell?: [number, number] };

// the host's V2 theme (CSS variables on [data-ui="v2"]), read from the canvas (frame.ts boardLook)
const lookOf = (el: Element) => { const css = getComputedStyle(el); return boardLook((name) => css.getPropertyValue(name)); };
const union = (rs: Rect[]): Rect => { const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y)); return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }; };
const box = (e: El) => ({ x1: Math.min(e.x, e.x + e.w), y1: Math.min(e.y, e.y + e.h), x2: Math.max(e.x, e.x + e.w), y2: Math.max(e.y, e.y + e.h) });

// Design mode (V2.03C): an architecture diagram. Catalog components (nodes) and connections only, with V1's rules
// (canvas-core catalog.ts); id: makes the UUIDs the snapshot needs. Off on lesson boards, whose Board document has no nodes
// unified (V2.03C-U5, default off): components and connections on the full drawing canvas: every tool, free text and
// shapes; an arrow from node to node is a connection (V1's rule), any other arrow is a drawing
export type Design = { components: readonly Component[]; id: () => string; unified?: boolean };
// addNode: keyboard placement, the node lands in the view centre (each next one 24px further down-right, so they do not stack).
// connect: a keyboard connection (V1's Connect panel); false when refused. keepClear: a panel now covers this screen rect
// (client pixels): the view pans so the selection is left of it
export type Panel = { left: number; right: number; top: number; bottom: number };
// select: replace the selection (C2b: [] when the Studio switches story); frame: show a world rect whole (a Studio scene)
export type BoardApi = { addNode: (component: string) => void; connect: (source: string, target: string) => boolean; keepClear: (panel: Panel) => void; select: (ids: string[]) => void; frame: (r: Rect) => void };
export const NODE_MIME = "application/x-archloom-component"; // V1's drag data: a component id
const NODE_STYLE = { ...DEFAULT, rough: 0 as const };
const REJECT = "Choose different nodes without an existing connection."; // V1's words

// readOnly (an Archloom Viewer): look around and watch lessons play; no tool, edit, undo or text entry
// inspector (C2b Creator Studio): the element the properties go to, beside the board instead of floating over it
// (undefined: floating, as before); onSelection: the selected ids, whenever they change
// authoring false (C1 Q4, the creator Studio): select, restyle (font, colours, fill, stroke, opacity), edit an object's
// text, move (developer, 2026-12-15), pan/zoom, undo/redo; no new shapes, resize, delete, duplicate or layer order (the internal flag restores them)
const SCENE_S = 0.52; // --dur-scene
export default function Whiteboard({ session, fonts, readOnly = false, design, authoring = true, inspector, onSelection, ref: api }: { session: Session; fonts: Record<Font, string>; readOnly?: boolean; design?: Design; authoring?: boolean; inspector?: HTMLElement | null; onSelection?: (ids: string[]) => void; ref?: React.Ref<BoardApi> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef<{ cam: Cam; follow: boolean; dirty: boolean; tween?: { from: Cam; to: Cam; t0: number }; framed?: Rect }>({ cam: { x: 450, y: 340, z: 0.8 }, follow: true, dirty: true });
  const ui = useRef<{ sel: string[]; marquee?: [Pt, Pt]; guides?: Guide[]; hidden?: string; ports?: boolean; handles?: boolean }>({ sel: [] }); // what the render loop draws on top
  const [zoom, setZoom] = useState(80);
  const [tool, setTool] = useState<Tool>("select");
  const [locked, setLocked] = useState(false);
  const [open, setOpen] = useState(false); // the drawing tools, folded behind one icon until wanted
  const [look, setLook] = useState<Look>({ ...DEFAULT, font: "hand", size: 22 });
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<Editing>();
  const [draft, setDraft] = useState("");
  const [chosen, setChosen] = useState<string>(); // design: the component the node tool places (the last one added)
  const [notice, setNotice] = useState(""); // design: why a connection was not made
  const drag = useRef<Drag | undefined>(undefined);
  const past = useRef<El[][]>([]), future = useRef<El[][]>([]); // legacy Session; a CanvasSession keeps one history for human and AI changes (U2)
  const doc = session instanceof CanvasSession ? session : undefined;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const cascade = useRef(0); // U5 F5: click placements step down-right from the view centre, wrapping after 5

  const editable = !readOnly && !session.busy, els = session.scene().els;
  const all = () => session.scene().els;
  ui.current.sel = sel;
  ui.current.hidden = editing && !editing.cell ? editing.id : undefined;
  ui.current.ports = !!design && tool === "arrow"; // connecting: every node shows its ports
  ui.current.handles = authoring; // resize handles only where resizing is allowed
  useEffect(() => { view.current.dirty = true; }, [sel, editing, tool]);
  useEffect(() => { if (!editable) { setSel([]); setEditing(undefined); drag.current = undefined; } }, [editable]); // the tutor took the pen
  const selected$ = useRef(onSelection); selected$.current = onSelection;
  useEffect(() => { selected$.current?.(sel); }, [sel]);

  // ---- render loop ----
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext("2d")!, v = view.current;
    const paths = new Map<string, Path2D>();
    const pen: Pen = { fonts, path: (d) => { let p = paths.get(d); if (!p) { if (paths.size > 3000) paths.clear(); paths.set(d, (p = new Path2D(d))); } return p; } };
    const born = new Map<string, number>();
    let raf = 0, last = performance.now() / 1000, queued = 0, wasBusy = false;
    const unsub = session.subscribe(() => {
      v.dirty = true;
      if (session.busy && !wasBusy) v.follow = true; // a new question: follow the drawing again
      wasBusy = session.busy;
    });
    Promise.all(Object.values(fonts).flatMap((f) => [`400 30px ${f}`, `700 30px ${f}`].map((s) => document.fonts.load(s)))).finally(() => { v.dirty = true; });

    let lastWash = 0, lastLook = 0, look = lookOf(canvas);
    pen.node = look.node;
    // UI-18 reduced motion: each lesson state shows at once (camera jumps, shapes appear together, flow and wash hold still)
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), FROZEN = 1e7;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now() / 1000, dt = Math.min(0.1, now - last), calm = !!still?.matches;
      last = now;
      if (canvas.checkVisibility?.({ visibilityProperty: true }) === false) { v.dirty = true; return; } // behind the full-width chat: paint nothing until it shows
      const scene = session.scene(), w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
      // shapes drawn for an answer appear one after another; anything else (a restored board, an edit) just shows
      for (const e of scene.els) if (!born.has(e.id)) { const stagger = session.busy && !calm; born.set(e.id, stagger ? (queued = Math.max(queued, now)) : -1e9); if (stagger) queued += after(e, STAGGER); } // a typed line finishes before the next starts
      const tw = v.tween; // V3.01 LI-7: a scene change is one camera tween over dur-scene (520 ms), ease-standard
      if (tw) { const p = Math.min(1, (now - tw.t0) / SCENE_S), e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2; for (const key of ["x", "y", "z"] as const) v.cam[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e; v.dirty = true; if (p === 1) v.tween = undefined; }
      const goal = v.follow && scene.focus ? fit(scene.focus, w, h) : v.framed && !v.tween ? fit(v.framed, w, h) : v.cam, c = v.cam, k = calm ? 1 : 1 - Math.exp(-dt * 2.5); // eased glide toward the goal
      const moving = Math.abs(goal.x - c.x) * c.z > 0.5 || Math.abs(goal.y - c.y) * c.z > 0.5 || Math.abs(goal.z - c.z) > 0.002;
      if (moving) { c.x += (goal.x - c.x) * k; c.y += (goal.y - c.y) * k; c.z += (goal.z - c.z) * k; }
      const view = viewOf(c, w, h), flowing = !calm && scene.els.some((e) => (e.flow || e.type === "anim" || e.move) && seen(view, e.x, e.y, e.w, e.h)), // only what is on screen keeps the canvas repainting
         appearing = queued + Math.max(APPEAR, ...Object.values(ENTER)) > now; // the longest entrance (a number rolling up)
      const washing = !calm && scene.pages.some((p) => p.wash && seen(view, p.x, p.y, p.w, p.h)) && now - lastWash > 1 / 30; // the colour behind the cards drifts: a frame now and then
      if (now - lastLook > 0.25) { lastLook = now; const next = lookOf(canvas); if (next.canvas !== look.canvas || next.select !== look.select || next.node.surface !== look.node.surface) { look = next; pen.node = look.node; v.dirty = true; } } // the host switched theme (read 4 times a second: computed style is slow)
      if (!moving && !flowing && !appearing && !v.dirty && !washing && canvas.width === Math.round(w * dpr)) return; // nothing changed: skip the frame
      if (washing) lastWash = now;
      v.dirty = false;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }

      const play = session instanceof CanvasSession ? session.playing?.born : undefined; // Play in place: the lesson's own shapes appear again on its film's timing
      paint(ctx, scene.pages, scene.els, c, w, h, dpr, pen, (e) => (e.id === ui.current.hidden ? undefined : play?.get(e.id) ?? born.get(e.id)), calm ? FROZEN : now, look); // the text box shows a shape while it is being written
      // selection: a box around each picked shape, corner handles when there is one
      const picked = scene.els.filter((e) => ui.current.sel.includes(e.id)), pad = 4 / c.z;
      ctx.setLineDash([]); ctx.strokeStyle = look.select; ctx.lineWidth = 1 / c.z;
      for (const e of picked) { const b = box(e); ctx.strokeRect(b.x1 - pad, b.y1 - pad, b.x2 - b.x1 + 2 * pad, b.y2 - b.y1 + 2 * pad); }
      for (const e of scene.els) if (isNode(e) && (ui.current.ports || ui.current.sel.includes(e.id))) drawPorts(ctx, e, look.node, c.z);
      if (ui.current.handles && picked.length === 1 && !isNode(picked[0])) for (const [hx, hy] of corners(picked[0], c.z)) { ctx.fillStyle = look.handle; ctx.fillRect(hx - pad, hy - pad, 2 * pad, 2 * pad); ctx.strokeRect(hx - pad, hy - pad, 2 * pad, 2 * pad); }
      const m = ui.current.marquee;
      for (const g of ui.current.guides ?? []) { ctx.save(); ctx.strokeStyle = look.select; ctx.lineWidth = 1 / c.z; ctx.setLineDash([4 / c.z, 3 / c.z]); ctx.beginPath(); if (g.x !== undefined) { ctx.moveTo(g.x, g.from - 12 / c.z); ctx.lineTo(g.x, g.to + 12 / c.z); } else { ctx.moveTo(g.from - 12 / c.z, g.y!); ctx.lineTo(g.to + 12 / c.z, g.y!); } ctx.stroke(); ctx.restore(); }
      if (m) { const [[ax, ay], [bx, by]] = m; ctx.fillStyle = look.select; ctx.globalAlpha = 0.08; ctx.fillRect(ax, ay, bx - ax, by - ay); ctx.globalAlpha = 1; ctx.strokeRect(ax, ay, bx - ax, by - ay); }
      setZoom(Math.round(c.z * 100));
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); unsub(); };
  }, [session, fonts]);

  // ---- camera ----
  const size = () => { const c = ref.current!; return [c.clientWidth, c.clientHeight]; };
  const toWorld = (sx: number, sy: number): Pt => { const [w, h] = size(), c = view.current.cam; return [c.x + (sx - w / 2) / c.z, c.y + (sy - h / 2) / c.z]; };
  const toScreen = (x: number, y: number): [number, number] => { const [w, h] = size(), c = view.current.cam; return [(x - c.x) * c.z + w / 2, (y - c.y) * c.z + h / 2]; };
  const zoomAt = (k: number, sx?: number, sy?: number) => {
    const v = view.current, c = v.cam, [w, h] = size(), px = sx ?? w / 2, py = sy ?? h / 2, z = Math.max(0.1, Math.min(4, c.z * k));
    const [wx, wy] = toWorld(px, py); // keep the world point under the cursor still
    c.x = wx - (px - w / 2) / z; c.y = wy - (py - h / 2) / z; c.z = z;
    v.follow = false; v.framed = undefined; v.tween = undefined; v.dirty = true;
  };
  const pan = (dx: number, dy: number) => { const v = view.current; v.tween = undefined; v.cam.x -= dx / v.cam.z; v.cam.y -= dy / v.cam.z; v.follow = false; v.framed = undefined; v.dirty = true; };
  const showAll = () => {
    const pages = session.scene().pages, [w, h] = size();
    if (pages.length) Object.assign(view.current.cam, fit(union(pages), w, h));
    view.current.framed = pages.length ? union(pages) : undefined; view.current.follow = false; view.current.dirty = true;
  };
  useEffect(() => { // wheel must be non-passive to stop the page from zooming
    const canvas = ref.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else pan(-e.deltaX, -e.deltaY);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  });

  // ---- editing ----
  const remember = () => { if (doc) return doc.checkpoint(); past.current.push(all()); future.current = []; if (past.current.length > 100) past.current.shift(); };
  const undo = () => { if (doc) { if (doc.undo()) setSel([]); return; } const prev = past.current.pop(); if (prev) { future.current.push(all()); session.edit(prev); setSel([]); } };
  const redo = () => { if (doc) { if (doc.redo()) setSel([]); return; } const next = future.current.pop(); if (next) { past.current.push(all()); session.edit(next); setSel([]); } };
  const update = (fn: (e: El, list: El[]) => El | El[]) => { const list = all(); session.edit(list.flatMap((e) => fn(e, list))); };
  const withGroup = (e: El) => (e.group ? all().filter((o) => o.group === e.group).map((o) => o.id) : [e.id]);
  const corners = (e: El, z: number): Pt[] => { const b = box(e), p = 4 / z; return [[b.x1 - p, b.y1 - p], [b.x2 + p, b.y1 - p], [b.x2 + p, b.y2 + p], [b.x1 - p, b.y2 + p]]; };
  const measure = (e: El): El => { // a text shape sized to its words
    const ctx = ref.current!.getContext("2d")!, s = e.size ?? 28, rows = (e.text ?? "").split("\n");
    ctx.font = `${fontWeight(e.font, e.bold)} ${s}px ${fonts[e.font ?? "hand"]}`;
    const w = Math.max(10, ...rows.map((r) => ctx.measureText(r).width));
    return { ...e, w, h: rows.length * s * 1.2, x: e.center ? e.x + e.w / 2 - w / 2 : e.x };
  };
  const startEditing = (e: El, cell?: [number, number]) => { setEditing({ id: e.id, cell }); setDraft(cell ? e.cells![cell[0]][cell[1]] : e.text ?? ""); setSel([e.id]); };
  const finishEditing = () => {
    if (!editing) return;
    const { id, cell } = editing;
    update((e) => {
      if (e.id !== id) return e;
      if (cell) return { ...e, cells: e.cells!.map((row, r) => row.map((v, c) => (r === cell[0] && c === cell[1] ? draft : v))) };
      if (e.type === "text") return draft.trim() ? measure({ ...e, text: draft }) : authoring ? [] : e; // empty text disappears (creator: nothing is deleted)
      return { ...e, text: draft };
    });
    setEditing(undefined);
  };
  const afterCreate = () => { if (!locked && tool !== "draw") setTool("select"); }; // the pen keeps drawing, stroke after stroke
  const erase = (p: Pt) => { const gone = pick(all(), p, 8 / view.current.cam.z); if (gone) { if (design && (!design.unified || isNode(gone))) session.edit(removeNodes(all(), [gone.id])); else update((e) => ((gone.group ? e.group === gone.group : e.id === gone.id) ? [] : e)); } }; // a node takes its connections
  const place = (component: string, p: Pt) => { // design: a node centred on p
    if (!design?.components.some((c) => c.id === component)) return;
    remember(); const e = placeNode(component, p, design.id(), NODE_STYLE); session.edit([...all(), e]); setSel([e.id]); setChosen(component);
  };
  useImperativeHandle(api, () => ({
    addNode: (component) => { if (!editable) return; const c = view.current.cam, d = ((cascade.current++ % 5) * 24) / c.z; place(component, [c.x + d, c.y + d]); },
    connect: (source, target) => {
      const list = all(), s = list.find((e) => e.id === source), t = list.find((e) => e.id === target);
      const canvas = ref.current;
      if (!design || !editable || !canvas || !s || !t || !canConnect(list, source, target)) return false;
      remember(); const c = connection(s, t, design.id(), { ...NODE_STYLE, stroke: lookOf(canvas).node.accent }); session.edit([...list, c]); setSel([c.id]); return true;
    },
    keepClear: (panel) => { // U5 F6: the Connect panel must not hide the selected node
      const canvas = ref.current, b = all().filter((e) => sel.includes(e.id)).map(box);
      if (!canvas || !b.length) return;
      const r = canvas.getBoundingClientRect();
      const [x1, y1] = toScreen(Math.min(...b.map((q) => q.x1)), Math.min(...b.map((q) => q.y1))), [x2, y2] = toScreen(Math.max(...b.map((q) => q.x2)), Math.max(...b.map((q) => q.y2)));
      const over = r.left + x2 + 16 - panel.left;
      if (over > 0 && r.left + x1 < panel.right && r.top + y1 < panel.bottom && r.top + y2 > panel.top) pan(-over, 0);
    },
    select: (ids) => setSel(ids),
    frame: (r) => { const [w, h] = size(); if (!w || !h) return; const v = view.current, to = fit(r, w, h); if (!motionAllowed()) { v.tween = undefined; Object.assign(v.cam, to); } else v.tween = { from: { ...v.cam }, to, t0: performance.now() / 1000 }; v.framed = r; v.follow = false; v.dirty = true; },
  }));

  function down(ev: React.PointerEvent) {
    ref.current!.setPointerCapture(ev.pointerId);
    pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.current.size > 1) { drag.current = undefined; ui.current.marquee = undefined; return; } // second finger: pinch
    if (!editable || tool === "hand" || ev.button === 1 || (!authoring && tool !== "select")) { drag.current = { kind: "pan" }; return; }
    if (editing) finishEditing();
    setNotice("");
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY), z = view.current.cam.z, list = all();
    if (tool === "eraser") { remember(); drag.current = { kind: "erase" }; erase(p); return; }
    if (tool === "select") {
      const picked = list.filter((e) => sel.includes(e.id)), one = picked.length === 1 ? picked[0] : undefined;
      const corner = authoring && one && !isNode(one) ? corners(one, z).findIndex(([hx, hy]) => Math.abs(hx - p[0]) < 8 / z && Math.abs(hy - p[1]) < 8 / z) : -1;
      if (one && corner >= 0) { remember(); drag.current = { kind: "resize", corner, orig: one }; return; }
      const under = pick(list, p, 6 / z);
      if (!under) { if (!ev.shiftKey) setSel([]); drag.current = { kind: "marquee", start: p, now: p }; return; }
      const ids = withGroup(under), next = ev.shiftKey ? (sel.includes(under.id) ? sel.filter((i) => !ids.includes(i)) : [...sel, ...ids]) : sel.includes(under.id) ? sel : ids;
      setSel(next);
      remember();
      drag.current = { kind: "move", start: p, orig: list.filter((e) => next.includes(e.id)), tied: list.filter((e) => !next.includes(e.id) && ((e.start && next.includes(e.start)) || (e.end && next.includes(e.end)))) };
      return;
    }
    if (tool === "node") { place(chosen ?? design?.components[0]?.id ?? "", p); afterCreate(); return; }
    // a drawing tool: make the shape now, size it while dragging
    remember();
    const id = newId(), base: El = { ...look, id, type: tool as Kind, x: p[0], y: p[1], w: 0, h: 0, seed: Math.floor(Math.random() * 1e6) + 1 };
    if (tool === "text") { const e = { ...base, w: 10, h: look.size * 1.2, text: "" }; session.edit([...list, e]); startEditing(e); afterCreate(); return; }
    if (tool === "note") { const e = { ...base, x: p[0] - 100, y: p[1] - 80, w: 200, h: 160, fill: look.fill === "transparent" ? "#fff3a8" : look.fill, text: "" }; session.edit([...list, e]); startEditing(e); afterCreate(); return; }
    if (tool === "table") { const e = { ...base, w: 330, h: 150, cells: [["", "", ""], ["", "", ""], ["", "", ""]] }; session.edit([...list, e]); setSel([id]); afterCreate(); return; }
    session.edit([...list, { ...base, ...(isLine(base) && { points: [[0, 0], [0, 0]] as Pt[] }), ...(tool === "draw" && { points: [[0, 0]] as Pt[] }) }]);
    drag.current = { kind: "create", id, start: p };
  }

  function moveTo(ev: React.PointerEvent) {
    const ps = pointers.current, before = ps.get(ev.pointerId);
    if (!before) return;
    ps.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ps.size === 2) { // pinch: zoom by the change in finger distance
      const other = [...ps.entries()].find(([id]) => id !== ev.pointerId)![1], r = ref.current!.getBoundingClientRect();
      const d0 = Math.hypot(before.x - other.x, before.y - other.y), d1 = Math.hypot(ev.clientX - other.x, ev.clientY - other.y);
      if (d0 > 0) zoomAt(d1 / d0, (ev.clientX + other.x) / 2 - r.left, (ev.clientY + other.y) / 2 - r.top);
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") { pan(ev.clientX - before.x, ev.clientY - before.y); return; }
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY);
    if (d.kind === "erase") { erase(p); return; }
    if (d.kind === "marquee") { d.now = p; ui.current.marquee = [d.start, p]; view.current.dirty = true; return; }
    if (d.kind === "move") {
      let dx = p[0] - d.start[0], dy = p[1] - d.start[1];
      const ids = d.orig.map((o) => o.id);
      if (!ev.altKey && d.orig.length) { // alignment guides; Alt drags freely
        const bs = d.orig.map(box), b = { x1: Math.min(...bs.map((q) => q.x1)), y1: Math.min(...bs.map((q) => q.y1)), x2: Math.max(...bs.map((q) => q.x2)), y2: Math.max(...bs.map((q) => q.y2)) };
        const tied = new Set(d.tied.map((t) => t.id)), z = view.current.cam.z;
        const others = all().filter((e) => !ids.includes(e.id) && !tied.has(e.id) && !isLine(e) && e.type !== "draw").map(box).filter((o) => Math.abs(o.x1 - b.x1) < 1600 && Math.abs(o.y1 - b.y1) < 1200);
        const r = snap(b, others, dx, dy, 6 / z); dx = r.dx; dy = r.dy; ui.current.guides = r.guides; view.current.dirty = true;
      }
      update((e) => {
        const o = d.orig.find((x) => x.id === e.id); if (o) return move(o, dx, dy);
        const t = d.tied.find((x) => x.id === e.id); return t ? shiftEnds(t, ids.includes(t.start ?? ""), ids.includes(t.end ?? ""), dx, dy) : e; // arrows follow their shapes
      });
      return;
    }
    if (d.kind === "resize") {
      const o = d.orig, fixed: Pt = [d.corner === 1 || d.corner === 2 ? o.x : o.x + o.w, d.corner >= 2 ? o.y : o.y + o.h];
      const x = Math.min(fixed[0], p[0]), y = Math.min(fixed[1], p[1]);
      update((e) => (e.id === o.id ? resize(o, x, y, Math.max(8, Math.abs(p[0] - fixed[0])), Math.max(8, Math.abs(p[1] - fixed[1]))) : e));
      return;
    }
    const { id, start } = d;
    update((e) => {
      if (e.id !== id) return e;
      if (e.type === "draw") return { ...e, points: [...e.points!, [p[0] - e.x, p[1] - e.y]] };
      if (isLine(e)) return { ...e, points: [[0, 0], [p[0] - start[0], p[1] - start[1]]] };
      let w = p[0] - start[0], h = p[1] - start[1];
      if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } // square / circle
      return { ...e, x: Math.min(start[0], start[0] + w), y: Math.min(start[1], start[1] + h), w: Math.abs(w), h: Math.abs(h) };
    });
  }

  function up(ev: React.PointerEvent) {
    pointers.current.delete(ev.pointerId);
    const d = drag.current; drag.current = undefined;
    if (ui.current.guides) { ui.current.guides = undefined; view.current.dirty = true; }
    if (d?.kind === "marquee") {
      const [ax, ay] = d.start, [bx, by] = d.now, x1 = Math.min(ax, bx), x2 = Math.max(ax, bx), y1 = Math.min(ay, by), y2 = Math.max(ay, by);
      if (x2 - x1 > 3 || y2 - y1 > 3) setSel(all().filter((e) => { const b = box(e); return b.x1 >= x1 && b.y1 >= y1 && b.x2 <= x2 && b.y2 <= y2; }).flatMap(withGroup));
      ui.current.marquee = undefined; view.current.dirty = true;
    }
    if (d?.kind !== "create") return;
    const drawn = all().find((e) => e.id === d.id);
    if (design && drawn?.type === "arrow") { // design: a connection from node to node, on their ports, or nothing
      const rest = all().filter((e) => e.id !== d.id), nodes = rest.filter(isNode), abs = drawn.points!.map(([px, py]) => [drawn.x + px, drawn.y + py] as Pt);
      const s = tieAt(nodes, abs[0]), t = tieAt(nodes, abs[abs.length - 1]), click = Math.hypot(abs[1][0] - abs[0][0], abs[1][1] - abs[0][1]) < 4;
      if (!design.unified || (s && t && !click)) { // unified: only an arrow from node to node is a connection
        if (!click && s && t && canConnect(rest, s.id, t.id)) { const c = connection(s, t, design.id(), { ...NODE_STYLE, stroke: lookOf(ref.current!).node.accent }); session.edit([...rest, c]); setSel([c.id]); }
        else { session.edit(rest); if (doc) doc.discard(); else past.current.pop(); if (!click) setNotice(REJECT); } // nothing changed, so nothing to undo
        afterCreate(); return;
      }
    }
    update((e, list) => {
      if (e.id !== d.id) return e;
      if (isLine(e)) { // a click with a line tool draws nothing; arrow and line ends tie to the shapes they touch
        const f = fitPoints(e), abs = e.points!.map(([px, py]) => [e.x + px, e.y + py] as Pt);
        return f.w + f.h < 4 ? [] : e.type === "draw" ? f : { ...f, start: tieAt(list, abs[0], e.id)?.id, end: tieAt(list, abs[abs.length - 1], e.id)?.id };
      }
      return e.w < 4 && e.h < 4 ? { ...e, x: e.x - 80, y: e.y - 50, w: 160, h: 100 } : e; // a click makes a default-size shape
    });
    if (tool !== "draw") setSel([d.id]); // no selection box around each pen stroke
    afterCreate();
  }

  function doubleClick(ev: React.MouseEvent) {
    if (!editable) return;
    const p = toWorld(ev.nativeEvent.offsetX, ev.nativeEvent.offsetY), e = pick(all(), p, 6 / view.current.cam.z);
    if (!e && ((design && !design.unified) || !authoring)) return; // no free text on a diagram or in the creator Studio
    if (!e) { const t: El = { ...look, id: newId(), type: "text", x: p[0], y: p[1] - look.size * 0.6, w: 10, h: look.size * 1.2, text: "", seed: 1 }; remember(); session.edit([...all(), t]); startEditing(t); return; }
    if (e.type === "table") { const r = Math.min(e.cells!.length - 1, Math.floor(((p[1] - e.y) / e.h) * e.cells!.length)), c = Math.min(e.cells![0].length - 1, Math.floor(((p[0] - e.x) / e.w) * e.cells![0].length)); remember(); startEditing(e, [r, c]); return; }
    if (["text", "note", "rect", "diamond", "ellipse"].includes(e.type)) { remember(); startEditing(e); }
  }

  // style changes go to the selection and become the default for new shapes
  const restyle = (patch: Partial<Look>) => { setLook((s) => ({ ...s, ...patch })); if (sel.length) { remember(); update((e) => (sel.includes(e.id) ? (e.type === "text" && (patch.size || patch.font || patch.bold !== undefined) ? measure({ ...e, ...patch }) : { ...e, ...patch }) : e)); } };
  const layer = (how: "back" | "down" | "up" | "front") => {
    if (!sel.length) return;
    remember();
    const list = all(), mine = list.filter((e) => sel.includes(e.id)), rest = list.filter((e) => !sel.includes(e.id));
    if (how === "back") return session.edit([...mine, ...rest]);
    if (how === "front") return session.edit([...rest, ...mine]);
    const first = list.findIndex((e) => sel.includes(e.id)), at = Math.max(0, Math.min(rest.length, first + (how === "up" ? 1 : -1)));
    session.edit([...rest.slice(0, at), ...mine, ...rest.slice(at)]);
  };

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT" || t.isContentEditable) return; // typing in the chat
      if (ref.current?.closest("[hidden]")) return; // a board the host has hidden (the other workspace mode) does not act on keys
      const mod = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
      // R5 (V1 parity): with nothing selected, arrow keys pan the view 20px, for viewers too
      const arrow = ({ arrowleft: [-20, 0], arrowright: [20, 0], arrowup: [0, -20], arrowdown: [0, 20] } as Record<string, [number, number]>)[k];
      if (arrow && !sel.length && !mod && !ev.altKey) { ev.preventDefault(); pan(...arrow); return; }
      if (!editable) return;
      if (mod && k === "z") { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
      if (mod && k === "y") { ev.preventDefault(); redo(); return; }
      if (mod && k === "a") { ev.preventDefault(); setSel(all().map((e) => e.id)); return; }
      if (!authoring && (k === "delete" || k === "backspace" || (mod && k === "d"))) return; // creator: nothing is deleted or copied
      if (mod && k === "d" && sel.length) { ev.preventDefault(); remember(); const copies = all().filter((e) => sel.includes(e.id) && (!design || isNode(e) || (!!design.unified && e.type !== "arrow"))).map((e) => ({ ...move(e, 20, 20), id: design ? design.id() : newId(), group: e.group && `${e.group}c` })); session.edit([...all(), ...copies]); setSel(copies.map((c) => c.id)); return; } // design: nodes only (a copied connection would be tied to the originals)
      if ((k === "delete" || k === "backspace") && sel.length) { remember(); session.edit(design ? removeNodes(all(), sel) : all().filter((e) => !sel.includes(e.id))); setSel([]); return; } // design: a node takes its connections
      if (k === "escape") { setSel([]); setTool("select"); return; }
      const only = sel.length === 1 && all().find((e) => e.id === sel[0]);
      if (k === "enter" && only && ["text", "note", "rect", "diamond", "ellipse"].includes(only.type)) { ev.preventDefault(); remember(); startEditing(only); return; } // Enter: type in the selected shape
      if (mod) return;
      if (k === "q") { setLocked((l) => !l); return; }
      const found = (!authoring ? CREATOR_TOOLS : design?.unified ? UNIFIED_TOOLS : design ? DESIGN_TOOLS : TOOLS).find((x) => x.key === k); if (found) { setTool(found.id); setOpen(true); } // a shortcut opens the tools
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => { if (tool !== "select") setSel([]); }, [tool]);

  const selected = els.filter((e) => sel.includes(e.id)), word = selected.find((e) => e.type === "text") ?? selected[0];
  // U5 F6: on the unified canvas a picked tool alone does not open the properties card over the board's left edge
  const kinds = new Set<string>(selected.length ? selected.map((e) => e.type) : SHAPES.has(tool) && !design?.unified ? [tool] : []);
  const current: Look = word ? { ...word, font: word.font ?? "hand", size: word.size ?? 22 } : look;
  const editingEl = editing && els.find((e) => e.id === editing.id);
  const titles = session.scene().pages.map((p) => p.title).filter((x, i, a) => a.indexOf(x) === i);
  const cursor = !editable || tool === "hand" ? "grab" : tool === "select" ? "default" : tool === "eraser" ? "cell" : "crosshair";

  return (
    <div className="tutor-board">
      <canvas ref={ref} role="img" aria-label={titles.length ? `Whiteboard: ${titles.join(", ")}` : els.length ? "Whiteboard" : "Empty whiteboard"} style={{ cursor }}
        onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up} onDoubleClick={doubleClick}
        onDragOver={(ev) => { if (design && editable && ev.dataTransfer.types.includes(NODE_MIME)) ev.preventDefault(); }}
        onDrop={(ev) => { if (!design || !editable) return; ev.preventDefault(); const r = ref.current!.getBoundingClientRect(); place(ev.dataTransfer.getData(NODE_MIME), toWorld(ev.clientX - r.left, ev.clientY - r.top)); }} />
      <div className="tutor-dock">
        <button onClick={() => { setOpen((o) => !o); setTool("select"); }} aria-expanded={open} aria-label={open ? "Hide tools" : "Show tools"} title={open ? "Hide tools" : authoring ? "Drawing and view tools" : "Select and view tools"}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={open ? "M6 6l12 12 M18 6L6 18" : "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3 M14 20h6"} /></svg>
        </button>
        {open && !(readOnly && !session.busy) && (editable
          ? <Toolbar tool={tool} locked={locked} onTool={setTool} onLock={authoring ? () => setLocked((l) => !l) : undefined} tools={!authoring ? CREATOR_TOOLS : design?.unified ? UNIFIED_TOOLS : design ? DESIGN_TOOLS : TOOLS} />
          : <div className="tutor-drawing" role="status">
              <span>{session.paused ? "Paused" : "Creating your story… tools come back when it is done"}</span>
              <button onClick={() => session.pause()} aria-label={session.paused ? "Resume" : "Pause"} title={session.paused ? "Resume" : "Pause"}>{session.paused ? "▶" : "❚❚"}</button>
              <button onClick={() => { session.stop(); stopSpeaking(); }} aria-label="Stop" title="Stop">■</button>
            </div>)}
        {notice && <div className="tutor-drawing" role="status"><span>{notice}</span></div>}
      </div>
      {inspector === undefined
        ? open && editable && (!design || design.unified) && kinds.size > 0 && <Properties kinds={kinds} current={current} selected={sel.length} fonts={fonts} onStyle={restyle} onLayer={authoring ? layer : undefined} />
        : inspector && editable && selected.length > 0 && createPortal(<Properties kinds={kinds} current={current} selected={sel.length} fonts={fonts} onStyle={restyle} onLayer={authoring ? layer : undefined} />, inspector)}
      {editingEl && <TextBox el={editingEl} cell={editing!.cell} z={view.current.cam.z} at={toScreen} fonts={fonts} value={draft} onChange={setDraft} onDone={finishEditing} />}
      {open && <div className="tutor-zoom" role="toolbar" aria-label="View">
        <button onClick={() => zoomAt(1 / 1.2)} aria-label="Zoom out" title="Zoom out">−</button>
        <button onClick={() => { const v = view.current; v.follow = true; v.dirty = true; }} aria-label="Follow the drawing" title="Follow the drawing">{zoom}%</button>
        <button onClick={() => zoomAt(1.2)} aria-label="Zoom in" title="Zoom in">+</button>
        <button onClick={showAll} aria-label="Show everything" title="Show everything">⤢</button>
        {editable && <>
          <span className="tutor-sep" />
          <button onClick={undo} disabled={doc ? !doc.history.canUndo : !past.current.length} aria-label="Undo" title="Undo (Ctrl+Z)">↶</button>
          <button onClick={redo} disabled={doc ? !doc.history.canRedo : !future.current.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">↷</button>
        </>}
      </div>}
    </div>
  );
}
