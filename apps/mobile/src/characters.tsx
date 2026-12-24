// Interactive characters on the phone (V3.05): the web's Characters view (characters.tsx in the Studio) laid out as the
// phone mock (UI-27 V03 phone): her on top, the parts in one row, the open part's choices under it. The rules, the parts,
// the AI's words and the exported code are canvas-core's; her drawing and movement are the web's engine file.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { CHARACTER_CAST, CHARACTER_FEELINGS, CHARACTER_LIMITS, CHARACTER_PARTS, CHARACTER_PLACES, CHARACTER_SWATCHES, applyAsked, askCharacter, characterCode, characterFileName, characterPage, isLayered, madeText, mixCharacters, newCharacterId, placeColour, placeTitle,
  type CanvasSession, type Character, type CharacterAsked, type CharacterIdea, type CharacterLook, type CharacterPlace } from "@nx-learning/canvas-core";
import type { BoardState } from "@nx-learning/canvas-sync";
import { listener, type Actor } from "./character-dom.ts";
import { CharacterView, ENGINE_SOURCE, Painter, VIEW, characterStill, newActor } from "./character-view.tsx";
import { sharePage } from "./export.ts";
import { pickPicture, pickSound } from "./platform.ts";
import { saveLabel, type Notice } from "./studio.tsx";
import { C, themed } from "./theme.ts";
import { Icon, Tap, type IconName } from "./ui.tsx";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const PICTURES = process.env.EXPO_PUBLIC_CHARACTER_PICTURES === "on"; // the tutor service refuses them too, unless it is switched on there

const Btn = ({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) => (
  <Tap label={label} disabled={disabled} style={[s.btn, primary && s.primary]} onPress={onPress}><Text style={[s.btnText, primary && { color: C.onAction }]}>{label}</Text></Tap>);
const Pill = ({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) => (
  <Tap label={label} selected={on} style={[s.pill, on && s.pillOn]} onPress={onPress}><Text style={[s.pillText, on && { color: C.onInverse }]}>{label}</Text></Tap>);
const Round = ({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled?: boolean; onPress: () => void }) => (
  <Tap label={label} disabled={disabled} style={s.round} onPress={onPress}><Icon name={icon} size={20} color={C.text} /></Tap>);

type Props = { session: CanvasSession; writable: boolean; saving: BoardState; notice?: Notice; tutor: typeof fetch; onClose: () => void };
export default function Characters({ session, writable, saving, notice, tutor, onClose }: Props) {
  const { width } = useWindowDimensions(), W = Math.min(width, 700) - 32;
  const all = session.characters, can = writable && !session.editLocked;
  const [picked, setPicked] = useState<string>(), [adding, setAdding] = useState(false);
  const c = all.find((x) => x.id === picked) ?? all.at(-1), ideas = can && (!c || adding);
  const add = ({ name, bg, look }: CharacterIdea) => {
    const id = newCharacterId();
    if (session.setCharacters([...all, { id, name, bg, look }])) { setPicked(id); setAdding(false); }
  };
  const change = (next: Character) => session.setCharacters(all.map((x) => (x.id === next.id ? next : x)));
  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Tap label="Close Characters" style={s.close} onPress={onClose}><Icon name="close" size={22} color={C.text} width={2} /></Tap>
        <View style={{ alignItems: "center", flex: 1 }}><Text style={s.big}>Characters</Text></View>
        <Text style={[s.save, saving.status === "conflict" || saving.status === "rejected" || saving.status === "error" ? { color: C.error } : null]} accessibilityLabel={`Save status: ${saveLabel(saving)}`}>{saveLabel(saving)}</Text>
      </View>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {notice && <View style={s.card} accessibilityRole="alert"><Text style={[s.muted, notice.error && { color: C.error }]}>{notice.text}</Text>
          {notice.actions && <View style={s.wrapRow}>{notice.actions.map((a) => <Btn key={a.label} label={a.label} onPress={a.run} />)}</View>}</View>}
        {ideas ? <Ideas tutor={tutor} onUse={add} onCancel={c && (() => setAdding(false))} undo={!c && session.canUndoCharacters ? () => session.undo() : undefined} />
          : !c ? <Text style={[s.muted, { textAlign: "center", padding: 32 }]}>No characters have been made in this project yet.</Text>
            : <Editor key={c.id} tutor={tutor} c={c} can={can} change={change} W={W} bar={<>
              {all.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} accessibilityLabel={`Characters, ${all.length}`}>
                {all.map((x) => <Pill key={x.id} label={x.name} on={x.id === c.id} onPress={() => setPicked(x.id)} />)}</ScrollView>}
            </>} tools={can && <>
              <Round icon="plus" label="New character" disabled={all.length >= CHARACTER_LIMITS.count} onPress={() => setAdding(true)} />
              <Round icon="undo" label="Undo" disabled={!session.canUndoCharacters} onPress={() => session.undo()} />
              <Round icon="redo" label="Redo" disabled={!session.canRedoCharacters} onPress={() => session.redo()} />
              <Round icon="trash" label={`Delete ${c.name}`} onPress={() => session.setCharacters(all.filter((x) => x.id !== c.id))} />
            </>} />}
      </ScrollView>
    </View>
  );
}

/** Three to choose from, already moving. "Show three more" mixes the parts; it asks no AI. */
function Ideas({ tutor, onUse, onCancel, undo }: { tutor: typeof fetch; onUse: (idea: CharacterIdea) => void; onCancel?: () => void; undo?: () => void }) {
  const [three, setThree] = useState<readonly CharacterIdea[]>(CHARACTER_CAST), [made, setMade] = useState<CharacterIdea>();
  return <>
    <View><Text style={s.h}>Describe a character, or pick one</Text>
      <Text style={s.muted}>They already move, react and speak. You can change every part afterwards.</Text></View>
    <Ask tutor={tutor} label="Describe a character" hint="A doctor with a grey bun and round glasses" button="Create" pictures={PICTURES} onDone={(asked) => { setMade(asked.character); return madeText(asked); }} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} style={{ marginHorizontal: -16 }} contentInset={{ left: 16, right: 16 }} contentOffset={{ x: -16, y: 0 }}>
      {(made ? [made, ...three.slice(0, 2)] : three).map((i) => <View key={i.name + i.say} style={[s.idea, i === made && { borderColor: C.indicator }]}>
        <View style={[s.ideaHer, { backgroundColor: i.bg === "none" ? C.hover : i.bg }]}><Moving look={i.look} width={290} /></View>
        <View style={{ padding: 14, gap: 4, flex: 1 }}><Text style={s.name}>{i.name}</Text><Text style={[s.muted, { flex: 1 }]}>{i.say}</Text>
          <Btn primary label={`Use ${i.name}`} onPress={() => onUse(i)} /></View>
      </View>)}
    </ScrollView>
    <View style={s.wrapRow}><Btn label="Show three more" onPress={() => setThree(mixCharacters())} />
      {onCancel && <Btn label="Cancel" onPress={onCancel} />}{undo && <Btn label="Undo delete" onPress={undo} />}</View>
  </>;
}
function Moving({ look, width }: { look: CharacterLook; width: number }) { const [her] = useState(() => newActor(look)); return <CharacterView her={her} width={width} />; }

/** Words (and a picture) to the AI. onDone returns what to say under the box. */
function Ask({ tutor, label, hint, button, from, pictures, onDone }: { tutor: typeof fetch; label: string; hint: string; button: string; from?: Omit<Character, "id">; pictures?: boolean; onDone: (asked: CharacterAsked, sent?: Omit<Character, "id">) => string }) {
  const [words, setWords] = useState(""), [picture, setPicture] = useState<string>();
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const done = useRef(onDone), running = useRef<AbortController>(undefined); done.current = onDone;
  useEffect(() => () => running.current?.abort(), []);
  const ready = !busy && (!!words.trim() || !!picture);
  const ask = async () => {
    if (!ready) return;
    const mine = running.current = new AbortController();
    setBusy(true); setNote({ text: picture ? "Looking at the picture…" : "Choosing her parts…" });
    try {
      const got = await askCharacter(tutor, { words, picture, from }, mine.signal);
      if (mine.signal.aborted) return;
      if ("error" in got) setNote({ bad: true, text: got.error });
      else { setNote({ text: done.current(got, from) }); setWords(""); setPicture(undefined); }
    } catch { /* stopped: this screen was left */ }
    finally { if (!mine.signal.aborted) setBusy(false); }
  };
  const add = async () => { try { const got = await pickPicture(1024); if (got) { setPicture(got); setNote(null); } } catch { setNote({ bad: true, text: "That picture could not be opened." }); } };
  return <View style={{ gap: 6 }}>
    <View style={[s.row, { alignItems: "center" }]}>
      {pictures && (picture ? <Tap label="Remove the picture" disabled={busy} onPress={() => setPicture(undefined)}><Image source={{ uri: picture }} style={{ width: 44, height: 44, borderRadius: 12 }} /></Tap>
        : <Round icon="plus" label="Add a picture" disabled={busy} onPress={() => void add()} />)}
      <TextInput style={[s.input, { flex: 1 }]} accessibilityLabel={label} placeholder={hint} placeholderTextColor={C.muted} value={words} maxLength={500} editable={!busy} onChangeText={setWords} returnKeyType="send" onSubmitEditing={() => void ask()} />
      <Tap label={button} disabled={!ready} style={[s.btn, s.primary]} onPress={() => void ask()}>{busy ? <ActivityIndicator color={C.onAction} /> : <Text style={[s.btnText, { color: C.onAction }]}>{button}</Text>}</Tap>
    </View>
    {note && <Text style={[s.muted, note.bad && { color: C.error }]} accessibilityRole={note.bad ? "alert" : undefined} accessibilityLiveRegion="polite">{note.text}</Text>}
  </View>;
}

/** A short text saved when it is left or Return is pressed; emptied or not accepted, it goes back to what it was. */
function Words({ label, value, max, onSave, ok = () => true, bold }: { label: string; value: string; max: number; onSave: (text: string) => void; ok?: (text: string) => boolean; bold?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <TextInput style={[s.input, bold && { fontWeight: "700" }]} accessibilityLabel={label} value={text} maxLength={max} onChangeText={setText} returnKeyType="done" autoCorrect={false}
    onEndEditing={() => { const t = text.trim(); if (t && t !== value && ok(t)) onSave(t); else setText(value); }} />;
}

function Editor({ tutor, c, can, change, bar, tools, W }: { tutor: typeof fetch; c: Character; can: boolean; change: (next: Character) => void; bar: ReactNode; tools: ReactNode; W: number }) {
  const [her] = useState(() => newActor(c.look)), [painter] = useState(() => new Painter(her));
  const [test, setTest] = useState(!can), [open, setPart] = useState<CharacterPlace | null>(null), [exporting, setExporting] = useState(false);
  const editing = can && !test, part = editing ? open : null, k = VIEW[2] / W;
  useEffect(() => { her.look = c.look; }, [her, c.look]);
  const place = (e: GestureResponderEvent): [number, number] => [e.nativeEvent.locationX * k, e.nativeEvent.locationY * k];
  const look = (e: GestureResponderEvent) => her.lookAt(...place(e));
  const tapped = (e: GestureResponderEvent) => {
    const [x, y] = place(e), hit = painter.at(x + VIEW[0], y + VIEW[1]);
    if (editing) setPart(hit ?? "back");
    else if (hit === "eyes" || (hit === "extra" && (c.look.extra === "round" || c.look.extra === "square"))) her.poke("face"); // glasses are on her face
    else if (hit === "hat" && c.look.hat === "flower") her.poke("hat"); // the headset's "listening" waits for the microphone (stage 3)
  };
  return <>
    <View style={[s.row, { alignItems: "center" }]}>
      <View style={{ flex: 1 }}>{can ? <Words bold label="Name" value={c.name} max={CHARACTER_LIMITS.name} onSave={(name) => change({ ...c, name })} /> : <Text style={s.h}>{c.name}</Text>}</View>
      {tools}<Round icon="share" label={`Export ${c.name}`} onPress={() => setExporting(!exporting)} />
    </View>
    {bar}
    <View style={[s.well, { width: W, backgroundColor: c.bg === "none" ? C.surface : c.bg }]} accessible accessibilityRole="image" accessibilityLabel={`${c.name}. ${editing ? "Tap a part of her to change it" : "Tap her face"}`}
      onStartShouldSetResponder={() => true} onResponderGrant={look} onResponderMove={look} onResponderRelease={tapped}>
      <CharacterView her={her} width={W} glow={part} />
      {!part && <View style={s.hint} pointerEvents="none"><Text style={s.hintText}>{editing ? "Tap any part of her to change it" : `Tap her face${c.look.hat === "flower" ? " or flower" : ""}, or slide a finger over her`}</Text></View>}
    </View>
    {exporting && <Export c={c} onClose={() => setExporting(false)} />}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} style={{ flexGrow: 0 }}>
      {can && <Tap label={test ? "Edit her" : "Test her"} style={s.test} onPress={() => { her.stop(); setPart(null); setTest(!test); }}><Text style={[s.pillText, { fontWeight: "700" }]}>{test ? "Edit her" : "Test her"}</Text></Tap>}
      {editing ? (Object.keys(CHARACTER_PLACES) as CharacterPlace[]).map((p) => <Pill key={p} label={placeTitle(p, c.look)} on={part === p} onPress={() => setPart(part === p ? null : p)} />)
        : <Feelings her={her} />}
    </ScrollView>
    {!editing && <Speak her={her} />}
    {part && <View style={s.card}>
      <View style={s.between}><Text style={s.h}>{placeTitle(part, c.look)}</Text><Tap label="Close" onPress={() => setPart(null)}><Icon name="close" size={20} color={C.text} width={2} /></Tap></View>
      <PartOptions part={part} c={c} change={change} W={W - 28} /></View>}
    {editing && <Ask tutor={tutor} label={`Change ${c.name} in words`} hint="Give her short red hair and hoops" button="Change" from={{ name: c.name, bg: c.bg, look: c.look }}
      onDone={(asked, was = c) => { const { next, text } = applyAsked(c, was, asked); if (next) change(next); return text; }} />}
  </>;
}

/** One choice's small picture. Each is drawn in a turn of its own, so the panel opens and answers taps before all are ready. */
function Still({ look, box, w }: { look: CharacterLook; box?: string; w: number }) {
  const [uri, setUri] = useState<string>(), key = JSON.stringify(look);
  useEffect(() => { const t = setTimeout(() => setUri(characterStill(JSON.parse(key), box, w, 72))); return () => clearTimeout(t); }, [key, box, w]);
  return <View style={{ width: w, height: 72 }}>{uri && <Image style={{ width: w, height: 72 }} fadeDuration={0} accessible={false} source={{ uri }} />}</View>;
}

function PartOptions({ part, c, change, W }: { part: CharacterPlace; c: Character; change: (next: Character) => void; W: number }) {
  const p = CHARACTER_PLACES[part], colour = placeColour(part, c.look), now = colour === "bg" ? c.bg : colour && c.look[colour], w = Math.floor((W - 16) / 3);
  const set = (look: Partial<CharacterLook>) => change({ ...c, look: { ...c.look, ...look } });
  const paint = (hex: string) => { if (colour === "bg") change({ ...c, bg: hex }); else if (colour) set({ [colour]: hex }); };
  return <>
    {part === "pose" && c.look.pose === "sign" && <><Text style={s.muted}>Words on the sign</Text><Words label="Words on the sign" value={c.look.sign} max={CHARACTER_LIMITS.sign} onSave={(sign) => set({ sign })} /></>}
    {part !== "back" && !(part === "print" && isLayered(c.look)) && <View style={s.wrapRow}>
      {Object.entries(CHARACTER_PARTS[part]).map(([key, name]) => <Tap key={key} label={name} selected={c.look[part] === key} style={[s.kind, { width: w }, c.look[part] === key && { borderColor: C.learning }]} onPress={() => set({ [part]: key } as Partial<CharacterLook>)}>
        <Still look={{ ...c.look, [part]: key } as CharacterLook} box={p.box} w={w - 12} />
        <Text style={s.kindText} numberOfLines={1} adjustsFontSizeToFit>{name}</Text></Tap>)}</View>}
    {colour && now && <><Text style={s.muted}>{p.label ?? "Colour"}</Text>
      <View style={s.wrapRow}>{CHARACTER_SWATCHES[colour].map((hex, i) => <Tap key={hex} label={hex === "none" ? "No background" : `Colour ${i + 1}`} selected={now === hex} style={[s.swatch, now === hex && { borderColor: C.learning }]} onPress={() => paint(hex)}>
        {hex === "none" ? <View style={[s.dot, { borderWidth: 1, borderColor: C.control }]}><Icon name="close" size={16} color={C.muted} /></View> : <View style={[s.dot, { backgroundColor: hex }]} />}</Tap>)}</View>
      {/* the phone has no colour picker of its own: any other colour is typed */}
      <Words label="Any colour, as # and six digits" value={now === "none" ? "#ffffff" : now} max={7} ok={(t) => /^#[0-9a-f]{6}$/i.test(t)} onSave={(t) => paint(t.toLowerCase())} /></>}
  </>;
}

function Feelings({ her }: { her: Actor }) {
  const [feeling, setFeeling] = useState("neutral");
  useEffect(() => { const t = setInterval(() => setFeeling(her.emotion), 200); return () => { clearInterval(t); her.emotion = "neutral"; }; }, [her]); // a reaction or her speech changes it too
  return <>{CHARACTER_FEELINGS.map((f) => <Pill key={f} label={cap(f)} on={feeling === f} onPress={() => { her.emotion = f; setFeeling(f); }} />)}</>;
}

const UNREADABLE = "That file could not be read. Try MP3, WAV or M4A.";
/** A sound file she speaks. It is read on this phone only: not uploaded and not saved. */
function Speak({ her }: { her: Actor }) {
  const [sound, setSound] = useState<{ name: string } | { error: string } | null>(null), stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const play = async () => {
    const file = await pickSound().catch(() => setSound({ error: UNREADABLE })); if (!file) return;
    stop.current?.(); setSound({ name: file.name });
    let player: AudioPlayer | undefined, over = false;
    const end = (bad?: boolean) => { if (over) return; over = true; stop.current = undefined; player?.remove(); her.stop(); setSound(bad ? { error: UNREADABLE } : null); };
    stop.current = () => end();
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      if (over) return;
      const p = player = createAudioPlayer({ uri: file.uri }, { updateInterval: 100 }), ear = listener();
      const slow = setTimeout(() => { if (!p.isLoaded) end(true); }, 8000);
      p.addListener("playbackStatusUpdate", (st) => { if (st.isLoaded) clearTimeout(slow); if (st.didJustFinish) end(); });
      p.addListener("audioSampleUpdate", (piece) => { if (!over) void ear.hear(piece.channels[0].frames, p.currentTime); });
      if (p.isAudioSamplingSupported) p.setAudioSamplingEnabled(true);
      her.stop();
      Object.assign(her, { track: ear.track, moods: [], mood: -1, t0: 0, ctx: ear.clock, voice: { stop: () => undefined } }); her.state = "speaking";
      p.play();
    } catch { end(true); }
  };
  return <View style={{ gap: 6, alignItems: "flex-start" }}>
    {sound && "name" in sound ? <Btn label={`Stop ${sound.name.length > 24 ? `${sound.name.slice(0, 23)}…` : sound.name}`} onPress={() => stop.current?.()} /> : <Btn label="Use a sound file" onPress={() => void play()} />}
    {sound && "error" in sound && <Text style={[s.muted, { color: C.error }]} accessibilityRole="alert">{sound.error}</Text>}
  </View>;
}

function Export({ c, onClose }: { c: Character; onClose: () => void }) {
  const [note, setNote] = useState(""), code = characterCode(c, ENGINE_SOURCE);
  const go = (run: () => Promise<unknown>) => void run().catch(() => setNote("It could not be shared. Try again."));
  return <View style={s.card}>
    <View style={s.between}><Text style={s.h}>Export {c.name}</Text><Tap label="Close export" onPress={onClose}><Icon name="close" size={20} color={C.text} width={2} /></Tap></View>
    <Text style={s.muted}>SVG code for your website. Paste it into any page: it needs no other files and makes no network requests. It carries a small “Made with ARCHLOOM” mark.</Text>
    <Text style={[s.muted, note ? { color: C.error } : null]}>{note || `${Math.round(code.length / 1024)} KB`}</Text>
    <View style={s.wrapRow}><Btn label="Share page" onPress={() => go(() => sharePage(characterFileName(c), characterPage(c, ENGINE_SOURCE)))} />
      {/* the share sheet holds Copy */}<Btn primary label="Copy or send code" onPress={() => go(() => Share.share({ message: code }))} /></View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.base },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  save: { minWidth: 48, textAlign: "right", fontSize: 13, fontWeight: "600", color: C.muted },
  page: { padding: 16, gap: 12, paddingBottom: 60, width: "100%", maxWidth: 700, alignSelf: "center" },
  big: { fontSize: 19, fontWeight: "700", color: C.text },
  h: { fontSize: 17, fontWeight: "700", color: C.text },
  name: { fontSize: 16, fontWeight: "700", color: C.text },
  muted: { color: C.muted, fontSize: 13, lineHeight: 18 },
  card: { backgroundColor: C.surface, borderRadius: 18, padding: 14, gap: 10 },
  row: { flexDirection: "row", gap: 8 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  well: { borderRadius: 18, overflow: "hidden", alignSelf: "center" },
  hint: { position: "absolute", bottom: 8, left: 0, right: 0, alignItems: "center" },
  hintText: { fontSize: 12, color: C.text, backgroundColor: C.surface, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: "hidden" },
  idea: { width: 230, borderRadius: 18, overflow: "hidden", backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.border },
  ideaHer: { height: 218, alignItems: "center", justifyContent: "flex-end", overflow: "hidden" },
  pill: { paddingHorizontal: 16, height: 44, borderRadius: 22, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  pillOn: { backgroundColor: C.inverse },
  pillText: { fontSize: 14, fontWeight: "600", color: C.text },
  test: { paddingHorizontal: 16, height: 44, borderRadius: 12, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  kind: { padding: 5, gap: 2, borderRadius: 14, borderWidth: 2, borderColor: C.border },
  kindText: { fontSize: 13, color: C.text },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: "transparent" },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  input: { borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 14, height: 44, fontSize: 16, color: C.text, backgroundColor: C.surface },
  btn: { paddingHorizontal: 18, minHeight: 44, borderRadius: 22, backgroundColor: C.hover },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
}));
