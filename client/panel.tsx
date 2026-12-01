import {
  type PluginScreenProps,
  type PluginWorkspacePanelProps,
  usePaseo,
  useTabState,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { splitPath } from "./format";
import { DEFAULT_VIEW_STATE, GitGraphView, type ViewState, viewStateSchema } from "./graph-view";
import { Button } from "./ui";

export function GitGraphPanel({ theme, layout, workspaceId, tab, navigation }: PluginWorkspacePanelProps) {
  const cwd = useWorkspace(workspaceId, (w) => w.directory);
  const [viewState, setViewState] = useTabState(tab, viewStateSchema, DEFAULT_VIEW_STATE);
  if (!cwd) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0, padding: 24 }}>
        <Text style={{ color: theme.colors.foregroundMuted }}>This workspace is not available.</Text>
      </View>
    );
  }
  return (
    <GitGraphView
      theme={theme}
      compact={layout.compact}
      cwd={cwd}
      viewState={viewState}
      onViewState={setViewState}
      workspaceId={workspaceId}
      navigation={navigation}
    />
  );
}

interface Repo {
  path: string;
  project: string;
  detail: string;
}

/** Sidebar screen: the graph of any Git workspace on the selected host. */
export function GitGraphScreen({ theme, layout, params, navigation }: PluginScreenProps) {
  const c = theme.colors;
  const paseo = usePaseo();
  const workspaces = useQuery({
    queryKey: ["git-graph", "repos"],
    queryFn: () => paseo.workspaces.list(),
  });
  const repos = useMemo<Repo[]>(() => {
    const seen = new Map<string, Repo>();
    for (const w of workspaces.data?.entries ?? []) {
      if (w.projectKind !== "git" || w.archivingAt || seen.has(w.workspaceDirectory)) continue;
      seen.set(w.workspaceDirectory, {
        path: w.workspaceDirectory,
        project: w.projectCustomName || w.projectDisplayName,
        detail: w.workspaceKind === "worktree" ? `worktree · ${w.title || w.name}` : w.workspaceDirectory,
      });
    }
    return [...seen.values()].sort((a, b) => a.project.localeCompare(b.project));
  }, [workspaces.data]);
  const [picked, setPicked] = useState<string | null>(params.cwd ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [viewState, setViewState] = useState<ViewState>(DEFAULT_VIEW_STATE);
  const cwd = picked ?? repos[0]?.path ?? null;
  const repo = repos.find((r) => r.path === cwd);
  const needle = filter.trim().toLowerCase();
  const visible = repos.filter((r) => !needle || `${r.project} ${r.detail}`.toLowerCase().includes(needle));

  const picker = (
    <Button
      theme={theme}
      variant="outline"
      icon="FolderGit2"
      label={repo?.project ?? (cwd ? splitPath(cwd).name : "Choose repository")}
      trailingIcon="ChevronDown"
      onPress={() => setPickerOpen(true)}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.surface0 }}>
      {cwd ? (
        <GitGraphView
          key={cwd}
          theme={theme}
          compact={layout.compact}
          cwd={cwd}
          viewState={viewState}
          onViewState={setViewState}
          leading={picker}
          navigation={navigation}
        />
      ) : workspaces.isPending ? (
        <ActivityIndicator style={{ margin: 32 }} color={c.foregroundMuted} />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 }}>
          <Icon name="FolderGit2" size={28} color={c.foregroundMuted} />
          <Text style={{ color: c.foreground, fontSize: 14 }}>No Git projects on this host</Text>
          <Text style={{ color: c.foregroundMuted, fontSize: 12, textAlign: "center" }}>
            Add a project that is a Git repository, then open Git Graph again.
          </Text>
        </View>
      )}
      <Modal
        title="Choose repository"
        icon={<Icon name="FolderGit2" size={18} color={c.foreground} />}
        open={pickerOpen}
        onOpenChange={(open) => !open && setPickerOpen(false)}
      >
        <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              height: 34,
              paddingHorizontal: 10,
              borderRadius: 8,
              backgroundColor: c.surface2,
              marginBottom: 6,
            }}
          >
            <Icon name="Search" size={14} color={c.foregroundMuted} />
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder="Filter repositories"
              placeholderTextColor={c.foregroundMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ flex: 1, color: c.foreground, fontSize: 13, paddingVertical: 0 }}
            />
          </View>
          {visible.map((r) => (
            <Pressable
              key={r.path}
              accessibilityRole="radio"
              accessibilityState={{ selected: r.path === cwd }}
              onPress={() => {
                setPicked(r.path);
                setPickerOpen(false);
              }}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 6,
                backgroundColor: r.path === cwd ? c.surface2 : pressed || hovered ? c.surface1 : "transparent",
              })}
            >
              <Icon name={r.path === cwd ? "CircleCheck" : "FolderGit2"} size={16} color={r.path === cwd ? c.accent : c.foregroundMuted} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 13, fontWeight: "500" }}>
                  {r.project}
                </Text>
                <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11 }}>
                  {r.detail}
                </Text>
              </View>
            </Pressable>
          ))}
        </Modal.Content>
      </Modal>
    </View>
  );
}
