// Settings: the account (sign out), appearance and, inside a project, the board and what the tutor has learned. Archloom (G2): the server holds the AI key, so the learner's own
// key is not offered here; the voice always reads lessons that play.
import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { promptNotes } from "@nx-learning/canvas-core";
import type { Session } from "@nx-learning/canvas-core";
import { TUTOR_ORIGIN } from "./platform.ts";
import { C, themed, type Appearance, type Paper } from "./theme.ts";
import { Ground, setPrefs, usePrefs } from "./living.tsx";
import { Glass, Icon, Tap, Toggle, type IconName } from "./ui.tsx";

// session, paper: inside an opened project only (the projects screen has no board)
type Props = { session?: Session; look: Appearance; onLook: (v: Appearance) => void; paper?: Paper; onPaper?: (v: Paper) => void; email?: string; onSignOut: () => void; onClose?: () => void };

export default function Settings({ session, look, onLook, paper, onPaper, email, onSignOut, onClose }: Props) {
  const [openLearned, setOpenLearned] = useState(false);
  const memory = session?.memory;
  const learned = memory ? [...(memory.design ? [`Design: ${memory.design.summary}`] : []), ...memory.prefs, ...promptNotes(memory)] : [];
  const prefs = usePrefs();
  const signOut = () => Alert.alert("Sign out?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: onSignOut }]);

  return (
    <View style={s.wrap}>
      <Ground />
      {/* UI-23 23c: close on the left, the title beside it */}
      <View style={s.head}>
        {onClose ? <Tap label="Close settings" style={s.close} onPress={onClose}><Icon name="close" size={22} color={C.text} width={2} /></Tap> : <View style={s.close} />}
        <Text maxFontSizeMultiplier={1.2} style={s.big} accessibilityRole="header">Settings</Text>
      </View>
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">

      <Group title="Appearance">
        <Segmented label="Appearance" value={look} onPick={onLook} options={[["system", "System"], ["light", "Light"], ["dark", "Dark"]]} />
      </Group>

      {/* V3.01 LI-9 (spec 04 §6): kept per member on this phone */}
      <Group title="Motion">
        <Segmented label="Motion" value={prefs.motion} onPick={(motion) => void setPrefs({ motion })} options={[["full", "Full"], ["calm", "Calm"], ["minimal", "Minimal"]]} />
        <View style={s.line} />
        <Row label="Animated background" hint="The moving smoke on sign-in and Home. Off shows a still picture." value={prefs.animatedBackground} onToggle={(animatedBackground) => void setPrefs({ animatedBackground })} last />
      </Group>
      <Text maxFontSizeMultiplier={1.3} style={s.note}>Follows your device's Reduce Motion setting. Calm slows the background drift and keeps feedback.</Text>

      {Platform.OS === "ios" && <Group title="Feel">
        <Row label="Haptic feedback" hint="Light taps for selections and results. Off when the device has haptics off." value={prefs.haptics} onToggle={(haptics) => void setPrefs({ haptics })} last />
      </Group>}

      <Group title="Personal">
        <Row label="Greet me by name" hint="Uses the first name on your account." value={prefs.greetByName} onToggle={(greetByName) => void setPrefs({ greetByName })} />
        <Row label="Continue where I left off" hint="From your own projects on this account." value={prefs.resume} onToggle={(resume) => void setPrefs({ resume })} last />
      </Group>

      {session && onPaper && <>
      <Group title="Board background">
        <View style={s.looks} accessibilityRole="radiogroup">
          {([["dots", "Dots"], ["grid", "Grid"], ["lines", "Lines"], ["plain", "Plain"]] as const).map(([v, name]) => (
            <Tap key={v} label={`${name} board`} selected={paper === v} style={[s.look, paper === v && s.lookOn]} onPress={() => onPaper(v)}>
              <Icon name={v} size={22} color={paper === v ? C.onInverse : C.text} width={v === "dots" ? 2.6 : 1.4} />
              <Text maxFontSizeMultiplier={1.2} style={[s.lookText, paper === v && { color: C.onInverse }]}>{name}</Text>
            </Tap>
          ))}
        </View>
      </Group>

      <Group title="Page shape">
        {/* the shape new lessons are drawn on; lessons already on the board keep theirs */}
        <View style={s.looks} accessibilityRole="radiogroup">
          {([["square", "Square", "1:1"], ["portrait", "Portrait", "9:16"], ["landscape", "Landscape", "16:9"]] as const).map(([v, name, ratio]) => (
            <Tap key={v} label={`${name} page, ${ratio}`} selected={session.shape === v} style={[s.look, { height: 84 }, session.shape === v && s.lookOn]} onPress={() => { session.setShape(v); void AsyncStorage.setItem("tutor.shape", v); }}>
              <Icon name={v} size={22} color={session.shape === v ? C.onInverse : C.text} width={1.6} />
              <Text maxFontSizeMultiplier={1.2} style={[s.lookText, session.shape === v && { color: C.onInverse }]}>{name}</Text>
              <Text maxFontSizeMultiplier={1.2} style={[s.ratio, session.shape === v && { color: C.onInverse }]}>{ratio}</Text>
            </Tap>
          ))}
        </View>
      </Group>

      <Group title="Learning">
        <Row icon="brain" label="What I have learned" detail={`${learned.length}`} onPress={() => setOpenLearned(!openLearned)} open={openLearned} disabled={!learned.length} last={!openLearned || !learned.length} />
        {openLearned && learned.length > 0 && (
          <View style={s.inner}>
            {learned.map((l) => <Text key={l} style={s.muted}>• {l}</Text>)}
            <Tap label="Forget everything learned" style={[s.btn, { alignSelf: "flex-start" }]} onPress={() => session.forget()}><Text style={[s.text, { color: C.error }]}>Forget all</Text></Tap>
          </View>
        )}
      </Group>

      </>}

      <Group title="Account">
        <Row icon="user" label={email ?? "Signed in"} hint="Archloom account" />
        <Row icon="signout" label="Sign out" onPress={signOut} last />
      </Group>

      {__DEV__ && session && (
        <Group title="Development">
          <Row icon="replay" label="Rehearse" hint="Practice lessons, no AI" value={session.rehearse} onToggle={(on) => { session.setRehearse(on); void AsyncStorage.setItem("tutor.rehearse", on ? "on" : "off"); }} last />
        </Group>
      )}

      <Text style={s.footer}>Tutor · {TUTOR_ORIGIN ? TUTOR_ORIGIN.replace(/^https?:\/\//, "") : "off"}</Text>
    </ScrollView>
    </View>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ marginTop: 26 }}>
    <Text maxFontSizeMultiplier={1.2} style={s.h}>{title.toUpperCase()}</Text>
    <Glass radius={26}><View style={s.group}>{children}</View></Glass>
  </View>
);
// one choice of a few, as UI-23 23c: the picked one a black pill
function Segmented<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([v, name]) => (
        <Tap key={v} label={`${label}: ${name}`} selected={value === v} style={[s.segItem, value === v && s.segOn]} onPress={() => onPick(v)}>
          <Text maxFontSizeMultiplier={1.2} style={[s.segText, value === v && { color: C.onInverse }]}>{name}</Text>
        </Tap>
      ))}
    </View>
  );
}
// one settings row: an outline icon, a label with a hint, and on the right a switch, a value, or a chevron. The whole row is the button
function Row({ icon, label, hint, detail, value, onToggle, onPress, chevron, open, disabled, last }: { icon?: IconName; label: string; hint?: string; detail?: string; value?: boolean; onToggle?: (on: boolean) => void; onPress?: () => void; chevron?: boolean; open?: boolean; disabled?: boolean; last?: boolean }) {
  return (
    <Tap label={label} disabled={disabled} selected={value ?? open} onPress={onToggle ? () => onToggle(!value) : onPress ?? (() => undefined)} style={s.rowTap}>
      {icon && <View style={s.badge}><Icon name={icon} size={24} color={C.text} width={1.6} /></View>}
      <View style={[s.rowBody, !last && s.line]}>
        <View style={{ flex: 1, paddingVertical: 12 }}>
          <Text maxFontSizeMultiplier={1.3} style={s.text}>{label}</Text>
          {hint && <Text maxFontSizeMultiplier={1.3} style={s.muted}>{hint}</Text>}
        </View>
        {detail !== undefined && <Text maxFontSizeMultiplier={1.3} style={s.detail}>{detail}</Text>}
        {onToggle && <Toggle on={value} />}
        {(chevron || open !== undefined) && <View style={open ? { transform: [{ rotate: "90deg" }] } : undefined}><Icon name="chevronRight" size={18} color={C.control} /></View>}
      </View>
    </Tap>
  );
}
const Chip = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => (
  <Tap label={label} selected={on} onPress={onPress} style={[s.chip, on && s.chipOn]}><Text maxFontSizeMultiplier={1.2} style={[s.chipText, on && { color: C.onInverse }]}>{label}</Text></Tap>
);

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.base },
  head: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.glassSmall, borderWidth: StyleSheet.hairlineWidth, borderColor: C.rim },
  big: { fontSize: 19, fontWeight: "600", color: C.text },
  h: { fontSize: 14, fontWeight: "600", letterSpacing: 1.2, color: C.faint, marginLeft: 4, marginBottom: 10 },
  group: { borderRadius: 26, overflow: "hidden", borderCurve: "continuous" },
  note: { color: C.muted, fontSize: 15, lineHeight: 21, marginTop: 10, marginHorizontal: 6 },
  seg: { flexDirection: "row", padding: 6, gap: 4 },
  segItem: { flex: 1, minHeight: 44, borderRadius: 22 },
  segOn: { backgroundColor: C.inverse },
  segText: { color: C.text, fontSize: 16, fontWeight: "500" },
  rowTap: { flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 16, paddingLeft: 20, borderRadius: 0, minHeight: 62 },
  rowBody: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 18, minHeight: 62 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  badge: { width: 28, alignItems: "center", justifyContent: "center" },
  detail: { color: C.muted, fontSize: 16 },
  inner: { padding: 14, paddingTop: 4, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  looks: { flexDirection: "row", gap: 6, padding: 8 },
  look: { flex: 1, height: 68, gap: 4, borderRadius: 18, backgroundColor: C.tint },
  lookOn: { backgroundColor: C.inverse },
  ratio: { color: C.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
  lookText: { color: C.text, fontSize: 13, fontWeight: "700" },
  chips: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10 },
  text: { color: C.text, fontSize: 17, fontWeight: "500" },
  muted: { color: C.muted, fontSize: 13, lineHeight: 18 },
  footer: { color: C.control, fontSize: 12, textAlign: "center", marginTop: 24 },
  btn: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: C.base },
  primary: { backgroundColor: C.inverse },
  primaryText: { color: C.onInverse, fontSize: 15, fontWeight: "700" },
  chip: { minWidth: 0, minHeight: 36, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.base },
  chipOn: { backgroundColor: C.inverse },
  chipText: { color: C.text, fontSize: 13, fontWeight: "600" },
  input: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.base, fontSize: 16, color: C.text },
}));
