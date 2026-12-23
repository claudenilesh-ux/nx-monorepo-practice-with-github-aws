// The canvas screen: the React Native twin of libs/ui-web/src/Whiteboard.tsx (same camera maths, appear-times and
// follow focus). One SkPicture per changed frame, recorded through the Surface adapter; touch with PanResponder:
// one finger = the tool (or pan), two fingers = pinch zoom + pan, double tap = type in a shape.
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, PanResponder, ScrollView, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from "react-native";
import { Canvas, ClipOp, PaintStyle, Picture, PointMode, Skia, type SkPicture } from "@shopify/react-native-skia";
import { DEFAULT, ENTER, FILLS, FONTS, STROKES, after, drawEl, drawFlow, enterSeconds, fitPoints, fontWeight, isLine, move, newId, pick, resize, shiftEnds, tieAt, type El, type Font, type Kind, type Pt, type Style } from "@nx-learning/canvas-core";
import { extent } from "@nx-learning/canvas-sync";
import { fit as fitCam, onPage, seen, viewOf, type Cam, type Rect, type CanvasSession, type Scene, type Session } from "@nx-learning/canvas-core";
import { APPEAR, STAGGER } from "@nx-learning/canvas-core";
import { FONT_KEYS, backdrop, measureText, skiaPen, skiaSurface } from "./skia-surface.ts";
import { shareDrawing } from "./export.ts";
import { stopSpeaking } from "./platform.ts";
import { C, isDark, themed, type Paper } from "./theme.ts";

// dark appearance: the board, the lessons and the learner's ink are drawn through invert + hue-rotate(180°) (as
// Excalidraw does), so paper turns dark, black ink turns light and every colour keeps its hue.
// ponytail: one saveLayer per changed frame; a per-element dark palette if it ever shows in the frame cost
const NIGHT = [0.4936, -1.2298, -0.1238, 0, 0.93, -0.3664, -0.3698, -0.1238, 0, 0.93, -0.3664, -1.2298, 0.7362, 0, 0.93, 0, 0, 0, 1, 0];
const night = () => { const p = Skia.Paint(); p.setColorFilter(Skia.ColorFilter.MakeMatrix(NIGHT)); return p; };
import { Glass, Icon, Tap, type IconName } from "./ui.tsx";

// camera maths shared with the web renderer (canvas-core camera.ts); the phone board fits with a smaller margin
const fit = (r: Rect, w: number, h: number): Cam => fitCam(r, w, h, 16);
const union = (rs: Rect[]): Rect => { const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y)); return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }; };
const box = (e: El) => ({ x1: Math.min(e.x, e.x + e.w), y1: Math.min(e.y, e.y + e.h), x2: Math.max(e.x, e.x + e.w), y2: Math.max(e.y, e.y + e.h) });
const SELECT = "#2463eb";

type Tool = "hand" | "select" | Exclude<Kind, "path" | "anim"> | "eraser";
const WEIGHTS: [number, string][] = [[300, "Light"], [400, "Regular"], [700, "Bold"], [900, "Heavy"]];
type Look = Style & { font: Font; size: number; bold?: boolean | number };
// the dock: the everyday tools; the shapes live behind one button, so nothing scrolls (a scrolling strip of small
// buttons cancels taps and hides its end buttons)
const TOOLS: [Tool, string][] = [["hand", "Pan"], ["select", "Select"], ["draw", "Pen"], ["text", "Text"], ["eraser", "Eraser"]];
const SHAPE_TOOLS: [Tool, string][] = [["rect", "Rectangle"], ["ellipse", "Ellipse"], ["diamond", "Diamond"], ["arrow", "Arrow"], ["line", "Line"], ["note", "Sticky note"], ["table", "Table"]];
const WORDS = new Set(["text", "note", "rect", "diamond", "ellipse"]);
type Drag = { kind: "pan" } | { kind: "move"; start: Pt; orig: El[]; tied: El[] } | { kind: "resize"; corner: number; orig: El } | { kind: "create"; id: string; start: Pt } | { kind: "erase" } | { kind: "marquee"; start: Pt; now: Pt };

// readOnly: view and replay only (Viewer, or a story opened before editing is ported); header: onMenu opens the sidebar (the chat/board button is the app's, above the pager). focus: show this lesson (n changes each ask)
type Props = { session: Session; readOnly?: boolean; paper?: Paper; active?: boolean; top?: number; bottom?: number; onMenu?: () => void; focus?: { key: string; n: number }; fitAll?: boolean };
export default function Board({ session, readOnly = false, paper = "dots", active = true, top = 0, bottom = 0, onMenu, focus, fitAll }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const show = useRef<(p: SkPicture) => void>(() => undefined); // the Painter below: only it re-renders per frame
  const view = useRef({ cam: { x: 450, y: 340, z: 0.5 } as Cam, follow: true, dirty: true });
  const [zoom, setZoom] = useState(50);
  const [tool, setTool] = useState<Tool>("hand");
  const [look, setLook] = useState<Look>({ ...DEFAULT, font: "hand", size: 22 });
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ id: string; cell?: [number, number] }>();
  const [draft, setDraft] = useState("");
  const [panel, setPanel] = useState<"shapes" | "style">();
  const [open, setOpen] = useState(false); // the dock, or folded into one button (folded at first: a clean board)
  const [lessonSel, setLessonSel] = useState<string[]>([]); // whole lessons picked on the canvas (tap a page, or box them in)
  const marquee = useRef<[Pt, Pt] | undefined>(undefined);
  // shapes as a drag shows them: drawn by the render loop only, given to the session once the finger lifts (an edit per
  // move re-rendered the whole app on every touch event: the drag lagged and jittered)
  const ghost = useRef<Map<string, El> | undefined>(undefined);
  const editable = !readOnly && !session.busy, els = session.scene().els;
  const all = () => session.scene().els;
  // the render loop and touch handlers are made once; they read the latest values through this ref
  const live = useRef({ size, tool, sel, look, editable, editing, active, lessonSel, paper });
  live.current = { size, tool, sel, look, editable, editing, active, lessonSel, paper };
  const past = useRef<El[][]>([]), future = useRef<El[][]>([]);
  useEffect(() => { view.current.dirty = true; }, [sel, editing, size, active, lessonSel, paper, isDark()]);
  useEffect(() => { if (!editable) { setSel([]); setEditing(undefined); setLessonSel([]); } }, [editable]);

  // ---- render loop ----
  useEffect(() => {
    const v = view.current, born = new Map<string, number>();
    let raf = 0, last = performance.now() / 1000, queued = 0, wasBusy = false, lastWash = 0;
    const unsub = session.subscribe(() => { v.dirty = true; if (session.busy && !wasBusy) v.follow = true; wasBusy = session.busy; });
    const dots = Skia.Paint(); dots.setColor(Skia.Color("#c5cbd4")); dots.setStrokeWidth(1.5); dots.setStrokeCap(1 /* round */);
    const rule = Skia.Paint(); rule.setColor(Skia.Color("#e3e7ee")); rule.setStrokeWidth(1);
    let cost = 0, frames = 0, since = performance.now();
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t0 = performance.now();
      const { w, h } = live.current.size;
      if (!w || !h || !live.current.active) return; // another tab is showing: no drawing
      const now = performance.now() / 1000, dt = Math.min(0.1, now - last); last = now;
      const sc = session.scene(), g = ghost.current, scene = g ? { ...sc, els: sc.els.map((e) => g.get(e.id) ?? e) } : sc;
      for (const e of scene.els) if (!born.has(e.id)) { born.set(e.id, session.busy ? (queued = Math.max(queued, now)) : -1e9); if (session.busy) queued += after(e, STAGGER); }
      const goal = v.follow && scene.focus ? fit(scene.focus, w, h) : v.cam, c = v.cam, k = 1 - Math.exp(-dt * 2.5);
      const moving = Math.abs(goal.x - c.x) * c.z > 0.5 || Math.abs(goal.y - c.y) * c.z > 0.5 || Math.abs(goal.z - c.z) > 0.002;
      if (moving) { c.x += (goal.x - c.x) * k; c.y += (goal.y - c.y) * k; c.z += (goal.z - c.z) * k; }
      const vw = viewOf(c, w, h), flowing = scene.els.some((e) => (e.flow || e.type === "anim" || e.move) && seen(vw, e.x, e.y, e.w, e.h)), appearing = queued + Math.max(APPEAR, ...Object.values(ENTER)) > now;
      const washing = scene.pages.some((p) => p.wash && seen(vw, p.x, p.y, p.w, p.h)) && now - lastWash > 1 / 30; // the colour behind the cards drifts: a frame now and then
      if (!moving && !flowing && !appearing && !v.dirty && !washing) return; // nothing changed: keep the last picture
      if (washing) lastWash = now;
      v.dirty = false;

      const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, w, h));
      const dim = isDark();
      if (dim) cv.saveLayer(night());
      cv.drawColor(Skia.Color("#ffffff"));
      const kind = live.current.paper;
      let step = (kind === "dots" ? 24 : 32) * c.z; while (step < 12) step *= 2; // the paper's pattern, never denser than 12px
      const pts = [], ox = (((w / 2 - c.x * c.z) % step) + step) % step, oy = (((h / 2 - c.y * c.z) % step) + step) % step;
      for (let x = ox; x < w; x += step) for (let y = oy; y < h; y += step) pts.push({ x, y });
      if (kind === "dots") cv.drawPoints(PointMode.Points, pts, dots);
      else if (kind !== "plain") { // grid: both ways; lines: ruled, like a notebook
        for (let y = oy; y < h; y += step) cv.drawLine(0, y, w, y, rule);
        if (kind === "grid") for (let x = ox; x < w; x += step) cv.drawLine(x, 0, x, h, rule);
      }
      if (dim) cv.restore();
      cv.save(); cv.translate(w / 2 - c.x * c.z, h / 2 - c.y * c.z); cv.scale(c.z, c.z);
      scene.pages.forEach((p, i) => { // each lesson page is a sheet on the board
        if (!seen(vw, p.x, p.y, p.w, p.h)) return;
        const rr = Skia.RRectXY(Skia.XYWHRect(p.x, p.y, p.w, p.h), 14, 14), paper = Skia.Paint();
        paper.setColor(Skia.Color(p.paper ?? "#ffffff"));
        paper.setImageFilter(Skia.ImageFilter.MakeDropShadow(0, 4, 10, 10, Skia.Color(dim ? "rgba(0,0,0,0.5)" : "rgba(23,36,84,0.06)"), null));
        cv.drawRRect(rr, paper);
        const edge = Skia.Paint(); edge.setStyle(PaintStyle.Stroke); edge.setStrokeWidth(1 / c.z); edge.setColor(Skia.Color("#e8eaec")); edge.setAntiAlias(true);
        if (p.glow || p.wash) { cv.save(); cv.clipRRect(rr, ClipOp.Intersect, true); backdrop(cv, p, p.paper ?? "#fff", (p.glow ?? p.wash) as string, i, now, !!p.wash && !p.glow); cv.restore(); } // the web's stage: a glow, or a calm drifting wash
        cv.drawRRect(rr, edge);
      });
      const ctx = skiaSurface(cv), hidden = live.current.editing && !live.current.editing.cell ? live.current.editing.id : undefined;
      const draw = (e: El) => {
        const b = e.id === hidden ? undefined : born.get(e.id);
        if (b === undefined || !seen(vw, e.x, e.y, e.w, e.h)) return;
        const t = Math.min(1, Math.max(0, (now - b) / (e.enter ? enterSeconds(e) : APPEAR)));
        if (t >= 1 && !e.move && e.type !== "anim") ctx.still!(e, () => drawEl(ctx, e, skiaPen)); // settled: painted once, then replayed
        else if (t > 0) drawEl(ctx, e, skiaPen, e.enter ? t : 1 - (1 - t) ** 3, now - b);
        if (t >= 1) drawFlow(ctx, e, now);
      };
      // dark: what sits on a page keeps its own colours, on that page's paper; only the board and the ink around the pages turn
      for (const e of scene.els) if (!dim || onPage(e, scene.pages)) draw(e);
      if (dim) { cv.saveLayer(night()); for (const e of scene.els) if (!onPage(e, scene.pages)) draw(e); cv.restore(); }
      const picked = scene.els.filter((e) => live.current.sel.includes(e.id)), pad = 4 / c.z;
      if (picked.length) {
        const sp = Skia.Paint(); sp.setStyle(PaintStyle.Stroke); sp.setStrokeWidth(1.5 / c.z); sp.setColor(Skia.Color(SELECT)); sp.setAntiAlias(true);
        const fillW = Skia.Paint(); fillW.setColor(Skia.Color("#ffffff"));
        for (const e of picked) { const b = box(e); cv.drawRect(Skia.XYWHRect(b.x1 - pad, b.y1 - pad, b.x2 - b.x1 + 2 * pad, b.y2 - b.y1 + 2 * pad), sp); }
        if (picked.length === 1) for (const [hx, hy] of corners(picked[0], c.z)) { const r = Skia.XYWHRect(hx - 2 * pad, hy - 2 * pad, 4 * pad, 4 * pad); cv.drawRect(r, fillW); cv.drawRect(r, sp); }
      }
      for (const key of live.current.lessonSel) { // a picked lesson: one outline and a check, like a photo in a gallery
        const pages = scene.pages.filter((p) => p.key === key);
        if (!pages.length) continue;
        const r = union(pages), q = 10 / c.z, o = Skia.Paint(), f = Skia.Paint(), w = Skia.Paint();
        o.setStyle(PaintStyle.Stroke); o.setStrokeWidth(3 / c.z); o.setColor(Skia.Color(SELECT)); o.setAntiAlias(true); f.setColor(Skia.Color("rgba(36,99,235,0.07)"));
        const rr = Skia.RRectXY(Skia.XYWHRect(r.x - q, r.y - q, r.w + 2 * q, r.h + 2 * q), 18, 18);
        cv.drawRRect(rr, f); cv.drawRRect(rr, o);
        const cx = r.x + r.w - 6 / c.z, cy = r.y + 6 / c.z, rad = 14 / c.z;
        f.setColor(Skia.Color(SELECT)); cv.drawCircle(cx, cy, rad, f);
        w.setColor(Skia.Color("#ffffff")); w.setStyle(PaintStyle.Stroke); w.setStrokeWidth(2.5 / c.z); w.setStrokeCap(1 /* round */); w.setAntiAlias(true);
        cv.drawLine(cx - rad * 0.45, cy, cx - rad * 0.1, cy + rad * 0.35, w); cv.drawLine(cx - rad * 0.1, cy + rad * 0.35, cx + rad * 0.45, cy - rad * 0.3, w);
      }
      const m = marquee.current;
      if (m) { const [[ax, ay], [bx, by]] = m, r = Skia.XYWHRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)), f = Skia.Paint(), e = Skia.Paint(); f.setColor(Skia.Color("rgba(36,99,235,0.08)")); e.setStyle(PaintStyle.Stroke); e.setStrokeWidth(1.5 / c.z); e.setColor(Skia.Color(SELECT)); cv.drawRect(r, f); cv.drawRect(r, e); }
      cv.restore();
      show.current(rec.finishRecordingAsPicture());
      setZoom(Math.round(c.z * 100));
      cost += performance.now() - t0; frames++;
      if (__DEV__ && performance.now() - since > 30000) { console.log(`[board] ${frames} frames in 30 s, ${(cost / frames).toFixed(1)} ms each`); cost = frames = 0; since = performance.now(); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); unsub(); };
  }, [session]);

  // ---- camera ----
  const toWorld = (sx: number, sy: number): Pt => { const { w, h } = live.current.size, c = view.current.cam; return [c.x + (sx - w / 2) / c.z, c.y + (sy - h / 2) / c.z]; };
  const zoomAt = (k: number, sx?: number, sy?: number) => {
    const v = view.current, c = v.cam, { w, h } = live.current.size, px = sx ?? w / 2, py = sy ?? h / 2, z = Math.max(0.1, Math.min(4, c.z * k)), [wx, wy] = toWorld(px, py);
    c.x = wx - (px - w / 2) / z; c.y = wy - (py - h / 2) / z; c.z = z; v.follow = false; v.dirty = true;
  };
  const pan = (dx: number, dy: number) => { const v = view.current; v.cam.x -= dx / v.cam.z; v.cam.y -= dy / v.cam.z; v.follow = false; v.dirty = true; };
  const showAll = () => { const pages = session.scene().pages, { w, h } = live.current.size; if (pages.length) Object.assign(view.current.cam, fit(union(pages), w, h)); view.current.follow = false; view.current.dirty = true; };
  const follow = () => { view.current.follow = true; view.current.dirty = true; };

  // ---- editing (same rules as the web) ----
  // undo history: a step is kept only when the board really changed (a touch that changed nothing used to add a step,
  // so Undo seemed to do nothing and Redo was wiped). Lessons arriving, a reload, deleting lessons or a new board are
  // not steps: they reset the starting point instead.
  const undoing = useRef(false), base = useRef({ els: all(), pages: session.scene().pages.length });
  useEffect(() => session.subscribe(() => {
    const els = all(), pages = session.scene().pages.length, b = base.current;
    if (session.busy || undoing.current || pages !== b.pages) { base.current = { els, pages }; return; }
    if (els.length === b.els.length && els.every((e, i) => e === b.els[i])) return;
    past.current.push(b.els); future.current = []; if (past.current.length > 100) past.current.shift();
    base.current = { els, pages };
  }), [session]);
  const travel = (from: El[][], to: El[][]) => {
    const now = all(), go = from.pop();
    if (!go) return;
    to.push(now); undoing.current = true; session.edit(go); undoing.current = false; setSel([]);
  };
  const undo = () => travel(past.current, future.current);
  const redo = () => travel(future.current, past.current);
  const update = (fn: (e: El, list: El[]) => El | El[]) => { const list = all(); session.edit(list.flatMap((e) => fn(e, list))); };
  const preview = (fn: (e: El) => El) => { // a drag step: only the render loop sees it
    const g = ghost.current, next = new Map<string, El>();
    for (const e of all()) { const cur = g?.get(e.id) ?? e, r = fn(cur); if (r !== e) next.set(e.id, r); }
    ghost.current = next; view.current.dirty = true;
  };
  const commit = () => { const g = ghost.current; if (!g) return; ghost.current = undefined; if (g.size) session.edit(all().map((e) => g.get(e.id) ?? e)); };
  const withGroup = (e: El) => (e.group ? all().filter((o) => o.group === e.group).map((o) => o.id) : [e.id]);
  function corners(e: El, z: number): Pt[] { const b = box(e), p = 4 / z; return [[b.x1 - p, b.y1 - p], [b.x2 + p, b.y1 - p], [b.x2 + p, b.y2 + p], [b.x1 - p, b.y2 + p]]; }
  const measure = (e: El): El => { // a text shape sized to its words
    const s = e.size ?? 28, rows = (e.text ?? "").split("\n"), css = `${fontWeight(e.font, e.bold)} ${s}px ${FONT_KEYS[e.font ?? "hand"]}`;
    const w = Math.max(10, ...rows.map((r) => measureText(css, r)));
    return { ...e, w, h: rows.length * s * 1.2, x: e.center ? e.x + e.w / 2 - w / 2 : e.x };
  };
  const startEditing = (e: El, cell?: [number, number]) => { setEditing({ id: e.id, cell }); setDraft(cell ? e.cells![cell[0]][cell[1]] : e.text ?? ""); setSel([e.id]); };
  const finishEditing = () => {
    const ed = live.current.editing;
    if (!ed) return;
    update((e) => {
      if (e.id !== ed.id) return e;
      if (ed.cell) return { ...e, cells: e.cells!.map((row, r) => row.map((v, c) => (r === ed.cell![0] && c === ed.cell![1] ? draftRef.current : v))) };
      if (e.type === "text") return draftRef.current.trim() ? measure({ ...e, text: draftRef.current }) : [];
      return { ...e, text: draftRef.current };
    });
    setEditing(undefined);
  };
  const draftRef = useRef(draft); draftRef.current = draft;
  const erase = (p: Pt) => { const gone = pick(all(), p, 12 / view.current.cam.z); if (gone) update((e) => ((gone.group ? e.group === gone.group : e.id === gone.id) ? [] : e)); };
  const doubleTap = (p: Pt) => {
    const { look } = live.current, e = pick(all(), p, 10 / view.current.cam.z);
    if (!e) { const t: El = { ...look, id: newId(), type: "text", x: p[0], y: p[1] - look.size * 0.6, w: 10, h: look.size * 1.2, text: "", seed: 1 }; session.edit([...all(), t]); startEditing(t); return; }
    if (e.type === "table") { const r = Math.min(e.cells!.length - 1, Math.floor(((p[1] - e.y) / e.h) * e.cells!.length)), c = Math.min(e.cells![0].length - 1, Math.floor(((p[0] - e.x) / e.w) * e.cells![0].length)); startEditing(e, [r, c]); return; }
    if (WORDS.has(e.type)) { startEditing(e); }
  };

  // ---- touch ----
  const drag = useRef<Drag | undefined>(undefined);
  const touch = useRef({ origin: { x: 0, y: 0 }, last: [] as { x: number; y: number }[], moved: 0, lastTap: { t: 0, x: 0, y: 0 } });
  const points = (ev: GestureResponderEvent) => { const o = touch.current.origin; return ev.nativeEvent.touches.map((t) => ({ x: t.pageX - o.x, y: t.pageY - o.y })); };
  function down(ev: GestureResponderEvent) {
    const n = ev.nativeEvent, T = touch.current;
    T.origin = { x: n.pageX - n.locationX, y: n.pageY - n.locationY }; // the board's top-left on screen
    T.last = points(ev); T.moved = 0;
    const { tool, sel, look, editable, editing } = live.current, [sx, sy] = [n.locationX, n.locationY];
    setPanel(undefined); // touching the board closes the shapes / style panel
    if (!editable || tool === "hand") { drag.current = { kind: "pan" }; return; }
    if (editing) finishEditing();
    const p = toWorld(sx, sy), z = view.current.cam.z, list = all();
    if (tool === "eraser") { drag.current = { kind: "erase" }; erase(p); return; }
    if (tool === "select") {
      const picked = list.filter((e) => sel.includes(e.id)), one = picked.length === 1 ? picked[0] : undefined;
      const corner = one ? corners(one, z).findIndex(([hx, hy]) => Math.abs(hx - p[0]) < 16 / z && Math.abs(hy - p[1]) < 16 / z) : -1;
      if (one && corner >= 0) { drag.current = { kind: "resize", corner, orig: one }; return; }
      const under = pick(list, p, 10 / z);
      if (!under) { setSel([]); drag.current = { kind: "marquee", start: p, now: p }; return; } // empty board: drag a box to select several (two fingers pan); a tap on a page picks its lesson
      setLessonSel([]);
      const next = sel.includes(under.id) ? sel : withGroup(under);
      setSel(next);       drag.current = { kind: "move", start: p, orig: list.filter((e) => next.includes(e.id)), tied: list.filter((e) => !next.includes(e.id) && ((e.start && next.includes(e.start)) || (e.end && next.includes(e.end)))) };
      return;
    }
        const id = newId(), base: El = { ...look, id, type: tool as Kind, x: p[0], y: p[1], w: 0, h: 0, seed: Math.floor(Math.random() * 1e6) + 1 };
    if (tool === "text") { const e = { ...base, w: 10, h: look.size * 1.2, text: "" }; session.edit([...list, e]); startEditing(e); setTool("select"); return; }
    if (tool === "note") { const e = { ...base, x: p[0] - 100, y: p[1] - 80, w: 200, h: 160, fill: look.fill === "transparent" ? "#fff3a8" : look.fill, text: "" }; session.edit([...list, e]); startEditing(e); setTool("select"); return; }
    if (tool === "table") { const e = { ...base, w: 330, h: 150, cells: [["", "", ""], ["", "", ""], ["", "", ""]] }; session.edit([...list, e]); setSel([id]); setTool("select"); return; }
    session.edit([...list, { ...base, ...(isLine(base) && { points: [[0, 0], [0, 0]] as Pt[] }), ...(tool === "draw" && { points: [[0, 0]] as Pt[] }) }]);
    drag.current = { kind: "create", id, start: p };
  }
  function moveTo(ev: GestureResponderEvent) {
    const T = touch.current, now = points(ev), before = T.last;
    T.last = now;
    if (now.length >= 2 && before.length >= 2) { // two fingers: pinch zoom round the midpoint, and pan with it
      drag.current = undefined;
      const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
      const m0 = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }, m1 = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
      pan(m1.x - m0.x, m1.y - m0.y);
      if (d0 > 0) zoomAt(d1 / d0, m1.x, m1.y);
      return;
    }
    if (now.length !== 1 || before.length !== 1) return;
    T.moved += Math.hypot(now[0].x - before[0].x, now[0].y - before[0].y);
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") { pan(now[0].x - before[0].x, now[0].y - before[0].y); return; }
    const p = toWorld(now[0].x, now[0].y);
    if (d.kind === "erase") { erase(p); return; }
    if (d.kind === "marquee") { d.now = p; marquee.current = [d.start, p]; view.current.dirty = true; return; }
    if (d.kind === "move") {
      const dx = p[0] - d.start[0], dy = p[1] - d.start[1], ids = d.orig.map((o) => o.id);
      preview((e) => { const o = d.orig.find((x) => x.id === e.id); if (o) return move(o, dx, dy); const t = d.tied.find((x) => x.id === e.id); return t ? shiftEnds(t, ids.includes(t.start ?? ""), ids.includes(t.end ?? ""), dx, dy) : e; });
      return;
    }
    if (d.kind === "resize") {
      const o = d.orig, fixed: Pt = [d.corner === 1 || d.corner === 2 ? o.x : o.x + o.w, d.corner >= 2 ? o.y : o.y + o.h];
      preview((e) => (e.id === o.id ? resize(o, Math.min(fixed[0], p[0]), Math.min(fixed[1], p[1]), Math.max(8, Math.abs(p[0] - fixed[0])), Math.max(8, Math.abs(p[1] - fixed[1]))) : e));
      return;
    }
    const { id, start } = d;
    preview((e) => {
      if (e.id !== id) return e;
      if (e.type === "draw") return { ...e, points: [...e.points!, [p[0] - e.x, p[1] - e.y]] };
      if (isLine(e)) return { ...e, points: [[0, 0], [p[0] - start[0], p[1] - start[1]]] };
      const w = p[0] - start[0], h = p[1] - start[1];
      return { ...e, x: Math.min(start[0], start[0] + w), y: Math.min(start[1], start[1] + h), w: Math.abs(w), h: Math.abs(h) };
    });
  }
  // a tap on a page picks its lesson (more taps add or drop lessons, like photos); a tap off the pages drops them
  const pickLesson = ([x, y]: Pt) => {
    const key = session.scene().pages.find((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)?.key;
    setLessonSel((was) => (!key ? [] : was.includes(key) ? was.filter((k) => k !== key) : was.length ? [...was, key] : [key]));
  };
  function up() {
    const d = drag.current, T = touch.current, at = T.last[0]; drag.current = undefined;
    commit();
    if (d?.kind === "marquee") { // everything wholly inside the box, with its group
      const [ax, ay] = d.start, [bx, by] = d.now, x1 = Math.min(ax, bx), x2 = Math.max(ax, bx), y1 = Math.min(ay, by), y2 = Math.max(ay, by);
      if (x2 - x1 > 3 || y2 - y1 > 3) { // a lesson wholly inside is picked as one; its shapes are not listed one by one
        const keys = session.lessons.map((l) => l.key).filter((k) => { const pages = session.scene().pages.filter((p) => p.key === k); return pages.length > 0 && pages.every((p) => p.x >= x1 && p.y >= y1 && p.x + p.w <= x2 && p.y + p.h <= y2); });
        const ofLesson = (id: string) => keys.some((k) => id.startsWith(`${k}p`));
        setLessonSel(keys);
        setSel([...new Set(all().filter((e) => { const b = box(e); return !ofLesson(e.id) && b.x1 >= x1 && b.y1 >= y1 && b.x2 <= x2 && b.y2 <= y2; }).flatMap(withGroup))]);
      } else pickLesson(d.start);
      marquee.current = undefined; view.current.dirty = true;
    }
    if (d?.kind === "pan" && T.moved < 8 && at && live.current.editable) pickLesson(toWorld(at.x, at.y)); // Pan tool: a tap picks a lesson too
    // a tap: two quick ones type in a shape (or make a text); not with the pan tool, which only looks (two taps picking a lesson opened the keyboard)
    if (T.moved < 8 && at) {
      const t = Date.now(), lt = T.lastTap;
      if (t - lt.t < 320 && Math.hypot(at.x - lt.x, at.y - lt.y) < 30 && live.current.editable && d?.kind !== "pan") { T.lastTap = { t: 0, x: 0, y: 0 }; if (d?.kind === "create") update((e) => (e.id === d.id ? [] : e)); doubleTap(toWorld(at.x, at.y)); return; }
      T.lastTap = { t, x: at.x, y: at.y };
    }
    if (d?.kind !== "create") return;
    update((e, list) => {
      if (e.id !== d.id) return e;
      if (isLine(e)) { const f = fitPoints(e), abs = e.points!.map(([px, py]) => [e.x + px, e.y + py] as Pt); return f.w + f.h < 4 ? [] : e.type === "draw" ? f : { ...f, start: tieAt(list, abs[0], e.id)?.id, end: tieAt(list, abs[abs.length - 1], e.id)?.id }; }
      return e.w < 4 && e.h < 4 ? { ...e, x: e.x - 80, y: e.y - 50, w: 160, h: 100 } : e;
    });
    if (live.current.tool !== "draw") { setSel([d.id]); setTool("select"); }
  }
  const handlers = useRef({ down, moveTo, up }); handlers.current = { down, moveTo, up };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => handlers.current.down(e), onPanResponderMove: (e) => handlers.current.moveTo(e),
    onPanResponderRelease: () => handlers.current.up(), onPanResponderTerminate: () => handlers.current.up(),
  }), []);

  // style changes go to the selection and become the default for new shapes
  const restyle = (patch: Partial<Look>) => { setLook((s) => ({ ...s, ...patch })); if (sel.length) { update((e) => (sel.includes(e.id) ? (e.type === "text" && (patch.size || patch.font || patch.bold !== undefined) ? measure({ ...e, ...patch }) : { ...e, ...patch }) : e)); } };
  const layer = (how: "back" | "down" | "up" | "front") => {
    if (!sel.length) return;
        const list = all(), mine = list.filter((e) => sel.includes(e.id)), rest = list.filter((e) => !sel.includes(e.id));
    if (how === "back") return session.edit([...mine, ...rest]);
    if (how === "front") return session.edit([...rest, ...mine]);
    const first = list.findIndex((e) => sel.includes(e.id)), at = Math.max(0, Math.min(rest.length, first + (how === "up" ? 1 : -1)));
    session.edit([...rest.slice(0, at), ...mine, ...rest.slice(at)]);
  };
  const remove = () => {
        if (lessonSel.length) { past.current = []; future.current = []; session.removeLessons(lessonSel); setLessonSel([]); } // ponytail: deleting a lesson is not undoable, so the steps that pointed at it go too
    if (sel.length) session.edit(all().filter((e) => !sel.includes(e.id)));
    setSel([]);
  };
  // the sidebar asked for a lesson: its first page, whole and large (all its pages read too small). A saved project
  // opened with nothing drawing gets its first page the same way, not the default camera that crops a 900-wide page
  const framed = useRef(false);
  useEffect(() => {
    const all = session.scene().pages, pages = focus ? all.filter((p) => p.key === focus.key) : framed.current || session.scene().focus ? [] : all;
    // R3.11 fitAll (the legacy screen): a document without pages (a converted legacy diagram) is shown whole, not at the default camera
    const whole = !pages.length && fitAll && !framed.current && !focus ? extent(session.scene().els) : null;
    if ((!pages.length && !whole) || !size.w) return;
    framed.current = true;
    Object.assign(view.current.cam, fit(whole ?? pages[0], size.w, size.h)); view.current.follow = false; view.current.dirty = true;
  }, [focus?.n, size.w, els.length > 0]);
  const duplicate = () => { const copies = all().filter((e) => sel.includes(e.id)).map((e) => ({ ...move(e, 20, 20), id: newId(), group: e.group && `${e.group}c` })); session.edit([...all(), ...copies]); setSel(copies.map((c) => c.id)); };
  const selected = els.filter((e) => sel.includes(e.id)), word = selected.find((e) => e.type === "text") ?? selected[0];
  const current: Look = word ? { ...word, font: word.font ?? "hand", size: word.size ?? 22 } : look;
  const editingEl = editing && els.find((e) => e.id === editing.id);
  const title = session.scene().pages.at(-1)?.title;

  // V3.03 D1: the whole canvas (top bar) or the selection (its bar) to the share sheet. Viewers may too: nothing is written
  const exporting = useRef(false);
  const download = (ids?: string[]) => {
    const run = (kind: "png" | "pdf") => {
      if (exporting.current) return;
      exporting.current = true;
      shareDrawing((session as CanvasSession).doc, kind, ids).catch((e) => Alert.alert("Download failed", e instanceof Error ? e.message : "The file could not be made.")).finally(() => { exporting.current = false; });
    };
    Alert.alert(ids ? "Download selection" : "Download canvas", ids ? `${ids.length} selected shape${ids.length > 1 ? "s" : ""}` : "Everything on the canvas", [
      { text: "PNG", onPress: () => run("png") }, { text: "PDF", onPress: () => run("pdf") }, { text: "Cancel", style: "cancel" }]);
  };

  const shape = SHAPE_TOOLS.find(([id]) => id === tool);
  const toolIcon = (TOOLS.find(([id]) => id === tool) ?? shape)?.[0] ?? "hand";
  const pick1 = <T,>(v: T, opts: [T, IconName, string][], on: (v: T) => void) => (
    <View style={s.seg}>{opts.map(([o, icon, name]) => <Tap key={String(o)} label={name} selected={v === o} style={[s.segBtn, v === o && s.segOn]} onPress={() => on(o)}><Icon name={icon} size={20} color={v === o ? C.onInverse : C.text} /><Text maxFontSizeMultiplier={1.1} style={[s.segText, v === o && { color: C.onInverse }]}>{name}</Text></Tap>)}</View>
  );
  const words = selected.length ? selected.some((e) => WORDS.has(e.type) || e.type === "table") : ["text", "note", "rect", "ellipse", "diamond", "table"].includes(tool);
  const lines = selected.length ? selected.some((e) => e.type !== "text") : tool !== "text";
  return (
    <View style={s.board}>
      <View style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...responder.panHandlers}>
        <Painter show={show} />
      </View>

      <View pointerEvents="box-none" style={[s.over, { top: top + 4, bottom }]}>
      <View pointerEvents="box-none" style={s.topBar}>
        {onMenu && <Glass small style={s.round} radius={27}><Tap label="Open the sidebar" style={s.roundTap} onPress={onMenu}><Icon name="menu" size={24} /></Tap></Glass>}
        <View style={{ flex: 1 }} />
        {editable && open && (
          <Glass small style={[s.mini, s.undo]} radius={26}>
            <Tap label="Undo" style={s.icon} disabled={!past.current.length} onPress={undo}><Icon name="undo" size={21} /></Tap>
            <Tap label="Redo" style={s.icon} disabled={!future.current.length} onPress={redo}><Icon name="redo" size={21} /></Tap>
          </Glass>
        )}
        {els.length > 0 && !session.busy && <Glass small style={s.round} radius={27}><Tap label="Download canvas" style={s.roundTap} onPress={() => download()}><Icon name="share" size={22} /></Tap></Glass>}
      </View>

      {session.busy ? (
        <Glass style={s.drawing}>
          <View style={[s.live, session.paused && { backgroundColor: C.control }]} />
          <Text maxFontSizeMultiplier={1.1} style={s.drawingText} numberOfLines={1}>{session.paused ? "Paused" : "Drawing"}{title ? ` · ${title}` : ""}</Text>
          <Tap label={session.paused ? "Resume" : "Pause"} style={s.small} onPress={() => session.pause()}><Icon name={session.paused ? "play" : "pause"} size={18} /></Tap>
          <Tap label="Stop" style={s.small} onPress={() => { session.stop(); stopSpeaking(); }}><Icon name="stop" size={16} /></Tap>
        </Glass>
      ) : null}

      {editable && panel && !editing && (
        <Glass strong style={s.sheet} radius={26}>
          <ScrollView contentContainerStyle={s.sheetBody} showsVerticalScrollIndicator={false}>
            <View style={s.sheetHead}>
              <Text maxFontSizeMultiplier={1.1} style={s.sheetTitle}>{panel === "shapes" ? "Shapes" : sel.length ? `Style · ${sel.length} selected` : "Style for new shapes"}</Text>
              <Tap label="Close" style={s.small} onPress={() => setPanel(undefined)}><Icon name="close" size={18} /></Tap>
            </View>
            {panel === "shapes" ? (
              <View style={s.grid}>{SHAPE_TOOLS.map(([id, name]) => (
                <Tap key={id} label={name} selected={tool === id} style={[s.shape, tool === id && s.toolOn]} onPress={() => { setTool(id); setSel([]); setPanel(undefined); }}>
                  <Icon name={id as IconName} size={24} color={tool === id ? C.onInverse : C.text} />
                  <Text maxFontSizeMultiplier={1.1} style={[s.shapeText, tool === id && { color: C.onInverse }]}>{name}</Text>
                </Tap>))}
              </View>
            ) : (
              <>
                <Section title="Stroke"><View style={s.grid}>{STROKES.map((c) => <Swatch key={c} color={c} on={current.stroke === c} onPress={() => restyle({ stroke: c })} />)}</View></Section>
                <Section title="Background"><View style={s.grid}>{FILLS.map((c) => <Swatch key={c} color={c} on={current.fill === c} onPress={() => restyle({ fill: c })} />)}</View></Section>
                {lines && <>
                  <Section title="Line width">{pick1(current.width, [[1, "thin", "Thin"], [2, "thin", "Bold"], [4, "thin", "Extra"]], (width) => restyle({ width }))}</Section>
                  <Section title="Line style">{pick1(current.dash, [["solid", "solid", "Solid"], ["dashed", "dashed", "Dashed"], ["dotted", "dotted", "Dotted"]] as [Style["dash"], IconName, string][], (dash) => restyle({ dash }))}</Section>
                  <Section title="Sloppiness">{pick1(current.rough, [[0, "architect", "Clean"], [1, "artist", "Artist"], [2, "cartoonist", "Sketchy"]] as [Style["rough"], IconName, string][], (rough) => restyle({ rough }))}</Section>
                  <Section title="Edges">{pick1(current.round, [[false, "sharp", "Sharp"], [true, "round", "Round"]], (round) => restyle({ round }))}</Section>
                </>}
                {words && <>
                  <Section title="Font"><View style={s.grid}>{FONTS.map(([f, name]) => <Chip key={f} label={name} on={current.font === f} onPress={() => restyle({ font: f })} />)}</View></Section>
                  <Section title="Text size"><Stepper value={current.size} min={8} max={120} step={current.size < 24 ? 2 : current.size < 48 ? 4 : 8} unit="pt" onChange={(size) => restyle({ size })} /></Section>
                  <Section title="Weight">
                    <View style={s.seg}>{WEIGHTS.map(([wt, name]) => {
                      const on = fontWeight(current.font, current.bold) === wt;
                      return (
                        <Tap key={wt} label={`${name} text`} selected={on} style={[s.segBtn, on && s.segOn]} onPress={() => restyle({ bold: wt })}>
                          <Text maxFontSizeMultiplier={1.1} style={[s.weightAa, { fontWeight: String(wt) as "400" }, on && { color: C.onInverse }]}>Aa</Text>
                          <Text maxFontSizeMultiplier={1.1} style={[s.segText, on && { color: C.onInverse }]}>{name}</Text>
                        </Tap>
                      );
                    })}</View>
                  </Section>
                </>}
                <Section title="Opacity"><Stepper value={current.opacity} min={10} max={100} step={10} unit="%" onChange={(opacity) => restyle({ opacity })} /></Section>
                {sel.length > 0 && <Section title="Layer">{pick1<"back" | "down" | "up" | "front" | "">("", [["back", "toBack", "Back"], ["down", "backward", "Down"], ["up", "forward", "Up"], ["front", "toFront", "Front"]], (how) => how && layer(how))}</Section>}
              </>
            )}
          </ScrollView>
        </Glass>
      )}

      {editable && (sel.length > 0 || lessonSel.length > 0) && !editing && !panel && (
        <Glass style={s.selBar}>
          <Text maxFontSizeMultiplier={1.1} style={s.selText}>{[lessonSel.length && `${lessonSel.length} lesson${lessonSel.length > 1 ? "s" : ""}`, sel.length && `${sel.length} shape${sel.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}</Text>
          {lessonSel.length > 0 && <Tap label="Play the picked lessons" style={s.small} onPress={() => void session.replay(lessonSel)}><Icon name="play" size={20} /></Tap>}
          {sel.length > 0 && !lessonSel.length && <Tap label="Style" style={s.small} onPress={() => setPanel("style")}><Icon name="palette" size={20} /></Tap>}
          {sel.length > 0 && !lessonSel.length && <Tap label="Duplicate" style={s.small} onPress={duplicate}><Icon name="copy" size={20} /></Tap>}
          {sel.length > 0 && !lessonSel.length && <Tap label="Download selection" style={s.small} onPress={() => download(sel)}><Icon name="share" size={20} /></Tap>}
          <Tap label="Delete" style={s.small} onPress={remove}><Icon name="trash" size={20} color={C.error} /></Tap>
        </Glass>
      )}

      {editable && (open ? (
        <Glass style={s.dock} radius={28}>
          {TOOLS.map(([id, name]) => (
            <Tap key={id} label={name} selected={tool === id} style={[s.tool, tool === id && s.toolOn]} onPress={() => { setTool(id); setPanel(undefined); if (id !== "select") setSel([]); }}>
              <Icon name={id as IconName} color={tool === id ? C.onInverse : C.text} />
            </Tap>
          ))}
          <Tap label="Shapes" selected={panel === "shapes" || !!shape} style={[s.tool, shape && s.toolOn, panel === "shapes" && !shape && s.toolOpen]} onPress={() => setPanel(panel === "shapes" ? undefined : "shapes")}>
            <Icon name={(shape?.[0] ?? "rect") as IconName} color={shape ? C.onInverse : C.text} />
          </Tap>
          <Tap label="Style" selected={panel === "style"} style={[s.tool, panel === "style" && s.toolOpen]} onPress={() => setPanel(panel === "style" ? undefined : "style")}>
            <Icon name="palette" />
          </Tap>
          <Tap label="Hide tools" style={s.fold} onPress={() => { setOpen(false); setPanel(undefined); }}><Icon name="chevronDown" size={18} color={C.muted} /></Tap>
        </Glass>
      ) : (
        <Glass style={s.fab} radius={30}>
          <Tap label="Show tools" style={s.fabTap} onPress={() => setOpen(true)}><Icon name={toolIcon as IconName} size={24} /></Tap>
        </Glass>
      ))}

      {editingEl && (
        <Glass strong style={s.textbox}>
          <TextInput style={s.input} autoFocus multiline value={draft} onChangeText={setDraft} placeholder="Type here…" placeholderTextColor={C.muted} accessibilityLabel="Text in the shape" />
          <Tap label="Done typing" style={s.done} onPress={finishEditing}><Text style={s.doneText}>Done</Text></Tap>
        </Glass>
      )}
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 8 }}><Text maxFontSizeMultiplier={1.1} style={s.h}>{title}</Text>{children}</View>;
}
// a number you can step or type: text size 8-120, opacity 10-100%
function Stepper({ value, min, max, step, unit = "", onChange }: { value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  const [typed, setTyped] = useState<string>();
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  return (
    <View style={s.stepper}>
      <Tap label="Smaller" style={s.small} onPress={() => onChange(clamp(value - step))}><Icon name="minus" size={18} /></Tap>
      <TextInput style={s.stepValue} keyboardType="number-pad" maxLength={3} value={typed ?? `${value}`} onChangeText={setTyped} onEndEditing={() => { if (typed && Number(typed)) onChange(clamp(Number(typed))); setTyped(undefined); }} accessibilityLabel="Value" />
      {!!unit && <Text style={s.unit}>{unit}</Text>}
      <Tap label="Bigger" style={s.small} onPress={() => onChange(clamp(value + step))}><Icon name="plus" size={18} /></Tap>
    </View>
  );
}

// the only part that re-renders every frame: the board picture
function Painter({ show }: { show: React.RefObject<(p: SkPicture) => void> }) {
  const [pic, setPic] = useState<SkPicture | null>(null);
  show.current = setPic;
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">{pic && <Picture picture={pic} />}</Canvas>;
}
const Chip = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => (
  <Tap label={label} selected={on} style={[s.chip, on && s.chipOn]} onPress={onPress}><Text style={[s.chipText, on && { color: C.onInverse }]}>{label}</Text></Tap>
);
const Swatch = ({ color, on, onPress }: { color: string; on: boolean; onPress: () => void }) => (
  <Tap label={`Colour ${color === "transparent" ? "none" : color}`} selected={on} style={s.swatchTap} onPress={onPress}>
    <View style={[s.swatch, { backgroundColor: color === "transparent" ? "#fff" : color }, color === "transparent" && s.clear, on && s.swatchOn]} />
  </Tap>
);

const s = themed(() => StyleSheet.create({
  board: { flex: 1, backgroundColor: isDark() ? "#121212" : "#fff", overflow: "hidden" },
  over: { position: "absolute", left: 0, right: 0 },
  topBar: { position: "absolute", top: 0, left: 14, right: 14, flexDirection: "row", alignItems: "center", gap: 8 }, // the app's Chat | Canvas switch sits in the middle
  round: { width: 54, height: 54 },
  roundTap: { width: 54, height: 54, borderRadius: 27 },
  mini: { flexDirection: "row", alignItems: "center", padding: 2 },
  undo: { position: "absolute", right: 0, top: 62 }, // under the switch's row
  icon: { width: 46, height: 46, minWidth: 46, minHeight: 46, borderRadius: 23 },
  pctOnly: { flexDirection: "row", gap: 2, height: 38, minHeight: 38, paddingLeft: 12, paddingRight: 8, borderRadius: 19 },
  foldTop: { width: 26, minWidth: 26, height: 38, minHeight: 38 },
  small: { width: 46, height: 46, minWidth: 46, minHeight: 46 },
  pctTap: { minWidth: 46, height: 38, minHeight: 38 },
  pct: { color: C.text, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  dock: { position: "absolute", bottom: 12, alignSelf: "center", flexDirection: "row", alignItems: "center", padding: 5, gap: 1 },
  tool: { width: 44, height: 50, minWidth: 44, borderRadius: 17 },
  toolOn: { backgroundColor: C.inverse },
  toolOpen: { backgroundColor: C.tint },
  fold: { width: 30, minWidth: 30, height: 46 },
  fab: { position: "absolute", right: 14, bottom: 14, width: 60, height: 60 },
  fabTap: { width: 60, height: 60, borderRadius: 30 },
  sheet: { position: "absolute", left: 10, right: 10, bottom: 76, maxHeight: "62%" },
  sheetBody: { padding: 16, gap: 16 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: -6 },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: C.text },
  h: { fontSize: 11, fontWeight: "700", color: C.muted, letterSpacing: 0.7, textTransform: "uppercase" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  seg: { flexDirection: "row", padding: 3, gap: 3, borderRadius: 16, backgroundColor: C.tint },
  segBtn: { flex: 1, height: 52, gap: 2, borderRadius: 13 },
  segOn: { backgroundColor: C.inverse },
  segText: { fontSize: 11, fontWeight: "700", color: C.text },
  shape: { width: "31%", height: 72, gap: 6, borderRadius: 16, backgroundColor: C.tint },
  shapeText: { fontSize: 12, fontWeight: "600", color: C.text },
  chip: { minWidth: 44, height: 40, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.tint },
  chipOn: { backgroundColor: C.inverse },
  chipText: { color: C.text, fontSize: 13, fontWeight: "600" },
  swatchTap: { width: 44, height: 44 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: "rgba(23,36,84,0.15)" },
  swatchOn: { borderWidth: 3, borderColor: C.learning },
  clear: { borderStyle: "dashed", borderColor: C.control },
  stepper: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", padding: 3, borderRadius: 16, backgroundColor: C.tint },
  stepValue: { minWidth: 52, height: 40, textAlign: "center", fontSize: 17, fontWeight: "700", color: C.text, fontVariant: ["tabular-nums"] },
  unit: { color: C.muted, fontWeight: "700", marginLeft: -6, marginRight: 4 },
  weightAa: { fontSize: 18, color: C.text },
  selBar: { position: "absolute", bottom: 78, alignSelf: "center", flexDirection: "row", alignItems: "center", paddingLeft: 14, padding: 3 },
  selText: { color: C.text, fontSize: 13, fontWeight: "700", marginRight: 4 },
  drawing: { position: "absolute", bottom: 14, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "92%", paddingLeft: 16, paddingRight: 3, height: 46 },
  hint: { fontSize: 13, color: C.muted, marginTop: -4 },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { alignItems: "stretch", justifyContent: "flex-start", gap: 6, borderRadius: 14 },
  thumb: { borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: "transparent" },
  thumbOn: { borderColor: SELECT },
  checkCorner: { position: "absolute", top: 8, right: 8, backgroundColor: "rgba(255,255,255,0.85)", borderColor: "#fff" },
  lessonText: { fontSize: 13, fontWeight: "600", color: C.text, paddingHorizontal: 2 },
  textBtn: { minHeight: 36, height: 36, paddingHorizontal: 6 },
  textBtnText: { color: C.learning, fontSize: 14, fontWeight: "700" },
  deleteBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.errorSoft },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: C.control, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: SELECT, borderColor: "#fff" },
  playBtn: { flex: 1, flexDirection: "row", gap: 8, height: 44, borderRadius: 22, backgroundColor: C.action },
  playText: { color: C.onAction, fontSize: 15, fontWeight: "700" },
  live: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.indicator },
  drawingText: { color: C.text, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  textbox: { position: "absolute", left: 10, right: 10, bottom: 78, flexDirection: "row", alignItems: "flex-end", gap: 6, padding: 6 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 10, paddingTop: 12, fontSize: 16, color: C.text },
  done: { paddingHorizontal: 18, backgroundColor: C.inverse, borderRadius: 16 },
  doneText: { color: C.onInverse, fontWeight: "700", fontSize: 15 },
}));
