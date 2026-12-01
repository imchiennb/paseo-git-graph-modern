import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, Modal, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  type FlatList as NativeFlatList,
  type GestureResponderEvent,
  Linking,
  Pressable,
  Text,
  type TextInput as NativeTextInput,
  View,
} from "react-native";
import { z } from "zod";
import {
  actionRpc,
  type Commit,
  type GitAction,
  logRpc,
  type LogOutput,
  mergeBaseRpc,
  patchRpc,
  type Ref,
  UNCOMMITTED,
} from "../shared/contracts";
import { computeGraph, type GraphRow, type GraphSegment, graphColor } from "../shared/graph";
import { type ListItem, offsets, withDays } from "../shared/items";
import { createMenus } from "./actions";
import { CommitDetails } from "./details";
import { ActionDialog, type ActionDialogSpec } from "./dialogs";
import { formatDate, relativeTime, shortHash, withAlpha } from "./format";
import { LANE_WIDTH, LANE_WIDTH_COMPACT, rowSvg, throughSvg } from "./graph-svg";
import { ContextMenu, type Menu } from "./menu";
import { AiButton, type AiContext, AiPanel, useAi } from "./ai";
import { type ModelField, ModelPicker } from "./model-picker";
import { RemotesModal, TagDetailsModal } from "./repo-modals";
import { Avatar, Button, MONO, RefPill } from "./ui";
import { contextTarget, onContextMenu, onShortcuts } from "./web";

const PAGE = 300;
const ROW_INSET = 6;
const DIVIDER_HEIGHT = 30;
const PILL_LINE = 22;
const MAX_LANES_WIDE = 20;
const MAX_LANES_COMPACT = 6;

export const viewStateSchema = z.object({
  branches: z.array(z.string()),
  showRemotes: z.boolean(),
  order: z.enum(["date", "author-date", "topo"]).optional(),
  firstParent: z.boolean().optional(),
  showStashes: z.boolean().optional(),
  diffMode: z.enum(["split", "unified"]).optional(),
  fileTree: z.boolean().optional(),
  ignoreWhitespace: z.boolean().optional(),
});
export type ViewState = z.output<typeof viewStateSchema>;
export const DEFAULT_VIEW_STATE: ViewState = {
  branches: [],
  showRemotes: true,
  order: "date",
  firstParent: false,
  showStashes: true,
  diffMode: "split",
  fileTree: false,
  ignoreWhitespace: false,
};

interface BranchBadge {
  ref: Ref;
  remotes: string[];
}
interface RowRefs {
  heads: BranchBadge[];
  remotes: Ref[];
  tags: Ref[];
}

function groupRefs(refs: readonly Ref[]): Map<string, RowRefs> {
  const map = new Map<string, RowRefs>();
  const get = (hash: string) => {
    let entry = map.get(hash);
    if (!entry) {
      entry = { heads: [], remotes: [], tags: [] };
      map.set(hash, entry);
    }
    return entry;
  };
  for (const ref of refs) if (ref.kind === "head") get(ref.hash).heads.push({ ref, remotes: [] });
  for (const ref of refs) {
    if (ref.kind === "tag") get(ref.hash).tags.push(ref);
    if (ref.kind !== "remote") continue;
    const entry = get(ref.hash);
    const local = entry.heads.find((h) => `${ref.remote}/${h.ref.name}` === ref.name);
    if (local) local.remotes.push(ref.name);
    else entry.remotes.push(ref);
  }
  return map;
}

type Point = { pageX: number; pageY: number };

interface RowProps {
  theme: PluginTheme;
  /** Right-click scope of this view. */
  scope: string;
  compact: boolean;
  rowHeight: number;
  graphWidth: number;
  commit: Commit;
  graph: GraphRow;
  refs: RowRefs | undefined;
  isHead: boolean;
  currentBranch: string | null;
  selected: boolean;
  matched: boolean;
  current: boolean;
  onPress(hash: string): void;
  onMenu(hash: string, at?: Point): void;
  onRefPress(ref: Ref, at?: Point): void;
  onCopy(hash: string): void;
  onStash(): void;
  onAuthor(author: string): void;
  uncommittedCount: number;
}

const point = (e: GestureResponderEvent): Point => ({ pageX: e.nativeEvent.pageX, pageY: e.nativeEvent.pageY });

const CommitRow = memo(function CommitRow(props: RowProps) {
  const { theme, compact, rowHeight, graphWidth, commit, graph, refs, isHead, selected, matched, current } = props;
  const c = theme.colors;
  const [hover, setHover] = useState(false);
  const uncommitted = commit.hash === UNCOMMITTED;
  const stash = !!commit.stash;
  const merge = commit.parents.length > 1;
  const svg = useMemo(
    () =>
      rowSvg(graph, {
        width: graphWidth,
        laneWidth: compact ? LANE_WIDTH_COMPACT : LANE_WIDTH,
        height: rowHeight,
        hollow: uncommitted,
        head: isHead,
        merge,
        background: selected ? c.surface1 : c.surface0,
        mutedColor: c.foregroundMuted,
        muted: uncommitted,
        stash,
      }),
    [graph, graphWidth, compact, rowHeight, isHead, uncommitted, merge, stash, selected, c.surface0, c.surface1, c.foregroundMuted],
  );
  const laneColor = graphColor(graph.color);
  const refTarget = (ref: Ref) => contextTarget(props.scope, "r", `${ref.kind}\u0002${ref.name}`);
  const pills =
    refs || stash || (isHead && props.currentBranch === null) ? (
      <>
        {stash ? <RefPill theme={theme} label={commit.stash!} icon="Archive" color={c.foregroundMuted} /> : null}
        {isHead && props.currentBranch === null ? (
          <RefPill theme={theme} label="HEAD" icon="Crosshair" color={c.statusWarning} strong />
        ) : null}
        {refs?.heads.map(({ ref, remotes }) => (
          <RefPill
            key={`h:${ref.name}`}
            theme={theme}
            label={ref.name}
            icon={ref.name === props.currentBranch ? "CircleCheck" : "GitBranch"}
            strong={ref.name === props.currentBranch}
            color={laneColor}
            remotes={remotes}
            onPress={() => props.onRefPress(ref)}
            target={refTarget(ref)}
          />
        ))}
        {refs?.remotes.map((ref) => (
          <RefPill key={`r:${ref.name}`} theme={theme} label={ref.name} icon="Cloud" color={laneColor} onPress={() => props.onRefPress(ref)} target={refTarget(ref)} />
        ))}
        {refs?.tags.map((ref) => (
          <RefPill key={`t:${ref.name}`} theme={theme} label={ref.name} icon="Tag" color={c.statusWarning} onPress={() => props.onRefPress(ref)} target={refTarget(ref)} />
        ))}
      </>
    ) : null;

  const background = selected
    ? withAlpha(c.accent, 0.12)
    : matched
      ? withAlpha(c.statusWarning, current ? 0.2 : 0.09)
      : hover
        ? c.surface1
        : "transparent";
  const muted = { color: c.foregroundMuted, fontSize: 11.5 };

  const meta = uncommitted ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon name="FilePen" size={12} color={c.statusWarning} />
      <Text numberOfLines={1} style={muted}>
        {`${props.uncommittedCount} file${props.uncommittedCount === 1 ? "" : "s"} changed in the working tree`}
      </Text>
    </View>
  ) : (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
      <Avatar name={commit.author} size={16} />
      <Text
        numberOfLines={1}
        accessibilityRole="button"
        accessibilityHint="Show only this author's commits"
        onPress={() => props.onAuthor(commit.author)}
        style={[muted, { color: c.foreground, opacity: 0.8, fontWeight: "500", flexShrink: 1 }]}
      >
        {commit.author}
      </Text>
      <Text style={muted}>·</Text>
      <Text numberOfLines={1} style={muted} accessibilityLabel={formatDate(commit.date)}>
        {hover ? formatDate(commit.date) : relativeTime(commit.date)}
      </Text>
      {merge ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 5, height: 16, borderRadius: 4, backgroundColor: c.surface2 }}>
          <Icon name="GitMerge" size={10} color={c.foregroundMuted} />
          <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>merge</Text>
        </View>
      ) : null}
      {compact ? <Text style={[muted, { fontFamily: MONO }]}>{shortHash(commit.hash)}</Text> : null}
    </View>
  );

  return (
    <Pressable
      {...contextTarget(props.scope, "c", commit.hash)}
      accessibilityRole="button"
      accessibilityHint={compact ? "Long press for actions" : "Right-click for actions"}
      accessibilityLabel={`${commit.subject}, ${uncommitted ? "uncommitted changes" : `commit ${shortHash(commit.hash)} by ${commit.author}`}`}
      accessibilityState={{ selected }}
      onPress={() => props.onPress(commit.hash)}
      onLongPress={(e) => props.onMenu(commit.hash, point(e))}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={{
        height: rowHeight,
        marginHorizontal: ROW_INSET,
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 8,
        backgroundColor: background,
      }}
    >
      {current && !selected ? (
        <View style={{ position: "absolute", left: 0, top: 6, bottom: 6, width: 2, borderRadius: 1, backgroundColor: c.statusWarning }} />
      ) : null}
      <View style={{ width: graphWidth, height: rowHeight, overflow: "hidden" }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: svg.size, height: svg.size }}>
          <Icon icon={{ svg: svg.svg }} size={svg.size} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4, paddingRight: 8 }}>
        {compact && pills ? <View style={{ flexDirection: "row", alignItems: "center", overflow: "hidden" }}>{pills}</View> : null}
        <View style={{ flexDirection: "row", alignItems: "center", overflow: "hidden" }}>
          {compact ? null : pills}
          <Text
            numberOfLines={1}
            style={{
              color: stash ? c.foregroundMuted : c.foreground,
              fontStyle: stash ? "italic" : "normal",
              fontSize: 13.5,
              flexShrink: 1,
              fontWeight: uncommitted || isHead ? "600" : "500",
            }}
          >
            {uncommitted ? "Uncommitted changes" : commit.subject}
          </Text>
        </View>
        {meta}
      </View>
      {uncommitted && !compact ? (
        <View style={{ flexDirection: "row", gap: 6, marginRight: 10 }}>
          <Button theme={theme} variant="outline" icon="Archive" label="Stash…" onPress={props.onStash} />
          <Button theme={theme} variant="outline" icon="Eye" label="Review" onPress={() => props.onPress(commit.hash)} />
        </View>
      ) : null}
      {!uncommitted && !compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Copy commit hash ${shortHash(commit.hash)}`}
          onPress={() => props.onCopy(commit.hash)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            height: 22,
            paddingHorizontal: 7,
            marginRight: 10,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: hover ? c.border : "transparent",
            backgroundColor: pressed ? c.surface2 : hover ? c.surface0 : "transparent",
          })}
        >
          <Text style={{ color: c.foregroundMuted, fontSize: 11.5, fontFamily: MONO }}>{shortHash(commit.hash)}</Text>
          <Icon name="Copy" size={11} color={hover ? c.foregroundMuted : "transparent"} />
        </Pressable>
      ) : null}
      {compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Commit actions"
          onPress={(e) => props.onMenu(commit.hash, point(e))}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 28,
            height: 28,
            marginRight: 2,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? c.surface2 : "transparent",
          })}
        >
          <Icon name="Ellipsis" size={15} color={c.foregroundMuted} />
        </Pressable>
      ) : null}
    </Pressable>
  );
});

/** Date divider; lanes that continue across it are drawn straight through. */
const DayDivider = memo(function DayDivider({
  theme,
  label,
  count,
  graphWidth,
  laneWidth,
  height,
  through,
}: {
  theme: PluginTheme;
  label: string;
  count: number;
  graphWidth: number;
  laneWidth: number;
  height: number;
  through: readonly GraphSegment[];
}) {
  const c = theme.colors;
  const svg = useMemo(
    () => throughSvg(through, { width: graphWidth, height, laneWidth, mutedColor: c.foregroundMuted }),
    [through, graphWidth, height, laneWidth, c.foregroundMuted],
  );
  return (
    <View style={{ height, marginHorizontal: ROW_INSET, flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: graphWidth, height, overflow: "hidden" }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: svg.size, height: svg.size }}>
          <Icon icon={{ svg: svg.svg }} size={svg.size} />
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
        <Text style={{ color: c.foreground, fontSize: 11.5, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{`${count} commit${count === 1 ? "" : "s"}`}</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border, marginRight: 10 }} />
      </View>
    </View>
  );
});

function BranchPicker({
  theme,
  open,
  data,
  selected,
  showRemotes,
  onClose,
  onChange,
}: {
  theme: PluginTheme;
  open: boolean;
  data: LogOutput | undefined;
  selected: readonly string[];
  showRemotes: boolean;
  onClose(): void;
  onChange(branches: string[]): void;
}) {
  const c = theme.colors;
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLowerCase();
  const match = (b: string) => !needle || b.toLowerCase().includes(needle);
  const local = (data?.localBranches ?? []).filter(match);
  const remote = showRemotes ? (data?.remoteBranches ?? []).filter(match) : [];
  const row = (branch: string, icon: string) => {
    const checked = selected.includes(branch);
    const isCurrent = branch === data?.currentBranch;
    return (
      <Pressable
        key={branch}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => onChange(checked ? selected.filter((b) => b !== branch) : [...selected, branch])}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          height: 34,
          paddingHorizontal: 10,
          borderRadius: 6,
          backgroundColor: pressed || hovered ? c.surface2 : "transparent",
        })}
      >
        <Icon name={checked ? "SquareCheck" : "Square"} size={16} color={checked ? c.accent : c.foregroundMuted} />
        <Icon name={icon} size={13} color={c.foregroundMuted} />
        <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 13, flex: 1, fontWeight: isCurrent ? "600" : "400" }}>
          {branch}
        </Text>
        {isCurrent ? <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>current</Text> : null}
      </Pressable>
    );
  };
  const section = (title: string) => (
    <Text style={{ color: c.foregroundMuted, fontSize: 11, fontWeight: "600", paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4 }}>
      {title}
    </Text>
  );
  return (
    <Modal title="Show branches" icon={<Icon name="GitBranch" size={18} color={c.foreground} />} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 0 }}>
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
            placeholder="Filter branches"
            placeholderTextColor={c.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ flex: 1, color: c.foreground, fontSize: 13, paddingVertical: 0 }}
          />
        </View>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: selected.length === 0 }}
          onPress={() => onChange([])}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            height: 34,
            paddingHorizontal: 10,
            borderRadius: 6,
            backgroundColor: pressed || hovered ? c.surface2 : "transparent",
          })}
        >
          <Icon name={selected.length === 0 ? "CircleDot" : "Circle"} size={16} color={selected.length === 0 ? c.accent : c.foregroundMuted} />
          <Text style={{ color: c.foreground, fontSize: 13 }}>All branches</Text>
        </Pressable>
        {local.length > 0 ? section("LOCAL") : null}
        {local.map((b) => row(b, "GitBranch"))}
        {remote.length > 0 ? section("REMOTE") : null}
        {remote.map((b) => row(b, "Cloud"))}
      </Modal.Content>
    </Modal>
  );
}

export interface GitGraphViewProps {
  theme: PluginTheme;
  compact: boolean;
  cwd: string;
  viewState: ViewState;
  onViewState(next: ViewState): void;
  /** Rendered at the start of the toolbar, e.g. a repository picker. */
  leading?: ReactNode;
  /** The workspace agents should start in; the screen resolves it from `cwd`. */
  workspaceId?: string;
  navigation?: { openAgent(input: { agentId: string }): void };
}

interface Filters {
  path?: string;
  author?: string;
  grep?: string;
}

export function GitGraphView({ theme, compact, cwd, viewState, onViewState, leading, workspaceId, navigation }: GitGraphViewProps) {
  const c = theme.colors;
  const [maxCount, setMaxCount] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const [compareTo, setCompareTo] = useState<string | undefined>(undefined);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<ActionDialogSpec | null>(null);
  const [gitError, setGitError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [tagName, setTagName] = useState<string | null>(null);
  const [remotesOpen, setRemotesOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const pointerInside = useRef(false);
  const findRef = useRef<NativeTextInput>(null);
  const scope = useMemo(() => Math.random().toString(36).slice(2), []);
  const order = viewState.order ?? "date";
  const firstParent = viewState.firstParent ?? false;
  const showStashes = viewState.showStashes ?? true;
  const [filters, setFilters] = useState<Filters>({});
  const paseo = usePaseo();
  const rootRef = useRef<View>(null);
  const listRef = useRef<NativeFlatList<ListItem>>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const loadLog = useRpc(logRpc);
  const runActionRpc = useRpc(actionRpc);
  const log = useQuery({
    queryKey: ["git-graph", "log", cwd, viewState.branches, viewState.showRemotes, maxCount, order, firstParent, showStashes, filters],
    queryFn: () =>
      loadLog({
        cwd,
        branches: viewState.branches,
        showRemotes: viewState.showRemotes,
        maxCount,
        order,
        firstParent,
        showStashes,
        ...filters,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  const data = log.data;

  const rowHeight = compact ? 54 : 48;
  const commits = useMemo<Commit[]>(() => {
    if (!data) return [];
    const showUncommitted =
      data.uncommitted > 0 &&
      data.head !== null &&
      (viewState.branches.length === 0 || (data.currentBranch !== null && viewState.branches.includes(data.currentBranch)));
    // A filtered list skips commits, so real parents rarely appear in it; chain the rows instead.
    const filtered = !!(filters.path || filters.author || filters.grep);
    const base = filtered
      ? data.commits.map((cm, i) => ({ ...cm, parents: i + 1 < data.commits.length ? [data.commits[i + 1]!.hash] : [] }))
      : data.commits;
    if (!showUncommitted || filtered) return base;
    return [
      {
        hash: UNCOMMITTED,
        parents: [data.head!],
        author: "",
        email: "",
        date: Math.floor(Date.now() / 1000),
        subject: "Uncommitted changes",
      },
      ...base,
    ];
  }, [data, viewState.branches, filters]);
  const graph = useMemo(() => computeGraph(commits, UNCOMMITTED), [commits]);
  const refs = useMemo(() => groupRefs(data?.refs ?? []), [data?.refs]);
  const commitByHash = useMemo(() => new Map(commits.map((cm) => [cm.hash, cm])), [commits]);
  const laneWidth = compact ? LANE_WIDTH_COMPACT : LANE_WIDTH;
  const lanes = Math.min(Math.max(1, ...graph.map((g) => g.width)), compact ? MAX_LANES_COMPACT : MAX_LANES_WIDE);
  const graphWidth = Math.max(lanes * laneWidth + 8, compact ? 24 : 56);

  const matches = useMemo(() => {
    const needle = findText.trim().toLowerCase();
    if (!needle) return [] as number[];
    const out: number[] = [];
    commits.forEach((cm, index) => {
      const r = refs.get(cm.hash);
      const names = r ? [...r.heads.map((h) => h.ref.name), ...r.remotes.map((x) => x.name), ...r.tags.map((x) => x.name)] : [];
      if (
        cm.subject.toLowerCase().includes(needle) ||
        cm.author.toLowerCase().includes(needle) ||
        cm.hash.startsWith(needle) ||
        names.some((n) => n.toLowerCase().includes(needle))
      ) {
        out.push(index);
      }
    });
    return out;
  }, [findText, commits, refs]);
  const matchSet = useMemo(() => new Set(matches), [matches]);
  const currentMatch = matches.length > 0 ? matches[Math.min(matchIndex, matches.length - 1)] : undefined;

  const items = useMemo(() => withDays(commits, graph, (h) => h === UNCOMMITTED), [commits, graph]);
  // On phones, labels get their own line so the subject is not squeezed.
  const hasPills = useCallback(
    (cm: Commit) => {
      const r = refs.get(cm.hash);
      return !!cm.stash || (!!r && r.heads.length + r.remotes.length + r.tags.length > 0);
    },
    [refs],
  );
  const heightOf = useCallback(
    (item: ListItem) =>
      item.kind === "day" ? DIVIDER_HEIGHT : compact && hasPills(commits[item.index]!) ? rowHeight + PILL_LINE : rowHeight,
    [compact, hasPills, commits, rowHeight],
  );
  const itemOffsets = useMemo(() => offsets(items, heightOf), [items, heightOf]);
  const itemOfCommit = useMemo(() => {
    const map: number[] = [];
    items.forEach((item, i) => {
      if (item.kind === "commit") map[item.index] = i;
    });
    return map;
  }, [items]);
  const itemOfCommitRef = useRef(itemOfCommit);
  itemOfCommitRef.current = itemOfCommit;
  const jumpTo = useCallback((index: number) => {
    const item = itemOfCommitRef.current[index];
    if (item !== undefined) listRef.current?.scrollToIndex({ index: item, viewPosition: 0.4, animated: true });
  }, []);
  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const next = (Math.min(matchIndex, matches.length - 1) + delta + matches.length) % matches.length;
    setMatchIndex(next);
    jumpTo(matches[next]!);
  };

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["git-graph"] });

  const mutation = useMutation({
    mutationFn: ({ action }: { action: GitAction; quiet?: boolean }) => runActionRpc({ cwd, action }),
    onSuccess(result, { action, quiet }) {
      setDialog(null);
      if (result.ok) {
        if (!quiet) {
          toast.show(result.message.split("\n").filter(Boolean).slice(-1)[0] || `${action.type} done`, { variant: "success" });
        }
      } else {
        setGitError(result.message);
      }
      refresh();
    },
    onError(error) {
      setDialog(null);
      setGitError(error instanceof Error ? error.message : String(error));
    },
  });
  const run = (action: GitAction) => mutation.mutate({ action });
  const runAsync = (action: GitAction, quiet?: boolean) =>
    mutation.mutateAsync({ action, quiet }).then(
      (r) => r.ok,
      () => false,
    );
  const confirm = (title: string, description: string, action: GitAction) =>
    setDialog({ title, description, confirmLabel: "Continue", danger: true, build: () => action });

  const loadPatch = useRpc(patchRpc);
  const loadMergeBase = useRpc(mergeBaseRpc);

  const ai = useAi({ paseo, cwd, workspaceId, openAgent: navigation ? (agentId) => navigation.openAgent({ agentId }) : undefined });
  const [aiOpen, setAiOpen] = useState(false);
  const [modelField, setModelField] = useState<ModelField | null>(null);
  const askAi = (title: string, instruction: string, context: AiContext) => {
    ai.ask(title, instruction, context);
    setAiOpen(true);
  };

  const copy = (text: string, what: string) => {
    copyText(text).then(
      () => toast.show(`Copied ${what}`, { variant: "success" }),
      () => toast.error("Could not copy"),
    );
  };

  const currentBranch = data?.currentBranch ?? null;
  const remotes = data?.remotes ?? [];
  const menus = createMenus({
    currentBranch,
    remotes,
    selected,
    commits,
    commitByHash,
    setDialog,
    run,
    copy,
    compare(base, target) {
      setCompareTo(base);
      setSelected(target);
    },
    remoteUrls: data?.remoteUrls ?? {},
    openUrl(url) {
      Linking.openURL(url).catch(() => toast.error("Could not open the link"));
    },
    showTag: setTagName,
    copyPatch(hash) {
      loadPatch({ cwd, hash }).then(
        ({ patch }) => copy(patch, "patch"),
        (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not create the patch"),
      );
    },
    compareWithCurrent(ref) {
      loadMergeBase({ cwd, a: "HEAD", b: ref }).then(
        ({ base, tip }) => {
          setCompareTo(base);
          setSelected(tip);
        },
        (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not compare"),
      );
    },
    askAi,
  });
  const fileHistory = (path: string) => {
    setFilters({ path });
    setSelected(null);
    setExpanded(false);
  };

  // Menus open where the pointer was; the root's window offset maps page to panel coordinates.
  const openMenu = (next: Menu, at?: Point) => {
    if (compact || !at || !rootRef.current) {
      setMenu(next);
      return;
    }
    rootRef.current.measureInWindow((x, y) => setMenu({ ...next, anchor: { x: at.pageX - x, y: at.pageY - y } }));
  };
  const menuRef = useRef({ menus, openMenu });
  menuRef.current = { menus, openMenu };
  const onMenu = useCallback((hash: string, at?: Point) => menuRef.current.openMenu(menuRef.current.menus.commitMenu(hash), at), []);
  const onRefPress = useCallback((ref: Ref, at?: Point) => menuRef.current.openMenu(menuRef.current.menus.refMenu(ref), at), []);
  // Right-click on a row or ref label (web). Window coordinates map like a press's page point.
  const refsRef = useRef(data?.refs ?? []);
  refsRef.current = data?.refs ?? [];
  useEffect(
    () =>
      onContextMenu(scope, (kind, id, x, y) => {
        const at = { pageX: x, pageY: y };
        if (kind === "c") onMenu(id, at);
        else if (kind === "r") {
          const [refKind, name] = id.split("\u0002");
          const ref = refsRef.current.find((r) => r.kind === refKind && r.name === name);
          if (ref) onRefPress(ref, at);
        }
      }),
    [scope, onMenu, onRefPress],
  );

  const onAuthor = useCallback((author: string) => setFilters((f) => ({ ...f, author })), []);
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const onCopyHash = useCallback((hash: string) => copyRef.current(hash, "commit hash"), []);
  const onStash = useCallback(
    () =>
      setDialog({
        title: "Stash uncommitted changes",
        fields: [
          { kind: "text", key: "message", label: "Message", optional: true },
          { kind: "check", key: "untracked", label: "Include untracked files", initial: true },
        ],
        confirmLabel: "Stash",
        build: (v) => ({ type: "stash", message: String(v.message), includeUntracked: v.untracked === true }),
      }),
    [],
  );

  const onPressRow = useCallback((hash: string) => {
    setCompareTo(undefined);
    setSelected((old) => (old === hash ? null : hash));
  }, []);

  const selectCommit = (hash: string) => {
    setCompareTo(undefined);
    setSelected(hash);
    const index = commits.findIndex((x) => x.hash === hash);
    if (index >= 0) jumpTo(index);
  };

  const headIndex = commits.findIndex((x) => x.hash === data?.head);
  const scrollToHead = () => {
    if (headIndex >= 0) jumpTo(headIndex);
  };
  const setOption = (patch: Partial<ViewState>) => onViewState({ ...viewState, ...patch });
  const optionsMenu = (): Menu => {
    const check = (on: boolean) => (on ? "CircleCheck" : "Circle");
    return {
      title: "View options",
      items: [
        { id: "o-date", label: "Order by commit date", icon: check(order === "date"), checked: order === "date", onPress: () => setOption({ order: "date" }) },
        { id: "o-author", label: "Order by author date", icon: check(order === "author-date"), checked: order === "author-date", onPress: () => setOption({ order: "author-date" }) },
        { id: "o-topo", label: "Topological order", icon: check(order === "topo"), checked: order === "topo", onPress: () => setOption({ order: "topo" }) },
        { id: "sep-1", label: "", icon: "Minus", onPress() {} },
        { id: "stashes", label: "Show stashes", icon: showStashes ? "SquareCheck" : "Square", checked: showStashes, onPress: () => setOption({ showStashes: !showStashes }) },
        { id: "first", label: "Only follow first parent", icon: firstParent ? "SquareCheck" : "Square", checked: firstParent, onPress: () => setOption({ firstParent: !firstParent }) },
        { id: "sep-2", label: "", icon: "Minus", onPress() {} },
        { id: "remotes", label: "Manage remotes…", icon: "Server", onPress: () => setRemotesOpen(true) },
        { id: "ai-model", label: "AI model for explain and review…", icon: "Cpu", onPress: () => setModelField("model") },
        { id: "ai-commit-model", label: "AI model for commit messages…", icon: "Cpu", onPress: () => setModelField("commitModel") },
      ],
    };
  };
  const moveSelection = (delta: number) => {
    if (commits.length === 0) return;
    const at = commits.findIndex((x) => x.hash === selected);
    const next = at < 0 ? (delta > 0 ? 0 : commits.length - 1) : Math.max(0, Math.min(commits.length - 1, at + delta));
    setCompareTo(undefined);
    setSelected(commits[next]!.hash);
    jumpTo(next);
  };
  const shortcutsRef = useRef<() => { key: string; mod?: boolean; run(): void }[]>(() => []);
  shortcutsRef.current = () => [
    { key: "f", mod: true, run: () => (compact ? setFindOpen(true) : findRef.current?.focus()) },
    { key: "r", mod: true, run: refresh },
    { key: "h", mod: true, run: scrollToHead },
    { key: "ArrowDown", run: () => moveSelection(1) },
    { key: "ArrowUp", run: () => moveSelection(-1) },
    { key: "j", run: () => moveSelection(1) },
    { key: "k", run: () => moveSelection(-1) },
    {
      key: "Escape",
      run: () => {
        if (menu) setMenu(null);
        else if (findText) setFindText("");
        else if (expanded) setExpanded(false);
        else setSelected(null);
      },
    },
  ];
  useEffect(() => onShortcuts(() => pointerInside.current, () => shortcutsRef.current()), []);

  const branchLabel =
    viewState.branches.length === 0
      ? "All branches"
      : viewState.branches.length === 1
        ? viewState.branches[0]!
        : `${viewState.branches.length} branches`;

  const findInput = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 30,
        paddingLeft: 10,
        paddingRight: 4,
        borderRadius: 8,
        backgroundColor: c.surface1,
        borderWidth: 1,
        borderColor: c.border,
        flexGrow: 1,
        flexShrink: 1,
        minWidth: 180,
        maxWidth: compact ? undefined : 420,
      }}
    >
      <Icon name="Search" size={14} color={c.foregroundMuted} />
      <TextInput
        ref={findRef}
        value={findText}
        onChangeText={(t) => {
          setFindText(t);
          setMatchIndex(0);
        }}
        onSubmitEditing={() => stepMatch(1)}
        placeholder={compact ? "Find commits, authors, refs…" : "Find commits, authors, refs…  (Ctrl+F)"}
        placeholderTextColor={c.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Find commits"
        style={{ flex: 1, color: c.foreground, fontSize: 12, paddingVertical: 0, minWidth: 40 }}
      />
      {findText ? (
        <>
          <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>
            {matches.length === 0 ? "No results" : `${Math.min(matchIndex, matches.length - 1) + 1} of ${matches.length}`}
          </Text>
          <Button theme={theme} icon="ChevronUp" accessibilityLabel="Previous match" onPress={() => stepMatch(-1)} disabled={matches.length === 0} />
          <Button theme={theme} icon="ChevronDown" accessibilityLabel="Next match" onPress={() => stepMatch(1)} disabled={matches.length === 0} />
          <Button
            theme={theme}
            icon="TextSearch"
            accessibilityLabel="Search messages in the whole history"
            onPress={() => {
              setFilters((f) => ({ ...f, grep: findText.trim() }));
              setFindText("");
            }}
          />
          <Button theme={theme} icon="X" accessibilityLabel="Clear search" onPress={() => setFindText("")} />
        </>
      ) : null}
    </View>
  );

  const busy = mutation.isPending || (log.isFetching && !log.isPending);
  const details = selected ? (
    <CommitDetails
      theme={theme}
      compact={compact}
      cwd={cwd}
      hash={selected}
      compareTo={compareTo}
      onClose={() => {
        setSelected(null);
        setCompareTo(undefined);
        setExpanded(false);
      }}
      onSelectCommit={(hash) => {
        setExpanded(false);
        selectCommit(hash);
      }}
      expanded={expanded}
      onToggleExpanded={() => setExpanded(!expanded)}
      viewState={viewState}
      onViewState={onViewState}
      busy={mutation.isPending}
      currentBranch={currentBranch}
      remoteUrls={data?.remoteUrls ?? {}}
      onRun={runAsync}
      onConfirm={confirm}
      onFileHistory={fileHistory}
      onSuggestMessage={ai.suggestCommitMessage}
      onPickModel={setModelField}
    />
  ) : null;

  return (
    <View
      ref={rootRef}
      onPointerEnter={() => (pointerInside.current = true)}
      onPointerLeave={() => (pointerInside.current = false)}
      onTouchStart={() => (pointerInside.current = true)}
      onLayout={(e) => setBounds({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
      style={{ flex: 1, backgroundColor: c.surface0 }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
          paddingHorizontal: compact ? 10 : 14,
          paddingTop: 10,
          paddingBottom: 6,
        }}
      >
        {leading}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, minWidth: 0, flexShrink: 1 }}>
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: withAlpha(c.accent, 0.14),
            }}
          >
            <Icon name={currentBranch ? "GitBranch" : "Crosshair"} size={14} color={c.accent} />
          </View>
          <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 14, fontWeight: "700", flexShrink: 1 }}>
            {currentBranch ?? (data?.head ? `Detached at ${shortHash(data.head)}` : "No commits")}
          </Text>
        </View>
        {data?.tracking ? (
          <View
            style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 24, paddingHorizontal: 8, borderRadius: 12, backgroundColor: c.surface1, borderWidth: 1, borderColor: c.border }}
            accessibilityLabel={`${data.tracking.ahead} ahead and ${data.tracking.behind} behind ${data.tracking.upstream}`}
          >
            <Icon name="Cloud" size={12} color={c.foregroundMuted} />
            {compact ? null : <Text style={{ color: c.foregroundMuted, fontSize: 11.5 }}>{data.tracking.upstream}</Text>}
            <Text style={{ color: data.tracking.ahead > 0 ? c.statusSuccess : c.foregroundMuted, fontSize: 11.5, fontWeight: "600" }}>
              {`↑${data.tracking.ahead}`}
            </Text>
            <Text style={{ color: data.tracking.behind > 0 ? c.statusWarning : c.foregroundMuted, fontSize: 11.5, fontWeight: "600" }}>
              {`↓${data.tracking.behind}`}
            </Text>
          </View>
        ) : currentBranch && !compact ? (
          <Text style={{ color: c.foregroundMuted, fontSize: 11.5 }}>Not published</Text>
        ) : null}
        {data && data.uncommitted > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${data.uncommitted} uncommitted changes, review`}
            onPress={() => {
              setCompareTo(undefined);
              setSelected(UNCOMMITTED);
            }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 24,
              paddingHorizontal: 9,
              borderRadius: 12,
              backgroundColor: withAlpha(c.statusWarning, pressed ? 0.28 : 0.15),
            })}
          >
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.statusWarning }} />
            <Text style={{ color: c.foreground, fontSize: 11.5, fontWeight: "500" }}>
              {`${data.uncommitted} change${data.uncommitted === 1 ? "" : "s"}`}
            </Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }} />
        <AiButton theme={theme} tasks={ai.tasks} onPress={() => setAiOpen(!aiOpen)} />
        {busy ? <ActivityIndicator size="small" color={c.foregroundMuted} /> : null}
        {data?.tracking && data.tracking.behind > 0 && currentBranch ? (
          <Button
            theme={theme}
            variant="accent"
            icon="ArrowDown"
            label={compact ? `${data.tracking.behind}` : `Pull ${data.tracking.behind}`}
            disabled={mutation.isPending}
            onPress={() => run({ type: "pull", noFastForward: false })}
          />
        ) : null}
        {data?.tracking && data.tracking.ahead > 0 && currentBranch ? (
          <Button
            theme={theme}
            variant="accent"
            icon="ArrowUp"
            label={compact ? `${data.tracking.ahead}` : `Push ${data.tracking.ahead}`}
            disabled={mutation.isPending}
            onPress={() =>
              run({
                type: "pushBranch",
                name: currentBranch,
                remote: data.tracking!.upstream.split("/")[0]!,
                setUpstream: false,
                force: false,
              })
            }
          />
        ) : null}
        {remotes.length > 0 ? (
          <Button
            theme={theme}
            variant="outline"
            icon="CloudDownload"
            label={compact ? undefined : "Fetch"}
            accessibilityLabel="Fetch from all remotes"
            disabled={mutation.isPending}
            onPress={() => run({ type: "fetch", prune: true })}
          />
        ) : null}
        {compact ? null : <Button theme={theme} icon="RefreshCw" accessibilityLabel="Refresh (Ctrl+R)" onPress={refresh} />}
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: compact ? 10 : 14,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderColor: c.border,
        }}
      >
        <Button
          theme={theme}
          variant="outline"
          icon="ListFilter"
          label={branchLabel}
          trailingIcon="ChevronDown"
          onPress={() => setPickerOpen(true)}
          active={viewState.branches.length > 0}
        />
        <Button
          theme={theme}
          variant="outline"
          icon={viewState.showRemotes ? "Cloud" : "CloudOff"}
          label={compact ? undefined : "Remotes"}
          accessibilityLabel={viewState.showRemotes ? "Hide remote branches" : "Show remote branches"}
          active={viewState.showRemotes}
          onPress={() => onViewState({ ...viewState, showRemotes: !viewState.showRemotes })}
        />
        {compact ? <View style={{ flex: 1 }} /> : findInput}
        {compact ? <Button theme={theme} icon="Search" accessibilityLabel="Find" active={findOpen} onPress={() => setFindOpen(!findOpen)} /> : null}
        <Button theme={theme} icon="LocateFixed" accessibilityLabel="Scroll to HEAD (Ctrl+H)" disabled={headIndex < 0} onPress={scrollToHead} />
        <Button
          theme={theme}
          icon="SlidersHorizontal"
          accessibilityLabel="View options"
          onPress={() => setMenu({ ...optionsMenu(), anchor: compact ? undefined : { x: bounds.width, y: 88 } })}
        />
      </View>
      {compact && findOpen ? <View style={{ padding: 8, borderBottomWidth: 1, borderColor: c.border }}>{findInput}</View> : null}
      {filters.path || filters.author || filters.grep ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: compact ? 10 : 14,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderColor: c.border,
            backgroundColor: withAlpha(c.accent, 0.05),
          }}
        >
          <Icon name="Filter" size={13} color={c.foregroundMuted} />
          {(
            [
              ["path", "File", "FileClock"],
              ["author", "Author", "User"],
              ["grep", "Message", "TextSearch"],
            ] as const
          ).map(([key, label, icon]) =>
            filters[key] ? (
              <View
                key={key}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: 24,
                  paddingLeft: 8,
                  paddingRight: 3,
                  borderRadius: 12,
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: withAlpha(c.accent, 0.4),
                  maxWidth: 360,
                }}
              >
                <Icon name={icon} size={12} color={c.accent} />
                <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11.5, flexShrink: 1 }}>
                  {`${label}: `}
                  <Text style={{ color: c.foreground, fontWeight: "600" }}>{filters[key]}</Text>
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${label.toLowerCase()} filter`}
                  hitSlop={6}
                  onPress={() => setFilters((f) => ({ ...f, [key]: undefined }))}
                  style={{ width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="X" size={11} color={c.foregroundMuted} />
                </Pressable>
              </View>
            ) : null,
          )}
          <Text style={{ color: c.foregroundMuted, fontSize: 11.5 }}>
            {log.isFetching ? "Searching…" : `${data?.commits.length ?? 0}${data?.hasMore ? "+" : ""} matching commits`}
          </Text>
          <View style={{ flex: 1 }} />
          <Button theme={theme} label="Clear filters" onPress={() => setFilters({})} />
        </View>
      ) : null}

      <View style={{ flex: 1, minHeight: 0, display: expanded && details && !compact ? "none" : "flex" }}>
        {log.isPending ? (
          <View style={{ paddingTop: 6 }}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <View key={i} style={{ height: rowHeight, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, opacity: 1 - i * 0.11 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.surface2 }} />
                <View style={{ flex: 1, gap: 7 }}>
                  <View style={{ height: 10, width: `${70 - ((i * 13) % 35)}%`, borderRadius: 5, backgroundColor: c.surface2 }} />
                  <View style={{ height: 8, width: "24%", borderRadius: 4, backgroundColor: c.surface1 }} />
                </View>
              </View>
            ))}
          </View>
        ) : log.isError ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
            <View style={{ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surface1 }}>
              <Icon name="FolderX" size={22} color={c.foregroundMuted} />
            </View>
            <Text selectable style={{ color: c.foreground, fontSize: 13, textAlign: "center", maxWidth: 420 }}>
              {log.error instanceof Error ? log.error.message : String(log.error)}
            </Text>
            <Button theme={theme} variant="outline" label="Try again" icon="RefreshCw" onPress={() => void log.refetch()} />
          </View>
        ) : commits.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
            <View style={{ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surface1 }}>
              <Icon name="GitCommitHorizontal" size={22} color={c.foregroundMuted} />
            </View>
            <Text style={{ color: c.foreground, fontSize: 14, fontWeight: "600" }}>No commits yet</Text>
            <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>Make a first commit and it shows up here.</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={(item) => item.key}
            getItemLayout={(_, index) => ({ length: itemOffsets[index + 1]! - itemOffsets[index]!, offset: itemOffsets[index]!, index })}
            initialNumToRender={30}
            windowSize={11}
            contentContainerStyle={{ paddingTop: 6 }}
            onScrollToIndexFailed={() => {}}
            refreshing={compact ? log.isRefetching && !log.isPending : undefined}
            onRefresh={compact ? refresh : undefined}
            extraData={[selected, compareTo, currentMatch, matchSet, graphWidth, theme, data?.uncommitted]}
            renderItem={({ item }) => {
              if (item.kind === "day") {
                return (
                  <DayDivider
                    theme={theme}
                    label={item.label}
                    count={item.count}
                    graphWidth={graphWidth}
                    laneWidth={laneWidth}
                    height={DIVIDER_HEIGHT}
                    through={item.through}
                  />
                );
              }
              const commit = commits[item.index]!;
              return (
                <CommitRow
                  scope={scope}
                  theme={theme}
                  compact={compact}
                  rowHeight={heightOf(item)}
                  graphWidth={graphWidth}
                  commit={commit}
                  graph={graph[item.index]!}
                  refs={refs.get(commit.hash)}
                  isHead={commit.hash === data?.head}
                  currentBranch={currentBranch}
                  selected={commit.hash === selected || commit.hash === compareTo}
                  matched={matchSet.has(item.index)}
                  current={item.index === currentMatch}
                  onPress={onPressRow}
                  onMenu={onMenu}
                  onRefPress={onRefPress}
                  onCopy={onCopyHash}
                  onStash={onStash}
                  onAuthor={onAuthor}
                  uncommittedCount={data?.uncommitted ?? 0}
                />
              );
            }}
            ListFooterComponent={
              data?.hasMore ? (
                <View style={{ padding: 16, alignItems: "center" }}>
                  <Button theme={theme} variant="outline" icon="ChevronsDown" label={`Load ${PAGE} more`} onPress={() => setMaxCount((n) => n + PAGE)} />
                </View>
              ) : (
                <View style={{ alignItems: "center", gap: 4, padding: 20 }}>
                  <Icon name="Sprout" size={16} color={c.foregroundMuted} />
                  <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{filters.path || filters.author || filters.grep
                      ? `End of results · ${data?.commits.length ?? 0} commits`
                      : `Beginning of history · ${data?.commits.length ?? 0} commits`}</Text>
                </View>
              )
            }
          />
        )}
      </View>

      {details && !compact ? (
        <View style={expanded ? { flex: 1, minHeight: 0 } : { height: "52%", borderTopWidth: 1, borderColor: c.border }}>{details}</View>
      ) : null}
      {compact ? (
        <Modal
          title={selected === UNCOMMITTED ? "Uncommitted changes" : selected ? `Commit ${shortHash(selected)}` : ""}
          icon={<Icon name="GitCommitHorizontal" size={18} color={c.foreground} />}
          open={details !== null}
          onOpenChange={(open) => !open && setSelected(null)}
        >
          <Modal.Content scrollable={false} contentContainerStyle={{ padding: 0, gap: 0 }}>
            <View style={{ flex: 1, minHeight: 420 }}>{details}</View>
          </Modal.Content>
        </Modal>
      ) : null}

      <BranchPicker
        theme={theme}
        open={pickerOpen}
        data={data}
        selected={viewState.branches}
        showRemotes={viewState.showRemotes}
        onClose={() => setPickerOpen(false)}
        onChange={(branches) => onViewState({ ...viewState, branches })}
      />
      <AiPanel
        theme={theme}
        compact={compact}
        tasks={ai.tasks}
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onDismiss={ai.dismiss}
        onKeep={ai.keepAsChat}
        onPickModel={setModelField}
      />
      <ModelPicker theme={theme} field={modelField} onClose={() => setModelField(null)} />
      <ContextMenu theme={theme} menu={menu} bounds={bounds} onClose={() => setMenu(null)} />
      <RemotesModal
        theme={theme}
        open={remotesOpen}
        remoteUrls={data?.remoteUrls ?? {}}
        busy={mutation.isPending}
        onClose={() => setRemotesOpen(false)}
        onRun={run}
        onConfirm={(title, description, action) => {
          setRemotesOpen(false);
          setDialog({ title, description, confirmLabel: "Remove", danger: true, build: () => action });
        }}
      />
      <TagDetailsModal theme={theme} cwd={cwd} name={tagName} onClose={() => setTagName(null)} onSelectCommit={selectCommit} />
      <ActionDialog theme={theme} spec={dialog} busy={mutation.isPending} onClose={() => setDialog(null)} onRun={run} />
      <Modal
        title="Git command failed"
        icon={<Icon name="CircleAlert" size={18} color={c.statusDanger} />}
        open={gitError !== null}
        onOpenChange={(open) => !open && setGitError(null)}
      >
        <Modal.Content>
          <ScrollView horizontal>
            <Text selectable style={{ color: c.foreground, fontFamily: MONO, fontSize: 12, lineHeight: 18 }}>
              {gitError}
            </Text>
          </ScrollView>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button theme={theme} variant="outline" label="Copy" icon="Copy" onPress={() => copy(gitError ?? "", "error")} />
            <Button theme={theme} variant="accent" label="Close" onPress={() => setGitError(null)} />
          </View>
        </Modal.Content>
      </Modal>
    </View>
  );
}
