import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, Modal, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import { detailsRpc, type DetailsOutput, fileAtRpc, type FileChange, type GitAction, UNCOMMITTED } from "../shared/contracts";
import { fileTree as fileTreeEntries } from "../shared/tree";
import { ChangesPanel } from "./changes";
import { DiffView } from "./diff-view";
import type { ModelField } from "./model-picker";
import type { ViewState } from "./graph-view";
import { formatDate, issueUrl, relativeTime, type RepoWeb, repoWeb, shortHash, splitPath } from "./format";
import { Avatar, Button, Chip, DiffStatBar, MONO } from "./ui";

const STATUS: Record<string, { label: string; icon: string }> = {
  A: { label: "Added", icon: "FilePlus" },
  U: { label: "Untracked", icon: "FilePlus" },
  M: { label: "Modified", icon: "FileDiff" },
  D: { label: "Deleted", icon: "FileMinus" },
  R: { label: "Renamed", icon: "FileSymlink" },
  C: { label: "Copied", icon: "Files" },
  T: { label: "Type changed", icon: "FileType" },
};

function statusColor(theme: PluginTheme, status: string): string {
  if (status === "A" || status === "U") return theme.colors.statusSuccess;
  if (status === "D") return theme.colors.statusDanger;
  if (status === "R" || status === "C") return theme.colors.statusWarning;
  return theme.colors.accent;
}

function FileRow({
  theme,
  file,
  active,
  viewed,
  depth,
  tree,
  onPress,
  onToggleViewed,
}: {
  theme: PluginTheme;
  file: FileChange;
  active: boolean;
  viewed: boolean;
  depth: number;
  tree: boolean;
  onPress(): void;
  onToggleViewed(): void;
}) {
  const c = theme.colors;
  const { dir, name } = splitPath(file.path);
  const status = STATUS[file.status] ?? { label: file.status, icon: "File" };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${status.label} ${file.path}${viewed ? ", viewed" : ""}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 30,
        paddingLeft: 8 + depth * 14,
        paddingRight: 6,
        borderRadius: 6,
        opacity: viewed && !active ? 0.6 : 1,
        backgroundColor: active ? c.surface2 : pressed || hovered ? c.surface1 : "transparent",
      })}
    >
      <Icon name={status.icon} size={14} color={statusColor(theme, file.status)} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 12 }}>
        <Text style={{ color: c.foreground, fontWeight: "500" }}>{name}</Text>
        {dir && !tree ? <Text style={{ color: c.foregroundMuted }}>{`  ${dir}`}</Text> : null}
        {file.oldPath ? <Text style={{ color: c.foregroundMuted }}>{`  ← ${file.oldPath}`}</Text> : null}
      </Text>
      {file.additions !== null && file.deletions !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ color: c.statusSuccess, fontSize: 11, fontFamily: MONO }}>+{file.additions}</Text>
          <Text style={{ color: c.statusDanger, fontSize: 11, fontFamily: MONO }}>−{file.deletions}</Text>
          <DiffStatBar theme={theme} additions={file.additions} deletions={file.deletions} />
        </View>
      ) : (
        <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{file.status === "U" ? "new" : "bin"}</Text>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Mark ${name} as viewed`}
        accessibilityState={{ checked: viewed }}
        onPress={onToggleViewed}
        hitSlop={6}
        style={{ padding: 2 }}
      >
        <Icon name={viewed ? "SquareCheck" : "Square"} size={14} color={viewed ? c.accent : c.foregroundMuted} />
      </Pressable>
    </Pressable>
  );
}

/** Text with `#123` references linked to the repository's issues. */
function Linked({ text, web, color }: { text: string; web: RepoWeb | null; color: string }) {
  if (!web) return <>{text}</>;
  const parts = text.split(/(#\d+)/);
  return (
    <>
      {parts.map((part, i) =>
        /^#\d+$/.test(part) ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(issueUrl(web, part.slice(1)))}
            style={{ color, textDecorationLine: "underline" }}
          >
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Summary({
  theme,
  data,
  hash,
  compareTo,
  onSelectCommit,
  web,
}: {
  theme: PluginTheme;
  data: DetailsOutput;
  hash: string;
  compareTo?: string;
  onSelectCommit(hash: string): void;
  web: RepoWeb | null;
}) {
  const c = theme.colors;
  const toast = useToast();
  const commit = data.commit;
  const copy = async (text: string) => {
    try {
      await copyText(text);
      toast.show("Copied", { variant: "success" });
    } catch {
      toast.error("Could not copy");
    }
  };
  const totals = data.files.reduce(
    (t, f) => ({ add: t.add + (f.additions ?? 0), del: t.del + (f.deletions ?? 0) }),
    { add: 0, del: 0 },
  );
  const [subject, ...rest] = (commit?.body ?? "").split("\n");
  const body = rest.join("\n").trim();

  return (
    <View style={{ gap: 10 }}>
      {compareTo ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Icon name="GitCompare" size={14} color={c.foregroundMuted} />
          <Chip theme={theme} mono label={shortHash(compareTo)} onPress={() => onSelectCommit(compareTo)} />
          <Icon name="ArrowRight" size={12} color={c.foregroundMuted} />
          <Chip theme={theme} mono label={hash === UNCOMMITTED ? "Working tree" : shortHash(hash)} />
        </View>
      ) : null}
      {commit ? (
        <>
          <Text selectable style={{ color: c.foreground, fontSize: 15, fontWeight: "600", lineHeight: 21 }}>
            <Linked text={subject ?? ""} web={web} color={c.accent} />
          </Text>
          {body ? (
            <Text selectable style={{ color: c.foregroundMuted, fontSize: 12, lineHeight: 18 }}>
              <Linked text={body} web={web} color={c.accent} />
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Avatar name={commit.author} size={22} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 12, fontWeight: "500" }}>
                {commit.author}
                <Text style={{ color: c.foregroundMuted, fontWeight: "400" }}>{` committed ${relativeTime(commit.commitDate)}`}</Text>
              </Text>
              <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11 }}>
                {`${formatDate(commit.authorDate)} · ${commit.email}`}
                {commit.committer !== commit.author ? ` · committed by ${commit.committer}` : ""}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Chip theme={theme} mono label={shortHash(commit.hash)} icon="Copy" onPress={() => void copy(commit.hash)} />
            {commit.parents.length > 0 ? (
              <Text style={{ color: c.foregroundMuted, fontSize: 11, marginLeft: 4 }}>
                {commit.parents.length > 1 ? "parents" : "parent"}
              </Text>
            ) : null}
            {commit.parents.map((p) => (
              <Chip key={p} theme={theme} mono label={shortHash(p)} onPress={() => onSelectCommit(p)} />
            ))}
          </View>
        </>
      ) : !compareTo ? (
        <Text style={{ color: c.foreground, fontSize: 15, fontWeight: "600" }}>Uncommitted changes</Text>
      ) : null}
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>
        <Text style={{ color: c.foreground, fontWeight: "600" }}>{data.files.length}</Text>
        {` file${data.files.length === 1 ? "" : "s"} changed · `}
        <Text style={{ color: c.statusSuccess }}>{`+${totals.add}`}</Text>
        {"  "}
        <Text style={{ color: c.statusDanger }}>{`−${totals.del}`}</Text>
      </Text>
    </View>
  );
}

// Reviewed files per comparison, kept for the app session like Git Graph's code review.
const reviewed = new Map<string, Set<string>>();

function DiffToolbar({
  theme,
  compact,
  file,
  index,
  count,
  viewed,
  viewState,
  onViewState,
  fullFile,
  onFullFile,
  onStep,
  onToggleViewed,
  onViewFile,
  onHistory,
  onRestore,
  expanded,
  onToggleExpanded,
  onClose,
}: {
  theme: PluginTheme;
  compact: boolean;
  file: FileChange | null;
  index: number;
  count: number;
  viewed: boolean;
  viewState: ViewState;
  onViewState(next: ViewState): void;
  fullFile: boolean;
  onFullFile(on: boolean): void;
  onStep(delta: number): void;
  onToggleViewed(): void;
  onViewFile(): void;
  onHistory(): void;
  /** Restores the file to this revision; omitted for the working tree. */
  onRestore?(): void;
  expanded?: boolean;
  onToggleExpanded?(): void;
  onClose?(): void;
}) {
  const c = theme.colors;
  const split = (viewState.diffMode ?? "split") === "split";
  const ws = viewState.ignoreWhitespace ?? false;
  const segment = (label: string, icon: string, on: boolean, mode: "split" | "unified") => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label} diff`}
      onPress={() => onViewState({ ...viewState, diffMode: mode })}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 24,
        paddingHorizontal: 8,
        borderRadius: 5,
        backgroundColor: on ? c.surface0 : "transparent",
        borderWidth: on ? 1 : 0,
        borderColor: c.border,
      }}
    >
      <Icon name={icon} size={13} color={on ? c.foreground : c.foregroundMuted} />
      <Text style={{ color: on ? c.foreground : c.foregroundMuted, fontSize: 11, fontWeight: on ? "600" : "400" }}>{label}</Text>
    </Pressable>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        minHeight: 38,
        paddingLeft: 10,
        paddingRight: 6,
        borderBottomWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface1,
        flexWrap: compact ? "wrap" : "nowrap",
      }}
    >
      <Icon name="FileCode" size={14} color={c.foregroundMuted} />
      <Text numberOfLines={1} style={{ flex: 1, minWidth: 80, color: c.foreground, fontSize: 12, fontFamily: MONO }}>
        {file ? (file.oldPath ? `${file.oldPath} → ${file.path}` : file.path) : "Select a file"}
      </Text>
      {count > 1 ? (
        <>
          <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{`${index + 1}/${count}`}</Text>
          <Button theme={theme} icon="ChevronLeft" accessibilityLabel="Previous file" onPress={() => onStep(-1)} />
          <Button theme={theme} icon="ChevronRight" accessibilityLabel="Next file" onPress={() => onStep(1)} />
        </>
      ) : null}
      {file ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: viewed }}
          onPress={onToggleViewed}
          style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 26, paddingHorizontal: 6, borderRadius: 5 }}
        >
          <Icon name={viewed ? "SquareCheck" : "Square"} size={14} color={viewed ? c.accent : c.foregroundMuted} />
          <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>Viewed</Text>
        </Pressable>
      ) : null}
      <View style={{ width: 1, height: 18, backgroundColor: c.border, marginHorizontal: 4 }} />
      {compact ? null : (
        <View style={{ flexDirection: "row", padding: 2, borderRadius: 7, backgroundColor: c.surface2 }}>
          {segment("Split", "Columns2", split, "split")}
          {segment("Unified", "Rows2", !split, "unified")}
        </View>
      )}
      <Button
        theme={theme}
        icon="Pilcrow"
        active={ws}
        accessibilityLabel={ws ? "Show whitespace changes" : "Hide whitespace changes"}
        onPress={() => onViewState({ ...viewState, ignoreWhitespace: !ws })}
      />
      <Button
        theme={theme}
        icon={fullFile ? "FoldVertical" : "UnfoldVertical"}
        active={fullFile}
        accessibilityLabel={fullFile ? "Show changes only" : "Show the whole file"}
        onPress={() => onFullFile(!fullFile)}
      />
      {file && file.status !== "D" ? (
        <Button theme={theme} icon="FileText" accessibilityLabel="View file at this revision" onPress={onViewFile} />
      ) : null}
      {file ? <Button theme={theme} icon="History" accessibilityLabel="Show this file's history" onPress={onHistory} /> : null}
      {file && onRestore && file.status !== "D" ? (
        <Button theme={theme} icon="RotateCcw" accessibilityLabel="Restore this file to this revision" onPress={onRestore} />
      ) : null}
      {onToggleExpanded ? (
        <Button
          theme={theme}
          icon={expanded ? "Minimize2" : "Maximize2"}
          accessibilityLabel={expanded ? "Restore details" : "Maximize details"}
          onPress={onToggleExpanded}
        />
      ) : null}
      {onClose ? <Button theme={theme} icon="X" accessibilityLabel="Close details (Esc)" onPress={onClose} /> : null}
    </View>
  );
}

function FileAtModal({
  theme,
  cwd,
  target,
  onClose,
}: {
  theme: PluginTheme;
  cwd: string;
  target: { hash: string; path: string } | null;
  onClose(): void;
}) {
  const c = theme.colors;
  const load = useRpc(fileAtRpc);
  const query = useQuery({
    enabled: target !== null,
    queryKey: ["git-graph", "file-at", cwd, target?.hash, target?.path],
    queryFn: () => load({ cwd, hash: target!.hash, path: target!.path }),
  });
  const lines = useMemo(() => (query.data?.text ?? "").replace(/\n$/, "").split("\n"), [query.data]);
  const width = String(lines.length).length * 7.5 + 14;
  return (
    <Modal
      title={target ? `${splitPath(target.path).name} @ ${target.hash === UNCOMMITTED ? "working tree" : shortHash(target.hash)}` : ""}
      icon={<Icon name="FileText" size={18} color={c.foreground} />}
      open={target !== null}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal.Content scrollable={false} style={{ backgroundColor: c.surface0 }} contentContainerStyle={{ padding: 0, gap: 0 }}>
        {query.isPending ? (
          <ActivityIndicator style={{ margin: 24 }} color={c.foregroundMuted} />
        ) : query.isError ? (
          <Text selectable style={{ color: c.statusDanger, padding: 16 }}>
            {query.error instanceof Error ? query.error.message : String(query.error)}
          </Text>
        ) : query.data?.binary ? (
          <Text style={{ color: c.foregroundMuted, padding: 16 }}>Binary file</Text>
        ) : (
          <FlatList
            style={{ flex: 1, minHeight: 0 }}
            data={lines}
            keyExtractor={(_, i) => String(i)}
            initialNumToRender={80}
            contentContainerStyle={{ paddingVertical: 6 }}
            ListFooterComponent={
              query.data?.truncated ? <Text style={{ color: c.statusWarning, padding: 12 }}>File truncated at 2 MB.</Text> : null
            }
            renderItem={({ item, index }) => (
              <View style={{ flexDirection: "row" }}>
                <Text style={{ width, textAlign: "right", paddingRight: 8, color: c.foregroundMuted, fontFamily: MONO, fontSize: 11, lineHeight: 19, opacity: 0.7 }}>
                  {index + 1}
                </Text>
                <Text selectable style={{ flex: 1, color: c.foreground, fontFamily: MONO, fontSize: 12, lineHeight: 19, paddingRight: 12 }}>
                  {item || " "}
                </Text>
              </View>
            )}
          />
        )}
      </Modal.Content>
    </Modal>
  );
}

export function CommitDetails({
  theme,
  compact,
  cwd,
  hash,
  compareTo,
  onClose,
  onSelectCommit,
  expanded,
  onToggleExpanded,
  viewState,
  onViewState,
  busy,
  currentBranch,
  remoteUrls,
  onRun,
  onConfirm,
  onFileHistory,
  onSuggestMessage,
  onPickModel,
}: {
  theme: PluginTheme;
  compact: boolean;
  cwd: string;
  hash: string;
  compareTo?: string;
  onClose(): void;
  onSelectCommit(hash: string): void;
  expanded: boolean;
  onToggleExpanded(): void;
  viewState: ViewState;
  onViewState(next: ViewState): void;
  busy: boolean;
  currentBranch: string | null;
  remoteUrls: Readonly<Record<string, string>>;
  onRun(action: GitAction, quiet?: boolean): Promise<boolean>;
  onConfirm(title: string, description: string, action: GitAction): void;
  onFileHistory(path: string): void;
  onSuggestMessage(done: (message: string | null, error?: string) => void): () => void;
  onPickModel(field: ModelField): void;
}) {
  const c = theme.colors;
  const web = useMemo(() => {
    const url = remoteUrls.origin ?? Object.values(remoteUrls)[0];
    return url ? repoWeb(url) : null;
  }, [remoteUrls]);
  const loadDetails = useRpc(detailsRpc);
  const query = useQuery({
    queryKey: ["git-graph", "details", cwd, hash, compareTo ?? null],
    queryFn: () => loadDetails({ cwd, hash, compareTo }),
  });
  const data = query.data;
  const [filePath, setFilePath] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [fullFile, setFullFile] = useState(false);
  const [fileAt, setFileAt] = useState<{ hash: string; path: string } | null>(null);
  const [, rerender] = useState(0);
  const tree = viewState.fileTree ?? false;
  const reviewKey = `${cwd}|${data?.from ?? ""}..${data?.to ?? ""}`;
  const viewedSet = reviewed.get(reviewKey) ?? new Set<string>();
  // Wide layouts show the first file's diff right away.
  useEffect(() => {
    setFilePath(compact ? null : (data?.files[0]?.path ?? null));
  }, [data, compact]);
  const files = data?.files ?? [];
  const index = files.findIndex((f) => f.path === filePath);
  const file = index >= 0 ? files[index]! : null;
  const toggleViewed = (path: string) => {
    const next = new Set(viewedSet);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    reviewed.set(reviewKey, next);
    rerender((n) => n + 1);
  };
  const step = (delta: number) => {
    if (files.length === 0) return;
    setFilePath(files[(Math.max(0, index) + delta + files.length) % files.length]!.path);
  };
  const openFile = (path: string) => {
    setFilePath(path);
    if (compact) setModalOpen(true);
  };

  if (query.isPending) return <ActivityIndicator style={{ margin: 24 }} color={c.foregroundMuted} />;
  if (query.isError || !data) {
    return (
      <Text selectable style={{ color: c.statusDanger, padding: 16, fontSize: 12 }}>
        {query.error instanceof Error ? query.error.message : String(query.error)}
      </Text>
    );
  }

  const fileRow = (f: FileChange, depth: number) => (
    <FileRow
      key={`${f.oldPath ?? ""}:${f.path}`}
      theme={theme}
      file={f}
      depth={depth}
      tree={tree}
      active={!compact && f.path === filePath}
      viewed={viewedSet.has(f.path)}
      onPress={() => openFile(f.path)}
      onToggleViewed={() => toggleViewed(f.path)}
    />
  );
  const viewedCount = files.filter((f) => viewedSet.has(f.path)).length;
  const fileList = (
    <View style={{ gap: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, marginBottom: 2 }}>
        <Text style={{ flex: 1, color: c.foregroundMuted, fontSize: 11, fontWeight: "600", letterSpacing: 0.5 }}>
          {`FILES · ${viewedCount}/${files.length} VIEWED`}
        </Text>
        <Button
          theme={theme}
          icon={tree ? "ListTree" : "List"}
          accessibilityLabel={tree ? "Show files as a list" : "Show files as a tree"}
          onPress={() => onViewState({ ...viewState, fileTree: !tree })}
        />
      </View>
      {files.length > 0 ? (
        <View style={{ height: 3, borderRadius: 2, backgroundColor: c.surface2, marginHorizontal: 6, marginBottom: 6, overflow: "hidden" }}>
          <View style={{ width: `${(viewedCount / files.length) * 100}%`, height: 3, backgroundColor: c.statusSuccess }} />
        </View>
      ) : null}
      {tree
        ? fileTreeEntries(files).map((e) =>
            e.kind === "dir" ? (
              <View key={`d:${e.path}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 26, paddingLeft: 8 + e.depth * 14 }}>
                <Icon name="Folder" size={13} color={c.foregroundMuted} />
                <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 12 }}>
                  {e.name}
                </Text>
              </View>
            ) : (
              fileRow(e.file, e.depth)
            ),
          )
        : files.map((f) => fileRow(f, 0))}
    </View>
  );

  const toolbar = (onClose2?: () => void) => (
    <DiffToolbar
      theme={theme}
      compact={compact}
      file={file}
      index={index}
      count={files.length}
      viewed={file ? viewedSet.has(file.path) : false}
      viewState={viewState}
      onViewState={onViewState}
      fullFile={fullFile}
      onFullFile={setFullFile}
      onStep={step}
      onToggleViewed={() => file && toggleViewed(file.path)}
      onViewFile={() => file && setFileAt({ hash: data.to, path: file.path })}
      onHistory={() => file && onFileHistory(file.path)}
      onRestore={
        data.to === UNCOMMITTED || !file
          ? undefined
          : () =>
              onConfirm(
                `Restore ${splitPath(file.path).name}`,
                `Replace ${file.path} in the working tree and index with its version at ${shortHash(data.to)}. Uncommitted changes to this file are lost.`,
                { type: "restoreFile", hash: data.to, path: file.path },
              )
      }
      expanded={compact ? undefined : expanded}
      onToggleExpanded={compact ? undefined : onToggleExpanded}
      onClose={onClose2}
    />
  );
  const diff = file ? (
    <DiffView
      theme={theme}
      cwd={cwd}
      target={{ from: data.from, to: data.to, file }}
      mode={compact ? "unified" : (viewState.diffMode ?? "split")}
      ignoreWhitespace={viewState.ignoreWhitespace ?? false}
      fullFile={fullFile}
    />
  ) : null;
  const working = hash === UNCOMMITTED && !compareTo;
  const left = working ? (
    <ChangesPanel
      theme={theme}
      cwd={cwd}
      currentBranch={currentBranch}
      selectedPath={filePath}
      busy={busy}
      onSelect={openFile}
      onRun={onRun}
      onConfirm={onConfirm}
      onSuggest={onSuggestMessage}
      onPickModel={onPickModel}
    />
  ) : (
    <>
      <Summary theme={theme} data={data} hash={hash} compareTo={compareTo} onSelectCommit={onSelectCommit} web={web} />
      <View style={{ marginHorizontal: compact ? 0 : -6 }}>{fileList}</View>
    </>
  );
  const fileModal = <FileAtModal theme={theme} cwd={cwd} target={fileAt} onClose={() => setFileAt(null)} />;

  if (compact) {
    return (
      <>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
          {left}
        </ScrollView>
        <Modal
          title={file ? splitPath(file.path).name : ""}
          icon={<Icon name="FileDiff" size={18} color={c.foreground} />}
          open={modalOpen && file !== null}
          onOpenChange={(open) => !open && setModalOpen(false)}
        >
          <Modal.Content scrollable={false} style={{ backgroundColor: c.surface0 }} contentContainerStyle={{ padding: 0, gap: 0 }}>
            {toolbar()}
            {diff}
          </Modal.Content>
        </Modal>
        {fileModal}
      </>
    );
  }

  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.surface0 }}>
      <View style={{ width: expanded ? "26%" : "34%", minWidth: 260, maxWidth: 440, borderRightWidth: 1, borderColor: c.border }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 14 }}>
          {left}
        </ScrollView>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {toolbar(onClose)}
        {diff ?? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Icon name="FileSearch" size={22} color={c.foregroundMuted} />
            <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>
              {data.files.length === 0 ? "No file changes" : "Select a file to view its diff"}
            </Text>
          </View>
        )}
      </View>
      {fileModal}
    </View>
  );
}
