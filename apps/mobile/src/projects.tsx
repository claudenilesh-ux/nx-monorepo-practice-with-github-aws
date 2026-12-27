// The member's projects: their own and those shared with them (express-api, the same ProjectsApi as the web). The Owner
// creates, renames, deletes and shares, with the web's rules and texts (editor.tsx, share-dialog.tsx).
// V3.01 LI-5: the personal Home (spec 04 §2, UI-23 mock 20b): day line and greeting by first name, the Continue card from
// the local "last opened" record, up to 3 subject chips, the projects as one typographic glass list with procedural
// covers, and the Ask bar, on the still ground. Access is unchanged: the list is exactly what the server returns.
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { ProjectsApi, ProjectsApiError, type AccessRole, type ApiProject, type Collaborator, type CollaboratorRole } from "@nx-learning/canvas-sync";
import { greeting, relativeDay, roleLabel, subjectCounts, subjectOf, type Resume, type Subject } from "@nx-learning/canvas-core";
import { validateProjectName } from "@nx-learning/project-data";
import { tokens } from "@nx-learning/design-tokens";
import { haptic } from "./haptics.ts";
import { Cover, Ground, Scrim, resumes, usePrefs } from "./living.tsx";
import { C, themed } from "./theme.ts";
import { Breathe, Enter, Fade, Glass, Icon, Tap } from "./ui.tsx";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { VOICE, pickDoc, pickPicture, stopSpeaking } from "./platform.ts";

export type Item = ApiProject & { accessRole: AccessRole };
/** How a project is opened from Home: at a stored story (Continue), or with a question for its chat (the Ask bar). */
// ask: a question from Home's Ask bar; pic, doc or clip (a voice recording's file) go with it to the chat, which shows
// them in its composer or turns the clip into words with its own paths
export type Opening = { story?: string; ask?: string; pic?: string; doc?: { name: string; text: string }; clip?: string };
type Props = { api: ProjectsApi; top: number; bottom: number; userId: string; firstName?: string | null; onOpen: (project: Item, how?: Opening) => void; onSettings: () => void; onUnauthorized: () => void };
type Naming = { mode: "create" } | { mode: "rename"; project: Item };

// Home shows the latest projects; View all opens the whole list, searchable, in pages
const RECENT = 6, PAGE = 10;

export default function Projects({ api, top, bottom, userId, firstName, onOpen, onSettings, onUnauthorized }: Props) {
  const [items, setItems] = useState<Item[]>(), [error, setError] = useState<string>(), [loading, setLoading] = useState(false);
  const [naming, setNaming] = useState<Naming>(), [sharing, setSharing] = useState<Item>();
  const [resume, setResume] = useState<Resume | null>(null), [only, setOnly] = useState<Subject>(), [ask, setAsk] = useState("");
  const [all, setAll] = useState(false), [find, setFind] = useState(""), [page, setPage] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null), headY = useRef(0);
  const prefs = usePrefs(), { width } = useWindowDimensions();
  const load = useCallback(async () => {
    setLoading(true); setError(undefined);
    try {
      const [own, shared] = await Promise.all([api.list(), api.listShared()]);
      setItems([...own.map((p) => ({ ...p, accessRole: "OWNER" as const })), ...shared].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    } catch (e) {
      if (e instanceof ProjectsApiError && e.code === "UNAUTHORIZED") onUnauthorized();
      else setError("Projects could not be loaded. Check that the Archloom services are running, then pull to retry.");
    } finally { setLoading(false); }
  }, [api, onUnauthorized]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (prefs.resume) void resumes.read(userId).then(setResume); else setResume(null); }, [userId, prefs.resume]);
  // the record points at a project the server no longer lists for this member (removed, or access lost): dropped silently
  useEffect(() => { if (items && resume && !items.some((p) => p.id === resume.projectId)) { setResume(null); void resumes.clear(userId); } }, [items, resume, userId]);

  const fail = (e: unknown, fallback: string) => {
    if (e instanceof ProjectsApiError && e.code === "UNAUTHORIZED") return onUnauthorized();
    Alert.alert(e instanceof ProjectsApiError && e.code === "SLUG_CONFLICT" ? "A project with this slug already exists." : e instanceof ProjectsApiError && (e.code === "FORBIDDEN" || e.code === "PROJECT_NOT_FOUND") ? "You no longer have access to this project." : fallback);
    if (e instanceof ProjectsApiError && (e.code === "FORBIDDEN" || e.code === "PROJECT_NOT_FOUND")) void load();
  };
  const remove = (p: Item) => Alert.alert(`Delete ${p.name}?`, "The project, its canvas and its history are deleted for everyone. This cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => { try { await api.delete(p.id); setItems((x) => x?.filter((i) => i.id !== p.id)); } catch (e) { fail(e, "Unable to delete the project. Try again."); } } },
  ]);
  // the Owner's actions on one project, as the web's project menu
  const menu = (p: Item) => p.accessRole === "OWNER" && Alert.alert(p.name, undefined, [
    { text: "Rename", onPress: () => setNaming({ mode: "rename", project: p }) },
    { text: "Share", onPress: () => setSharing(p) },
    { text: "Delete", style: "destructive", onPress: () => remove(p) },
    { text: "Cancel", style: "cancel" },
  ]);

  const hello = greeting(new Date(), firstName, prefs.greetByName);
  const list = items ?? [], shown = only ? list.filter((p) => subjectOf(p.name) === only) : list;
  const many = shown.length > RECENT + 2, words = find.trim().toLowerCase(); // one or two more rows are not worth a button
  const found = many && all && words ? shown.filter((p) => p.name.toLowerCase().includes(words)) : shown;
  const pages = Math.max(1, Math.ceil(found.length / PAGE)), at = Math.min(page, pages - 1); // a deleted project can shorten the list under the open page
  const rows = !many ? shown : all ? found.slice(at * PAGE, (at + 1) * PAGE) : found.slice(0, RECENT);
  const turn = (to: number) => { setPage(to); scroll.current?.scrollTo({ y: Math.max(0, headY.current - top - 8), animated: true }); };
  const chips = subjectCounts(list.map((p) => p.name));
  const going = resume && list.find((p) => p.id === resume.projectId);
  // the Ask bar: the chat lives in a project, so a question goes to the one last opened (else the latest updated)
  const askIn = going ?? list[0];
  const sendAsk = () => { const q = ask.trim(); if (!q || !askIn) return; haptic("chat.send"); setAsk(""); onOpen(askIn, { ask: q }); };
  // + : a picture or a document opens the chat with it in the composer; the mic: tap to record, tap again to send
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [rec, setRec] = useState(false);
  const carry = (with_: Opening) => { if (!askIn) return; const q = ask.trim(); setAsk(""); onOpen(askIn, { ...with_, ask: q || undefined }); };
  const add = () => Alert.alert("Add", undefined, [
    { text: "Picture", onPress: () => void pickPicture().then((pic) => pic && carry({ pic })).catch(() => Alert.alert("That picture could not be opened.")) },
    { text: "Document (PDF, TXT, MD)", onPress: () => void pickDoc().then((doc) => doc && carry({ doc })).catch(() => Alert.alert("That document could not be opened. Try a PDF, TXT or MD file.")) },
    { text: "Cancel", style: "cancel" },
  ]);
  const talk = async () => {
    if (rec) { setRec(false); try { await recorder.stop(); } catch { /* already stopped */ } if (recorder.uri) { haptic("chat.send"); carry({ clip: recorder.uri }); } return; }
    if (!(await requestRecordingPermissionsAsync()).granted) { Alert.alert("The microphone is not allowed. Allow it in Settings, or type instead."); return; }
    stopSpeaking(); await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }); await recorder.prepareToRecordAsync(); recorder.record(); setRec(true);
  };
  const cardW = width - 32, cardH = Math.round(cardW * 0.62);
  return (
    <View style={s.page}>
      <Ground />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: top + 8, paddingHorizontal: 16, paddingBottom: bottom + 110, gap: 18, width: "100%", maxWidth: tokens.size.pageMax, alignSelf: "center" }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { haptic("projects.refreshThreshold"); void load(); }} />}>
        <View style={s.bar}>
          <Tap label="Settings" style={s.round} onPress={onSettings}><Icon name="gear" size={22} color={C.text} /></Tap>
          <Tap label="New project" style={[s.round, s.add]} onPress={() => setNaming({ mode: "create" })}><Icon name="plus" size={22} color={C.onAction} width={2.2} /></Tap>
        </View>
        <View>
          <Text style={s.eyebrow}>{hello.day.toUpperCase()}</Text>
          <Text style={s.display} accessibilityRole="header">{hello.lead}{hello.name ? <>{"\n"}<Text style={s.strong}>{hello.name}</Text></> : null}</Text>
        </View>
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        {going && (
          <Tap label={`Resume ${resume.title}${resume.scenes ? `, scene ${resume.scene} of ${resume.scenes}` : ""}`} style={[s.continue, { width: cardW, height: cardH }]} onPress={() => onOpen(going, { story: resume.story })}>
            <View style={StyleSheet.absoluteFill}><Cover id={going.id} title={going.name} story={resume.title} width={cardW} height={cardH} radius={28} /><Scrim title={going.name} story={resume.title} width={cardW} height={cardH} radius={28} /></View>
            <View style={s.cardBody}>
              {!!resume.scenes && <Text style={s.tag}>Scene {resume.scene} of {resume.scenes}</Text>}
              <Text style={s.coverTitle} numberOfLines={3}>{resume.title}</Text>
              <View style={{ flex: 1 }} />
              <View style={s.resume}><Text style={s.resumeText}>Resume</Text></View>
            </View>
          </Tap>
        )}
        {chips.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {chips.map((c) => (
                <Tap key={c.subject} label={`${c.label}, ${c.count} project${c.count === 1 ? "" : "s"}`} selected={only === c.subject} style={[s.chip, only === c.subject && s.chipOn]} onPress={() => setOnly(only === c.subject ? undefined : c.subject)}>
                  <View style={s.chipDot}><Cover id={c.subject} title={c.label} width={24} height={24} radius={12} /></View>
                  <Text style={[s.chipText, only === c.subject && { color: C.onInverse }]}>{c.label} · {c.count}</Text>
                </Tap>
              ))}
            </View>
          </ScrollView>
        )}
        {!items && !error && ( // the list's shape while it loads, so nothing jumps when the projects arrive
          <View accessibilityRole="progressbar" accessibilityLabel="Loading projects">
            <Breathe><Glass radius={28}>{[0, 1, 2, 3].map((i) => (
              <View key={i} style={[s.row, { gap: 14 }, i < 3 && s.line]}><View style={[s.bone, { width: 46, height: 46, borderRadius: 14 }]} /><View style={{ gap: 8 }}><View style={[s.bone, { width: 150, height: 14 }]} /><View style={[s.bone, { width: 90, height: 11 }]} /></View></View>
            ))}</Glass></Breathe>
          </View>
        )}
        {items && !list.length && !error ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Your loom is waiting.</Text>
            <Text style={s.sub}>Make a project, ask anything in its chat, and turn the answer into a visual story.</Text>
            <Tap label="New project" style={s.pill} onPress={() => setNaming({ mode: "create" })}><Text style={s.pillText}>New project</Text></Tap>
          </View>
        ) : !!shown.length && <>
          <View style={s.listHead} onLayout={(e) => { headY.current = e.nativeEvent.layout.y; }}>
            <Text style={[s.eyebrow, { flex: 1, marginBottom: 0 }]}>{many && !all ? "RECENT PROJECTS" : "PROJECTS"}</Text>
            {many && <Tap label={all ? "Show recent projects" : `View all ${shown.length} projects`} style={s.viewAll} onPress={() => { setAll(!all); setFind(""); setPage(0); }}><Text style={s.viewAllText}>{all ? "Show recent" : `View all ${shown.length}`}</Text></Tap>}
          </View>
          {many && all && <TextInput style={s.search} value={find} onChangeText={(t) => { setFind(t); setPage(0); }} placeholder="Search projects" placeholderTextColor={C.muted} accessibilityLabel="Search projects" autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />}
          {!rows.length ? <Text style={s.sub} accessibilityLiveRegion="polite">No project is called “{find.trim()}”.</Text> : <View>
            <Glass radius={28}>
              {rows.map((item, i) => (
                // the ⋯ button sits beside the row's Tap, not in it: a Tap inside a Tap fired both (the menu and Open)
                <Enter key={item.id} index={i} style={[s.row, i < rows.length - 1 && s.line]}>
                  <Tap label={`Open ${item.name}`} style={s.open} onPress={() => onOpen(item)} onLongPress={() => menu(item)}>
                    <Cover id={item.id} title={item.name} width={46} height={46} radius={14} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                      <Text style={s.meta} numberOfLines={1}>{roleLabel(item.accessRole)} · {relativeDay(item.updatedAt, new Date())}</Text>
                    </View>
                  </Tap>
                  {item.accessRole === "OWNER" ? <Tap label={`Actions for ${item.name}`} style={s.more} onPress={() => menu(item)}><Icon name="more" size={22} color={C.muted} width={3} /></Tap>
                    : <View style={s.more}><Icon name="chevronRight" size={18} color={C.muted} /></View>}
                </Enter>
              ))}
            </Glass>
          </View>}
          {many && all && pages > 1 && (
            <View style={s.pages}>
              <Tap label="Previous page" disabled={at === 0} style={s.turn} onPress={() => turn(at - 1)}><Icon name="chevronLeft" size={22} color={C.text} /></Tap>
              <Text style={s.meta} accessibilityLiveRegion="polite">Page {at + 1} of {pages}</Text>
              <Tap label="Next page" disabled={at === pages - 1} style={s.turn} onPress={() => turn(at + 1)}><Icon name="chevronRight" size={22} color={C.text} /></Tap>
            </View>
          )}
        </>}
      </ScrollView>
      <Fade at="top" height={top + 8} solid={Math.max(0, top - 8)} />{/* rows scroll away before the clock, and soften under the Ask bar */}
      <Fade at="bottom" height={bottom + 84} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.dock} pointerEvents="box-none">
        {/* the home-bar gap sits on the row: KeyboardAvoidingView owns its own paddingBottom and would drop ours */}
        <View style={[s.askRow, { marginBottom: bottom + 8 }]}>
          <Glass radius={28} style={{ flex: 1 }}>
            <View style={s.askField}>
              <Tap label="Add a picture or a document" style={s.askBtn} disabled={!askIn || rec} onPress={add}><Icon name="plus" size={22} color={C.text} /></Tap>
              <TextInput style={s.askInput} value={ask} onChangeText={setAsk} placeholder={rec ? "Listening… tap the mic to send" : askIn ? "Ask anything…" : "Make a project to ask"} placeholderTextColor={C.muted}
                editable={!!askIn && !rec} returnKeyType="send" multiline submitBehavior="submit" maxLength={12000} onSubmitEditing={sendAsk} accessibilityLabel="Ask anything" />
              {VOICE && <Tap label={rec ? "Stop and send voice" : "Speak"} selected={rec} style={[s.askBtn, rec && s.recOn]} disabled={!askIn} onPress={() => void talk()}><Icon name="mic" size={22} color={rec ? C.onStatus : C.text} /></Tap>}
            </View>
          </Glass>
          <View style={s.sendBack}>{/* opaque: a faded Send must not show the row under it */}
            <Tap label="Send" disabled={!ask.trim() || !askIn} style={s.send} onPress={sendAsk}><Icon name="send" size={20} color={C.onAccent} width={2} /></Tap>
          </View>
        </View>
      </KeyboardAvoidingView>
      {naming && <NameSheet naming={naming} projects={items ?? []} onClose={() => setNaming(undefined)}
        onSave={async (name) => {
          try {
            if (naming.mode === "create") { const p = await api.create(name); setNaming(undefined); await load(); onOpen({ ...p, accessRole: "OWNER" }); }
            else { const p = await api.rename(naming.project.id, name); setItems((x) => x?.map((i) => i.id === p.id ? { ...i, ...p } : i)); setNaming(undefined); }
          } catch (e) { fail(e, naming.mode === "create" ? "Unable to create the project. Try again." : "Unable to rename the project. Try again."); }
        }} />}
      {sharing && <ShareSheet api={api} project={sharing} onClose={() => setSharing(undefined)} onUnauthorized={onUnauthorized} onAccessLost={() => { setSharing(undefined); void load(); }} />}
    </View>
  );
}

// Create or rename: the web's name rule (1–100 letters, numbers, spaces or hyphens; slug unique among the member's projects)
function NameSheet({ naming, projects, onSave, onClose }: { naming: Naming; projects: Item[]; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(naming.mode === "rename" ? naming.project.name : ""), [busy, setBusy] = useState(false);
  const check = validateProjectName(name, projects, naming.mode === "rename" ? naming.project.id : undefined);
  const save = async () => { if (busy || check.error || !check.name) return; setBusy(true); await onSave(check.name); setBusy(false); };
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={onClose} />
        <View style={s.card}>
          <Text style={s.cardTitle}>{naming.mode === "create" ? "New project" : "Rename project"}</Text>
          <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Project name" placeholderTextColor={C.muted} autoFocus maxLength={100} returnKeyType="done" onSubmitEditing={() => void save()} accessibilityLabel="Project name" />
          {!!name.trim() && check.error && <Text style={s.fieldError}>{check.error}</Text>}
          <View style={s.actions}>
            <Tap label="Cancel" style={s.btn} onPress={onClose}><Text style={s.btnText}>Cancel</Text></Tap>
            <Tap label={naming.mode === "create" ? "Create" : "Save"} disabled={busy || !!check.error} style={[s.btn, s.primary, (busy || !!check.error) && { opacity: 0.5 }]} onPress={() => void save()}>
              {busy ? <ActivityIndicator color={C.onAction} /> : <Text style={[s.btnText, { color: C.onAction }]}>{naming.mode === "create" ? "Create" : "Save"}</Text>}
            </Tap>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Share: the web's share dialog (grant by email as Viewer or Editor, change a role, remove access), Owner only
function ShareSheet({ api, project, onClose, onUnauthorized, onAccessLost }: { api: ProjectsApi; project: Item; onClose: () => void; onUnauthorized: () => void; onAccessLost: () => void }) {
  const [members, setMembers] = useState<Collaborator[]>(), [email, setEmail] = useState(""), [role, setRole] = useState<CollaboratorRole>("VIEWER");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const live = useRef(true); useEffect(() => () => { live.current = false; }, []);
  const fail = (cause: unknown) => {
    const code = cause instanceof ProjectsApiError ? cause.code : undefined;
    if (code === "UNAUTHORIZED") onUnauthorized();
    else if (code === "FORBIDDEN" || code === "PROJECT_NOT_FOUND") onAccessLost();
    else setError(code === "RECIPIENT_UNAVAILABLE" ? "No eligible account found. The recipient must register with a verified primary email."
      : code === "MEMBERSHIP_CONFLICT" ? "Access already exists." : code === "LOOKUP_RATE_LIMITED" ? "Too many lookup attempts. Please wait a minute and try again."
      : code === "RATE_LIMIT_UNAVAILABLE" ? "Sharing is temporarily unavailable. Please wait a minute and try again."
      : "Unable to load or update access. Retry to refresh the list.");
  };
  const refresh = useCallback(async () => { try { const m = await api.collaborators(project.id); if (live.current) setMembers(m); } catch (e) { if (live.current) fail(e); } }, [api, project.id]);
  useEffect(() => { void refresh(); }, [refresh]);
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); if (!live.current) return; setEmail(""); setRole("VIEWER"); setMessage("Access updated."); await refresh(); }
    catch (e) { if (live.current) fail(e); } finally { if (live.current) setBusy(false); }
  };
  const roles = (value: CollaboratorRole, onPick: (r: CollaboratorRole) => void, label: string) => (
    <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {(["VIEWER", "EDITOR"] as const).map((r) => (
        <Tap key={r} label={`${label}: ${r === "VIEWER" ? "Viewer" : "Editor"}`} selected={value === r} disabled={busy} style={[s.segItem, value === r && s.segOn]} onPress={() => onPick(r)}>
          <Text style={[s.segText, value === r && { color: C.onInverse }]}>{r === "VIEWER" ? "Viewer" : "Editor"}</Text>
        </Tap>
      ))}
    </View>
  );
  return (
    <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <View style={s.sheet}>
        <View style={s.sheetHead}>
          <Text style={s.cardTitle} numberOfLines={1}>Share {project.name}</Text>
          <Tap label="Done" style={s.btn} onPress={onClose}><Text style={s.btnText}>Done</Text></Tap>
        </View>
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={s.meta}>Manage who can access this project.</Text>
          <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="Enter email address" placeholderTextColor={C.muted} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} editable={!busy} accessibilityLabel="Email" />
          <View style={s.actions}>
            {roles(role, setRole, "Role")}
            <Tap label="Grant access" disabled={busy || !email.trim()} style={[s.btn, s.primary, (busy || !email.trim()) && { opacity: 0.5 }]} onPress={() => void run(() => api.grant(project.id, email.trim(), role))}>
              <Text style={[s.btnText, { color: C.onAction }]}>Grant access</Text>
            </Tap>
          </View>
          {!!error && <Text style={s.fieldError} accessibilityRole="alert">{error}</Text>}
          {!!message && <Text style={s.meta} accessibilityRole="text">{message}</Text>}
          <Text style={s.section}>People with access{members ? ` · ${members.length + 1} total` : ""}</Text>
          <View style={s.person}><View style={{ flex: 1 }}><Text style={s.name}>You</Text><Text style={s.meta}>Project owner</Text></View><Text style={s.meta}>Owner</Text></View>
          {!members ? <ActivityIndicator /> : members.length === 0 ? <Text style={s.meta}>No collaborators yet.</Text> : members.map((m) => (
            <View key={m.id} style={s.person}>
              <View style={{ flex: 1 }}><Text style={s.name} numberOfLines={1}>{m.email ?? "Identity unavailable"}</Text><Text style={s.meta}>Collaborator</Text></View>
              {roles(m.role, (r) => r !== m.role && void run(() => api.changeRole(project.id, m.id, r)), `Role for ${m.email ?? "collaborator"}`)}
              <Tap label={`Remove ${m.email ?? "collaborator"}`} disabled={busy} style={s.more} onPress={() => Alert.alert("Remove access?", m.email ?? undefined, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => void run(() => api.revoke(project.id, m.id)) }])}>
                <Icon name="trash" size={20} color={C.error} />
              </Tap>
            </View>
          ))}
          <Text style={s.meta}>Only people with access can open this project. Members see the canvas; your chat stays private.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const D = tokens.type.display;
const s = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: C.base },
  bar: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.glassSmall, borderWidth: StyleSheet.hairlineWidth, borderColor: C.rim, alignItems: "center", justifyContent: "center" },
  add: { backgroundColor: C.action, borderColor: C.action },
  eyebrow: { color: C.faint, fontSize: 13, fontWeight: "600", letterSpacing: 1.2, marginBottom: 6 },
  display: { color: C.display, fontSize: D.size, lineHeight: D.size * 1.05, fontWeight: "300", letterSpacing: D.tracking * D.size },
  strong: { color: C.text, fontWeight: "700" },
  continue: { borderRadius: 28, overflow: "hidden", alignItems: "stretch", justifyContent: "flex-start", shadowColor: "#101218", shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: 18 } },
  cardBody: { flex: 1, padding: 18, gap: 10 },
  tag: { alignSelf: "flex-start", overflow: "hidden", color: "#fff", fontSize: 12, fontWeight: "600", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.2)", borderWidth: 1, borderColor: "rgba(255,255,255,0.45)" },
  coverTitle: { color: "#fff", fontSize: 30, fontWeight: "400", letterSpacing: -0.6, textShadowColor: "rgba(0,0,0,0.28)", textShadowRadius: 14, textShadowOffset: { width: 0, height: 1 } },
  resume: { alignSelf: "flex-end", minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: "#fff", justifyContent: "center" },
  resumeText: { color: "#0f0f10", fontSize: 16, fontWeight: "600" },
  chip: { flexDirection: "row", gap: 8, minHeight: 44, paddingLeft: 8, paddingRight: 14, borderRadius: 22, backgroundColor: C.glassSmall, borderWidth: StyleSheet.hairlineWidth, borderColor: C.rim },
  chipOn: { backgroundColor: C.inverse, borderColor: C.inverse },
  chipDot: { width: 24, height: 24, borderRadius: 12, overflow: "hidden" },
  chipText: { color: C.text, fontSize: 15, fontWeight: "500" },
  listHead: { flexDirection: "row", alignItems: "center", minHeight: 44, marginBottom: -8 },
  pages: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  turn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: C.glassSmall },
  viewAll: { minHeight: 44, paddingLeft: 12, justifyContent: "center" },
  viewAllText: { color: C.text, fontSize: 15, fontWeight: "600" },
  search: { minHeight: 48, borderRadius: 24, paddingHorizontal: 18, fontSize: 17, color: C.text, backgroundColor: C.glassSmall, borderWidth: StyleSheet.hairlineWidth, borderColor: C.rim },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingLeft: 12, paddingRight: 4 },
  bone: { borderRadius: 7, backgroundColor: C.hover },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  open: { flex: 1, flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 14 },
  name: { fontSize: 17, fontWeight: "600", color: C.text },
  meta: { fontSize: 14, color: C.muted, marginTop: 3 },
  empty: { gap: 10, paddingVertical: 12 },
  emptyTitle: { color: C.text, fontSize: 24, fontWeight: "600" },
  sub: { color: C.muted, fontSize: 16, lineHeight: 23 },
  pill: { alignSelf: "flex-start", minHeight: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: C.action },
  pillText: { color: C.onAction, fontSize: 16, fontWeight: "600" },
  dock: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  askRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  askField: { flexDirection: "row", alignItems: "center", paddingHorizontal: 3 },
  askInput: { flex: 1, minHeight: 54, maxHeight: 140, paddingHorizontal: 4, paddingTop: 16, paddingBottom: 14, fontSize: 17, lineHeight: 22, color: C.text },
  askBtn: { width: 48, height: 48, minWidth: 48, minHeight: 48, borderRadius: 24 },
  recOn: { backgroundColor: C.error },
  sendBack: { borderRadius: 28, backgroundColor: C.surface },
  send: { width: 54, height: 54, borderRadius: 27, backgroundColor: C.accent },
  error: { color: C.error, marginVertical: 8 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.25)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: C.surface, borderRadius: 20, padding: 20, gap: 12 },
  cardTitle: { fontSize: 20, fontWeight: "700", color: C.text, flexShrink: 1 },
  input: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, backgroundColor: C.base },
  fieldError: { color: C.error, fontSize: 13 },
  actions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10 },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: C.hover, minWidth: 64, alignItems: "center" },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
  sheet: { flex: 1, backgroundColor: C.base, padding: 16 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 8, marginBottom: 8 },
  section: { fontSize: 15, fontWeight: "600", color: C.muted, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  person: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.border },
  seg: { flexDirection: "row", backgroundColor: C.hover, borderRadius: 10, padding: 2 },
  segItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  segOn: { backgroundColor: C.text },
  segText: { fontSize: 13, color: C.text, fontWeight: "600" },
}));
