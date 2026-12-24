// The sidebar, like the Claude app's: the name, the project's places, its stories
// (tap: show it on the board; long press: play or delete), and at the bottom Settings and a floating New board.
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Session } from "@nx-learning/canvas-core";
import { stopSpeaking } from "./platform.ts";
import { C, themed } from "./theme.ts";
import { Icon, SHADOW, Tap, type IconName } from "./ui.tsx";

type Props = { session: Session; project: string; onProjects: () => void; screen: "chat" | "board"; top: number; bottom: number; onGo?: (s: "chat" | "board") => void; onLesson: (key: string) => void; onPlay: (key: string) => void; onSettings: () => void; onHistory: () => void; onStudio?: () => void; onCharacters?: () => void; onClose: () => void; readOnly?: boolean };

// asks first: a new board clears the board and the chat
export const confirmNewBoard = (session: Session, done?: () => void) => Alert.alert("Start again?", "The canvas and the chat are cleared. What I learned about you stays.", [
  { text: "Cancel", style: "cancel" }, { text: "Start again", style: "destructive", onPress: () => { stopSpeaking(); session.clear(); done?.(); } },
]);

// going somewhere closes the sidebar by itself (the pager scrolls there); onClose after it scrolled back to the old screen
export default function Sidebar({ session, project, onProjects, screen, top, bottom, onGo, onLesson, onPlay, onSettings, onHistory, onStudio, onCharacters, readOnly }: Props) {
  const lessons = [...session.lessons].reverse(); // newest first
  const actions = (key: string, title: string) => Alert.alert(title, undefined, [
    { text: "Play", onPress: () => onPlay(key) },
    ...(readOnly ? [] : [{ text: "Delete", style: "destructive" as const, onPress: () => session.removeLessons([key]) }]), // R3.11: a read-only project deletes nothing
    { text: "Cancel", style: "cancel" },
  ]);
  const Item = ({ icon, label, on, onPress, onLongPress, small }: { icon?: IconName; label: string; on?: boolean; onPress: () => void; onLongPress?: () => void; small?: boolean }) => (
    <Tap label={label} selected={on} style={[s.item, on && s.itemOn]} onPress={onPress} onLongPress={onLongPress}>
      {icon && <Icon name={icon} size={small ? 21 : 23} color={C.text} width={1.6} />}
      <Text maxFontSizeMultiplier={1.2} style={[s.itemText, small && s.small]} numberOfLines={1}>{label}</Text>
    </Tap>
  );
  return (
    <View style={[s.side, { paddingTop: top + 10 }]}>
      <Text maxFontSizeMultiplier={1.2} style={s.name} numberOfLines={1}>{project}</Text>
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 110 }} showsVerticalScrollIndicator={false}>
        <Item icon="house" label="Home" onPress={onProjects} />
        {onGo && <> {/* only where the Chat | Canvas switch is not on the screen */}
          <Item icon="chat" label="Chat" on={screen === "chat"} onPress={() => onGo("chat")} />
          <Item icon="canvas" label="Canvas" on={screen === "board"} onPress={() => onGo("board")} />
        </>}
        {onStudio && <Item icon="play" label="Studio" onPress={onStudio} />}
        {onCharacters && <Item icon="user" label="Characters" onPress={onCharacters} />}
        <Item icon="history" label="History" onPress={onHistory} />
        <Text maxFontSizeMultiplier={1.2} style={s.h}>Stories</Text>
        {lessons.length ? lessons.map((l) => (
          <Item key={l.key} small label={l.title} onPress={() => onLesson(l.key)} onLongPress={() => actions(l.key, l.title)} />
        )) : <Text style={s.none}>Your stories show up here.</Text>}
      </ScrollView>
      <View style={[s.foot, { bottom: bottom + 10 }]} pointerEvents="box-none">
        <Tap label="Settings" style={[s.gear, SHADOW]} onPress={onSettings}><Icon name="gear" size={22} color={C.text} /></Tap>
        {/* New board (clears the shared story) returns with autosave in M4, for editors only */}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  side: { flex: 1, backgroundColor: C.base, paddingHorizontal: 12 },
  name: { fontSize: 30, fontWeight: "700", color: C.text, letterSpacing: -0.6, marginLeft: 12, marginTop: 6, marginBottom: 18 },
  item: { flexDirection: "row", justifyContent: "flex-start", gap: 16, height: 52, paddingHorizontal: 12, borderRadius: 16 },
  itemOn: { backgroundColor: C.tint },
  itemText: { flex: 1, fontSize: 19, fontWeight: "500", color: C.text },
  small: { fontSize: 17 },
  h: { fontSize: 16, fontWeight: "500", color: C.muted, marginTop: 22, marginBottom: 4, marginLeft: 12 },
  none: { fontSize: 15, color: C.muted, marginLeft: 12, marginTop: 6 },
  foot: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 14 },
  gear: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  newBtn: { flex: 1, flexDirection: "row", gap: 8, height: 52, paddingHorizontal: 22, borderRadius: 26, backgroundColor: C.inverse },
  newText: { color: C.onInverse, fontSize: 17, fontWeight: "600" },
}));
