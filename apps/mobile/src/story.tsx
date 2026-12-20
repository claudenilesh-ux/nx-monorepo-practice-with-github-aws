// Create visual story, the twin of the web's StoryDialog (libs/canvas-web Chat.tsx, C1 S2) as an iOS sheet like
// Settings: the brief, a read-only preview of exactly the source text that is sent, the style, the page shape, the
// length and an optional picture. Nothing else from the chat or this phone's memory goes with it.
import { useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { STYLES, type PageShape, type StoryLength, type StoryRequest } from "@nx-learning/canvas-core";
import { pickPicture } from "./platform.ts";
import { C, themed } from "./theme.ts";
import { Icon, Tap, Toggle } from "./ui.tsx";

export type StoryInit = { brief: string; source?: string; image?: string };
const OWN = ["whiteboard", "creative"];
const STYLE_CHOICES: [string, string][] = [["", "Best fit"], ["whiteboard", "Paper"], ["creative", "Motion graphics"],
  ...Object.entries(STYLES).filter(([id]) => !OWN.includes(id)).map(([id, st]) => [id, st.name] as [string, string])];
const ASPECTS: [PageShape, string][] = [["landscape", "16:9"], ["portrait", "9:16"], ["square", "1:1"]];
const LENGTHS: [StoryLength, string][] = [["short", "Short"], ["standard", "Standard"]];

export default function StorySheet({ init, shape, busy, onClose, onCreate }: { init: StoryInit; shape: PageShape; busy: boolean; onClose: () => void; onCreate: (r: StoryRequest) => void }) {
  const [brief, setBrief] = useState(init.brief), [use, setUse] = useState(!!init.source), [style, setStyle] = useState(""), [aspect, setAspect] = useState<PageShape>(shape), [length, setLength] = useState<StoryLength>("standard");
  const [image, setImage] = useState(init.image), [note, setNote] = useState("");
  const source = use ? init.source : undefined, ok = !!(brief.trim() || image || source) && !busy;
  const create = () => { if (ok) onCreate({ brief, ...(source && { source }), ...(style && { style }), shape: aspect, length, ...(image && { image }) }); };
  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Tap label="Cancel" style={s.side} onPress={onClose}><Text style={s.cancel}>Cancel</Text></Tap>
        <Text maxFontSizeMultiplier={1.2} style={s.big} accessibilityRole="header">Create visual story</Text>
        <Tap label="Create story" style={[s.side, s.go, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={create}><Text style={s.goText}>Create</Text></Tap>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Field title="Brief">
          <TextInput style={s.input} multiline maxLength={500} value={brief} onChangeText={setBrief} placeholder="What should the story show?" placeholderTextColor={C.control} accessibilityLabel="Brief" />
        </Field>
        {init.source && <Field title="Source">
          <Tap label="Use this answer" selected={use} style={s.row} onPress={() => setUse(!use)}><Text style={[s.text, { flex: 1 }]}>Use this answer</Text><Toggle on={use} color={C.learning} /></Tap>
          {use && <ScrollView style={s.source} nestedScrollEnabled><Text style={s.muted} accessibilityLabel="Source text that will be sent">{init.source}</Text></ScrollView>}
          <Text style={s.muted}>Only the brief{use ? ", this text" : ""} and the choices below are sent. Your other messages and preferences stay private.</Text>
        </Field>}
        <Field title="Style"><Chips value={style} options={STYLE_CHOICES} onPick={setStyle} /></Field>
        <Field title="Aspect"><Chips value={aspect} options={ASPECTS} onPick={setAspect} /></Field>
        <Field title="Length">
          <Chips value={length} options={LENGTHS} onPick={setLength} />
          <Text style={s.muted}>Short is about 4 scenes, Standard about 6. A guide for the story, not an exact video length.</Text>
        </Field>
        <Field title="Picture">
          {image ? <View style={s.row}>
              <Image source={{ uri: image }} style={s.pic} accessibilityLabel="Picture for the story" />
              <Tap label="Remove picture" style={s.chip} onPress={() => setImage(undefined)}><Text style={s.chipText}>Remove picture</Text></Tap>
            </View>
            : <Tap label="Add a picture" style={[s.chip, { alignSelf: "flex-start" }]} onPress={async () => { try { const p = await pickPicture(); if (p) { setImage(p); setNote(""); } } catch { setNote("That picture could not be opened."); } }}>
                <Icon name="plus" size={18} /><Text style={s.chipText}>Add a picture</Text>
              </Tap>}
          {!!note && <Text style={s.muted} accessibilityLiveRegion="polite">{note}</Text>}
        </Field>
      </ScrollView>
    </View>
  );
}

const Field = ({ title, children }: { title: string; children: React.ReactNode }) => <View style={{ gap: 8 }}><Text style={s.label}>{title}</Text>{children}</View>;
function Chips<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <View style={s.chips} accessibilityRole="radiogroup">
      {options.map(([v, name]) => <Tap key={v || "auto"} label={name} selected={value === v} style={[s.chip, value === v && s.chipOn]} onPress={() => onPick(v)}>
        <Text style={[s.chipText, value === v && { color: C.onInverse }]}>{name}</Text>
      </Tap>)}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.base },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 14, paddingBottom: 8 },
  side: { minWidth: 76, height: 40, borderRadius: 20, paddingHorizontal: 12 },
  cancel: { color: C.text, fontSize: 16 },
  go: { backgroundColor: C.action },
  goText: { color: C.onAction, fontSize: 16, fontWeight: "700" },
  big: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: C.text },
  label: { color: C.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase" },
  input: { minHeight: 88, maxHeight: 160, padding: 12, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, fontSize: 16, color: C.text, textAlignVertical: "top" },
  source: { maxHeight: 160, padding: 12, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 12 },
  text: { color: C.text, fontSize: 16 },
  muted: { color: C.muted, fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", gap: 6, paddingHorizontal: 14, height: 40, minHeight: 40, borderRadius: 20, backgroundColor: C.tint },
  chipOn: { backgroundColor: C.inverse },
  chipText: { color: C.text, fontSize: 15, fontWeight: "600" },
  pic: { width: 96, height: 72, borderRadius: 10 },
}));
