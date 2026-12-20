// Version history: the web's canvas-history.tsx as an iOS sheet, with its texts and rules. Create and restore are server
// operations with their own operation ID and expectedRevision (G3); restore holds the autosave, commits on the server,
// then the project is loaded again from the restored revision. Restoring an architecture-only version asks first.
// ponytail: CANVAS versions have no preview on the board yet (the web shows one); add it with the board's preview mode.
// R3.11 (spec 03 §5.6): a legacy project passes `legacy` and a read-only api: rows get Preview, nothing is created or restored.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { BoardApiError, LEGACY_TEXT, type BoardState, type DocumentSync, type ReadOnlyHistoryApi, type VersionMeta, type WritableHistoryApi } from "@nx-learning/canvas-sync";
import { C, themed } from "./theme.ts";
import { Icon, Tap } from "./ui.tsx";

export const MAX_CANVAS_VERSIONS = 50;
const TEXT = {
  legacyLabel: "Architecture only, before migration",
  legacyConfirm: "Restore the architecture from this version?",
  legacyDetail: "Components and connections are replaced by this version. Stories, scenes and notes on the canvas are kept.",
  unsafe: "Save your changes before creating or restoring a version.",
  created: "Version created", restored: "Version restored",
  limit: `Version limit reached. A project keeps at most ${MAX_CANVAS_VERSIONS} versions.`,
  notSaved: "Save the canvas before creating a version.",
  conflict: "The canvas changed elsewhere. Load the latest canvas, then try again.",
  missing: "This version is no longer available.",
  readOnly: "This canvas cannot be changed right now.",
  refused: "The request was refused. Check your access and try again.",
  failed: "The request did not complete. Check your connection and try again.",
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

// edit: create and restore (CANVAS); absent, the sheet only lists. legacy: a Preview per row, the version shown on the board
type Props = { api: ReadOnlyHistoryApi; projectId: string; writer: boolean; onClose: () => void; onUnauthorized: () => void; onAccessLost: () => void;
  edit?: { api: WritableHistoryApi; sync: DocumentSync; state: BoardState; onRestored: () => void };
  legacy?: { previewing: string | null; onPreview: (versionId: string | null) => void; onRetry: () => void } };

export default function History({ api, projectId, writer: canWrite, edit, legacy, onClose, onUnauthorized, onAccessLost }: Props) {
  const writer = canWrite && !!edit, state = edit?.state ?? { status: "idle", unsafe: false };
  const [versions, setVersions] = useState<VersionMeta[]>(), [failed, setFailed] = useState(false);
  const [naming, setNaming] = useState<string | null>(null), [working, setWorking] = useState(false), [message, setMessage] = useState<string | null>(null);
  const live = useRef(true); useEffect(() => () => { live.current = false; }, []);
  const settled = !state.unsafe && state.status !== "conflict";
  const full = (versions ?? []).filter((v) => v.kind === "CANVAS").length >= MAX_CANVAS_VERSIONS;
  const canChange = writer && settled && !working;

  const failure = (error: unknown): string => {
    const code = error instanceof BoardApiError ? error.code : "UNAVAILABLE";
    if (code === "UNAUTHORIZED") onUnauthorized();
    if (code === "FORBIDDEN" || code === "PROJECT_NOT_FOUND") onAccessLost();
    return code === "VERSION_LIMIT_REACHED" ? TEXT.limit : code === "CANVAS_NOT_SAVED" ? TEXT.notSaved
      : code === "REVISION_CONFLICT" ? TEXT.conflict : code === "VERSION_NOT_FOUND" ? TEXT.missing
        : code === "READ_ONLY" ? TEXT.readOnly : code === "UNAVAILABLE" ? TEXT.failed : TEXT.refused;
  };
  const list = async () => {
    setFailed(false); setVersions(undefined);
    try { const v = await api.versions(projectId); if (live.current) setVersions(v); }
    catch (e) { if (live.current) { failure(e); setFailed(true); } }
  };
  useEffect(() => { void list(); }, []);

  const create = async (name: string) => {
    if (!edit) return;
    const { api, sync } = edit;
    setWorking(true); setMessage(null);
    try {
      await api.createVersion(projectId, { operationId: crypto.randomUUID(), expectedRevision: sync.revision, name: name.trim() });
      if (!live.current) return;
      setNaming(null); setMessage(TEXT.created); await list();
    } catch (e) { if (live.current) setMessage(failure(e)); }
    finally { if (live.current) setWorking(false); }
  };
  // G3: hold the autosave (waits for a save in flight), commit on the server, then the project loads again
  const restore = async (v: VersionMeta) => {
    if (!edit) return;
    const { api, sync, onRestored } = edit;
    setWorking(true); setMessage(null);
    await sync.hold();
    let committed = false;
    try {
      await api.restore(projectId, v.id, { operationId: crypto.randomUUID(), expectedRevision: sync.revision });
      committed = true;
      onRestored();
    } catch (e) {
      if (committed) { onRestored(); return; }
      sync.release();
      if (live.current) setMessage(failure(e));
      if (e instanceof BoardApiError && (e.code === "REVISION_CONFLICT" || e.code === "READ_ONLY")) onRestored();
    } finally { if (live.current) setWorking(false); }
  };
  const ask = (v: VersionMeta) => Alert.alert(v.kind === "LEGACY_ARCHITECTURE" ? TEXT.legacyConfirm : `Restore V${v.versionNumber}?`,
    v.kind === "LEGACY_ARCHITECTURE" ? TEXT.legacyDetail : `The canvas goes back to "${v.name}". The current canvas stays in history only if you created a version of it.`,
    [{ text: "Cancel", style: "cancel" }, { text: v.kind === "LEGACY_ARCHITECTURE" ? "Restore architecture" : "Restore", onPress: () => void restore(v) }]);

  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Tap label="Close history" style={s.close} onPress={onClose}><Icon name="close" size={22} color={C.text} width={2} /></Tap>
        <View style={{ alignItems: "center" }}><Text style={s.big}>History</Text><Text style={s.muted}>{versions ? `${versions.length} versions` : "Saved versions"}</Text></View>
        <View style={{ width: 48 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {writer ? naming === null
          ? <Tap label="Create version" disabled={!canChange || full || (edit?.sync.revision ?? 0) < 1} style={[s.btn, s.primary, (!canChange || full || (edit?.sync.revision ?? 0) < 1) && { opacity: 0.5 }]} onPress={() => setNaming("")}>
              <Icon name="plus" size={18} color={C.onAction} width={2} /><Text style={[s.btnText, { color: C.onAction }]}>Create version</Text>
            </Tap>
          : <View style={s.card}>
              <Text style={s.muted}>Version name</Text>
              <TextInput style={s.input} value={naming} onChangeText={setNaming} maxLength={100} autoFocus accessibilityLabel="Version name" placeholder="For example: Before the new intro" placeholderTextColor={C.muted}
                returnKeyType="done" onSubmitEditing={() => { if (naming.trim()) void create(naming); }} />
              <View style={s.actions}>
                <Tap label="Cancel" style={s.btn} onPress={() => setNaming(null)}><Text style={s.btnText}>Cancel</Text></Tap>
                <Tap label="Create" disabled={!naming.trim() || !canChange} style={[s.btn, s.primary, (!naming.trim() || !canChange) && { opacity: 0.5 }]} onPress={() => void create(naming)}>
                  {working ? <ActivityIndicator color={C.onAction} /> : <Text style={[s.btnText, { color: C.onAction }]}>Create</Text>}
                </Tap>
              </View>
            </View>
          : <Text style={s.muted}>{legacy ? LEGACY_TEXT.historyFooter : "You can view versions. Only owners and editors can create or restore them."}</Text>}
        {writer && !settled && <Text style={s.muted} accessibilityRole="text">{TEXT.unsafe}</Text>}
        {message && <Text style={message === TEXT.created || message === TEXT.restored ? s.muted : s.error} accessibilityRole={message === TEXT.created ? "text" : "alert"}>{message}</Text>}
        {failed ? <View style={s.card}><Text style={s.error}>{LEGACY_TEXT.versionsError}</Text><Tap label="Retry" style={s.btn} onPress={() => (legacy ? legacy.onRetry() : void list())}><Text style={s.btnText}>Retry</Text></Tap></View>
          : !versions ? <ActivityIndicator />
            : !versions.length ? <View style={s.card}><Text style={s.name}>No saved versions</Text><Text style={s.muted}>{writer ? "Create a version to keep a named checkpoint of this canvas." : "Versions created by owners and editors appear here."}</Text></View>
              : versions.map((v) => (
                <View key={v.id} style={s.row}>
                  <Text style={s.number}>V{v.versionNumber}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name} numberOfLines={1}>{v.name}</Text>
                    <Text style={s.muted}>{v.kind === "LEGACY_ARCHITECTURE" ? `${TEXT.legacyLabel} · ` : ""}{when(v.createdAt)} · revision {v.sourceRevision}</Text>
                  </View>
                  {legacy && <Tap label={legacy.previewing === v.id ? "Close preview" : `Preview V${v.versionNumber}`} style={s.btn}
                    onPress={() => legacy.onPreview(legacy.previewing === v.id ? null : v.id)}><Text style={s.btnText}>{legacy.previewing === v.id ? "Close preview" : "Preview"}</Text></Tap>}
                  {writer && <Tap label={`Restore V${v.versionNumber}`} disabled={!canChange} style={[s.btn, !canChange && { opacity: 0.5 }]} onPress={() => ask(v)}><Text style={s.btnText}>Restore</Text></Tap>}
                </View>
              ))}
      </ScrollView>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.base },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  big: { fontSize: 19, fontWeight: "700", color: C.text },
  muted: { color: C.muted, fontSize: 13, lineHeight: 18 },
  error: { color: C.error, fontSize: 14 },
  card: { backgroundColor: C.surface, borderRadius: 18, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 18, padding: 14 },
  number: { fontSize: 15, fontWeight: "700", color: C.text, minWidth: 34 },
  name: { fontSize: 16, fontWeight: "600", color: C.text },
  input: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text, backgroundColor: C.base },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },
  btn: { flexDirection: "row", gap: 6, paddingHorizontal: 16, minHeight: 44, minWidth: 44, borderRadius: 20, backgroundColor: C.hover, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: C.action },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
}));
