// The Studio on a phone (UI-21 V02): the web Creator Studio's story preview, storyboard, inspector and AI editing
// (UI-19), laid out with this app's own parts: an iOS sheet like History, rounded cards, chips and pill buttons. The
// edit state is the web's own hook (canvas-react useStudioEdit), so scope, settle, plan, stage, Apply (one history
// entry, one save), Cancel, Revalidate and the loss confirmation behave exactly as on the web. Nothing is applied
// until Apply; the preview is drawn from the staged document only. Viewer: watch and play only.
// ponytail: no narration in the phone preview, and captions only in clip stories (V3.06); add with the voice work.
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Modal, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent, type ScrollViewInstance, type TextInputInstance } from "react-native";
import { Canvas, ClipOp, PaintStyle, Picture, Skia, type SkCanvas } from "@shopify/react-native-skia";
import { APPEAR, FILLS, clipView, colourName, STROKES, drawClip, drawEl, drawFlow, enterSeconds, filmOf, lookAt, mustConfirm, pick, sceneIndexAt, scenesOf, storiesOf,
  type AnyCanvasDocument, type CanvasSession, type El, type ExportFile, type Film, type Loss, type Op, type SceneInfo, type Scope } from "@nx-learning/canvas-core";
import { EDIT_TEXT, LOSS_TEXT, changeCount, holdNotes, lossLabel, lossProperty, objectName, two, useStudioEdit, type PlanEdit, type ScopeChoice, type StudioEditState } from "@nx-learning/canvas-react";
import type { BoardState } from "@nx-learning/canvas-sync";
import { backdrop, skiaPen, skiaSurface } from "./skia-surface.ts";
import { nativeExport, shareFile } from "./export.ts";
import { haptic } from "./haptics.ts";
import { C, themed } from "./theme.ts";
import { Icon, Tap, Toggle } from "./ui.tsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type Notice = { text: string; error?: boolean; actions?: { label: string; run: () => void }[] };
type Props = { session: CanvasSession; writable: boolean; saving: BoardState; notice?: Notice; planEdit?: PlanEdit; onClose: () => void };

// ---- drawing: one frame of a story at time t, fitted into w x h (the web's drawFilm, without captions) ----
const camOf = (f: Film, t: number, w: number, h: number) => { if (f.clip !== undefined) return clipView(f, t, w, h); const r = lookAt(f, t), z = Math.min((w - 12) / r.w, (h - 12) / r.h); return { r, z, ox: w / 2 - (r.x + r.w / 2) * z, oy: h / 2 - (r.y + r.h / 2) * z }; };
function drawFrame(cv: SkCanvas, f: Film, t: number, w: number, h: number, selected: string[] = [], captions = true) {
  const { r, z, ox, oy } = camOf(f, t, w, h);
  const ring = Skia.Paint(); ring.setStyle(PaintStyle.Stroke); ring.setStrokeWidth(2 / z); ring.setColor(Skia.Color("#2463eb"));
  const rings = () => { for (const e of f.els) if (selected.includes(e.id)) cv.drawRect(Skia.XYWHRect(Math.min(e.x, e.x + e.w) - 4 / z, Math.min(e.y, e.y + e.h) - 4 / z, Math.abs(e.w) + 8 / z, Math.abs(e.h) + 8 / z), ring); };
  if (f.clip !== undefined) { drawClip(skiaSurface(cv), f, t, w, h, skiaPen, captions); cv.save(); cv.translate(ox, oy); cv.scale(z, z); rings(); cv.restore(); return; } // the web's own painter
  const here = f.pages.find((p) => p.x === r.x && p.y === r.y) ?? f.pages[0];
  const paper = here?.paper ?? "#fbfaf7", fill = Skia.Paint();
  fill.setColor(Skia.Color(paper)); cv.drawRect(Skia.XYWHRect(0, 0, w, h), fill);
  if (here?.glow || here?.wash) backdrop(cv, { x: 0, y: 0, w, h }, paper, (here.glow ?? here.wash) as string, f.pages.indexOf(here), t, !here.glow);
  cv.save(); cv.translate(ox, oy); cv.scale(z, z);
  cv.clipRect(Skia.XYWHRect(r.x - 20, r.y - 20, r.w + 40, r.h + 40), ClipOp.Intersect, true);
  const ctx = skiaSurface(cv);
  for (const e of f.els) { // the web's shapes(): each shape makes its entrance from the moment it is born
    const b = f.born.get(e.id);
    if (b === undefined || b > t) continue;
    const k = Math.min(1, Math.max(0, (t - b) / (e.enter ? enterSeconds(e) : APPEAR)));
    if (k > 0) drawEl(ctx, e, skiaPen, e.enter ? k : 1 - (1 - k) ** 3, t - b);
    if (k >= 1) drawFlow(ctx, e, t);
  }
  rings();
  cv.restore();
}
function Frame({ film, t, w, h, selected, captions }: { film: Film; t: number; w: number; h: number; selected?: string[]; captions?: boolean }) {
  const pic = useMemo(() => { const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, w, h)); drawFrame(cv, film, t, w, h, selected, captions); return rec.finishRecordingAsPicture(); }, [film, t, w, h, selected, captions]);
  return <Canvas style={{ width: w, height: h }} pointerEvents="none"><Picture picture={pic} /></Canvas>;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const secs = (s: number) => `${Math.round(s * 10) / 10} s`;
const COLOUR = /^#[0-9a-f]{6}$/i;
const shown = (l: Loss, v: unknown) => v === null || v === undefined ? "removed" : lossProperty(l) === "durationMs" && typeof v === "number" ? `${v / 1000} s`
  : typeof v === "string" && COLOUR.test(v) ? colourName(v) : typeof v === "string" ? (v.length > 30 ? `${v.slice(0, 29)}…` : v) : typeof v === "number" ? String(v) : "custom";

export const saveLabel = (state: BoardState) => state.status === "saving" ? "Saving…" : state.status === "conflict" ? "Changed elsewhere" : state.status === "rejected" || state.status === "error" ? "Not saved" : state.unsafe ? "Unsaved" : "Saved";

export default function Studio({ session, writable, saving, notice, planEdit, onClose }: Props) {
  const { width } = useWindowDimensions(), W = Math.min(width, 700) - 32;
  const doc = session.doc, stories = useMemo(() => storiesOf(doc), [doc]);
  const [picked, setPicked] = useState<string>();
  const key = stories.some((s) => s.key === picked) ? picked : stories.at(-1)?.key;
  const baseFilm = useMemo(() => (key ? filmOf(doc, key) : undefined), [doc, key]);
  const baseScenes = useMemo(() => (key ? scenesOf(doc, key, baseFilm) : []), [doc, key, baseFilm]);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false), [still, setStill] = useState(true); // still: a picked scene shows whole, until play or scrub
  const [selection, setSelection] = useState<string[]>([]), [menu, setMenu] = useState<SceneInfo | null>(null);
  const edit = useStudioEdit<TextInputInstance>({ session, storyKey: key, scenes: baseScenes, current: baseScenes[sceneIndexAt(baseScenes, t)]?.id, selection, planEdit: writable ? planEdit : undefined });
  const after = edit.staged && edit.view === "after" && edit.stage !== "applying" ? edit.staged.preview : doc;
  const film = useMemo(() => (after === doc ? baseFilm : key ? filmOf(after, key) : undefined), [after, doc, baseFilm, key]);
  const scenes = useMemo(() => (after === doc ? baseScenes : key ? scenesOf(after, key, film) : []), [after, doc, baseScenes, key, film]);
  const duration = film?.duration ?? 0, current = sceneIndexAt(scenes, t), scene = scenes[current];
  const locked = edit.stage !== "none";
  const drawn = still && scene && !playing ? Math.max(t, scene.end > scene.start ? scene.end - 0.05 : scene.start) : t;

  // playback (the web's: a new story starts at 0, a changed document stops it)
  const tNow = useRef(t); tNow.current = t;
  const scroll = useRef<ScrollViewInstance>(null);
  // the edit card is the last thing in the sheet: once the keyboard is up, bring it (and Preview) into view
  const reveal = () => { const sub = Keyboard.addListener("keyboardDidShow", () => { sub.remove(); scroll.current?.scrollToEnd(); }); };
  useEffect(() => { setPlaying(false); setT(0); setStill(true); setSelection([]); }, [key]);
  useEffect(() => { setPlaying(false); setT((x) => Math.min(x, film?.duration ?? 0)); }, [film]);
  useEffect(() => { if (locked) setPlaying(false); }, [locked]);
  // closing the Studio closes its preview (the board stays read-only while one is open); an Apply already saving finishes
  useEffect(() => () => { if (session.stageState === "staged" || session.stageState === "stale") session.cancelStaged(); }, [session]);
  // a new preview: show the first scene it changes
  const digest = edit.staged?.lossDigest;
  useEffect(() => { const sc = edit.staged?.authorised.scope; const id = sc && !("story" in sc) ? sc.scenes[0] : edit.staged?.report.changed.scenes[0]; goTo(scenes.find((x) => x.id === id)); }, [digest]);
  // V3.01 LI-3 (spec 03 §3): one haptic per result: a preview ready (a warning when it would lose a change), Apply saved or not
  useEffect(() => { if (edit.staged) haptic(mustConfirm(edit.staged.report.losses) ? "studio.previewLosses" : "studio.preview"); }, [digest]);
  const applied = edit.busy.kind === "done" ? (edit.busy.saved ? "saved" : "failed") : "";
  useEffect(() => { if (applied) haptic(applied === "saved" ? "studio.applySaved" : "studio.applyFailed"); }, [applied]);
  useEffect(() => {
    if (!playing || !film) return;
    let raf = 0; const t0 = performance.now() - tNow.current * 1000;
    const tick = () => { const now = (performance.now() - t0) / 1000; if (now >= film.duration) { setT(film.duration); setPlaying(false); return; } setT(now); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, film]);
  const seek = (to: number) => { setPlaying(false); setStill(false); setT(Math.max(0, Math.min(duration, to))); };
  const toggle = () => { if (!film) return; setStill(false); if (playing) return setPlaying(false); if (t >= duration - 0.05) setT(0); setPlaying(true); };
  const goTo = (s?: SceneInfo) => { if (!s) return; seek(s.start + Math.min(0.01, s.end - s.start)); setStill(true); };

  // the stage: the scene's shape, at most 300 pt tall; a tap picks an object of the scene shown
  // (a clip fills its frame, so it gets a taller stage in the story's own shape)
  const fr = scene?.frame, clip = film?.clip !== undefined, H = fr ? Math.min(clip ? 460 : 300, Math.round((W * fr.h) / fr.w)) : 220, FW = fr && clip ? Math.min(W, Math.round((H * fr.w) / fr.h)) : W;
  const tap = (ev: GestureResponderEvent) => {
    if (!film || locked) return;
    const { r, z, ox, oy } = camOf(film, drawn, FW, H), p: [number, number] = [(ev.nativeEvent.locationX - ox) / z, (ev.nativeEvent.locationY - oy) / z];
    const visible = film.els.filter((e) => { const b = film.born.get(e.id); return b !== undefined && b <= drawn && e.x < r.x + r.w && e.x + e.w > r.x && e.y < r.y + r.h && e.y + e.h > r.y; });
    const e = pick(visible as El[], p, 10 / z);
    setSelection(e ? [e.id] : []);
  };
  const selected = selection.map((id) => doc.elements.find((e) => e.id === id)).filter(Boolean) as El[];
  // the inspector's own change: the member's edit on the board (recorded as theirs, so an AI edit that replaces it asks first)
  const restyle = (patch: Partial<El>) => { session.checkpoint(); session.edit(session.scene().els.map((e) => (selection.includes(e.id) ? { ...e, ...patch } : e))); }; // checkpoint: one undo step

  const story = stories.find((s) => s.key === key);
  const bad = saving.status === "conflict" || saving.status === "rejected" || saving.status === "error";
  // an AI preview that is not applied is not on the saved canvas: the header says so instead of "Saved" (web: "● Preview not applied")
  const previewing = !bad && saving.status !== "saving" && (edit.stage === "staged" || edit.stage === "stale");
  const label = previewing ? "Not applied" : saveLabel(saving);
  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Tap label="Close the Studio" style={s.close} onPress={onClose}><Icon name="close" size={22} color={C.text} width={2} /></Tap>
        <View style={{ alignItems: "center", flex: 1 }}><Text style={s.big}>Studio</Text><Text style={s.muted} numberOfLines={1}>{story?.title ?? "No story yet"}</Text></View>
        <View style={[s.save, bad ? { backgroundColor: C.errorSoft } : null]} accessibilityLabel={`Save status: ${label}`}>
          {saving.status === "saving" ? <ActivityIndicator size="small" /> : previewing ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.sun }} />
            : <Icon name={bad ? "alert" : "check"} size={14} color={bad ? C.error : C.mint} width={2.2} />}
          <Text style={s.saveText}>{label}</Text>
        </View>
      </View>
      {!story || !film ? <View style={s.empty}><Text style={s.name}>No story yet</Text><Text style={s.muted}>Ask in the chat for a story. Its scenes show up here to play and edit.</Text></View> :
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 60 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {notice && <View style={s.card} accessibilityRole="alert"><Text style={[s.muted, notice.error && { color: C.error }]}>{notice.text}</Text>
          {notice.actions && <View style={s.row}>{notice.actions.map((a) => <Tap key={a.label} label={a.label} style={s.btn} onPress={a.run}><Text style={s.btnText}>{a.label}</Text></Tap>)}</View>}</View>}
        {stories.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {stories.map((x) => <Tap key={x.key} label={`Story ${x.title}`} selected={x.key === key} disabled={locked} style={[s.chip, x.key === key && s.chipOn]} onPress={() => setPicked(x.key)}><Text style={[s.chipText, x.key === key && { color: C.onInverse }]} numberOfLines={1}>{x.title}</Text></Tap>)}
        </ScrollView>}

        {/* the stage, and its playback */}
        <View style={s.stage} onStartShouldSetResponder={() => true} onResponderRelease={tap} accessibilityLabel="Story preview. Tap an object to select it.">
          <Frame film={film} t={drawn} w={FW} h={H} selected={selection} />
          {edit.staged && edit.stage !== "applying" && <View style={s.tag}><Text style={s.tagText}>{edit.view === "after" ? "Preview · After" : "Before"}</Text></View>}
        </View>
        <Scrub t={t} duration={duration} scenes={scenes} onSeek={seek} />
        <View style={s.controls}>
          <Tap label="Previous scene" style={s.round} disabled={current <= 0} onPress={() => goTo(scenes[current - 1])}><Icon name="chevronLeft" size={22} color={current <= 0 ? C.control : C.text} /></Tap>
          <Tap label={playing ? "Pause" : "Play"} style={[s.round, s.play]} onPress={toggle}><Icon name={playing ? "pause" : "play"} size={22} color={C.onInverse} fill={playing ? undefined : C.onInverse} width={playing ? 2.4 : 1.7} /></Tap>
          <Tap label="Next scene" style={s.round} disabled={current >= scenes.length - 1} onPress={() => goTo(scenes[current + 1])}><Icon name="chevronRight" size={22} color={current >= scenes.length - 1 ? C.control : C.text} /></Tap>
          <Text style={s.time} numberOfLines={1}>{clock(t)} / {clock(duration)}</Text>
          {writable && <>
            <Tap label="Undo" style={s.round} disabled={locked || !session.history.canUndo} onPress={() => session.undo()}><Icon name="undo" size={20} color={locked ? C.control : C.text} /></Tap>
            <Tap label="Redo" style={s.round} disabled={locked || !session.history.canRedo} onPress={() => session.redo()}><Icon name="redo" size={20} color={locked ? C.control : C.text} /></Tap>
          </>}
        </View>

        <SaveVideo key={key} title={story.title} film={() => filmOf(session.doc, story.key) as Film} aspect={fr ? fr.w / fr.h : 1} />

        {writable && <Banner edit={edit} before={doc} />}

        {/* the storyboard */}
        <View style={s.rowBetween}><Text style={s.h}>Scenes · {scenes.length}</Text><Text style={s.muted}>{secs(duration)}</Text></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {scenes.map((x) => {
            const th = Math.min(120, Math.round((132 * x.frame.h) / x.frame.w)), tw = clip ? Math.round((th * x.frame.w) / x.frame.h) : 132, on = x.index === current;
            return <View key={x.id} style={[s.thumb, on && s.thumbOn]}>
              <Tap label={`Scene ${two(x.index)}: ${x.title}`} selected={on} style={{ alignItems: "stretch", gap: 6 }} onPress={() => goTo(x)}>
                <View style={{ borderRadius: 10, overflow: "hidden", alignSelf: "center" }}><Frame film={film} t={x.end > x.start ? x.end - 0.05 : x.start} w={tw} h={th} captions={false} /></View>
                <Text style={s.thumbTitle} numberOfLines={1}><Text style={{ color: C.muted }}>{two(x.index)} </Text>{x.title}</Text>
                <Text style={s.muted}>{secs(x.effective)}{x.requestedMs !== undefined ? " · set" : ""}</Text>
              </Tap>
              {writable && <Tap label={`Scene ${two(x.index)} actions`} disabled={locked} style={s.more} onPress={() => setMenu(x)}><Icon name="more" size={20} color={locked ? C.control : C.text} width={3} /></Tap>}
            </View>;
          })}
        </ScrollView>

        {/* the inspector: the object picked on the stage */}
        {selected.length > 0 && <View style={s.card}>
          <View style={s.rowBetween}><Text style={s.h}>Inspector</Text><Tap label="Clear the selection" style={s.btnSmall} onPress={() => setSelection([])}><Text style={s.btnText}>Done</Text></Tap></View>
          <Text style={s.name}>{objectName(doc, scenes, selected[0].id, key)}</Text>
          <Text style={s.muted}>{selected[0].type} · scene {two(current)}{(selected[0] as { edited?: unknown }).edited ? " · changed by you" : ""}</Text>
          {writable && <>
            <Text style={s.label}>Stroke</Text>
            <View style={s.row}>{STROKES.map((c) => <Swatch key={c} color={c} on={selected[0].stroke === c} disabled={locked} onPress={() => restyle({ stroke: c })} />)}</View>
            <Text style={s.label}>Background</Text>
            <View style={s.row}>{FILLS.map((c) => <Swatch key={c} color={c} on={selected[0].fill === c} disabled={locked} onPress={() => restyle({ fill: c })} />)}</View>
          </>}
        </View>}

        {writable ? <EditCard edit={edit} onFocus={reveal} selectionName={selected[0] && objectName(doc, scenes, selected[0].id, key)} /> : <Text style={s.muted}>View only: you can watch and play stories.</Text>}
      </ScrollView>}
      {writable && <Actions edit={edit} />}
      {/* stays mounted, toggled by visible: unmounting a presented Modal can leave iOS unable to present the next sheet */}
      <Modal transparent animationType="slide" visible={!!menu} onRequestClose={() => setMenu(null)}>
        {menu && <SceneMenu edit={edit} scene={menu} count={scenes.length} onClose={() => setMenu(null)}
          onInsert={() => { edit.setChoice("story"); edit.setInstruction(`Insert a scene after scene ${two(menu.index)} that `); setTimeout(() => edit.input.current?.focus(), 300); }} />}
      </Modal>
    </View>
  );
}

/** Cancel and Apply (or Revalidate) stay pinned under the Studio while a preview is open, however far the losses run. */
function Actions({ edit }: { edit: StudioEditState<TextInputInstance> }) {
  const insets = useSafeAreaInsets();
  const st = edit.staged, stale = edit.stage === "stale";
  if (!st || edit.stage === "applying") return null;
  const needsTick = mustConfirm(st.report.losses) && edit.confirmed !== st.lossDigest;
  return <View style={[s.actions, { paddingBottom: Math.max(insets.bottom, 12) }]}>
    <Text style={[s.muted, { flex: 1 }]} numberOfLines={2}>{stale ? "The canvas changed: revalidate first." : needsTick ? "Tick the confirmation above to apply." : "Not applied yet."}</Text>
    <Tap label="Cancel the preview" style={s.btn} onPress={edit.cancel}><Text style={s.btnText}>Cancel</Text></Tap>
    {stale ? <Tap label="Revalidate" style={[s.btn, s.primary]} onPress={() => void edit.revalidate()}><Text style={[s.btnText, { color: C.onAction }]}>Revalidate</Text></Tap>
      : <Tap label="Apply" disabled={needsTick} style={[s.btn, s.primary, needsTick && { opacity: 0.45 }]} onPress={() => void edit.apply()}><Text style={[s.btnText, { color: C.onAction }]}>Apply</Text></Tap>}
  </View>;
}

/** The story as an MP4 in its own shape, then the share sheet (Save Video, AirDrop, Files). As saved: an AI preview is not in it. */
function SaveVideo({ title, film, aspect }: { title: string; film: () => Film; aspect: number }) {
  const [share, setShare] = useState<number>(), [error, setError] = useState(""), [file, setFile] = useState<ExportFile>(), abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const send = (f: ExportFile) => shareFile(f).catch(() => setError("The video could not be shared. Try again."));
  const run = async () => {
    const mine = (abort.current = new AbortController()), [x, y] = aspect > 1.2 ? [16, 9] : aspect < 0.8 ? [9, 16] : [1, 1], long = 1080 * Math.max(x / y, y / x);
    setError(""); setFile(undefined); setShare(0);
    try {
      const made = await nativeExport({ title, film }, { kind: "mp4", width: x > y ? long : 1080, height: y > x ? long : 1080, fps: 30, quality: "high", captions: true, watermark: true, ratio: [x, y], res: 1080 }, (v) => { if (!mine.signal.aborted) setShare(v); }, mine.signal);
      if (made.file && !mine.signal.aborted) { setFile(made.file); void send(made.file); }
    } catch (e) { if (!mine.signal.aborted) setError(`The video was not made: ${e instanceof Error ? e.message : "try again."}`); }
    if (!mine.signal.aborted) setShare(undefined);
  };
  const busy = share !== undefined;
  return <View style={{ gap: 6 }}>
    <View style={s.row}>
      <Tap label={busy ? "Making the video" : file ? "Share the video" : "Save as video"} disabled={busy} style={[s.btn, { flex: 1 }]} onPress={() => (file ? void send(file) : void run())}><Text style={s.btnText}>{busy ? `Making the video… ${Math.floor(share * 100)}%` : file ? "Share the video" : "Save as video"}</Text></Tap>
      {busy && <Tap label="Stop making the video" style={s.btn} onPress={() => { abort.current?.abort(); setShare(undefined); }}><Text style={s.btnText}>Stop</Text></Tap>}
    </View>
    {busy && <Text style={s.muted}>Keep the app open until it is ready.</Text>}
    {!!error && <Text style={[s.muted, { color: C.error }]} accessibilityRole="alert">{error}</Text>}
  </View>;
}

function Scrub({ t, duration, scenes, onSeek }: { t: number; duration: number; scenes: SceneInfo[]; onSeek: (t: number) => void }) {
  const w = useRef(1);
  const at = (ev: GestureResponderEvent) => onSeek((ev.nativeEvent.locationX / w.current) * duration);
  return <View style={s.track} onLayout={(e) => { w.current = e.nativeEvent.layout.width || 1; }} accessibilityRole="adjustable" accessibilityLabel="Playhead"
    onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={at} onResponderMove={at}>
    <View style={s.rail} />
    {scenes.map((x) => <View key={x.id} style={[s.tick, { left: `${duration ? (x.start / duration) * 100 : 0}%` }]} />)}
    <View style={[s.fill, { width: `${duration ? (t / duration) * 100 : 0}%` }]} />
  </View>;
}

const Swatch = ({ color, on, disabled, onPress }: { color: string; on: boolean; disabled?: boolean; onPress: () => void }) => (
  <Tap label={`Colour ${color === "transparent" ? "none" : color}`} selected={on} disabled={disabled} style={[s.swatch, on && s.swatchOn]} onPress={onPress}>
    <View style={[s.dot, { backgroundColor: color === "transparent" ? C.surface : color }, color === "transparent" && { borderWidth: 1, borderColor: C.line }]} />
  </Tap>
);

/** The edit command: scope chips, one instruction, Preview edit, and the settling / planning / refused states. */
function EditCard({ edit, selectionName, onFocus }: { edit: StudioEditState<TextInputInstance>; selectionName?: string; onFocus?: () => void }) {
  const { busy, stage, choice } = edit, current = edit.scenes.find((x) => x.id === edit.current);
  const blocked = busy.kind === "settling" || busy.kind === "planning" || stage !== "none";
  if (!edit.format2) return null; // a story in the older format cannot be edited by AI: no box that does nothing (as the web)
  const scope = (c: ScopeChoice, label: string, off = false) => <Tap key={c} label={label} selected={choice === c} disabled={off || blocked} style={[s.chip, choice === c && s.chipOn, (off || blocked) && { opacity: 0.45 }]} onPress={() => edit.setChoice(c)}>
    <Text style={[s.chipText, choice === c && { color: C.onInverse }]} numberOfLines={1}>{label}</Text></Tap>;
  return <View style={s.card}>
    <View style={[s.row, { alignItems: "center" }]}><Icon name="compose" size={18} color={C.indicator} /><Text style={s.h}>{EDIT_TEXT.title}</Text></View>
    <View style={[s.row, { flexWrap: "wrap" }]}>
      {scope("selection", `Selection${edit.hasSelection && selectionName ? ` · ${selectionName}` : ""}`, !edit.hasSelection)}
      {scope("scene", current ? `Scene ${two(current.index)}` : "Scene", !current)}
      {scope("story", "Whole story")}
    </View>
    {choice === "story" && <Text style={[s.muted, { color: C.sun }]}>{EDIT_TEXT.storyWarn}</Text>}
    <TextInput ref={edit.input} style={s.input} multiline maxLength={500} editable={!blocked} value={edit.instruction} placeholder={EDIT_TEXT.placeholder} placeholderTextColor={C.muted} accessibilityLabel="Describe the edit" onFocus={onFocus}
      onChangeText={(v) => { if (v === edit.instruction) return; /* iOS re-sends the same text on blur */ edit.setInstruction(v); if (busy.kind === "refused" || busy.kind === "values" || busy.kind === "done" || busy.kind === "undone") edit.dismiss(); }} />
    {busy.kind === "settling" && <View style={s.row}><ActivityIndicator size="small" /><Text style={s.muted}>{EDIT_TEXT.settling}</Text></View>}
    {busy.kind === "planning" && <View style={[s.row, { alignItems: "center" }]}><ActivityIndicator size="small" /><Text style={[s.muted, { flex: 1 }]}>{EDIT_TEXT.planning}</Text><Tap label="Stop" style={s.btnSmall} onPress={edit.stop}><Text style={s.btnText}>Stop</Text></Tap></View>}
    {busy.kind === "refused" && <View style={s.refusal} accessibilityRole="alert"><Text style={s.refusalText}><Text style={{ fontWeight: "700" }}>{busy.line[0]}</Text> {busy.line[1]}{busy.scenes?.length ? ` Scenes: ${busy.scenes.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? two(x.index) : id; }).join(", ")}.` : ""}</Text></View>}
    {busy.kind === "values" && <View style={s.refusal} accessibilityRole="alert"><Text style={s.refusalText}>{EDIT_TEXT.values}</Text><Tap label="Ask again" style={s.btnSmall} onPress={edit.askAgain}><Text style={s.btnText}>Ask again</Text></Tap></View>}
    <Text style={s.muted}>{EDIT_TEXT.note}</Text>
    <Tap label="Preview edit" disabled={blocked || !edit.instruction.trim() || !edit.canPlan} style={[s.btn, s.primary, (blocked || !edit.instruction.trim() || !edit.canPlan) && { opacity: 0.5 }]} onPress={() => void edit.submit()}>
      <Text style={[s.btnText, { color: C.onAction }]}>Preview edit</Text></Tap>
  </View>;
}

/** The preview banner: Preview → Applying → Applied · saved, Stale + Revalidate, Before/After, the losses and their confirmation. */
function Banner({ edit, before }: { edit: StudioEditState<TextInputInstance>; before: AnyCanvasDocument }) {
  const { staged: st, stage, busy } = edit, done = busy.kind === "done" || busy.kind === "undone";
  if (!st && !done && stage !== "applying") return null;
  const n = st ? changeCount(before, st) : 0, losses = st?.report.losses ?? [];
  const ownerOf = (id: string) => { const e = before.elements.find((x) => x.id === id); return e?.of ? `${e.of[0]}:${e.of[1]}` : id; };
  const rows = [...new Map(losses.map((l) => [`${ownerOf(l.target)}|${lossProperty(l)}|${JSON.stringify(l.old)}|${JSON.stringify(l.proposed)}`, l])).values()], k = rows.filter((l) => l.kind !== "text").length; // §4.5: only a member's own change asks to confirm
  const where = (ids: string[], cap: boolean) => ids.map((id) => { const x = edit.scenes.find((y) => y.id === id); return x ? `${cap ? "Scene" : "scene"} ${two(x.index)}` : cap ? "Scene" : "scene"; }).join(", ");
  const scopeText = st ? ("story" in st.authorised.scope ? "Whole story" : st.authorised.scope.elements ? `Selection (${where(st.authorised.scope.scenes, false)})` : where(st.authorised.scope.scenes, true)) : "";
  const stale = stage === "stale";
  const unsaved = busy.kind === "done" && !edit.saved;
  return <View style={[s.card, s.banner, done && !unsaved && { borderColor: C.mint }, unsaved && { borderColor: C.error }]} accessibilityLabel="AI edit preview">
    <View style={[s.row, { alignItems: "center", flexWrap: "wrap" }]}>
      <View style={[s.pill, stage === "applying" ? { backgroundColor: C.learningSoft } : done ? { backgroundColor: unsaved ? C.errorSoft : C.mintSoft } : { backgroundColor: C.accentSoft }]}>
        <Text style={s.pillText}>{stage === "applying" ? "Applying" : done ? (unsaved ? "Not saved" : busy.kind === "undone" ? "Undone" : "Applied · saved") : "Preview"}</Text></View>
      {st && stage !== "applying" && <Text style={[s.muted, { color: C.indicator, fontWeight: "600" }]}>{EDIT_TEXT.notApplied}</Text>}
    </View>
    {st && <><Text style={s.name}>{st.plan.summary}</Text>
      <Text style={s.muted}>{scopeText} · {n} {n === 1 ? "change" : "changes"}{k ? ` · ${LOSS_TEXT.count(k)}` : ""}</Text>
      {holdNotes(st).map((t) => <Text key={t} style={[s.muted, { color: C.text }]} accessibilityRole="alert">{t}</Text>)}</>}
    {busy.kind === "done" && <Text style={s.name}>{busy.summary}</Text>}
    {st && stage !== "applying" && <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel="Compare">
      {(["before", "after"] as const).map((v) => <Tap key={v} label={v === "before" ? "Before" : "After"} selected={edit.view === v} style={[s.segBtn, edit.view === v && s.segOn]} onPress={() => edit.setView(v)}>
        <Text style={[s.btnText, edit.view === v && { color: C.onInverse }]}>{v === "before" ? "Before" : "After"}</Text></Tap>)}
    </View>}
    {stage === "applying" && <View style={s.row}><ActivityIndicator size="small" /><Text style={s.muted}>Applying and saving… Keep the app open.</Text></View>}
    {busy.kind === "done" && (edit.saved
      ? <View style={[s.row, { alignItems: "center" }]}><Text style={[s.muted, { flex: 1, color: C.mint }]}>✓ {EDIT_TEXT.saved}</Text>{edit.canUndo && <Tap label="Undo the AI edit" style={s.btnSmall} onPress={edit.undo}><Text style={s.btnText}>Undo</Text></Tap>}</View>
      : <Text style={[s.muted, { color: C.error }]} accessibilityRole="alert">{EDIT_TEXT.notSaved}</Text>)}
    {busy.kind === "undone" && <Text style={s.muted}>{EDIT_TEXT.undone}</Text>}
    {st && stale && <Text style={s.muted}><Text style={{ fontWeight: "700", color: C.text }}>The canvas changed since this preview. </Text>{EDIT_TEXT.stale.replace("The canvas changed since this preview. ", "")}</Text>}
    {st && losses.length > 0 && stage !== "applying" && <View style={s.losses}>
      <Text style={[s.name, k > 0 && { color: C.sun }]}>{k ? `⚠ ${LOSS_TEXT.head(k)}` : LOSS_TEXT.words}</Text>
      {rows.map((l, i) => <View key={i} style={s.lossRow}>
        <Text style={s.lossCell} numberOfLines={2}>{objectName(before, edit.scenes, l.target, st.plan.base.story)} <Text style={{ color: C.muted }}>· {lossLabel(l)}</Text></Text>
        <View style={[s.row, { alignItems: "center", gap: 4, flexWrap: "wrap" }]}>
          <Text style={[s.lossCell, { color: C.muted }]}>{l.kind === "text" ? "Now" : "Yours"}</Text>
          {typeof l.old === "string" && COLOUR.test(l.old) && <View style={[s.mini, { backgroundColor: l.old }]} />}<Text style={s.lossCell} numberOfLines={1}>{shown(l, l.old)} →</Text>
          {typeof l.proposed === "string" && COLOUR.test(l.proposed) && <View style={[s.mini, { backgroundColor: l.proposed }]} />}<Text style={[s.lossCell, { fontWeight: "600" }]} numberOfLines={1}>{l.proposed === undefined && (l.kind === "retiredScene" || l.kind === "retiredElement") ? "removed" : shown(l, l.proposed)}</Text>
        </View>
      </View>)}
      {!stale && k > 0 && <Tap label="Confirm the replaced changes" selected={edit.confirmed === st.lossDigest} style={s.confirm} onPress={() => edit.setConfirmed(edit.confirmed === st.lossDigest ? undefined : st.lossDigest)}>
        <Text style={[s.muted, { flex: 1, color: C.text }]}>{LOSS_TEXT.confirm(k)}</Text>
        <Toggle on={edit.confirmed === st.lossDigest} />
      </Tap>}
    </View>}
    {done && <Tap label="Close" style={[s.btnSmall, { alignSelf: "flex-end" }]} onPress={edit.dismiss}><Text style={s.btnText}>Close</Text></Tap>}
  </View>;
}

/** A scene's actions (… on a storyboard card), as a bottom sheet: duration, insert, move, remove. Each is a preview first. */
function SceneMenu({ edit, scene, count, onClose, onInsert }: { edit: StudioEditState<TextInputInstance>; scene: SceneInfo; count: number; onClose: () => void; onInsert: () => void }) {
  const [seconds, setSeconds] = useState(scene.requestedMs ? String(scene.requestedMs / 1000) : "");
  const v = Number(seconds), valid = seconds !== "" && Number.isFinite(v) && v >= 1 && v <= 120;
  const go = (op: Op, scope: Scope, summary: string) => { onClose(); void edit.local(op, scope, summary); };
  const at = two(scene.index), next = edit.scenes[scene.index + 1], prev = edit.scenes[scene.index - 1];
  const Item = ({ label, danger, off, run }: { label: string; danger?: boolean; off?: boolean; run: () => void }) => (
    <Tap label={label} disabled={off} style={[s.mi, off && { opacity: 0.4 }]} onPress={run}><Text style={[s.miText, danger && { color: C.error }]}>{label}</Text></Tap>);
  return <>
    <Tap label="Close the scene actions" style={s.scrim} onPress={onClose}><View /></Tap>
    <View style={s.sheet}>
      <View style={s.grab} />
      <Text style={s.big}>Scene {at} · {scene.title}</Text>
      <Text style={s.label}>{EDIT_TEXT.duration}</Text>
      <View style={[s.row, { alignItems: "center" }]}>
        <TextInput style={[s.input, { flex: 1, minHeight: 44 }]} keyboardType="decimal-pad" value={seconds} onChangeText={setSeconds} placeholder={`${Math.round(scene.effective * 10) / 10} (automatic)`} placeholderTextColor={C.muted} accessibilityLabel={EDIT_TEXT.duration} />
        <Tap label="Set the duration" disabled={!valid} style={[s.btn, s.primary, !valid && { opacity: 0.45 }]} onPress={() => go({ op: "setDuration", scene: scene.id, durationMs: Math.round(v * 1000) }, { scenes: [scene.id] }, `Hold scene ${at} for ${v} s`)}><Text style={[s.btnText, { color: C.onAction }]}>Set</Text></Tap>
      </View>
      {scene.requestedMs !== undefined && <Item label="Automatic duration" run={() => go({ op: "setDuration", scene: scene.id, durationMs: null }, { scenes: [scene.id] }, `Automatic duration for scene ${at}`)} />}
      <View style={s.hr} />
      <Item label="Insert scene after…" run={() => { onClose(); onInsert(); }} />
      <Item label="Move up" off={!prev} run={() => prev && go({ op: "moveScene", scene: scene.id, before: prev.id }, { story: true }, `Move scene ${at} up`)} />
      <Item label="Move down" off={!next} run={() => next && go({ op: "moveScene", scene: scene.id, before: edit.scenes[scene.index + 2]?.id ?? null }, { story: true }, `Move scene ${at} down`)} />
      <View style={s.hr} />
      <Item label="Remove scene…" danger off={count <= 1} run={() => go({ op: "removeScene", scene: scene.id }, { story: true }, `Remove scene ${at}`)} />
      <Text style={s.muted}>{EDIT_TEXT.menuNote}</Text>
    </View>
  </>;
}

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.base },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 12, backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  save: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  saveText: { fontSize: 13, fontWeight: "600", color: C.text },
  big: { fontSize: 19, fontWeight: "700", color: C.text },
  h: { fontSize: 16, fontWeight: "700", color: C.text },
  name: { fontSize: 16, fontWeight: "600", color: C.text },
  label: { fontSize: 13, fontWeight: "600", color: C.muted, marginTop: 4 },
  muted: { color: C.muted, fontSize: 13, lineHeight: 18 },
  empty: { padding: 32, gap: 8, alignItems: "center" },
  card: { backgroundColor: C.surface, borderRadius: 18, padding: 14, gap: 10 },
  banner: { borderWidth: 1.5, borderColor: C.indicator },
  row: { flexDirection: "row", gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stage: { borderRadius: 18, overflow: "hidden", alignSelf: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  tag: { position: "absolute", top: 10, left: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "rgba(23,36,84,0.82)" },
  tagText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  track: { height: 28, justifyContent: "center", marginHorizontal: 4 },
  rail: { position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: C.line },
  fill: { position: "absolute", left: 0, height: 4, borderRadius: 2, backgroundColor: C.indicator },
  tick: { position: "absolute", width: 2, height: 12, borderRadius: 1, backgroundColor: C.line },
  controls: { flexDirection: "row", alignItems: "center", gap: 6 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.surface },
  play: { backgroundColor: C.inverse },
  time: { flex: 1, fontSize: 13, color: C.muted, fontVariant: ["tabular-nums"], textAlign: "center" },
  thumb: { width: 148, padding: 8, borderRadius: 16, backgroundColor: C.surface, borderWidth: 2, borderColor: "transparent" },
  thumbOn: { borderColor: C.indicator },
  thumbTitle: { fontSize: 14, fontWeight: "600", color: C.text },
  more: { position: "absolute", right: 6, bottom: 4, width: 36, height: 32, borderRadius: 16 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.hover, maxWidth: 240 },
  chipOn: { backgroundColor: C.inverse },
  chipText: { fontSize: 14, fontWeight: "600", color: C.text },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: C.learning },
  dot: { width: 28, height: 28, borderRadius: 14 },
  mini: { width: 12, height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  input: { borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, backgroundColor: C.base, minHeight: 72, textAlignVertical: "top" },
  refusal: { backgroundColor: C.errorSoft, borderRadius: 12, padding: 10, gap: 8, borderWidth: 1, borderColor: C.errorLine },
  refusalText: { color: C.text, fontSize: 14, lineHeight: 19 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pillText: { fontSize: 12, fontWeight: "700", color: C.text },
  seg: { flexDirection: "row", backgroundColor: C.hover, borderRadius: 20, padding: 3, alignSelf: "flex-start" },
  segBtn: { paddingHorizontal: 18, height: 34, borderRadius: 17 },
  segOn: { backgroundColor: C.inverse },
  losses: { gap: 6, backgroundColor: C.base, borderRadius: 12, padding: 10 },
  lossRow: { gap: 4, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  lossCell: { fontSize: 13, color: C.text },
  confirm: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 6 },
  btn: { flexDirection: "row", gap: 6, paddingHorizontal: 18, minHeight: 42, borderRadius: 21, backgroundColor: C.hover, alignItems: "center", justifyContent: "center" },
  btnSmall: { paddingHorizontal: 14, minHeight: 34, borderRadius: 17, backgroundColor: C.hover, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.25)" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 40, gap: 8 },
  grab: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, marginBottom: 6 },
  mi: { height: 48, justifyContent: "center", alignItems: "flex-start", paddingHorizontal: 4 },
  miText: { fontSize: 17, color: C.text },
  hr: { height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginVertical: 4 },
}));
