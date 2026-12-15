// The member's projects: their own and those shared with them (express-api, the same ProjectsApi as the web).
import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { ProjectsApi, ProjectsApiError, type AccessRole, type ApiProject } from "@nx-learning/canvas-sync";
import { C, themed } from "./theme.ts";
import { Icon, Tap } from "./ui.tsx";

export type Item = ApiProject & { accessRole: AccessRole };
type Props = { api: ProjectsApi; email?: string; top: number; onOpen: (project: Item) => void; onSignOut: () => void; onUnauthorized: () => void };

export default function Projects({ api, email, top, onOpen, onSignOut, onUnauthorized }: Props) {
  const [items, setItems] = useState<Item[]>(), [error, setError] = useState<string>(), [loading, setLoading] = useState(false);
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
  return (
    <View style={[s.page, { paddingTop: top + 8 }]}>
      <View style={s.head}>
        <View style={{ flex: 1 }}><Text style={s.title} accessibilityRole="header">My Projects</Text>{email && <Text style={s.who} numberOfLines={1}>{email}</Text>}</View>
        <Tap label="Sign out" style={s.out} onPress={onSignOut}><Text style={s.outText}>Sign out</Text></Tap>
      </View>
      {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
      <FlatList data={items ?? []} keyExtractor={(p) => p.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListEmptyComponent={items && !error ? <Text style={s.empty}>No projects yet. Create one on the web.</Text> : undefined}
        renderItem={({ item }) => (
          <Tap label={`Open ${item.name}`} style={s.row} onPress={() => onOpen(item)}>
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>{item.name}</Text>
              <Text style={s.meta}>{item.accessRole === "OWNER" ? "Owner" : item.accessRole === "EDITOR" ? "Editor" : "Viewer"} · {new Date(item.updatedAt).toLocaleDateString()}</Text>
            </View>
            <Icon name="chevronRight" size={20} color={C.muted} />
          </Tap>
        )} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: C.base, paddingHorizontal: 16 },
  head: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  title: { fontSize: 28, fontWeight: "700", color: C.text },
  who: { fontSize: 13, color: C.muted, marginTop: 2 },
  out: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.hover },
  outText: { color: C.text, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  name: { fontSize: 17, fontWeight: "600", color: C.text },
  meta: { fontSize: 13, color: C.muted, marginTop: 4 },
  empty: { color: C.muted, textAlign: "center", marginTop: 40 },
  error: { color: C.error, marginVertical: 8 },
}));
