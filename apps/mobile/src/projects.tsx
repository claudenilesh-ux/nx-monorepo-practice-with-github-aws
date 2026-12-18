// The member's projects: their own and those shared with them (express-api, the same ProjectsApi as the web). The Owner
// creates, renames, deletes and shares, with the web's rules and texts (editor.tsx, share-dialog.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, SectionList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ProjectsApi, ProjectsApiError, type AccessRole, type ApiProject, type Collaborator, type CollaboratorRole } from "@nx-learning/canvas-sync";
import { validateProjectName } from "@nx-learning/project-data";
import { C, themed } from "./theme.ts";
import { Icon, Tap } from "./ui.tsx";

export type Item = ApiProject & { accessRole: AccessRole };
type Props = { api: ProjectsApi; top: number; onOpen: (project: Item) => void; onSettings: () => void; onUnauthorized: () => void };
type Naming = { mode: "create" } | { mode: "rename"; project: Item };

export default function Projects({ api, top, onOpen, onSettings, onUnauthorized }: Props) {
  const [items, setItems] = useState<Item[]>(), [error, setError] = useState<string>(), [loading, setLoading] = useState(false);
  const [naming, setNaming] = useState<Naming>(), [sharing, setSharing] = useState<Item>();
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

  // the web's two lists: the member's own projects, then those shared with them
  const own = items?.filter((p) => p.accessRole === "OWNER") ?? [], shared = items?.filter((p) => p.accessRole !== "OWNER") ?? [];
  const sections = [{ title: "My projects", data: own }, ...(shared.length ? [{ title: "Shared with me", data: shared }] : [])];
  return (
    <View style={[s.page, { paddingTop: top + 8 }]}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">Projects</Text>
        <Tap label="Settings" style={s.round} onPress={onSettings}><Icon name="gear" size={22} color={C.text} /></Tap>
        <Tap label="New project" style={[s.round, s.add]} onPress={() => setNaming({ mode: "create" })}><Icon name="plus" size={22} color={C.onAction} width={2.2} /></Tap>
      </View>
      {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
      <SectionList sections={items ? sections : []} keyExtractor={(p) => p.id} stickySectionHeadersEnabled={false} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ paddingBottom: 40 }}
        renderSectionHeader={({ section }) => <Text style={s.section}>{section.title}{section.data.length ? ` · ${section.data.length}` : ""}</Text>}
        renderSectionFooter={({ section }) => section.title === "My projects" && !section.data.length && !error ? <Text style={s.empty}>No projects yet. Tap + to create one.</Text> : null}
        renderItem={({ item }) => (
          // the ⋯ button sits beside the row's Tap, not in it: a Tap inside a Tap fired both (the menu and Open)
          <View style={s.row}>
            <Tap label={`Open ${item.name}`} style={s.open} onPress={() => onOpen(item)} onLongPress={() => menu(item)}>
              <View style={s.tile}><Text style={s.tileText}>{item.name.trim().charAt(0).toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                <Text style={s.meta}>{item.accessRole === "OWNER" ? "" : item.accessRole === "EDITOR" ? "Editor · " : "Viewer · "}Edited {new Date(item.updatedAt).toLocaleDateString()}</Text>
              </View>
            </Tap>
            {item.accessRole === "OWNER" && <Tap label={`Actions for ${item.name}`} style={s.more} onPress={() => menu(item)}><Icon name="more" size={22} color={C.muted} width={3} /></Tap>}
          </View>
        )} />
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

const s = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: C.base, paddingHorizontal: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  title: { flex: 1, fontSize: 32, fontWeight: "700", color: C.text },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  add: { backgroundColor: C.action, borderColor: C.action },
  row: { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 18, paddingVertical: 12, paddingLeft: 12, paddingRight: 4, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  more: { padding: 10 },
  open: { flex: 1, flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 12 },
  tile: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.hover, alignItems: "center", justifyContent: "center" },
  tileText: { fontSize: 18, fontWeight: "700", color: C.text },
  name: { fontSize: 17, fontWeight: "600", color: C.text },
  meta: { fontSize: 13, color: C.muted, marginTop: 3 },
  empty: { color: C.muted, textAlign: "center", marginTop: 24 },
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
